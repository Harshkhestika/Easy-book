import Decimal from 'decimal.js';
import dayjs from 'dayjs';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { nextBranchCodes, nextWarehouseCodes } from '../../utils/idGenerator.js';
import { getIO } from '../../sockets/index.js';

export async function listBranches(req, includeInactive = false) {
  const where = {
    companyId: req.companyId,
    ...(req.user.userType !== 'OWNER' ? { id: { in: req.allowedBranchIds } } : {}),
    ...(!includeInactive ? { isActive: true } : {})
  };

  const branches = await prisma.branch.findMany({
    where,
    orderBy: { branchCode: 'asc' },
    include: {
      _count: {
        select: {
          userAssignments: { where: { isCurrent: true } },
          inventories: { where: { isAvailable: true } }
        }
      }
    }
  });

  const branchIds = branches.map((b) => b.id);
  if (!branchIds.length) return [];

  const [sales, purchases, inventories, expenses] = await Promise.all([
    prisma.salesInvoice.findMany({
      where: { companyId: req.companyId, branchId: { in: branchIds }, status: { notIn: ['DRAFT', 'CANCELLED'] } },
      select: { branchId: true, grandTotal: true, balanceDue: true }
    }),
    prisma.purchase.findMany({
      where: { companyId: req.companyId, branchId: { in: branchIds }, paymentStatus: { not: 'CANCELLED' } },
      select: { branchId: true, grandTotal: true, balanceDue: true }
    }),
    prisma.branchInventory.findMany({
      where: { companyId: req.companyId, branchId: { in: branchIds }, isAvailable: true },
      select: { branchId: true, quantity: true, avgCost: true }
    }),
    prisma.expense.findMany({
      where: { companyId: req.companyId, branchId: { in: branchIds } },
      select: { branchId: true, amount: true }
    })
  ]);

  return branches.map((b) => {
    const branchSales = sales.filter((s) => s.branchId === b.id);
    const branchPurchases = purchases.filter((p) => p.branchId === b.id);
    const branchInv = inventories.filter((i) => i.branchId === b.id);
    const branchExp = expenses.filter((e) => e.branchId === b.id);

    const totalSales = branchSales.reduce((acc, s) => acc.plus(s.grandTotal), new Decimal(0));
    const totalPurchases = branchPurchases.reduce((acc, p) => acc.plus(p.grandTotal), new Decimal(0));
    const totalExpenses = branchExp.reduce((acc, e) => acc.plus(e.amount), new Decimal(0));
    const stockValue = branchInv.reduce(
      (acc, i) => acc.plus(new Decimal(i.quantity).mul(i.avgCost)),
      new Decimal(0)
    );
    const pendingCustomer = branchSales.reduce((acc, s) => acc.plus(s.balanceDue), new Decimal(0));
    const pendingSupplier = branchPurchases.reduce((acc, p) => acc.plus(p.balanceDue), new Decimal(0));
    const totalProfit = totalSales.minus(totalPurchases).plus(stockValue).minus(totalExpenses);

    return {
      ...b,
      metrics: {
        totalSales: Number(totalSales.toFixed(2)),
        totalPurchases: Number(totalPurchases.toFixed(2)),
        totalProfit: Number(totalProfit.toFixed(2)),
        stockValue: Number(stockValue.toFixed(2)),
        totalProducts: b._count.inventories,
        employeeCount: b._count.userAssignments,
        pendingPayments: Number(pendingCustomer.plus(pendingSupplier).toFixed(2)),
        pendingReceivables: Number(pendingCustomer.toFixed(2)),
        pendingPayables: Number(pendingSupplier.toFixed(2))
      }
    };
  });
}

