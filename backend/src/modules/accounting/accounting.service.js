import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { postDoubleEntryVoucher } from '../../accounting/voucherEngine.js';
import { resolveDateRange } from '../../utils/dateRange.js';
import { getIO } from '../../sockets/index.js';

async function getActiveFY(tx, companyId) {
  let fy = await tx.financialYear.findFirst({ where: { companyId, isClosed: false } });
  if (!fy) {
    fy = await tx.financialYear.create({
      data: {
        companyId,
        label: '26-27',
        startDate: new Date('2026-04-01T00:00:00.000Z'),
        endDate: new Date('2027-03-31T23:59:59.999Z')
      }
    });
  }
  return fy;
}

async function resolveCashOrBankLedger(tx, companyId, branch, method) {
  if (method !== 'CASH') {
    const bank = await tx.ledger.findFirst({ where: { companyId, name: 'Company Bank Account' } });
    if (bank) return bank;
  }
  let cash = await tx.ledger.findFirst({
    where: { companyId, branchId: branch.id, name: { startsWith: 'Cash-in-Hand' } }
  });
  if (!cash) {
    const cashGroup = await tx.ledgerGroup.findUnique({
      where: { companyId_name: { companyId, name: 'Cash-in-Hand' } }
    });
    cash = await tx.ledger.create({
      data: {
        companyId,
        branchId: branch.id,
        ledgerGroupId: cashGroup.id,
        name: `Cash-in-Hand (${branch.sequenceCode})`,
        nature: 'ASSET',
        isSystem: true
      }
    });
  }
  return cash;
}

function emitAccountingUpdate(companyId, branchId) {
  const io = getIO();
  if (!io) return;
  io.to(`company:${companyId}`).emit('accounting:updated', { branchId });
  io.to(`company:${companyId}`).emit('analytics:refresh', { branchId });
}

