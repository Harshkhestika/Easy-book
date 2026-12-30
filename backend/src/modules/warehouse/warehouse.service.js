import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextYearlyCompanyDocNo } from '../../utils/idGenerator.js';
import { getIO } from '../../sockets/index.js';
import { resolveUnitQuantity } from '../../utils/unitConversion.js';

function emitCompany(companyId, event, payload) {
  const io = getIO();
  if (!io) return;
  io.to(`company:${companyId}`).emit(event, payload);
  io.to(`company:${companyId}`).emit('notification:updated', payload);
}

async function notifyBranchUsers(tx, { companyId, branchId, type, title, message, metadata }) {
  const assignments = await tx.userBranchAssignment.findMany({
    where: { branchId, isCurrent: true },
    select: { userId: true }
  });
  if (assignments.length) {
    await tx.notification.createMany({
      data: assignments.map((a) => ({
        companyId,
        recipientUserId: a.userId,
        type,
        title,
        message,
        metadata
      }))
    });
  }
}

async function notifyOwners(tx, { companyId, type, title, message, metadata }) {
  await tx.notification.create({
    data: {
      companyId,
      recipientUserId: null,
      type,
      title,
      message,
      metadata
    }
  });
}

const REQUEST_INCLUDE = {
  warehouse: { select: { id: true, branchCode: true, warehouseCode: true, name: true, city: true, branchType: true } },
  requestingBranch: { select: { id: true, branchCode: true, name: true, city: true, branchType: true } },
  items: {
    include: {
      product: { select: { id: true, sku: true, name: true, unitSymbol: true, minStockLevel: true, purchasePrice: true } }
    }
  }
};

const DISPATCH_INCLUDE = {
  warehouse: { select: { id: true, branchCode: true, warehouseCode: true, name: true, city: true } },
  destinationBranch: { select: { id: true, branchCode: true, name: true, city: true } },
  stockRequest: { select: { id: true, requestNo: true, status: true, priority: true } },
  items: {
    include: {
      product: { select: { id: true, sku: true, name: true, unitSymbol: true } }
    }
  }
};

const RECEIPT_INCLUDE = {
  warehouse: { select: { id: true, branchCode: true, warehouseCode: true, name: true } },
  destinationBranch: { select: { id: true, branchCode: true, name: true } },
  stockDispatch: { select: { id: true, dispatchNo: true, status: true } },
  stockRequest: { select: { id: true, requestNo: true } },
  items: {
    include: {
      product: { select: { id: true, sku: true, name: true, unitSymbol: true } }
    }
  }
};

const DISCREPANCY_INCLUDE = {
  warehouse: { select: { id: true, branchCode: true, warehouseCode: true, name: true } },
  destinationBranch: { select: { id: true, branchCode: true, name: true } },
  stockRequest: { select: { id: true, requestNo: true } },
  stockDispatch: { select: { id: true, dispatchNo: true, dispatchDate: true, vehicleNumber: true, transportDetails: true } },
  stockReceipt: { select: { id: true, grnNo: true, receiptDate: true } },
  product: { select: { id: true, sku: true, name: true, unitSymbol: true } },
  investigations: { orderBy: { createdAt: 'asc' } }
};

export async function getWarehouseDirectory(req) {
  const warehouses = await prisma.branch.findMany({
    where: { companyId: req.companyId, branchType: 'WAREHOUSE', isActive: true },
    orderBy: { warehouseCode: 'asc' },
    include: {
      _count: {
        select: {
          inventories: { where: { isAvailable: true } },
          userAssignments: { where: { isCurrent: true } }
        }
      }
    }
  });
  return warehouses;
}

export async function getWarehouseCatalog(req, warehouseId) {
  const wh = await prisma.branch.findFirst({
    where: { id: warehouseId, companyId: req.companyId, branchType: 'WAREHOUSE', isActive: true }
  });
  if (!wh) throw new AppError('Active warehouse not found', 404, 'WAREHOUSE_NOT_FOUND');

  const rows = await prisma.branchInventory.findMany({
    where: { companyId: req.companyId, branchId: wh.id, isAvailable: true },
    include: {
      product: {
        select: { id: true, sku: true, name: true, brand: true, unitSymbol: true, minStockLevel: true, isActive: true }
      }
    },
    orderBy: { product: { name: 'asc' } }
  });

  return rows
    .filter((r) => r.product?.isActive)
    .map((r) => ({
      productId: r.productId,
      sku: r.product.sku,
      name: r.product.name,
      brand: r.product.brand,
      unitSymbol: r.product.unitSymbol,
      availableQty: Number(r.quantity),
      damagedQty: Number(r.damagedQty),
      avgCost: Number(r.avgCost)
    }));
}

export async function getWarehouseOverview(req, { warehouseId } = {}) {
  const isOwner = req.user.userType === 'OWNER';
  if (!isOwner) {
    const myBranch = req.user.assignedBranch || (await prisma.branch.findUnique({ where: { id: req.allowedBranchIds[0] } }));
    if (!myBranch || myBranch.branchType !== 'WAREHOUSE') {
      throw new AppError('Warehouse dashboard is restricted to warehouse staff or Company Owner', 403, 'WAREHOUSE_ONLY');
    }
  }

  const allWarehouses = await prisma.branch.findMany({
    where: {
      companyId: req.companyId,
      branchType: 'WAREHOUSE',
      ...(isOwner ? {} : { id: { in: req.allowedBranchIds } })
    },
    orderBy: { warehouseCode: 'asc' }
  });

  const scopedWarehouseIds =
    warehouseId && warehouseId !== 'ALL'
      ? allWarehouses.filter((w) => w.id === warehouseId).map((w) => w.id)
      : allWarehouses.map((w) => w.id);

  if (warehouseId && warehouseId !== 'ALL' && !scopedWarehouseIds.length) {
    throw new AppError('Warehouse not found or unauthorized', 403, 'WAREHOUSE_FORBIDDEN');
  }

  const whWhere = scopedWarehouseIds.length ? { in: scopedWarehouseIds } : { in: [] };

  const [inventories, regularBranches, branchInventories, requests, dispatches, discrepancies] = await Promise.all([
    prisma.branchInventory.findMany({
      where: { companyId: req.companyId, branchId: whWhere, isAvailable: true },
      include: {
        branch: { select: { id: true, warehouseCode: true, name: true } },
        product: { select: { id: true, sku: true, name: true, unitSymbol: true, minStockLevel: true } }
      }
    }),
    prisma.branch.findMany({
      where: { companyId: req.companyId, branchType: 'REGULAR', isActive: true },
      orderBy: { branchCode: 'asc' }
    }),
    prisma.branchInventory.findMany({
      where: { companyId: req.companyId, branch: { branchType: 'REGULAR' }, isAvailable: true },
      select: { branchId: true, quantity: true, inTransitQty: true, damagedQty: true, avgCost: true }
    }),
    prisma.stockRequest.findMany({
      where: { companyId: req.companyId, warehouseId: whWhere },
      include: REQUEST_INCLUDE,
      orderBy: { createdAt: 'desc' }
    }),
    prisma.stockDispatch.findMany({
      where: { companyId: req.companyId, warehouseId: whWhere },
      include: DISPATCH_INCLUDE,
      orderBy: { createdAt: 'desc' }
    }),
    prisma.stockDiscrepancy.findMany({
      where: { companyId: req.companyId, warehouseId: whWhere },
      include: DISCREPANCY_INCLUDE,
      orderBy: { createdAt: 'desc' }
    })
  ]);

  const totalAvailableStock = inventories.reduce((s, r) => s.plus(r.quantity), new Decimal(0));
  const totalStockValue = inventories.reduce((s, r) => s.plus(new Decimal(r.quantity).mul(r.avgCost)), new Decimal(0));
  const lowStockAlerts = inventories
    .filter((r) => new Decimal(r.quantity).lte(r.product?.minStockLevel || 0))
    .map((r) => ({
      warehouseId: r.branchId,
      warehouseName: r.branch?.name,
      warehouseCode: r.branch?.warehouseCode,
      productId: r.productId,
      sku: r.product?.sku,
      name: r.product?.name,
      quantity: Number(r.quantity),
      minStockLevel: Number(r.product?.minStockLevel || 0),
      unitSymbol: r.product?.unitSymbol
    }));

  const activeDispatches = dispatches.filter((d) => d.status !== 'CANCELLED');
  const totalProductsDispatched = activeDispatches.reduce(
    (s, d) => s.plus(d.items.reduce((is, it) => is.plus(it.dispatchedQty), new Decimal(0))),
    new Decimal(0)
  );
  const productsInTransit = dispatches
    .filter((d) => ['DISPATCHED', 'PARTIALLY_RECEIVED'].includes(d.status))
    .reduce(
      (s, d) => s.plus(d.items.reduce((is, it) => is.plus(Decimal.max(0, new Decimal(it.dispatchedQty).minus(it.receivedQty))), new Decimal(0))),
      new Decimal(0)
    );

  const pendingBranchRequests = requests.filter((r) => r.status === 'PENDING_APPROVAL').length;
  const pendingDispatches = requests.filter((r) =>
    ['APPROVED', 'PARTIALLY_APPROVED', 'PENDING_DISPATCH', 'PARTIALLY_DISPATCHED'].includes(r.status)
  ).length;
  const pendingReceipts = dispatches.filter((d) => ['DISPATCHED', 'PARTIALLY_RECEIVED'].includes(d.status)).length;

  const totalShortages = discrepancies.reduce((s, d) => s.plus(d.shortageQty), new Decimal(0));
  const totalExcess = discrepancies.reduce((s, d) => s.plus(d.excessQty), new Decimal(0));
  const damagedProducts = discrepancies.reduce((s, d) => s.plus(d.damagedQty), new Decimal(0));
  const totalDiscrepancyValue = discrepancies.reduce((s, d) => s.plus(d.discrepancyValue), new Decimal(0));
  const openDiscrepancies = discrepancies.filter((d) => !['RESOLVED', 'CLOSED'].includes(d.status));
  const resolvedDiscrepancies = discrepancies.filter((d) => ['RESOLVED', 'CLOSED'].includes(d.status));

  const warehouseComparison = allWarehouses.map((wh) => {
    const whInv = inventories.filter((i) => i.branchId === wh.id);
    const whQty = whInv.reduce((s, i) => s.plus(i.quantity), new Decimal(0));
    const whVal = whInv.reduce((s, i) => s.plus(new Decimal(i.quantity).mul(i.avgCost)), new Decimal(0));
    const whDisp = activeDispatches
      .filter((d) => d.warehouseId === wh.id)
      .reduce((s, d) => s.plus(d.items.reduce((is, it) => is.plus(it.dispatchedQty), new Decimal(0))), new Decimal(0));
    return {
      warehouseId: wh.id,
      warehouseCode: wh.warehouseCode || wh.branchCode,
      name: wh.name,
      availableQty: Number(whQty.toFixed(2)),
      stockValue: Number(whVal.toFixed(2)),
      dispatchedQty: Number(whDisp.toFixed(2)),
      openDiscrepancies: openDiscrepancies.filter((d) => d.warehouseId === wh.id).length
    };
  });

  const branchDistribution = regularBranches.map((br) => {
    const bInv = branchInventories.filter((i) => i.branchId === br.id);
    return {
      branchId: br.id,
      branchCode: br.branchCode,
      name: br.name,
      availableQty: Number(bInv.reduce((s, i) => s.plus(i.quantity), new Decimal(0)).toFixed(2)),
      inTransitQty: Number(bInv.reduce((s, i) => s.plus(i.inTransitQty), new Decimal(0)).toFixed(2)),
      damagedQty: Number(bInv.reduce((s, i) => s.plus(i.damagedQty), new Decimal(0)).toFixed(2)),
      stockValue: Number(bInv.reduce((s, i) => s.plus(new Decimal(i.quantity).mul(i.avgCost)), new Decimal(0)).toFixed(2))
    };
  });

  return {
    warehouses: allWarehouses,
    kpis: {
      totalWarehouses: allWarehouses.filter((w) => w.isActive).length,
      totalProducts: new Set(inventories.map((i) => i.productId)).size,
      totalAvailableStock: Number(totalAvailableStock.toFixed(3)),
      totalStockValue: Number(totalStockValue.toFixed(2)),
      totalProductsDispatched: Number(totalProductsDispatched.toFixed(3)),
      totalDispatches: activeDispatches.length,
      pendingDispatches,
      productsInTransit: Number(productsInTransit.toFixed(3)),
      totalStockRequests: requests.length,
      pendingBranchRequests,
      pendingReceipts,
      shortageReportsCount: discrepancies.filter((d) => Number(d.shortageQty) > 0).length,
      totalShortages: Number(totalShortages.toFixed(3)),
      totalExcess: Number(totalExcess.toFixed(3)),
      damagedProducts: Number(damagedProducts.toFixed(3)),
      totalDiscrepancyValue: Number(totalDiscrepancyValue.toFixed(2)),
      openDiscrepanciesCount: openDiscrepancies.length,
      resolvedDiscrepanciesCount: resolvedDiscrepancies.length,
      lowStockCount: lowStockAlerts.length
    },
    lowStockAlerts,
    warehouseComparison,
    branchDistribution,
    recentDispatches: dispatches.slice(0, 15),
    pendingRequests: requests.filter((r) => r.status === 'PENDING_APPROVAL').slice(0, 15),
    branchWiseShortages: openDiscrepancies.slice(0, 30)
  };
}

