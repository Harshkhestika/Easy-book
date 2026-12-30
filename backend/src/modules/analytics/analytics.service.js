import Decimal from 'decimal.js';
import dayjs from 'dayjs';
import { prisma } from '../../config/prisma.js';
import { resolveDateRange } from '../../utils/dateRange.js';

export async function getOwnerOverviewAnalytics(companyId, query = {}) {
  const { dateRange = 'THIS_MONTH', startDate, endDate, branchId, employeeUid, productId } = query;
  const { start, end, label } = resolveDateRange(dateRange, startDate, endDate);
  const todayStart = dayjs().startOf('day').toDate();
  const todayEnd = dayjs().endOf('day').toDate();

  const branchFilter = branchId && branchId !== 'ALL' ? { id: branchId } : {};

  const [
    branches,
    invoices,
    salesReturns,
    purchases,
    inventories,
    expenses,
    incomes,
    users,
    pendingRequests,
    products,
    dispatchesInPeriod,
    adjustmentMovesInPeriod,
    roles,
    suppliers,
    supplierMovements,
    todayApprovedExpenses,
    pendingExpensesCount
  ] = await Promise.all([
    prisma.branch.findMany({
      where: { companyId, ...branchFilter },
      orderBy: { branchCode: 'asc' }
    }),
    prisma.salesInvoice.findMany({
      where: {
        companyId,
        ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
        ...(employeeUid ? { createdByUid: employeeUid } : {}),
        status: { notIn: ['DRAFT', 'CANCELLED'] },
        invoiceDate: { gte: start, lte: end }
      },
      include: { items: true, branch: { select: { branchType: true } } }
    }),
    prisma.salesReturn.findMany({
      where: {
        companyId,
        ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
        returnDate: { gte: start, lte: end }
      }
    }),
    prisma.purchase.findMany({
      where: {
        companyId,
        ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
        paymentStatus: { not: 'CANCELLED' },
        purchaseDate: { gte: start, lte: end }
      },
      include: {
        items: true,
        supplier: { select: { id: true, name: true } },
        branch: { select: { id: true, name: true, branchCode: true, branchType: true } }
      }
    }),
    prisma.branchInventory.findMany({
      where: {
        companyId,
        ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
        ...(productId ? { productId } : {}),
        isAvailable: true
      },
      include: {
        branch: { select: { id: true, branchType: true } },
        product: { select: { id: true, name: true, sku: true, minStockLevel: true, purchasePrice: true } }
      }
    }),
    prisma.expense.findMany({
      where: {
        companyId,
        ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
        status: 'APPROVED',
        expenseDate: { gte: start, lte: end }
      },
      include: {
        branch: { select: { id: true, name: true, branchCode: true, branchType: true } },
        expenseCategory: { select: { id: true, name: true } }
      }
    }),
    prisma.income.findMany({
      where: {
        companyId,
        ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
        incomeDate: { gte: start, lte: end }
      }
    }),
    prisma.user.findMany({
      where: { companyId, isDeleted: false, userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] } },
      select: {
        id: true,
        uid: true,
        fullName: true,
        userType: true,
        isActive: true,
        lastActiveAt: true,
        roleId: true,
        role: { select: { id: true, name: true, isSystem: true } },
        branchAssignments: {
          where: { isCurrent: true },
          select: {
            branchId: true,
            branch: { select: { id: true, name: true, branchCode: true, branchType: true } }
          }
        }
      }
    }),
    prisma.employeeRegistrationRequest.count({
      where: { companyId, status: 'PENDING_APPROVAL' }
    }),
    prisma.product.findMany({
      where: { companyId, isActive: true },
      select: { id: true, sku: true, name: true, purchasePrice: true, sellingPrice: true }
    }),
    prisma.stockDispatch.findMany({
      where: {
        companyId,
        ...(branchId && branchId !== 'ALL' ? { OR: [{ warehouseId: branchId }, { destinationBranchId: branchId }] } : {}),
        dispatchDate: { gte: start, lte: end }
      },
      include: { items: true }
    }),
    prisma.stockMovement.count({
      where: {
        companyId,
        ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
        type: { in: ['ADJUSTMENT_ADD', 'ADJUSTMENT_SUB'] },
        createdAt: { gte: start, lte: end }
      }
    }),
    prisma.role.findMany({
      where: { companyId, isActive: true },
      select: { id: true, name: true, isSystem: true, applicableBranchType: true }
    }),
    prisma.supplier.findMany({
      where: { companyId, isActive: true },
      select: { id: true, name: true }
    }),
    prisma.stockMovement.findMany({
      where: {
        companyId,
        ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
        referenceType: 'STOCK_INWARD',
        createdAt: { gte: start, lte: end },
        OR: [{ supplierId: { not: null } }, { supplierName: { not: null } }]
      },
      select: {
        id: true,
        branchId: true,
        supplierId: true,
        supplierName: true,
        quantity: true,
        quantityIn: true,
        unitCost: true,
        additionalCharges: true,
        branch: { select: { id: true, name: true, branchCode: true, branchType: true } },
        supplier: { select: { id: true, name: true } }
      }
    }),
    prisma.expense.findMany({
      where: {
        companyId,
        ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
        status: 'APPROVED',
        expenseDate: { gte: todayStart, lte: todayEnd }
      },
      select: { id: true, amount: true, locationType: true }
    }),
    prisma.expense.count({
      where: {
        companyId,
        ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
        status: 'PENDING_APPROVAL'
      }
    })
  ]);

  const productMap = new Map(products.map((p) => [p.id, p]));

  // Filter invoice items by productId if requested
  const filteredInvoices = productId
    ? invoices.filter((inv) => inv.items.some((it) => it.productId === productId))
    : invoices;

  let grossSales = new Decimal(0);
  let totalDiscount = new Decimal(0);
  let totalTaxCollected = new Decimal(0);
  let totalReceivables = new Decimal(0);
  const paymentMix = { CASH: 0, UPI: 0, CARD: 0, BANK_TRANSFER: 0, CHEQUE: 0, CREDIT: 0 };

  const productStats = new Map();
  const trendMap = new Map();

  for (const inv of filteredInvoices) {
    grossSales = grossSales.plus(inv.grandTotal);
    totalDiscount = totalDiscount.plus(inv.discountTotal);
    totalTaxCollected = totalTaxCollected.plus(inv.cgstTotal).plus(inv.sgstTotal).plus(inv.igstTotal);
    totalReceivables = totalReceivables.plus(inv.balanceDue);

    paymentMix[inv.paymentMethod] = Number(
      new Decimal(paymentMix[inv.paymentMethod] || 0).plus(inv.grandTotal).toFixed(2)
    );

    const bucketKey = ['THIS_YEAR', 'PREVIOUS_YEAR'].includes(dateRange)
      ? dayjs(inv.invoiceDate).format('YYYY-MM')
      : dayjs(inv.invoiceDate).format('YYYY-MM-DD');

    if (!trendMap.has(bucketKey)) {
      trendMap.set(bucketKey, { period: bucketKey, sales: 0, purchases: 0, profit: 0 });
    }
    const tb = trendMap.get(bucketKey);
    tb.sales = Number(new Decimal(tb.sales).plus(inv.grandTotal).toFixed(2));

    for (const item of inv.items) {
      if (productId && item.productId !== productId) continue;
      const pInfo = productMap.get(item.productId);
      const qty = new Decimal(item.quantity);
      const rev = new Decimal(item.lineTotal);
      const cost = new Decimal(pInfo?.purchasePrice || 0).mul(qty);
      const itemProfit = new Decimal(item.taxable).minus(cost);

      tb.profit = Number(new Decimal(tb.profit).plus(itemProfit).toFixed(2));

      if (!productStats.has(item.productId)) {
        productStats.set(item.productId, {
          productId: item.productId,
          sku: pInfo?.sku || '',
          name: pInfo?.name || 'Product',
          qtySold: 0,
          revenue: 0,
          profit: 0
        });
      }
      const st = productStats.get(item.productId);
      st.qtySold = Number(new Decimal(st.qtySold).plus(qty).toFixed(3));
      st.revenue = Number(new Decimal(st.revenue).plus(rev).toFixed(2));
      st.profit = Number(new Decimal(st.profit).plus(itemProfit).toFixed(2));
    }
  }

  let totalPurchases = new Decimal(0);
  let totalPayables = new Decimal(0);
  for (const pur of purchases) {
    totalPurchases = totalPurchases.plus(pur.grandTotal);
    totalPayables = totalPayables.plus(pur.balanceDue);

    const bucketKey = ['THIS_YEAR', 'PREVIOUS_YEAR'].includes(dateRange)
      ? dayjs(pur.purchaseDate).format('YYYY-MM')
      : dayjs(pur.purchaseDate).format('YYYY-MM-DD');
    if (!trendMap.has(bucketKey)) {
      trendMap.set(bucketKey, { period: bucketKey, sales: 0, purchases: 0, profit: 0 });
    }
    const tb = trendMap.get(bucketKey);
    tb.purchases = Number(new Decimal(tb.purchases).plus(pur.grandTotal).toFixed(2));
  }

  const totalReturns = salesReturns.reduce((s, r) => s.plus(r.refundAmount), new Decimal(0));
  const totalExpenses = expenses.reduce((s, e) => s.plus(e.amount), new Decimal(0));
  const totalOtherIncome = incomes.reduce((s, i) => s.plus(i.amount), new Decimal(0));

  const closingStockVal = inventories.reduce(
    (s, inv) => s.plus(new Decimal(inv.quantity).mul(inv.avgCost)),
    new Decimal(0)
  );
  const warehouseInventories = inventories.filter((i) => i.branch?.branchType === 'WAREHOUSE');
  const branchInventories = inventories.filter((i) => i.branch?.branchType !== 'WAREHOUSE');
  const totalWarehouseStock = warehouseInventories.reduce((s, i) => s.plus(i.quantity), new Decimal(0));
  const totalBranchStock = branchInventories.reduce((s, i) => s.plus(i.quantity), new Decimal(0));

  const warehouseDirectCustomerSales = filteredInvoices
    .filter((inv) => inv.saleChannel === 'WAREHOUSE_DIRECT_SALE' || inv.branch?.branchType === 'WAREHOUSE')
    .reduce((s, inv) => s.plus(inv.grandTotal), new Decimal(0));
  const branchCustomerSales = filteredInvoices
    .filter((inv) => inv.saleChannel !== 'WAREHOUSE_DIRECT_SALE' && inv.branch?.branchType !== 'WAREHOUSE')
    .reduce((s, inv) => s.plus(inv.grandTotal), new Decimal(0));

  const totalInternalTransferQty = dispatchesInPeriod.reduce(
    (sum, d) => sum.plus(d.items.reduce((acc, it) => acc.plus(it.dispatchedQty), new Decimal(0))),
    new Decimal(0)
  );
  const totalInternalTransferValue = dispatchesInPeriod.reduce(
    (sum, d) => sum.plus(d.items.reduce((acc, it) => acc.plus(new Decimal(it.dispatchedQty).mul(it.unitCost)), new Decimal(0))),
    new Decimal(0)
  );
  const openingStockVal = inventories.reduce(
    (s, inv) => s.plus(new Decimal(inv.product?.purchasePrice || 0).mul(0)),
    new Decimal(0)
  );
  // Compute COGS using actual product cost of goods sold when available, or accounting stock formula
  const netSales = grossSales.minus(totalReturns).minus(totalDiscount);
  const cogsFromFormula = openingStockVal.plus(totalPurchases).minus(closingStockVal);
  const cogs = cogsFromFormula.gt(0) ? cogsFromFormula : new Decimal(0);
  const grossProfit = netSales.minus(cogs);
  const netProfit = grossProfit.plus(totalOtherIncome).minus(totalExpenses);

  const lowStockCount = inventories.filter((i) => new Decimal(i.quantity).lte(i.product.minStockLevel)).length;
  const outOfStockCount = inventories.filter((i) => new Decimal(i.quantity).lte(0)).length;

  const branchComparison = branches.map((b) => {
    const bSales = filteredInvoices.filter((i) => i.branchId === b.id).reduce((s, i) => s.plus(i.grandTotal), new Decimal(0));
    const bPur = purchases.filter((p) => p.branchId === b.id).reduce((s, p) => s.plus(p.grandTotal), new Decimal(0));
    const bExp = expenses.filter((e) => e.branchId === b.id).reduce((s, e) => s.plus(e.amount), new Decimal(0));
    const bStock = inventories.filter((i) => i.branchId === b.id).reduce((s, i) => s.plus(new Decimal(i.quantity).mul(i.avgCost)), new Decimal(0));
    const bProfit = bSales.minus(bPur).plus(bStock).minus(bExp);
    return {
      branchId: b.id,
      branchCode: b.branchCode,
      branchType: b.branchType,
      name: b.name,
      sales: Number(bSales.toFixed(2)),
      purchases: Number(bPur.toFixed(2)),
      profit: Number(bProfit.toFixed(2)),
      stockValue: Number(bStock.toFixed(2))
    };
  });

  const sortedProducts = Array.from(productStats.values()).sort((a, b) => b.revenue - a.revenue);

  // Staff Analytics (Module 5)
  const scopedUsers = branchId && branchId !== 'ALL'
    ? users.filter((u) => u.branchAssignments.some((a) => a.branchId === branchId))
    : users;
  const branchManagersCount = scopedUsers.filter((u) => {
    const rName = (u.role?.name || '').toLowerCase();
    return rName.includes('manager') || rName.includes('supervisor');
  }).length;
  const branchWiseStaffMap = new Map(
    branches.map((b) => [
      b.id,
      { branchId: b.id, branchCode: b.branchCode, branchType: b.branchType, name: b.name, totalStaff: 0, activeStaff: 0, inactiveStaff: 0 }
    ])
  );
  const roleCountMap = new Map();
  for (const u of scopedUsers) {
    const roleLabel = u.role?.name || u.userType || 'Unassigned';
    roleCountMap.set(roleLabel, (roleCountMap.get(roleLabel) || 0) + 1);
    for (const assign of u.branchAssignments) {
      const entry = branchWiseStaffMap.get(assign.branchId);
      if (entry) {
        entry.totalStaff += 1;
        if (u.isActive) entry.activeStaff += 1;
        else entry.inactiveStaff += 1;
      }
    }
  }

  // Expense Analytics (Module 5)
  const todayExpensesTotal = todayApprovedExpenses.reduce((s, e) => s.plus(e.amount), new Decimal(0));
  const branchTotalExpenses = expenses
    .filter((e) => (e.locationType || (e.branch?.branchType === 'WAREHOUSE' ? 'WAREHOUSE' : 'REGULAR')) !== 'WAREHOUSE')
    .reduce((s, e) => s.plus(e.amount), new Decimal(0));
  const warehouseTotalExpenses = expenses
    .filter((e) => (e.locationType || (e.branch?.branchType === 'WAREHOUSE' ? 'WAREHOUSE' : 'REGULAR')) === 'WAREHOUSE')
    .reduce((s, e) => s.plus(e.amount), new Decimal(0));

  const expCategoryMap = new Map();
  const expBranchMap = new Map(
    branches.map((b) => [
      b.id,
      { branchId: b.id, branchCode: b.branchCode, branchType: b.branchType, name: b.name, totalExpense: 0, count: 0 }
    ])
  );
  const expTrendMap = new Map();
  for (const exp of expenses) {
    const catName = exp.expenseCategory?.name || exp.category || 'Uncategorized';
    if (!expCategoryMap.has(catName)) expCategoryMap.set(catName, { category: catName, amount: 0, count: 0 });
    const cRow = expCategoryMap.get(catName);
    cRow.amount = Number(new Decimal(cRow.amount).plus(exp.amount).toFixed(2));
    cRow.count += 1;

    const bRow = expBranchMap.get(exp.branchId);
    if (bRow) {
      bRow.totalExpense = Number(new Decimal(bRow.totalExpense).plus(exp.amount).toFixed(2));
      bRow.count += 1;
    }

    const expBucket = ['THIS_YEAR', 'PREVIOUS_YEAR'].includes(dateRange)
      ? dayjs(exp.expenseDate).format('YYYY-MM')
      : dayjs(exp.expenseDate).format('YYYY-MM-DD');
    if (!expTrendMap.has(expBucket)) {
      expTrendMap.set(expBucket, { period: expBucket, branchExpenses: 0, warehouseExpenses: 0, total: 0 });
    }
    const tRow = expTrendMap.get(expBucket);
    const isWhExp = (exp.locationType || (exp.branch?.branchType === 'WAREHOUSE' ? 'WAREHOUSE' : 'REGULAR')) === 'WAREHOUSE';
    if (isWhExp) {
      tRow.warehouseExpenses = Number(new Decimal(tRow.warehouseExpenses).plus(exp.amount).toFixed(2));
    } else {
      tRow.branchExpenses = Number(new Decimal(tRow.branchExpenses).plus(exp.amount).toFixed(2));
    }
    tRow.total = Number(new Decimal(tRow.total).plus(exp.amount).toFixed(2));
  }

  // Supplier & Warehouse Supply Analytics (Module 5 — strictly external supplier supplies)
  const supplierAggMap = new Map();
  const warehouseSupplyMap = new Map();
  let totalSupplyQty = new Decimal(0);
  let totalSupplyValue = new Decimal(0);

  for (const pur of purchases) {
    const qty = pur.items.reduce((s, it) => s.plus(it.quantity), new Decimal(0));
    totalSupplyQty = totalSupplyQty.plus(qty);
    totalSupplyValue = totalSupplyValue.plus(pur.grandTotal);

    const sKey = pur.supplierId || `NAME:${pur.supplier?.name || 'Unknown Supplier'}`;
    if (!supplierAggMap.has(sKey)) {
      supplierAggMap.set(sKey, {
        supplierId: pur.supplierId || null,
        name: pur.supplier?.name || 'Unknown Supplier',
        transactionCount: 0,
        totalQty: 0,
        totalValue: 0
      });
    }
    const sa = supplierAggMap.get(sKey);
    sa.transactionCount += 1;
    sa.totalQty = Number(new Decimal(sa.totalQty).plus(qty).toFixed(3));
    sa.totalValue = Number(new Decimal(sa.totalValue).plus(pur.grandTotal).toFixed(2));

    if (pur.branch) {
      if (!warehouseSupplyMap.has(pur.branchId)) {
        warehouseSupplyMap.set(pur.branchId, {
          branchId: pur.branchId,
          branchCode: pur.branch.branchCode,
          branchType: pur.branch.branchType,
          name: pur.branch.name,
          transactionCount: 0,
          totalQty: 0,
          totalValue: 0
        });
      }
      const ws = warehouseSupplyMap.get(pur.branchId);
      ws.transactionCount += 1;
      ws.totalQty = Number(new Decimal(ws.totalQty).plus(qty).toFixed(3));
      ws.totalValue = Number(new Decimal(ws.totalValue).plus(pur.grandTotal).toFixed(2));
    }
  }

  for (const mov of supplierMovements) {
    const qty = new Decimal(mov.quantityIn || mov.quantity || 0);
    const val = qty.mul(mov.unitCost || 0).plus(mov.additionalCharges || 0);
    totalSupplyQty = totalSupplyQty.plus(qty);
    totalSupplyValue = totalSupplyValue.plus(val);

    const sName = mov.supplier?.name || mov.supplierName || 'Unknown Supplier';
    const sKey = mov.supplierId || `NAME:${sName}`;
    if (!supplierAggMap.has(sKey)) {
      supplierAggMap.set(sKey, {
        supplierId: mov.supplierId || null,
        name: sName,
        transactionCount: 0,
        totalQty: 0,
        totalValue: 0
      });
    }
    const sa = supplierAggMap.get(sKey);
    sa.transactionCount += 1;
    sa.totalQty = Number(new Decimal(sa.totalQty).plus(qty).toFixed(3));
    sa.totalValue = Number(new Decimal(sa.totalValue).plus(val).toFixed(2));

    if (mov.branch) {
      if (!warehouseSupplyMap.has(mov.branchId)) {
        warehouseSupplyMap.set(mov.branchId, {
          branchId: mov.branchId,
          branchCode: mov.branch.branchCode,
          branchType: mov.branch.branchType,
          name: mov.branch.name,
          transactionCount: 0,
          totalQty: 0,
          totalValue: 0
        });
      }
      const ws = warehouseSupplyMap.get(mov.branchId);
      ws.transactionCount += 1;
      ws.totalQty = Number(new Decimal(ws.totalQty).plus(qty).toFixed(3));
      ws.totalValue = Number(new Decimal(ws.totalValue).plus(val).toFixed(2));
    }
  }

  return {
    period: { dateRange, label, start, end },
    kpis: {
      totalRevenue: Number(grossSales.toFixed(2)),
      totalCompanyCustomerSales: Number(grossSales.toFixed(2)),
      warehouseDirectCustomerSales: Number(warehouseDirectCustomerSales.toFixed(2)),
      branchCustomerSales: Number(branchCustomerSales.toFixed(2)),
      totalInternalStockTransfers: dispatchesInPeriod.length,
      totalInternalTransferQty: Number(totalInternalTransferQty.toFixed(2)),
      totalInternalTransferValue: Number(totalInternalTransferValue.toFixed(2)),
      totalWarehouseStock: Number(totalWarehouseStock.toFixed(2)),
      totalBranchStock: Number(totalBranchStock.toFixed(2)),
      totalCustomerReturns: Number(totalReturns.toFixed(2)),
      totalStockAdjustments: adjustmentMovesInPeriod,
      netSales: Number(netSales.toFixed(2)),
      totalPurchases: Number(totalPurchases.toFixed(2)),
      cogs: Number(cogs.toFixed(2)),
      grossProfit: Number(grossProfit.toFixed(2)),
      operatingExpenses: Number(totalExpenses.toFixed(2)),
      netProfit: Number(netProfit.toFixed(2)),
      gstCollected: Number(totalTaxCollected.toFixed(2)),
      invoiceCount: filteredInvoices.length,
      avgInvoiceValue: filteredInvoices.length ? Number(grossSales.div(filteredInvoices.length).toFixed(2)) : 0,
      inventoryValue: Number(closingStockVal.toFixed(2)),
      totalInventoryValue: Number(closingStockVal.toFixed(2)),
      lowStockCount,
      outOfStockCount,
      totalReceivables: Number(totalReceivables.toFixed(2)),
      totalPayables: Number(totalPayables.toFixed(2)),
      activeBranches: branches.filter((b) => b.isActive).length,
      totalStaff: scopedUsers.length,
      activeStaff: scopedUsers.filter((u) => u.isActive).length,
      deactivatedStaff: scopedUsers.filter((u) => !u.isActive).length,
      pendingApprovals: pendingRequests
    },
    staffAnalytics: {
      totalStaff: scopedUsers.length,
      activeStaff: scopedUsers.filter((u) => u.isActive).length,
      inactiveStaff: scopedUsers.filter((u) => !u.isActive).length,
      branchManagersCount,
      customRolesCount: roles.filter((r) => !r.isSystem).length,
      totalRolesCount: roles.length,
      branchWiseStaff: Array.from(branchWiseStaffMap.values()),
      roleBreakdown: Array.from(roleCountMap.entries()).map(([roleName, count]) => ({ roleName, count }))
    },
    expenseAnalytics: {
      todayExpenses: Number(todayExpensesTotal.toFixed(2)),
      periodTotalExpenses: Number(totalExpenses.toFixed(2)),
      branchTotalExpenses: Number(branchTotalExpenses.toFixed(2)),
      warehouseTotalExpenses: Number(warehouseTotalExpenses.toFixed(2)),
      pendingApprovalCount: pendingExpensesCount,
      topCategories: Array.from(expCategoryMap.values()).sort((a, b) => b.amount - a.amount).slice(0, 5),
      branchWiseExpenses: Array.from(expBranchMap.values()).sort((a, b) => b.totalExpense - a.totalExpense),
      monthlyTrend: Array.from(expTrendMap.values()).sort((a, b) => a.period.localeCompare(b.period))
    },
    supplierAnalytics: {
      totalSuppliers: suppliers.length,
      totalSupplyTransactions: purchases.length + supplierMovements.length,
      totalSupplyQty: Number(totalSupplyQty.toFixed(3)),
      totalSupplyValue: Number(totalSupplyValue.toFixed(2)),
      topSuppliers: Array.from(supplierAggMap.values()).sort((a, b) => b.totalValue - a.totalValue).slice(0, 8),
      warehouseWiseSummary: Array.from(warehouseSupplyMap.values()).sort((a, b) => b.totalValue - a.totalValue)
    },
    paymentBreakdown: Object.entries(paymentMix)
      .filter(([, val]) => val > 0)
      .map(([name, value]) => ({ name, value })),
    branchComparison,
    trend: Array.from(trendMap.values()).sort((a, b) => a.period.localeCompare(b.period)),
    topProducts: sortedProducts.slice(0, 8),
    lowestProducts: [...sortedProducts].reverse().slice(0, 5),
    filterOptions: {
      employees: scopedUsers.map((u) => ({ uid: u.uid, fullName: u.fullName })),
      products: products.map((p) => ({ id: p.id, sku: p.sku, name: p.name }))
    }
  };
}

