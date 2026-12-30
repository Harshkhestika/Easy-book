import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextCompanySeq } from '../../utils/idGenerator.js';
import { calculateGstLines } from '../../billing/gstEngine.js';
import { postDoubleEntryVoucher, reversePostedVoucherTx } from '../../accounting/voucherEngine.js';
import { resolveUnitQuantity } from '../../utils/unitConversion.js';
import { getIO } from '../../sockets/index.js';

const STATE_NAMES = {
  '07': 'Delhi',
  '08': 'Rajasthan',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '24': 'Gujarat',
  '09': 'Uttar Pradesh',
  '33': 'Tamil Nadu',
  '06': 'Haryana'
};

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

async function nextInvoiceNumber(tx, companyId, branch, fy) {
  const rows = await tx.$queryRaw`
    INSERT INTO "InvoiceSequence" ("id", "companyId", "branchId", "financialYearId", "lastNumber")
    VALUES (gen_random_uuid()::text, ${companyId}, ${branch.id}, ${fy.id}, 1)
    ON CONFLICT ("companyId", "branchId", "financialYearId")
    DO UPDATE SET "lastNumber" = "InvoiceSequence"."lastNumber" + 1
    RETURNING "lastNumber";
  `;
  const seq = Number(rows[0].lastNumber);
  return `${branch.branchCode}/${fy.label}/${String(seq).padStart(5, '0')}`;
}

export async function listCustomers(companyId, search) {
  const customers = await prisma.customer.findMany({
    where: {
      companyId,
      ...(search?.trim()
        ? {
            OR: [
              { name: { contains: search.trim(), mode: 'insensitive' } },
              { customerCode: { contains: search.trim(), mode: 'insensitive' } },
              { mobile: { contains: search.trim(), mode: 'insensitive' } }
            ]
          }
        : {})
    },
    include: {
      salesInvoices: {
        where: { status: { notIn: ['DRAFT', 'CANCELLED'] } },
        select: { grandTotal: true, balanceDue: true }
      }
    },
    orderBy: { createdAt: 'desc' }
  });

  return customers.map((c) => {
    const totalBilled = c.salesInvoices.reduce((s, i) => s.plus(i.grandTotal), new Decimal(0));
    const balanceDue = c.salesInvoices.reduce((s, i) => s.plus(i.balanceDue), new Decimal(0));
    const { salesInvoices: _si, ...rest } = c;
    return {
      ...rest,
      totalBilled: Number(totalBilled.toFixed(2)),
      balanceDue: Number(balanceDue.toFixed(2))
    };
  });
}

export async function createCustomer(txOrPrisma, companyId, input) {
  const run = async (tx) => {
    const seq = await nextCompanySeq(tx, companyId, 'CUSTOMER');
    const customerCode = `CUS-${String(seq).padStart(4, '0')}`;

    const debtorsGroup = await tx.ledgerGroup.findUnique({
      where: { companyId_name: { companyId, name: 'Sundry Debtors' } }
    });
    const ledger = debtorsGroup
      ? await tx.ledger.create({
          data: {
            companyId,
            ledgerGroupId: debtorsGroup.id,
            name: `${input.name} (${customerCode})`,
            nature: 'ASSET'
          }
        })
      : null;

    return tx.customer.create({
      data: {
        companyId,
        customerCode,
        name: input.name,
        mobile: input.mobile || null,
        email: input.email || null,
        address: input.address || null,
        gstin: input.gstin || null,
        state: STATE_NAMES[input.stateCode] || input.state,
        stateCode: input.stateCode,
        ledgerId: ledger?.id || null
      }
    });
  };

  if (txOrPrisma === prisma) {
    return prisma.$transaction(run);
  }
  return run(txOrPrisma);
}

export async function listInvoices(req, { search, status, saleChannel, startDate, endDate } = {}) {
  return prisma.salesInvoice.findMany({
    where: {
      companyId: req.companyId,
      branchId: { in: req.scopedBranchIds },
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(saleChannel && saleChannel !== 'ALL' ? { saleChannel } : {}),
      ...(startDate || endDate
        ? {
            invoiceDate: {
              ...(startDate ? { gte: new Date(startDate) } : {}),
              ...(endDate ? { lte: new Date(`${endDate}T23:59:59.999Z`) } : {})
            }
          }
        : {}),
      ...(search?.trim()
        ? {
            OR: [
              { invoiceNo: { contains: search.trim(), mode: 'insensitive' } },
              { customer: { name: { contains: search.trim(), mode: 'insensitive' } } },
              { customer: { mobile: { contains: search.trim(), mode: 'insensitive' } } }
            ]
          }
        : {})
    },
    include: {
      branch: { select: { id: true, branchCode: true, name: true } },
      customer: true,
      items: { include: { product: { select: { id: true, sku: true, name: true } } } }
    },
    orderBy: { invoiceDate: 'desc' }
  });
}

