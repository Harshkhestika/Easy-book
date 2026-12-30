import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextYearlyCompanyDocNo } from '../../utils/idGenerator.js';
import { resolveUnitQuantity } from '../../utils/unitConversion.js';
import { ensureManufacturingEnabled } from './bom.service.js';
import { getIO } from '../../sockets/index.js';

function emitManufacturingUpdate(companyId, event, payload = {}) {
  const io = getIO();
  if (!io) return;
  io.to(`company:${companyId}`).emit(event, payload);
  io.to(`company:${companyId}`).emit('inventory:updated', payload);
}

export const PRODUCTION_ORDER_INCLUDE = {
  finishedProduct: {
    select: {
      id: true,
      sku: true,
      name: true,
      unitSymbol: true,
      productClass: true,
      sellingPrice: true,
      defaultProductionCost: true
    }
  },
  bom: { select: { id: true, bomCode: true, name: true, version: true, outputQty: true } },
  warehouse: { select: { id: true, branchCode: true, warehouseCode: true, name: true, city: true } },
  items: {
    include: {
      rawMaterial: {
        select: {
          id: true,
          sku: true,
          name: true,
          unitSymbol: true,
          productClass: true,
          purchasePrice: true,
          unitConversions: { where: { isActive: true }, orderBy: { conversionFactor: 'asc' } }
        }
      }
    }
  },
  consumptions: {
    include: { rawMaterial: { select: { id: true, sku: true, name: true, unitSymbol: true } } },
    orderBy: { createdAt: 'desc' }
  },
  outputs: { orderBy: { createdAt: 'desc' } },
  expenses: { orderBy: { incurredAt: 'desc' } }
};

async function attachMaterialAvailability(orders) {
  const list = Array.isArray(orders) ? orders : [orders];
  if (!list.length) return orders;

  const warehouseIds = [...new Set(list.map((o) => o.warehouseId))];
  const inventories = await prisma.branchInventory.findMany({
    where: { branchId: { in: warehouseIds } },
    select: { branchId: true, productId: true, quantity: true, avgCost: true }
  });
  const stockMap = new Map(inventories.map((i) => [`${i.branchId}:${i.productId}`, i]));

  const mapped = list.map((order) => {
    const itemsWithStock = order.items.map((it) => {
      const inv = stockMap.get(`${order.warehouseId}:${it.rawMaterialId}`);
      const availableQty = Number(inv?.quantity || 0);
      const remainingToConsume = Math.max(0, Number(it.requiredQty) - Number(it.consumedQty));
      const shortageQty = it.isOptional ? 0 : Math.max(0, Number((remainingToConsume - availableQty).toFixed(3)));
      return {
        ...it,
        availableWarehouseQty: availableQty,
        remainingToConsume: Number(remainingToConsume.toFixed(3)),
        shortageQty
      };
    });
    const hasShortage = itemsWithStock.some((it) => it.shortageQty > 0);
    return {
      ...order,
      items: itemsWithStock,
      hasShortage,
      readyToStart: !hasShortage || order.allowPartialMaterialIssue
    };
  });

  return Array.isArray(orders) ? mapped : mapped[0];
}

function recalcOrderCosts(items, expenses, totalAcceptedQty) {
  const actualMaterialCost = items.reduce((sum, it) => sum.plus(it.totalMaterialCost || 0), new Decimal(0));
  const totalOverheadCost = expenses.reduce((sum, ex) => sum.plus(ex.amount || 0), new Decimal(0));
  const totalProductionCost = actualMaterialCost.plus(totalOverheadCost);
  const acc = new Decimal(totalAcceptedQty || 0);
  const unitProductionCost = acc.gt(0) ? totalProductionCost.div(acc).toDecimalPlaces(2) : new Decimal(0);
  return {
    actualMaterialCost: actualMaterialCost.toFixed(2),
    totalOverheadCost: totalOverheadCost.toFixed(2),
    totalProductionCost: totalProductionCost.toFixed(2),
    unitProductionCost: unitProductionCost.toFixed(2)
  };
}

export async function listProductionOrders(req, { status, warehouseId, finishedProductId, dateFrom, dateTo, search } = {}) {
  const dateFilter = {};
  if (dateFrom) dateFilter.gte = new Date(dateFrom);
  if (dateTo) {
    const end = new Date(dateTo);
    end.setHours(23, 59, 59, 999);
    dateFilter.lte = end;
  }

  const rows = await prisma.productionOrder.findMany({
    where: {
      companyId: req.companyId,
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(warehouseId && warehouseId !== 'ALL' ? { warehouseId } : {}),
      ...(finishedProductId ? { finishedProductId } : {}),
      ...(dateFrom || dateTo ? { plannedStartDate: dateFilter } : {}),
      ...(search?.trim()
        ? {
            OR: [
              { orderNo: { contains: search.trim(), mode: 'insensitive' } },
              { batchCode: { contains: search.trim(), mode: 'insensitive' } },
              { finishedProduct: { name: { contains: search.trim(), mode: 'insensitive' } } },
              { finishedProduct: { sku: { contains: search.trim(), mode: 'insensitive' } } }
            ]
          }
        : {})
    },
    include: PRODUCTION_ORDER_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: 200
  });

  return attachMaterialAvailability(rows);
}