export async function getGstOverview(companyId, query = {}) {
  const { dateRange = 'THIS_MONTH', startDate, endDate, branchId } = query;
  const { start, end, label } = resolveDateRange(dateRange, startDate, endDate);
  const branchFilter = branchId && branchId !== 'ALL' ? { branchId } : {};

  const taxLedgers = await prisma.ledger.findMany({
    where: {
      companyId,
      name: { in: ['Output CGST', 'Output SGST', 'Output IGST', 'Input CGST', 'Input SGST', 'Input IGST'] }
    }
  });
  const ledgerById = new Map(taxLedgers.map((l) => [l.id, l.name]));

  const [taxEntries, salesInvoices, purchases] = await Promise.all([
    prisma.voucherEntry.findMany({
      where: {
        companyId,
        ...branchFilter,
        ledgerId: { in: taxLedgers.map((l) => l.id) },
        voucher: {
          status: { in: ['POSTED', 'REVERSED'] },
          date: { gte: start, lte: end }
        }
      }
    }),
    prisma.salesInvoice.findMany({
      where: {
        companyId,
        ...branchFilter,
        status: { in: ['CONFIRMED', 'PARTIALLY_PAID', 'PAID'] },
        invoiceDate: { gte: start, lte: end }
      },
      include: {
        branch: { select: { branchCode: true, name: true } },
        customer: { select: { name: true, gstin: true } },
        items: true
      },
      orderBy: { invoiceDate: 'desc' }
    }),
    prisma.purchase.findMany({
      where: {
        companyId,
        ...branchFilter,
        paymentStatus: { in: ['CONFIRMED', 'PARTIALLY_PAID', 'PAID'] },
        purchaseDate: { gte: start, lte: end }
      },
      include: {
        branch: { select: { branchCode: true, name: true } },
        supplier: { select: { name: true, gstin: true } },
        items: true
      },
      orderBy: { purchaseDate: 'desc' }
    })
  ]);

  // Output tax is net credit balance (Credit - Debit)
  // Input tax is net debit balance (Debit - Credit)
  const netByName = {
    'Output CGST': new Decimal(0),
    'Output SGST': new Decimal(0),
    'Output IGST': new Decimal(0),
    'Input CGST': new Decimal(0),
    'Input SGST': new Decimal(0),
    'Input IGST': new Decimal(0)
  };

  for (const e of taxEntries) {
    const name = ledgerById.get(e.ledgerId);
    if (!name) continue;
    const dr = new Decimal(e.debit);
    const cr = new Decimal(e.credit);
    if (name.startsWith('Output')) {
      netByName[name] = netByName[name].plus(cr).minus(dr);
    } else {
      netByName[name] = netByName[name].plus(dr).minus(cr);
    }
  }

  const outCgst = netByName['Output CGST'].toDecimalPlaces(2).toNumber();
  const outSgst = netByName['Output SGST'].toDecimalPlaces(2).toNumber();
  const outIgst = netByName['Output IGST'].toDecimalPlaces(2).toNumber();
  const inCgst = netByName['Input CGST'].toDecimalPlaces(2).toNumber();
  const inSgst = netByName['Input SGST'].toDecimalPlaces(2).toNumber();
  const inIgst = netByName['Input IGST'].toDecimalPlaces(2).toNumber();

  const outTotal = Number((outCgst + outSgst + outIgst).toFixed(2));
  const inTotal = Number((inCgst + inSgst + inIgst).toFixed(2));

  // Rate slab aggregation
  const slabMap = new Map();
  const ensureSlab = (rate) => {
    const key = Number(rate).toFixed(2);
    if (!slabMap.has(key)) {
      slabMap.set(key, {
        gstRate: Number(rate),
        outwardTaxable: 0,
        outwardTax: 0,
        inwardTaxable: 0,
        inwardTax: 0
      });
    }
    return slabMap.get(key);
  };

  for (const inv of salesInvoices) {
    for (const it of inv.items) {
      const s = ensureSlab(it.gstRate);
      s.outwardTaxable += Number(it.taxable);
      s.outwardTax += Number(it.cgst) + Number(it.sgst) + Number(it.igst);
    }
  }

  for (const pur of purchases) {
    for (const it of pur.items) {
      const s = ensureSlab(it.gstRate);
      s.inwardTaxable += Number(it.taxable);
      s.inwardTax += Number(it.cgst) + Number(it.sgst) + Number(it.igst);
    }
  }

  const slabs = Array.from(slabMap.values())
    .sort((a, b) => a.gstRate - b.gstRate)
    .map((s) => ({
      ...s,
      outwardTaxable: Number(s.outwardTaxable.toFixed(2)),
      outwardTax: Number(s.outwardTax.toFixed(2)),
      inwardTaxable: Number(s.inwardTaxable.toFixed(2)),
      inwardTax: Number(s.inwardTax.toFixed(2))
    }));

  const transactions = [
    ...salesInvoices.slice(0, 40).map((inv) => ({
      id: inv.id,
      kind: 'OUTWARD_SALE',
      docNo: inv.invoiceNo,
      date: inv.invoiceDate,
      branch: inv.branch,
      partyName: inv.customer?.name || 'Walk-in',
      partyGstin: inv.customer?.gstin || 'URP',
      taxable: Number(inv.taxableTotal),
      cgst: Number(inv.cgstTotal),
      sgst: Number(inv.sgstTotal),
      igst: Number(inv.igstTotal),
      grandTotal: Number(inv.grandTotal)
    })),
    ...purchases.slice(0, 40).map((p) => ({
      id: p.id,
      kind: 'INWARD_PURCHASE',
      docNo: p.supplierInvNo,
      date: p.purchaseDate,
      branch: p.branch,
      partyName: p.supplier?.name || 'Supplier',
      partyGstin: p.supplier?.gstin || 'URP',
      taxable: Number(p.taxableTotal),
      cgst: Number(p.cgstTotal),
      sgst: Number(p.sgstTotal),
      igst: Number(p.igstTotal),
      grandTotal: Number(p.grandTotal)
    }))
  ].sort((a, b) => new Date(b.date) - new Date(a.date));

  return {
    period: { label, start, end },
    output: { cgst: outCgst, sgst: outSgst, igst: outIgst, total: outTotal },
    input: { cgst: inCgst, sgst: inSgst, igst: inIgst, total: inTotal },
    netPayable: {
      cgst: Number((outCgst - inCgst).toFixed(2)),
      sgst: Number((outSgst - inSgst).toFixed(2)),
      igst: Number((outIgst - inIgst).toFixed(2)),
      total: Number((outTotal - inTotal).toFixed(2))
    },
    slabs,
    transactions
  };
}

