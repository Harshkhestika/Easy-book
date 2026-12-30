import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextCompanySeq, nextYearlyCompanyDocNo } from '../../utils/idGenerator.js';
import { resolveUnitQuantity } from '../../utils/unitConversion.js';
import { buildCsvBuffer, buildExcelBuffer, buildPdfBuffer } from '../../utils/exportBuffers.js';
import { getIO } from '../../sockets/index.js';

function emitCompany(companyId, event, payload) {
  const io = getIO();
  if (!io) return;
  io.to(`company:${companyId}`).emit(event, payload);
  io.to(`company:${companyId}`).emit('notification:updated', payload);
}

const EXTERNAL_DISPATCH_INCLUDE = {
  warehouse: { select: { id: true, branchCode: true, warehouseCode: true, name: true, city: true } },
  destinationBranch: { select: { id: true, branchCode: true, name: true, city: true } },
  externalDestination: true,
  stockRequest: { select: { id: true, requestNo: true, status: true, priority: true } },
  items: {
    include: {
      product: { select: { id: true, sku: true, name: true, unitSymbol: true, purchasePrice: true, sellingPrice: true } }
    }
  },
  statusHistories: { orderBy: { createdAt: 'asc' } },
  externalReceipts: {
    include: {
      items: {
        include: { product: { select: { id: true, sku: true, name: true, unitSymbol: true } } }
      }
    },
    orderBy: { createdAt: 'desc' }
  }
};

function canReceiveManual(req) {
  if (req.user.userType === 'OWNER') return true;
  const keys = req.permissionKeys || [];
  return keys.includes('dispatch.receive_manual');
}

function canRecordPartialOrDamage(req) {
  if (req.user.userType === 'OWNER') return true;
  const keys = req.permissionKeys || [];
  return keys.includes('dispatch.receive_partial') || keys.includes('dispatch.record_shortage_damage');
}

function buildDestinationSnapshot(dest) {
  return {
    id: dest.id || null,
    destinationCode: dest.destinationCode || null,
    destinationName: dest.destinationName,
    companyName: dest.companyName || null,
    contactPerson: dest.contactPerson || null,
    mobile: dest.mobile,
    email: dest.email || null,
    address: dest.address,
    city: dest.city,
    state: dest.state,
    stateCode: dest.stateCode || null,
    pinCode: dest.pinCode,
    gstin: dest.gstin || null,
    destinationType: dest.destinationType || 'CUSTOMER'
  };
}

export async function listDestinations(req, { search, destinationType, activeOnly } = {}) {
  return prisma.externalDestination.findMany({
    where: {
      companyId: req.companyId,
      ...(activeOnly === 'true' ? { isActive: true } : {}),
      ...(destinationType && destinationType !== 'ALL' ? { destinationType } : {}),
      ...(search?.trim()
        ? {
            OR: [
              { destinationName: { contains: search.trim(), mode: 'insensitive' } },
              { companyName: { contains: search.trim(), mode: 'insensitive' } },
              { destinationCode: { contains: search.trim(), mode: 'insensitive' } },
              { mobile: { contains: search.trim(), mode: 'insensitive' } },
              { city: { contains: search.trim(), mode: 'insensitive' } }
            ]
          }
        : {})
    },
    orderBy: [{ isActive: 'desc' }, { destinationName: 'asc' }],
    take: 250
  });
}

