import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { getIO } from '../../sockets/index.js';
import { resolveUnitQuantity } from '../../utils/unitConversion.js';

const SOURCE_TO_MOVE_TYPE = {
  SUPPLIER_PURCHASE: 'PURCHASE_IN',
  OPENING_STOCK: 'OPENING',
  CUSTOMER_RETURN: 'SALES_RETURN',
  BRANCH_RETURN: 'TRANSFER_IN',
  WAREHOUSE_TRANSFER: 'TRANSFER_IN',
  AUTHORIZED_ADJUSTMENT: 'ADJUSTMENT_ADD',
  OTHER: 'PURCHASE_IN'
};

export async function listInventory(req, { search, lowStockOnly, branchId, warehouseOnly } = {}) {
  const scopedIds = branchId && branchId !== 'ALL' && req.scopedBranchIds.includes(branchId)
    ? [branchId]
    : req.scopedBranchIds;

  const rows = await prisma.branchInventory.findMany({
    where: {
      companyId: req.companyId,
      branchId: { in: scopedIds },
      isAvailable: true,
      ...(warehouseOnly === 'true' ? { branch: { branchType: 'WAREHOUSE' } } : {}),
      ...(search?.trim()
        ? {
            product: {
              OR: [
                { name: { contains: search.trim(), mode: 'insensitive' } },
                { sku: { contains: search.trim(), mode: 'insensitive' } },
                { barcode: { contains: search.trim(), mode: 'insensitive' } }
              ]
            }
          }
        : {})
    },
    include: {
      branch: { select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true, city: true } },
      product: { include: { category: true } }
    },
    orderBy: [{ branch: { branchCode: 'asc' } }, { product: { name: 'asc' } }]
  });

  if (lowStockOnly === 'true') {
    return rows.filter((r) => new Decimal(r.quantity).lte(r.product.minStockLevel));
  }
  return rows;
}

