import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextYearlyCompanyDocNo } from '../../utils/idGenerator.js';
import { resolveUnitQuantity } from '../../utils/unitConversion.js';
import { calculateGstLines } from '../../billing/gstEngine.js';
import { postDoubleEntryVoucher } from '../../accounting/voucherEngine.js';
import { createSupplier } from '../purchases/purchases.service.js';
import { buildCsvBuffer, buildExcelBuffer, buildPdfBuffer } from '../../utils/exportBuffers.js';
import { getIO } from '../../sockets/index.js';

const BULK_INWARD_INCLUDE = {
  warehouse: { select: { id: true, branchCode: true, warehouseCode: true, name: true, city: true, stateCode: true, state: true } },
  items: {
    include: {
      product: { select: { id: true, sku: true, name: true, unitSymbol: true, gstRate: true, purchasePrice: true } }
    }
  }
};

function emitInventoryUpdate(companyId, branchId, payload = {}) {
  const io = getIO();
  if (!io) return;
  io.to(`company:${companyId}`).emit('inventory:updated', { branchId, ...payload });
  io.to(`company:${companyId}`).emit('warehouse:stock_updated', { branchId, ...payload });
}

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

async function resolveOrCreateSupplier(tx, { companyId, branch, input }) {
  let supplier = input.supplierId
    ? await tx.supplier.findFirst({ where: { id: input.supplierId, companyId } })
    : null;

  if (!supplier) {
    const supName = (input.supplierName || 'General Supplier').trim();
    const stCode = input.supplierStateCode || branch.stateCode;
    supplier = await tx.supplier.findFirst({
      where: { companyId, name: { equals: supName, mode: 'insensitive' }, stateCode: stCode }
    });
    if (!supplier) {
      supplier = await createSupplier(tx, companyId, {
        name: supName,
        mobile: input.supplierContact || null,
        gstin: input.supplierGstin || null,
        state: branch.state || 'Maharashtra',
        stateCode: stCode
      });
    }
  }
  return supplier;
}