export async function createDestination(req, input, meta) {
  return prisma.$transaction(async (tx) => {
    const seq = await nextCompanySeq(tx, req.companyId, 'EXTERNAL_DEST');
    const destinationCode = `DEST-${String(seq).padStart(5, '0')}`;
    const created = await tx.externalDestination.create({
      data: {
        companyId: req.companyId,
        destinationCode,
        destinationName: input.destinationName,
        companyName: input.companyName || null,
        contactPerson: input.contactPerson || null,
        mobile: input.mobile,
        email: input.email || null,
        address: input.address,
        city: input.city,
        state: input.state,
        stateCode: input.stateCode || null,
        pinCode: input.pinCode,
        gstin: input.gstin || null,
        destinationType: input.destinationType || 'CUSTOMER',
        createdByUid: req.user.uid
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'WAREHOUSE',
        action: 'EXTERNAL_DESTINATION_CREATED',
        entityId: created.id,
        newValue: { destinationCode, destinationName: created.destinationName, destinationType: created.destinationType },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return created;
  });
}

export async function updateDestination(req, id, input, meta) {
  const existing = await prisma.externalDestination.findFirst({ where: { id, companyId: req.companyId } });
  if (!existing) throw new AppError('External destination not found', 404, 'DESTINATION_NOT_FOUND');

  const updated = await prisma.externalDestination.update({
    where: { id },
    data: {
      ...(input.destinationName !== undefined ? { destinationName: input.destinationName } : {}),
      ...(input.companyName !== undefined ? { companyName: input.companyName || null } : {}),
      ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson || null } : {}),
      ...(input.mobile !== undefined ? { mobile: input.mobile } : {}),
      ...(input.email !== undefined ? { email: input.email || null } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.state !== undefined ? { state: input.state } : {}),
      ...(input.stateCode !== undefined ? { stateCode: input.stateCode || null } : {}),
      ...(input.pinCode !== undefined ? { pinCode: input.pinCode } : {}),
      ...(input.gstin !== undefined ? { gstin: input.gstin || null } : {}),
      ...(input.destinationType !== undefined ? { destinationType: input.destinationType } : {}),
      ...(input.isActive !== undefined ? { isActive: Boolean(input.isActive) } : {})
    }
  });

  await prisma.auditLog.create({
    data: {
      companyId: req.companyId,
      userId: req.user.id,
      userUid: req.user.uid,
      userRole: req.user.userType,
      module: 'WAREHOUSE',
      action: 'EXTERNAL_DESTINATION_UPDATED',
      entityId: updated.id,
      previousValue: { destinationName: existing.destinationName, isActive: existing.isActive },
      newValue: { destinationName: updated.destinationName, isActive: updated.isActive },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    }
  });

  return updated;
}

export async function listAllDispatchesDashboard(req, { dispatchType, status, dispatchPurpose, warehouseId, dateFrom, dateTo, search } = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const scopeFilter = isOwner
    ? warehouseId && warehouseId !== 'ALL'
      ? { warehouseId }
      : {}
    : {
        OR: [{ warehouseId: { in: req.allowedBranchIds } }, { destinationBranchId: { in: req.allowedBranchIds } }]
      };

  const dateFilter = {};
  if (dateFrom) dateFilter.gte = new Date(dateFrom);
  if (dateTo) {
    const end = new Date(dateTo);
    end.setHours(23, 59, 59, 999);
    dateFilter.lte = end;
  }

  const rows = await prisma.stockDispatch.findMany({
    where: {
      companyId: req.companyId,
      ...scopeFilter,
      ...(dispatchType && dispatchType !== 'ALL' ? { dispatchType } : {}),
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(dispatchPurpose && dispatchPurpose !== 'ALL' ? { dispatchPurpose } : {}),
      ...(dateFrom || dateTo ? { dispatchDate: dateFilter } : {}),
      ...(search?.trim()
        ? {
            OR: [
              { dispatchNo: { contains: search.trim(), mode: 'insensitive' } },
              { vehicleNumber: { contains: search.trim(), mode: 'insensitive' } },
              { driverName: { contains: search.trim(), mode: 'insensitive' } },
              { lrNumber: { contains: search.trim(), mode: 'insensitive' } },
              { destinationBranch: { name: { contains: search.trim(), mode: 'insensitive' } } },
              { externalDestination: { destinationName: { contains: search.trim(), mode: 'insensitive' } } },
              { warehouse: { name: { contains: search.trim(), mode: 'insensitive' } } }
            ]
          }
        : {})
    },
    include: EXTERNAL_DISPATCH_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: 250
  });

  const summary = {
    total: rows.length,
    branchTransfers: rows.filter((r) => r.dispatchType === 'BRANCH_TRANSFER').length,
    externalDispatches: rows.filter((r) => r.dispatchType === 'EXTERNAL_DISPATCH').length,
    inTransit: rows.filter((r) => ['IN_TRANSIT', 'DISPATCHED', 'PARTIALLY_RECEIVED'].includes(r.status)).length,
    received: rows.filter((r) => ['RECEIVED', 'DELIVERED'].includes(r.status)).length,
    drafts: rows.filter((r) => r.status === 'DRAFT').length
  };

  return { dispatches: rows, summary };
}

export async function createExternalDispatch(req, input, filesMap = {}, meta) {
  if (input.idempotencyKey) {
    const existing = await prisma.stockDispatch.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } },
      include: EXTERNAL_DISPATCH_INCLUDE
    });
    if (existing) return { dispatch: existing, duplicate: true };
  }

  const warehouse = await prisma.branch.findFirst({
    where: { id: input.warehouseId, companyId: req.companyId, branchType: 'WAREHOUSE', isActive: true }
  });
  if (!warehouse) throw new AppError('Source warehouse not found or inactive', 404, 'WAREHOUSE_NOT_FOUND');

  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(warehouse.id)) {
    throw new AppError('Not authorized to dispatch from this warehouse', 403, 'BRANCH_FORBIDDEN');
  }

  if (input.dispatchPurpose === 'AGAINST_INVOICE' && !input.linkedInvoiceId) {
    throw new AppError('linkedInvoiceId is required when dispatch purpose is AGAINST_INVOICE', 400, 'INVOICE_LINK_REQUIRED');
  }

  if (input.linkedInvoiceId) {
    const inv = await prisma.salesInvoice.findFirst({
      where: { id: input.linkedInvoiceId, companyId: req.companyId }
    });
    if (!inv) throw new AppError('Linked sales invoice not found', 404, 'INVOICE_NOT_FOUND');
  }

  const company = await prisma.company.findUnique({ where: { id: req.companyId } });
  const isConfirm = (input.action || 'CONFIRM') === 'CONFIRM';

  // Merge duplicate products in base qty later — first preserve items list (if same product & unit, keep clean; resolve per row)
  const created = await prisma.$transaction(async (tx) => {
    let savedDest = null;
    let snapshot = null;

    if (input.externalDestinationId) {
      savedDest = await tx.externalDestination.findFirst({
        where: { id: input.externalDestinationId, companyId: req.companyId, isActive: true }
      });
      if (!savedDest) throw new AppError('Saved external destination not found or inactive', 404, 'DESTINATION_NOT_FOUND');
      snapshot = buildDestinationSnapshot(savedDest);
    } else if (input.externalDestination) {
      if (input.saveToDirectory) {
        const seq = await nextCompanySeq(tx, req.companyId, 'EXTERNAL_DEST');
        const destinationCode = `DEST-${String(seq).padStart(5, '0')}`;
        savedDest = await tx.externalDestination.create({
          data: {
            companyId: req.companyId,
            destinationCode,
            destinationName: input.externalDestination.destinationName,
            companyName: input.externalDestination.companyName || null,
            contactPerson: input.externalDestination.contactPerson || null,
            mobile: input.externalDestination.mobile,
            email: input.externalDestination.email || null,
            address: input.externalDestination.address,
            city: input.externalDestination.city,
            state: input.externalDestination.state,
            stateCode: input.externalDestination.stateCode || null,
            pinCode: input.externalDestination.pinCode,
            gstin: input.externalDestination.gstin || null,
            destinationType: input.externalDestination.destinationType || 'CUSTOMER',
            createdByUid: req.user.uid
          }
        });
        snapshot = buildDestinationSnapshot(savedDest);
      } else {
        snapshot = buildDestinationSnapshot(input.externalDestination);
      }
    }

    const dispatchNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'EXTERNAL_DISPATCH', 'EDP');
    const dispatchDate = input.dispatchDate ? new Date(input.dispatchDate) : new Date();

    // Aggregate per productId cleanly using resolved base units
    const byProduct = new Map();
    for (const row of input.items) {
      const prod = await tx.product.findFirst({ where: { id: row.productId, companyId: req.companyId, isActive: true } });
      if (!prod) throw new AppError('Product not found or inactive', 404, 'PRODUCT_NOT_FOUND');
      const conv = await resolveUnitQuantity(tx, {
        company,
        product: prod,
        quantity: row.dispatchedQty,
        unitSymbol: row.unitSymbol,
        enforceWholeBase: false
      });

      const prev = byProduct.get(prod.id);
      if (prev) {
        prev.baseQty = prev.baseQty.plus(conv.baseQuantity);
        prev.unitSymbol = prod.unitSymbol;
        prev.conversionFactor = new Decimal(1);
        prev.transQty = prev.baseQty;
        if (row.batchNumber) prev.batchNumber = row.batchNumber;
        if (row.remarks) prev.remarks = row.remarks;
      } else {
        byProduct.set(prod.id, {
          prod,
          baseQty: conv.baseQuantity,
          transQty: conv.transQuantity,
          unitSymbol: conv.unitSymbol,
          conversionFactor: conv.conversionFactor,
          sellingPrice: row.sellingPrice ?? null,
          batchNumber: row.batchNumber || null,
          remarks: row.remarks || null
        });
      }
    }

    const preparedItems = [];
    for (const item of byProduct.values()) {
      const lockedRows = await tx.$queryRaw`
        SELECT id, quantity, "avgCost"
        FROM "BranchInventory"
        WHERE "branchId" = ${warehouse.id} AND "productId" = ${item.prod.id}
        FOR UPDATE
      `;
      const whInv = lockedRows[0];
      const availableQty = new Decimal(whInv?.quantity || 0);
      const unitCost = new Decimal(whInv?.avgCost || item.prod.purchasePrice || 0);

      if (isConfirm) {
        if (item.baseQty.gt(availableQty)) {
          throw new AppError(
            `Insufficient warehouse stock for ${item.prod.name}. Available: ${availableQty.toFixed(2)} ${item.prod.unitSymbol}, Requested Dispatch: ${item.baseQty.toFixed(2)} ${item.prod.unitSymbol}`,
            400,
            'INSUFFICIENT_WAREHOUSE_STOCK'
          );
        }
        const newWhQty = availableQty.minus(item.baseQty);
        await tx.branchInventory.update({
          where: { id: whInv.id },
          data: { quantity: newWhQty.toFixed(3) }
        });

        await tx.stockMovement.create({
          data: {
            companyId: req.companyId,
            branchId: warehouse.id,
            locationType: 'WAREHOUSE',
            productId: item.prod.id,
            branchInventoryId: whInv.id,
            type: 'DISPATCH_OUT',
            quantity: item.baseQty.toFixed(3),
            quantityIn: '0.000',
            quantityOut: item.baseQty.toFixed(3),
            transUnitSymbol: item.unitSymbol,
            transQuantity: item.transQty.toFixed(3),
            unitConversionFactor: item.conversionFactor.toFixed(6),
            unitCost: unitCost.toFixed(2),
            balanceAfter: newWhQty.toFixed(3),
            referenceType: 'EXTERNAL_DISPATCH',
            referenceId: dispatchNo,
            sourceLocation: warehouse.name,
            destinationLocation: `${snapshot.destinationName} (${snapshot.city})`,
            sourceRefId: input.linkedInvoiceId || dispatchNo,
            reason: `External dispatch (${input.dispatchPurpose}) to ${snapshot.destinationName}`,
            responsibleUserId: req.user.id,
            createdByUid: req.user.uid
          }
        });
      }

      preparedItems.push({
        productId: item.prod.id,
        approvedQty: item.baseQty.toFixed(3),
        dispatchedQty: item.baseQty.toFixed(3),
        unitSymbol: item.unitSymbol,
        unitConversionFactor: item.conversionFactor.toFixed(6),
        baseQuantity: item.baseQty.toFixed(3),
        sellingPrice: item.sellingPrice !== null && item.sellingPrice !== undefined ? new Decimal(item.sellingPrice).toFixed(2) : null,
        unitCost: unitCost.toFixed(2),
        batchNumber: item.batchNumber,
        remarks: item.remarks
      });
    }

    const initialStatus = isConfirm ? 'IN_TRANSIT' : 'DRAFT';
    const dispatch = await tx.stockDispatch.create({
      data: {
        companyId: req.companyId,
        dispatchNo,
        dispatchType: 'EXTERNAL_DISPATCH',
        dispatchPurpose: input.dispatchPurpose,
        warehouseId: warehouse.id,
        destinationBranchId: null,
        externalDestinationId: savedDest?.id || null,
        externalDestSnapshot: snapshot,
        linkedInvoiceId: input.linkedInvoiceId || null,
        dispatchedByUserId: req.user.id,
        dispatchedByUid: req.user.uid,
        dispatchDate,
        transportDetails: input.transportDetails || null,
        vehicleType: input.vehicleType || null,
        vehicleNumber: input.vehicleNumber || null,
        driverName: input.driverName || null,
        driverMobile: input.driverMobile || null,
        transportCompany: input.transportCompany || null,
        lrNumber: input.lrNumber || null,
        expectedDeliveryDate: input.expectedDeliveryDate ? new Date(input.expectedDeliveryDate) : null,
        transportCharges: new Decimal(input.transportCharges || 0).toFixed(2),
        otherCharges: new Decimal(input.otherCharges || 0).toFixed(2),
        challanUrl: filesMap.challanUrl || null,
        transportReceiptUrl: filesMap.transportReceiptUrl || null,
        supportingDocUrl: filesMap.supportingDocUrl || null,
        remarks: input.remarks || null,
        status: initialStatus,
        idempotencyKey: input.idempotencyKey || null,
        items: { create: preparedItems },
        statusHistories: {
          create: {
            companyId: req.companyId,
            previousStatus: null,
            newStatus: initialStatus,
            remarks: isConfirm ? 'External dispatch confirmed & stock deducted from warehouse' : 'Saved as external dispatch draft',
            actorUserId: req.user.id,
            actorUid: req.user.uid,
            actorRole: req.user.userType
          }
        }
      },
      include: EXTERNAL_DISPATCH_INCLUDE
    });

    if (isConfirm) {
      const owners = await tx.user.findMany({
        where: { companyId: req.companyId, userType: 'OWNER', isActive: true },
        select: { id: true }
      });
      if (owners.length) {
        await tx.notification.createMany({
          data: owners.map((o) => ({
            companyId: req.companyId,
            recipientUserId: o.id,
            type: 'EXTERNAL_DISPATCH',
            title: `External Dispatch ${dispatchNo} Dispatched`,
            message: `${warehouse.name} dispatched ${preparedItems.length} item(s) to ${snapshot.destinationName} (${snapshot.city}).`,
            metadata: { dispatchId: dispatch.id, dispatchNo, dispatchType: 'EXTERNAL_DISPATCH' }
          }))
        });
      }
    }

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: warehouse.id,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'WAREHOUSE',
        action: isConfirm ? 'EXTERNAL_DISPATCH_CONFIRMED' : 'EXTERNAL_DISPATCH_DRAFT_CREATED',
        entityId: dispatch.id,
        newValue: {
          dispatchNo,
          status: initialStatus,
          destinationName: snapshot.destinationName,
          purpose: input.dispatchPurpose,
          itemCount: preparedItems.length
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return dispatch;
  });

  emitCompany(req.companyId, 'warehouse:dispatch_created', { dispatchId: created.id, dispatchType: 'EXTERNAL_DISPATCH', status: created.status });
  return { dispatch: created, duplicate: false };
}