export async function getInvoiceById(req, invoiceId) {
  const invoice = await prisma.salesInvoice.findFirst({
    where: { id: invoiceId, companyId: req.companyId },
    include: {
      company: true,
      branch: true,
      customer: true,
      items: { include: { product: true } },
      salesReturns: true
    }
  });
  if (!invoice) throw new AppError('Invoice not found', 404, 'NOT_FOUND');
  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(invoice.branchId)) {
    throw new AppError('Access to branch invoice denied', 403, 'BRANCH_FORBIDDEN');
  }
  return invoice;
}

async function finalizeInvoiceConfirmation(tx, { company, branch, fy, customer, invoice, calc, paymentMethod, amountPaidInput, actorUid }) {
  // 1. Atomic branch stock deduction (always in base units!)
  for (const item of calc.items) {
    const qtyDec = new Decimal(item.baseQuantity ?? item.quantity);
    let updatedRow;
    if (!company.allowNegativeStock) {
      const updated = await tx.$queryRaw`
        UPDATE "BranchInventory"
        SET "quantity" = "quantity" - ${qtyDec.toFixed(3)}::numeric, "updatedAt" = NOW()
        WHERE "branchId" = ${branch.id} AND "productId" = ${item.productId} AND "isAvailable" = true AND "quantity" >= ${qtyDec.toFixed(3)}::numeric
        RETURNING "id", "quantity", "avgCost";
      `;
      if (!updated.length) {
        throw new AppError(`Insufficient stock in ${branch.name} for product ${item.productName}`, 400, 'INSUFFICIENT_STOCK');
      }
      updatedRow = updated[0];
    } else {
      updatedRow = await tx.branchInventory.update({
        where: { branchId_productId: { branchId: branch.id, productId: item.productId } },
        data: { quantity: { decrement: Number(qtyDec.toFixed(3)) } }
      });
    }

    await tx.stockMovement.create({
      data: {
        companyId: company.id,
        branchId: branch.id,
        locationType: branch.branchType,
        productId: item.productId,
        branchInventoryId: updatedRow.id,
        type: 'SALE_OUT',
        quantity: qtyDec.toFixed(3),
        quantityIn: '0.000',
        quantityOut: qtyDec.toFixed(3),
        transUnitSymbol: item.unitSymbol || null,
        transQuantity: Number(item.quantity).toFixed(3),
        unitConversionFactor: item.unitConversionFactor != null ? Number(item.unitConversionFactor).toFixed(6) : '1.000000',
        unitCost: Number(updatedRow.avgCost),
        balanceAfter: Number(updatedRow.quantity),
        referenceType: 'SALES_INVOICE',
        referenceId: invoice.id,
        sourceLocation: branch.name,
        destinationLocation: customer.name,
        sourceRefId: invoice.invoiceNo,
        reason: `${branch.branchType === 'WAREHOUSE' ? 'Warehouse Direct Sale' : 'Branch Sale'} ${invoice.invoiceNo}`,
        responsibleUserId: actorUid,
        createdByUid: actorUid
      }
    });

    if (new Decimal(updatedRow.quantity).lte(item.minStockLevel)) {
      const owner = await tx.user.findFirst({ where: { companyId: company.id, userType: 'OWNER' } });
      if (owner) {
        await tx.notification.create({
          data: {
            companyId: company.id,
            recipientUserId: owner.id,
            type: 'LOW_STOCK',
            title: `Low Stock Alert: ${item.productName}`,
            message: `Stock in ${branch.name} dropped to ${updatedRow.quantity} after ${invoice.invoiceNo}.`,
            metadata: { branchId: branch.id, productId: item.productId }
          }
        });
      }
    }
  }

  // 2. Compute Payment & Balance Due
  const grandTotal = new Decimal(calc.grandTotal);
  let amountPaid = amountPaidInput !== undefined
    ? new Decimal(amountPaidInput)
    : (paymentMethod === 'CREDIT' ? new Decimal(0) : grandTotal);
  if (amountPaid.gt(grandTotal)) amountPaid = grandTotal;
  const balanceDue = grandTotal.minus(amountPaid);

  const finalStatus = balanceDue.eq(0)
    ? 'PAID'
    : amountPaid.gt(0)
      ? 'PARTIALLY_PAID'
      : 'CONFIRMED';

  // 3. Post Double-Entry Accounting Voucher
  let cashLedger = await tx.ledger.findFirst({
    where: { companyId: company.id, branchId: branch.id, name: { startsWith: 'Cash-in-Hand' } }
  });
  if (!cashLedger) {
    const cashGroup = await tx.ledgerGroup.findUnique({
      where: { companyId_name: { companyId: company.id, name: 'Cash-in-Hand' } }
    });
    cashLedger = await tx.ledger.create({
      data: { companyId: company.id, branchId: branch.id, ledgerGroupId: cashGroup.id, name: `Cash-in-Hand (${branch.sequenceCode})`, nature: 'ASSET', isSystem: true }
    });
  }
  const bankLedger = await tx.ledger.findFirst({ where: { companyId: company.id, name: 'Company Bank Account' } }) || cashLedger;
  const salesLedger = await tx.ledger.findFirst({ where: { companyId: company.id, name: 'Sales Account' } });
  const cgstLedger = await tx.ledger.findFirst({ where: { companyId: company.id, name: 'Output CGST' } });
  const sgstLedger = await tx.ledger.findFirst({ where: { companyId: company.id, name: 'Output SGST' } });
  const igstLedger = await tx.ledger.findFirst({ where: { companyId: company.id, name: 'Output IGST' } });
  const roundOffLedger = await tx.ledger.findFirst({ where: { companyId: company.id, name: 'Round Off' } });

  const entries = [];
  if (amountPaid.gt(0)) {
    entries.push({
      ledgerId: paymentMethod === 'CASH' ? cashLedger.id : bankLedger.id,
      debit: amountPaid.toFixed(2)
    });
  }
  if (balanceDue.gt(0)) {
    entries.push({
      ledgerId: customer.ledgerId || cashLedger.id,
      debit: balanceDue.toFixed(2)
    });
  }
  entries.push({ ledgerId: salesLedger.id, credit: calc.taxableTotal });
  if (new Decimal(calc.cgstTotal).gt(0)) entries.push({ ledgerId: cgstLedger.id, credit: calc.cgstTotal });
  if (new Decimal(calc.sgstTotal).gt(0)) entries.push({ ledgerId: sgstLedger.id, credit: calc.sgstTotal });
  if (new Decimal(calc.igstTotal).gt(0)) entries.push({ ledgerId: igstLedger.id, credit: calc.igstTotal });

  const ro = new Decimal(calc.roundOff);
  if (ro.gt(0) && roundOffLedger) entries.push({ ledgerId: roundOffLedger.id, credit: ro.toFixed(2) });
  if (ro.lt(0) && roundOffLedger) entries.push({ ledgerId: roundOffLedger.id, debit: ro.abs().toFixed(2) });

  const voucher = await postDoubleEntryVoucher(tx, {
    companyId: company.id,
    branchId: branch.id,
    financialYearId: fy.id,
    type: 'SALES',
    narration: `Sales Invoice ${invoice.invoiceNo} (${customer.name})`,
    createdByUid: actorUid,
    entries
  });

  if (amountPaid.gt(0)) {
    await tx.payment.create({
      data: {
        companyId: company.id,
        branchId: branch.id,
        ledgerId: paymentMethod === 'CASH' ? cashLedger.id : bankLedger.id,
        direction: 'RECEIPT',
        referenceType: 'SALES_INVOICE',
        referenceId: invoice.id,
        amount: amountPaid.toFixed(2),
        method: paymentMethod,
        createdByUid: actorUid,
        voucherId: voucher.id
      }
    });
  }

  return tx.salesInvoice.update({
    where: { id: invoice.id },
    data: {
      status: finalStatus,
      amountPaid: amountPaid.toFixed(2),
      balanceDue: balanceDue.toFixed(2),
      voucherId: voucher.id
    },
    include: {
      branch: true,
      customer: true,
      items: { include: { product: true } }
    }
  });
}

