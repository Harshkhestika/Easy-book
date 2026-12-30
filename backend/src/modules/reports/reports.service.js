import Decimal from 'decimal.js';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import dayjs from 'dayjs';
import { prisma } from '../../config/prisma.js';
import { resolveDateRange } from '../../utils/dateRange.js';

const IN_TYPES = new Set(['OPENING', 'PURCHASE_IN', 'TRANSFER_IN', 'SALES_RETURN', 'ADJUSTMENT_ADD']);
const OUT_TYPES = new Set(['SALE_OUT', 'TRANSFER_OUT', 'PURCHASE_RETURN', 'ADJUSTMENT_SUB']);

export async function buildFinancialAndOperationalReport(req, query = {}) {
  const { dateRange = 'THIS_MONTH', startDate, endDate, branchId } = query;
  const { start, end, label } = resolveDateRange(dateRange, startDate, endDate);

  const isOwner = req.user.userType === 'OWNER';
  const effectiveBranchIds = isOwner
    ? branchId && branchId !== 'ALL'
      ? [branchId]
      : null
    : req.allowedBranchIds;

  const branchWhere = effectiveBranchIds ? { branchId: { in: effectiveBranchIds } } : {};
  const branchTableWhere = effectiveBranchIds ? { id: { in: effectiveBranchIds } } : {};

  const [
    company,
    branches,
    invoices,
    salesReturns,
    purchases,
    inventories,
    movementsFromStart,
    expenses,
    incomes,
    products,
    users
  ] = await Promise.all([
    prisma.company.findUnique({ where: { id: req.companyId } }),
    prisma.branch.findMany({ where: { companyId: req.companyId, ...branchTableWhere }, orderBy: { branchCode: 'asc' } }),
    prisma.salesInvoice.findMany({
      where: {
        companyId: req.companyId,
        ...branchWhere,
        status: { in: ['CONFIRMED', 'PARTIALLY_PAID', 'PAID'] },
        invoiceDate: { gte: start, lte: end }
      },
      include: {
        branch: { select: { id: true, branchCode: true, name: true } },
        customer: { select: { name: true, gstin: true } },
        items: true
      },
      orderBy: { invoiceDate: 'desc' }
    }),
    prisma.salesReturn.findMany({
      where: {
        companyId: req.companyId,
        ...branchWhere,
        returnDate: { gte: start, lte: end }
      }
    }),
    prisma.purchase.findMany({
      where: {
        companyId: req.companyId,
        ...branchWhere,
        paymentStatus: { in: ['CONFIRMED', 'PARTIALLY_PAID', 'PAID'] },
        purchaseDate: { gte: start, lte: end }
      },
      include: {
        branch: { select: { id: true, branchCode: true, name: true } },
        supplier: { select: { name: true, gstin: true } },
        items: true
      },
      orderBy: { purchaseDate: 'desc' }
    }),
    prisma.branchInventory.findMany({
      where: { companyId: req.companyId, ...branchWhere, isAvailable: true },
      include: {
        branch: { select: { id: true, branchCode: true, name: true } },
        product: { select: { id: true, sku: true, name: true, unitSymbol: true, minStockLevel: true, purchasePrice: true, sellingPrice: true } }
      }
    }),
    prisma.stockMovement.findMany({
      where: {
        companyId: req.companyId,
        ...branchWhere,
        createdAt: { gte: start }
      },
      orderBy: { createdAt: 'asc' }
    }),
    prisma.expense.findMany({
      where: { companyId: req.companyId, ...branchWhere, expenseDate: { gte: start, lte: end } },
      include: { branch: { select: { branchCode: true, name: true } } }
    }),
    prisma.income.findMany({
      where: { companyId: req.companyId, ...branchWhere, incomeDate: { gte: start, lte: end } },
      include: { branch: { select: { branchCode: true, name: true } } }
    }),
    prisma.product.findMany({
      where: { companyId: req.companyId, isActive: true },
      select: { id: true, sku: true, name: true, purchasePrice: true, sellingPrice: true }
    }),
    isOwner
      ? prisma.user.findMany({
          where: { companyId: req.companyId, userType: { in: ['EMPLOYEE', 'ACCOUNTANT'] } },
          include: {
            branchAssignments: {
              include: { branch: { select: { branchCode: true, name: true } } }
            }
          },
          orderBy: { uid: 'asc' }
        })
      : Promise.resolve([])
  ]);

  // Reconstruct Opening Stock (at `start`) and Closing Stock (at `end`) per branchInventory key
  const productMap = new Map(products.map((p) => [p.id, p]));
  const qtyNowMap = new Map();
  const avgCostMap = new Map();
  for (const inv of inventories) {
    const key = `${inv.branchId}:${inv.productId}`;
    qtyNowMap.set(key, new Decimal(inv.quantity));
    avgCostMap.set(key, new Decimal(inv.avgCost));
  }

  // Delta after `end` & delta within `[start, end]`
  const deltaAfterEnd = new Map();
  const deltaInRange = new Map();
  for (const mv of movementsFromStart) {
    const key = `${mv.branchId}:${mv.productId}`;
    const q = new Decimal(mv.quantity);
    const signed = IN_TYPES.has(mv.type) ? q : OUT_TYPES.has(mv.type) ? q.negated() : new Decimal(0);
    if (mv.createdAt > end) {
      deltaAfterEnd.set(key, (deltaAfterEnd.get(key) || new Decimal(0)).plus(signed));
    } else {
      deltaInRange.set(key, (deltaInRange.get(key) || new Decimal(0)).plus(signed));
    }
  }

  let openingStockValue = new Decimal(0);
  let closingStockValue = new Decimal(0);
  const stockByBranch = new Map();

  for (const inv of inventories) {
    const key = `${inv.branchId}:${inv.productId}`;
    const nowQty = qtyNowMap.get(key) || new Decimal(0);
    const closingQty = Decimal.max(0, nowQty.minus(deltaAfterEnd.get(key) || 0));
    const openingQty = Decimal.max(0, closingQty.minus(deltaInRange.get(key) || 0));
    const cost = avgCostMap.get(key) || new Decimal(inv.product?.purchasePrice || 0);

    const openVal = openingQty.mul(cost);
    const closeVal = closingQty.mul(cost);
    openingStockValue = openingStockValue.plus(openVal);
    closingStockValue = closingStockValue.plus(closeVal);

    if (!stockByBranch.has(inv.branchId)) {
      stockByBranch.set(inv.branchId, { open: new Decimal(0), close: new Decimal(0), qty: new Decimal(0), low: 0, oos: 0 });
    }
    const sb = stockByBranch.get(inv.branchId);
    sb.open = sb.open.plus(openVal);
    sb.close = sb.close.plus(closeVal);
    sb.qty = sb.qty.plus(closingQty);
    if (closingQty.lte(0)) sb.oos += 1;
    else if (closingQty.lte(inv.product?.minStockLevel || 0)) sb.low += 1;
  }

  let grossSalesTaxable = new Decimal(0);
  let grossSalesTotal = new Decimal(0);
  let totalDiscounts = new Decimal(0);
  let outputGstTotal = new Decimal(0);
  let totalReceivables = new Decimal(0);
  const paymentMix = { CASH: 0, UPI: 0, CARD: 0, BANK_TRANSFER: 0, CHEQUE: 0, CREDIT: 0 };
  const productPerf = new Map();
  const trendMap = new Map();

  for (const inv of invoices) {
    grossSalesTaxable = grossSalesTaxable.plus(inv.taxableTotal);
    grossSalesTotal = grossSalesTotal.plus(inv.grandTotal);
    totalDiscounts = totalDiscounts.plus(inv.discountTotal);
    outputGstTotal = outputGstTotal.plus(inv.cgstTotal).plus(inv.sgstTotal).plus(inv.igstTotal);
    totalReceivables = totalReceivables.plus(inv.balanceDue);
    paymentMix[inv.paymentMethod] = Number(new Decimal(paymentMix[inv.paymentMethod] || 0).plus(inv.grandTotal).toFixed(2));

    const bucket = ['THIS_YEAR', 'PREVIOUS_YEAR'].includes(dateRange)
      ? dayjs(inv.invoiceDate).format('YYYY-MM')
      : dayjs(inv.invoiceDate).format('YYYY-MM-DD');
    if (!trendMap.has(bucket)) trendMap.set(bucket, { period: bucket, sales: 0, purchases: 0, expenses: 0 });
    trendMap.get(bucket).sales = Number(new Decimal(trendMap.get(bucket).sales).plus(inv.grandTotal).toFixed(2));

    for (const item of inv.items) {
      const pInfo = productMap.get(item.productId);
      const qty = new Decimal(item.quantity);
      const unitCost = avgCostMap.get(`${inv.branchId}:${item.productId}`) || new Decimal(pInfo?.purchasePrice || 0);
      const itemCost = unitCost.mul(qty);
      const itemProfit = new Decimal(item.taxable).minus(itemCost);

      if (!productPerf.has(item.productId)) {
        productPerf.set(item.productId, {
          productId: item.productId,
          sku: pInfo?.sku || '',
          name: pInfo?.name || 'Product',
          qtySold: 0,
          taxableRevenue: 0,
          revenue: 0,
          estimatedCogs: 0,
          profit: 0
        });
      }
      const st = productPerf.get(item.productId);
      st.qtySold = Number(new Decimal(st.qtySold).plus(qty).toFixed(3));
      st.taxableRevenue = Number(new Decimal(st.taxableRevenue).plus(item.taxable).toFixed(2));
      st.revenue = Number(new Decimal(st.revenue).plus(item.lineTotal).toFixed(2));
      st.estimatedCogs = Number(new Decimal(st.estimatedCogs).plus(itemCost).toFixed(2));
      st.profit = Number(new Decimal(st.profit).plus(itemProfit).toFixed(2));
    }
  }

  let purchasesTaxable = new Decimal(0);
  let purchasesTotal = new Decimal(0);
  let inputGstTotal = new Decimal(0);
  let totalPayables = new Decimal(0);
  for (const pur of purchases) {
    purchasesTaxable = purchasesTaxable.plus(pur.taxableTotal);
    purchasesTotal = purchasesTotal.plus(pur.grandTotal);
    inputGstTotal = inputGstTotal.plus(pur.cgstTotal).plus(pur.sgstTotal).plus(pur.igstTotal);
    totalPayables = totalPayables.plus(pur.balanceDue);

    const bucket = ['THIS_YEAR', 'PREVIOUS_YEAR'].includes(dateRange)
      ? dayjs(pur.purchaseDate).format('YYYY-MM')
      : dayjs(pur.purchaseDate).format('YYYY-MM-DD');
    if (!trendMap.has(bucket)) trendMap.set(bucket, { period: bucket, sales: 0, purchases: 0, expenses: 0 });
    trendMap.get(bucket).purchases = Number(new Decimal(trendMap.get(bucket).purchases).plus(pur.grandTotal).toFixed(2));
  }

  let operatingExpenses = new Decimal(0);
  for (const ex of expenses) {
    operatingExpenses = operatingExpenses.plus(ex.amount);
    const bucket = ['THIS_YEAR', 'PREVIOUS_YEAR'].includes(dateRange)
      ? dayjs(ex.expenseDate).format('YYYY-MM')
      : dayjs(ex.expenseDate).format('YYYY-MM-DD');
    if (!trendMap.has(bucket)) trendMap.set(bucket, { period: bucket, sales: 0, purchases: 0, expenses: 0 });
    trendMap.get(bucket).expenses = Number(new Decimal(trendMap.get(bucket).expenses).plus(ex.amount).toFixed(2));
  }

  const totalReturns = salesReturns.reduce((s, r) => s.plus(r.refundAmount), new Decimal(0));
  const otherIncome = incomes.reduce((s, i) => s.plus(i.amount), new Decimal(0));

  // Trading & P&L using taxable revenue & taxable purchases + Opening/Closing inventory
  const netSales = grossSalesTaxable.minus(totalReturns);
  const rawCogs = openingStockValue.plus(purchasesTaxable).minus(closingStockValue);
  const cogs = rawCogs.gt(0) ? rawCogs : new Decimal(0);
  const grossProfit = netSales.minus(cogs);
  const netProfit = grossProfit.plus(otherIncome).minus(operatingExpenses);

  // Branch-wise P&L comparison
  const branchPnl = branches.map((b) => {
    const bSalesTaxable = invoices.filter((i) => i.branchId === b.id).reduce((s, i) => s.plus(i.taxableTotal), new Decimal(0));
    const bSalesTotal = invoices.filter((i) => i.branchId === b.id).reduce((s, i) => s.plus(i.grandTotal), new Decimal(0));
    const bReturns = salesReturns.filter((r) => r.branchId === b.id).reduce((s, r) => s.plus(r.refundAmount), new Decimal(0));
    const bPurTaxable = purchases.filter((p) => p.branchId === b.id).reduce((s, p) => s.plus(p.taxableTotal), new Decimal(0));
    const bExp = expenses.filter((e) => e.branchId === b.id).reduce((s, e) => s.plus(e.amount), new Decimal(0));
    const bInc = incomes.filter((inc) => inc.branchId === b.id).reduce((s, inc) => s.plus(inc.amount), new Decimal(0));
    const sb = stockByBranch.get(b.id) || { open: new Decimal(0), close: new Decimal(0), qty: new Decimal(0), low: 0, oos: 0 };

    const bNetSales = bSalesTaxable.minus(bReturns);
    const bCogsRaw = sb.open.plus(bPurTaxable).minus(sb.close);
    const bCogs = bCogsRaw.gt(0) ? bCogsRaw : new Decimal(0);
    const bGross = bNetSales.minus(bCogs);
    const bNet = bGross.plus(bInc).minus(bExp);

    return {
      branchId: b.id,
      branchCode: b.branchCode,
      name: b.name,
      grossSales: Number(bSalesTotal.toFixed(2)),
      netSales: Number(bNetSales.toFixed(2)),
      purchases: Number(bPurTaxable.toFixed(2)),
      openingStock: Number(sb.open.toFixed(2)),
      closingStock: Number(sb.close.toFixed(2)),
      cogs: Number(bCogs.toFixed(2)),
      grossProfit: Number(bGross.toFixed(2)),
      operatingExpenses: Number(bExp.toFixed(2)),
      netProfit: Number(bNet.toFixed(2)),
      stockQty: Number(sb.qty.toFixed(2)),
      lowStockCount: sb.low,
      outOfStockCount: sb.oos
    };
  });

  // Balance Sheet Snapshot (Cash/Bank + Receivables + Stock + Input ITC vs Payables + Output GST)
  const cashBankEntries = await prisma.voucherEntry.findMany({
    where: {
      companyId: req.companyId,
      ...branchWhere,
      ledger: { ledgerGroup: { name: { in: ['Cash-in-Hand', 'Bank Accounts'] } } },
      voucher: { status: { in: ['POSTED', 'REVERSED'] }, date: { lte: end } }
    }
  });
  const cashAndBankBalance = cashBankEntries.reduce(
    (s, e) => s.plus(e.debit).minus(e.credit),
    new Decimal(0)
  );

  const sortedProducts = Array.from(productPerf.values()).sort((a, b) => b.revenue - a.revenue);

  const staffPerformance = isOwner
    ? users.map((u) => {
        const uInvoices = invoices.filter((i) => i.createdByUid === u.uid);
        const uSales = uInvoices.reduce((s, i) => s.plus(i.grandTotal), new Decimal(0));
        return {
          uid: u.uid,
          fullName: u.fullName,
          role: u.userType,
          branchName: u.branchAssignments?.[0]?.branch?.name || '—',
          isActive: u.isActive,
          invoiceCount: uInvoices.length,
          totalSales: Number(uSales.toFixed(2))
        };
      })
    : [];

  const internalTransferRows = (
    await prisma.stockDispatch.findMany({
      where: {
        companyId: req.companyId,
        ...(effectiveBranchIds
          ? { OR: [{ warehouseId: { in: effectiveBranchIds } }, { destinationBranchId: { in: effectiveBranchIds } }] }
          : {}),
        dispatchDate: { gte: start, lte: end }
      },
      include: {
        warehouse: { select: { name: true, warehouseCode: true, branchCode: true } },
        destinationBranch: { select: { name: true, branchCode: true } },
        items: { include: { product: { select: { name: true, sku: true } } } },
        discrepancies: { select: { productId: true, shortageQty: true, damagedQty: true } }
      },
      orderBy: { dispatchDate: 'desc' },
      take: 150
    })
  ).flatMap((d) =>
    d.items.map((it) => {
      const disc = (d.discrepancies || []).filter((x) => x.productId === it.productId);
      const shortageQty = disc.reduce((s, x) => s + Number(x.shortageQty || 0), 0);
      return {
        transferId: d.dispatchNo,
        sourceWarehouse: d.warehouse?.name || 'Warehouse',
        destinationBranch: d.destinationBranch?.name || 'Branch',
        productName: it.product?.name || 'Product',
        sku: it.product?.sku || '',
        dispatchedQty: Number(it.dispatchedQty),
        receivedQty: Number(it.receivedQty),
        damagedQty: Number(it.damagedQty),
        shortageQty,
        transferCost: Number(new Decimal(it.dispatchedQty).mul(it.unitCost).toFixed(2)),
        transferDate: d.dispatchDate,
        status: d.status
      };
    })
  );

  const branchSalesVal = Number(
    invoices
      .filter((i) => i.saleChannel !== 'WAREHOUSE_DIRECT_SALE')
      .reduce((s, i) => s.plus(i.grandTotal), new Decimal(0))
      .toFixed(2)
  );
  const warehouseDirectSalesVal = Number(
    invoices
      .filter((i) => i.saleChannel === 'WAREHOUSE_DIRECT_SALE')
      .reduce((s, i) => s.plus(i.grandTotal), new Decimal(0))
      .toFixed(2)
  );

  return {
    company: { name: company?.name, companyCode: company?.companyCode, gstin: company?.gstin },
    period: { dateRange, label, start, end },
    profitAndLoss: {
      grossSalesTotal: Number(grossSalesTotal.toFixed(2)),
      grossSalesTaxable: Number(grossSalesTaxable.toFixed(2)),
      salesReturns: Number(totalReturns.toFixed(2)),
      discounts: Number(totalDiscounts.toFixed(2)),
      netSales: Number(netSales.toFixed(2)),
      openingStock: Number(openingStockValue.toFixed(2)),
      purchasesTaxable: Number(purchasesTaxable.toFixed(2)),
      purchasesTotal: Number(purchasesTotal.toFixed(2)),
      closingStock: Number(closingStockValue.toFixed(2)),
      cogs: Number(cogs.toFixed(2)),
      grossProfit: Number(grossProfit.toFixed(2)),
      otherIncome: Number(otherIncome.toFixed(2)),
      operatingExpenses: Number(operatingExpenses.toFixed(2)),
      netProfit: Number(netProfit.toFixed(2))
    },
    balanceSheet: {
      assets: {
        cashAndBank: Number(cashAndBankBalance.toFixed(2)),
        closingInventory: Number(closingStockValue.toFixed(2)),
        receivables: Number(totalReceivables.toFixed(2)),
        inputGstCredit: Number(inputGstTotal.toFixed(2)),
        totalAssets: Number(
          cashAndBankBalance.plus(closingStockValue).plus(totalReceivables).plus(inputGstTotal).toFixed(2)
        )
      },
      liabilities: {
        payables: Number(totalPayables.toFixed(2)),
        outputGstLiability: Number(outputGstTotal.toFixed(2)),
        totalLiabilities: Number(totalPayables.plus(outputGstTotal).toFixed(2))
      }
    },
    salesSummary: {
      invoiceCount: invoices.length,
      avgInvoiceValue: invoices.length ? Number(grossSalesTotal.div(invoices.length).toFixed(2)) : 0,
      totalSales: Number(grossSalesTotal.toFixed(2)),
      branchSales: branchSalesVal,
      branchCustomerSales: branchSalesVal,
      warehouseDirectSales: warehouseDirectSalesVal,
      paymentMix: Object.entries(paymentMix)
        .filter(([, value]) => value > 0)
        .map(([name, value]) => ({ name, value })),
      trend: Array.from(trendMap.values()).sort((a, b) => a.period.localeCompare(b.period))
    },
    branchPnl,
    productPerformance: sortedProducts,
    stockItems: inventories.map((inv) => ({
      branchCode: inv.branch?.branchCode,
      branchName: inv.branch?.name,
      sku: inv.product?.sku,
      productName: inv.product?.name,
      unit: inv.product?.unitSymbol,
      quantity: Number(inv.quantity),
      avgCost: Number(inv.avgCost),
      valuation: Number(new Decimal(inv.quantity).mul(inv.avgCost).toFixed(2)),
      minStockLevel: Number(inv.product?.minStockLevel || 0)
    })),
    salesRegister: invoices.slice(0, 100).map((inv) => ({
      invoiceNo: inv.invoiceNo,
      date: inv.invoiceDate,
      branchName: inv.branch?.name,
      saleChannel: inv.saleChannel,
      customerName: inv.customer?.name || 'Walk-in',
      paymentMethod: inv.paymentMethod,
      taxable: Number(inv.taxableTotal),
      gst: Number(new Decimal(inv.cgstTotal).plus(inv.sgstTotal).plus(inv.igstTotal).toFixed(2)),
      grandTotal: Number(inv.grandTotal),
      status: inv.status
    })),
    internalTransfersReport: internalTransferRows,
    internalTransfersSummary: {
      count: internalTransferRows.length,
      totalQuantity: Number(internalTransferRows.reduce((s, r) => s + r.dispatchedQty, 0).toFixed(2)),
      totalCarryingCost: Number(internalTransferRows.reduce((s, r) => s + r.transferCost, 0).toFixed(2))
    },
    staffPerformance
  };
}

