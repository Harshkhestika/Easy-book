import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextCompanySeq } from '../../utils/idGenerator.js';
import { calculateGstLines } from '../../billing/gstEngine.js';
import { postDoubleEntryVoucher } from '../../accounting/voucherEngine.js';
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

export async function listSuppliers(companyId, search) {
  const suppliers = await prisma.supplier.findMany({
    where: {
      companyId,
      ...(search?.trim()
        ? {
            OR: [
              { name: { contains: search.trim(), mode: 'insensitive' } },
              { supplierCode: { contains: search.trim(), mode: 'insensitive' } },
              { mobile: { contains: search.trim(), mode: 'insensitive' } }
            ]
          }
        : {})
    },
    include: {
      purchases: {
        where: { paymentStatus: { not: 'CANCELLED' } },
        select: { grandTotal: true, balanceDue: true }
      }
    },
    orderBy: { createdAt: 'desc' }
  });

  return suppliers.map((s) => {
    const totalPurchased = s.purchases.reduce((acc, p) => acc.plus(p.grandTotal), new Decimal(0));
    const balanceDue = s.purchases.reduce((acc, p) => acc.plus(p.balanceDue), new Decimal(0));
    const { purchases: _p, ...rest } = s;
    return {
      ...rest,
      totalPurchased: Number(totalPurchased.toFixed(2)),
      balanceDue: Number(balanceDue.toFixed(2))
    };
  });
}

export async function createSupplier(txOrPrisma, companyId, input) {
  const run = async (tx) => {
    const seq = await nextCompanySeq(tx, companyId, 'SUPPLIER');
    const supplierCode = `SUP-${String(seq).padStart(4, '0')}`;

    const creditorsGroup = await tx.ledgerGroup.findUnique({
      where: { companyId_name: { companyId, name: 'Sundry Creditors' } }
    });
    const ledger = creditorsGroup
      ? await tx.ledger.create({
          data: {
            companyId,
            ledgerGroupId: creditorsGroup.id,
            name: `${input.name} (${supplierCode})`,
            nature: 'LIABILITY'
          }
        })
      : null;

    return tx.supplier.create({
      data: {
        companyId,
        supplierCode,
        name: input.name,
        contactPerson: input.contactPerson || null,
        mobile: input.mobile || null,
        email: input.email || null,
        address: input.address || null,
        gstin: input.gstin || null,
        state: STATE_NAMES[input.stateCode] || input.state,
        stateCode: input.stateCode,
        openingBalance: input.openingBalance != null ? Number(input.openingBalance).toFixed(2) : '0.00',
        isActive: input.isActive ?? true,
        notes: input.notes || null,
        ledgerId: ledger?.id || null
      }
    });
  };

  if (txOrPrisma === prisma) return prisma.$transaction(run);
  return run(txOrPrisma);
}

export async function listPurchases(req, { search, status } = {}) {
  return prisma.purchase.findMany({
    where: {
      companyId: req.companyId,
      branchId: { in: req.scopedBranchIds },
      ...(status && status !== 'ALL' ? { paymentStatus: status } : {}),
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
      supplier: true,
      items: { include: { product: { select: { id: true, sku: true, name: true } } } }
    },
    orderBy: { purchaseDate: 'desc' }
  });
}