export async function getProductionOrderDetail(req, id) {
  const row = await prisma.productionOrder.findFirst({
    where: { id, companyId: req.companyId },
    include: PRODUCTION_ORDER_INCLUDE
  });
  if (!row) throw new AppError('Production order not found', 404, 'PRODUCTION_ORDER_NOT_FOUND');
  return attachMaterialAvailability(row);
}

export async function createProductionOrder(req, input, meta) {
  const company = await ensureManufacturingEnabled(prisma, req.companyId);

  if (input.idempotencyKey) {
    const existing = await prisma.productionOrder.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } },
      include: PRODUCTION_ORDER_INCLUDE
    });
    if (existing) {
      return { order: await attachMaterialAvailability(existing), duplicate: true };
    }
  }

  const [finishedProduct, warehouse] = await Promise.all([
    prisma.product.findFirst({ where: { id: input.finishedProductId, companyId: req.companyId, isActive: true } }),
    prisma.branch.findFirst({ where: { id: input.warehouseId, companyId: req.companyId, branchType: 'WAREHOUSE', isActive: true } })
  ]);
  if (!finishedProduct) throw new AppError('Finished product not found or inactive', 404, 'PRODUCT_NOT_FOUND');
  if (!warehouse) throw new AppError('Production warehouse not found or inactive', 404, 'WAREHOUSE_NOT_FOUND');

  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(warehouse.id)) {
    throw new AppError('Not authorized for this warehouse location', 403, 'BRANCH_FORBIDDEN');
  }

  const bom = input.bomId
    ? await prisma.billOfMaterials.findFirst({
        where: { id: input.bomId, companyId: req.companyId, finishedProductId: finishedProduct.id, isActive: true },
        include: { items: { include: { rawMaterial: true } } }
      })
    : await prisma.billOfMaterials.findFirst({
        where: { companyId: req.companyId, finishedProductId: finishedProduct.id, isActive: true },
        orderBy: [{ isDefault: 'desc' }, { version: 'desc' }],
        include: { items: { include: { rawMaterial: true } } }
      });

  if (!bom || !bom.items.length) {
    throw new AppError('No active Bill of Materials (BOM) found for this finished product', 404, 'BOM_NOT_FOUND');
  }

  if (input.action === 'APPROVE' && req.user.userType !== 'OWNER' && !(req.permissionKeys || []).includes('manufacturing.order_approve')) {
    throw new AppError('Permission manufacturing.order_approve required to auto-approve production orders', 403, 'APPROVAL_FORBIDDEN');
  }

  const canOverrideShortage =
    req.user.userType === 'OWNER' || (req.permissionKeys || []).includes('manufacturing.order_approve');
  const allowPartial = Boolean(input.allowPartialMaterialIssue && canOverrideShortage);

  const plannedQty = new Decimal(input.plannedQty);
  const bomOutputQty = new Decimal(bom.outputQty || 1);
  const scaleFactor = plannedQty.div(bomOutputQty);

  const invRows = await prisma.branchInventory.findMany({
    where: {
      branchId: warehouse.id,
      productId: { in: bom.items.map((i) => i.rawMaterialId) }
    }
  });
  const invMap = new Map(invRows.map((i) => [i.productId, i]));

  let estMaterialCost = new Decimal(0);
  const preparedItems = bom.items.map((bItem) => {
    const wastageFactor = new Decimal(1).plus(new Decimal(bItem.wastagePercent || 0).div(100));
    const requiredQty = new Decimal(bItem.baseRequiredQty).mul(scaleFactor).mul(wastageFactor);
    const inv = invMap.get(bItem.rawMaterialId);
    const unitCost = new Decimal(inv?.avgCost || bItem.rawMaterial.purchasePrice || 0);
    estMaterialCost = estMaterialCost.plus(requiredQty.mul(unitCost));
    return {
      rawMaterialId: bItem.rawMaterialId,
      requiredQty: requiredQty.toFixed(3),
      unitSymbol: bItem.rawMaterial.unitSymbol,
      unitCostSnapshot: unitCost.toFixed(2),
      isOptional: Boolean(bItem.isOptional)
    };
  });

  const bomSnapshot = {
    bomId: bom.id,
    bomCode: bom.bomCode,
    version: bom.version,
    name: bom.name,
    outputQty: Number(bom.outputQty),
    items: bom.items.map((it) => ({
      rawMaterialId: it.rawMaterialId,
      rawMaterialSku: it.rawMaterial.sku,
      rawMaterialName: it.rawMaterial.name,
      requiredQty: Number(it.requiredQty),
      unitSymbol: it.unitSymbol,
      baseRequiredQty: Number(it.baseRequiredQty),
      baseUnitSymbol: it.rawMaterial.unitSymbol,
      wastagePercent: Number(it.wastagePercent),
      isOptional: it.isOptional,
      itemRole: it.itemRole
    }))
  };

  const initialStatus =
    input.action === 'APPROVE' ? 'APPROVED' : input.action === 'SUBMIT' ? 'PENDING_APPROVAL' : 'DRAFT';

  const created = await prisma.$transaction(async (tx) => {
    const orderNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'PRODUCTION_ORDER', 'PRD');
    const batchCode = input.batchCode?.trim() || `BCH-${orderNo.replace('PRD-', '')}`;

    const order = await tx.productionOrder.create({
      data: {
        companyId: req.companyId,
        orderNo,
        batchCode,
        finishedProductId: finishedProduct.id,
        bomId: bom.id,
        bomSnapshot,
        warehouseId: warehouse.id,
        plannedQty: plannedQty.toFixed(3),
        plannedStartDate: input.plannedStartDate ? new Date(input.plannedStartDate) : new Date(),
        expectedCompletionDate: input.expectedCompletionDate ? new Date(input.expectedCompletionDate) : null,
        managerUserId: input.managerUserId || req.user.id,
        managerUid: req.user.uid,
        assignedEmployeeUids: input.assignedEmployeeUids || [],
        status: initialStatus,
        allowPartialMaterialIssue: allowPartial,
        estimatedMaterialCost: estMaterialCost.toFixed(2),
        approvedByUid: initialStatus === 'APPROVED' ? req.user.uid : null,
        approvedAt: initialStatus === 'APPROVED' ? new Date() : null,
        remarks: input.remarks || null,
        idempotencyKey: input.idempotencyKey || null,
        createdByUid: req.user.uid,
        items: { create: preparedItems }
      },
      include: PRODUCTION_ORDER_INCLUDE
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: warehouse.id,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'MANUFACTURING',
        action: 'PRODUCTION_ORDER_CREATED',
        entityId: order.id,
        newValue: {
          orderNo,
          batchCode,
          finishedProduct: finishedProduct.name,
          plannedQty: Number(plannedQty),
          status: initialStatus,
          estimatedMaterialCost: Number(estMaterialCost.toFixed(2))
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return order;
  });

  emitManufacturingUpdate(req.companyId, 'manufacturing:order_updated', { orderId: created.id, status: created.status });
  return { order: await attachMaterialAvailability(created), duplicate: false };
}

export async function transitionProductionOrder(req, id, input, meta) {
  await ensureManufacturingEnabled(prisma, req.companyId);

  const existing = await prisma.productionOrder.findFirst({
    where: { id, companyId: req.companyId },
    include: PRODUCTION_ORDER_INCLUDE
  });
  if (!existing) throw new AppError('Production order not found', 404, 'PRODUCTION_ORDER_NOT_FOUND');

  if (existing.status === 'COMPLETED' || existing.status === 'CANCELLED') {
    throw new AppError(`Cannot modify production order in ${existing.status} state`, 409, 'ORDER_LOCKED');
  }

  let nextStatus = existing.status;
  let extraData = {};

  if (input.action === 'SUBMIT') {
    if (existing.status !== 'DRAFT') throw new AppError('Only DRAFT orders can be submitted', 409, 'INVALID_ORDER_STATE');
    nextStatus = 'PENDING_APPROVAL';
  } else if (input.action === 'APPROVE') {
    if (req.user.userType !== 'OWNER' && !(req.permissionKeys || []).includes('manufacturing.order_approve')) {
      throw new AppError('Missing manufacturing.order_approve permission', 403, 'APPROVAL_FORBIDDEN');
    }
    if (!['DRAFT', 'PENDING_APPROVAL'].includes(existing.status)) {
      throw new AppError('Order must be DRAFT or PENDING_APPROVAL to approve', 409, 'INVALID_ORDER_STATE');
    }
    nextStatus = 'APPROVED';
    extraData = { approvedByUid: req.user.uid, approvedAt: new Date() };
  } else if (input.action === 'RESERVE_MATERIALS' || input.action === 'START') {
    if (!['APPROVED', 'MATERIALS_RESERVED'].includes(existing.status)) {
      throw new AppError('Production order must be APPROVED before starting production', 409, 'ORDER_NOT_APPROVED');
    }
    const canOverride =
      req.user.userType === 'OWNER' || (req.permissionKeys || []).includes('manufacturing.order_approve');
    const effectiveAllowPartial = input.allowPartialMaterialIssue !== undefined
      ? Boolean(input.allowPartialMaterialIssue && canOverride)
      : existing.allowPartialMaterialIssue;

    const withStock = await attachMaterialAvailability(existing);
    const shortages = withStock.items.filter((it) => it.shortageQty > 0);
    if (shortages.length && !effectiveAllowPartial) {
      const msg = shortages
        .map((s) => `${s.rawMaterial.name} (Short by ${s.shortageQty} ${s.unitSymbol})`)
        .join(', ');
      throw new AppError(
        `Insufficient raw material stock to start production: ${msg}`,
        400,
        'RAW_MATERIAL_SHORTAGE'
      );
    }

    nextStatus = input.action === 'RESERVE_MATERIALS' ? 'MATERIALS_RESERVED' : 'IN_PRODUCTION';
    extraData = {
      allowPartialMaterialIssue: effectiveAllowPartial,
      ...(nextStatus === 'IN_PRODUCTION' && !existing.actualStartAt ? { actualStartAt: new Date() } : {})
    };
  } else if (input.action === 'CANCEL') {
    if (['PARTIALLY_COMPLETED', 'COMPLETED'].includes(existing.status)) {
      throw new AppError('Cannot cancel an order that already recorded production output', 409, 'ORDER_HAS_OUTPUT');
    }
    const unreturned = existing.items.some((it) => new Decimal(it.consumedQty).minus(it.returnedQty).gt(0));
    if (unreturned) {
      throw new AppError('Return consumed raw materials to warehouse before cancelling this production order', 400, 'RETURN_MATERIALS_FIRST');
    }
    nextStatus = 'CANCELLED';
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (input.action === 'RESERVE_MATERIALS') {
      for (const it of existing.items) {
        const rem = Decimal.max(0, new Decimal(it.requiredQty).minus(it.consumedQty));
        await tx.productionOrderItem.update({
          where: { id: it.id },
          data: { reservedQty: rem.toFixed(3) }
        });
      }
    }

    const row = await tx.productionOrder.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        ...extraData,
        ...(input.remarks ? { remarks: input.remarks } : {})
      },
      include: PRODUCTION_ORDER_INCLUDE
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.warehouseId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'MANUFACTURING',
        action: `PRODUCTION_ORDER_${input.action}`,
        entityId: existing.id,
        previousValue: { status: existing.status },
        newValue: { status: nextStatus, remarks: input.remarks },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  emitManufacturingUpdate(req.companyId, 'manufacturing:order_updated', { orderId: updated.id, status: updated.status });
  return attachMaterialAvailability(updated);
}

export async function recordMaterialConsumption(req, id, input, meta) {
  const company = await ensureManufacturingEnabled(prisma, req.companyId);

  if (input.idempotencyKey) {
    const dup = await prisma.materialConsumption.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } }
    });
    if (dup) {
      return { order: await getProductionOrderDetail(req, id), duplicate: true };
    }
  }

  const order = await prisma.productionOrder.findFirst({
    where: { id, companyId: req.companyId },
    include: PRODUCTION_ORDER_INCLUDE
  });
  if (!order) throw new AppError('Production order not found', 404, 'PRODUCTION_ORDER_NOT_FOUND');
  if (!['APPROVED', 'MATERIALS_RESERVED', 'IN_PRODUCTION', 'PARTIALLY_COMPLETED'].includes(order.status)) {
    throw new AppError(`Cannot consume or return materials when order status is ${order.status}`, 409, 'INVALID_ORDER_STATE');
  }

  const orderItemMap = new Map(order.items.map((it) => [it.rawMaterialId, it]));

  const updatedOrder = await prisma.$transaction(async (tx) => {
    for (let idx = 0; idx < input.items.length; idx += 1) {
      const row = input.items[idx];
      let orderItem = orderItemMap.get(row.rawMaterialId);
      const rmProduct = await tx.product.findFirst({
        where: { id: row.rawMaterialId, companyId: req.companyId, isActive: true }
      });
      if (!rmProduct) throw new AppError('Raw material product not found', 404, 'RAW_MATERIAL_NOT_FOUND');

      const unitRes = await resolveUnitQuantity(tx, {
        company,
        product: rmProduct,
        quantity: row.quantity,
        unitSymbol: row.unitSymbol,
        enforceWholeBase: false
      });
      const baseQty = unitRes.baseQuantity;
      const wasteBase = row.movementType === 'WASTAGE'
        ? baseQty
        : new Decimal(row.wastageQty || 0).mul(unitRes.conversionFactor);

      const lockedRows = await tx.$queryRaw`
        SELECT id, quantity, "avgCost"
        FROM "BranchInventory"
        WHERE "branchId" = ${order.warehouseId} AND "productId" = ${rmProduct.id}
        FOR UPDATE
      `;
      const inv = lockedRows[0];
      const availableQty = new Decimal(inv?.quantity || 0);
      const unitCost = new Decimal(inv?.avgCost || orderItem?.unitCostSnapshot || rmProduct.purchasePrice || 0);

      if (!orderItem && row.movementType !== 'RETURN') {
        orderItem = await tx.productionOrderItem.create({
          data: {
            productionOrderId: order.id,
            rawMaterialId: rmProduct.id,
            requiredQty: '0.000',
            unitSymbol: rmProduct.unitSymbol,
            unitCostSnapshot: unitCost.toFixed(2),
            isOptional: true
          }
        });
        orderItemMap.set(rmProduct.id, orderItem);
      } else if (!orderItem) {
        throw new AppError(`No material consumption exists for ${rmProduct.name} on this order`, 400, 'MATERIAL_NOT_IN_ORDER');
      }

      const rowIdem = input.idempotencyKey ? `${input.idempotencyKey}:${idx}` : null;

      if (row.movementType === 'CONSUME' || row.movementType === 'WASTAGE') {
        if (baseQty.gt(availableQty)) {
          throw new AppError(
            `Insufficient stock of ${rmProduct.name} in ${order.warehouse.name}. Available: ${availableQty.toFixed(2)}, Requested: ${baseQty.toFixed(2)}`,
            400,
            'INSUFFICIENT_RAW_MATERIAL'
          );
        }
        const newWhQty = availableQty.minus(baseQty);
        await tx.branchInventory.update({ where: { id: inv.id }, data: { quantity: newWhQty.toFixed(3) } });

        await tx.stockMovement.create({
          data: {
            companyId: req.companyId,
            branchId: order.warehouseId,
            locationType: 'WAREHOUSE',
            productId: rmProduct.id,
            branchInventoryId: inv.id,
            type: 'ADJUSTMENT_SUB',
            quantity: baseQty.toFixed(3),
            quantityIn: '0.000',
            quantityOut: baseQty.toFixed(3),
            transUnitSymbol: unitRes.unitSymbol,
            transQuantity: unitRes.transQuantity.toFixed(3),
            unitConversionFactor: unitRes.conversionFactor.toFixed(6),
            unitCost: unitCost.toFixed(2),
            balanceAfter: newWhQty.toFixed(3),
            referenceType: row.movementType === 'WASTAGE' ? 'PRODUCTION_WASTAGE' : 'PRODUCTION_ISSUE',
            referenceId: order.orderNo,
            sourceLocation: order.warehouse.name,
            destinationLocation: `Production Batch ${order.batchCode}`,
            reason: row.remarks || `${row.movementType} for ${order.orderNo} (${order.finishedProduct.name})`,
            responsibleUserId: req.user.id,
            createdByUid: req.user.uid
          }
        });

        const lineCost = baseQty.mul(unitCost).toDecimalPlaces(2);
        await tx.materialConsumption.create({
          data: {
            companyId: req.companyId,
            productionOrderId: order.id,
            rawMaterialId: rmProduct.id,
            movementType: row.movementType,
            quantity: baseQty.toFixed(3),
            unitCost: unitCost.toFixed(2),
            totalCost: lineCost.toFixed(2),
            wastageQty: wasteBase.toFixed(3),
            remarks: row.remarks || null,
            idempotencyKey: rowIdem,
            recordedByUid: req.user.uid
          }
        });

        const updatedItem = await tx.productionOrderItem.update({
          where: { id: orderItem.id },
          data: {
            consumedQty: new Decimal(orderItem.consumedQty).plus(baseQty).toFixed(3),
            wastageQty: new Decimal(orderItem.wastageQty).plus(wasteBase).toFixed(3),
            totalMaterialCost: new Decimal(orderItem.totalMaterialCost).plus(lineCost).toFixed(2)
          }
        });
        orderItemMap.set(rmProduct.id, updatedItem);
      } else if (row.movementType === 'RETURN') {
        const netConsumed = new Decimal(orderItem.consumedQty).minus(orderItem.returnedQty);
        if (baseQty.gt(netConsumed)) {
          throw new AppError(
            `Cannot return ${baseQty.toFixed(2)} of ${rmProduct.name}; only ${netConsumed.toFixed(2)} net consumed`,
            400,
            'RETURN_EXCEEDS_CONSUMED'
          );
        }

        const returnUnitCost = netConsumed.gt(0)
          ? new Decimal(orderItem.totalMaterialCost).div(netConsumed).toDecimalPlaces(2)
          : unitCost;
        const newWhQty = availableQty.plus(baseQty);

        const upInv = await tx.branchInventory.upsert({
          where: { branchId_productId: { branchId: order.warehouseId, productId: rmProduct.id } },
          update: { quantity: newWhQty.toFixed(3), isAvailable: true },
          create: {
            companyId: req.companyId,
            branchId: order.warehouseId,
            productId: rmProduct.id,
            isAvailable: true,
            quantity: newWhQty.toFixed(3),
            avgCost: returnUnitCost.toFixed(2)
          }
        });

        await tx.stockMovement.create({
          data: {
            companyId: req.companyId,
            branchId: order.warehouseId,
            locationType: 'WAREHOUSE',
            productId: rmProduct.id,
            branchInventoryId: upInv.id,
            type: 'ADJUSTMENT_ADD',
            quantity: baseQty.toFixed(3),
            quantityIn: baseQty.toFixed(3),
            quantityOut: '0.000',
            transUnitSymbol: unitRes.unitSymbol,
            transQuantity: unitRes.transQuantity.toFixed(3),
            unitConversionFactor: unitRes.conversionFactor.toFixed(6),
            unitCost: returnUnitCost.toFixed(2),
            balanceAfter: newWhQty.toFixed(3),
            referenceType: 'PRODUCTION_RETURN',
            referenceId: order.orderNo,
            sourceLocation: `Production Batch ${order.batchCode}`,
            destinationLocation: order.warehouse.name,
            reason: row.remarks || `Unused material returned from ${order.orderNo}`,
            responsibleUserId: req.user.id,
            createdByUid: req.user.uid
          }
        });

        const returnCost = baseQty.mul(returnUnitCost).toDecimalPlaces(2);
        await tx.materialConsumption.create({
          data: {
            companyId: req.companyId,
            productionOrderId: order.id,
            rawMaterialId: rmProduct.id,
            movementType: 'RETURN',
            quantity: baseQty.toFixed(3),
            unitCost: returnUnitCost.toFixed(2),
            totalCost: returnCost.toFixed(2),
            wastageQty: '0.000',
            remarks: row.remarks || null,
            idempotencyKey: rowIdem,
            recordedByUid: req.user.uid
          }
        });

        const updatedItem = await tx.productionOrderItem.update({
          where: { id: orderItem.id },
          data: {
            returnedQty: new Decimal(orderItem.returnedQty).plus(baseQty).toFixed(3),
            totalMaterialCost: Decimal.max(0, new Decimal(orderItem.totalMaterialCost).minus(returnCost)).toFixed(2)
          }
        });
        orderItemMap.set(rmProduct.id, updatedItem);
      }
    }

    const refreshedItems = await tx.productionOrderItem.findMany({ where: { productionOrderId: order.id } });
    const expenses = await tx.productionExpense.findMany({ where: { productionOrderId: order.id } });
    const costs = recalcOrderCosts(refreshedItems, expenses, order.acceptedQty);

    const nextStatus = ['APPROVED', 'MATERIALS_RESERVED'].includes(order.status) ? 'IN_PRODUCTION' : order.status;
    return tx.productionOrder.update({
      where: { id: order.id },
      data: {
        ...costs,
        status: nextStatus,
        ...(!order.actualStartAt && nextStatus === 'IN_PRODUCTION' ? { actualStartAt: new Date() } : {})
      },
      include: PRODUCTION_ORDER_INCLUDE
    });
  });

  emitManufacturingUpdate(req.companyId, 'manufacturing:order_updated', { orderId: updatedOrder.id, status: updatedOrder.status });
  return { order: await attachMaterialAvailability(updatedOrder), duplicate: false };
}