export async function createInvoice(req, input, meta) {
  const branchId = req.user.userType === 'OWNER'
    ? (input.branchId || req.allowedBranchIds[0])
    : req.allowedBranchIds[0];

  if (!branchId || !req.allowedBranchIds.includes(branchId)) {
    throw new AppError('Unauthorized or missing branch for billing', 403, 'BRANCH_FORBIDDEN');
  }

  if (input.idempotencyKey) {
    const existing = await prisma.salesInvoice.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } },
      include: { branch: true, customer: true, items: { include: { product: true } } }
    });
    if (existing) {
      return { ...existing, duplicate: true };
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const company = await tx.company.findUnique({ where: { id: req.companyId } });
    const branch = await tx.branch.findFirst({ where: { id: branchId, companyId: req.companyId, isActive: true } });
    if (!branch) throw new AppError('Active branch not found', 404, 'BRANCH_NOT_FOUND');

    const isWarehouseSale = branch.branchType === 'WAREHOUSE';
    if (isWarehouseSale) {
      if (!company.allowWarehouseDirectSales) {
        throw new AppError('Direct Warehouse Customer Sales are disabled by the Company Owner', 403, 'WAREHOUSE_DIRECT_SALES_DISABLED');
      }
      if (
        req.user.userType !== 'OWNER' &&
        !(req.permissionKeys || []).includes('warehouse.sale') &&
        !(req.permissionKeys || []).includes('billing.create')
      ) {
        throw new AppError('Missing warehouse.sale permission for direct warehouse sales', 403, 'FORBIDDEN');
      }
    }

    const fy = await getActiveFY(tx, req.companyId);

    let customer = input.customerId
      ? await tx.customer.findFirst({ where: { id: input.customerId, companyId: req.companyId } })
      : null;

    if (!customer) {
      const custName = input.customerName?.trim() || 'Walk-in Customer';
      const stateCode = input.placeOfSupplyCode || branch.stateCode;
      customer = await tx.customer.findFirst({
        where: { companyId: req.companyId, name: { equals: custName, mode: 'insensitive' }, stateCode }
      });
      if (!customer) {
        customer = await createCustomer(tx, req.companyId, {
          name: custName,
          mobile: input.customerMobile || null,
          address: input.customerAddress || null,
          gstin: input.customerGstin || null,
          state: input.placeOfSupply || STATE_NAMES[stateCode] || branch.state,
          stateCode
        });
      }
    }

    const posCode = input.placeOfSupplyCode || customer.stateCode || branch.stateCode;
    const posState = input.placeOfSupply || STATE_NAMES[posCode] || customer.state || branch.state;

    // Resolve products + unit conversion (preserving branch-specific selling price override if configured)
    const preparedItems = [];
    for (const row of input.items) {
      const [prod, branchInv] = await Promise.all([
        tx.product.findFirst({ where: { id: row.productId, companyId: req.companyId, isActive: true } }),
        tx.branchInventory.findUnique({ where: { branchId_productId: { branchId: branch.id, productId: row.productId } } })
      ]);
      if (!prod) throw new AppError('One or more products not found', 404, 'PRODUCT_NOT_FOUND');

      const unitRes = await resolveUnitQuantity(tx, {
        company,
        product: prod,
        quantity: row.quantity,
        unitSymbol: row.unitSymbol,
        enforceWholeBase: true
      });
      const baseSellingPrice = branchInv?.branchSellingPrice != null
        ? Number(branchInv.branchSellingPrice)
        : Number(prod.sellingPrice);
      const defaultUnitPrice = Number(new Decimal(baseSellingPrice).mul(unitRes.conversionFactor).toFixed(2));

      preparedItems.push({
        productId: prod.id,
        productName: prod.name,
        hsnCode: prod.hsnCode,
        unitSymbol: unitRes.unitSymbol,
        unitConversionFactor: Number(unitRes.conversionFactor.toFixed(6)),
        baseQuantity: Number(unitRes.baseQuantity.toFixed(3)),
        minStockLevel: prod.minStockLevel,
        quantity: row.quantity,
        rate: row.rate !== undefined ? row.rate : defaultUnitPrice,
        discount: row.discount || 0,
        gstRate: row.gstRate !== undefined ? row.gstRate : Number(prod.gstRate)
      });
    }

    const calc = calculateGstLines({
      items: preparedItems,
      branchStateCode: branch.stateCode,
      placeOfSupplyCode: posCode,
      isTaxInclusive: input.isTaxInclusive
    });
    calc.items = calc.items.map((it, idx) => ({
      ...it,
      unitConversionFactor: preparedItems[idx].unitConversionFactor,
      baseQuantity: preparedItems[idx].baseQuantity
    }));

    const invoiceNo = await nextInvoiceNumber(tx, req.companyId, branch, fy);

    const draftInvoice = await tx.salesInvoice.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        locationType: branch.branchType,
        saleChannel: isWarehouseSale ? 'WAREHOUSE_DIRECT_SALE' : 'BRANCH_SALE',
        customerId: customer.id,
        invoiceNo,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        placeOfSupply: posState,
        placeOfSupplyCode: posCode,
        isTaxInclusive: input.isTaxInclusive,
        taxableTotal: calc.taxableTotal,
        discountTotal: calc.discountTotal,
        cgstTotal: calc.cgstTotal,
        sgstTotal: calc.sgstTotal,
        igstTotal: calc.igstTotal,
        roundOff: calc.roundOff,
        grandTotal: calc.grandTotal,
        amountPaid: 0,
        cashTendered: input.cashTendered != null ? Number(input.cashTendered).toFixed(2) : null,
        balanceDue: calc.grandTotal,
        paymentMethod: input.paymentMethod,
        deliveryRef: input.deliveryRef?.trim() || null,
        idempotencyKey: input.idempotencyKey || null,
        status: 'DRAFT',
        notes: input.notes || null,
        createdByUid: req.user.uid,
        items: {
          create: calc.items.map((it) => ({
            productId: it.productId,
            hsnCode: it.hsnCode,
            unitSymbol: it.unitSymbol,
            quantity: it.quantity,
            unitConversionFactor: it.unitConversionFactor,
            baseQuantity: it.baseQuantity,
            rate: it.rate,
            discount: it.discount,
            taxable: it.taxable,
            gstRate: it.gstRate,
            cgst: it.cgst,
            sgst: it.sgst,
            igst: it.igst,
            lineTotal: it.lineTotal
          }))
        }
      },
      include: { branch: true, customer: true, items: { include: { product: true } } }
    });

    let finalInvoice = draftInvoice;
    if (input.action === 'CONFIRM') {
      finalInvoice = await finalizeInvoiceConfirmation(tx, {
        company,
        branch,
        fy,
        customer,
        invoice: draftInvoice,
        calc,
        paymentMethod: input.paymentMethod,
        amountPaidInput: input.amountPaid,
        actorUid: req.user.uid
      });
    }

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'BILLING',
        action: input.action === 'CONFIRM' ? 'INVOICE_CONFIRMED' : 'INVOICE_DRAFT_SAVED',
        entityId: finalInvoice.id,
        newValue: { invoiceNo, grandTotal: calc.grandTotal, status: finalInvoice.status },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return finalInvoice;
  });

  if (created.status !== 'DRAFT') {
    const io = getIO();
    if (io) {
      io.to(`company:${req.companyId}:owners`).emit('invoice:created', {
        invoiceNo: created.invoiceNo,
        grandTotal: Number(created.grandTotal),
        branchId: created.branchId,
        branchName: created.branch.name
      });
      io.to(`branch:${created.branchId}`).emit('inventory:updated', { branchId: created.branchId });
    }
  }

  return created;
}

