import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextCompanySeq } from '../../utils/idGenerator.js';
import { getIO } from '../../sockets/index.js';
import { resolveUnitQuantity } from '../../utils/unitConversion.js';

function mergeDuplicateItems(items) {
  const byProduct = new Map();
  for (const row of items) {
    const existing = byProduct.get(row.productId);
    if (existing) {
      existing.quantity = new Decimal(existing.quantity).plus(row.quantity).toNumber();
    } else {
      byProduct.set(row.productId, { productId: row.productId, quantity: Number(row.quantity), unitSymbol: row.unitSymbol || null });
    }
  }
  return Array.from(byProduct.values());
}

async function deductSourceStock(tx, { company, sourceBranchId, transferNo, items, userUid }) {
  const deductedCosts = new Map();
  for (const row of items) {
    const prod = await tx.product.findFirst({
      where: { id: row.productId, companyId: company.id, isActive: true }
    });
    if (!prod) throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');

    const qty = new Decimal(row.quantity);
    const inv = await tx.branchInventory.findUnique({
      where: { branchId_productId: { branchId: sourceBranchId, productId: prod.id } }
    });

    const oldQty = new Decimal(inv?.quantity || 0);
    const newQty = oldQty.minus(qty);
    if (!company.allowNegativeStock && newQty.lt(0)) {
      throw new AppError(
        `Insufficient stock for ${prod.name} at source branch. Available: ${oldQty.toFixed(2)}, Requested: ${qty.toFixed(2)}`,
        400,
        'INSUFFICIENT_STOCK'
      );
    }

    const unitCost = new Decimal(inv?.avgCost || prod.purchasePrice || 0);
    deductedCosts.set(prod.id, unitCost);

    const updatedInv = await tx.branchInventory.upsert({
      where: { branchId_productId: { branchId: sourceBranchId, productId: prod.id } },
      update: { quantity: newQty.toFixed(3), isAvailable: true },
      create: {
        companyId: company.id,
        branchId: sourceBranchId,
        productId: prod.id,
        isAvailable: true,
        quantity: newQty.toFixed(3),
        avgCost: unitCost.toFixed(2)
      }
    });

    await tx.stockMovement.create({
      data: {
        companyId: company.id,
        branchId: sourceBranchId,
        productId: prod.id,
        branchInventoryId: updatedInv.id,
        type: 'TRANSFER_OUT',
        quantity: qty.toFixed(3),
        unitCost: unitCost.toFixed(2),
        balanceAfter: newQty.toFixed(3),
        referenceType: 'STOCK_TRANSFER',
        referenceId: transferNo,
        reason: `Dispatched transfer ${transferNo}`,
        createdByUid: userUid
      }
    });
  }
  return deductedCosts;
}

async function creditDestinationStock(tx, { companyId, sourceBranchId, destinationBranchId, transferNo, items, userUid, presetCosts }) {
  for (const row of items) {
    const qty = new Decimal(row.quantity);
    let unitCost = presetCosts?.get(row.productId);
    if (!unitCost) {
      const srcInv = await tx.branchInventory.findUnique({
        where: { branchId_productId: { branchId: sourceBranchId, productId: row.productId } }
      });
      const prod = await tx.product.findUnique({ where: { id: row.productId } });
      unitCost = new Decimal(srcInv?.avgCost || prod?.purchasePrice || 0);
    }

    const destInv = await tx.branchInventory.findUnique({
      where: { branchId_productId: { branchId: destinationBranchId, productId: row.productId } }
    });
    const oldQty = new Decimal(destInv?.quantity || 0);
    const oldAvg = new Decimal(destInv?.avgCost || unitCost);
    const newQty = oldQty.plus(qty);
    const newAvg = oldQty.gt(0) && newQty.gt(0)
      ? oldQty.mul(oldAvg).plus(qty.mul(unitCost)).div(newQty).toDecimalPlaces(2)
      : unitCost;

    const updatedDest = await tx.branchInventory.upsert({
      where: { branchId_productId: { branchId: destinationBranchId, productId: row.productId } },
      update: { isAvailable: true, quantity: newQty.toFixed(3), avgCost: newAvg.toFixed(2) },
      create: {
        companyId,
        branchId: destinationBranchId,
        productId: row.productId,
        isAvailable: true,
        quantity: newQty.toFixed(3),
        avgCost: newAvg.toFixed(2)
      }
    });

    await tx.stockMovement.create({
      data: {
        companyId,
        branchId: destinationBranchId,
        locationType: destInv ? 'REGULAR' : 'REGULAR',
        productId: row.productId,
        branchInventoryId: updatedDest.id,
        type: 'TRANSFER_IN',
        quantity: qty.toFixed(3),
        quantityIn: qty.toFixed(3),
        quantityOut: '0.000',
        unitCost: unitCost.toFixed(2),
        balanceAfter: newQty.toFixed(3),
        referenceType: 'STOCK_TRANSFER',
        referenceId: transferNo,
        sourceRefId: transferNo,
        reason: `Received transfer ${transferNo}`,
        createdByUid: userUid
      }
    });
  }
}