export async function confirmExternalDispatchDraft(req, id, meta) {
  const existing = await prisma.stockDispatch.findFirst({
    where: { id, companyId: req.companyId, dispatchType: 'EXTERNAL_DISPATCH' },
    include: EXTERNAL_DISPATCH_INCLUDE
  });
  if (!existing) throw new AppError('External dispatch not found', 404, 'DISPATCH_NOT_FOUND');
  if (existing.status !== 'DRAFT') {
    throw new AppError(`Only DRAFT dispatches can be confirmed (current: ${existing.status})`, 409, 'INVALID_DISPATCH_STATE');
  }
  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(existing.warehouseId)) {
    throw new AppError('Not authorized for source warehouse', 403, 'BRANCH_FORBIDDEN');
  }

  const destLabel = existing.externalDestSnapshot?.destinationName || existing.externalDestination?.destinationName || 'External Destination';

  const updated = await prisma.$transaction(async (tx) => {
    for (const item of existing.items) {
      const lockedRows = await tx.$queryRaw`
        SELECT id, quantity, "avgCost"
        FROM "BranchInventory"
        WHERE "branchId" = ${existing.warehouseId} AND "productId" = ${item.productId}
        FOR UPDATE
      `;
      const whInv = lockedRows[0];
      const available = new Decimal(whInv?.quantity || 0);
      const qty = new Decimal(item.dispatchedQty);
      if (qty.gt(available)) {
        throw new AppError(
          `Insufficient warehouse stock for ${item.product.name}. Available: ${available.toFixed(2)}, Required: ${qty.toFixed(2)}`,
          400,
          'INSUFFICIENT_WAREHOUSE_STOCK'
        );
      }
      const newQty = available.minus(qty);
      await tx.branchInventory.update({ where: { id: whInv.id }, data: { quantity: newQty.toFixed(3) } });

      await tx.stockMovement.create({
        data: {
          companyId: req.companyId,
          branchId: existing.warehouseId,
          locationType: 'WAREHOUSE',
          productId: item.productId,
          branchInventoryId: whInv.id,
          type: 'DISPATCH_OUT',
          quantity: qty.toFixed(3),
          quantityIn: '0.000',
          quantityOut: qty.toFixed(3),
          transUnitSymbol: item.unitSymbol || item.product.unitSymbol,
          transQuantity: qty.div(item.unitConversionFactor || 1).toFixed(3),
          unitConversionFactor: item.unitConversionFactor ? new Decimal(item.unitConversionFactor).toFixed(6) : '1.000000',
          unitCost: new Decimal(whInv?.avgCost || item.unitCost || 0).toFixed(2),
          balanceAfter: newQty.toFixed(3),
          referenceType: 'EXTERNAL_DISPATCH',
          referenceId: existing.dispatchNo,
          sourceLocation: existing.warehouse.name,
          destinationLocation: destLabel,
          sourceRefId: existing.linkedInvoiceId || existing.dispatchNo,
          reason: `External dispatch confirmed (${existing.dispatchPurpose}) to ${destLabel}`,
          responsibleUserId: req.user.id,
          createdByUid: req.user.uid
        }
      });
    }

    const row = await tx.stockDispatch.update({
      where: { id: existing.id },
      data: { status: 'IN_TRANSIT', dispatchedByUid: req.user.uid, dispatchedByUserId: req.user.id },
      include: EXTERNAL_DISPATCH_INCLUDE
    });

    await tx.dispatchStatusHistory.create({
      data: {
        companyId: req.companyId,
        stockDispatchId: existing.id,
        previousStatus: existing.status,
        newStatus: 'IN_TRANSIT',
        remarks: 'Draft confirmed & dispatched in transit',
        actorUserId: req.user.id,
        actorUid: req.user.uid,
        actorRole: req.user.userType
      }
    });

    return row;
  });

  emitCompany(req.companyId, 'warehouse:dispatch_created', { dispatchId: updated.id, status: updated.status });
  return updated;
}