export async function createStockRequest(req, input, meta) {
  if (input.idempotencyKey) {
    const existing = await prisma.stockRequest.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } },
      include: REQUEST_INCLUDE
    });
    if (existing) return { request: existing, duplicate: true };
  }

  const isOwner = req.user.userType === 'OWNER';
  const requestingBranchId = isOwner ? (input.requestingBranchId || req.allowedBranchIds[0]) : req.allowedBranchIds[0];
  if (!requestingBranchId) throw new AppError('Requesting branch could not be determined', 400, 'BRANCH_REQUIRED');

  const [warehouse, requestingBranch] = await Promise.all([
    prisma.branch.findFirst({ where: { id: input.warehouseId, companyId: req.companyId, branchType: 'WAREHOUSE', isActive: true } }),
    prisma.branch.findFirst({ where: { id: requestingBranchId, companyId: req.companyId, isActive: true } })
  ]);
  if (!warehouse) throw new AppError('Selected target is not an active warehouse', 404, 'WAREHOUSE_NOT_FOUND');
  if (!requestingBranch) throw new AppError('Requesting branch not found', 404, 'BRANCH_NOT_FOUND');
  if (requestingBranch.branchType !== 'REGULAR') {
    throw new AppError('Only regular branches can submit branch stock requests to warehouses', 400, 'REGULAR_BRANCH_ONLY');
  }
  if (warehouse.id === requestingBranch.id) {
    throw new AppError('Warehouse and requesting branch must differ', 400, 'INVALID_BRANCH_PAIR');
  }

  const company = await prisma.company.findUnique({ where: { id: req.companyId } });
  const rawItems = input.items.map((row) => ({
    productId: row.productId,
    quantity: Number(row.quantity),
    unitSymbol: row.unitSymbol || null,
    remarks: row.remarks || null
  }));

  const created = await prisma.$transaction(async (tx) => {
    const mergedByProduct = new Map();
    for (const row of rawItems) {
      const prod = await tx.product.findFirst({ where: { id: row.productId, companyId: req.companyId, isActive: true } });
      if (!prod) throw new AppError('Product not found or inactive', 404, 'PRODUCT_NOT_FOUND');
      const conv = await resolveUnitQuantity(tx, {
        company,
        product: prod,
        quantity: row.quantity,
        unitSymbol: row.unitSymbol,
        enforceWholeBase: false
      });
      const prev = mergedByProduct.get(row.productId);
      if (prev) {
        prev.baseQuantity = new Decimal(prev.baseQuantity).plus(conv.baseQuantity).toNumber();
        prev.requestedUnitSymbol = prod.unitSymbol;
        prev.unitConversionFactor = 1;
        prev.transQuantity = prev.baseQuantity;
        if (row.remarks) prev.remarks = row.remarks;
      } else {
        mergedByProduct.set(row.productId, {
          productId: row.productId,
          baseQuantity: conv.baseQuantity.toNumber(),
          transQuantity: conv.transQuantity.toNumber(),
          requestedUnitSymbol: conv.unitSymbol,
          unitConversionFactor: conv.conversionFactor.toNumber(),
          remarks: row.remarks
        });
      }
    }
    const items = Array.from(mergedByProduct.values());

    const requestNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'STOCK_REQUEST', 'REQ');
    const status = input.isDraft ? 'DRAFT' : 'PENDING_APPROVAL';

    const reqRow = await tx.stockRequest.create({
      data: {
        companyId: req.companyId,
        requestNo,
        warehouseId: warehouse.id,
        requestingBranchId: requestingBranch.id,
        requestedByUserId: req.user.id,
        requestedByUid: req.user.uid,
        requiredDate: input.requiredDate ? new Date(input.requiredDate) : null,
        priority: input.priority,
        reason: input.reason || null,
        status,
        idempotencyKey: input.idempotencyKey || null,
        items: {
          create: items.map((it) => ({
            productId: it.productId,
            requestedQty: new Decimal(it.baseQuantity).toFixed(3),
            unitSymbol: it.requestedUnitSymbol,
            unitConversionFactor: new Decimal(it.unitConversionFactor).toFixed(6),
            baseQuantity: new Decimal(it.baseQuantity).toFixed(3),
            remarks: it.remarks
          }))
        }
      },
      include: REQUEST_INCLUDE
    });

    if (!input.isDraft) {
      const title = `New Stock Request ${requestNo}`;
      const message = `${requestingBranch.name} (${requestingBranch.branchCode}) requested ${items.length} product(s) from ${warehouse.name} (${warehouse.warehouseCode || warehouse.branchCode}).`;
      await notifyBranchUsers(tx, {
        companyId: req.companyId,
        branchId: warehouse.id,
        type: 'WAREHOUSE_REQUEST',
        title,
        message,
        metadata: { stockRequestId: reqRow.id, requestNo, route: '/warehouse/requests' }
      });
      await notifyOwners(tx, {
        companyId: req.companyId,
        type: 'WAREHOUSE_REQUEST',
        title,
        message,
        metadata: { stockRequestId: reqRow.id, requestNo, route: '/owner/warehouses' }
      });
    }

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: requestingBranch.id,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'WAREHOUSE',
        action: 'STOCK_REQUEST_CREATED',
        entityId: reqRow.id,
        newValue: { requestNo, status, warehouse: warehouse.warehouseCode || warehouse.branchCode, itemCount: items.length },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return reqRow;
  });

  emitCompany(req.companyId, 'warehouse:request_updated', { requestId: created.id, status: created.status });
  return { request: created, duplicate: false };
}

