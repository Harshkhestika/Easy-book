import Decimal from 'decimal.js';
import { prisma } from '../../config/prisma.js';
import { ensureManufacturingEnabled } from './bom.service.js';
import { buildCsvBuffer, buildExcelBuffer, buildPdfBuffer } from '../../utils/exportBuffers.js';

export async function getManufacturingDashboard(req, { warehouseId, dateFrom, dateTo } = {}) {
  const company = await ensureManufacturingEnabled(prisma, req.companyId);

  const whFilter = warehouseId && warehouseId !== 'ALL' ? { warehouseId } : {};
  const invBranchFilter = warehouseId && warehouseId !== 'ALL'
    ? { branchId: warehouseId }
    : { branch: { companyId: req.companyId, branchType: 'WAREHOUSE', isActive: true } };

  const dateFilter = {};
  if (dateFrom) dateFilter.gte = new Date(dateFrom);
  if (dateTo) {
    const end = new Date(dateTo);
    end.setHours(23, 59, 59, 999);
    dateFilter.lte = end;
  }

  const [products, orders, boms, fgSalesItems] = await Promise.all([
    prisma.product.findMany({
      where: { companyId: req.companyId, isActive: true },
      include: {
        branchInventories: { where: invBranchFilter }
      }
    }),
    prisma.productionOrder.findMany({
      where: {
        companyId: req.companyId,
        ...whFilter,
        ...(dateFrom || dateTo ? { plannedStartDate: dateFilter } : {})
      },
      include: {
        finishedProduct: { select: { id: true, sku: true, name: true, unitSymbol: true, sellingPrice: true } },
        warehouse: { select: { id: true, name: true, branchCode: true } }
      },
      orderBy: { createdAt: 'desc' }
    }),
    prisma.billOfMaterials.count({ where: { companyId: req.companyId, isActive: true } }),
    prisma.salesInvoiceItem.findMany({
      where: {
        product: { companyId: req.companyId, productClass: 'FINISHED_PRODUCT' },
        salesInvoice: {
          companyId: req.companyId,
          status: { not: 'CANCELLED' },
          ...(dateFrom || dateTo ? { invoiceDate: dateFilter } : {})
        }
      },
      include: {
        product: { select: { id: true, name: true, sku: true, defaultProductionCost: true, purchasePrice: true } }
      }
    })
  ]);

  const rawMaterialClasses = new Set(['RAW_MATERIAL', 'CONSUMABLE', 'PACKAGING_MATERIAL', 'SEMI_FINISHED']);
  let rawMaterialValue = new Decimal(0);
  let finishedGoodsValue = new Decimal(0);
  let finishedGoodsUnits = new Decimal(0);
  const lowStockRawMaterials = [];

  for (const p of products) {
    const totalQty = p.branchInventories.reduce((s, bi) => s.plus(bi.quantity || 0), new Decimal(0));
    const val = p.branchInventories.reduce(
      (s, bi) => s.plus(new Decimal(bi.quantity || 0).mul(bi.avgCost || p.purchasePrice || 0)),
      new Decimal(0)
    );
    if (rawMaterialClasses.has(p.productClass)) {
      rawMaterialValue = rawMaterialValue.plus(val);
      if (totalQty.lte(p.minStockLevel || 0)) {
        lowStockRawMaterials.push({
          id: p.id,
          sku: p.sku,
          name: p.name,
          productClass: p.productClass,
          unitSymbol: p.unitSymbol,
          currentStock: Number(totalQty.toFixed(3)),
          minStockLevel: Number(p.minStockLevel || 0)
        });
      }
    } else if (p.productClass === 'FINISHED_PRODUCT') {
      finishedGoodsValue = finishedGoodsValue.plus(val);
      finishedGoodsUnits = finishedGoodsUnits.plus(totalQty);
    }
  }

  let totalProducedUnits = new Decimal(0);
  let totalRejectedUnits = new Decimal(0);
  let totalWastageUnits = new Decimal(0);
  let totalMaterialCost = new Decimal(0);
  let totalOverheadCost = new Decimal(0);
  let totalProductionCost = new Decimal(0);

  const byProduct = new Map();
  for (const o of orders) {
    totalProducedUnits = totalProducedUnits.plus(o.acceptedQty || 0);
    totalRejectedUnits = totalRejectedUnits.plus(o.rejectedQty || 0);
    totalWastageUnits = totalWastageUnits.plus(o.wastageQty || 0);
    totalMaterialCost = totalMaterialCost.plus(o.actualMaterialCost || 0);
    totalOverheadCost = totalOverheadCost.plus(o.totalOverheadCost || 0);
    totalProductionCost = totalProductionCost.plus(o.totalProductionCost || 0);

    const prev = byProduct.get(o.finishedProductId) || {
      productId: o.finishedProductId,
      sku: o.finishedProduct.sku,
      name: o.finishedProduct.name,
      unitSymbol: o.finishedProduct.unitSymbol,
      sellingPrice: Number(o.finishedProduct.sellingPrice || 0),
      acceptedQty: new Decimal(0),
      totalCost: new Decimal(0),
      orderCount: 0
    };
    prev.acceptedQty = prev.acceptedQty.plus(o.acceptedQty || 0);
    prev.totalCost = prev.totalCost.plus(o.totalProductionCost || 0);
    prev.orderCount += 1;
    byProduct.set(o.finishedProductId, prev);
  }

  let fgSalesRevenue = new Decimal(0);
  let fgSalesCogs = new Decimal(0);
  for (const sItem of fgSalesItems) {
    const qty = new Decimal(sItem.baseQuantity || sItem.quantity || 0);
    const rev = new Decimal(sItem.taxable || 0);
    const unitCost = new Decimal(sItem.product.defaultProductionCost || sItem.product.purchasePrice || 0);
    fgSalesRevenue = fgSalesRevenue.plus(rev);
    fgSalesCogs = fgSalesCogs.plus(qty.mul(unitCost));
  }

  const fgGrossProfit = fgSalesRevenue.minus(fgSalesCogs);
  const fgMarginPct = fgSalesRevenue.gt(0) ? fgGrossProfit.div(fgSalesRevenue).mul(100) : new Decimal(0);

  const avgUnitProdCost = totalProducedUnits.gt(0) ? totalProductionCost.div(totalProducedUnits) : new Decimal(0);
  const activeOrdersCount = orders.filter((o) =>
    ['PENDING_APPROVAL', 'APPROVED', 'MATERIALS_RESERVED', 'IN_PRODUCTION', 'PARTIALLY_COMPLETED'].includes(o.status)
  ).length;

  const topManufacturedProducts = Array.from(byProduct.values())
    .map((x) => {
      const avgCost = x.acceptedQty.gt(0) ? x.totalCost.div(x.acceptedQty) : new Decimal(0);
      const estMargin = x.sellingPrice > 0 && avgCost.gt(0) ? ((x.sellingPrice - Number(avgCost)) / x.sellingPrice) * 100 : 0;
      return {
        productId: x.productId,
        sku: x.sku,
        name: x.name,
        unitSymbol: x.unitSymbol,
        orderCount: x.orderCount,
        acceptedQty: Number(x.acceptedQty.toFixed(3)),
        totalCost: Number(x.totalCost.toFixed(2)),
        avgUnitCost: Number(avgCost.toFixed(2)),
        sellingPrice: x.sellingPrice,
        estimatedMarginPercent: Number(estMargin.toFixed(1))
      };
    })
    .sort((a, b) => b.acceptedQty - a.acceptedQty)
    .slice(0, 10);

  return {
    manufacturingEnabled: company.manufacturingEnabled,
    businessCategories: company.businessCategories,
    kpis: {
      rawMaterialStockValue: Number(rawMaterialValue.toFixed(2)),
      finishedGoodsStockValue: Number(finishedGoodsValue.toFixed(2)),
      finishedGoodsUnits: Number(finishedGoodsUnits.toFixed(3)),
      activeProductionOrders: activeOrdersCount,
      completedOrders: orders.filter((o) => o.status === 'COMPLETED').length,
      totalActiveBoms: boms,
      totalProducedUnits: Number(totalProducedUnits.toFixed(3)),
      totalRejectedUnits: Number(totalRejectedUnits.toFixed(3)),
      totalWastageUnits: Number(totalWastageUnits.toFixed(3)),
      totalMaterialCost: Number(totalMaterialCost.toFixed(2)),
      totalOverheadCost: Number(totalOverheadCost.toFixed(2)),
      totalProductionCost: Number(totalProductionCost.toFixed(2)),
      avgUnitProductionCost: Number(avgUnitProdCost.toFixed(2)),
      finishedGoodsSalesRevenue: Number(fgSalesRevenue.toFixed(2)),
      finishedGoodsCogs: Number(fgSalesCogs.toFixed(2)),
      finishedGoodsGrossProfit: Number(fgGrossProfit.toFixed(2)),
      finishedGoodsMarginPercent: Number(fgMarginPct.toFixed(2))
    },
    lowStockRawMaterials: lowStockRawMaterials.slice(0, 20),
    topManufacturedProducts,
    recentOrders: orders.slice(0, 12)
  };
}