async function executeConfirmBulkInward(tx, { req, company, branch, inwardDoc, itemsPrepared, calc, supplier, paidAmount, balanceDue, paymentStatus, otherCharges, meta }) {
  const fy = await getActiveFY(tx, req.companyId);
  const totalTaxable = new Decimal(calc.taxableTotal || 0);

  for (let idx = 0; idx < itemsPrepared.length; idx += 1) {
    const row = itemsPrepared[idx];
    const calcItem = calc.items[idx];

    const lockedRows = await tx.$queryRaw`
      SELECT id, quantity, "avgCost"
      FROM "BranchInventory"
      WHERE "branchId" = ${branch.id} AND "productId" = ${row.product.id}
      FOR UPDATE
    `;
    const existingInv = lockedRows[0];

    const qtyBase = row.baseQuantity;
    const lineTaxable = new Decimal(calcItem.taxable);
    const shareOfOther = totalTaxable.gt(0)
      ? lineTaxable.div(totalTaxable).mul(otherCharges)
      : new Decimal(otherCharges).div(itemsPrepared.length);
    const effectiveTotalCostForLine = lineTaxable.plus(shareOfOther);
    const effectiveBaseUnitCost = qtyBase.gt(0)
      ? effectiveTotalCostForLine.div(qtyBase).toDecimalPlaces(2)
      : new Decimal(row.product.purchasePrice || 0);

    const oldQty = new Decimal(existingInv?.quantity || 0);
    const oldAvg = new Decimal(existingInv?.avgCost || row.product.purchasePrice || 0);
    const newQty = oldQty.plus(qtyBase);
    const newAvgCost = newQty.gt(0)
      ? oldQty.mul(oldAvg).plus(qtyBase.mul(effectiveBaseUnitCost)).div(newQty).toDecimalPlaces(2)
      : effectiveBaseUnitCost;

    const inv = await tx.branchInventory.upsert({
      where: { branchId_productId: { branchId: branch.id, productId: row.product.id } },
      update: {
        isAvailable: true,
        quantity: newQty.toFixed(3),
        avgCost: newAvgCost.toFixed(2)
      },
      create: {
        companyId: req.companyId,
        branchId: branch.id,
        productId: row.product.id,
        isAvailable: true,
        quantity: newQty.toFixed(3),
        avgCost: newAvgCost.toFixed(2)
      }
    });

    await tx.stockMovement.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        locationType: branch.branchType,
        productId: row.product.id,
        branchInventoryId: inv.id,
        type: 'PURCHASE_IN',
        quantity: qtyBase.toFixed(3),
        quantityIn: qtyBase.toFixed(3),
        quantityOut: '0.000',
        transUnitSymbol: row.unitSymbol,
        transQuantity: row.quantity.toFixed(3),
        unitConversionFactor: row.conversionFactor.toFixed(6),
        unitCost: effectiveBaseUnitCost.toFixed(2),
        balanceAfter: newQty.toFixed(3),
        referenceType: 'BULK_INWARD',
        referenceId: inwardDoc.inwardNo,
        sourceType: 'SUPPLIER_PURCHASE',
        sourceLocation: supplier.name,
        destinationLocation: branch.name,
        sourceRefId: inwardDoc.supplierInvNo,
        supplierId: supplier.id,
        supplierName: supplier.name,
        supplierInvoiceNo: inwardDoc.supplierInvNo,
        batchNumber: row.batchNumber,
        expiryDate: row.expiryDate,
        documentUrl: inwardDoc.documentUrl,
        reason: `Bulk stock inward ${inwardDoc.inwardNo} (${row.quantity.toFixed(2)} ${row.unitSymbol} -> ${qtyBase.toFixed(2)} ${row.product.unitSymbol})`,
        responsibleUserId: req.user.id,
        createdByUid: req.user.uid
      }
    });
  }

  let purchaseId = null;
  let voucherId = null;

  if (inwardDoc.createPurchaseRecord !== false) {
    const dupPurchase = await tx.purchase.findFirst({
      where: {
        companyId: req.companyId,
        supplierId: supplier.id,
        supplierInvNo: inwardDoc.supplierInvNo
      }
    });
    if (dupPurchase) {
      throw new AppError(
        `Supplier invoice ${inwardDoc.supplierInvNo} has already been recorded for ${supplier.name}. Use a unique supplier invoice number.`,
        409,
        'DUPLICATE_SUPPLIER_INVOICE'
      );
    }

    const purchaseLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Purchase Account' } });
    const inCgstLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Input CGST' } });
    const inSgstLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Input SGST' } });
    const inIgstLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Input IGST' } });
    const roundOffLedger = await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Round Off' } });
    let cashLedger = await tx.ledger.findFirst({
      where: { companyId: req.companyId, branchId: branch.id, name: { startsWith: 'Cash-in-Hand' } }
    });
    if (!cashLedger) {
      const cashGroup = await tx.ledgerGroup.findUnique({ where: { companyId_name: { companyId: req.companyId, name: 'Cash-in-Hand' } } });
      cashLedger = await tx.ledger.create({
        data: { companyId: req.companyId, branchId: branch.id, ledgerGroupId: cashGroup.id, name: `Cash-in-Hand (${branch.sequenceCode})`, nature: 'ASSET', isSystem: true }
      });
    }
    const bankLedger = (await tx.ledger.findFirst({ where: { companyId: req.companyId, name: 'Company Bank Account' } })) || cashLedger;

    const entries = [{ ledgerId: purchaseLedger.id, debit: new Decimal(calc.taxableTotal).plus(otherCharges).toFixed(2) }];
    if (new Decimal(calc.cgstTotal).gt(0) && inCgstLedger) entries.push({ ledgerId: inCgstLedger.id, debit: calc.cgstTotal });
    if (new Decimal(calc.sgstTotal).gt(0) && inSgstLedger) entries.push({ ledgerId: inSgstLedger.id, debit: calc.sgstTotal });
    if (new Decimal(calc.igstTotal).gt(0) && inIgstLedger) entries.push({ ledgerId: inIgstLedger.id, debit: calc.igstTotal });

    const ro = new Decimal(calc.roundOff);
    if (ro.gt(0) && roundOffLedger) entries.push({ ledgerId: roundOffLedger.id, debit: ro.toFixed(2) });
    if (ro.lt(0) && roundOffLedger) entries.push({ ledgerId: roundOffLedger.id, credit: ro.abs().toFixed(2) });

    if (paidAmount.gt(0)) {
      entries.push({
        ledgerId: inwardDoc.paymentMethod === 'CASH' ? cashLedger.id : bankLedger.id,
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
      date: inwardDoc.inwardDate,
      narration: `Bulk Stock Inward ${inwardDoc.inwardNo} (${inwardDoc.supplierInvNo}) - ${supplier.name}`,
      createdByUid: req.user.uid,
      entries
    });
    voucherId = voucher.id;

    const grandWithOther = new Decimal(calc.grandTotal).plus(otherCharges);
    const purchase = await tx.purchase.create({
      data: {
        companyId: req.companyId,
        branchId: branch.id,
        locationType: branch.branchType,
        supplierId: supplier.id,
        supplierInvNo: inwardDoc.supplierInvNo,
        purchaseDate: inwardDoc.inwardDate,
        taxableTotal: new Decimal(calc.taxableTotal).plus(otherCharges).toFixed(2),
        cgstTotal: calc.cgstTotal,
        sgstTotal: calc.sgstTotal,
        igstTotal: calc.igstTotal,
        grandTotal: grandWithOther.toFixed(2),
        paidAmount: paidAmount.toFixed(2),
        balanceDue: balanceDue.toFixed(2),
        paymentStatus,
        paymentMethod: inwardDoc.paymentMethod,
        remarks: `Linked to ${inwardDoc.inwardNo}${inwardDoc.remarks ? ` - ${inwardDoc.remarks}` : ''}`,
        createdByUid: req.user.uid,
        voucherId: voucher.id,
        items: {
          create: calc.items.map((it, idx) => ({
            productId: it.productId,
            quantity: it.quantity,
            unitSymbol: itemsPrepared[idx].unitSymbol,
            unitConversionFactor: itemsPrepared[idx].conversionFactor.toFixed(6),
            baseQuantity: itemsPrepared[idx].baseQuantity.toFixed(3),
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
      }
    });
    purchaseId = purchase.id;
  }

  await tx.auditLog.create({
    data: {
      companyId: req.companyId,
      branchId: branch.id,
      userId: req.user.id,
      userUid: req.user.uid,
      userRole: req.user.userType,
      module: 'INVENTORY',
      action: 'BULK_INWARD_CONFIRMED',
      entityId: inwardDoc.id,
      newValue: {
        inwardNo: inwardDoc.inwardNo,
        supplierName: supplier.name,
        supplierInvNo: inwardDoc.supplierInvNo,
        itemCount: itemsPrepared.length,
        grandTotal: new Decimal(calc.grandTotal).plus(otherCharges).toFixed(2),
        purchaseId
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    }
  });

  return { purchaseId, voucherId };
}

export async function listBulkInwards(req, { warehouseId, status, supplierId, dateFrom, dateTo, search } = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const branchScope = isOwner
    ? warehouseId && warehouseId !== 'ALL'
      ? { warehouseId }
      : {}
    : { warehouseId: { in: req.allowedBranchIds } };

  const dateFilter = {};
  if (dateFrom) dateFilter.gte = new Date(dateFrom);
  if (dateTo) {
    const end = new Date(dateTo);
    end.setHours(23, 59, 59, 999);
    dateFilter.lte = end;
  }

  return prisma.stockInward.findMany({
    where: {
      companyId: req.companyId,
      ...branchScope,
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(supplierId ? { supplierId } : {}),
      ...(dateFrom || dateTo ? { inwardDate: dateFilter } : {}),
      ...(search?.trim()
        ? {
            OR: [
              { inwardNo: { contains: search.trim(), mode: 'insensitive' } },
              { supplierName: { contains: search.trim(), mode: 'insensitive' } },
              { supplierInvNo: { contains: search.trim(), mode: 'insensitive' } },
              { purchaseRef: { contains: search.trim(), mode: 'insensitive' } }
            ]
          }
        : {})
    },
    include: BULK_INWARD_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: 200
  });
}

export async function getBulkInwardDetail(req, id) {
  const row = await prisma.stockInward.findFirst({
    where: { id, companyId: req.companyId },
    include: BULK_INWARD_INCLUDE
  });
  if (!row) throw new AppError('Bulk stock inward record not found', 404, 'BULK_INWARD_NOT_FOUND');
  return row;
}

export async function createOrSaveBulkInward(req, input, documentFilename, meta) {
  if (input.idempotencyKey) {
    const existing = await prisma.stockInward.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } },
      include: BULK_INWARD_INCLUDE
    });
    if (existing) return { inward: existing, duplicate: true };
  }

  const branch = await prisma.branch.findFirst({
    where: { id: input.warehouseId, companyId: req.companyId, isActive: true }
  });
  if (!branch) throw new AppError('Target warehouse not found or inactive', 404, 'WAREHOUSE_NOT_FOUND');
  if (branch.branchType !== 'WAREHOUSE') {
    throw new AppError('Bulk stock inward is restricted to Warehouse locations', 400, 'WAREHOUSE_ONLY');
  }
  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(branch.id)) {
    throw new AppError('Not authorized for this warehouse', 403, 'BRANCH_FORBIDDEN');
  }

  const company = await prisma.company.findUnique({ where: { id: req.companyId } });
  const isConfirm = (input.action || 'CONFIRM') === 'CONFIRM';

  const result = await prisma.$transaction(async (tx) => {
    const supplier = await resolveOrCreateSupplier(tx, { companyId: req.companyId, branch, input });

    const itemsPrepared = [];
    for (const row of input.items) {
      const product = await tx.product.findFirst({
        where: { id: row.productId, companyId: req.companyId, isActive: true }
      });
      if (!product) throw new AppError(`Product ${row.productId} not found or inactive`, 404, 'PRODUCT_NOT_FOUND');

      const unitRes = await resolveUnitQuantity(tx, {
        company,
        product,
        quantity: row.quantity,
        unitSymbol: row.unitSymbol,
        enforceWholeBase: false
      });

      const rateDec = new Decimal(row.purchaseRate);
      const discDec = new Decimal(row.discount || 0);
      const gstRateDec = row.gstRate !== undefined ? new Decimal(row.gstRate) : new Decimal(product.gstRate || 0);

      itemsPrepared.push({
        product,
        quantity: unitRes.transQuantity,
        unitSymbol: unitRes.unitSymbol,
        conversionFactor: unitRes.conversionFactor,
        baseQuantity: unitRes.baseQuantity,
        rate: rateDec,
        discount: discDec,
        gstRate: gstRateDec,
        batchNumber: row.batchNumber || null,
        expiryDate: row.expiryDate ? new Date(row.expiryDate) : null,
        remarks: row.remarks || null
      });
    }

    const calc = calculateGstLines({
      items: itemsPrepared.map((it) => ({
        productId: it.product.id,
        productName: it.product.name,
        quantity: it.quantity.toNumber(),
        rate: it.rate.toNumber(),
        discount: it.discount.toNumber(),
        gstRate: it.gstRate.toNumber()
      })),
      branchStateCode: branch.stateCode,
      placeOfSupplyCode: supplier.stateCode,
      isTaxInclusive: false
    });

    const otherCharges = new Decimal(input.otherCharges || 0);
    const grandTotal = new Decimal(calc.grandTotal).plus(otherCharges);
    const discountTotal = itemsPrepared.reduce((sum, it) => sum.plus(it.discount), new Decimal(0));
    const gstTotal = new Decimal(calc.cgstTotal).plus(calc.sgstTotal).plus(calc.igstTotal);
    const subtotal = new Decimal(calc.taxableTotal).plus(discountTotal);

    let paidAmount = input.paymentMethod === 'CREDIT' ? new Decimal(input.paidAmount || 0) : grandTotal;
    if (paidAmount.gt(grandTotal)) paidAmount = grandTotal;
    const balanceDue = grandTotal.minus(paidAmount);
    const paymentStatus = !isConfirm
      ? 'DRAFT'
      : balanceDue.eq(0)
        ? 'PAID'
        : paidAmount.gt(0)
          ? 'PARTIALLY_PAID'
          : 'CONFIRMED';

    const inwardNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'BULK_INWARD', 'BINW');
    const inwardDate = input.inwardDate ? new Date(input.inwardDate) : new Date();
    const documentUrl = documentFilename ? `/uploads/${documentFilename}` : null;

    let inward = await tx.stockInward.create({
      data: {
        companyId: req.companyId,
        inwardNo,
        warehouseId: branch.id,
        supplierId: supplier.id,
        supplierName: supplier.name,
        supplierInvNo: input.supplierInvNo,
        inwardDate,
        purchaseRef: input.purchaseRef || null,
        paymentMethod: input.paymentMethod || 'CREDIT',
        paymentStatus,
        status: isConfirm ? 'CONFIRMED' : 'DRAFT',
        subtotal: subtotal.toFixed(2),
        discountTotal: discountTotal.toFixed(2),
        gstTotal: gstTotal.toFixed(2),
        otherCharges: otherCharges.toFixed(2),
        grandTotal: grandTotal.toFixed(2),
        paidAmount: paidAmount.toFixed(2),
        balanceDue: balanceDue.toFixed(2),
        remarks: input.remarks || null,
        documentUrl,
        idempotencyKey: input.idempotencyKey || null,
        createdByUid: req.user.uid,
        confirmedByUid: isConfirm ? req.user.uid : null,
        confirmedAt: isConfirm ? new Date() : null,
        items: {
          create: itemsPrepared.map((it, idx) => ({
            productId: it.product.id,
            quantity: it.quantity.toFixed(3),
            unitSymbol: it.unitSymbol,
            conversionFactor: it.conversionFactor.toFixed(6),
            baseQuantity: it.baseQuantity.toFixed(3),
            purchaseRate: it.rate.toFixed(2),
            discount: it.discount.toFixed(2),
            gstRate: it.gstRate.toFixed(2),
            taxableAmount: calc.items[idx].taxable,
            taxAmount: new Decimal(calc.items[idx].cgst).plus(calc.items[idx].sgst).plus(calc.items[idx].igst).toFixed(2),
            lineTotal: calc.items[idx].lineTotal,
            batchNumber: it.batchNumber,
            expiryDate: it.expiryDate,
            remarks: it.remarks
          }))
        }
      },
      include: BULK_INWARD_INCLUDE
    });

    if (isConfirm) {
      const { purchaseId, voucherId } = await executeConfirmBulkInward(tx, {
        req,
        company,
        branch,
        inwardDoc: { ...inward, createPurchaseRecord: input.createPurchaseRecord },
        itemsPrepared,
        calc,
        supplier,
        paidAmount,
        balanceDue,
        paymentStatus,
        otherCharges,
        meta
      });

      inward = await tx.stockInward.update({
        where: { id: inward.id },
        data: { purchaseId, voucherId },
        include: BULK_INWARD_INCLUDE
      });
    }

    return inward;
  });

  if (isConfirm) emitInventoryUpdate(req.companyId, branch.id, { inwardNo: result.inwardNo });
  return { inward: result, duplicate: false };
}