export async function listStockRequests(req, { status, warehouseId, branchId, search } = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const scopeFilter = isOwner
    ? {
        ...(warehouseId && warehouseId !== 'ALL' ? { warehouseId } : {}),
        ...(branchId && branchId !== 'ALL' ? { requestingBranchId: branchId } : {})
      }
    : {
        OR: [{ warehouseId: { in: req.allowedBranchIds } }, { requestingBranchId: { in: req.allowedBranchIds } }]
      };

  const rows = await prisma.stockRequest.findMany({
    where: {
      companyId: req.companyId,
      ...scopeFilter,
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(search?.trim()
        ? {
            OR: [
              { requestNo: { contains: search.trim(), mode: 'insensitive' } },
              { requestedByUid: { contains: search.trim(), mode: 'insensitive' } },
              { requestingBranch: { name: { contains: search.trim(), mode: 'insensitive' } } },
              { warehouse: { name: { contains: search.trim(), mode: 'insensitive' } } }
            ]
          }
        : {})
    },
    include: {
      ...REQUEST_INCLUDE,
      _count: { select: { dispatches: true, receipts: true, discrepancies: true } }
    },
    orderBy: { createdAt: 'desc' },
    take: 150
  });

  // Attach current warehouse stock availability per item so UI shows exact stock
  const warehouseIds = [...new Set(rows.map((r) => r.warehouseId))];
  const whInventories = warehouseIds.length
    ? await prisma.branchInventory.findMany({
        where: { companyId: req.companyId, branchId: { in: warehouseIds } },
        select: { branchId: true, productId: true, quantity: true }
      })
    : [];
  const whStockMap = new Map(whInventories.map((i) => [`${i.branchId}:${i.productId}`, Number(i.quantity)]));

  return rows.map((r) => ({
    ...r,
    items: r.items.map((it) => ({
      ...it,
      availableWarehouseQty: whStockMap.get(`${r.warehouseId}:${it.productId}`) ?? 0
    }))
  }));
}

export async function getStockRequestDetail(req, id) {
  const row = await prisma.stockRequest.findFirst({
    where: { id, companyId: req.companyId },
    include: {
      ...REQUEST_INCLUDE,
      dispatches: {
        include: {
          items: { include: { product: { select: { id: true, sku: true, name: true, unitSymbol: true } } } }
        },
        orderBy: { createdAt: 'asc' }
      },
      receipts: {
        include: {
          items: { include: { product: { select: { id: true, sku: true, name: true, unitSymbol: true } } } }
        },
        orderBy: { createdAt: 'asc' }
      },
      discrepancies: {
        include: {
          product: { select: { id: true, sku: true, name: true } },
          investigations: { orderBy: { createdAt: 'asc' } }
        },
        orderBy: { createdAt: 'asc' }
      }
    }
  });
  if (!row) throw new AppError('Stock request not found', 404, 'REQUEST_NOT_FOUND');

  if (
    req.user.userType !== 'OWNER' &&
    !req.allowedBranchIds.includes(row.warehouseId) &&
    !req.allowedBranchIds.includes(row.requestingBranchId)
  ) {
    throw new AppError('Unauthorized to view this stock request', 403, 'BRANCH_FORBIDDEN');
  }

  const whInventories = await prisma.branchInventory.findMany({
    where: { companyId: req.companyId, branchId: row.warehouseId },
    select: { productId: true, quantity: true }
  });
  const stockMap = new Map(whInventories.map((i) => [i.productId, Number(i.quantity)]));

  const timeline = [
    {
      stage: 'Branch Requested',
      done: true,
      timestamp: row.createdAt,
      actorUid: row.requestedByUid,
      detail: `${row.requestingBranch.name} requested ${row.items.length} product(s)`
    }
  ];
  if (row.ownerApprovedAt) {
    timeline.push({
      stage: 'Owner Approved',
      done: true,
      timestamp: row.ownerApprovedAt,
      actorUid: row.ownerApprovedByUid,
      detail: 'Approved by Company Owner'
    });
  }
  if (row.reviewedAt) {
    timeline.push({
      stage: row.status === 'REJECTED' ? 'Request Rejected' : 'Warehouse Reviewed & Approved',
      done: true,
      timestamp: row.reviewedAt,
      actorUid: row.reviewedByUid,
      detail: row.reviewRemarks || `Status: ${row.status}`
    });
  }
  for (const d of row.dispatches) {
    timeline.push({
      stage: `Dispatch Created (${d.dispatchNo})`,
      done: true,
      timestamp: d.dispatchDate,
      actorUid: d.dispatchedByUid,
      detail: `${d.items.length} item(s) dispatched · In Transit`
    });
  }
  for (const rc of row.receipts) {
    timeline.push({
      stage: `Branch Received (${rc.grnNo})`,
      done: true,
      timestamp: rc.receiptDate,
      actorUid: rc.receivedByUid,
      detail: rc.isPartialDelivery ? 'Partial delivery verified' : 'Delivery quantities verified'
    });
  }
  for (const dis of row.discrepancies) {
    timeline.push({
      stage: `Discrepancy Reported (${dis.discrepancyNo})`,
      done: true,
      timestamp: dis.createdAt,
      actorUid: dis.reportedByUid,
      detail: `${dis.type}: ${dis.product?.name} (${dis.status})`
    });
    if (dis.resolvedAt) {
      timeline.push({
        stage: `Discrepancy Resolved (${dis.discrepancyNo})`,
        done: true,
        timestamp: dis.resolvedAt,
        actorUid: dis.resolvedByUid,
        detail: `Action: ${dis.resolutionAction}`
      });
    }
  }
  if (row.completedAt || row.status === 'COMPLETED' || row.status === 'CANCELLED') {
    timeline.push({
      stage: row.status === 'CANCELLED' ? 'Cancelled' : 'Completed',
      done: true,
      timestamp: row.completedAt || row.updatedAt,
      actorUid: row.reviewedByUid || row.requestedByUid,
      detail: `Final status: ${row.status}`
    });
  }

  return {
    ...row,
    items: row.items.map((it) => ({
      ...it,
      availableWarehouseQty: stockMap.get(it.productId) ?? 0
    })),
    timeline
  };
}

