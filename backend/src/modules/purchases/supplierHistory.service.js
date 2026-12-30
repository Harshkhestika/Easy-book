import dayjs from 'dayjs';
import Decimal from 'decimal.js';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { resolveDateRange } from '../../utils/dateRange.js';

const STATE_NAMES = {
  '07': 'Delhi',
  '08': 'Rajasthan',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '24': 'Gujarat',
  '09': 'Uttar Pradesh',
  '33': 'Tamil Nadu',
  '06': 'Haryana',
  '19': 'West Bengal'
};

export async function updateSupplierDetails(req, supplierId, input, meta) {
  const existing = await prisma.supplier.findFirst({ where: { id: supplierId, companyId: req.companyId } });
  if (!existing) throw new AppError('Supplier not found', 404, 'NOT_FOUND');

  const updated = await prisma.$transaction(async (tx) => {
    const sup = await tx.supplier.update({
      where: { id: supplierId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson || null } : {}),
        ...(input.mobile !== undefined ? { mobile: input.mobile || null } : {}),
        ...(input.email !== undefined ? { email: input.email || null } : {}),
        ...(input.address !== undefined ? { address: input.address || null } : {}),
        ...(input.gstin !== undefined ? { gstin: input.gstin || null } : {}),
        ...(input.stateCode !== undefined ? { stateCode: input.stateCode, state: STATE_NAMES[input.stateCode] || input.state || existing.state } : {}),
        ...(input.openingBalance !== undefined ? { openingBalance: Number(input.openingBalance).toFixed(2) } : {}),
        ...(typeof input.isActive === 'boolean' ? { isActive: input.isActive } : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {})
      }
    });

    await tx.auditLog.create({
      data: {
        companyId: req.companyId,
        userId: req.user.id,
        userUid: req.user.uid,
        userRole: req.user.userType,
        module: 'SUPPLIERS',
        action: 'SUPPLIER_UPDATED',
        entityId: supplierId,
        previousValue: { name: existing.name, mobile: existing.mobile, gstin: existing.gstin, isActive: existing.isActive },
        newValue: input,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      }
    });

    return sup;
  });

  return updated;
}

function resolvePeriod(query = {}) {
  if (!query.dateRange || query.dateRange === 'ALL') return null;
  if (query.dateRange === 'THIS_WEEK') {
    return { start: dayjs().startOf('week').toDate(), end: dayjs().endOf('day').toDate(), label: 'This Week' };
  }
  return resolveDateRange(query.dateRange, query.startDate, query.endDate);
}