export async function getManufacturingReports(req, { reportType = 'PRODUCTION_SUMMARY', warehouseId, dateFrom, dateTo } = {}) {
  await ensureManufacturingEnabled(prisma, req.companyId);

  const whFilter = warehouseId && warehouseId !== 'ALL' ? { warehouseId } : {};
  const dateFilter = {};
  if (dateFrom) dateFilter.gte = new Date(dateFrom);
  if (dateTo) {
    const end = new Date(dateTo);
    end.setHours(23, 59, 59, 999);
    dateFilter.lte = end;
  }

  if (reportType === 'PROFITABILITY') {
    const fgProducts = await prisma.product.findMany({
      where: { companyId: req.companyId, productClass: 'FINISHED_PRODUCT', isActive: true },
      include: {
        salesInvoiceItems: {
          where: {
            salesInvoice: {
              companyId: req.companyId,
              status: { not: 'CANCELLED' },
              ...(dateFrom || dateTo ? { invoiceDate: dateFilter } : {})
            }
          }
        },
        productionOrders: {
          where: { ...whFilter, status: { in: ['PARTIALLY_COMPLETED', 'COMPLETED'] } },
          select: { acceptedQty: true, totalProductionCost: true, unitProductionCost: true }
        }
      }
    });

    const rows = fgProducts.map((p) => {
      const producedQty = p.productionOrders.reduce((s, o) => s.plus(o.acceptedQty || 0), new Decimal(0));
      const totalProdCost = p.productionOrders.reduce((s, o) => s.plus(o.totalProductionCost || 0), new Decimal(0));
      const avgUnitCost = producedQty.gt(0)
        ? totalProdCost.div(producedQty)
        : new Decimal(p.defaultProductionCost || p.purchasePrice || 0);

      const soldQty = p.salesInvoiceItems.reduce((s, si) => s.plus(si.baseQuantity || si.quantity || 0), new Decimal(0));
      const salesRevenue = p.salesInvoiceItems.reduce((s, si) => s.plus(si.taxable || 0), new Decimal(0));
      const cogs = soldQty.mul(avgUnitCost);
      const grossProfit = salesRevenue.minus(cogs);
      const marginPct = salesRevenue.gt(0) ? grossProfit.div(salesRevenue).mul(100) : new Decimal(0);

      return {
        productId: p.id,
        sku: p.sku,
        productName: p.name,
        unitSymbol: p.unitSymbol,
        producedQty: Number(producedQty.toFixed(3)),
        soldQty: Number(soldQty.toFixed(3)),
        avgUnitCost: Number(avgUnitCost.toFixed(2)),
        sellingPrice: Number(p.sellingPrice || 0),
        salesRevenue: Number(salesRevenue.toFixed(2)),
        cogs: Number(cogs.toFixed(2)),
        grossProfit: Number(grossProfit.toFixed(2)),
        marginPercent: Number(marginPct.toFixed(2))
      };
    });

    return { reportType, rows };
  }

  if (reportType === 'RAW_MATERIAL_CONSUMPTION') {
    const rawMats = await prisma.product.findMany({
      where: {
        companyId: req.companyId,
        isActive: true,
        productClass: { in: ['RAW_MATERIAL', 'CONSUMABLE', 'PACKAGING_MATERIAL', 'SEMI_FINISHED'] }
      },
      include: {
        branchInventories: {
          where: warehouseId && warehouseId !== 'ALL' ? { branchId: warehouseId } : { branch: { branchType: 'WAREHOUSE' } }
        },
        materialConsumptions: {
          where: {
            productionOrder: { ...whFilter },
            ...(dateFrom || dateTo ? { createdAt: dateFilter } : {})
          }
        }
      }
    });

    const rows = rawMats.map((m) => {
      const currentStock = m.branchInventories.reduce((s, b) => s.plus(b.quantity || 0), new Decimal(0));
      const stockValue = m.branchInventories.reduce((s, b) => s.plus(new Decimal(b.quantity || 0).mul(b.avgCost || m.purchasePrice || 0)), new Decimal(0));
      let consumedQty = new Decimal(0);
      let returnedQty = new Decimal(0);
      let wastageQty = new Decimal(0);
      let netCost = new Decimal(0);

      for (const c of m.materialConsumptions) {
        if (c.movementType === 'RETURN') {
          returnedQty = returnedQty.plus(c.quantity);
          netCost = netCost.minus(c.totalCost);
        } else {
          consumedQty = consumedQty.plus(c.quantity);
          wastageQty = wastageQty.plus(c.wastageQty || 0);
          netCost = netCost.plus(c.totalCost);
        }
      }

      return {
        productId: m.id,
        sku: m.sku,
        name: m.name,
        productClass: m.productClass,
        unitSymbol: m.unitSymbol,
        currentStock: Number(currentStock.toFixed(3)),
        stockValue: Number(stockValue.toFixed(2)),
        consumedQty: Number(consumedQty.toFixed(3)),
        returnedQty: Number(returnedQty.toFixed(3)),
        wastageQty: Number(wastageQty.toFixed(3)),
        netConsumptionCost: Number(Decimal.max(0, netCost).toFixed(2))
      };
    });

    return { reportType, rows };
  }

  const orders = await prisma.productionOrder.findMany({
    where: {
      companyId: req.companyId,
      ...whFilter,
      ...(dateFrom || dateTo ? { plannedStartDate: dateFilter } : {})
    },
    include: {
      finishedProduct: { select: { sku: true, name: true, unitSymbol: true } },
      warehouse: { select: { name: true, branchCode: true } }
    },
    orderBy: { createdAt: 'desc' }
  });

  const rows = orders.map((o) => ({
    orderId: o.id,
    orderNo: o.orderNo,
    batchCode: o.batchCode,
    warehouseName: o.warehouse.name,
    sku: o.finishedProduct.sku,
    productName: o.finishedProduct.name,
    unitSymbol: o.finishedProduct.unitSymbol,
    status: o.status,
    qualityStatus: o.qualityStatus,
    plannedQty: Number(o.plannedQty),
    acceptedQty: Number(o.acceptedQty),
    rejectedQty: Number(o.rejectedQty),
    reworkQty: Number(o.reworkQty),
    wastageQty: Number(o.wastageQty),
    estimatedMaterialCost: Number(o.estimatedMaterialCost),
    actualMaterialCost: Number(o.actualMaterialCost),
    totalOverheadCost: Number(o.totalOverheadCost),
    totalProductionCost: Number(o.totalProductionCost),
    unitProductionCost: Number(o.unitProductionCost)
  }));

  return { reportType, rows };
}