export async function reviewStockRequest(req, id, input, meta) {
  const existing = await prisma.stockRequest.findFirst({
    where: { id, companyId: req.companyId },
    include: REQUEST_INCLUDE
  });
  if (!existing) throw new AppError('Stock request not found', 404, 'REQUEST_NOT_FOUND');

  const isOwner = req.user.userType === 'OWNER';

  if (input.action === 'SUBMIT_DRAFT') {
    if (existing.status !== 'DRAFT') throw new AppError('Only DRAFT requests can be submitted', 409, 'INVALID_STATE');
    if (!isOwner && !req.allowedBranchIds.includes(existing.requestingBranchId)) {
      throw new AppError('Unauthorized to submit this request', 403, 'BRANCH_FORBIDDEN');
    }
    return prisma.stockRequest.update({
      where: { id: existing.id },
      data: { status: 'PENDING_APPROVAL' },
      include: REQUEST_INCLUDE
    });
  }

  if (input.action === 'CANCEL') {
    if (!['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PARTIALLY_APPROVED'].includes(existing.status)) {
      throw new AppError(`Cannot cancel request in ${existing.status} state`, 409, 'INVALID_STATE');
    }
    if (!isOwner && !req.allowedBranchIds.includes(existing.requestingBranchId)) {
      throw new AppError('Unauthorized to cancel this request', 403, 'BRANCH_FORBIDDEN');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.stockRequest.update({
        where: { id: existing.id },
        data: { status: 'CANCELLED', reviewRemarks: input.reviewRemarks || existing.reviewRemarks },
        include: REQUEST_INCLUDE
      });
      await notifyBranchUsers(tx, {
        companyId: req.companyId,
        branchId: existing.warehouseId,
        type: 'WAREHOUSE_REQUEST',
        title: `Request ${existing.requestNo} Cancelled`,
        message: `${existing.requestingBranch.name} cancelled request ${existing.requestNo}.`,
        metadata: { stockRequestId: existing.id }
      });
      await tx.auditLog.create({
        data: {
          companyId: req.companyId,
          branchId: existing.requestingBranchId,
          userId: req.user.id,
          userUid: req.user.uid,
          userRole: req.user.userType,
          module: 'WAREHOUSE',
          action: 'STOCK_REQUEST_CANCELLED',
          entityId: existing.id,
          previousValue: { status: existing.status },
          newValue: { status: 'CANCELLED' },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent
        }
      });
      return row;
    });
    emitCompany(req.companyId, 'warehouse:request_updated', { requestId: updated.id, status: updated.status });
    return updated;
  }

  // APPROVE / REJECT require Owner or Warehouse Manager of existing.warehouseId
  if (!isOwner) {
    if (!req.allowedBranchIds.includes(existing.warehouseId) || !req.permissionKeys?.includes('warehouse.manage')) {
      throw new AppError('Only authorized warehouse managers of the target warehouse or Company Owner can review requests', 403, 'WAREHOUSE_FORBIDDEN');
    }
  }

  if (!['PENDING_APPROVAL', 'APPROVED', 'PARTIALLY_APPROVED'].includes(existing.status)) {
    throw new AppError(`Cannot review request in ${existing.status} state`, 409, 'INVALID_STATE');
  }

  const company = await prisma.company.findUnique({ where: { id: req.companyId } });
  if (company.requireOwnerApprovalForWarehouseRequests && !isOwner && !existing.ownerApprovedAt && input.action === 'APPROVE') {
    throw new AppError('Company configuration requires Company Owner approval before warehouse approval', 403, 'OWNER_APPROVAL_REQUIRED');
  }

  if (input.action === 'REJECT') {
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.stockRequest.update({
        where: { id: existing.id },
        data: {
          status: 'REJECTED',
          reviewedByUid: req.user.uid,
          reviewedAt: new Date(),
          reviewRemarks: input.reviewRemarks || 'Rejected'
        },
        include: REQUEST_INCLUDE
      });
      await notifyBranchUsers(tx, {
        companyId: req.companyId,
        branchId: existing.requestingBranchId,
        type: 'WAREHOUSE_REQUEST',
        title: `Request ${existing.requestNo} Rejected`,
        message: `${existing.warehouse.name} rejected stock request ${existing.requestNo}.`,
        metadata: { stockRequestId: existing.id, route: '/employee/request-stock' }
      });
      await tx.auditLog.create({
        data: {
          companyId: req.companyId,
          branchId: existing.warehouseId,
          userId: req.user.id,
          userUid: req.user.uid,
          userRole: req.user.userType,
          module: 'WAREHOUSE',
          action: 'STOCK_REQUEST_REJECTED',
          entityId: existing.id,
          previousValue: { status: existing.status },
          newValue: { status: 'REJECTED', reason: input.reviewRemarks || null },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent
        }
      });
      return row;
    });
    emitCompany(req.companyId, 'warehouse:request_updated', { requestId: updated.id, status: updated.status });
    return updated;
  }

  // APPROVE (full or partial) — validate available stock per item
  const overrideMap = new Map((input.items || []).map((it) => [it.productId, it]));

  const updated = await prisma.$transaction(async (tx) => {
    let anyPartial = false;
    let totalApproved = new Decimal(0);

    for (const item of existing.items) {
      const ov = overrideMap.get(item.productId);
      const approvedQty = ov !== undefined ? new Decimal(ov.approvedQty) : new Decimal(item.requestedQty);
      if (approvedQty.gt(item.requestedQty)) {
        throw new AppError(`Approved quantity cannot exceed requested quantity for ${item.product.name}`, 400, 'EXCEEDS_REQUESTED_QTY');
      }

      const whInv = await tx.branchInventory.findUnique({
        where: { branchId_productId: { branchId: existing.warehouseId, productId: item.productId } }
      });
      const avail = new Decimal(whInv?.quantity || 0);
      if (approvedQty.gt(avail)) {
        throw new AppError(
          `Insufficient warehouse stock for ${item.product.name}. Available: ${avail.toFixed(2)}, Approved: ${approvedQty.toFixed(2)}`,
          400,
          'INSUFFICIENT_WAREHOUSE_STOCK'
        );
      }

      if (approvedQty.lt(item.requestedQty)) anyPartial = true;
      totalApproved = totalApproved.plus(approvedQty);

      await tx.stockRequestItem.update({
        where: { id: item.id },
        data: {
          approvedQty: approvedQty.toFixed(3),
          ...(ov?.remarks !== undefined ? { remarks: ov.remarks || item.remarks } : {})
        }
      });
    }

    if (totalApproved.lte(0)) {
      throw new AppError('At least one item must have approved quantity > 0 (or use REJECT)', 400, 'ZERO_APPROVED');
    }

    const nextStatus = anyPartial ? 'PARTIALLY_APPROVED' : 'APPROVED';
    const row = await tx.stockRequest.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        ...(isOwner ? { ownerApprovedByUid: req.user.uid, ownerApprovedAt: existing.ownerApprovedAt || new Date() } : {}),
        reviewedByUid: req.user.uid,
        reviewedAt: new Date(),
        reviewRemarks: input.reviewRemarks || existing.reviewRemarks,
        plannedDispatchDate: input.plannedDispatchDate ? new Date(input.plannedDispatchDate) : existing.plannedDispatchDate,
        assignedDispatchUid: input.assignedDispatchUid || existing.assignedDispatchUid
      },
      include: REQUEST_INCLUDE
    });

    const msg = `${existing.warehouse.name} ${anyPartial ? 'partially approved' : 'approved'} stock request ${existing.requestNo}.`;
    await notifyBranchUsers(tx, {
      companyId: req.companyId,
      branchId: existing.requestingBranchId,
      type: 'WAREHOUSE_REQUEST',
      title: `Request ${existing.requestNo} ${anyPartial ? 'Partially Approved' : 'Approved'}`,
      message: msg,
      metadata: { stockRequestId: existing.id, route: '/employee/request-stock' }
    });
    await notifyOwners(tx, {
      companyId: req.companyId,
      type: 'WAREHOUSE_REQUEST',
      title: `Request ${existing.requestNo} ${anyPartial ? 'Partially Approved' : 'Approved'}`,
      message: msg,
      metadata: { stockRequestId: existing.id }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.warehouseId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'WAREHOUSE',
        action: 'STOCK_REQUEST_APPROVED',
        entityId: existing.id,
        previousValue: { status: existing.status },
        newValue: { status: nextStatus },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  emitCompany(req.companyId, 'warehouse:request_updated', { requestId: updated.id, status: updated.status });
  return updated;
}

export async function createDispatch(req, input, meta) {
  if (input.idempotencyKey) {
    const existing = await prisma.stockDispatch.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } },
      include: DISPATCH_INCLUDE
    });
    if (existing) return { dispatch: existing, duplicate: true };
  }

  const company = await prisma.company.findUnique({ where: { id: req.companyId } });
  let request = null;
  let warehouse = null;
  let destinationBranch = null;

  if (input.stockRequestId) {
    request = await prisma.stockRequest.findFirst({
      where: { id: input.stockRequestId, companyId: req.companyId },
      include: REQUEST_INCLUDE
    });
    if (!request) throw new AppError('Stock request not found', 404, 'REQUEST_NOT_FOUND');
    warehouse = request.warehouse;
    destinationBranch = request.requestingBranch;

    if (!['APPROVED', 'PARTIALLY_APPROVED', 'PENDING_DISPATCH', 'PARTIALLY_DISPATCHED'].includes(request.status)) {
      throw new AppError(`Cannot dispatch against request in ${request.status} state`, 409, 'INVALID_REQUEST_STATE');
    }
    if (company.requireOwnerApprovalForWarehouseRequests && !request.ownerApprovedAt) {
      throw new AppError('Owner approval is required before dispatching this request', 403, 'OWNER_APPROVAL_REQUIRED');
    }
  } else {
    const whId = req.user.userType === 'OWNER'
      ? (input.warehouseId || req.allowedBranchIds[0])
      : req.allowedBranchIds[0];
    if (!whId) throw new AppError('Source warehouseId is required', 400, 'WAREHOUSE_REQUIRED');
    [warehouse, destinationBranch] = await Promise.all([
      prisma.branch.findFirst({ where: { id: whId, companyId: req.companyId, branchType: 'WAREHOUSE', isActive: true } }),
      prisma.branch.findFirst({ where: { id: input.destinationBranchId, companyId: req.companyId, isActive: true } })
    ]);
    if (!warehouse) throw new AppError('Source warehouse not found or inactive', 404, 'WAREHOUSE_NOT_FOUND');
    if (!destinationBranch) throw new AppError('Destination branch not found or inactive', 404, 'BRANCH_NOT_FOUND');
    if (warehouse.id === destinationBranch.id) {
      throw new AppError('Source warehouse and destination branch must differ', 400, 'INVALID_BRANCH_PAIR');
    }
  }

  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(warehouse.id)) {
    throw new AppError('Unauthorized to dispatch stock from this warehouse', 403, 'WAREHOUSE_FORBIDDEN');
  }

  // Merge any duplicate product lines in dispatch payload
  const dispMap = new Map();
  for (const row of input.items) {
    const prev = dispMap.get(row.productId);
    if (prev) {
      prev.dispatchedQty = new Decimal(prev.dispatchedQty).plus(row.dispatchedQty).toNumber();
    } else {
      dispMap.set(row.productId, { ...row });
    }
  }
  const dispatchInputItems = Array.from(dispMap.values());

  const reqItemByProduct = request ? new Map(request.items.map((it) => [it.productId, it])) : null;

  const created = await prisma.$transaction(async (tx) => {
    const dispatchNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'STOCK_DISPATCH', 'DSP');
    const dispatchDate = input.dispatchDate ? new Date(input.dispatchDate) : new Date();
    const preparedDispatchItems = [];

    for (const row of dispatchInputItems) {
      let prod = null;
      let reqItem = null;
      let approvedQtyForRow = null;

      if (request) {
        reqItem = reqItemByProduct.get(row.productId);
        if (!reqItem) {
          throw new AppError('Dispatched product is not part of the original stock request', 400, 'PRODUCT_NOT_IN_REQUEST');
        }
        prod = reqItem.product;
        approvedQtyForRow = new Decimal(reqItem.approvedQty);
      } else {
        prod = await tx.product.findFirst({ where: { id: row.productId, companyId: req.companyId, isActive: true } });
        if (!prod) throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
      }

      const conv = await resolveUnitQuantity(tx, {
        company,
        product: prod,
        quantity: row.dispatchedQty,
        unitSymbol: row.unitSymbol,
        enforceWholeBase: false
      });
      const qtyToDispatch = conv.baseQuantity;
      if (!approvedQtyForRow) approvedQtyForRow = qtyToDispatch;

      if (reqItem) {
        const remainingApproved = new Decimal(reqItem.approvedQty).minus(reqItem.dispatchedQty);
        if (qtyToDispatch.gt(remainingApproved)) {
          throw new AppError(
            `Cannot dispatch ${qtyToDispatch.toFixed(2)} of ${prod.name}; remaining approved quantity is ${remainingApproved.toFixed(2)}`,
            400,
            'EXCEEDS_APPROVED_QTY'
          );
        }
      }

      // Row-level lock on warehouse BranchInventory to prevent concurrent overselling
      const lockedRows = await tx.$queryRaw`
        SELECT id, quantity, "avgCost"
        FROM "BranchInventory"
        WHERE "branchId" = ${warehouse.id} AND "productId" = ${row.productId}
        FOR UPDATE
      `;
      const whInv = lockedRows[0];
      const availableQty = new Decimal(whInv?.quantity || 0);
      if (qtyToDispatch.gt(availableQty)) {
        throw new AppError(
          `Insufficient warehouse stock for ${prod.name}. Available: ${availableQty.toFixed(2)}, Requested Dispatch: ${qtyToDispatch.toFixed(2)}`,
          400,
          'INSUFFICIENT_WAREHOUSE_STOCK'
        );
      }

      const newWhQty = availableQty.minus(qtyToDispatch);
      const unitCost = new Decimal(whInv?.avgCost || prod.purchasePrice || 0);

      await tx.branchInventory.update({
        where: { id: whInv.id },
        data: { quantity: newWhQty.toFixed(3) }
      });

      await tx.stockMovement.create({
        data: {
          companyId: req.companyId,
          branchId: warehouse.id,
          locationType: 'WAREHOUSE',
          productId: row.productId,
          branchInventoryId: whInv.id,
          type: 'DISPATCH_OUT',
          quantity: qtyToDispatch.toFixed(3),
          quantityIn: '0.000',
          quantityOut: qtyToDispatch.toFixed(3),
          transUnitSymbol: conv.unitSymbol,
          transQuantity: conv.transQuantity.toFixed(3),
          unitConversionFactor: conv.conversionFactor.toFixed(6),
          unitCost: unitCost.toFixed(2),
          balanceAfter: newWhQty.toFixed(3),
          referenceType: 'STOCK_DISPATCH',
          referenceId: dispatchNo,
          sourceLocation: warehouse.name,
          destinationLocation: destinationBranch.name,
          sourceRefId: request?.requestNo || dispatchNo,
          reason: request
            ? `Dispatched to ${destinationBranch.name} (${request.requestNo})`
            : `Direct internal dispatch to ${destinationBranch.name}`,
          responsibleUserId: req.user.id,
          createdByUid: req.user.uid
        }
      });

      // Increment destination branch inTransitQty WITHOUT adding to sellable quantity yet
      const destInv = await tx.branchInventory.findUnique({
        where: { branchId_productId: { branchId: destinationBranch.id, productId: row.productId } }
      });
      await tx.branchInventory.upsert({
        where: { branchId_productId: { branchId: destinationBranch.id, productId: row.productId } },
        update: {
          isAvailable: true,
          inTransitQty: new Decimal(destInv?.inTransitQty || 0).plus(qtyToDispatch).toFixed(3)
        },
        create: {
          companyId: req.companyId,
          branchId: destinationBranch.id,
          productId: row.productId,
          isAvailable: true,
          quantity: '0.000',
          inTransitQty: qtyToDispatch.toFixed(3),
          avgCost: unitCost.toFixed(2)
        }
      });

      if (reqItem) {
        await tx.stockRequestItem.update({
          where: { id: reqItem.id },
          data: { dispatchedQty: new Decimal(reqItem.dispatchedQty).plus(qtyToDispatch).toFixed(3) }
        });
      }

      preparedDispatchItems.push({
        stockRequestItemId: reqItem?.id || null,
        productId: row.productId,
        approvedQty: approvedQtyForRow.toFixed(3),
        dispatchedQty: qtyToDispatch.toFixed(3),
        unitSymbol: conv.unitSymbol,
        unitConversionFactor: conv.conversionFactor.toFixed(6),
        baseQuantity: qtyToDispatch.toFixed(3),
        unitCost: unitCost.toFixed(2),
        batchNumber: row.batchNumber || null,
        remarks: row.remarks || null,
        productName: prod.name
      });
    }

    if (request) {
      const refreshedItems = await tx.stockRequestItem.findMany({ where: { stockRequestId: request.id } });
      const fullyDispatched = refreshedItems.every((it) => new Decimal(it.dispatchedQty).gte(it.approvedQty));
      await tx.stockRequest.update({
        where: { id: request.id },
        data: { status: fullyDispatched ? 'DISPATCHED' : 'PARTIALLY_DISPATCHED' }
      });
    }

    const dispatch = await tx.stockDispatch.create({
      data: {
        companyId: req.companyId,
        dispatchNo,
        stockRequestId: request?.id || null,
        warehouseId: warehouse.id,
        destinationBranchId: destinationBranch.id,
        dispatchedByUserId: req.user.id,
        dispatchedByUid: req.user.uid,
        dispatchDate,
        transportDetails: input.transportDetails || null,
        vehicleNumber: input.vehicleNumber || null,
        expectedDeliveryDate: input.expectedDeliveryDate ? new Date(input.expectedDeliveryDate) : null,
        remarks: input.remarks || null,
        status: 'DISPATCHED',
        idempotencyKey: input.idempotencyKey || null,
        items: {
          create: preparedDispatchItems.map(({ productName: _pn, ...rest }) => rest)
        }
      },
      include: DISPATCH_INCLUDE
    });

    const summaryLines = preparedDispatchItems.map((it) => `${it.productName} – ${Number(it.dispatchedQty)} units`).join(', ');
    const notifTitle = `New Stock Dispatch Received (${dispatchNo})`;
    const notifMsg = `Warehouse: ${warehouse.name} | Dispatch ID: ${dispatchNo} | Products: ${summaryLines}`;

    await notifyBranchUsers(tx, {
      companyId: req.companyId,
      branchId: destinationBranch.id,
      type: 'STOCK_DISPATCH',
      title: notifTitle,
      message: notifMsg,
      metadata: { dispatchId: dispatch.id, dispatchNo, route: '/employee/receive-stock' }
    });
    await notifyOwners(tx, {
      companyId: req.companyId,
      type: 'STOCK_DISPATCH',
      title: notifTitle,
      message: `${notifMsg} → ${destinationBranch.name}`,
      metadata: { dispatchId: dispatch.id, dispatchNo, route: '/owner/warehouses' }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: warehouse.id,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'WAREHOUSE',
        action: 'STOCK_DISPATCH_CONFIRMED',
        entityId: dispatch.id,
        newValue: {
          dispatchNo,
          requestNo: request?.requestNo || null,
          destinationBranch: destinationBranch.branchCode,
          items: preparedDispatchItems.map((i) => ({ productId: i.productId, qty: Number(i.dispatchedQty) }))
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return dispatch;
  });

  emitCompany(req.companyId, 'warehouse:dispatch_created', { dispatchId: created.id, branchId: destinationBranch.id });
  emitCompany(req.companyId, 'inventory:updated', { branchId: warehouse.id });
  return { dispatch: created, duplicate: false };
}

export async function listDispatches(req, { status, warehouseId, branchId, search } = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const scopeFilter = isOwner
    ? {
        ...(warehouseId && warehouseId !== 'ALL' ? { warehouseId } : {}),
        ...(branchId && branchId !== 'ALL' ? { destinationBranchId: branchId } : {})
      }
    : {
        OR: [{ warehouseId: { in: req.allowedBranchIds } }, { destinationBranchId: { in: req.allowedBranchIds } }]
      };

  return prisma.stockDispatch.findMany({
    where: {
      companyId: req.companyId,
      ...scopeFilter,
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(search?.trim()
        ? {
            OR: [
              { dispatchNo: { contains: search.trim(), mode: 'insensitive' } },
              { vehicleNumber: { contains: search.trim(), mode: 'insensitive' } },
              { destinationBranch: { name: { contains: search.trim(), mode: 'insensitive' } } },
              { warehouse: { name: { contains: search.trim(), mode: 'insensitive' } } }
            ]
          }
        : {})
    },
    include: {
      ...DISPATCH_INCLUDE,
      receipts: {
        include: { items: true },
        orderBy: { createdAt: 'desc' }
      }
    },
    orderBy: { createdAt: 'desc' },
    take: 150
  });
}

export async function confirmReceipt(req, dispatchId, input, evidenceUrlMap, meta) {
  if (input.idempotencyKey) {
    const existing = await prisma.stockReceipt.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } },
      include: RECEIPT_INCLUDE
    });
    if (existing) return { receipt: existing, duplicate: true };
  }

  const dispatch = await prisma.stockDispatch.findFirst({
    where: { id: dispatchId, companyId: req.companyId },
    include: {
      ...DISPATCH_INCLUDE,
      warehouse: true,
      destinationBranch: true
    }
  });
  if (!dispatch) throw new AppError('Stock dispatch not found', 404, 'DISPATCH_NOT_FOUND');

  // Critical Security Rule 14 / Test 8: Employee of Branch A cannot receive dispatch for Branch B
  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(dispatch.destinationBranchId)) {
    throw new AppError('You are not authorized to confirm receipts for another branch', 403, 'BRANCH_FORBIDDEN');
  }

  if (!['DISPATCHED', 'PARTIALLY_RECEIVED'].includes(dispatch.status)) {
    throw new AppError(`Cannot receive dispatch in ${dispatch.status} state`, 409, 'INVALID_DISPATCH_STATE');
  }

  const dispatchItemMap = new Map(dispatch.items.map((it) => [it.productId, it]));

  const result = await prisma.$transaction(async (tx) => {
    const grnNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'STOCK_RECEIPT', 'GRN');
    const receiptDate = input.receiptDate ? new Date(input.receiptDate) : new Date();
    const receiptItemsToCreate = [];
    const createdDiscrepancies = [];

    for (const row of input.items) {
      const dispItem = dispatchItemMap.get(row.productId);
      if (!dispItem) {
        throw new AppError('Product does not belong to this dispatch', 400, 'PRODUCT_NOT_IN_DISPATCH');
      }

      const remainingExpected = Decimal.max(0, new Decimal(dispItem.dispatchedQty).minus(dispItem.receivedQty));
      const receivedQty = new Decimal(row.receivedQty);
      const damagedQty = new Decimal(row.damagedQty || 0);

      if (damagedQty.gt(receivedQty)) {
        throw new AppError(`Damaged quantity (${damagedQty}) cannot exceed received quantity (${receivedQty}) for ${dispItem.product.name}`, 400, 'INVALID_DAMAGED_QTY');
      }

      if (!input.isPartialDelivery && receivedQty.lt(remainingExpected) && (!row.shortageReason || row.shortageReason === 'NONE')) {
        throw new AppError(
          `Please select a shortage reason for ${dispItem.product.name} (expected ${remainingExpected.toFixed(2)}, received ${receivedQty.toFixed(2)})`,
          400,
          'SHORTAGE_REASON_REQUIRED'
        );
      }

      const shortageQty = !input.isPartialDelivery && receivedQty.lt(remainingExpected)
        ? remainingExpected.minus(receivedQty)
        : new Decimal(0);
      const excessQty = receivedQty.gt(remainingExpected)
        ? receivedQty.minus(remainingExpected)
        : new Decimal(0);

      // Excess is NEVER silently added to sellable stock (Test 5)
      const physicallyExpectedReceived = Decimal.min(receivedQty, remainingExpected);
      const sellableAccepted = Decimal.max(0, physicallyExpectedReceived.minus(damagedQty));
      const inTransitToClear = input.isPartialDelivery ? physicallyExpectedReceived : remainingExpected;

      // Update destination branch authoritative BranchInventory
      const destInv = await tx.branchInventory.findUnique({
        where: { branchId_productId: { branchId: dispatch.destinationBranchId, productId: row.productId } }
      });
      const oldSellable = new Decimal(destInv?.quantity || 0);
      const oldAvg = new Decimal(destInv?.avgCost || dispItem.unitCost || 0);
      const unitCost = new Decimal(dispItem.unitCost || oldAvg);
      const newSellable = oldSellable.plus(sellableAccepted);
      const newAvg = oldSellable.gt(0) && sellableAccepted.gt(0)
        ? oldSellable.mul(oldAvg).plus(sellableAccepted.mul(unitCost)).div(newSellable).toDecimalPlaces(2)
        : newSellable.gt(0)
          ? unitCost
          : oldAvg;

      const newDamagedTotal = new Decimal(destInv?.damagedQty || 0).plus(damagedQty);
      const newInTransit = Decimal.max(0, new Decimal(destInv?.inTransitQty || 0).minus(inTransitToClear));

      const updatedDestInv = await tx.branchInventory.upsert({
        where: { branchId_productId: { branchId: dispatch.destinationBranchId, productId: row.productId } },
        update: {
          isAvailable: true,
          quantity: newSellable.toFixed(3),
          damagedQty: newDamagedTotal.toFixed(3),
          inTransitQty: newInTransit.toFixed(3),
          avgCost: newAvg.toFixed(2)
        },
        create: {
          companyId: req.companyId,
          branchId: dispatch.destinationBranchId,
          productId: row.productId,
          isAvailable: true,
          quantity: newSellable.toFixed(3),
          damagedQty: newDamagedTotal.toFixed(3),
          inTransitQty: newInTransit.toFixed(3),
          avgCost: newAvg.toFixed(2)
        }
      });

      if (sellableAccepted.gt(0)) {
        await tx.stockMovement.create({
          data: {
            companyId: req.companyId,
            branchId: dispatch.destinationBranchId,
            locationType: dispatch.destinationBranch?.branchType || 'REGULAR',
            productId: row.productId,
            branchInventoryId: updatedDestInv.id,
            type: 'RECEIPT_IN',
            quantity: sellableAccepted.toFixed(3),
            quantityIn: sellableAccepted.toFixed(3),
            quantityOut: '0.000',
            unitCost: unitCost.toFixed(2),
            balanceAfter: newSellable.toFixed(3),
            referenceType: 'STOCK_RECEIPT',
            referenceId: grnNo,
            sourceType: 'WAREHOUSE_TRANSFER',
            sourceLocation: dispatch.warehouse?.name || 'Warehouse',
            destinationLocation: dispatch.destinationBranch?.name || 'Branch',
            sourceRefId: dispatch.dispatchNo,
            reason: `Received against ${dispatch.dispatchNo}`,
            responsibleUserId: req.user.id,
            createdByUid: req.user.uid
          }
        });
      }

      if (damagedQty.gt(0)) {
        await tx.stockMovement.create({
          data: {
            companyId: req.companyId,
            branchId: dispatch.destinationBranchId,
            locationType: dispatch.destinationBranch?.branchType || 'REGULAR',
            productId: row.productId,
            branchInventoryId: updatedDestInv.id,
            type: 'DAMAGE_RECORDED',
            quantity: damagedQty.toFixed(3),
            quantityIn: '0.000',
            quantityOut: '0.000',
            unitCost: unitCost.toFixed(2),
            balanceAfter: newSellable.toFixed(3),
            referenceType: 'STOCK_RECEIPT',
            referenceId: grnNo,
            sourceLocation: dispatch.warehouse?.name || 'Warehouse',
            destinationLocation: dispatch.destinationBranch?.name || 'Branch',
            sourceRefId: dispatch.dispatchNo,
            reason: `Damaged stock recorded on ${grnNo}: ${row.remarks || row.shortageReason}`,
            responsibleUserId: req.user.id,
            createdByUid: req.user.uid
          }
        });
      }

      // Update StockDispatchItem and StockRequestItem
      const updatedDispReceived = new Decimal(dispItem.receivedQty).plus(physicallyExpectedReceived);
      await tx.stockDispatchItem.update({
        where: { id: dispItem.id },
        data: {
          receivedQty: updatedDispReceived.toFixed(3),
          damagedQty: new Decimal(dispItem.damagedQty).plus(damagedQty).toFixed(3)
        }
      });

      if (dispItem.stockRequestItemId) {
        await tx.stockRequestItem.update({
          where: { id: dispItem.stockRequestItemId },
          data: { receivedQty: { increment: sellableAccepted.toFixed(3) } }
        });
      }

      const evUrl = evidenceUrlMap?.get(row.productId) || null;
      receiptItemsToCreate.push({
        stockDispatchItemId: dispItem.id,
        productId: row.productId,
        expectedQty: remainingExpected.toFixed(3),
        receivedQty: receivedQty.toFixed(3),
        acceptedQty: sellableAccepted.toFixed(3),
        damagedQty: damagedQty.toFixed(3),
        shortageQty: shortageQty.toFixed(3),
        excessQty: excessQty.toFixed(3),
        condition: row.condition || (damagedQty.gt(0) ? 'PARTIAL_DAMAGE' : 'GOOD'),
        shortageReason: row.shortageReason || 'NONE',
        remarks: row.remarks || null,
        evidenceUrl: evUrl
      });

      // Defer discrepancy creation until after StockReceipt record is created
      const discQueue = [];
      if (shortageQty.gt(0)) {
        discQueue.push({ type: 'SHORTAGE', qtyVal: shortageQty, s: shortageQty, ex: new Decimal(0), dmg: new Decimal(0) });
      }
      if (excessQty.gt(0)) {
        discQueue.push({ type: 'EXCESS', qtyVal: excessQty, s: new Decimal(0), ex: excessQty, dmg: new Decimal(0) });
      }
      if (damagedQty.gt(0)) {
        discQueue.push({ type: 'DAMAGE', qtyVal: damagedQty, s: new Decimal(0), ex: new Decimal(0), dmg: damagedQty });
      }

      for (const dq of discQueue) {
        createdDiscrepancies.push({
          ...dq,
          productId: row.productId,
          productName: dispItem.product.name,
          dispatchedQty: remainingExpected,
          receivedQty,
          unitCost,
          reason: row.shortageReason && row.shortageReason !== 'NONE'
            ? row.shortageReason
            : (dq.type === 'DAMAGE' ? 'TRANSPORT_DAMAGE' : 'QUANTITY_MISMATCH'),
          remarks: row.remarks || null,
          evidenceUrl: evUrl
        });
      }
    }

    const receipt = await tx.stockReceipt.create({
      data: {
        companyId: req.companyId,
        grnNo,
        stockDispatchId: dispatch.id,
        stockRequestId: dispatch.stockRequestId,
        warehouseId: dispatch.warehouseId,
        destinationBranchId: dispatch.destinationBranchId,
        receivedByUserId: req.user.id,
        receivedByUid: req.user.uid,
        receiptDate,
        isPartialDelivery: Boolean(input.isPartialDelivery),
        remarks: input.remarks || null,
        idempotencyKey: input.idempotencyKey || null,
        items: { create: receiptItemsToCreate }
      },
      include: RECEIPT_INCLUDE
    });

    // Persist any detected Shortage / Excess / Damage StockDiscrepancy records
    const persistedDiscrepancies = [];
    for (const d of createdDiscrepancies) {
      const discrepancyNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'STOCK_DISCREPANCY', 'DIS');
      const discVal = d.qtyVal.mul(d.unitCost);
      const discRow = await tx.stockDiscrepancy.create({
        data: {
          companyId: req.companyId,
          discrepancyNo,
          type: d.type,
          status: 'REPORTED',
          stockRequestId: dispatch.stockRequestId,
          stockDispatchId: dispatch.id,
          stockReceiptId: receipt.id,
          warehouseId: dispatch.warehouseId,
          destinationBranchId: dispatch.destinationBranchId,
          productId: d.productId,
          dispatchedQty: d.dispatchedQty.toFixed(3),
          receivedQty: d.receivedQty.toFixed(3),
          shortageQty: d.s.toFixed(3),
          excessQty: d.ex.toFixed(3),
          damagedQty: d.dmg.toFixed(3),
          unitCost: d.unitCost.toFixed(2),
          discrepancyValue: discVal.toFixed(2),
          reason: d.reason,
          remarks: d.remarks,
          evidenceUrl: d.evidenceUrl,
          reportedByUid: req.user.uid,
          dispatchByUid: dispatch.dispatchedByUid,
          investigations: {
            create: {
              companyId: req.companyId,
              actorUserId: req.user.id,
              actorUid: req.user.uid,
              actorRole: req.user.userType,
              action: `${d.type}_REPORTED`,
              notes: `${d.type} detected on ${grnNo}: ${d.qtyVal.toFixed(2)} unit(s) of ${d.productName}${d.remarks ? ` — ${d.remarks}` : ''}`,
              evidenceUrl: d.evidenceUrl,
              previousStatus: 'REPORTED',
              newStatus: 'REPORTED'
            }
          }
        },
        include: DISCREPANCY_INCLUDE
      });
      persistedDiscrepancies.push(discRow);
    }

    // Update Dispatch status: if partial delivery & items remain pending -> PARTIALLY_RECEIVED; else RECEIVED
    const refreshedDispatchItems = await tx.stockDispatchItem.findMany({ where: { stockDispatchId: dispatch.id } });
    const allQtyReceived = refreshedDispatchItems.every((it) => new Decimal(it.receivedQty).gte(it.dispatchedQty));
    const nextDispatchStatus = input.isPartialDelivery && !allQtyReceived ? 'PARTIALLY_RECEIVED' : 'RECEIVED';

    await tx.stockDispatch.update({
      where: { id: dispatch.id },
      data: { status: nextDispatchStatus }
    });

    // Update StockRequest status -> COMPLETED when all approved items dispatched & all dispatches RECEIVED
    if (dispatch.stockRequestId) {
      const [reqItems, allDispatches] = await Promise.all([
        tx.stockRequestItem.findMany({ where: { stockRequestId: dispatch.stockRequestId } }),
        tx.stockDispatch.findMany({ where: { stockRequestId: dispatch.stockRequestId, status: { not: 'CANCELLED' } } })
      ]);
      const allDispatched = reqItems.every((it) => new Decimal(it.dispatchedQty).gte(it.approvedQty));
      const allDispatchesDone = allDispatches.every((d) => d.status === 'RECEIVED');
      if (allDispatched && allDispatchesDone) {
        await tx.stockRequest.update({
          where: { id: dispatch.stockRequestId },
          data: { status: 'COMPLETED', completedAt: new Date() }
        });
      }
    }

    // Notifications to Warehouse & Owner
    const recTitle = `Receipt Confirmed (${grnNo}) — ${dispatch.destinationBranch.name}`;
    const recMsg = `${dispatch.destinationBranch.name} verified delivery for ${dispatch.dispatchNo}${persistedDiscrepancies.length ? ` with ${persistedDiscrepancies.length} discrepancy alert(s)` : ''}.`;
    await notifyBranchUsers(tx, {
      companyId: req.companyId,
      branchId: dispatch.warehouseId,
      type: persistedDiscrepancies.length ? 'STOCK_DISCREPANCY' : 'STOCK_RECEIPT',
      title: recTitle,
      message: recMsg,
      metadata: { receiptId: receipt.id, grnNo, route: persistedDiscrepancies.length ? '/warehouse/discrepancies' : '/warehouse/receipts' }
    });
    await notifyOwners(tx, {
      companyId: req.companyId,
      type: persistedDiscrepancies.length ? 'STOCK_DISCREPANCY' : 'STOCK_RECEIPT',
      title: recTitle,
      message: recMsg,
      metadata: { receiptId: receipt.id, grnNo, route: '/owner/warehouses' }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: dispatch.destinationBranchId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'WAREHOUSE',
        action: 'STOCK_RECEIPT_CONFIRMED',
        entityId: receipt.id,
        newValue: {
          grnNo,
          dispatchNo: dispatch.dispatchNo,
          dispatchStatus: nextDispatchStatus,
          discrepancies: persistedDiscrepancies.map((d) => d.discrepancyNo)
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return { receipt, discrepancies: persistedDiscrepancies, dispatchStatus: nextDispatchStatus };
  });

  emitCompany(req.companyId, 'warehouse:receipt_confirmed', {
    receiptId: result.receipt.id,
    dispatchId: dispatch.id,
    warehouseId: dispatch.warehouseId,
    branchId: dispatch.destinationBranchId
  });
  emitCompany(req.companyId, 'inventory:updated', { branchId: dispatch.destinationBranchId });

  return { ...result, duplicate: false };
}