export async function confirmBulkInwardDraft(req, id, meta) {
  const existing = await prisma.stockInward.findFirst({
    where: { id, companyId: req.companyId },
    include: BULK_INWARD_INCLUDE
  });
  if (!existing) throw new AppError('Bulk stock inward draft not found', 404, 'BULK_INWARD_NOT_FOUND');
  if (existing.status !== 'DRAFT') {
    throw new AppError(`Cannot confirm inward in ${existing.status} state`, 409, 'INVALID_INWARD_STATE');
  }

  const branch = await prisma.branch.findFirst({ where: { id: existing.warehouseId, companyId: req.companyId } });
  const company = await prisma.company.findUnique({ where: { id: req.companyId } });

  const updated = await prisma.$transaction(async (tx) => {
    const supplier = await resolveOrCreateSupplier(tx, {
      companyId: req.companyId,
      branch,
      input: { supplierId: existing.supplierId, supplierName: existing.supplierName }
    });

    const itemsPrepared = [];
    for (const row of existing.items) {
      const product = row.product;
      const unitRes = await resolveUnitQuantity(tx, {
        company,
        product,
        quantity: Number(row.quantity),
        unitSymbol: row.unitSymbol,
        enforceWholeBase: false
      });
      itemsPrepared.push({
        product,
        quantity: unitRes.transQuantity,
        unitSymbol: unitRes.unitSymbol,
        conversionFactor: unitRes.conversionFactor,
        baseQuantity: unitRes.baseQuantity,
        rate: new Decimal(row.purchaseRate),
        discount: new Decimal(row.discount),
        gstRate: new Decimal(row.gstRate),
        batchNumber: row.batchNumber,
        expiryDate: row.expiryDate,
        remarks: row.remarks
      });
    }

    const calc = calculateGstLines({
      items: itemsPrepared.map((it) => ({
        productId: it.product.id,
        productName: it.product.name,
        quantity: it.quantity.toNumber(),
        rate: it.rate.toNumber(),
        discount: it.discount.toNumber(),
        gstRate: it.gstRate.toNumber()
      })),
      branchStateCode: branch.stateCode,
      placeOfSupplyCode: supplier.stateCode,
      isTaxInclusive: false
    });

    const otherCharges = new Decimal(existing.otherCharges || 0);
    const grandTotal = new Decimal(calc.grandTotal).plus(otherCharges);
    let paidAmount = existing.paymentMethod === 'CREDIT' ? new Decimal(existing.paidAmount || 0) : grandTotal;
    if (paidAmount.gt(grandTotal)) paidAmount = grandTotal;
    const balanceDue = grandTotal.minus(paidAmount);
    const paymentStatus = balanceDue.eq(0) ? 'PAID' : paidAmount.gt(0) ? 'PARTIALLY_PAID' : 'CONFIRMED';

    const { purchaseId, voucherId } = await executeConfirmBulkInward(tx, {
      req,
      company,
      branch,
      inwardDoc: { ...existing, createPurchaseRecord: true },
      itemsPrepared,
      calc,
      supplier,
      paidAmount,
      balanceDue,
      paymentStatus,
      otherCharges,
      meta
    });

    return tx.stockInward.update({
      where: { id: existing.id },
      data: {
        status: 'CONFIRMED',
        paymentStatus,
        paidAmount: paidAmount.toFixed(2),
        balanceDue: balanceDue.toFixed(2),
        purchaseId,
        voucherId,
        confirmedByUid: req.user.uid,
        confirmedAt: new Date()
      },
      include: BULK_INWARD_INCLUDE
    });
  });

  emitInventoryUpdate(req.companyId, branch.id, { inwardNo: updated.inwardNo });
  return updated;
}