export async function recordStockInward(req, input, documentFilename, meta) {
  const branchId = req.user.userType === 'OWNER'
    ? (input.branchId || req.allowedBranchIds[0])
    : req.allowedBranchIds[0];

  if (!branchId || !req.allowedBranchIds.includes(branchId)) {
    throw new AppError('Unauthorized or missing branch for stock inward', 403, 'BRANCH_FORBIDDEN');
  }

  const branch = await prisma.branch.findFirst({
    where: { id: branchId, companyId: req.companyId, isActive: true }
  });
  if (!branch) throw new AppError('Active branch/warehouse not found', 404, 'BRANCH_NOT_FOUND');

  const isOwner = req.user.userType === 'OWNER';
  const perms = req.permissionKeys || [];
  const hasManualOverride = isOwner || perms.includes('inventory.manual_adjust_add');

  // Section 3: Regular branch employees cannot manually increase stock directly
  if (branch.branchType === 'REGULAR' && !hasManualOverride) {
    throw new AppError(
      'Regular branch employees cannot manually increase stock. Submit a Stock Request to a Warehouse and confirm physical receipt upon delivery.',
      403,
      'REGULAR_BRANCH_STOCK_INCREASE_FORBIDDEN'
    );
  }

  if (input.sourceType === 'AUTHORIZED_ADJUSTMENT' && !hasManualOverride) {
    throw new AppError('Only Company Owner or authorized inventory admin may record Authorized Stock Adjustments', 403, 'UNAUTHORIZED_ADJUSTMENT');
  }

  // Idempotency guard: prevent duplicate stock increases
  if (input.idempotencyKey) {
    const existingMove = await prisma.stockMovement.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } }
    });
    if (existingMove) {
      return { movement: existingMove, duplicate: true, message: 'Stock inward already processed for this request.' };
    }
  }

  const [company, product] = await Promise.all([
    prisma.company.findUnique({ where: { id: req.companyId } }),
    prisma.product.findFirst({
      where: { id: input.productId, companyId: req.companyId, isActive: true }
    })
  ]);
  if (!product) throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');

  const unitResolved = await resolveUnitQuantity(prisma, {
    company,
    product,
    quantity: input.quantity,
    unitSymbol: input.unitSymbol,
    enforceWholeBase: false
  });
  const qtyIn = unitResolved.baseQuantity;
  // Convert entered rate per selected unit into base-unit cost cleanly
  const enteredRate = new Decimal(input.purchaseRate ?? input.unitCost ?? Number(product.purchasePrice) * Number(unitResolved.conversionFactor));
  const baseUnitCost = unitResolved.conversionFactor.gt(0) ? enteredRate.div(unitResolved.conversionFactor) : enteredRate;
  const extraCharges = new Decimal(input.additionalCharges || 0);
  const effectiveUnitCost = qtyIn.gt(0) ? baseUnitCost.plus(extraCharges.div(qtyIn)) : baseUnitCost;
  const moveType = SOURCE_TO_MOVE_TYPE[input.sourceType] || 'PURCHASE_IN';

  const result = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT id, quantity, "avgCost"
      FROM "BranchInventory"
      WHERE "branchId" = ${branchId} AND "productId" = ${product.id}
      FOR UPDATE
    `;
    const existingInv = lockedRows[0];

    const oldQty = new Decimal(existingInv?.quantity || 0);
    const oldAvg = new Decimal(existingInv?.avgCost || product.purchasePrice);
    const newQty = oldQty.plus(qtyIn);

    const newAvgCost = newQty.gt(0)
      ? oldQty.mul(oldAvg).plus(qtyIn.mul(effectiveUnitCost)).div(newQty).toDecimalPlaces(2)
      : effectiveUnitCost.toDecimalPlaces(2);

    const inv = await tx.branchInventory.upsert({
      where: { branchId_productId: { branchId, productId: product.id } },
      update: {
        isAvailable: true,
        quantity: newQty.toFixed(3),
        avgCost: newAvgCost.toFixed(2),
        ...(input.storageLocation ? { storageLocation: input.storageLocation } : {}),
        ...(input.rackNumber ? { rackNumber: input.rackNumber } : {})
      },
      create: {
        companyId: req.companyId,
        branchId,
        productId: product.id,
        isAvailable: true,
        quantity: newQty.toFixed(3),
        avgCost: newAvgCost.toFixed(2),
        storageLocation: input.storageLocation || null,
        rackNumber: input.rackNumber || null
      }
    });

    const documentUrl = documentFilename ? `/uploads/${documentFilename}` : null;
    const docNote = documentUrl ? ` [Doc: ${documentUrl}]` : '';
    const refNote = [
      input.sourceType ? `Source: ${input.sourceType.replace(/_/g, ' ')}` : '',
      input.supplierName ? `Supplier: ${input.supplierName}` : '',
      input.supplierInvoiceNo ? `Inv: ${input.supplierInvoiceNo}` : '',
      input.sourceRefId ? `Ref: ${input.sourceRefId}` : '',
      input.remarks || input.notes || ''
    ].filter(Boolean).join(' • ');

    let linkedSupplier = null;
    if (input.supplierId) {
      linkedSupplier = await tx.supplier.findFirst({ where: { id: input.supplierId, companyId: req.companyId } });
    } else if (input.sourceType === 'SUPPLIER_PURCHASE' && input.supplierName?.trim()) {
      linkedSupplier = await tx.supplier.findFirst({
        where: { companyId: req.companyId, name: { equals: input.supplierName.trim(), mode: 'insensitive' } }
      });
    }

    const expiryDateParsed = input.expiryDate ? new Date(input.expiryDate) : null;
    const movement = await tx.stockMovement.create({
      data: {
        companyId: req.companyId,
        branchId,
        locationType: branch.branchType,
        productId: product.id,
        branchInventoryId: inv.id,
        type: moveType,
        quantity: qtyIn.toFixed(3),
        quantityIn: qtyIn.toFixed(3),
        quantityOut: '0.000',
        unitCost: effectiveUnitCost.toFixed(2),
        balanceAfter: newQty.toFixed(3),
        referenceType: 'STOCK_INWARD',
        referenceId: input.supplierInvoiceNo || input.sourceRefId || input.purchaseOrderNo || product.sku,
        sourceType: input.sourceType || 'SUPPLIER_PURCHASE',
        sourceLocation: input.sourceLocation || linkedSupplier?.name || input.supplierName || 'EXTERNAL',
        destinationLocation: branch.name,
        sourceRefId: input.sourceRefId || input.purchaseOrderNo || null,
        supplierId: linkedSupplier?.id || null,
        supplierName: linkedSupplier?.name || input.supplierName || null,
        supplierContact: linkedSupplier?.mobile || input.supplierContact || null,
        supplierInvoiceNo: input.supplierInvoiceNo || null,
        supplierGstin: linkedSupplier?.gstin || input.supplierGstin || null,
        purchaseOrderNo: input.purchaseOrderNo || null,
        additionalCharges: extraCharges.toFixed(2),
        gstRate: input.gstRate ?? null,
        batchNumber: input.batchNumber || null,
        expiryDate: expiryDateParsed && !Number.isNaN(expiryDateParsed.getTime()) ? expiryDateParsed : null,
        storageLocation: input.storageLocation || null,
        rackNumber: input.rackNumber || null,
        documentUrl,
        reason: `${refNote}${docNote}`.trim() || 'Stock Inward',
        transUnitSymbol: unitResolved.unitSymbol,
        transQuantity: unitResolved.transQuantity.toFixed(3),
        unitConversionFactor: unitResolved.conversionFactor.toFixed(6),
        idempotencyKey: input.idempotencyKey || null,
        responsibleUserId: req.user.id,
        createdByUid: req.user.uid
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'INVENTORY',
        action: 'STOCK_INWARD_RECORDED',
        entityId: product.id,
        previousValue: { quantity: Number(oldQty), avgCost: Number(oldAvg) },
        newValue: {
          quantity: Number(newQty),
          added: Number(qtyIn),
          unitCost: Number(effectiveUnitCost),
          sourceType: input.sourceType,
          supplierName: input.supplierName || null,
          document: documentFilename || null
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    if (branch.branchType === 'WAREHOUSE' && req.user.userType !== 'OWNER') {
      const owners = await tx.user.findMany({ where: { companyId: req.companyId, userType: 'OWNER', isActive: true }, select: { id: true } });
      for (const own of owners) {
        await tx.notification.create({
          data: {
            companyId: req.companyId,
            recipientUserId: own.id,
            type: 'WAREHOUSE_STOCK_INWARD',
            title: `Warehouse Stock Inward: ${product.name}`,
            message: `${branch.name} received +${qtyIn.toFixed(2)} ${product.unitSymbol} (${input.sourceType.replace(/_/g, ' ')}) by ${req.user.uid}.`,
            metadata: { branchId, productId: product.id, movementId: movement.id, route: '/owner/warehouses' }
          }
        });
      }
    }

    return { inventory: inv, movement };
  });

  const io = getIO();
  if (io) {
    io.to(`company:${req.companyId}:owners`).emit('inventory:updated', { branchId, productId: product.id });
    io.to(`branch:${branchId}`).emit('inventory:updated', { branchId, productId: product.id });
  }

  return { ...result, newQty: Number(result.inventory.quantity), duplicate: false };
}

export async function adjustStock(req, input, meta) {
  const branchId = req.user.userType === 'OWNER'
    ? (input.branchId || req.allowedBranchIds[0])
    : req.allowedBranchIds[0];

  if (!branchId || !req.allowedBranchIds.includes(branchId)) {
    throw new AppError('Unauthorized or missing branch for stock adjustment', 403, 'BRANCH_FORBIDDEN');
  }

  const branch = await prisma.branch.findFirst({ where: { id: branchId, companyId: req.companyId, isActive: true } });
  if (!branch) throw new AppError('Active branch not found', 404, 'BRANCH_NOT_FOUND');

  const isOwner = req.user.userType === 'OWNER';
  const hasManualAdd = isOwner || (req.permissionKeys || []).includes('inventory.manual_adjust_add');
  if (input.direction === 'ADD' && branch.branchType === 'REGULAR' && !hasManualAdd) {
    throw new AppError(
      'Regular branch employees cannot manually increase stock. Only Company Owners or authorized inventory admins can approve exceptional corrections.',
      403,
      'REGULAR_BRANCH_STOCK_INCREASE_FORBIDDEN'
    );
  }

  if (input.idempotencyKey) {
    const existingMove = await prisma.stockMovement.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } }
    });
    if (existingMove) {
      return { movement: existingMove, duplicate: true };
    }
  }

  const [company, product] = await Promise.all([
    prisma.company.findUnique({ where: { id: req.companyId } }),
    prisma.product.findFirst({ where: { id: input.productId, companyId: req.companyId, isActive: true } })
  ]);
  if (!product) throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');

  const adjResolved = await resolveUnitQuantity(prisma, {
    company,
    product,
    quantity: input.quantity,
    unitSymbol: input.unitSymbol,
    enforceWholeBase: input.direction === 'SUBTRACT'
  });
  const deltaQty = adjResolved.baseQuantity;

  const result = await prisma.$transaction(async (tx) => {
    const existingInv = await tx.branchInventory.findUnique({
      where: { branchId_productId: { branchId, productId: product.id } }
    });
    if (!existingInv) {
      throw new AppError('Product is not initialized in this branch inventory', 400, 'NOT_IN_BRANCH');
    }

    const oldQty = new Decimal(existingInv.quantity);
    const nextQty = input.direction === 'ADD' ? oldQty.plus(deltaQty) : oldQty.minus(deltaQty);

    if (!company.allowNegativeStock && nextQty.lt(0)) {
      throw new AppError(`Insufficient stock (${oldQty.toString()} available; cannot deduct ${deltaQty.toString()})`, 400, 'INSUFFICIENT_STOCK');
    }

    const inv = await tx.branchInventory.update({
      where: { id: existingInv.id },
      data: { quantity: nextQty.toFixed(3) }
    });

    const movement = await tx.stockMovement.create({
      data: {
        companyId: req.companyId,
        branchId,
        locationType: branch.branchType,
        productId: product.id,
        branchInventoryId: inv.id,
        type: input.direction === 'ADD' ? 'ADJUSTMENT_ADD' : 'ADJUSTMENT_SUB',
        quantity: deltaQty.toFixed(3),
        quantityIn: input.direction === 'ADD' ? deltaQty.toFixed(3) : '0.000',
        quantityOut: input.direction === 'SUBTRACT' ? deltaQty.toFixed(3) : '0.000',
        unitCost: existingInv.avgCost,
        balanceAfter: nextQty.toFixed(3),
        referenceType: 'MANUAL_ADJUSTMENT',
        referenceId: req.user.uid,
        sourceType: input.direction === 'ADD' ? 'AUTHORIZED_ADJUSTMENT' : null,
        sourceLocation: branch.name,
        destinationLocation: branch.name,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey || null,
        responsibleUserId: req.user.id,
        createdByUid: req.user.uid
      }
    });

    if (nextQty.lte(product.minStockLevel)) {
      const owner = await tx.user.findFirst({ where: { companyId: req.companyId, userType: 'OWNER' } });
      if (owner) {
        await tx.notification.create({
          data: {
            companyId: req.companyId,
            recipientUserId: owner.id,
            type: 'LOW_STOCK',
            title: `Low Stock Alert: ${product.name}`,
            message: `${product.sku} has dropped to ${nextQty.toString()} ${product.unitSymbol} (Min: ${product.minStockLevel}).`,
            metadata: { branchId, productId: product.id }
          }
        });
      }
    }

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'INVENTORY',
        action: 'STOCK_ADJUSTED',
        entityId: product.id,
        previousValue: { quantity: Number(oldQty) },
        newValue: { quantity: Number(nextQty), direction: input.direction, reason: input.reason },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return { inventory: inv, movement };
  });

  const io = getIO();
  if (io) {
    io.to(`company:${req.companyId}:owners`).emit('inventory:updated', { branchId, productId: product.id });
    io.to(`branch:${branchId}`).emit('inventory:updated', { branchId, productId: product.id });
  }

  return { ...result, newQty: Number(result.inventory.quantity), duplicate: false };
}

export async function getProductHistory(req, productId, filters = {}) {
  const { startDate, endDate, type, supplier, destinationBranch, txId, employeeUid, branchId } = filters;

  const product = await prisma.product.findFirst({
    where: { id: productId, companyId: req.companyId },
    include: { category: true }
  });
  if (!product) throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');

  const scopedIds = branchId && branchId !== 'ALL' && req.scopedBranchIds.includes(branchId)
    ? [branchId]
    : req.scopedBranchIds;

  const [inventories, movements] = await Promise.all([
    prisma.branchInventory.findMany({
      where: { companyId: req.companyId, productId, branchId: { in: scopedIds } },
      include: { branch: { select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true } } }
    }),
    prisma.stockMovement.findMany({
      where: {
        companyId: req.companyId,
        productId,
        branchId: { in: scopedIds },
        ...(type && type !== 'ALL' ? { type } : {}),
        ...(employeeUid?.trim() ? { createdByUid: { contains: employeeUid.trim(), mode: 'insensitive' } } : {}),
        ...(supplier?.trim()
          ? {
              OR: [
                { supplierName: { contains: supplier.trim(), mode: 'insensitive' } },
                { reason: { contains: supplier.trim(), mode: 'insensitive' } }
              ]
            }
          : {}),
        ...(destinationBranch?.trim()
          ? { destinationLocation: { contains: destinationBranch.trim(), mode: 'insensitive' } }
          : {}),
        ...(txId?.trim()
          ? {
              OR: [
                { referenceId: { contains: txId.trim(), mode: 'insensitive' } },
                { sourceRefId: { contains: txId.trim(), mode: 'insensitive' } },
                { supplierInvoiceNo: { contains: txId.trim(), mode: 'insensitive' } }
              ]
            }
          : {}),
        ...(startDate || endDate
          ? {
              createdAt: {
                ...(startDate ? { gte: new Date(startDate) } : {}),
                ...(endDate ? { lte: new Date(`${endDate}T23:59:59.999Z`) } : {})
              }
            }
          : {})
      },
      include: { branch: { select: { branchCode: true, warehouseCode: true, branchType: true, name: true } } },
      orderBy: { createdAt: 'desc' }
    })
  ]);

  const sumByType = (types) =>
    Number(
      movements
        .filter((m) => types.includes(m.type))
        .reduce((acc, m) => acc.plus(m.quantity), new Decimal(0))
        .toFixed(3)
    );

  const closingStock = Number(
    inventories.reduce((acc, i) => acc.plus(i.quantity), new Decimal(0)).toFixed(3)
  );
  const damagedStock = Number(
    inventories.reduce((acc, i) => acc.plus(i.damagedQty || 0), new Decimal(0)).toFixed(3)
  );

  return {
    product,
    summary: {
      openingStock: sumByType(['OPENING']),
      purchased: sumByType(['PURCHASE_IN']),
      supplierPurchases: sumByType(['PURCHASE_IN']),
      warehouseTransfersReceived: sumByType(['TRANSFER_IN', 'RECEIPT_IN']),
      customerReturns: sumByType(['SALES_RETURN']),
      branchDispatches: sumByType(['DISPATCH_OUT', 'TRANSFER_OUT']),
      sold: sumByType(['SALE_OUT']),
      directCustomerSales: sumByType(['SALE_OUT']),
      damagedStock,
      damagedMovements: sumByType(['DAMAGE_RECORDED', 'DAMAGE_WRITEOFF']),
      supplierReturns: sumByType(['PURCHASE_RETURN']),
      adjustmentsAdded: sumByType(['ADJUSTMENT_ADD']),
      adjustmentsSubtracted: sumByType(['ADJUSTMENT_SUB']),
      transfersIn: sumByType(['TRANSFER_IN', 'RECEIPT_IN']),
      transfersOut: sumByType(['TRANSFER_OUT', 'DISPATCH_OUT']),
      closingStock
    },
    movements
  };
}

export async function setBranchSellingPrice(req, { branchId, productId, branchSellingPrice }, meta) {
  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(branchId)) {
    throw new AppError('Branch access denied', 403, 'BRANCH_FORBIDDEN');
  }
  const existing = await prisma.branchInventory.findUnique({
    where: { branchId_productId: { branchId, productId } },
    include: { product: true, branch: true }
  });
  if (!existing || existing.companyId !== req.companyId) {
    throw new AppError('Product inventory record not found for branch', 404, 'NOT_FOUND');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.branchInventory.update({
      where: { id: existing.id },
      data: { branchSellingPrice }
    });
    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'INVENTORY',
        action: 'BRANCH_SELLING_PRICE_UPDATED',
        entityId: productId,
        previousValue: { branchSellingPrice: existing.branchSellingPrice },
        newValue: { branchSellingPrice },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });
    return row;
  });

  return updated;
}