export async function createPurchase(req, input, meta) {
  const branchId = req.user.userType === 'OWNER'
    ? (input.branchId || req.allowedBranchIds[0])
    : req.allowedBranchIds[0];

  if (!branchId || !req.allowedBranchIds.includes(branchId)) {
    throw new AppError('Unauthorized or missing branch for purchase', 403, 'BRANCH_FORBIDDEN');
  }

  if (input.idempotencyKey) {
    const existing = await prisma.purchase.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } },
      include: { branch: true, supplier: true, items: { include: { product: true } } }
    });
    if (existing) return { purchase: existing, duplicate: true };
  }

  const created = await prisma.$transaction(async (tx) => {
    const branch = await tx.branch.findFirst({ where: { id: branchId, companyId: req.companyId, isActive: true } });
    if (!branch) throw new AppError('Active branch not found', 404, 'BRANCH_NOT_FOUND');

    if (
      branch.branchType === 'REGULAR' &&
      req.user.userType !== 'OWNER' &&
      !(req.permissionKeys || []).includes('inventory.manual_adjust_add')
    ) {
      throw new AppError(
        'Regular branch employees cannot record direct supplier purchases into branch stock. Request replenishment from a Warehouse.',
        403,
        'REGULAR_BRANCH_STOCK_INCREASE_FORBIDDEN'
      );
    }

    const fy = await getActiveFY(tx, req.companyId);

    let supplier = input.supplierId
      ? await tx.supplier.findFirst({ where: { id: input.supplierId, companyId: req.companyId } })
      : null;

    if (!supplier) {
      const supName = input.supplierName?.trim() || 'General Supplier';
      const stCode = input.supplierStateCode || branch.stateCode;
      supplier = await tx.supplier.findFirst({
        where: { companyId: req.companyId, name: { equals: supName, mode: 'insensitive' }, stateCode: stCode }
      });
      if (!supplier) {
        supplier = await createSupplier(tx, req.companyId, {
          name: supName,
          mobile: input.supplierContact || null,
          gstin: input.supplierGstin || null,
          state: STATE_NAMES[stCode] || branch.state,
          stateCode: stCode
        });
      }
    }

    const company = await tx.company.findUnique({ where: { id: req.companyId } });
    const preparedItems = [];
    for (const row of input.items) {
      const prod = await tx.product.findFirst({ where: { id: row.productId, companyId: req.companyId, isActive: true } });
      if (!prod) throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
      const unitRes = await resolveUnitQuantity(tx, {
        company,
        product: prod,
        quantity: row.quantity,
        unitSymbol: row.unitSymbol,
        enforceWholeBase: false
      });
      preparedItems.push({
        productId: prod.id,
        productName: prod.name,
        quantity: row.quantity,
        unitSymbol: unitRes.unitSymbol,
        unitConversionFactor: Number(unitRes.conversionFactor.toFixed(6)),
        baseQuantity: Number(unitRes.baseQuantity.toFixed(3)),
        rate: row.rate,
        discount: row.discount || 0,
        gstRate: row.gstRate !== undefined ? row.gstRate : Number(prod.gstRate)
      });
    }

    const calc = calculateGstLines({
      items: preparedItems,
      branchStateCode: branch.stateCode,
      placeOfSupplyCode: supplier.stateCode,
      isTaxInclusive: false
    });

    const grandTotal = new Decimal(calc.grandTotal);
    let paidAmount = input.paidAmount !== undefined
      ? new Decimal(input.paidAmount)
      : (input.paymentMethod === 'CREDIT' ? new Decimal(0) : grandTotal);
    if (paidAmount.gt(grandTotal)) paidAmount = grandTotal;
    const balanceDue = grandTotal.minus(paidAmount);

    const paymentStatus = balanceDue.eq(0)
      ? 'PAID'
      : paidAmount.gt(0)
        ? 'PARTIALLY_PAID'
        : 'CONFIRMED';

    // Double-entry Purchase Voucher
    const purchaseLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Purchase Account' } });
    const inCgstLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Input CGST' } });
    const inSgstLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Input SGST' } });
    const inIgstLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Input IGST' } });
    const roundOffLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Round Off' } });
    let cashLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, branchId: branch.id, name: { startsWith: 'Cash-in-Hand' } } });
    if (!cashLedger) {
      const cashGroup = await tx.ledgerGroup.findUnique({ where: { companyId_name: { companyId: req.companyId, name: 'Cash-in-Hand' } } });
      cashLedger = await tx.ledger.create({
        data: { companyId: req.companyId, branchId: branch.id, ledgerGroupId: cashGroup.id, name: `Cash-in-Hand (${branch.sequenceCode})`, nature: 'ASSET', isSystem: true }
      });
    }
    const bankLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Company Bank Account' } }) || cashLedger;

    const entries = [
      { ledgerId: purchaseLedger.id, debit: calc.taxableTotal }
    ];
    if (new Decimal(calc.cgstTotal).gt(0)) entries.push({ ledgerId: inCgstLedger.id, debit: calc.cgstTotal });
    if (new Decimal(calc.sgstTotal).gt(0)) entries.push({ ledgerId: inSgstLedger.id, debit: calc.sgstTotal });
    if (new Decimal(calc.igstTotal).gt(0)) entries.push({ ledgerId: inIgstLedger.id, debit: calc.igstTotal });

    const ro = new Decimal(calc.roundOff);
    if (ro.gt(0) && roundOffLedger) entries.push({ ledgerId: roundOffLedger.id, debit: ro.toFixed(2) });
    if (ro.lt(0) && roundOffLedger) entries.push({ ledgerId: roundOffLedger.id, credit: ro.abs().toFixed(2) });

    if (paidAmount.gt(0)) {
      entries.push({
        ledgerId: input.paymentMethod === 'CASH' ? cashLedger.id : bankLedger.id,
        credit: paidAmount.toFixed(2)
      });
    }
    if (balanceDue.gt(0)) {
      entries.push({
        ledgerId: supplier.ledgerId || cashLedger.id,
        credit: balanceDue.toFixed(2)
      });
    }

    const voucher = await postDoubleEntryVoucher(tx, {
      companyId: req.companyId,
      branchId: branch.id,
      financialYearId: fy.id,
      type: 'PURCHASE',
      date: input.purchaseDate ? new Date(input.purchaseDate) : new Date(),
      narration: `Purchase ${input.supplierInvNo} from ${supplier.name}`,
      createdByUid: req.user.uid,
      entries
    });

    const purchase = await tx.purchase.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        locationType: branch.branchType,
        supplierId: supplier.id,
        supplierInvNo: input.supplierInvNo,
        purchaseDate: input.purchaseDate ? new Date(input.purchaseDate) : new Date(),
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        taxableTotal: calc.taxableTotal,
        cgstTotal: calc.cgstTotal,
        sgstTotal: calc.sgstTotal,
        igstTotal: calc.igstTotal,
        grandTotal: calc.grandTotal,
        paidAmount: paidAmount.toFixed(2),
        balanceDue: balanceDue.toFixed(2),
        paymentStatus,
        paymentMethod: input.paymentMethod,
        remarks: input.remarks || null,
        idempotencyKey: input.idempotencyKey || null,
        createdByUid: req.user.uid,
        voucherId: voucher.id,
        items: {
          create: calc.items.map((it, idx) => ({
            productId: it.productId,
            quantity: it.quantity,
            unitSymbol: preparedItems[idx].unitSymbol,
            unitConversionFactor: preparedItems[idx].unitConversionFactor,
            baseQuantity: preparedItems[idx].baseQuantity,
            rate: it.rate,
            discount: it.discount,
            gstRate: it.gstRate,
            taxable: it.taxable,
            cgst: it.cgst,
            sgst: it.sgst,
            igst: it.igst,
            lineTotal: it.lineTotal
          }))
        }
      },
      include: { branch: true, supplier: true, items: { include: { product: true } } }
    });

    // Update BranchInventory in base unit (weighted average cost per base unit + increment base qty)
    for (let idx = 0; idx < calc.items.length; idx += 1) {
      const item = calc.items[idx];
      const prep = preparedItems[idx];
      const qtyIn = new Decimal(prep.baseQuantity ?? item.quantity);
      const factor = new Decimal(prep.unitConversionFactor || 1);
      const unitCost = factor.gt(0) ? new Decimal(item.rate).div(factor) : new Decimal(item.rate);
      const existingInv = await tx.branchInventory.findUnique({
        where: { branchId_productId: { branchId: branch.id, productId: item.productId } }
      });
      const oldQty = new Decimal(existingInv?.quantity || 0);
      const oldAvg = new Decimal(existingInv?.avgCost || unitCost);
      const nextQty = oldQty.plus(qtyIn);
      const nextAvg = nextQty.gt(0)
        ? oldQty.mul(oldAvg).plus(qtyIn.mul(unitCost)).div(nextQty).toDecimalPlaces(2)
        : unitCost;

      const inv = await tx.branchInventory.upsert({
        where: { branchId_productId: { branchId: branch.id, productId: item.productId } },
        update: { isAvailable: true, quantity: nextQty.toFixed(3), avgCost: nextAvg.toFixed(2) },
        create: {
          companyId: req.companyId,
          branchId: branch.id,
          productId: item.productId,
          isAvailable: true,
          quantity: nextQty.toFixed(3),
          avgCost: nextAvg.toFixed(2)
        }
      });

      await tx.stockMovement.create({
        data: {
          companyId: req.companyId,
          branchId: branch.id,
          locationType: branch.branchType,
          productId: item.productId,
          branchInventoryId: inv.id,
          type: 'PURCHASE_IN',
          quantity: qtyIn.toFixed(3),
          quantityIn: qtyIn.toFixed(3),
          quantityOut: '0.000',
          transUnitSymbol: prep.unitSymbol,
          transQuantity: Number(item.quantity).toFixed(3),
          unitConversionFactor: factor.toFixed(6),
          unitCost: unitCost.toFixed(2),
          balanceAfter: nextQty.toFixed(3),
          referenceType: 'PURCHASE',
          referenceId: purchase.id,
          sourceType: 'SUPPLIER_PURCHASE',
          sourceLocation: supplier.name,
          destinationLocation: branch.name,
          supplierId: supplier.id,
          supplierName: supplier.name,
          supplierInvoiceNo: input.supplierInvNo,
          supplierGstin: supplier.gstin || null,
          reason: `Purchase Bill ${input.supplierInvNo}`,
          responsibleUserId: req.user.id,
          createdByUid: req.user.uid
        }
      });
    }

    if (paidAmount.gt(0)) {
      await tx.payment.create({
        data: {
          companyId: req.companyId,
          branchId: branch.id,
          ledgerId: input.paymentMethod === 'CASH' ? cashLedger.id : bankLedger.id,
          direction: 'PAYMENT',
          referenceType: 'PURCHASE',
          referenceId: purchase.id,
          amount: paidAmount.toFixed(2),
          method: input.paymentMethod,
          createdByUid: req.user.uid,
          voucherId: voucher.id
        }
      });
    }

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'PURCHASE',
        action: 'PURCHASE_CONFIRMED',
        entityId: purchase.id,
        newValue: { supplierInvNo: input.supplierInvNo, grandTotal: calc.grandTotal, balanceDue: balanceDue.toFixed(2) },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return purchase;
  });

  const io = getIO();
  if (io) {
    io.to(`company:${req.companyId}:owners`).emit('purchase:created', {
      supplierInvNo: created.supplierInvNo,
      grandTotal: Number(created.grandTotal),
      branchId: created.branchId
    });
    io.to(`branch:${created.branchId}`).emit('inventory:updated', { branchId: created.branchId });
  }

  return { purchase: created, duplicate: false };
}