export async function exportBulkInwardReport(req, format = 'excel', query = {}) {
  const rows = await listBulkInwards(req, query);
  const columns = [
    { header: 'Inward No', key: 'inwardNo', width: 16 },
    { header: 'Date', value: (r) => new Date(r.inwardDate).toISOString().slice(0, 10), width: 12 },
    { header: 'Warehouse', value: (r) => r.warehouse?.name || '', width: 22 },
    { header: 'Supplier', key: 'supplierName', width: 22 },
    { header: 'Supplier Inv', key: 'supplierInvNo', width: 16 },
    { header: 'Items', value: (r) => r.items?.length || 0, width: 8 },
    { header: 'Subtotal', key: 'subtotal', width: 14 },
    { header: 'GST Total', key: 'gstTotal', width: 12 },
    { header: 'Grand Total', key: 'grandTotal', width: 15 },
    { header: 'Status', key: 'status', width: 12 }
  ];

  const confirmedTotal = rows
    .filter((r) => r.status === 'CONFIRMED')
    .reduce((s, r) => s.plus(r.grandTotal || 0), new Decimal(0));

  const payload = {
    sheetName: 'Bulk Stock Inwards',
    title: 'BillMaster Bulk Stock Inward Register',
    subtitle: `Generated on ${new Date().toISOString().slice(0, 10)} | Entries: ${rows.length}`,
    columns,
    rows,
    summaryLines: [
      { label: 'Total Entries', value: rows.length },
      { label: 'Confirmed Value (INR)', value: confirmedTotal.toFixed(2) }
    ]
  };

  if (format === 'csv') return { buffer: buildCsvBuffer(payload), filename: 'bulk-stock-inwards.csv', contentType: 'text/csv' };
  if (format === 'pdf') return { buffer: await buildPdfBuffer(payload), filename: 'bulk-stock-inwards.pdf', contentType: 'application/pdf' };
  return {
    buffer: await buildExcelBuffer(payload),
    filename: 'bulk-stock-inwards.xlsx',
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  };
}