function emitTransferUpdates(companyId, sourceBranchId, destinationBranchId, payload) {
  const io = getIO();
  if (!io) return;
  io.to(`company:${companyId}`).emit('transfer:updated', payload);
  io.to(`company:${companyId}`).emit('inventory:updated', { branchId: sourceBranchId });
  io.to(`company:${companyId}`).emit('inventory:updated', { branchId: destinationBranchId });
  io.to(`branch:${sourceBranchId}`).emit('inventory:updated', { branchId: sourceBranchId });
  io.to(`branch:${destinationBranchId}`).emit('inventory:updated', { branchId: destinationBranchId });
}

const TRANSFER_INCLUDE = {
  sourceBranch: { select: { id: true, branchCode: true, name: true, city: true } },
  destinationBranch: { select: { id: true, branchCode: true, name: true, city: true } },
  items: {
    include: {
      product: { select: { id: true, name: true, sku: true, unitSymbol: true } }
    }
  }
};

export async function listTransfers(req, { search, status, branchId } = {}) {
  const branchScope =
    req.user.userType === 'OWNER'
      ? branchId && branchId !== 'ALL'
        ? { OR: [{ sourceBranchId: branchId }, { destinationBranchId: branchId }] }
        : {}
      : {
          OR: [
            { sourceBranchId: { in: req.scopedBranchIds } },
            { destinationBranchId: { in: req.scopedBranchIds } }
          ]
        };

  return prisma.stockTransfer.findMany({
    where: {
      companyId: req.companyId,
      ...(status && status !== 'ALL' ? { status } : {}),
      ...branchScope,
      ...(search?.trim()
        ? {
            OR: [
              { transferNo: { contains: search.trim(), mode: 'insensitive' } },
              { reason: { contains: search.trim(), mode: 'insensitive' } },
              { sourceBranch: { name: { contains: search.trim(), mode: 'insensitive' } } },
              { destinationBranch: { name: { contains: search.trim(), mode: 'insensitive' } } }
            ]
          }
        : {})
    },
    include: TRANSFER_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: 150
  });
}