export async function getEmployeeOverviewAnalytics(req) {
  const branchId = req.allowedBranchIds[0];
  const companyId = req.companyId;
  const perms = req.permissionKeys || [];
  const todayStart = dayjs().startOf('day').toDate();
  const todayEnd = dayjs().endOf('day').toDate();

  const [branch, inventories, invoices, movements, draftInvoices, unreadNotifications] = await Promise.all([
    prisma.branch.findFirst({ where: { id: branchId, companyId } }),
    prisma.branchInventory.findMany({
      where: { companyId, branchId, isAvailable: true },
      include: { product: { select: { id: true, sku: true, name: true, unitSymbol: true, minStockLevel: true, sellingPrice: true } } }
    }),
    prisma.salesInvoice.findMany({
      where: { companyId, branchId, status: { notIn: ['DRAFT', 'CANCELLED'] } },
      include: {
        items: {
          include: { product: { select: { sku: true, name: true } } }
        }
      },
      orderBy: { invoiceDate: 'desc' },
      take: 30
    }),
    prisma.stockMovement.findMany({
      where: { companyId, branchId },
      include: { product: { select: { sku: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 30
    }),
    prisma.salesInvoice.findMany({
      where: { companyId, branchId, status: 'DRAFT', createdByUid: req.user.uid },
      select: { id: true, invoiceNo: true, grandTotal: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 10
    }),
    prisma.notification.findMany({
      where: { companyId, recipientUserId: req.user.id, readAt: null },
      orderBy: { createdAt: 'desc' },
      take: 10
    })
  ]);

  const todaysInvoices = invoices.filter((i) => i.invoiceDate >= todayStart && i.invoiceDate <= todayEnd);
  const todaysSales = todaysInvoices.reduce((s, i) => s.plus(i.grandTotal), new Decimal(0));
  const totalStockQty = inventories.reduce((s, inv) => s.plus(inv.quantity), new Decimal(0));
  const lowStockProducts = inventories
    .filter((inv) => new Decimal(inv.quantity).lte(inv.product.minStockLevel))
    .map((inv) => ({
      productId: inv.productId,
      sku: inv.product.sku,
      name: inv.product.name,
      quantity: Number(inv.quantity),
      minStockLevel: Number(inv.product.minStockLevel),
      unitSymbol: inv.product.unitSymbol
    }));

  const canSeeSales = req.user.userType === 'OWNER' || perms.includes('billing.history') || perms.includes('billing.create');
  const canSeeInward = req.user.userType === 'OWNER' || perms.includes('inventory.view') || perms.includes('stock.inward');
  const canSeeOutward = req.user.userType === 'OWNER' || perms.includes('inventory.view') || perms.includes('stock.outward');

  const recentlySoldProducts = canSeeSales
    ? invoices.flatMap((inv) =>
        inv.items.map((it) => ({
          invoiceNo: inv.invoiceNo,
          sku: it.product?.sku || '',
          name: it.product?.name || 'Product',
          quantity: Number(it.quantity),
          lineTotal: Number(it.lineTotal),
          date: inv.invoiceDate
        }))
      ).slice(0, 10)
    : [];

  const recentStockInward = canSeeInward
    ? movements
        .filter((m) => ['OPENING', 'PURCHASE_IN', 'TRANSFER_IN', 'SALES_RETURN', 'ADJUSTMENT_ADD'].includes(m.type))
        .slice(0, 8)
    : [];

  const recentStockOutward = canSeeOutward
    ? movements
        .filter((m) => ['SALE_OUT', 'TRANSFER_OUT', 'PURCHASE_RETURN', 'ADJUSTMENT_SUB'].includes(m.type))
        .slice(0, 8)
    : [];

  const pendingTasks = [
    ...draftInvoices.map((d) => ({
      id: `draft-${d.id}`,
      kind: 'DRAFT_INVOICE',
      title: `Confirm draft invoice ${d.invoiceNo}`,
      subtitle: `₹${Number(d.grandTotal).toLocaleString('en-IN')}`,
      createdAt: d.createdAt
    })),
    ...unreadNotifications.map((n) => ({
      id: `notif-${n.id}`,
      kind: 'NOTIFICATION',
      title: n.title,
      subtitle: n.message,
      createdAt: n.createdAt
    }))
  ];

  return {
    branch,
    cards: {
      todaysSales: Number(todaysSales.toFixed(2)),
      totalBillsGenerated: invoices.length,
      myBillsCount: invoices.filter((i) => i.createdByUid === req.user.uid).length,
      totalProducts: inventories.length,
      totalStockQty: Number(totalStockQty.toFixed(3)),
      lowStockCount: lowStockProducts.length,
      pendingTasksCount: pendingTasks.length
    },
    lowStockProducts,
    recentlySoldProducts,
    recentStockInward,
    recentStockOutward,
    pendingTasks
  };
}