export async function updateExternalDispatchStatus(req, id, input, meta) {
  const existing = await prisma.stockDispatch.findFirst({
    where: { id, companyId: req.companyId },
    include: EXTERNAL_DISPATCH_INCLUDE
  });
  if (!existing) throw new AppError('Dispatch not found', 404, 'DISPATCH_NOT_FOUND');

  if (existing.dispatchType !== 'EXTERNAL_DISPATCH') {
    throw new AppError('Use branch GRN flow for internal branch transfers', 400, 'NOT_EXTERNAL_DISPATCH');
  }

  const stockDeductedStates = ['DISPATCHED', 'IN_TRANSIT', 'DELIVERY_FAILED', 'PARTIALLY_RECEIVED', 'DELIVERED'];
  const returnStates = ['RETURNED', 'CANCELLED'];

  const updated = await prisma.$transaction(async (tx) => {
    // If transitioning from stock-deducted state to RETURNED or CANCELLED, return only unreceived, unreturned remainder to warehouse
    if (stockDeductedStates.includes(existing.status) && returnStates.includes(input.status)) {
      for (const item of existing.items) {
        const accounted = new Decimal(item.receivedQty).plus(item.shortageQty).plus(item.damagedQty).plus(item.returnedQty);
        const remainingToReturn = new Decimal(item.dispatchedQty).minus(accounted);
        if (remainingToReturn.gt(0)) {
          const lockedRows = await tx.$queryRaw`
            SELECT id, quantity, "avgCost"
            FROM "BranchInventory"
            WHERE "branchId" = ${existing.warehouseId} AND "productId" = ${item.productId}
            FOR UPDATE
          `;
          const whInv = lockedRows[0];
          const prevQty = new Decimal(whInv?.quantity || 0);
          const newQty = prevQty.plus(remainingToReturn);
          await tx.branchInventory.update({ where: { id: whInv.id }, data: { quantity: newQty.toFixed(3) } });
          await tx.stockDispatchItem.update({
            where: { id: item.id },
            data: { returnedQty: new Decimal(item.returnedQty).plus(remainingToReturn).toFixed(3) }
          });

          await tx.stockMovement.create({
            data: {
              companyId: req.companyId,
              branchId: existing.warehouseId,
              locationType: 'WAREHOUSE',
              productId: item.productId,
              branchInventoryId: whInv.id,
              type: 'ADJUSTMENT_ADD',
              quantity: remainingToReturn.toFixed(3),
              quantityIn: remainingToReturn.toFixed(3),
              quantityOut: '0.000',
              transUnitSymbol: item.unitSymbol || item.product.unitSymbol,
              transQuantity: remainingToReturn.toFixed(3),
              unitConversionFactor: '1.000000',
              unitCost: new Decimal(item.unitCost || whInv?.avgCost || 0).toFixed(2),
              balanceAfter: newQty.toFixed(3),
              referenceType: 'EXTERNAL_DISPATCH_RETURN',
              referenceId: existing.dispatchNo,
              sourceLocation: existing.externalDestSnapshot?.destinationName || 'External Destination',
              destinationLocation: existing.warehouse.name,
              reason: `External dispatch ${input.status}: returned unreceived stock (${input.remarks || 'No notes'})`,
              responsibleUserId: req.user.id,
              createdByUid: req.user.uid
            }
          });
        }
      }
    }

    const row = await tx.stockDispatch.update({
      where: { id: existing.id },
      data: {
        status: input.status,
        ...(input.vehicleNumber !== undefined ? { vehicleNumber: input.vehicleNumber } : {}),
        ...(input.driverName !== undefined ? { driverName: input.driverName } : {}),
        ...(input.driverMobile !== undefined ? { driverMobile: input.driverMobile } : {}),
        ...(input.lrNumber !== undefined ? { lrNumber: input.lrNumber } : {}),
        ...(input.remarks ? { remarks: input.remarks } : {})
      },
      include: EXTERNAL_DISPATCH_INCLUDE
    });

    await tx.dispatchStatusHistory.create({
      data: {
        companyId: req.companyId,
        stockDispatchId: existing.id,
        previousStatus: existing.status,
        newStatus: input.status,
        remarks: input.remarks || `Status changed to ${input.status}`,
        actorUserId: req.user.id,
        actorUid: req.user.uid,
        actorRole: req.user.userType
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: existing.warehouseId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'WAREHOUSE',
        action: 'DISPATCH_STATUS_UPDATED',
        entityId: existing.id,
        previousValue: { status: existing.status },
        newValue: { status: input.status, remarks: input.remarks },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  emitCompany(req.companyId, 'warehouse:dispatch_updated', { dispatchId: updated.id, status: updated.status });
  return updated;
}

export async function recordManualDispatchReceipt(req, id, input, podUrl = null, meta) {
  if (!canReceiveManual(req)) {
    throw new AppError('Only the Owner or users with dispatch.receive_manual permission can record external delivery receipts', 403, 'MANUAL_RECEIVE_FORBIDDEN');
  }

  if (input.idempotencyKey) {
    const dup = await prisma.dispatchReceipt.findUnique({
      where: { companyId_idempotencyKey: { companyId: req.companyId, idempotencyKey: input.idempotencyKey } },
      include: { items: true }
    });
    if (dup) {
      const dispatch = await prisma.stockDispatch.findFirst({ where: { id, companyId: req.companyId }, include: EXTERNAL_DISPATCH_INCLUDE });
      return { receipt: dup, dispatch, duplicate: true };
    }
  }

  const company = await prisma.company.findUnique({ where: { id: req.companyId } });
  const dispatch = await prisma.stockDispatch.findFirst({
    where: { id, companyId: req.companyId },
    include: EXTERNAL_DISPATCH_INCLUDE
  });
  if (!dispatch) throw new AppError('Dispatch not found', 404, 'DISPATCH_NOT_FOUND');
  if (dispatch.dispatchType !== 'EXTERNAL_DISPATCH') {
    throw new AppError('Internal branch transfers must be received via branch GRN verification', 400, 'USE_BRANCH_GRN');
  }

  if (!company.allowSelfDispatchReceive && req.user.userType !== 'OWNER' && dispatch.dispatchedByUserId === req.user.id) {
    throw new AppError('Company policy prevents dispatcher from self-confirming external delivery receipt', 403, 'SELF_RECEIVE_FORBIDDEN');
  }

  const receivableStatuses = ['DISPATCHED', 'IN_TRANSIT', 'DELIVERED', 'PARTIALLY_RECEIVED', 'DELIVERY_FAILED'];
  if (!receivableStatuses.includes(dispatch.status)) {
    throw new AppError(`Cannot receive dispatch in ${dispatch.status} status`, 409, 'INVALID_DISPATCH_STATE');
  }

  const hasShortageOrDamageInput = input.items.some((i) => Number(i.shortageQty || 0) > 0 || Number(i.damagedQty || 0) > 0);
  if ((input.isPartial || hasShortageOrDamageInput) && !canRecordPartialOrDamage(req)) {
    throw new AppError('Permission dispatch.receive_partial or dispatch.record_shortage_damage required for partial/shortage/damage receiving', 403, 'PARTIAL_RECEIVE_FORBIDDEN');
  }

  const itemByProduct = new Map(dispatch.items.map((it) => [it.productId, it]));

  const result = await prisma.$transaction(async (tx) => {
    const receiptNo = await nextYearlyCompanyDocNo(tx, req.companyId, 'EXTERNAL_RECEIPT', 'ERC');
    const receiptItems = [];

    for (const row of input.items) {
      const dItem = itemByProduct.get(row.productId);
      if (!dItem) throw new AppError(`Product ${row.productId} is not part of this dispatch`, 400, 'PRODUCT_NOT_IN_DISPATCH');

      const recQty = new Decimal(row.receivedQty);
      const shortQty = new Decimal(row.shortageQty || 0);
      const dmgQty = new Decimal(row.damagedQty || 0);
      const batchTotal = recQty.plus(shortQty).plus(dmgQty);

      if (batchTotal.lte(0)) {
        throw new AppError(`Specify received, shortage, or damaged quantity > 0 for ${dItem.product.name}`, 400, 'ZERO_RECEIPT_ROW');
      }

      const alreadyAccounted = new Decimal(dItem.receivedQty).plus(dItem.shortageQty).plus(dItem.damagedQty).plus(dItem.returnedQty);
      const remaining = new Decimal(dItem.dispatchedQty).minus(alreadyAccounted);
      if (batchTotal.gt(remaining)) {
        throw new AppError(
          `Cannot account ${batchTotal.toFixed(2)} for ${dItem.product.name}; remaining unreceived dispatched quantity is ${remaining.toFixed(2)}`,
          400,
          'EXCEEDS_DISPATCHED_QTY'
        );
      }

      const updatedItem = await tx.stockDispatchItem.update({
        where: { id: dItem.id },
        data: {
          receivedQty: new Decimal(dItem.receivedQty).plus(recQty).toFixed(3),
          shortageQty: new Decimal(dItem.shortageQty).plus(shortQty).toFixed(3),
          damagedQty: new Decimal(dItem.damagedQty).plus(dmgQty).toFixed(3)
        }
      });

      const difference = new Decimal(dItem.dispatchedQty).minus(updatedItem.receivedQty);
      receiptItems.push({
        stockDispatchItemId: dItem.id,
        productId: dItem.productId,
        dispatchedQty: dItem.dispatchedQty,
        receivedQty: recQty.toFixed(3),
        shortageQty: shortQty.toFixed(3),
        damagedQty: dmgQty.toFixed(3),
        differenceQty: difference.toFixed(3),
        remarks: row.remarks || null
      });
    }

    const refreshedItems = await tx.stockDispatchItem.findMany({ where: { stockDispatchId: dispatch.id } });
    const allAccounted = refreshedItems.every((it) =>
      new Decimal(it.receivedQty).plus(it.shortageQty).plus(it.damagedQty).plus(it.returnedQty).gte(it.dispatchedQty)
    );
    const anyReceived = refreshedItems.some((it) => new Decimal(it.receivedQty).gt(0));
    const nextStatus = allAccounted && !input.isPartial ? 'RECEIVED' : anyReceived ? 'PARTIALLY_RECEIVED' : dispatch.status;

    const receipt = await tx.dispatchReceipt.create({
      data: {
        companyId: req.companyId,
        stockDispatchId: dispatch.id,
        receiptNo,
        receivedAt: input.receivedAt ? new Date(input.receivedAt) : new Date(),
        receivedByUserId: req.user.id,
        receivedByUid: req.user.uid,
        isPartial: Boolean(input.isPartial || !allAccounted),
        remarks: input.remarks || null,
        podUrl,
        idempotencyKey: input.idempotencyKey || null,
        items: { create: receiptItems }
      },
      include: { items: { include: { product: { select: { id: true, sku: true, name: true, unitSymbol: true } } } } }
    });

    const updatedDispatch = await tx.stockDispatch.update({
      where: { id: dispatch.id },
      data: { status: nextStatus },
      include: EXTERNAL_DISPATCH_INCLUDE
    });

    if (nextStatus !== dispatch.status) {
      await tx.dispatchStatusHistory.create({
        data: {
          companyId: req.companyId,
          stockDispatchId: dispatch.id,
          previousStatus: dispatch.status,
          newStatus: nextStatus,
          remarks: `External delivery receipt ${receiptNo} recorded (${receipt.isPartial ? 'Partial' : 'Full'})`,
          actorUserId: req.user.id,
          actorUid: req.user.uid,
          actorRole: req.user.userType
        }
      });
    }

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: dispatch.warehouseId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'WAREHOUSE',
        action: 'EXTERNAL_DISPATCH_RECEIVED',
        entityId: receipt.id,
        previousValue: { status: dispatch.status },
        newValue: { status: nextStatus, receiptNo, isPartial: receipt.isPartial, podUrl },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return { receipt, dispatch: updatedDispatch };
  });

  emitCompany(req.companyId, 'warehouse:dispatch_updated', { dispatchId: dispatch.id, status: result.dispatch.status });
  return { ...result, duplicate: false };
}

export async function reverseManualDispatchReceipt(req, dispatchId, receiptId, reason, meta) {
  if (req.user.userType !== 'OWNER' && !(req.permissionKeys || []).includes('dispatch.reverse_receipt')) {
    throw new AppError('Only Owner or users with dispatch.reverse_receipt can reverse an external receipt', 403, 'REVERSE_RECEIPT_FORBIDDEN');
  }

  const receipt = await prisma.dispatchReceipt.findFirst({
    where: { id: receiptId, stockDispatchId: dispatchId, companyId: req.companyId },
    include: { items: true }
  });
  if (!receipt) throw new AppError('Dispatch receipt not found', 404, 'RECEIPT_NOT_FOUND');
  if (receipt.isReversed) throw new AppError('Receipt is already reversed', 409, 'ALREADY_REVERSED');

  const dispatch = await prisma.stockDispatch.findFirst({
    where: { id: dispatchId, companyId: req.companyId },
    include: EXTERNAL_DISPATCH_INCLUDE
  });
  if (!dispatch) throw new AppError('Dispatch not found', 404, 'DISPATCH_NOT_FOUND');

  const updated = await prisma.$transaction(async (tx) => {
    for (const rItem of receipt.items) {
      const dItem = await tx.stockDispatchItem.findUnique({ where: { id: rItem.stockDispatchItemId } });
      await tx.stockDispatchItem.update({
        where: { id: dItem.id },
        data: {
          receivedQty: Decimal.max(0, new Decimal(dItem.receivedQty).minus(rItem.receivedQty)).toFixed(3),
          shortageQty: Decimal.max(0, new Decimal(dItem.shortageQty).minus(rItem.shortageQty)).toFixed(3),
          damagedQty: Decimal.max(0, new Decimal(dItem.damagedQty).minus(rItem.damagedQty)).toFixed(3)
        }
      });
    }

    await tx.dispatchReceipt.update({
      where: { id: receipt.id },
      data: {
        isReversed: true,
        reversalReason: reason,
        reversedByUid: req.user.uid,
        reversedAt: new Date()
      }
    });

    const refreshed = await tx.stockDispatchItem.findMany({ where: { stockDispatchId: dispatchId } });
    const anyReceived = refreshed.some((it) => new Decimal(it.receivedQty).gt(0));
    const revertedStatus = anyReceived ? 'PARTIALLY_RECEIVED' : 'IN_TRANSIT';

    const updatedDispatch = await tx.stockDispatch.update({
      where: { id: dispatchId },
      data: { status: revertedStatus },
      include: EXTERNAL_DISPATCH_INCLUDE
    });

    await tx.dispatchStatusHistory.create({
      data: {
        companyId: req.companyId,
        stockDispatchId: dispatchId,
        previousStatus: dispatch.status,
        newStatus: revertedStatus,
        remarks: `Receipt ${receipt.receiptNo} reversed: ${reason}`,
        actorUserId: req.user.id,
        actorUid: req.user.uid,
        actorRole: req.user.userType
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        branchId: dispatch.warehouseId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'WAREHOUSE',
        action: 'EXTERNAL_DISPATCH_RECEIPT_REVERSED',
        entityId: receipt.id,
        previousValue: { status: dispatch.status, receiptNo: receipt.receiptNo },
        newValue: { status: revertedStatus, reason },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return updatedDispatch;
  });

  emitCompany(req.companyId, 'warehouse:dispatch_updated', { dispatchId, status: updated.status });
  return updated;
}

export async function exportDispatchesReport(req, format = 'excel', query = {}) {
  const { dispatches, summary } = await listAllDispatchesDashboard(req, query);
  const columns = [
    { header: 'Dispatch No', key: 'dispatchNo', width: 16 },
    { header: 'Mode', key: 'dispatchType', width: 18 },
    { header: 'Purpose', key: 'dispatchPurpose', width: 18 },
    { header: 'Date', value: (r) => new Date(r.dispatchDate).toISOString().slice(0, 10), width: 12 },
    { header: 'Source Warehouse', value: (r) => r.warehouse?.name || '', width: 20 },
    {
      header: 'Destination',
      value: (r) =>
        r.dispatchType === 'EXTERNAL_DISPATCH'
          ? `${r.externalDestSnapshot?.destinationName || r.externalDestination?.destinationName || ''} (${r.externalDestSnapshot?.city || ''})`
          : r.destinationBranch?.name || '',
      width: 26
    },
    { header: 'Vehicle / LR', value: (r) => [r.vehicleNumber, r.lrNumber].filter(Boolean).join(' / '), width: 18 },
    { header: 'Items', value: (r) => r.items?.length || 0, width: 8 },
    { header: 'Status', key: 'status', width: 18 }
  ];

  const payload = {
    sheetName: 'Warehouse Dispatches',
    title: 'BillMaster Warehouse & External Dispatch Report',
    subtitle: `Generated on ${new Date().toISOString().slice(0, 10)} | Total Records: ${summary.total}`,
    columns,
    rows: dispatches,
    summaryLines: [
      { label: 'Total Dispatches', value: summary.total },
      { label: 'Internal Branch Transfers', value: summary.branchTransfers },
      { label: 'External Dispatches', value: summary.externalDispatches },
      { label: 'In Transit', value: summary.inTransit },
      { label: 'Received / Delivered', value: summary.received }
    ]
  };

  if (format === 'csv') return { buffer: buildCsvBuffer(payload), filename: 'warehouse-dispatches.csv', contentType: 'text/csv' };
  if (format === 'pdf') return { buffer: await buildPdfBuffer(payload), filename: 'warehouse-dispatches.pdf', contentType: 'application/pdf' };
  return {
    buffer: await buildExcelBuffer(payload),
    filename: 'warehouse-dispatches.xlsx',
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  };
}