export async function getSupplierHistory(req, query = {}) {
  const isOwner = req.user.userType === 'OWNER';
  const { supplierId, productId, branchId, locationType, purchaseId, supplierInvNo, search } = query;
  const bounds = resolvePeriod(query);

  let scopedBranchIds = req.scopedBranchIds;
  if (isOwner && branchId && branchId !== 'ALL') {
    scopedBranchIds = [branchId];
  }

  const branchFilterWhere = {
    companyId: req.companyId,
    branchId: { in: scopedBranchIds },
    ...(isOwner && locationType && locationType !== 'ALL' ? { branch: { branchType: locationType } } : {})
  };

  const [purchases, inwardMovements] = await Promise.all([
    prisma.purchase.findMany({
      where: {
        ...branchFilterWhere,
        paymentStatus: { not: 'CANCELLED' },
        ...(supplierId && supplierId !== 'ALL' ? { supplierId } : {}),
        ...(purchaseId?.trim() ? { id: { contains: purchaseId.trim(), mode: 'insensitive' } } : {}),
        ...(supplierInvNo?.trim() ? { supplierInvNo: { contains: supplierInvNo.trim(), mode: 'insensitive' } } : {}),
        ...(bounds ? { purchaseDate: { gte: bounds.start, lte: bounds.end } } : {})
      },
      include: {
        supplier: true,
        branch: { select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true } },
        items: {
          where: productId && productId !== 'ALL' ? { productId } : {},
          include: { product: { select: { id: true, sku: true, name: true, hsnCode: true, unitSymbol: true } } }
        }
      },
      orderBy: { purchaseDate: 'desc' },
      take: 300
    }),
    prisma.stockMovement.findMany({
      where: {
        ...branchFilterWhere,
        referenceType: 'STOCK_INWARD',
        type: { in: ['PURCHASE_IN', 'OPENING'] },
        ...(productId && productId !== 'ALL' ? { productId } : {}),
        ...(supplierId && supplierId !== 'ALL' ? { supplierId } : {}),
        ...(supplierInvNo?.trim() ? { supplierInvoiceNo: { contains: supplierInvNo.trim(), mode: 'insensitive' } } : {}),
        ...(bounds ? { createdAt: { gte: bounds.start, lte: bounds.end } } : {})
      },
      include: {
        supplier: true,
        branch: { select: { id: true, branchCode: true, warehouseCode: true, branchType: true, name: true } },
        product: { select: { id: true, sku: true, name: true, hsnCode: true, unitSymbol: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 300
    })
  ]);

  const rows = [];

  for (const pur of purchases) {
    for (const item of pur.items) {
      const gstAmt = new Decimal(item.cgst).plus(item.sgst).plus(item.igst);
      rows.push({
        sourceRecordType: 'PURCHASE_BILL',
        recordId: `${pur.id}-${item.id}`,
        purchaseId: pur.id,
        stockInwardRef: pur.supplierInvNo,
        supplierId: pur.supplierId,
        supplierCode: pur.supplier?.supplierCode || '-',
        supplierName: pur.supplier?.name || 'Supplier information unavailable',
        productId: item.productId,
        productName: item.product?.name || 'Product',
        sku: item.product?.sku || '',
        hsnCode: item.product?.hsnCode || '-',
        quantity: Number(item.quantity),
        purchaseRate: Number(item.rate),
        gstAmount: Number(gstAmt.toFixed(2)),
        gstRate: Number(item.gstRate),
        totalAmount: Number(item.lineTotal),
        purchaseDate: pur.purchaseDate,
        branchId: pur.branchId,
        warehouseName: pur.branch?.name || '-',
        branchType: pur.branch?.branchType || 'REGULAR',
        supplierInvoiceNo: pur.supplierInvNo,
        addedBy: pur.createdByUid,
        paymentStatus: pur.paymentStatus,
        remarks: pur.remarks || '-'
      });
    }
  }

  for (const mv of inwardMovements) {
    // Only surface unattributed legacy entries cleanly if no supplier filter is applied, or attributed inwards
    const hasSupplier = Boolean(mv.supplierId || mv.supplierName);
    if (!hasSupplier && supplierId && supplierId !== 'ALL') continue;
    if (purchaseId?.trim() && !mv.id.toLowerCase().includes(purchaseId.trim().toLowerCase())) continue;

    const qty = Number(mv.quantityIn || mv.quantity || 0);
    const rate = Number(mv.unitCost || 0);
    const total = Number(new Decimal(qty).mul(rate).toFixed(2));
    rows.push({
      sourceRecordType: 'STOCK_INWARD',
      recordId: mv.id,
      purchaseId: mv.id.slice(0, 12),
      stockInwardRef: mv.sourceRefId || mv.referenceId,
      supplierId: mv.supplierId || null,
      supplierCode: mv.supplier?.supplierCode || (hasSupplier ? 'INWARD' : 'UNATTRIBUTED'),
      supplierName: mv.supplier?.name || mv.supplierName || 'Supplier information unavailable',
      productId: mv.productId,
      productName: mv.product?.name || 'Product',
      sku: mv.product?.sku || '',
      hsnCode: mv.product?.hsnCode || '-',
      quantity: qty,
      purchaseRate: rate,
      gstAmount: 0,
      gstRate: Number(mv.gstRate || 0),
      totalAmount: total,
      purchaseDate: mv.createdAt,
      branchId: mv.branchId,
      warehouseName: mv.branch?.name || '-',
      branchType: mv.branch?.branchType || mv.locationType,
      supplierInvoiceNo: mv.supplierInvoiceNo || '-',
      addedBy: mv.createdByUid,
      paymentStatus: hasSupplier ? 'INWARD_RECORDED' : 'LEGACY_OPENING',
      remarks: mv.reason || '-'
    });
  }

  const q = search?.trim().toLowerCase();
  const filteredRows = q
    ? rows.filter((r) =>
        `${r.supplierName} ${r.supplierCode} ${r.productName} ${r.sku} ${r.supplierInvoiceNo} ${r.warehouseName} ${r.purchaseId}`
          .toLowerCase()
          .includes(q)
      )
    : rows;

  filteredRows.sort((a, b) => new Date(b.purchaseDate) - new Date(a.purchaseDate));

  const totalQuantity = filteredRows.reduce((s, r) => s + r.quantity, 0);
  const totalValue = filteredRows.reduce((s, r) => s + r.totalAmount, 0);

  return {
    summary: {
      recordCount: filteredRows.length,
      totalQuantity: Number(totalQuantity.toFixed(3)),
      totalValue: Number(totalValue.toFixed(2)),
      uniqueSuppliersCount: new Set(filteredRows.map((r) => r.supplierId || r.supplierName)).size
    },
    items: filteredRows
  };
}

export async function getSupplierProfile(req, supplierId) {
  const supplier = await prisma.supplier.findFirst({
    where: { id: supplierId, companyId: req.companyId }
  });
  if (!supplier) throw new AppError('Supplier not found', 404, 'NOT_FOUND');

  const [purchases, inwardMovements] = await Promise.all([
    prisma.purchase.findMany({
      where: { companyId: req.companyId, supplierId, branchId: { in: req.scopedBranchIds }, paymentStatus: { not: 'CANCELLED' } },
      include: {
        branch: { select: { id: true, branchCode: true, branchType: true, name: true } },
        items: { include: { product: { select: { id: true, sku: true, name: true, hsnCode: true, unitSymbol: true } } } }
      },
      orderBy: { purchaseDate: 'desc' }
    }),
    prisma.stockMovement.findMany({
      where: {
        companyId: req.companyId,
        branchId: { in: req.scopedBranchIds },
        referenceType: 'STOCK_INWARD',
        OR: [
          { supplierId },
          { supplierName: { equals: supplier.name, mode: 'insensitive' } }
        ]
      },
      include: {
        branch: { select: { id: true, branchCode: true, branchType: true, name: true } },
        product: { select: { id: true, sku: true, name: true, hsnCode: true, unitSymbol: true } }
      },
      orderBy: { createdAt: 'desc' }
    })
  ]);

  let totalQty = new Decimal(0);
  let totalValue = new Decimal(0);
  let totalPaid = new Decimal(0);
  let balanceDue = new Decimal(0);
  let latestSupplyDate = null;

  const prodMap = new Map();
  const trackProd = (product, qty, amt, txObj) => {
    if (!prodMap.has(product.id)) {
      prodMap.set(product.id, {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        hsnCode: product.hsnCode,
        unitSymbol: product.unitSymbol,
        totalQuantity: 0,
        totalValue: 0,
        transactions: []
      });
    }
    const entry = prodMap.get(product.id);
    entry.totalQuantity = Number(new Decimal(entry.totalQuantity).plus(qty).toFixed(3));
    entry.totalValue = Number(new Decimal(entry.totalValue).plus(amt).toFixed(2));
    entry.transactions.push(txObj);
  };

  for (const pur of purchases) {
    totalValue = totalValue.plus(pur.grandTotal);
    totalPaid = totalPaid.plus(pur.paidAmount);
    balanceDue = balanceDue.plus(pur.balanceDue);
    if (!latestSupplyDate || new Date(pur.purchaseDate) > new Date(latestSupplyDate)) latestSupplyDate = pur.purchaseDate;

    for (const it of pur.items) {
      totalQty = totalQty.plus(it.quantity);
      if (it.product) {
        trackProd(it.product, it.quantity, it.lineTotal, {
          type: 'PURCHASE',
          id: pur.id,
          invoiceNo: pur.supplierInvNo,
          date: pur.purchaseDate,
          branchName: pur.branch?.name,
          quantity: Number(it.quantity),
          rate: Number(it.rate),
          total: Number(it.lineTotal)
        });
      }
    }
  }

  for (const mv of inwardMovements) {
    const q = new Decimal(mv.quantityIn || mv.quantity || 0);
    const val = q.mul(mv.unitCost || 0);
    totalQty = totalQty.plus(q);
    totalValue = totalValue.plus(val);
    if (!latestSupplyDate || new Date(mv.createdAt) > new Date(latestSupplyDate)) latestSupplyDate = mv.createdAt;
    if (mv.product) {
      trackProd(mv.product, q, val, {
        type: 'STOCK_INWARD',
        id: mv.id,
        invoiceNo: mv.supplierInvoiceNo || mv.sourceRefId || '-',
        date: mv.createdAt,
        branchName: mv.branch?.name,
        quantity: Number(q),
        rate: Number(mv.unitCost),
        total: Number(val.toFixed(2))
      });
    }
  }

  return {
    supplier,
    summary: {
      totalPurchaseOrders: purchases.length + inwardMovements.length,
      totalProductsSupplied: prodMap.size,
      totalQuantitySupplied: Number(totalQty.toFixed(3)),
      totalPurchaseValue: Number(totalValue.toFixed(2)),
      totalAmountPaid: Number(totalPaid.toFixed(2)),
      outstandingAmount: Number(balanceDue.plus(supplier.openingBalance || 0).toFixed(2)),
      latestSupplyDate
    },
    productBreakdown: Array.from(prodMap.values()).sort((a, b) => b.totalValue - a.totalValue),
    purchaseHistory: purchases
  };
}

export async function getProductSupplierHistory(req, productId) {
  const product = await prisma.product.findFirst({
    where: { id: productId, companyId: req.companyId },
    include: { category: true }
  });
  if (!product) throw new AppError('Product not found', 404, 'NOT_FOUND');

  const [inventories, purchaseItems, movements] = await Promise.all([
    prisma.branchInventory.findMany({
      where: { companyId: req.companyId, productId, branchId: { in: req.scopedBranchIds } },
      include: { branch: { select: { id: true, name: true, branchCode: true, branchType: true } } }
    }),
    prisma.purchaseItem.findMany({
      where: {
        productId,
        purchase: { companyId: req.companyId, branchId: { in: req.scopedBranchIds }, paymentStatus: { not: 'CANCELLED' } }
      },
      include: {
        purchase: {
          include: {
            supplier: true,
            branch: { select: { id: true, name: true, branchCode: true, branchType: true } }
          }
        }
      },
      orderBy: { purchase: { purchaseDate: 'desc' } }
    }),
    prisma.stockMovement.findMany({
      where: { companyId: req.companyId, branchId: { in: req.scopedBranchIds }, productId },
      include: {
        supplier: true,
        branch: { select: { id: true, name: true, branchCode: true, branchType: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 200
    })
  ]);

  const supplierMap = new Map();
  let attributedSuppliedTotal = 0;

  const recordSup = (key, metaSup, row) => {
    if (!supplierMap.has(key)) {
      supplierMap.set(key, {
        supplierId: metaSup.id || null,
        supplierCode: metaSup.supplierCode || 'UNATTRIBUTED',
        supplierName: metaSup.name || 'Supplier information unavailable',
        totalSuppliedQty: 0,
        totalValue: 0,
        latestDate: row.date,
        records: []
      });
    }
    const bucket = supplierMap.get(key);
    bucket.totalSuppliedQty = Number((bucket.totalSuppliedQty + row.quantity).toFixed(3));
    bucket.totalValue = Number((bucket.totalValue + row.total).toFixed(2));
    if (new Date(row.date) > new Date(bucket.latestDate)) bucket.latestDate = row.date;
    bucket.records.push(row);
  };

  for (const pi of purchaseItems) {
    const sup = pi.purchase.supplier;
    attributedSuppliedTotal += Number(pi.quantity);
    recordSup(sup.id, sup, {
      source: 'PURCHASE',
      purchaseId: pi.purchaseId,
      supplierInvoiceNo: pi.purchase.supplierInvNo,
      date: pi.purchase.purchaseDate,
      branchName: pi.purchase.branch?.name,
      quantity: Number(pi.quantity),
      rate: Number(pi.rate),
      total: Number(pi.lineTotal),
      batchNumber: null
    });
  }

  let unattributedQty = 0;
  for (const mv of movements) {
    const isInwardOrOpening =
      mv.referenceType === 'STOCK_INWARD' ||
      mv.type === 'OPENING' ||
      mv.referenceType === 'OPENING' ||
      mv.sourceType === 'OPENING_STOCK';
    if (!isInwardOrOpening) continue;
    const qty = Number(mv.quantityIn || mv.quantity || 0);
    if (mv.supplierId || mv.supplierName) {
      attributedSuppliedTotal += qty;
      const key = mv.supplierId || `NAME:${mv.supplierName}`;
      recordSup(
        key,
        { id: mv.supplierId, supplierCode: mv.supplier?.supplierCode || 'INWARD', name: mv.supplier?.name || mv.supplierName },
        {
          source: 'STOCK_INWARD',
          purchaseId: mv.id,
          supplierInvoiceNo: mv.supplierInvoiceNo || mv.sourceRefId || '-',
          date: mv.createdAt,
          branchName: mv.branch?.name,
          quantity: qty,
          rate: Number(mv.unitCost),
          total: Number((qty * Number(mv.unitCost)).toFixed(2)),
          batchNumber: mv.batchNumber || null
        }
      );
    } else if (qty > 0) {
      unattributedQty += qty;
    }
  }

  const currentStockTotal = inventories.reduce((s, i) => s + Number(i.quantity), 0);
  if (unattributedQty === 0 && supplierMap.size === 0 && currentStockTotal > 0) {
    unattributedQty = currentStockTotal;
  }

  return {
    product,
    inventories,
    currentStockTotal: Number(currentStockTotal.toFixed(3)),
    attributedSuppliedTotal: Number(attributedSuppliedTotal.toFixed(3)),
    unattributedStockQty: Number(unattributedQty.toFixed(3)),
    unattributedMessage: unattributedQty > 0 ? 'Supplier information unavailable' : null,
    suppliers: Array.from(supplierMap.values()).sort((a, b) => b.totalSuppliedQty - a.totalSuppliedQty),
    movements
  };
}

export async function generateSupplierExcel(req, query = {}) {
  const [company, suppliersList, hist] = await Promise.all([
    prisma.company.findUnique({ where: { id: req.companyId } }),
    prisma.supplier.findMany({
      where: { companyId: req.companyId },
      include: { purchases: { where: { paymentStatus: { not: 'CANCELLED' } }, select: { grandTotal: true, balanceDue: true } } },
      orderBy: { name: 'asc' }
    }),
    getSupplierHistory(req, query)
  ]);

  const reportKind = query.reportKind || 'supplier-history';
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'BillMaster';

  if (reportKind === 'suppliers') {
    const sheet = workbook.addWorksheet('Supplier Directory');
    sheet.addRow([company?.name || 'Company', 'Supplier Directory']).font = { bold: true };
    sheet.addRow(['Code', 'Supplier Name', 'Contact Person', 'Mobile', 'Email', 'GSTIN', 'State', 'Total Purchased', 'Balance Due', 'Status']).font = { bold: true };
    let sumPur = 0;
    let sumDue = 0;
    suppliersList.forEach((s) => {
      const tp = s.purchases.reduce((a, p) => a + Number(p.grandTotal), 0);
      const bd = s.purchases.reduce((a, p) => a + Number(p.balanceDue), 0) + Number(s.openingBalance || 0);
      sumPur += tp;
      sumDue += bd;
      sheet.addRow([s.supplierCode, s.name, s.contactPerson || '-', s.mobile || '-', s.email || '-', s.gstin || '-', s.state, tp, bd, s.isActive ? 'ACTIVE' : 'INACTIVE']);
    });
    sheet.addRow(['', 'TOTAL', '', '', '', '', '', sumPur, sumDue, '']).font = { bold: true };
    sheet.columns.forEach((c) => { c.width = 18; });
  } else {
    const sheet = workbook.addWorksheet('Supplier Supply History');
    sheet.addRow([company?.name || 'Company', `Supplier Supply Report (${reportKind})`]).font = { bold: true };
    sheet.addRow(['Date', 'Supplier', 'Product', 'SKU', 'Invoice #', 'Warehouse/Branch', 'Qty', 'Purchase Rate', 'GST', 'Total', 'Added By']).font = { bold: true };
    hist.items.forEach((r) => {
      sheet.addRow([
        dayjs(r.purchaseDate).format('YYYY-MM-DD'),
        r.supplierName,
        r.productName,
        r.sku,
        r.supplierInvoiceNo,
        r.warehouseName,
        r.quantity,
        r.purchaseRate,
        r.gstAmount,
        r.totalAmount,
        r.addedBy
      ]);
    });
    sheet.addRow(['', 'TOTAL', '', '', '', '', hist.summary.totalQuantity, '', '', hist.summary.totalValue, '']).font = { bold: true };
    sheet.columns.forEach((c) => { c.width = 18; });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return { buffer: Buffer.from(buffer), filename: `easybooks-${reportKind}-${dayjs().format('YYYYMMDD')}.xlsx` };
}

export async function generateSupplierPdf(req, query = {}) {
  const reportKind = query.reportKind || 'supplier-history';
  const [company, branchRow, hist, suppliersList] = await Promise.all([
    prisma.company.findUnique({ where: { id: req.companyId } }),
    query.branchId && query.branchId !== 'ALL' ? prisma.branch.findUnique({ where: { id: query.branchId } }) : null,
    getSupplierHistory(req, query),
    prisma.supplier.findMany({ where: { companyId: req.companyId }, orderBy: { name: 'asc' } })
  ]);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 36, size: 'A4', bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve({ buffer: Buffer.concat(chunks), filename: `easybooks-${reportKind}-${dayjs().format('YYYYMMDD')}.pdf` }));
    doc.on('error', reject);

    doc.fontSize(15).fillColor('#0F1F3D').text(`${company?.name || 'BillMaster'} — ${reportKind.replace(/-/g, ' ').toUpperCase()}`);
    doc.fontSize(8.5).fillColor('#64748B').text(
      `Location: ${branchRow ? branchRow.name : 'All Authorized Warehouses/Branches'} | Range: ${query.dateRange || 'ALL'} | Generated: ${dayjs().format('DD MMM YYYY HH:mm')}`
    );
    doc.moveDown(0.7);

    if (reportKind === 'suppliers') {
      suppliersList.forEach((s, i) => {
        doc.fontSize(8.5).fillColor('#0F172A').text(
          `${i + 1}. [${s.supplierCode}] ${s.name} | Ph: ${s.mobile || '-'} | GSTIN: ${s.gstin || '-'} | State: ${s.state} | ${s.isActive ? 'ACTIVE' : 'INACTIVE'}`
        );
      });
      doc.moveDown(0.5);
      doc.fontSize(9.5).fillColor('#2563EB').text(`Total Registered Suppliers: ${suppliersList.length}`);
    } else {
      hist.items.slice(0, 100).forEach((r, i) => {
        doc.fontSize(8).fillColor('#1E293B').text(
          `${i + 1}. ${dayjs(r.purchaseDate).format('DD/MM/YY')} | ${r.supplierName} | ${r.productName} (${r.sku}) | Qty: ${r.quantity} @ Rs.${r.purchaseRate.toFixed(2)} = Rs.${r.totalAmount.toFixed(2)} | ${r.warehouseName} | Inv: ${r.supplierInvoiceNo}`
        );
      });
      doc.moveDown(0.6);
      doc.fontSize(10).fillColor('#2563EB').text(
        `Total Supply Lines: ${hist.summary.recordCount} | Total Qty: ${hist.summary.totalQuantity} | Total Value: Rs.${hist.summary.totalValue.toFixed(2)}`
      );
    }

    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i += 1) {
      doc.switchToPage(i);
      doc.fontSize(7.5).fillColor('#64748B').text(`Page ${i + 1} of ${range.count}`, 36, doc.page.height - 28, { align: 'right', width: doc.page.width - 72 });
    }

    doc.end();
  });
}