export async function createTransfer(req, input, meta) {
  if (input.idempotencyKey) {
    const existing = await prisma.stockTransfer.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } },
      include: TRANSFER_INCLUDE
    });
    if (existing) {
      return { transfer: existing, duplicate: true };
    }
  }

  const company = await prisma.company.findUnique({ where: { id: req.companyId } });
  const [sourceBranch, destBranch] = await Promise.all([
    prisma.branch.findFirst({ where: { id: input.sourceBranchId, companyId: req.companyId, isActive: true } }),
    prisma.branch.findFirst({ where: { id: input.destinationBranchId, companyId: req.companyId, isActive: true } })
  ]);

  if (!sourceBranch) throw new AppError('Source branch not found or inactive', 404, 'SOURCE_BRANCH_NOT_FOUND');
  if (!destBranch) throw new AppError('Destination branch not found or inactive', 404, 'DEST_BRANCH_NOT_FOUND');

  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(sourceBranch.id)) {
    throw new AppError('Not authorized to dispatch stock from this branch', 403, 'BRANCH_FORBIDDEN');
  }

  const rawItems = input.items.map((row) => ({
    productId: row.productId,
    quantity: Number(row.quantity),
    unitSymbol: row.unitSymbol || null
  }));

  const transfer = await prisma.$transaction(async (tx) => {
    const seq = await nextCompanySeq(tx, req.companyId, 'STOCK_TRANSFER');
    const transferNo = `TRF-${String(seq).padStart(5, '0')}`;
    const transferDate = input.transferDate ? new Date(input.transferDate) : new Date();

    const byProduct = new Map();
    for (const row of rawItems) {
      const prod = await tx.product.findFirst({ where: { id: row.productId, companyId: req.companyId, isActive: true } });
      if (!prod) throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
      const conv = await resolveUnitQuantity(tx, {
        company,
        product: prod,
        quantity: row.quantity,
        unitSymbol: row.unitSymbol,
        enforceWholeBase: false
      });
      const existing = byProduct.get(row.productId);
      if (existing) {
        existing.quantity = new Decimal(existing.quantity).plus(conv.baseQuantity).toNumber();
      } else {
        byProduct.set(row.productId, { productId: row.productId, quantity: conv.baseQuantity.toNumber() });
      }
    }
    const items = Array.from(byProduct.values());

    let presetCosts = null;
    if (input.mode === 'IN_TRANSIT' || input.mode === 'RECEIVED') {
      presetCosts = await deductSourceStock(tx, {
        company,
        sourceBranchId: sourceBranch.id,
        transferNo,
        items,
        userUid: req.user.uid
      });
    }

    if (input.mode === 'RECEIVED') {
      await creditDestinationStock(tx, {
        companyId: req.companyId,
        sourceBranchId: sourceBranch.id,
        destinationBranchId: destBranch.id,
        transferNo,
        items,
        userUid: req.user.uid,
        presetCosts
      });
    }

    const created = await tx.stockTransfer.create({
      data: {
        companyId: req.companyId,
        transferNo,
        sourceBranchId: sourceBranch.id,
        destinationBranchId: destBranch.id,
        transferDate,
        reason: input.reason || null,
        status: input.mode,
        authorizedByUid: req.user.uid,
        receivedByUid: input.mode === 'RECEIVED' ? req.user.uid : null,
        receivedAt: input.mode === 'RECEIVED' ? new Date() : null,
        idempotencyKey: input.idempotencyKey || null,
        items: {
          create: items.map((row) => ({
            productId: row.productId,
            quantity: new Decimal(row.quantity).toFixed(3)
          }))
        }
      },
      include: TRANSFER_INCLUDE
    });

    await tx.notification.create({
      data: {
        companyId: req.companyId,
        type: 'STOCK_TRANSFER',
        title: `Stock Transfer ${transferNo} (${input.mode.replace('_', ' ')})`,
        message: `${sourceBranch.name} -> ${destBranch.name} (${items.length} item${items.length === 1 ? '' : 's'})`,
        metadata: { transferId: created.id, transferNo, sourceBranchId: sourceBranch.id, destinationBranchId: destBranch.id }
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: sourceBranch.id,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'INVENTORY',
        action: 'STOCK_TRANSFER_CREATED',
        entityId: created.id,
        newValue: { transferNo, status: input.mode, sourceBranch: sourceBranch.branchCode, destinationBranch: destBranch.branchCode },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return created;
  });

  emitTransferUpdates(req.companyId, sourceBranch.id, destBranch.id, { transferId: transfer.id, status: transfer.status });
  return { transfer, duplicate: false };
}

export async function dispatchTransfer(req, id, meta) {
  const existing = await prisma.stockTransfer.findFirst({
    where: { id, companyId: req.companyId },
    include: TRANSFER_INCLUDE
  });
  if (!existing) throw new AppError('Stock transfer not found', 404, 'TRANSFER_NOT_FOUND');
  if (existing.status !== 'REQUESTED') {
    throw new AppError(`Cannot dispatch transfer in ${existing.status} state`, 409, 'INVALID_TRANSFER_STATE');
  }
  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(existing.sourceBranchId)) {
    throw new AppError('Not authorized to dispatch from source branch', 403, 'BRANCH_FORBIDDEN');
  }

  const company = await prisma.company.findUnique({ where: { id: req.companyId } });

  const updated = await prisma.$transaction(async (tx) => {
    await deductSourceStock(tx, {
      company,
      sourceBranchId: existing.sourceBranchId,
      transferNo: existing.transferNo,
      items: existing.items.map((it) => ({ productId: it.productId, quantity: Number(it.quantity) })),
      userUid: req.user.uid
    });

    const row = await tx.stockTransfer.update({
      where: { id: existing.id },
      data: { status: 'IN_TRANSIT', authorizedByUid: req.user.uid },
      include: TRANSFER_INCLUDE
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.sourceBranchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'INVENTORY',
        action: 'STOCK_TRANSFER_DISPATCHED',
        entityId: existing.id,
        previousValue: { status: existing.status },
        newValue: { status: 'IN_TRANSIT' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  emitTransferUpdates(req.companyId, existing.sourceBranchId, existing.destinationBranchId, { transferId: updated.id, status: updated.status });
  return updated;
}

export async function receiveTransfer(req, id, meta) {
  const existing = await prisma.stockTransfer.findFirst({
    where: { id, companyId: req.companyId },
    include: TRANSFER_INCLUDE
  });
  if (!existing) throw new AppError('Stock transfer not found', 404, 'TRANSFER_NOT_FOUND');
  if (existing.status !== 'IN_TRANSIT') {
    throw new AppError(`Transfer must be IN_TRANSIT to receive (current: ${existing.status})`, 409, 'INVALID_TRANSFER_STATE');
  }
  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(existing.destinationBranchId)) {
    throw new AppError('Not authorized to receive stock at destination branch', 403, 'BRANCH_FORBIDDEN');
  }
  if (
    existing.destinationBranch?.branchType === 'REGULAR' &&
    req.user.userType !== 'OWNER' &&
    !(req.permissionKeys || []).includes('inventory.manual_adjust_add')
  ) {
    throw new AppError(
      'Regular branches must receive warehouse stock via Warehouse Dispatch -> Receive Stock (GRN).',
      403,
      'REGULAR_BRANCH_STOCK_INCREASE_FORBIDDEN'
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    await creditDestinationStock(tx, {
      companyId: req.companyId,
      sourceBranchId: existing.sourceBranchId,
      destinationBranchId: existing.destinationBranchId,
      transferNo: existing.transferNo,
      items: existing.items.map((it) => ({ productId: it.productId, quantity: Number(it.quantity) })),
      userUid: req.user.uid
    });

    const row = await tx.stockTransfer.update({
      where: { id: existing.id },
      data: {
        status: 'RECEIVED',
        receivedByUid: req.user.uid,
        receivedAt: new Date()
      },
      include: TRANSFER_INCLUDE
    });

    await tx.notification.create({
      data: {
        companyId: req.companyId,
        type: 'STOCK_TRANSFER',
        title: `Stock Transfer ${existing.transferNo} Received`,
        message: `Received at ${existing.destinationBranch.name} by ${req.user.uid}`,
        metadata: { transferId: existing.id, transferNo: existing.transferNo }
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.destinationBranchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'INVENTORY',
        action: 'STOCK_TRANSFER_RECEIVED',
        entityId: existing.id,
        previousValue: { status: existing.status },
        newValue: { status: 'RECEIVED', receivedByUid: req.user.uid },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  emitTransferUpdates(req.companyId, existing.sourceBranchId, existing.destinationBranchId, { transferId: updated.id, status: updated.status });
  return updated;
}

export async function cancelTransfer(req, id, reason, meta) {
  const existing = await prisma.stockTransfer.findFirst({
    where: { id, companyId: req.companyId },
    include: TRANSFER_INCLUDE
  });
  if (!existing) throw new AppError('Stock transfer not found', 404, 'TRANSFER_NOT_FOUND');
  if (existing.status === 'RECEIVED' || existing.status === 'CANCELLED') {
    throw new AppError(`Cannot cancel transfer in ${existing.status} state`, 409, 'INVALID_TRANSFER_STATE');
  }
  if (req.user.userType !== 'OWNER') {
    throw new AppError('Only Company Owner can cancel stock transfers', 403, 'OWNER_ONLY');
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (existing.status === 'IN_TRANSIT') {
      for (const it of existing.items) {
        const qty = new Decimal(it.quantity);
        const srcInv = await tx.branchInventory.findUnique({
          where: { branchId_productId: { branchId: existing.sourceBranchId, productId: it.productId } }
        });
        const oldQty = new Decimal(srcInv?.quantity || 0);
        const newQty = oldQty.plus(qty);
        const updatedSrc = await tx.branchInventory.upsert({
          where: { branchId_productId: { branchId: existing.sourceBranchId, productId: it.productId } },
          update: { quantity: newQty.toFixed(3), isAvailable: true },
          create: {
            companyId: req.companyId,
            branchId: existing.sourceBranchId,
            productId: it.productId,
            isAvailable: true,
            quantity: newQty.toFixed(3),
            avgCost: srcInv?.avgCost || '0.00'
          }
        });

        await tx.stockMovement.create({
          data: {
            companyId: req.companyId,
            branchId: existing.sourceBranchId,
            productId: it.productId,
            branchInventoryId: updatedSrc.id,
            type: 'ADJUSTMENT_ADD',
            quantity: qty.toFixed(3),
            unitCost: new Decimal(updatedSrc.avgCost || 0).toFixed(2),
            balanceAfter: newQty.toFixed(3),
            referenceType: 'STOCK_TRANSFER_CANCEL',
            referenceId: existing.transferNo,
            reason: `Transfer ${existing.transferNo} cancelled: ${reason || 'Returned to source'}`,
            createdByUid: req.user.uid
          }
        });
      }
    }

    const row = await tx.stockTransfer.update({
      where: { id: existing.id },
      data: {
        status: 'CANCELLED',
        reason: reason ? `${existing.reason ? `${existing.reason} | ` : ''}Cancelled: ${reason}` : existing.reason
      },
      include: TRANSFER_INCLUDE
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.sourceBranchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'INVENTORY',
        action: 'STOCK_TRANSFER_CANCELLED',
        entityId: existing.id,
        previousValue: { status: existing.status },
        newValue: { status: 'CANCELLED', reason: reason || null },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  emitTransferUpdates(req.companyId, existing.sourceBranchId, existing.destinationBranchId, { transferId: updated.id, status: updated.status });
  return updated;
}