export async function createBranch(user, input, meta) {
  const branch = await prisma.$transaction(async (tx) => {
    const { branchCode, sequenceCode } = await nextBranchCodes(tx, user.companyId);
    const branchType = input.branchType || 'REGULAR';
    const whCodes = branchType === 'WAREHOUSE' ? await nextWarehouseCodes(tx, user.companyId) : null;

    const created = await tx.branch.create({
      data: {
        companyId: user.companyId,
        branchType,
        branchCode,
        sequenceCode,
        warehouseCode: whCodes?.warehouseCode || null,
        warehouseSeqCode: whCodes?.warehouseSeqCode || null,
        storageCapacity: input.storageCapacity || null,
        name: input.name,
        address: input.address,
        contactNumber: input.contactNumber,
        email: input.email || null,
        managerName: input.managerName || null,
        gstin: input.gstin || null,
        state: input.state,
        stateCode: input.stateCode,
        city: input.city,
        pinCode: input.pinCode,
        openingDate: input.openingDate ? new Date(input.openingDate) : new Date()
      }
    });

    const cashGroup = await tx.ledgerGroup.findUnique({
      where: { companyId_name: { companyId: user.companyId, name: 'Cash-in-Hand' } }
    });
    if (cashGroup) {
      await tx.ledger.create({
        data: {
          companyId: user.companyId,
          branchId: created.id,
          ledgerGroupId: cashGroup.id,
          name: `Cash-in-Hand (${created.sequenceCode})`,
          nature: 'ASSET',
          isSystem: true
        }
      });
    }

    await tx.auditLog.create({
      data: {
        companyId: user.companyId,
        branchId: created.id,
        userId: user.id,
        userUid: user.uid,
        userRole: user.userType,
        module: 'BRANCH',
        action: 'BRANCH_CREATED',
        entityId: created.id,
        newValue: { branchCode, name: created.name, city: created.city },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return created;
  });

  const io = getIO();
  if (io) {
    io.to(`company:${user.companyId}:owners`).emit('branch:created', branch);
  }

  return branch;
}

export async function getBranchDetails(req, branchId) {
  if (req.user.userType !== 'OWNER' && !req.allowedBranchIds.includes(branchId)) {
    throw new AppError('Access to requested branch is denied', 403, 'BRANCH_FORBIDDEN');
  }

  const branch = await prisma.branch.findFirst({
    where: { id: branchId, companyId: req.companyId },
    include: {
      userAssignments: {
        where: { isCurrent: true },
        include: {
          user: {
            select: {
              id: true,
              uid: true,
              fullName: true,
              email: true,
              mobile: true,
              userType: true,
              isActive: true,
              lastLoginAt: true
            }
          }
        }
      }
    }
  });

  if (!branch) {
    throw new AppError('Branch not found', 404, 'NOT_FOUND');
  }

  const [invoices, purchases, inventories, movements, expenses, incomes, auditLogs, companyEmployees] = await Promise.all([
    prisma.salesInvoice.findMany({
      where: { companyId: req.companyId, branchId: branch.id },
      include: {
        customer: { select: { id: true, customerCode: true, name: true, mobile: true, gstin: true } },
        items: { include: { product: { select: { id: true, sku: true, name: true, purchasePrice: true } } } }
      },
      orderBy: { invoiceDate: 'desc' }
    }),
    prisma.purchase.findMany({
      where: { companyId: req.companyId, branchId: branch.id },
      include: { supplier: { select: { id: true, supplierCode: true, name: true, mobile: true, gstin: true } } },
      orderBy: { purchaseDate: 'desc' }
    }),
    prisma.branchInventory.findMany({
      where: { companyId: req.companyId, branchId: branch.id, isAvailable: true },
      include: { product: true }
    }),
    prisma.stockMovement.findMany({
      where: { companyId: req.companyId, branchId: branch.id },
      include: { product: { select: { sku: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 30
    }),
    prisma.expense.findMany({ where: { companyId: req.companyId, branchId: branch.id } }),
    prisma.income.findMany({ where: { companyId: req.companyId, branchId: branch.id } }),
    prisma.auditLog.findMany({
      where: { companyId: req.companyId, branchId: branch.id },
      orderBy: { createdAt: 'desc' },
      take: 30
    }),
    req.user.userType === 'OWNER'
      ? prisma.user.findMany({
          where: { companyId: req.companyId, userType: 'EMPLOYEE', isActive: true },
          select: { id: true, uid: true, fullName: true, email: true }
        })
      : Promise.resolve([])
  ]);

  const activeInvoices = invoices.filter((i) => i.status !== 'DRAFT' && i.status !== 'CANCELLED');
  const activePurchases = purchases.filter((p) => p.paymentStatus !== 'CANCELLED');
  const totalSales = activeInvoices.reduce((s, i) => s.plus(i.grandTotal), new Decimal(0));
  const totalPurchases = activePurchases.reduce((s, p) => s.plus(p.grandTotal), new Decimal(0));
  const totalExpenses = expenses.reduce((s, e) => s.plus(e.amount), new Decimal(0));
  const totalOtherIncome = incomes.reduce((s, i) => s.plus(i.amount), new Decimal(0));
  const stockValue = inventories.reduce((s, inv) => s.plus(new Decimal(inv.quantity).mul(inv.avgCost)), new Decimal(0));
  const lowStock = inventories.filter((inv) => new Decimal(inv.quantity).lte(inv.product.minStockLevel));

  // Branch P&L
  const cogs = totalPurchases.minus(stockValue).gt(0) ? totalPurchases.minus(stockValue) : new Decimal(0);
  const grossProfit = totalSales.minus(cogs);
  const netProfit = grossProfit.plus(totalOtherIncome).minus(totalExpenses);

  // GST Summary
  const gstSummary = activeInvoices.reduce(
    (acc, inv) => ({
      taxable: Number(new Decimal(acc.taxable).plus(inv.taxableTotal).toFixed(2)),
      cgst: Number(new Decimal(acc.cgst).plus(inv.cgstTotal).toFixed(2)),
      sgst: Number(new Decimal(acc.sgst).plus(inv.sgstTotal).toFixed(2)),
      igst: Number(new Decimal(acc.igst).plus(inv.igstTotal).toFixed(2))
    }),
    { taxable: 0, cgst: 0, sgst: 0, igst: 0 }
  );

  // Employee-wise sales, Customers, Suppliers, Product performance, Daily/Monthly/Yearly reports
  const empSalesMap = new Map();
  const prodPerfMap = new Map();
  const customerMap = new Map();
  const dailyMap = new Map();
  const monthlyMap = new Map();
  const yearlyMap = new Map();

  for (const inv of activeInvoices) {
    empSalesMap.set(
      inv.createdByUid,
      Number(new Decimal(empSalesMap.get(inv.createdByUid) || 0).plus(inv.grandTotal).toFixed(2))
    );

    if (inv.customer) {
      const prev = customerMap.get(inv.customer.id) || { ...inv.customer, totalBilled: 0, balanceDue: 0 };
      prev.totalBilled = Number(new Decimal(prev.totalBilled).plus(inv.grandTotal).toFixed(2));
      prev.balanceDue = Number(new Decimal(prev.balanceDue).plus(inv.balanceDue).toFixed(2));
      customerMap.set(inv.customer.id, prev);
    }

    const dKey = dayjs(inv.invoiceDate).format('YYYY-MM-DD');
    const mKey = dayjs(inv.invoiceDate).format('YYYY-MM');
    const yKey = dayjs(inv.invoiceDate).format('YYYY');
    dailyMap.set(dKey, Number(new Decimal(dailyMap.get(dKey) || 0).plus(inv.grandTotal).toFixed(2)));
    monthlyMap.set(mKey, Number(new Decimal(monthlyMap.get(mKey) || 0).plus(inv.grandTotal).toFixed(2)));
    yearlyMap.set(yKey, Number(new Decimal(yearlyMap.get(yKey) || 0).plus(inv.grandTotal).toFixed(2)));

    for (const item of inv.items) {
      const cur = prodPerfMap.get(item.productId) || {
        productId: item.productId,
        sku: item.product?.sku || '',
        name: item.product?.name || 'Product',
        qtySold: 0,
        revenue: 0
      };
      cur.qtySold = Number(new Decimal(cur.qtySold).plus(item.quantity).toFixed(3));
      cur.revenue = Number(new Decimal(cur.revenue).plus(item.lineTotal).toFixed(2));
      prodPerfMap.set(item.productId, cur);
    }
  }

  const supplierMap = new Map();
  for (const pur of activePurchases) {
    if (pur.supplier) {
      const prev = supplierMap.get(pur.supplier.id) || { ...pur.supplier, totalPurchased: 0, balanceDue: 0 };
      prev.totalPurchased = Number(new Decimal(prev.totalPurchased).plus(pur.grandTotal).toFixed(2));
      prev.balanceDue = Number(new Decimal(prev.balanceDue).plus(pur.balanceDue).toFixed(2));
      supplierMap.set(pur.supplier.id, prev);
    }
  }

  const pendingCustomerInvoices = activeInvoices.filter((i) => Number(i.balanceDue) > 0);
  const pendingSupplierPurchases = activePurchases.filter((p) => Number(p.balanceDue) > 0);
  const pendingCustomer = pendingCustomerInvoices.reduce((s, i) => s.plus(i.balanceDue), new Decimal(0));
  const pendingSupplier = pendingSupplierPurchases.reduce((s, p) => s.plus(p.balanceDue), new Decimal(0));

  return {
    branch,
    metrics: {
      totalSales: Number(totalSales.toFixed(2)),
      totalPurchases: Number(totalPurchases.toFixed(2)),
      cogs: Number(cogs.toFixed(2)),
      grossProfit: Number(grossProfit.toFixed(2)),
      operatingExpenses: Number(totalExpenses.toFixed(2)),
      netProfit: Number(netProfit.toFixed(2)),
      stockValue: Number(stockValue.toFixed(2)),
      totalProducts: inventories.length,
      lowStockCount: lowStock.length,
      pendingReceivables: Number(pendingCustomer.toFixed(2)),
      pendingPayables: Number(pendingSupplier.toFixed(2)),
      employeeCount: branch.userAssignments.length
    },
    gstSummary,
    employees: branch.userAssignments.map((a) => ({
      ...a.user,
      salesTotal: empSalesMap.get(a.user.uid) || 0
    })),
    employeeSales: Array.from(empSalesMap.entries()).map(([uid, total]) => ({ uid, total })),
    customers: Array.from(customerMap.values()),
    suppliers: Array.from(supplierMap.values()),
    pendingCustomerInvoices,
    pendingSupplierPurchases,
    reports: {
      dailySales: Array.from(dailyMap.entries()).map(([date, sales]) => ({ date, sales })).slice(-15),
      monthlySales: Array.from(monthlyMap.entries()).map(([month, sales]) => ({ month, sales })),
      yearlySales: Array.from(yearlyMap.entries()).map(([year, sales]) => ({ year, sales }))
    },
    productPerformance: Array.from(prodPerfMap.values()).sort((a, b) => b.revenue - a.revenue),
    availableCompanyEmployees: companyEmployees,
    recentInvoices: invoices.slice(0, 15),
    recentPurchases: purchases.slice(0, 15),
    inventories,
    lowStockProducts: lowStock,
    recentMovements: movements,
    activityHistory: auditLogs
  };
}

export async function updateBranch(user, branchId, input, meta) {
  const existing = await prisma.branch.findFirst({ where: { id: branchId, companyId: user.companyId } });
  if (!existing) throw new AppError('Branch not found', 404, 'NOT_FOUND');

  return prisma.$transaction(async (tx) => {
    const updated = await tx.branch.update({
      where: { id: branchId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.contactNumber !== undefined ? { contactNumber: input.contactNumber } : {}),
        ...(input.email !== undefined ? { email: input.email || null } : {}),
        ...(input.managerName !== undefined ? { managerName: input.managerName || null } : {}),
        ...(input.gstin !== undefined ? { gstin: input.gstin || null } : {}),
        ...(input.state !== undefined ? { state: input.state } : {}),
        ...(input.stateCode !== undefined ? { stateCode: input.stateCode } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.pinCode !== undefined ? { pinCode: input.pinCode } : {}),
        ...(input.storageCapacity !== undefined ? { storageCapacity: input.storageCapacity || null } : {}),
        ...(input.openingDate ? { openingDate: new Date(input.openingDate) } : {})
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: user.companyId,
        branchId: updated.id,
        userId: user.id,
        userUid: user.uid,
        userRole: user.userType,
        module: 'BRANCH',
        action: 'BRANCH_UPDATED',
        entityId: updated.id,
        previousValue: { name: existing.name, city: existing.city, contactNumber: existing.contactNumber },
        newValue: input,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return updated;
  });
}

export async function setBranchActiveState(user, branchId, isActive, meta) {
  const existing = await prisma.branch.findFirst({ where: { id: branchId, companyId: user.companyId } });
  if (!existing) throw new AppError('Branch not found', 404, 'NOT_FOUND');

  if (!isActive) {
    const activeBranches = await prisma.branch.count({ where: { companyId: user.companyId, isActive: true } });
    if (activeBranches <= 1) {
      throw new AppError('Cannot deactivate the only active branch of the company', 400, 'LAST_ACTIVE_BRANCH');
    }
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.branch.update({
      where: { id: branchId },
      data: { isActive }
    });

    await tx.auditLog.create({
      data: {
        companyId: user.companyId,
        branchId: updated.id,
        userId: user.id,
        userUid: user.uid,
        userRole: user.userType,
        module: 'BRANCH',
        action: isActive ? 'BRANCH_ACTIVATED' : 'BRANCH_DEACTIVATED',
        entityId: updated.id,
        previousValue: { isActive: existing.isActive },
        newValue: { isActive },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return updated;
  });
}

export async function assignEmployeeToBranch(ownerUser, branchId, targetUserId, meta) {
  const branch = await prisma.branch.findFirst({
    where: { id: branchId, companyId: ownerUser.companyId, isActive: true }
  });
  if (!branch) throw new AppError('Active branch not found', 404, 'BRANCH_NOT_FOUND');

  const employee = await prisma.user.findFirst({
    where: { id: targetUserId, companyId: ownerUser.companyId, userType: 'EMPLOYEE' }
  });
  if (!employee) throw new AppError('Employee not found in company', 404, 'EMPLOYEE_NOT_FOUND');

  return prisma.$transaction(async (tx) => {
    const previous = await tx.userBranchAssignment.findFirst({
      where: { userId: employee.id, isCurrent: true },
      include: { branch: true }
    });

    await tx.userBranchAssignment.updateMany({
      where: { userId: employee.id, isCurrent: true },
      data: { isCurrent: false, revokedAt: new Date() }
    });

    const assignment = await tx.userBranchAssignment.create({
      data: {
        userId: employee.id,
        branchId: branch.id,
        isCurrent: true,
        assignedBy: ownerUser.uid
      }
    });

    await tx.user.update({
      where: { id: employee.id },
      data: { tokenVersion: { increment: 1 } }
    });

    await tx.notification.create({
      data: {
        companyId: ownerUser.companyId,
        recipientUserId: employee.id,
        type: 'BRANCH_REASSIGNED',
        title: 'Branch Assignment Updated',
        message: `You have been assigned to ${branch.name} (${branch.branchCode}). Please log in again to load the new branch scope.`
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: ownerUser.companyId,
        branchId: branch.id,
        userId: ownerUser.id,
        userUid: ownerUser.uid,
        userRole: ownerUser.userType,
        module: 'BRANCH',
        action: 'EMPLOYEE_BRANCH_ASSIGNED',
        entityId: employee.id,
        previousValue: previous ? { branchCode: previous.branch.branchCode } : null,
        newValue: { employeeUid: employee.uid, branchCode: branch.branchCode },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return assignment;
  });
}

export async function convertBranchType(ownerUser, branchId, input, meta) {
  const existing = await prisma.branch.findFirst({ where: { id: branchId, companyId: ownerUser.companyId } });
  if (!existing) throw new AppError('Branch not found', 404, 'NOT_FOUND');
  if (existing.branchType === input.targetType) {
    throw new AppError(`Branch is already of type ${input.targetType}`, 400, 'NO_TYPE_CHANGE');
  }

  if (input.targetType === 'WAREHOUSE') {
    const [salesCount, returnsCount, openReqCount] = await Promise.all([
      prisma.salesInvoice.count({ where: { companyId: ownerUser.companyId, branchId: existing.id } }),
      prisma.salesReturn.count({ where: { companyId: ownerUser.companyId, branchId: existing.id } }),
      prisma.stockRequest.count({
        where: {
          companyId: ownerUser.companyId,
          requestingBranchId: existing.id,
          status: { notIn: ['COMPLETED', 'CANCELLED', 'REJECTED'] }
        }
      })
    ]);
    if (salesCount > 0 || returnsCount > 0 || openReqCount > 0) {
      throw new AppError(
        `Cannot convert ${existing.name} to a Warehouse because it has ${salesCount} retail invoice(s), ${returnsCount} return(s), and ${openReqCount} open branch stock request(s). Create a dedicated Warehouse instead.`,
        409,
        'INCOMPATIBLE_TRANSACTIONS'
      );
    }
  } else {
    const [openWhReq, openDispatches, openDisc] = await Promise.all([
      prisma.stockRequest.count({
        where: {
          companyId: ownerUser.companyId,
          warehouseId: existing.id,
          status: { notIn: ['COMPLETED', 'CANCELLED', 'REJECTED'] }
        }
      }),
      prisma.stockDispatch.count({
        where: {
          companyId: ownerUser.companyId,
          warehouseId: existing.id,
          status: { in: ['DISPATCHED', 'PARTIALLY_RECEIVED'] }
        }
      }),
      prisma.stockDiscrepancy.count({
        where: {
          companyId: ownerUser.companyId,
          warehouseId: existing.id,
          status: { notIn: ['RESOLVED', 'CLOSED'] }
        }
      })
    ]);
    if (openWhReq > 0 || openDispatches > 0 || openDisc > 0) {
      throw new AppError(
        `Cannot convert Warehouse ${existing.name} to a Regular Branch while ${openWhReq} request(s), ${openDispatches} in-transit dispatch(es), or ${openDisc} unresolved discrepancy(s) exist.`,
        409,
        'INCOMPATIBLE_TRANSACTIONS'
      );
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    let warehouseCode = existing.warehouseCode;
    let warehouseSeqCode = existing.warehouseSeqCode;
    if (input.targetType === 'WAREHOUSE' && !warehouseCode) {
      const codes = await nextWarehouseCodes(tx, ownerUser.companyId);
      warehouseCode = codes.warehouseCode;
      warehouseSeqCode = codes.warehouseSeqCode;
    }

    const row = await tx.branch.update({
      where: { id: existing.id },
      data: {
        branchType: input.targetType,
        warehouseCode,
        warehouseSeqCode,
        ...(input.storageCapacity !== undefined ? { storageCapacity: input.storageCapacity || null } : {})
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: ownerUser.companyId,
        branchId: existing.id,
        userId: ownerUser.id,
        userUid: ownerUser.uid,
        userRole: ownerUser.userType,
        module: 'BRANCH',
        action: 'BRANCH_TYPE_CONVERTED',
        entityId: existing.id,
        previousValue: { branchType: existing.branchType },
        newValue: { branchType: input.targetType, warehouseCode },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return row;
  });

  const io = getIO();
  if (io) io.to(`company:${ownerUser.companyId}`).emit('branch:updated', updated);
  return updated;
}