export async function exportUnitConversionsReport(req, format = 'excel') {
  const products = await prisma.product.findMany({
    where: { companyId: req.companyId, isActive: true },
    include: { unitConversions: { where: { isActive: true }, orderBy: { conversionFactor: 'asc' } } },
    orderBy: { name: 'asc' }
  });

  const flatRows = [];
  for (const p of products) {
    if (!p.unitConversions.length) {
      flatRows.push({
        sku: p.sku,
        name: p.name,
        productClass: p.productClass,
        baseUnit: p.unitSymbol,
        altUnit: p.unitSymbol,
        conversionFactor: '1',
        defaultPurchase: p.defaultPurchaseUnit || p.unitSymbol,
        defaultSales: p.defaultSalesUnit || p.unitSymbol,
        defaultDispatch: p.defaultDispatchUnit || p.unitSymbol
      });
    } else {
      for (const c of p.unitConversions) {
        flatRows.push({
          sku: p.sku,
          name: p.name,
          productClass: p.productClass,
          baseUnit: p.unitSymbol,
          altUnit: `${c.unitName} (${c.unitSymbol})`,
          conversionFactor: `1 ${c.unitSymbol} = ${Number(c.conversionFactor)} ${p.unitSymbol}`,
          defaultPurchase: c.isDefaultPurchase ? 'YES' : '',
          defaultSales: c.isDefaultSales ? 'YES' : '',
          defaultDispatch: c.isDefaultDispatch ? 'YES' : ''
        });
      }
    }
  }

  const columns = [
    { header: 'SKU', key: 'sku', width: 15 },
    { header: 'Product Name', key: 'name', width: 26 },
    { header: 'Class', key: 'productClass', width: 18 },
    { header: 'Base Unit', key: 'baseUnit', width: 10 },
    { header: 'Alternate Unit', key: 'altUnit', width: 18 },
    { header: 'Conversion Rule', key: 'conversionFactor', width: 24 },
    { header: 'Def Purchase', key: 'defaultPurchase', width: 13 },
    { header: 'Def Sales', key: 'defaultSales', width: 12 },
    { header: 'Def Dispatch', key: 'defaultDispatch', width: 13 }
  ];

  const payload = {
    sheetName: 'Unit Conversions',
    title: 'BillMaster Product Unit Conversion Matrix',
    subtitle: `Generated on ${new Date().toISOString().slice(0, 10)}`,
    columns,
    rows: flatRows,
    summaryLines: [{ label: 'Total Conversion Rules', value: flatRows.length }]
  };

  if (format === 'csv') return { buffer: buildCsvBuffer(payload), filename: 'unit-conversions.csv', contentType: 'text/csv' };
  if (format === 'pdf') return { buffer: await buildPdfBuffer(payload), filename: 'unit-conversions.pdf', contentType: 'application/pdf' };
  return {
    buffer: await buildExcelBuffer(payload),
    filename: 'unit-conversions.xlsx',
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  };
}