export async function exportManufacturingReport(req, format = 'excel', query = {}) {
  const data = await getManufacturingReports(req, query);
  const reportType = data.reportType || 'PRODUCTION_SUMMARY';

  let columns = [];
  let title = 'BillMaster Manufacturing Report';
  if (reportType === 'PROFITABILITY') {
    title = 'Manufacturing Finished Goods Profitability Report';
    columns = [
      { header: 'SKU', key: 'sku', width: 14 },
      { header: 'Finished Product', key: 'productName', width: 24 },
      { header: 'Produced', key: 'producedQty', width: 12 },
      { header: 'Sold', key: 'soldQty', width: 12 },
      { header: 'Unit Cost', key: 'avgUnitCost', width: 12 },
      { header: 'Revenue', key: 'salesRevenue', width: 14 },
      { header: 'COGS', key: 'cogs', width: 14 },
      { header: 'Gross Profit', key: 'grossProfit', width: 14 },
      { header: 'Margin %', key: 'marginPercent', width: 10 }
    ];
  } else if (reportType === 'RAW_MATERIAL_CONSUMPTION') {
    title = 'Manufacturing Raw Material Stock & Consumption Report';
    columns = [
      { header: 'SKU', key: 'sku', width: 14 },
      { header: 'Material', key: 'name', width: 24 },
      { header: 'Class', key: 'productClass', width: 16 },
      { header: 'Stock', key: 'currentStock', width: 12 },
      { header: 'Stock Value', key: 'stockValue', width: 14 },
      { header: 'Consumed', key: 'consumedQty', width: 12 },
      { header: 'Returned', key: 'returnedQty', width: 12 },
      { header: 'Wastage', key: 'wastageQty', width: 12 },
      { header: 'Net Cost', key: 'netConsumptionCost', width: 14 }
    ];
  } else {
    title = 'Production Cost, Batch Output & Wastage Report';
    columns = [
      { header: 'Order No', key: 'orderNo', width: 15 },
      { header: 'Batch', key: 'batchCode', width: 14 },
      { header: 'Product', key: 'productName', width: 22 },
      { header: 'Status', key: 'status', width: 16 },
      { header: 'Planned', key: 'plannedQty', width: 10 },
      { header: 'Accepted', key: 'acceptedQty', width: 10 },
      { header: 'Rejected', key: 'rejectedQty', width: 10 },
      { header: 'Wastage', key: 'wastageQty', width: 10 },
      { header: 'Material Cost', key: 'actualMaterialCost', width: 14 },
      { header: 'Overhead', key: 'totalOverheadCost', width: 12 },
      { header: 'Total Cost', key: 'totalProductionCost', width: 14 },
      { header: 'Cost/Unit', key: 'unitProductionCost', width: 12 }
    ];
  }

  const payload = {
    sheetName: reportType.slice(0, 28),
    title,
    subtitle: `Generated on ${new Date().toISOString().slice(0, 10)} | Rows: ${data.rows.length}`,
    columns,
    rows: data.rows,
    summaryLines: [{ label: 'Total Rows', value: data.rows.length }]
  };

  if (format === 'csv') return { buffer: buildCsvBuffer(payload), filename: `manufacturing-${reportType.toLowerCase()}.csv`, contentType: 'text/csv' };
  if (format === 'pdf') return { buffer: await buildPdfBuffer(payload), filename: `manufacturing-${reportType.toLowerCase()}.pdf`, contentType: 'application/pdf' };
  return {
    buffer: await buildExcelBuffer(payload),
    filename: `manufacturing-${reportType.toLowerCase()}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  };
}