export async function listLedgersAndTrialBalance(companyId, { branchId, search } = {}) {
  const branchFilter = branchId && branchId !== 'ALL' ? { branchId } : {};

  const [groups, ledgers, entrySums] = await Promise.all([
    prisma.ledgerGroup.findMany({ where: { companyId }, orderBy: { name: 'asc' } }),
    prisma.ledger.findMany({
      where: {
        companyId,
        ...(branchId && branchId !== 'ALL' ? { OR: [{ branchId }, { branchId: null }] } : {}),
        ...(search?.trim() ? { name: { contains: search.trim(), mode: 'insensitive' } } : {})
      },
      include: {
        ledgerGroup: { select: { id: true, name: true, nature: true } },
        branch: { select: { id: true, branchCode: true, name: true } }
      },
      orderBy: [{ ledgerGroup: { name: 'asc' } }, { name: 'asc' }]
    }),
    prisma.voucherEntry.groupBy({
      by: ['ledgerId'],
      where: {
        companyId,
        ...branchFilter,
        voucher: { status: { in: ['POSTED', 'REVERSED'] } }
      },
      _sum: { debit: true, credit: true }
    })
  ]);

  const sumMap = new Map(
    entrySums.map((s) => [
      s.ledgerId,
      {
        debit: new Decimal(s._sum.debit || 0),
        credit: new Decimal(s._sum.credit || 0)
      }
    ])
  );

  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);

  const rows = ledgers.map((l) => {
    const agg = sumMap.get(l.id) || { debit: new Decimal(0), credit: new Decimal(0) };
    const opening = new Decimal(l.openingBalance || 0);
    const isDebitNature = l.nature === 'ASSET' || l.nature === 'EXPENSE';

    const dr = agg.debit.plus(isDebitNature && opening.gt(0) ? opening : 0);
    const cr = agg.credit.plus(!isDebitNature && opening.gt(0) ? opening : 0);
    const net = dr.minus(cr);

    totalDebit = totalDebit.plus(dr);
    totalCredit = totalCredit.plus(cr);

    return {
      id: l.id,
      name: l.name,
      nature: l.nature,
      isSystem: l.isSystem,
      ledgerGroup: l.ledgerGroup,
      branch: l.branch,
      openingBalance: opening.toNumber(),
      totalDebit: dr.toDecimalPlaces(2).toNumber(),
      totalCredit: cr.toDecimalPlaces(2).toNumber(),
      closingBalance: net.abs().toDecimalPlaces(2).toNumber(),
      closingSide: net.gte(0) ? 'DR' : 'CR'
    };
  });

  return {
    groups,
    ledgers: rows,
    trialBalance: {
      totalDebit: totalDebit.toDecimalPlaces(2).toNumber(),
      totalCredit: totalCredit.toDecimalPlaces(2).toNumber(),
      isBalanced: totalDebit.minus(totalCredit).abs().lte(0.05)
    }
  };
}