export async function listReceipts(req, { warehouseId, branchId } = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const scopeFilter = isOwner
    ? {
        ...(warehouseId && warehouseId !== 'ALL' ? { warehouseId } : {}),
        ...(branchId && branchId !== 'ALL' ? { destinationBranchId: branchId } : {})
      }
    : {
        OR: [{ warehouseId: { in: req.allowedBranchIds } }, { destinationBranchId: { in: req.allowedBranchIds } }]
      };

  return prisma.stockReceipt.findMany({
    where: { companyId: req.companyId, ...scopeFilter },
    include: RECEIPT_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: 150
  });
}

export async function listDiscrepancies(req, { warehouseId, branchId, productId, status, type, startDate, endDate, search } = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const scopeFilter = isOwner
    ? {
        ...(warehouseId && warehouseId !== 'ALL' ? { warehouseId } : {}),
        ...(branchId && branchId !== 'ALL' ? { destinationBranchId: branchId } : {})
      }
    : {
        OR: [{ warehouseId: { in: req.allowedBranchIds } }, { destinationBranchId: { in: req.allowedBranchIds } }]
      };

  return prisma.stockDiscrepancy.findMany({
    where: {
      companyId: req.companyId,
      ...scopeFilter,
      ...(productId && productId !== 'ALL' ? { productId } : {}),
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(type && type !== 'ALL' ? { type } : {}),
      ...(startDate || endDate
        ? {
            createdAt: {
              ...(startDate ? { gte: new Date(startDate) } : {}),
              ...(endDate ? { lte: new Date(`${endDate}T23:59:59.999Z`) } : {})
            }
          }
        : {}),
      ...(search?.trim()
        ? {
            OR: [
              { discrepancyNo: { contains: search.trim(), mode: 'insensitive' } },
              { reportedByUid: { contains: search.trim(), mode: 'insensitive' } },
              { product: { name: { contains: search.trim(), mode: 'insensitive' } } },
              { stockDispatch: { dispatchNo: { contains: search.trim(), mode: 'insensitive' } } }
            ]
          }
        : {})
    },
    include: DISCREPANCY_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: 200
  });
}