export async function confirmDraftInvoice(req, invoiceId, meta) {
  const confirmed = await prisma.$transaction(async (tx) => {
    const invoice = await tx.salesInvoice.findFirst({
      where: { id: invoiceId, companyId: req.companyId },
      include: { branch: true, customer: true, items: { include: { product: true } } }
    });
    if (!invoice) throw new AppError('Invoice not found', 404, 'NOT_FOUND');
    if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(invoice.branchId)) {
      throw new AppError('Branch access denied', 403, 'BRANCH_FORBIDDEN');
    }
    if (invoice.status !== 'DRAFT') {
      throw new AppError('Only DRAFT invoices can be confirmed', 400, 'INVALID_STATUS');
    }

    const company = await tx.company.findUnique({ where: { id: req.companyId } });
    const fy = await getActiveFY(tx, req.companyId);

    const calc = {
      taxableTotal: invoice.taxableTotal.toFixed(2),
      discountTotal: invoice.discountTotal.toFixed(2),
      cgstTotal: invoice.cgstTotal.toFixed(2),
      sgstTotal: invoice.sgstTotal.toFixed(2),
      igstTotal: invoice.igstTotal.toFixed(2),
      roundOff: invoice.roundOff.toFixed(2),
      grandTotal: invoice.grandTotal.toFixed(2),
      items: invoice.items.map((it) => ({
        productId: it.productId,
        productName: it.product.name,
        minStockLevel: it.product.minStockLevel,
        unitSymbol: it.unitSymbol,
        unitConversionFactor: it.unitConversionFactor ? Number(it.unitConversionFactor) : 1,
        baseQuantity: it.baseQuantity ? Number(it.baseQuantity).toFixed(3) : it.quantity.toFixed(3),
        quantity: it.quantity.toFixed(3)
      }))
    };

    const result = await finalizeInvoiceConfirmation(tx, {
      company,
      branch: invoice.branch,
      fy,
      customer: invoice.customer,
      invoice,
      calc,
      paymentMethod: invoice.paymentMethod,
      amountPaidInput: invoice.paymentMethod === 'CREDIT' ? 0 : Number(invoice.grandTotal),
      actorUid: req.user.uid
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: invoice.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'BILLING',
        action: 'DRAFT_INVOICE_CONFIRMED',
        entityId: invoice.id,
        newValue: { invoiceNo: invoice.invoiceNo, status: result.status },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return result;
  });

  const io = getIO();
  if (io) {
    io.to(`company:${req.companyId}:owners`).emit('invoice:created', {
      invoiceNo: confirmed.invoiceNo,
      grandTotal: Number(confirmed.grandTotal),
      branchId: confirmed.branchId
    });
  }

  return confirmed;
}

export async function cancelInvoice(req, invoiceId, reason, meta) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.salesInvoice.findFirst({
      where: { id: invoiceId, companyId: req.companyId },
      include: { items: true }
    });
    if (!invoice) throw new AppError('Invoice not found', 404, 'NOT_FOUND');
    if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(invoice.branchId)) {
      throw new AppError('Branch access denied', 403, 'BRANCH_FORBIDDEN');
    }
    if (invoice.status === 'CANCELLED') {
      throw new AppError('Invoice is already cancelled', 400, 'ALREADY_CANCELLED');
    }

    const wasConfirmed = invoice.status !== 'DRAFT';
    if (wasConfirmed) {
      // Restore branch inventory using preserved historical baseQuantity / conversionFactor
      for (const item of invoice.items) {
        const restoreBaseQty = item.baseQuantity != null
          ? Number(item.baseQuantity)
          : Number(new Decimal(item.quantity).mul(item.unitConversionFactor || 1).toFixed(3));
        const inv = await tx.branchInventory.update({
          where: { branchId_productId: { branchId: invoice.branchId, productId: item.productId } },
          data: { quantity: { increment: restoreBaseQty } }
        });
        await tx.stockMovement.create({
          data: {
            companyId: req.companyId,
            branchId: invoice.branchId,
            productId: item.productId,
            branchInventoryId: inv.id,
            type: 'SALES_RETURN',
            quantity: restoreBaseQty,
            quantityIn: restoreBaseQty,
            transUnitSymbol: item.unitSymbol,
            transQuantity: item.quantity,
            unitConversionFactor: item.unitConversionFactor ?? 1,
            unitCost: inv.avgCost,
            balanceAfter: inv.quantity,
            referenceType: 'INVOICE_CANCELLED',
            referenceId: invoice.id,
            reason: `Cancelled ${invoice.invoiceNo}: ${reason}`,
            createdByUid: req.user.uid
          }
        });
      }

      if (invoice.voucherId) {
        await reversePostedVoucherTx(tx, {
          companyId: req.companyId,
          voucherId: invoice.voucherId,
          actorUid: req.user.uid,
          reason
        });
      }
    }

    const updated = await tx.salesInvoice.update({
      where: { id: invoice.id },
      data: {
        status: 'CANCELLED',
        balanceDue: 0,
        notes: `${invoice.notes ? `${invoice.notes} | ` : ''}CANCELLED: ${reason}`
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: invoice.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'BILLING',
        action: 'INVOICE_CANCELLED',
        entityId: invoice.id,
        previousValue: { status: invoice.status },
        newValue: { status: 'CANCELLED', reason },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return updated;
  });
}