export async function createPurchaseReturnDebitNote(req, purchaseId, input, meta) {
  return prisma.$transaction(async (tx) => {
    const purchase = await tx.purchase.findFirst({
      where: { id: purchaseId, companyId: req.companyId },
      include: { items: true, supplier: true }
    });
    if (!purchase) throw new AppError('Purchase record not found', 404, 'NOT_FOUND');
    if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(purchase.branchId)) {
      throw new AppError('Branch access denied', 403, 'BRANCH_FORBIDDEN');
    }
    if (purchase.paymentStatus === 'RETURNED' || purchase.paymentStatus === 'CANCELLED') {
      throw new AppError('Purchase already returned or cancelled', 400, 'INVALID_STATUS');
    }

    const fy = await getActiveFY(tx, req.companyId);
    const seq = await nextCompanySeq(tx, req.companyId, 'PURCHASE_RETURN');
    const debitNoteNo = `DN-${String(seq).padStart(5, '0')}`;

    const returnLines = input.items?.length
      ? input.items
      : purchase.items.map((i) => ({ productId: i.productId, quantity: Number(i.quantity) }));

    let returnTotal = new Decimal(0);
    for (const rl of returnLines) {
      const origItem = purchase.items.find((i) => i.productId === rl.productId);
      if (!origItem) throw new AppError('Product not found in purchase record', 400, 'INVALID_ITEM');
      if (new Decimal(rl.quantity).gt(origItem.quantity)) {
        throw new AppError('Return quantity exceeds purchased quantity', 400, 'EXCEEDS_QTY');
      }

      const ratio = new Decimal(rl.quantity).div(origItem.quantity);
      returnTotal = returnTotal.plus(new Decimal(origItem.lineTotal).mul(ratio));

      const qtyDec = new Decimal(rl.quantity);
      const updated = await tx.$queryRaw`
        UPDATE "BranchInventory"
        SET "quantity" = "quantity" - ${qtyDec.toFixed(3)}::numeric, "updatedAt" = NOW()
        WHERE "branchId" = ${purchase.branchId} AND "productId" = ${rl.productId} AND "quantity" >= ${qtyDec.toFixed(3)}::numeric
        RETURNING "id", "quantity", "avgCost";
      `;
      if (!updated.length) {
        throw new AppError('Insufficient stock remaining in branch to return to supplier', 400, 'INSUFFICIENT_STOCK');
      }

      await tx.stockMovement.create({
        data: {
          companyId: req.companyId,
          branchId: purchase.branchId,
          productId: rl.productId,
          branchInventoryId: updated[0].id,
          type: 'PURCHASE_RETURN',
          quantity: qtyDec.toFixed(3),
          unitCost: Number(updated[0].avgCost),
          balanceAfter: Number(updated[0].quantity),
          referenceType: 'DEBIT_NOTE',
          referenceId: debitNoteNo,
          reason: input.reason,
          createdByUid: req.user.uid
        }
      });
    }

    returnTotal = returnTotal.toDecimalPlaces(2);

    const purchaseLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Purchase Account' } });
    const cashLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, branchId: purchase.branchId, name: { startsWith: 'Cash-in-Hand' } } });

    const dnVoucher = await postDoubleEntryVoucher(tx, {
      companyId: req.companyId,
      branchId: purchase.branchId,
      financialYearId: fy.id,
      type: 'DEBIT_NOTE',
      narration: `Debit Note ${debitNoteNo} for ${purchase.supplierInvNo}: ${input.reason}`,
      createdByUid: req.user.uid,
      entries: [
        { ledgerId: purchase.supplier.ledgerId || cashLedger.id, debit: returnTotal.toFixed(2) },
        { ledgerId: purchaseLedger.id, credit: returnTotal.toFixed(2) }
      ]
    });

    const nextDue = Decimal.max(0, new Decimal(purchase.balanceDue).minus(returnTotal));
    await tx.purchase.update({
      where: { id: purchase.id },
      data: {
        paymentStatus: 'RETURNED',
        balanceDue: nextDue.toFixed(2)
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: purchase.branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'PURCHASE',
        action: 'DEBIT_NOTE_ISSUED',
        entityId: purchase.id,
        newValue: { debitNoteNo, returnAmount: returnTotal.toFixed(2), reason: input.reason },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return { debitNoteNo, voucherNo: dnVoucher.voucherNo, returnAmount: Number(returnTotal) };
  });
}