export async function investigateDiscrepancy(req, id, input, meta) {
  const existing = await prisma.stockDiscrepancy.findFirst({
    where: { id, companyId: req.companyId },
    include: DISCREPANCY_INCLUDE
  });
  if (!existing) throw new AppError('Discrepancy record not found', 404, 'DISCREPANCY_NOT_FOUND');

  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(existing.warehouseId)) {
    throw new AppError('Only warehouse staff of the source warehouse or Company Owner can submit investigation notes', 403, 'WAREHOUSE_FORBIDDEN');
  }
  if (['RESOLVED', 'CLOSED'].includes(existing.status)) {
    throw new AppError('Resolved/closed discrepancies cannot be modified', 409, 'DISCREPANCY_CLOSED');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.stockDiscrepancy.update({
      where: { id: existing.id },
      data: { status: input.status },
      include: DISCREPANCY_INCLUDE
    });

    await tx.discrepancyInvestigation.create({
      data: {
        companyId: req.companyId,
        stockDiscrepancyId: existing.id,
        actorUserId: req.user.id,
        actorUid: req.user.uid,
        actorRole: req.user.userType,
        action: `INVESTIGATION_${input.status}`,
        notes: input.notes,
        previousStatus: existing.status,
        newStatus: input.status
      }
    });

    await notifyBranchUsers(tx, {
      companyId: req.companyId,
      branchId: existing.destinationBranchId,
      type: 'STOCK_DISCREPANCY',
      title: `Discrepancy ${existing.discrepancyNo} Updated`,
      message: `${existing.warehouse.name} marked ${existing.discrepancyNo} as ${input.status.replace('_', ' ')}: ${input.notes}`,
      metadata: { discrepancyId: existing.id }
    });
    await notifyOwners(tx, {
      companyId: req.companyId,
      type: 'STOCK_DISCREPANCY',
      title: `Discrepancy ${existing.discrepancyNo} Updated`,
      message: `${req.user.uid} updated ${existing.discrepancyNo} → ${input.status}`,
      metadata: { discrepancyId: existing.id, route: '/owner/warehouses' }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.warehouseId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'WAREHOUSE',
        action: 'DISCREPANCY_INVESTIGATED',
        entityId: existing.id,
        previousValue: { status: existing.status },
        newValue: { status: input.status, notes: input.notes },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  emitCompany(req.companyId, 'warehouse:discrepancy_updated', { discrepancyId: updated.id, status: updated.status });
  return updated;
}

export async function resolveDiscrepancy(req, id, input, meta) {
  const existing = await prisma.stockDiscrepancy.findFirst({
    where: { id, companyId: req.companyId },
    include: DISCREPANCY_INCLUDE
  });
  if (!existing) throw new AppError('Discrepancy record not found', 404, 'DISCREPANCY_NOT_FOUND');

  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(existing.warehouseId)) {
    throw new AppError('Unauthorized to resolve discrepancy', 403, 'WAREHOUSE_FORBIDDEN');
  }
  if (['RESOLVED', 'CLOSED'].includes(existing.status)) {
    throw new AppError('Discrepancy is already resolved/closed', 409, 'DISCREPANCY_CLOSED');
  }

  const updated = await prisma.$transaction(async (tx) => {
    let replacementReqId = null;

    if (input.resolutionAction === 'ACCEPT_EXCESS') {
      if (existing.type !== 'EXCESS' || Number(existing.excessQty) <= 0) {
        throw new AppError('ACCEPT_EXCESS is only valid for EXCESS discrepancies', 400, 'INVALID_RESOLUTION_ACTION');
      }
      const exQty = new Decimal(existing.excessQty);
      const destInv = await tx.branchInventory.findUnique({
        where: { branchId_productId: { branchId: existing.destinationBranchId, productId: existing.productId } }
      });
      const newQty = new Decimal(destInv?.quantity || 0).plus(exQty);
      const updatedInv = await tx.branchInventory.upsert({
        where: { branchId_productId: { branchId: existing.destinationBranchId, productId: existing.productId } },
        update: { quantity: newQty.toFixed(3), isAvailable: true },
        create: {
          companyId: req.companyId,
          branchId: existing.destinationBranchId,
          productId: existing.productId,
          isAvailable: true,
          quantity: newQty.toFixed(3),
          avgCost: existing.unitCost
        }
      });
      await tx.stockMovement.create({
        data: {
          companyId: req.companyId,
          branchId: existing.destinationBranchId,
          productId: existing.productId,
          branchInventoryId: updatedInv.id,
          type: 'EXCESS_ACCEPTED',
          quantity: exQty.toFixed(3),
          unitCost: existing.unitCost,
          balanceAfter: newQty.toFixed(3),
          referenceType: 'STOCK_DISCREPANCY',
          referenceId: existing.discrepancyNo,
          reason: `Authorized excess acceptance (${existing.discrepancyNo}): ${input.notes}`,
          createdByUid: req.user.uid
        }
      });
    } else if (input.resolutionAction === 'WRITE_OFF_DAMAGE') {
      if (existing.type !== 'DAMAGE' || Number(existing.damagedQty) <= 0) {
        throw new AppError('WRITE_OFF_DAMAGE is only valid for DAMAGE discrepancies', 400, 'INVALID_RESOLUTION_ACTION');
      }
      const dmgQty = new Decimal(existing.damagedQty);
      const destInv = await tx.branchInventory.findUnique({
        where: { branchId_productId: { branchId: existing.destinationBranchId, productId: existing.productId } }
      });
      if (destInv) {
        const nextDmg = Decimal.max(0, new Decimal(destInv.damagedQty).minus(dmgQty));
        await tx.branchInventory.update({
          where: { id: destInv.id },
          data: { damagedQty: nextDmg.toFixed(3) }
        });
        await tx.stockMovement.create({
          data: {
            companyId: req.companyId,
            branchId: existing.destinationBranchId,
            productId: existing.productId,
            branchInventoryId: destInv.id,
            type: 'DAMAGE_WRITEOFF',
            quantity: dmgQty.toFixed(3),
            unitCost: existing.unitCost,
            balanceAfter: destInv.quantity,
            referenceType: 'STOCK_DISCREPANCY',
            referenceId: existing.discrepancyNo,
            reason: `Damaged stock write-off (${existing.discrepancyNo}): ${input.notes}`,
            createdByUid: req.user.uid
          }
        });
      }
    } else if (input.resolutionAction === 'REPLACEMENT_DISPATCH') {
      const replQty = Number(existing.shortageQty) > 0 ? new Decimal(existing.shortageQty) : new Decimal(existing.damagedQty);
      if (replQty.lte(0)) {
        throw new AppError('No shortage or damaged quantity to replace', 400, 'INVALID_RESOLUTION_ACTION');
      }
      const reqNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'STOCK_REQUEST', 'REQ');
      const replReq = await tx.stockRequest.create({
        data: {
          companyId: req.companyId,
          requestNo: reqNo,
          warehouseId: existing.warehouseId,
          requestingBranchId: existing.destinationBranchId,
          requestedByUserId: req.user.id,
          requestedByUid: req.user.uid,
          priority: 'HIGH',
          reason: `Replacement for discrepancy ${existing.discrepancyNo}: ${input.notes}`,
          status: 'APPROVED',
          ownerApprovedByUid: req.user.uid,
          ownerApprovedAt: new Date(),
          reviewedByUid: req.user.uid,
          reviewedAt: new Date(),
          items: {
            create: {
              productId: existing.productId,
              requestedQty: replQty.toFixed(3),
              approvedQty: replQty.toFixed(3),
              remarks: `Replacement for ${existing.discrepancyNo}`
            }
          }
        }
      });
      replacementReqId = replReq.id;
    }

    const row = await tx.stockDiscrepancy.update({
      where: { id: existing.id },
      data: {
        status: input.finalStatus,
        resolutionAction: input.resolutionAction,
        resolvedByUid: req.user.uid,
        resolvedAt: new Date(),
        ...(replacementReqId ? { replacementDispatchId: replacementReqId } : {})
      },
      include: DISCREPANCY_INCLUDE
    });

    await tx.discrepancyInvestigation.create({
      data: {
        companyId: req.companyId,
        stockDiscrepancyId: existing.id,
        actorUserId: req.user.id,
        actorUid: req.user.uid,
        actorRole: req.user.userType,
        action: `RESOLVED_${input.resolutionAction}`,
        notes: input.notes,
        previousStatus: existing.status,
        newStatus: input.finalStatus
      }
    });

    await notifyBranchUsers(tx, {
      companyId: req.companyId,
      branchId: existing.destinationBranchId,
      type: 'STOCK_DISCREPANCY',
      title: `Discrepancy ${existing.discrepancyNo} Resolved`,
      message: `${input.resolutionAction.replace('_', ' ')}: ${input.notes}`,
      metadata: { discrepancyId: existing.id }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.warehouseId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'WAREHOUSE',
        action: 'DISCREPANCY_RESOLVED',
        entityId: existing.id,
        previousValue: { status: existing.status },
        newValue: { status: input.finalStatus, resolutionAction: input.resolutionAction, replacementReqId },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  emitCompany(req.companyId, 'warehouse:discrepancy_updated', { discrepancyId: updated.id, status: updated.status });
  emitCompany(req.companyId, 'inventory:updated', { branchId: existing.destinationBranchId });
  return updated;
}