export async function addProductionExpense(req, input, meta) {
  await ensureManufacturingEnabled(prisma, req.companyId);

  const order = await prisma.productionOrder.findFirst({
    where: { id: input.productionOrderId, companyId: req.companyId },
    include: { items: true, expenses: true }
  });
  if (!order) throw new AppError('Production order not found', 404, 'PRODUCTION_ORDER_NOT_FOUND');
  if (order.status === 'CANCELLED') throw new AppError('Cannot add expenses to cancelled order', 409, 'ORDER_CANCELLED');

  let alreadyInExpenses = Boolean(input.alreadyInExpenses);
  if (input.linkedExpenseId) {
    const exp = await prisma.expense.findFirst({ where: { id: input.linkedExpenseId, companyId: req.companyId } });
    if (!exp) throw new AppError('Linked company expense record not found', 404, 'EXPENSE_NOT_FOUND');
    alreadyInExpenses = true;
  }

  let computedAmount = new Decimal(input.amount || 0);
  if (input.allocationMethod === 'PER_UNIT' && input.allocationRate !== undefined && input.allocationRate !== null) {
    const units = input.hoursOrUnits !== undefined && input.hoursOrUnits !== null
      ? new Decimal(input.hoursOrUnits)
      : new Decimal(order.acceptedQty).gt(0)
        ? new Decimal(order.acceptedQty)
        : new Decimal(order.plannedQty);
    computedAmount = new Decimal(input.allocationRate).mul(units).toDecimalPlaces(2);
  } else if (input.allocationMethod === 'PER_HOUR' && input.allocationRate !== undefined && input.hoursOrUnits !== undefined) {
    computedAmount = new Decimal(input.allocationRate).mul(input.hoursOrUnits).toDecimalPlaces(2);
  } else if (input.allocationMethod === 'PERCENT_MATERIAL' && input.allocationRate !== undefined) {
    computedAmount = new Decimal(order.actualMaterialCost || 0).mul(input.allocationRate).div(100).toDecimalPlaces(2);
  }

  if (computedAmount.lte(0)) {
    throw new AppError('Production expense amount must be > 0', 400, 'INVALID_EXPENSE_AMOUNT');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const expense = await tx.productionExpense.create({
      data: {
        companyId: req.companyId,
        productionOrderId: order.id,
        costCategory: input.costCategory,
        description: input.description,
        allocationMethod: input.allocationMethod,
        allocationRate: input.allocationRate !== undefined && input.allocationRate !== null ? new Decimal(input.allocationRate).toFixed(2) : null,
        hoursOrUnits: input.hoursOrUnits !== undefined && input.hoursOrUnits !== null ? new Decimal(input.hoursOrUnits).toFixed(2) : null,
        amount: computedAmount.toFixed(2),
        alreadyInExpenses,
        linkedExpenseId: input.linkedExpenseId || null,
        recordedByUid: req.user.uid,
        incurredAt: input.incurredAt ? new Date(input.incurredAt) : new Date()
      }
    });

    const allExpenses = [...order.expenses, expense];
    const costs = recalcOrderCosts(order.items, allExpenses, order.acceptedQty);

    const updatedOrder = await tx.productionOrder.update({
      where: { id: order.id },
      data: costs,
      include: PRODUCTION_ORDER_INCLUDE
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: order.warehouseId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'MANUFACTURING',
        action: 'PRODUCTION_EXPENSE_ADDED',
        entityId: expense.id,
        newValue: { orderNo: order.orderNo, costCategory: expense.costCategory, amount: Number(computedAmount), alreadyInExpenses },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return { expense, order: updatedOrder };
  });

  return { expense: updated.expense, order: await attachMaterialAvailability(updated.order) };
}

export async function completeProductionBatch(req, id, input, meta) {
  await ensureManufacturingEnabled(prisma, req.companyId);

  if (input.idempotencyKey) {
    const dup = await prisma.productionOutput.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } }
    });
    if (dup) {
      return { output: dup, order: await getProductionOrderDetail(req, id), duplicate: true };
    }
  }

  const order = await prisma.productionOrder.findFirst({
    where: { id, companyId: req.companyId },
    include: PRODUCTION_ORDER_INCLUDE
  });
  if (!order) throw new AppError('Production order not found', 404, 'PRODUCTION_ORDER_NOT_FOUND');

  if (!['APPROVED', 'MATERIALS_RESERVED', 'IN_PRODUCTION', 'PARTIALLY_COMPLETED'].includes(order.status)) {
    throw new AppError(`Cannot complete production for order in ${order.status} state`, 409, 'INVALID_ORDER_STATE');
  }

  const accepted = new Decimal(input.acceptedQty || 0);
  const rejected = new Decimal(input.rejectedQty || 0);
  const rework = new Decimal(input.reworkQty || 0);
  const wastage = new Decimal(input.wastageQty || 0);
  const actualProduced =
    input.actualProducedQty !== undefined ? new Decimal(input.actualProducedQty) : accepted.plus(rejected).plus(rework);

  if (accepted.plus(rejected).plus(rework).plus(wastage).lte(0)) {
    throw new AppError('Specify accepted, rejected, rework, or wastage quantity > 0', 400, 'ZERO_OUTPUT_QTY');
  }

  const result = await prisma.$transaction(async (tx) => {
    const outputNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'PRODUCTION_OUTPUT', 'POUT');

    const totalMaterialCost = new Decimal(order.actualMaterialCost || 0);
    const totalOverheadCost = new Decimal(order.totalOverheadCost || 0);
    const scrapRecovery = new Decimal(input.rejectedScrapValue || 0);
    const netTotalCost = Decimal.max(0, totalMaterialCost.plus(totalOverheadCost).minus(scrapRecovery));

    const newCumAccepted = new Decimal(order.acceptedQty).plus(accepted);
    const newCumRejected = new Decimal(order.rejectedQty).plus(rejected);
    const newCumRework = new Decimal(order.reworkQty).plus(rework);
    const newCumWastage = new Decimal(order.wastageQty).plus(wastage);

    const effectiveUnitCost = newCumAccepted.gt(0) ? netTotalCost.div(newCumAccepted).toDecimalPlaces(2) : new Decimal(0);

    // Only ACCEPTED units enter Finished Goods BranchInventory! Rejected/rework/wastage NEVER enter sellable stock.
    if (accepted.gt(0)) {
      const lockedRows = await tx.$queryRaw`
        SELECT id, quantity, "avgCost"
        FROM "BranchInventory"
        WHERE "branchId" = ${order.warehouseId} AND "productId" = ${order.finishedProductId}
        FOR UPDATE
      `;
      const fgInv = lockedRows[0];
      const oldQty = new Decimal(fgInv?.quantity || 0);
      const oldAvg = new Decimal(fgInv?.avgCost || order.finishedProduct.defaultProductionCost || order.finishedProduct.purchasePrice || 0);
      const newQty = oldQty.plus(accepted);
      const newAvg = newQty.gt(0)
        ? oldQty.mul(oldAvg).plus(accepted.mul(effectiveUnitCost)).div(newQty).toDecimalPlaces(2)
        : effectiveUnitCost;

      const upFgInv = await tx.branchInventory.upsert({
        where: { branchId_productId: { branchId: order.warehouseId, productId: order.finishedProductId } },
        update: {
          isAvailable: true,
          quantity: newQty.toFixed(3),
          avgCost: newAvg.toFixed(2)
        },
        create: {
          companyId: req.companyId,
          branchId: order.warehouseId,
          productId: order.finishedProductId,
          isAvailable: true,
          quantity: newQty.toFixed(3),
          avgCost: newAvg.toFixed(2)
        }
      });

      await tx.product.update({
        where: { id: order.finishedProductId },
        data: { defaultProductionCost: effectiveUnitCost.toFixed(2) }
      });

      await tx.stockMovement.create({
        data: {
          companyId: req.companyId,
          branchId: order.warehouseId,
          locationType: 'WAREHOUSE',
          productId: order.finishedProductId,
          branchInventoryId: upFgInv.id,
          type: 'ADJUSTMENT_ADD',
          quantity: accepted.toFixed(3),
          quantityIn: accepted.toFixed(3),
          quantityOut: '0.000',
          transUnitSymbol: order.finishedProduct.unitSymbol,
          transQuantity: accepted.toFixed(3),
          unitConversionFactor: '1.000000',
          unitCost: effectiveUnitCost.toFixed(2),
          balanceAfter: newQty.toFixed(3),
          referenceType: 'PRODUCTION_OUTPUT',
          referenceId: outputNo,
          sourceLocation: `Production Order ${order.orderNo}`,
          destinationLocation: order.warehouse.name,
          batchNumber: order.batchCode,
          reason: `Finished goods QC accepted (${accepted.toFixed(2)} ${order.finishedProduct.unitSymbol}; rejected: ${rejected.toFixed(2)}, wastage: ${wastage.toFixed(2)})`,
          responsibleUserId: req.user.id,
          createdByUid: req.user.uid
        }
      });
    }

    const output = await tx.productionOutput.create({
      data: {
        companyId: req.companyId,
        productionOrderId: order.id,
        outputNo,
        plannedQty: order.plannedQty,
        actualProducedQty: actualProduced.toFixed(3),
        acceptedQty: accepted.toFixed(3),
        rejectedQty: rejected.toFixed(3),
        reworkQty: rework.toFixed(3),
        wastageQty: wastage.toFixed(3),
        inspectionStatus: input.inspectionStatus || 'PASSED',
        inspectionNotes: input.inspectionNotes || null,
        acceptedIntoStock: accepted.gt(0),
        materialCostUsed: totalMaterialCost.toFixed(2),
        overheadCostUsed: totalOverheadCost.toFixed(2),
        totalCost: netTotalCost.toFixed(2),
        unitCost: effectiveUnitCost.toFixed(2),
        rejectedScrapValue: scrapRecovery.toFixed(2),
        startedAt: order.actualStartAt || order.plannedStartDate,
        completedAt: new Date(),
        idempotencyKey: input.idempotencyKey || null,
        recordedByUid: req.user.uid
      }
    });

    const nextStatus = input.markCompleted ? 'COMPLETED' : 'PARTIALLY_COMPLETED';
    const qualityStatus =
      newCumAccepted.eq(0) && newCumRejected.gt(0)
        ? 'FAILED'
        : newCumRejected.gt(0) || newCumRework.gt(0)
          ? 'PARTIAL_PASS'
          : 'PASSED';

    const updatedOrder = await tx.productionOrder.update({
      where: { id: order.id },
      data: {
        acceptedQty: newCumAccepted.toFixed(3),
        rejectedQty: newCumRejected.toFixed(3),
        reworkQty: newCumRework.toFixed(3),
        wastageQty: newCumWastage.toFixed(3),
        totalProductionCost: netTotalCost.toFixed(2),
        unitProductionCost: effectiveUnitCost.toFixed(2),
        qualityStatus,
        status: nextStatus,
        actualEndAt: nextStatus === 'COMPLETED' ? new Date() : order.actualEndAt
      },
      include: PRODUCTION_ORDER_INCLUDE
    });

    const owners = await tx.user.findMany({
      where: { companyId: req.companyId, userType: 'OWNER', isActive: true },
      select: { id: true }
    });
    if (owners.length) {
      await tx.notification.createMany({
        data: owners.map((o) => ({
          companyId: req.companyId,
          recipientUserId: o.id,
          type: 'MANUFACTURING_OUTPUT',
          title: `Production Output ${outputNo} (${order.orderNo})`,
          message: `Accepted ${accepted.toFixed(2)} ${order.finishedProduct.unitSymbol} of ${order.finishedProduct.name} into ${order.warehouse.name} @ Rs ${effectiveUnitCost.toFixed(2)}/unit.`,
          metadata: { orderId: order.id, outputNo, orderNo: order.orderNo }
        }))
      });
    }

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: order.warehouseId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'MANUFACTURING',
        action: 'PRODUCTION_COMPLETED',
        entityId: output.id,
        newValue: {
          orderNo: order.orderNo,
          outputNo,
          acceptedQty: Number(accepted),
          rejectedQty: Number(rejected),
          wastageQty: Number(wastage),
          unitProductionCost: Number(effectiveUnitCost),
          status: nextStatus
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return { output, order: updatedOrder };
  });

  emitManufacturingUpdate(req.companyId, 'manufacturing:completed', { orderId: order.id, status: result.order.status });
  return { output: result.output, order: await attachMaterialAvailability(result.order), duplicate: false };
}