export async function createLedger(req, input, meta) {
  const group = await prisma.ledgerGroup.findFirst({
    where: { id: input.ledgerGroupId, companyId: req.companyId }
  });
  if (!group) throw new AppError('Ledger group not found', 404, 'LEDGER_GROUP_NOT_FOUND');

  if (input.branchId) {
    const branch = await prisma.branch.findFirst({ where: { id: input.branchId, companyId: req.companyId } });
    if (!branch) throw new AppError('Branch not found', 404, 'BRANCH_NOT_FOUND');
  }

  const dup = await prisma.ledger.findFirst({
    where: { companyId: req.companyId, name: { equals: input.name, mode: 'insensitive' } }
  });
  if (dup) throw new AppError('A ledger with this name already exists', 409, 'DUPLICATE_LEDGER');

  const ledger = await prisma.$transaction(async (tx) => {
    const created = await tx.ledger.create({
      data: {
        companyId: req.companyId,
        branchId: input.branchId || null,
        ledgerGroupId: group.id,
        name: input.name,
        nature: group.nature,
        openingBalance: new Decimal(input.openingBalance || 0).toFixed(2),
        isSystem: false
      },
      include: {
        ledgerGroup: { select: { id: true, name: true, nature: true } },
        branch: { select: { id: true, branchCode: true, name: true } }
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: input.branchId || null,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'ACCOUNTING',
        action: 'LEDGER_CREATED',
        entityId: created.id,
        newValue: { name: created.name, group: group.name, nature: group.nature },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return created;
  });

  emitAccountingUpdate(req.companyId, input.branchId || null);
  return ledger;
}

export async function listVouchers(companyId, { branchId, type, search } = {}) {
  return prisma.voucher.findMany({
    where: {
      companyId,
      ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
      ...(type && type !== 'ALL' ? { type } : {}),
      ...(search?.trim()
        ? {
            OR: [
              { voucherNo: { contains: search.trim(), mode: 'insensitive' } },
              { narration: { contains: search.trim(), mode: 'insensitive' } }
            ]
          }
        : {})
    },
    include: {
      branch: { select: { id: true, branchCode: true, name: true } },
      entries: {
        include: { ledger: { select: { id: true, name: true, nature: true } } }
      }
    },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    take: 150
  });
}

export async function createManualVoucher(req, input, meta) {
  const branch = await prisma.branch.findFirst({
    where: { id: input.branchId, companyId: req.companyId, isActive: true }
  });
  if (!branch) throw new AppError('Branch not found', 404, 'BRANCH_NOT_FOUND');

  const ledgerIds = input.entries.map((e) => e.ledgerId);
  const validLedgers = await prisma.ledger.findMany({
    where: { id: { in: ledgerIds }, companyId: req.companyId }
  });
  if (validLedgers.length !== new Set(ledgerIds).size) {
    throw new AppError('One or more selected ledgers do not exist in this company', 404, 'LEDGER_NOT_FOUND');
  }

  const voucher = await prisma.$transaction(async (tx) => {
    const fy = await getActiveFY(tx, req.companyId);
    const created = await postDoubleEntryVoucher(tx, {
      companyId: req.companyId,
      branchId: branch.id,
      financialYearId: fy.id,
      type: input.type,
      date: input.date ? new Date(input.date) : new Date(),
      narration: input.narration,
      createdByUid: req.user.uid,
      entries: input.entries
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'ACCOUNTING',
        action: 'MANUAL_VOUCHER_POSTED',
        entityId: created.id,
        newValue: { voucherNo: created.voucherNo, type: created.type },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return created;
  });

  emitAccountingUpdate(req.companyId, branch.id);
  return voucher;
}

export async function listPendingPayments(companyId, { branchId, search } = {}) {
  const branchFilter = branchId && branchId !== 'ALL' ? { branchId } : {};

  const [receivables, payables, recentPayments] = await Promise.all([
    prisma.salesInvoice.findMany({
      where: {
        companyId,
        ...branchFilter,
        status: { in: ['CONFIRMED', 'PARTIALLY_PAID'] },
        balanceDue: { gt: 0 },
        ...(search?.trim()
          ? {
              OR: [
                { invoiceNo: { contains: search.trim(), mode: 'insensitive' } },
                { customer: { name: { contains: search.trim(), mode: 'insensitive' } } }
              ]
            }
          : {})
      },
      include: {
        branch: { select: { id: true, branchCode: true, name: true } },
        customer: { select: { id: true, customerCode: true, name: true, mobile: true } }
      },
      orderBy: { invoiceDate: 'asc' }
    }),
    prisma.purchase.findMany({
      where: {
        companyId,
        ...branchFilter,
        paymentStatus: { in: ['CONFIRMED', 'PARTIALLY_PAID'] },
        balanceDue: { gt: 0 },
        ...(search?.trim()
          ? {
              OR: [
                { supplierInvNo: { contains: search.trim(), mode: 'insensitive' } },
                { supplier: { name: { contains: search.trim(), mode: 'insensitive' } } }
              ]
            }
          : {})
      },
      include: {
        branch: { select: { id: true, branchCode: true, name: true } },
        supplier: { select: { id: true, supplierCode: true, name: true, mobile: true } }
      },
      orderBy: { purchaseDate: 'asc' }
    }),
    prisma.payment.findMany({
      where: { companyId, ...branchFilter },
      include: {
        branch: { select: { branchCode: true, name: true } },
        ledger: { select: { name: true } }
      },
      orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
      take: 60
    })
  ]);

  const now = new Date();
  const totalReceivable = receivables.reduce((s, r) => s + Number(r.balanceDue), 0);
  const totalPayable = payables.reduce((s, p) => s + Number(p.balanceDue), 0);
  const overdueReceivables = receivables.filter((r) => r.dueDate && new Date(r.dueDate) < now).length;
  const overduePayables = payables.filter((p) => p.dueDate && new Date(p.dueDate) < now).length;

  return {
    summary: {
      totalReceivable: Number(totalReceivable.toFixed(2)),
      totalPayable: Number(totalPayable.toFixed(2)),
      netPosition: Number((totalReceivable - totalPayable).toFixed(2)),
      overdueReceivables,
      overduePayables
    },
    receivables,
    payables,
    recentPayments
  };
}

export async function settleReceivable(req, input, meta) {
  const result = await prisma.$transaction(async (tx) => {
    const inv = await tx.salesInvoice.findFirst({
      where: { id: input.salesInvoiceId, companyId: req.companyId },
      include: { branch: true, customer: true }
    });
    if (!inv) throw new AppError('Sales invoice not found', 404, 'INVOICE_NOT_FOUND');
    if (!['CONFIRMED', 'PARTIALLY_PAID'].includes(inv.status)) {
      throw new AppError(`Cannot settle invoice in ${inv.status} state`, 409, 'INVALID_INVOICE_STATUS');
    }

    const due = new Decimal(inv.balanceDue);
    const pay = new Decimal(input.amount);
    if (pay.gt(due)) {
      throw new AppError(`Payment ₹${pay.toFixed(2)} exceeds balance due ₹${due.toFixed(2)}`, 400, 'OVERPAYMENT_NOT_ALLOWED');
    }

    const newPaid = new Decimal(inv.amountPaid).plus(pay);
    const newDue = due.minus(pay);
    const nextStatus = newDue.eq(0) ? 'PAID' : 'PARTIALLY_PAID';

    const updatedInv = await tx.salesInvoice.update({
      where: { id: inv.id },
      data: {
        amountPaid: newPaid.toFixed(2),
        balanceDue: newDue.toFixed(2),
        status: nextStatus
      }
    });

    const fy = await getActiveFY(tx, req.companyId);
    const cashOrBank = await resolveCashOrBankLedger(tx, req.companyId, inv.branch, input.method);
    const partyLedgerId = inv.customer?.ledgerId;

    let voucher = null;
    if (partyLedgerId) {
      voucher = await postDoubleEntryVoucher(tx, {
        companyId: req.companyId,
        branchId: inv.branchId,
        financialYearId: fy.id,
        type: 'RECEIPT',
        date: input.paymentDate ? new Date(input.paymentDate) : new Date(),
        narration: `Receipt against Invoice ${inv.invoiceNo} from ${inv.customer.name}`,
        createdByUid: req.user.uid,
        entries: [
          { ledgerId: cashOrBank.id, debit: pay.toFixed(2) },
          { ledgerId: partyLedgerId, credit: pay.toFixed(2) }
        ]
      });
    }

    const payment = await tx.payment.create({
      data: {
        companyId: req.companyId,
        branchId: inv.branchId,
        ledgerId: partyLedgerId || cashOrBank.id,
        direction: 'RECEIPT',
        referenceType: 'SALES_INVOICE',
        referenceId: inv.id,
        amount: pay.toFixed(2),
        method: input.method,
        paymentDate: input.paymentDate ? new Date(input.paymentDate) : new Date(),
        notes: input.notes || `Collection for ${inv.invoiceNo}`,
        createdByUid: req.user.uid,
        voucherId: voucher?.id || null
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: inv.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'ACCOUNTING',
        action: 'RECEIVABLE_SETTLED',
        entityId: inv.id,
        newValue: { invoiceNo: inv.invoiceNo, amount: pay.toNumber(), status: nextStatus },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return { invoice: updatedInv, payment, voucherNo: voucher?.voucherNo || null };
  });

  emitAccountingUpdate(req.companyId, result.invoice.branchId);
  return result;
}

export async function settlePayable(req, input, meta) {
  const result = await prisma.$transaction(async (tx) => {
    const pur = await tx.purchase.findFirst({
      where: { id: input.purchaseId, companyId: req.companyId },
      include: { branch: true, supplier: true }
    });
    if (!pur) throw new AppError('Purchase record not found', 404, 'PURCHASE_NOT_FOUND');
    if (!['CONFIRMED', 'PARTIALLY_PAID'].includes(pur.paymentStatus)) {
      throw new AppError(`Cannot settle purchase in ${pur.paymentStatus} state`, 409, 'INVALID_PURCHASE_STATUS');
    }

    const due = new Decimal(pur.balanceDue);
    const pay = new Decimal(input.amount);
    if (pay.gt(due)) {
      throw new AppError(`Payment ₹${pay.toFixed(2)} exceeds payable balance ₹${due.toFixed(2)}`, 400, 'OVERPAYMENT_NOT_ALLOWED');
    }

    const newPaid = new Decimal(pur.paidAmount).plus(pay);
    const newDue = due.minus(pay);
    const nextStatus = newDue.eq(0) ? 'PAID' : 'PARTIALLY_PAID';

    const updatedPurchase = await tx.purchase.update({
      where: { id: pur.id },
      data: {
        paidAmount: newPaid.toFixed(2),
        balanceDue: newDue.toFixed(2),
        paymentStatus: nextStatus
      }
    });

    const fy = await getActiveFY(tx, req.companyId);
    const cashOrBank = await resolveCashOrBankLedger(tx, req.companyId, pur.branch, input.method);
    const partyLedgerId = pur.supplier?.ledgerId;

    let voucher = null;
    if (partyLedgerId) {
      voucher = await postDoubleEntryVoucher(tx, {
        companyId: req.companyId,
        branchId: pur.branchId,
        financialYearId: fy.id,
        type: 'PAYMENT',
        date: input.paymentDate ? new Date(input.paymentDate) : new Date(),
        narration: `Supplier payment against Bill ${pur.supplierInvNo} to ${pur.supplier?.name || 'Supplier'}`,
        createdByUid: req.user.uid,
        entries: [
          { ledgerId: partyLedgerId, debit: pay.toFixed(2) },
          { ledgerId: cashOrBank.id, credit: pay.toFixed(2) }
        ]
      });
    }

    const payment = await tx.payment.create({
      data: {
        companyId: req.companyId,
        branchId: pur.branchId,
        ledgerId: partyLedgerId || cashOrBank.id,
        direction: 'PAYMENT',
        referenceType: 'PURCHASE',
        referenceId: pur.id,
        amount: pay.toFixed(2),
        method: input.method,
        paymentDate: input.paymentDate ? new Date(input.paymentDate) : new Date(),
        notes: input.notes || `Settlement for ${pur.supplierInvNo}`,
        createdByUid: req.user.uid,
        voucherId: voucher?.id || null
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: pur.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'ACCOUNTING',
        action: 'PAYABLE_SETTLED',
        entityId: pur.id,
        newValue: { supplierInvNo: pur.supplierInvNo, amount: pay.toNumber(), status: nextStatus },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return { purchase: updatedPurchase, payment, voucherNo: voucher?.voucherNo || null };
  });

  emitAccountingUpdate(req.companyId, result.purchase.branchId);
  return result;
}

export async function listCashbook(companyId, { branchId } = {}) {
  const branchFilter = branchId && branchId !== 'ALL' ? { branchId } : {};
  const [expenses, incomes] = await Promise.all([
    prisma.expense.findMany({
      where: { companyId, ...branchFilter },
      include: { branch: { select: { branchCode: true, name: true } } },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
      take: 100
    }),
    prisma.income.findMany({
      where: { companyId, ...branchFilter },
      include: { branch: { select: { branchCode: true, name: true } } },
      orderBy: [{ incomeDate: 'desc' }, { createdAt: 'desc' }],
      take: 100
    })
  ]);
  return { expenses, incomes };
}

export async function recordExpense(req, input, meta) {
  const branch = await prisma.branch.findFirst({
    where: { id: input.branchId, companyId: req.companyId, isActive: true }
  });
  if (!branch) throw new AppError('Branch not found', 404, 'BRANCH_NOT_FOUND');

  const amt = new Decimal(input.amount);
  const res = await prisma.$transaction(async (tx) => {
    const fy = await getActiveFY(tx, req.companyId);
    const cashOrBank = await resolveCashOrBankLedger(tx, req.companyId, branch, input.method);
    const expGroup = await tx.ledgerGroup.findUnique({
      where: { companyId_name: { companyId: req.companyId, name: 'Indirect Expenses' } }
    });

    const ledgerName = `Expense: ${input.category}`;
    let expLedger = await tx.ledger.findFirst({
      where: { companyId: req.companyId, name: { equals: ledgerName, mode: 'insensitive' } }
    });
    if (!expLedger) {
      expLedger = await tx.ledger.create({
        data: {
          companyId: req.companyId,
          ledgerGroupId: expGroup.id,
          name: ledgerName,
          nature: 'EXPENSE',
          isSystem: false
        }
      });
    }

    const voucher = await postDoubleEntryVoucher(tx, {
      companyId: req.companyId,
      branchId: branch.id,
      financialYearId: fy.id,
      type: 'PAYMENT',
      date: input.expenseDate ? new Date(input.expenseDate) : new Date(),
      narration: `${input.category}${input.description ? ` — ${input.description}` : ''}`,
      createdByUid: req.user.uid,
      entries: [
        { ledgerId: expLedger.id, debit: amt.toFixed(2) },
        { ledgerId: cashOrBank.id, credit: amt.toFixed(2) }
      ]
    });

    const expense = await tx.expense.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        locationType: branch.branchType,
        title: input.category,
        category: input.category,
        amount: amt.toFixed(2),
        method: input.method,
        expenseDate: input.expenseDate ? new Date(input.expenseDate) : new Date(),
        description: input.description || null,
        createdByUid: req.user.uid,
        voucherId: voucher.id
      },
      include: { branch: { select: { branchCode: true, name: true } } }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'ACCOUNTING',
        action: 'EXPENSE_RECORDED',
        entityId: expense.id,
        newValue: { category: expense.category, amount: amt.toNumber(), voucherNo: voucher.voucherNo },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return { expense, voucherNo: voucher.voucherNo };
  });

  emitAccountingUpdate(req.companyId, branch.id);
  return res;
}

export async function recordIncome(req, input, meta) {
  const branch = await prisma.branch.findFirst({
    where: { id: input.branchId, companyId: req.companyId, isActive: true }
  });
  if (!branch) throw new AppError('Branch not found', 404, 'BRANCH_NOT_FOUND');

  const amt = new Decimal(input.amount);
  const res = await prisma.$transaction(async (tx) => {
    const fy = await getActiveFY(tx, req.companyId);
    const cashOrBank = await resolveCashOrBankLedger(tx, req.companyId, branch, input.method);
    const incGroup = await tx.ledgerGroup.findUnique({
      where: { companyId_name: { companyId: req.companyId, name: 'Indirect Income' } }
    });

    const ledgerName = `Income: ${input.category}`;
    let incLedger = await tx.ledger.findFirst({
      where: { companyId: req.companyId, name: { equals: ledgerName, mode: 'insensitive' } }
    });
    if (!incLedger) {
      incLedger = await tx.ledger.create({
        data: {
          companyId: req.companyId,
          ledgerGroupId: incGroup.id,
          name: ledgerName,
          nature: 'INCOME',
          isSystem: false
        }
      });
    }

    const voucher = await postDoubleEntryVoucher(tx, {
      companyId: req.companyId,
      branchId: branch.id,
      financialYearId: fy.id,
      type: 'RECEIPT',
      date: input.incomeDate ? new Date(input.incomeDate) : new Date(),
      narration: `${input.category}${input.description ? ` — ${input.description}` : ''}`,
      createdByUid: req.user.uid,
      entries: [
        { ledgerId: cashOrBank.id, debit: amt.toFixed(2) },
        { ledgerId: incLedger.id, credit: amt.toFixed(2) }
      ]
    });

    const income = await tx.income.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        locationType: branch.branchType,
        title: input.category,
        category: input.category,
        amount: amt.toFixed(2),
        method: input.method,
        incomeDate: input.incomeDate ? new Date(input.incomeDate) : new Date(),
        description: input.description || null,
        createdByUid: req.user.uid,
        voucherId: voucher.id
      },
      include: { branch: { select: { branchCode: true, name: true } } }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'ACCOUNTING',
        action: 'INCOME_RECORDED',
        entityId: income.id,
        newValue: { category: income.category, amount: amt.toNumber(), voucherNo: voucher.voucherNo },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return { income, voucherNo: voucher.voucherNo };
  });

  emitAccountingUpdate(req.companyId, branch.id);
  return res;
}