export async function createSalesReturn(req, invoiceId, input, meta) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.salesInvoice.findFirst({
      where: { id: invoiceId, companyId: req.companyId },
      include: { items: true, branch: true, customer: true }
    });
    if (!invoice) throw new AppError('Invoice not found', 404, 'NOT_FOUND');
    if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(invoice.branchId)) {
      throw new AppError('Branch access denied', 403, 'BRANCH_FORBIDDEN');
    }
    if (!['CONFIRMED', 'PARTIALLY_PAID', 'PAID'].includes(invoice.status)) {
      throw new AppError('Only confirmed/paid invoices can be returned', 400, 'INVALID_STATUS');
    }

    const fy = await getActiveFY(tx, req.companyId);
    const seq = await nextCompanySeq(tx, req.companyId, 'SALES_RETURN');
    const returnNo = `RET-${String(seq).padStart(5, '0')}`;
    const creditNoteNo = `CN-${String(seq).padStart(5, '0')}`;

    // Full or partial return
    const returnLines = input.items?.length ? input.items : invoice.items.map((i) => ({ productId: i.productId, quantity: Number(i.quantity) }));
    let refundTotal = new Decimal(0);

    for (const rl of returnLines) {
      const origItem = invoice.items.find((i) => i.productId === rl.productId);
      if (!origItem) throw new AppError('Returned product not in original invoice', 400, 'INVALID_RETURN_ITEM');
      if (new Decimal(rl.quantity).gt(origItem.quantity)) {
        throw new AppError('Return quantity exceeds sold quantity', 400, 'EXCEEDS_SOLD_QTY');
      }

      const ratio = new Decimal(rl.quantity).div(origItem.quantity);
      refundTotal = refundTotal.plus(new Decimal(origItem.lineTotal).mul(ratio));

      // Use original invoice line historical unitConversionFactor to restore exact base units!
      const origFactor = new Decimal(origItem.unitConversionFactor || 1);
      const restoreBaseQty = Number(new Decimal(rl.quantity).mul(origFactor).toFixed(3));

      const inv = await tx.branchInventory.update({
        where: { branchId_productId: { branchId: invoice.branchId, productId: rl.productId } },
        data: { quantity: { increment: restoreBaseQty } }
      });

      await tx.stockMovement.create({
        data: {
          companyId: req.companyId,
          branchId: invoice.branchId,
          productId: rl.productId,
          branchInventoryId: inv.id,
          type: 'SALES_RETURN',
          quantity: restoreBaseQty,
          quantityIn: restoreBaseQty,
          transUnitSymbol: origItem.unitSymbol,
          transQuantity: rl.quantity,
          unitConversionFactor: origFactor.toFixed(6),
          unitCost: inv.avgCost,
          balanceAfter: inv.quantity,
          referenceType: 'SALES_RETURN',
          referenceId: returnNo,
          reason: input.reason,
          createdByUid: req.user.uid
        }
      });
    }

    refundTotal = refundTotal.toDecimalPlaces(2);

    const salesLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Sales Account' } });
    const cashLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, branchId: invoice.branchId, name: { startsWith: 'Cash-in-Hand' } } });

    await postDoubleEntryVoucher(tx, {
      companyId: req.companyId,
      branchId: invoice.branchId,
      financialYearId: fy.id,
      type: 'CREDIT_NOTE',
      narration: `Credit Note ${creditNoteNo} for ${invoice.invoiceNo}: ${input.reason}`,
      createdByUid: req.user.uid,
      entries: [
        { ledgerId: salesLedger.id, debit: refundTotal.toFixed(2) },
        { ledgerId: invoice.customer.ledgerId || cashLedger.id, credit: refundTotal.toFixed(2) }
      ]
    });

    const salesReturn = await tx.salesReturn.create({
      data: {
        companyId: req.companyId,
        branchId: invoice.branchId,
        salesInvoiceId: invoice.id,
        returnNo,
        reason: input.reason,
        refundAmount: refundTotal.toFixed(2),
        creditNoteNo,
        createdByUid: req.user.uid
      }
    });

    await tx.salesInvoice.update({
      where: { id: invoice.id },
      data: { status: 'RETURNED' }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: invoice.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'BILLING',
        action: 'SALES_RETURN_CREATED',
        entityId: salesReturn.id,
        newValue: { returnNo, creditNoteNo, refundAmount: refundTotal.toFixed(2) },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return salesReturn;
  });
}