export async function generateExcelReportBuffer(req, query = {}) {
  const reportType = (query.type || 'pnl').toLowerCase();
  const data = await buildFinancialAndOperationalReport(req, query);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'BillMaster';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(reportType.toUpperCase());
  sheet.addRow([`${data.company.name} (${data.company.companyCode}) — ${reportType.toUpperCase()} REPORT`]);
  sheet.addRow([`Period: ${data.period.label} (${dayjs(data.period.start).format('DD MMM YYYY')} to ${dayjs(data.period.end).format('DD MMM YYYY')})`]);
  sheet.addRow([]);

  if (reportType === 'pnl') {
    const header = sheet.addRow(['Particulars', 'Amount (INR)']);
    header.font = { bold: true };
    const pnl = data.profitAndLoss;
    [
      ['Gross Sales (Taxable)', pnl.grossSalesTaxable],
      ['Less: Sales Returns', pnl.salesReturns],
      ['Net Sales Revenue', pnl.netSales],
      ['Opening Stock Valuation', pnl.openingStock],
      ['Add: Purchases (Taxable)', pnl.purchasesTaxable],
      ['Less: Closing Stock Valuation', pnl.closingStock],
      ['Cost of Goods Sold (COGS)', pnl.cogs],
      ['Gross Profit', pnl.grossProfit],
      ['Add: Other Income', pnl.otherIncome],
      ['Less: Operating Expenses', pnl.operatingExpenses],
      ['Net Profit / (Loss)', pnl.netProfit]
    ].forEach((row) => sheet.addRow(row));
    sheet.getColumn(1).width = 36;
    sheet.getColumn(2).width = 20;
    sheet.getColumn(2).numFmt = '#,##0.00';
  } else if (reportType === 'sales') {
    const header = sheet.addRow(['Invoice No', 'Date', 'Branch', 'Customer', 'Method', 'Taxable', 'GST', 'Grand Total', 'Status']);
    header.font = { bold: true };
    data.salesRegister.forEach((r) => {
      sheet.addRow([r.invoiceNo, dayjs(r.date).format('YYYY-MM-DD'), r.branchName, r.customerName, r.paymentMethod, r.taxable, r.gst, r.grandTotal, r.status]);
    });
    sheet.columns.forEach((c) => { c.width = 16; });
  } else if (reportType === 'products') {
    const header = sheet.addRow(['SKU', 'Product', 'Qty Sold', 'Taxable Revenue', 'Gross Revenue', 'Estimated COGS', 'Profit']);
    header.font = { bold: true };
    data.productPerformance.forEach((p) => {
      sheet.addRow([p.sku, p.name, p.qtySold, p.taxableRevenue, p.revenue, p.estimatedCogs, p.profit]);
    });
    sheet.columns.forEach((c) => { c.width = 18; });
  } else {
    const header = sheet.addRow(['Branch', 'SKU', 'Product', 'Qty', 'Unit', 'Avg Cost', 'Valuation', 'Min Stock']);
    header.font = { bold: true };
    data.stockItems.forEach((s) => {
      sheet.addRow([s.branchName, s.sku, s.productName, s.quantity, s.unit, s.avgCost, s.valuation, s.minStockLevel]);
    });
    sheet.columns.forEach((c) => { c.width = 18; });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return { buffer: Buffer.from(buffer), filename: `easybooks-${reportType}-${dayjs().format('YYYYMMDD')}.xlsx` };
}

export async function generatePdfReportBuffer(req, query = {}) {
  const reportType = (query.type || 'pnl').toLowerCase();
  const data = await buildFinancialAndOperationalReport(req, query);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve({ buffer: Buffer.concat(chunks), filename: `easybooks-${reportType}-${dayjs().format('YYYYMMDD')}.pdf` }));
    doc.on('error', reject);

    doc.fontSize(16).fillColor('#1E3A8A').text(data.company.name || 'BillMaster Business Report');
    doc.fontSize(9).fillColor('#475569').text(
      `Company ID: ${data.company.companyCode || '-'}   GSTIN: ${data.company.gstin || 'N/A'}   Report: ${reportType.toUpperCase()}`
    );
    doc.text(`Period: ${data.period.label} (${dayjs(data.period.start).format('DD MMM YYYY')} - ${dayjs(data.period.end).format('DD MMM YYYY')})`);
    doc.moveDown(0.8);
    doc.moveTo(40, doc.y).lineTo(555, doc.y).strokeColor('#CBD5E1').stroke();
    doc.moveDown(0.8);

    const pnl = data.profitAndLoss;
    doc.fontSize(12).fillColor('#0F172A').text('Profit & Loss Summary');
    doc.moveDown(0.4);
    const lines = [
      ['Net Sales Revenue (Taxable)', pnl.netSales],
      ['Opening Stock Valuation', pnl.openingStock],
      ['Purchases (Taxable)', pnl.purchasesTaxable],
      ['Closing Stock Valuation', pnl.closingStock],
      ['Cost of Goods Sold (COGS)', pnl.cogs],
      ['Gross Profit', pnl.grossProfit],
      ['Other Income', pnl.otherIncome],
      ['Operating Expenses', pnl.operatingExpenses],
      ['Net Profit / (Loss)', pnl.netProfit]
    ];
    doc.fontSize(10);
    lines.forEach(([label, val]) => {
      const y = doc.y;
      doc.fillColor('#334155').text(label, 45, y);
      doc.fillColor('#0F172A').text(`INR ${Number(val).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, 360, y, { align: 'right', width: 185 });
      doc.moveDown(0.35);
    });

    doc.moveDown(0.6);
    doc.fontSize(12).fillColor('#0F172A').text('Branch Performance Breakdown');
    doc.moveDown(0.3);
    doc.fontSize(9);
    data.branchPnl.forEach((b) => {
      doc.fillColor('#1E293B').text(
        `${b.branchCode} ${b.name} | Net Sales: INR ${b.netSales.toLocaleString('en-IN')} | Closing Stock: INR ${b.closingStock.toLocaleString('en-IN')} | Net Profit: INR ${b.netProfit.toLocaleString('en-IN')}`
      );
      doc.moveDown(0.25);
    });

    doc.end();
  });
}
