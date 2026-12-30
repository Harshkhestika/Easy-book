import fs from 'fs';
import PDFDocument from 'pdfkit';
import dayjs from 'dayjs';
import { numberToIndianWords } from '../../billing/gstEngine.js';
import { sanitizePdfText } from '../pro/proExportHelper.js';
import { resolveQbAssetPath } from './quickBillingAuth.js';

function mmToPt(mm) {
  return Math.round((mm * 72) / 25.4);
}

function fmtNum(val) {
  const n = Number(val || 0);
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtMoney(val, currency = 'INR') {
  const num = Number(val || 0);
  const sym = currency === 'INR' ? 'Rs. ' : `${currency} `;
  return `${sym}${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtQty(val) {
  const n = Number(val || 0);
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(3).replace(/\.?0+$/, '');
}

function docTitleForType(invoiceType, invoiceStatus) {
  if (invoiceStatus === 'DRAFT') {
    if (invoiceType === 'DELIVERY_CHALLAN') return 'DRAFT DELIVERY CHALLAN (NOT ISSUED)';
    if (invoiceType === 'CREDIT_NOTE') return 'DRAFT CREDIT NOTE (NOT ISSUED)';
    return 'DRAFT INVOICE (NOT ISSUED)';
  }
  if (invoiceType === 'BILL_OF_SUPPLY') return 'Bill of Supply';
  if (invoiceType === 'ESTIMATE') return 'Estimate / Quotation';
  if (invoiceType === 'PROFORMA') return 'Proforma Invoice';
  if (invoiceType === 'DELIVERY_CHALLAN') return 'Delivery Challan';
  if (invoiceType === 'CREDIT_NOTE') return 'Credit Note';
  return 'Tax Invoice';
}

function drawCellBox(doc, x, y, w, h, { fillColor = null, strokeColor = '#334155', lineWidth = 0.6 } = {}) {
  if (fillColor) {
    doc.rect(x, y, w, h).fillColor(fillColor).fill();
  }
  doc.rect(x, y, w, h).lineWidth(lineWidth).strokeColor(strokeColor).stroke();
}

function drawCancelledWatermark(doc) {
  const cx = doc.page.width / 2;
  const cy = doc.page.height / 2;
  doc.save();
  doc.translate(cx, cy);
  doc.rotate(-32);
  doc.fillColor('#DC2626').fillOpacity(0.18).font('Helvetica-Bold').fontSize(62).text(
    'CANCELLED',
    -240,
    -30,
    { width: 480, align: 'center', lineBreak: false }
  );
  doc.restore();
  doc.fillOpacity(1);
}

function renderReferenceGstInvoice(doc, invoice, { orientation = 'LANDSCAPE', copyType = 'ORIGINAL', compact = false } = {}) {
  const sup = invoice.supplierSnapshotJson || {};
  const cust = invoice.customerSnapshotJson || {};
  const cons = invoice.consigneeSnapshotJson || cust;
  const items = invoice.items || [];
  const margin = compact ? 18 : (orientation === 'LANDSCAPE' ? 22 : 18);
  const pageWidth = doc.page.width - margin * 2;
  const isLandscape = orientation === 'LANDSCAPE' && !compact;
  const currency = invoice.currency || 'INR';
  const activeCopy = String(copyType || invoice.copyType || 'ORIGINAL').toUpperCase();

  let y = margin;

  // ==========================================================================
  // A. TOP HEADER GRID: Logo (left) | Business Info (center) | Copy Type (right)
  // ==========================================================================
  const logoW = isLandscape ? 110 : 82;
  const copyW = isLandscape ? 155 : 122;
  const centerW = pageWidth - logoW - copyW;
  const hdrH = 66;

  drawCellBox(doc, margin, y, logoW, hdrH);
  drawCellBox(doc, margin + logoW, y, centerW, hdrH);
  drawCellBox(doc, margin + logoW + centerW, y, copyW, hdrH);

  const logoAbs = sup.logoKey ? resolveQbAssetPath(sup.logoKey) : null;
  if (logoAbs && fs.existsSync(logoAbs)) {
    try {
      doc.image(logoAbs, margin + (logoW - 54) / 2, y + 6, { fit: [54, 54], align: 'center', valign: 'center' });
    } catch {
      doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(8).text('Company Logo', margin + 4, y + 26, { width: logoW - 8, align: 'center' });
    }
  } else {
    doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(8).text('Company\nLogo', margin + 4, y + 22, { width: logoW - 8, align: 'center' });
  }

  // Center business info
  const centerX = margin + logoW + 6;
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(12.5).text(
    sanitizePdfText(String(sup.businessName || 'BUSINESS NAME').toUpperCase()),
    centerX,
    y + 6,
    { width: centerW - 12, align: 'center' }
  );
  doc.font('Helvetica').fontSize(8).fillColor('#1E293B');
  const addrStr = [sup.address, sup.city, sup.state ? `${sup.state}` : '', sup.pinCode ? `PIN: ${sup.pinCode}` : ''].filter(Boolean).join(', ');
  if (addrStr) {
    doc.text(sanitizePdfText(addrStr), centerX, doc.y + 1, { width: centerW - 12, align: 'center' });
  }
  if (sup.mobile || sup.email) {
    doc.text(sanitizePdfText([sup.mobile ? `Tel: ${sup.mobile}` : '', sup.email ? `Email: ${sup.email}` : ''].filter(Boolean).join('  |  ')), centerX, doc.y + 1, { width: centerW - 12, align: 'center' });
  }
  doc.font('Helvetica-Bold').fontSize(8.2).text(
    sanitizePdfText(sup.gstin ? `GSTIN: ${sup.gstin}` : `GST Status: ${sup.gstStatus || 'UNREGISTERED'}`),
    centerX,
    doc.y + 1,
    { width: centerW - 12, align: 'center' }
  );

  // Right Copy Type 4-row grid
  const copyRows = [
    { key: 'ORIGINAL', label: 'Original for Recipient' },
    { key: 'DUPLICATE', label: 'Duplicate for Transporter' },
    { key: 'TRIPLICATE', label: 'Triplicate for Supplier' },
    { key: 'EXTRA', label: 'Extra Copy' }
  ];
  const copyRowH = hdrH / 4;
  const copyTickW = 18;
  copyRows.forEach((cr, idx) => {
    const cy = y + idx * copyRowH;
    const isSelected = activeCopy === cr.key;
    drawCellBox(doc, margin + logoW + centerW, cy, copyW - copyTickW, copyRowH, { lineWidth: 0.4 });
    drawCellBox(doc, margin + logoW + centerW + copyW - copyTickW, cy, copyTickW, copyRowH, {
      fillColor: isSelected ? '#0F172A' : '#FFFFFF',
      lineWidth: 0.4
    });
    doc.fillColor('#0F172A').font(isSelected ? 'Helvetica-Bold' : 'Helvetica').fontSize(isLandscape ? 7.2 : 6.4).text(
      cr.label,
      margin + logoW + centerW + 4,
      cy + 4.5,
      { width: copyW - copyTickW - 6, align: 'center', lineBreak: false, ellipsis: true }
    );
  });
  y += hdrH;

  // ==========================================================================
  // B. TAX INVOICE HEADING + RULE 7 SUBHEADING
  // ==========================================================================
  drawCellBox(doc, margin, y, pageWidth, 24, { fillColor: '#E2E8F0' });
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(13).text(
    sanitizePdfText(docTitleForType(invoice.invoiceType, invoice.invoiceStatus)),
    margin,
    y + 5,
    { width: pageWidth, align: 'center', lineBreak: false }
  );
  y += 24;

  drawCellBox(doc, margin, y, pageWidth, 14, { fillColor: '#F1F5F9' });
  doc.fillColor('#1E293B').font('Helvetica-Bold').fontSize(7.5).text(
    invoice.invoiceType === 'TAX_INVOICE'
      ? '(See rule 7, for a tax invoice referred to in section 31)'
      : `(${invoice.invoiceType.replace(/_/g, ' ')} — Issue Record)`,
    margin,
    y + 3.5,
    { width: pageWidth, align: 'center', lineBreak: false }
  );
  y += 14;

  // ==========================================================================
  // C. INVOICE INFORMATION TWO-COLUMN TABLE
  // ==========================================================================
  const halfW = pageWidth / 2;
  const infoRowH = 14;
  const infoRows = [
    [
      `${invoice.invoiceType === 'DELIVERY_CHALLAN' ? 'Challan No' : invoice.invoiceType === 'CREDIT_NOTE' ? 'Credit Note No' : 'Invoice No'}: ${invoice.invoiceNo}`,
      `Transport Mode: ${invoice.transportMode || '-'}`
    ],
    [
      `Date: ${dayjs(invoice.invoiceDate).format('DD/MM/YYYY')}${invoice.dueDate ? `   |   Due: ${dayjs(invoice.dueDate).format('DD/MM/YYYY')}` : ''}`,
      `Vehicle Number: ${invoice.vehicleNumber || '-'}`
    ],
    [
      invoice.invoiceType === 'DELIVERY_CHALLAN'
        ? `Challan Type: ${invoice.challanType || 'Goods Dispatch'}`
        : `Reverse Charge (Y/N): ${invoice.reverseCharge ? 'Yes' : 'No'}`,
      invoice.referenceNo
        ? `Reference #: ${invoice.referenceNo}`
        : `Date of Supply: ${invoice.supplyDate ? dayjs(invoice.supplyDate).format('DD/MM/YYYY') : dayjs(invoice.invoiceDate).format('DD/MM/YYYY')}`
    ],
    [
      `State: ${sup.state || '-'}        Code: ${sup.stateCode || '-'}`,
      `Place of Supply: ${invoice.placeOfSupply || '-'} (${invoice.placeOfSupplyCode || '-'})`
    ]
  ];

  infoRows.forEach(([lTxt, rTxt]) => {
    drawCellBox(doc, margin, y, halfW, infoRowH, { lineWidth: 0.5 });
    drawCellBox(doc, margin + halfW, y, halfW, infoRowH, { lineWidth: 0.5 });
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(7.5);
    doc.text(sanitizePdfText(lTxt), margin + 5, y + 3.5, { width: halfW - 10, lineBreak: false, ellipsis: true });
    doc.text(sanitizePdfText(rTxt), margin + halfW + 5, y + 3.5, { width: halfW - 10, lineBreak: false, ellipsis: true });
    y += infoRowH;
  });

  // ==========================================================================
  // D. BUYER (BILLED TO) & CONSIGNEE (SHIPPED TO) SIDE-BY-SIDE
  // ==========================================================================
  drawCellBox(doc, margin, y, halfW, 15, { fillColor: '#E2E8F0', lineWidth: 0.5 });
  drawCellBox(doc, margin + halfW, y, halfW, 15, { fillColor: '#E2E8F0', lineWidth: 0.5 });
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8);
  doc.text('Detail of Receiver (Billed To)', margin + 4, y + 4, { width: halfW - 8, align: 'center', lineBreak: false });
  doc.text('Detail of Consignee (Shipped To)', margin + halfW + 4, y + 4, { width: halfW - 8, align: 'center', lineBreak: false });
  y += 15;

  const billAddr = [cust.billingAddress, cust.city, cust.pinCode].filter(Boolean).join(', ');
  const shipAddr = [cons.shippingAddress || cust.shippingAddress || billAddr, cons.city || '', cons.pinCode || ''].filter(Boolean).join(', ');

  const buyerLines = [
    [`Name: ${cust.name || 'Walk-in Customer'}`, `Name: ${cons.name || cust.name || 'Walk-in Customer'}`],
    [`Address: ${billAddr || '-'}${cust.mobile ? `  |  Mob: ${cust.mobile}` : ''}`, `Address: ${shipAddr || '-'}`],
    [`GSTIN: ${cust.gstin || 'Unregistered / Consumer'}`, `GSTIN: ${cons.gstin || cust.gstin || 'Unregistered / Consumer'}`],
    [`State: ${cust.state || '-'}        Code: ${cust.stateCode || '-'}`, `State: ${cons.state || cust.state || '-'}        Code: ${cons.stateCode || cust.stateCode || '-'}`]
  ];
  buyerLines.forEach(([lTxt, rTxt]) => {
    drawCellBox(doc, margin, y, halfW, 14, { lineWidth: 0.5 });
    drawCellBox(doc, margin + halfW, y, halfW, 14, { lineWidth: 0.5 });
    doc.fillColor('#1E293B').font('Helvetica').fontSize(7.5);
    doc.text(sanitizePdfText(lTxt), margin + 5, y + 3.5, { width: halfW - 10, lineBreak: false, ellipsis: true });
    doc.text(sanitizePdfText(rTxt), margin + halfW + 5, y + 3.5, { width: halfW - 10, lineBreak: false, ellipsis: true });
    y += 14;
  });

  // ==========================================================================
  // E. 16-COLUMN PRODUCT TABLE WITH GROUPED CGST / SGST / IGST HEADERS
  // ==========================================================================
  // Exact proportional widths summing cleanly to pageWidth
  const rawWidths = isLandscape
    ? [26, 145, 46, 36, 38, 48, 52, 45, 56, 34, 48, 34, 48, 34, 48, 59] // sums to 797
    : [20, 87, 34, 26, 26, 34, 38, 32, 42, 24, 34, 24, 34, 24, 34, 46]; // sums to 559
  const rawSum = rawWidths.reduce((a, b) => a + b, 0);
  const colW = rawWidths.map((w) => (w / rawSum) * pageWidth);
  const colX = [];
  let cx = margin;
  for (const w of colW) { colX.push(cx); cx += w; }
  const fontBase = isLandscape ? 7.3 : 6.2;

  const draw16ColHeader = (yPos) => {
    const topH = 14;
    const subH = 12;
    const fullH = topH + subH;
    const singleCols = [
      { idx: 0, label: 'S. No.' },
      { idx: 1, label: 'Product Description' },
      { idx: 2, label: 'HSN Code' },
      { idx: 3, label: 'UOM' },
      { idx: 4, label: 'Qty' },
      { idx: 5, label: 'Rate' },
      { idx: 6, label: 'Amount' },
      { idx: 7, label: 'Discount' },
      { idx: 8, label: 'Taxable Value' },
      { idx: 15, label: 'Total' }
    ];

    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(fontBase);
    for (const sc of singleCols) {
      drawCellBox(doc, colX[sc.idx], yPos, colW[sc.idx], fullH, { fillColor: '#E2E8F0', lineWidth: 0.5 });
      doc.fillColor('#0F172A').text(sc.label, colX[sc.idx] + 2, yPos + 7, { width: colW[sc.idx] - 4, align: 'center' });
    }

    const groups = [
      { startIdx: 9, label: 'CGST' },
      { startIdx: 11, label: 'SGST' },
      { startIdx: 13, label: 'IGST' }
    ];
    for (const g of groups) {
      const gw = colW[g.startIdx] + colW[g.startIdx + 1];
      drawCellBox(doc, colX[g.startIdx], yPos, gw, topH, { fillColor: '#E2E8F0', lineWidth: 0.5 });
      doc.fillColor('#0F172A').text(g.label, colX[g.startIdx] + 2, yPos + 3.5, { width: gw - 4, align: 'center', lineBreak: false });

      drawCellBox(doc, colX[g.startIdx], yPos + topH, colW[g.startIdx], subH, { fillColor: '#F1F5F9', lineWidth: 0.5 });
      doc.fillColor('#0F172A').text('Rate', colX[g.startIdx] + 1, yPos + topH + 3, { width: colW[g.startIdx] - 2, align: 'center', lineBreak: false });

      drawCellBox(doc, colX[g.startIdx + 1], yPos + topH, colW[g.startIdx + 1], subH, { fillColor: '#F1F5F9', lineWidth: 0.5 });
      doc.fillColor('#0F172A').text('Amount', colX[g.startIdx + 1] + 1, yPos + topH + 3, { width: colW[g.startIdx + 1] - 2, align: 'center', lineBreak: false });
    }
    return yPos + fullH;
  };

  y = draw16ColHeader(y);
  const bottomLimit = doc.page.height - 165;

  let totalQty = 0;
  items.forEach((it, idx) => {
    totalQty += Number(it.quantity || 0);
    const desc = sanitizePdfText(it.productName || 'Item');
    doc.font('Helvetica').fontSize(fontBase);
    const descH = doc.heightOfString(desc, { width: colW[1] - 5 });
    const rowH = Math.max(15, descH + 6);

    if (y + rowH > doc.page.height - 40) {
      doc.addPage();
      if (invoice.invoiceStatus === 'CANCELLED') drawCancelledWatermark(doc);
      y = draw16ColHeader(margin);
    }

    const totalDisc = Number(it.discountAmount || 0) + Number(it.allocatedInvDiscount || 0);
    const cgstR = Number(it.cgstRate || 0);
    const sgstR = Number(it.sgstRate || 0);
    const igstR = Number(it.igstRate || 0);

    const vals = [
      String(idx + 1),
      desc,
      sanitizePdfText(it.hsnSac || '-'),
      sanitizePdfText(it.unit || 'PCS'),
      fmtQty(it.quantity),
      fmtNum(it.unitPrice),
      fmtNum(it.grossAmount),
      totalDisc > 0 ? fmtNum(totalDisc) : '-',
      fmtNum(it.taxableAmount),
      cgstR > 0 ? `${cgstR}%` : '',
      Number(it.cgstAmount || 0) > 0 ? fmtNum(it.cgstAmount) : '',
      sgstR > 0 ? `${sgstR}%` : '',
      Number(it.sgstAmount || 0) > 0 ? fmtNum(it.sgstAmount) : '',
      igstR > 0 ? `${igstR}%` : '',
      Number(it.igstAmount || 0) > 0 ? fmtNum(it.igstAmount) : '',
      fmtNum(it.lineTotal)
    ];

    vals.forEach((v, ci) => {
      drawCellBox(doc, colX[ci], y, colW[ci], rowH, { fillColor: idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF', lineWidth: 0.45 });
      const align = ci === 1 ? 'left' : (ci === 0 || ci === 2 || ci === 3) ? 'center' : 'right';
      doc.fillColor('#0F172A').font(ci === 15 ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontBase).text(
        v,
        colX[ci] + 2.5,
        y + 3,
        { width: colW[ci] - 5, align }
      );
    });
    y += rowH;
  });

  // ==========================================================================
  // F. ADDITIONAL CHARGES ROWS (Freight, Insurance, Packing & Forwarding, etc.)
  // ==========================================================================
  const extraRows = [
    { label: 'Freight Charges', val: Number(invoice.freightCharge || 0) },
    { label: 'Insurance Charges', val: Number(invoice.insuranceCharge || 0) },
    { label: 'Packing and Forwarding Charges', val: Number(invoice.packingForwardingCharge || 0) },
    { label: 'Delivery / Transportation Charges', val: Number(invoice.deliveryCharge || 0) + Number(invoice.transportCharge || 0) },
    { label: 'Other Charges', val: Number(invoice.packagingCharge || 0) + Number(invoice.otherCharge || 0) }
  ];
  const visibleExtraRows = extraRows.filter((r, i) => r.val > 0 || i < 3); // Always show top 3 rows like reference template

  const mergedLabelW = colW[0] + colW[1] + colW[2] + colW[3] + colW[4] + colW[5];
  const addTaxRate = Number(invoice.additionalChargesTaxRate || 0);
  const chargesTaxableSum = Number(invoice.otherChargesTotal || 0);
  const chargesTaxSum = Number(invoice.additionalChargesTaxTotal || 0);

  for (const er of visibleExtraRows) {
    if (y + 14 > doc.page.height - 40) {
      doc.addPage();
      if (invoice.invoiceStatus === 'CANCELLED') drawCancelledWatermark(doc);
      y = draw16ColHeader(margin);
    }
    drawCellBox(doc, colX[0], y, mergedLabelW, 14, { fillColor: '#F1F5F9', lineWidth: 0.45 });
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(fontBase).text(er.label, colX[0] + 5, y + 3.5, { width: mergedLabelW - 8, align: 'left', lineBreak: false });

    const rowTax = chargesTaxableSum > 0 && chargesTaxSum > 0 ? (er.val / chargesTaxableSum) * chargesTaxSum : 0;
    const cAmt = invoice.isIntraState ? rowTax / 2 : 0;
    const sAmt = invoice.isIntraState ? rowTax / 2 : 0;
    const iAmt = !invoice.isIntraState ? rowTax : 0;

    for (let ci = 6; ci <= 15; ci += 1) {
      drawCellBox(doc, colX[ci], y, colW[ci], 14, { fillColor: '#FFFFFF', lineWidth: 0.45 });
      let cellTxt = '';
      if (ci === 6) cellTxt = er.val > 0 ? fmtNum(er.val) : '0.00';
      else if (ci === 8) cellTxt = er.val > 0 ? fmtNum(er.val) : '0.00';
      else if (ci === 9 && invoice.isIntraState && addTaxRate > 0 && er.val > 0) cellTxt = `${addTaxRate / 2}%`;
      else if (ci === 10 && cAmt > 0) cellTxt = fmtNum(cAmt);
      else if (ci === 11 && invoice.isIntraState && addTaxRate > 0 && er.val > 0) cellTxt = `${addTaxRate / 2}%`;
      else if (ci === 12 && sAmt > 0) cellTxt = fmtNum(sAmt);
      else if (ci === 13 && !invoice.isIntraState && addTaxRate > 0 && er.val > 0) cellTxt = `${addTaxRate}%`;
      else if (ci === 14 && iAmt > 0) cellTxt = fmtNum(iAmt);
      else if (ci === 15) cellTxt = fmtNum(er.val + rowTax);

      if (cellTxt) {
        doc.fillColor('#0F172A').font('Helvetica').fontSize(fontBase).text(cellTxt, colX[ci] + 2, y + 3.5, { width: colW[ci] - 4, align: 'right', lineBreak: false });
      }
    }
    y += 14;
  }

  // ==========================================================================
  // G. HIGHLIGHTED TOTAL ROW
  // ==========================================================================
  if (y + 18 > bottomLimit) {
    doc.addPage();
    if (invoice.invoiceStatus === 'CANCELLED') drawCancelledWatermark(doc);
    y = margin;
  }
  const totalLabelW = colW[0] + colW[1] + colW[2] + colW[3];
  drawCellBox(doc, colX[0], y, totalLabelW, 18, { fillColor: '#E2E8F0', lineWidth: 0.6 });
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(fontBase + 1).text('Total', colX[0] + 4, y + 4.5, { width: totalLabelW - 8, align: 'center', lineBreak: false });

  const totalCells = {
    4: fmtQty(totalQty),
    5: '',
    6: fmtNum(Number(invoice.subtotalGross || 0) + Number(invoice.otherChargesTotal || 0)),
    7: fmtNum(invoice.totalDiscount || 0),
    8: fmtNum(Number(invoice.taxableTotal || 0) + Number(invoice.otherChargesTotal || 0)),
    9: '',
    10: fmtNum(invoice.cgstTotal || 0),
    11: '',
    12: fmtNum(invoice.sgstTotal || 0),
    13: '',
    14: fmtNum(invoice.igstTotal || 0),
    15: fmtNum(invoice.grandTotal || 0)
  };
  for (let ci = 4; ci <= 15; ci += 1) {
    drawCellBox(doc, colX[ci], y, colW[ci], 18, { fillColor: '#E2E8F0', lineWidth: 0.6 });
    if (totalCells[ci]) {
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(fontBase).text(
        totalCells[ci],
        colX[ci] + 2,
        y + 4.5,
        { width: colW[ci] - 4, align: 'right', lineBreak: false }
      );
    }
  }
  y += 18;

  // Check if enough vertical space remains for Summary + Bank + Signature (~175pt)
  if (y + 175 > doc.page.height - 20) {
    doc.addPage();
    if (invoice.invoiceStatus === 'CANCELLED') drawCancelledWatermark(doc);
    y = margin;
  }

  // ==========================================================================
  // H. TAX AND AMOUNT SUMMARY TWO-COLUMN SECTION
  // ==========================================================================
  const sumLeftW = colW.slice(0, 9).reduce((a, b) => a + b, 0);
  const sumRightW = pageWidth - sumLeftW;
  const sumRows = [
    ['Total Amount Before Tax', fmtMoney(Number(invoice.taxableTotal || 0) + Number(invoice.otherChargesTotal || 0), currency)],
    ['Add: CGST', Number(invoice.cgstTotal || 0) > 0 ? fmtMoney(invoice.cgstTotal, currency) : '-'],
    ['Add: SGST', Number(invoice.sgstTotal || 0) > 0 ? fmtMoney(invoice.sgstTotal, currency) : '-'],
    ['Add: IGST', Number(invoice.igstTotal || 0) > 0 ? fmtMoney(invoice.igstTotal, currency) : '-'],
    ['Total Tax Amount', fmtMoney(invoice.taxTotal, currency)],
    Number(invoice.adjustmentAmount || 0) !== 0
      ? ['Adjustment', fmtMoney(invoice.adjustmentAmount, currency)]
      : ['Round Off', fmtMoney(invoice.roundOff, currency)],
    ['Total Amount After Tax (Grand Total)', fmtMoney(invoice.grandTotal, currency)],
    ['GST on Reverse Charge', invoice.reverseCharge ? fmtMoney(invoice.taxTotal, currency) : fmtMoney(0, currency)]
  ];
  const sumBlockH = sumRows.length * 13;

  // Left: Total Invoice Amount in Words + Paid/Due summary
  drawCellBox(doc, margin, y, sumLeftW, 14, { fillColor: '#E2E8F0', lineWidth: 0.5 });
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(fontBase).text('Total Invoice Amount in Words', margin + 4, y + 3.5, { width: sumLeftW - 8, align: 'center', lineBreak: false });
  drawCellBox(doc, margin, y + 14, sumLeftW, sumBlockH - 14, { fillColor: '#FFFFFF', lineWidth: 0.5 });
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.5).text(
    sanitizePdfText(numberToIndianWords(Number(invoice.grandTotal || 0))),
    margin + 8,
    y + 22,
    { width: sumLeftW - 16 }
  );
  doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(
    sanitizePdfText(`Payment Mode: ${invoice.paymentMethod || '-'}   |   Paid: ${fmtMoney(invoice.paidAmount, currency)}   |   Balance Due: ${fmtMoney(invoice.balanceDue, currency)}`),
    margin + 8,
    y + sumBlockH - 22,
    { width: sumLeftW - 16 }
  );

  // Right: Tax Summary Table
  const rLabelW = sumRightW * 0.62;
  const rValW = sumRightW - rLabelW;
  sumRows.forEach(([lbl, val], ri) => {
    const ry = y + ri * 13;
    const isGrand = ri === 6;
    drawCellBox(doc, margin + sumLeftW, ry, rLabelW, 13, { fillColor: isGrand ? '#E2E8F0' : '#FFFFFF', lineWidth: 0.45 });
    drawCellBox(doc, margin + sumLeftW + rLabelW, ry, rValW, 13, { fillColor: isGrand ? '#E2E8F0' : '#FFFFFF', lineWidth: 0.45 });
    doc.fillColor('#0F172A').font(isGrand || ri === 0 || ri === 4 ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontBase);
    doc.text(lbl, margin + sumLeftW + 4, ry + 3, { width: rLabelW - 8, lineBreak: false });
    doc.text(sanitizePdfText(val), margin + sumLeftW + rLabelW + 2, ry + 3, { width: rValW - 6, align: 'right', lineBreak: false });
  });
  y += sumBlockH;

  // ==========================================================================
  // I. BANK DETAILS & SIGNATURE TWO-COLUMN FOOTER BOXES
  // ==========================================================================
  const bankH = 74;
  drawCellBox(doc, margin, y, sumLeftW, bankH, { lineWidth: 0.5 });
  drawCellBox(doc, margin + sumLeftW, y, sumRightW, bankH, { lineWidth: 0.5 });

  drawCellBox(doc, margin, y, sumLeftW, 13, { fillColor: '#E2E8F0', lineWidth: 0.45 });
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(fontBase).text('Bank Details & Terms and Conditions', margin + 5, y + 3, { width: sumLeftW - 10, lineBreak: false });

  const bank = sup.bankDetails || {};
  doc.font('Helvetica').fontSize(7.4).fillColor('#1E293B');
  doc.text(
    sanitizePdfText([
      `Bank Name: ${bank.bankName || '-'}`,
      `Bank A/C: ${bank.bankAccountNo || '-'}   |   IFSC: ${bank.bankIfsc || '-'}`,
      bank.upiId ? `UPI ID: ${bank.upiId}` : '',
      `Terms & Conditions: ${invoice.termsAndConditions || 'Goods once sold will not be taken back.'}`
    ].filter(Boolean).join('\n')),
    margin + 6,
    y + 16,
    { width: sumLeftW - 12, height: bankH - 18, ellipsis: true }
  );

  // Right: Declaration & Signatory
  doc.fillColor('#475569').font('Helvetica').fontSize(6.8).text(
    'Certified that the particulars given above are true and correct.',
    margin + sumLeftW + 4,
    y + 4,
    { width: sumRightW - 8, align: 'center', lineBreak: false }
  );
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8).text(
    sanitizePdfText(`For ${sup.businessName || 'Business'}`),
    margin + sumLeftW + 4,
    y + 14,
    { width: sumRightW - 8, align: 'center', lineBreak: false }
  );

  const sigAbs = sup.signatureKey ? resolveQbAssetPath(sup.signatureKey) : null;
  if (sigAbs && fs.existsSync(sigAbs)) {
    try {
      doc.image(sigAbs, margin + sumLeftW + (sumRightW - 76) / 2, y + 25, { fit: [76, 28], align: 'center', valign: 'center' });
    } catch { /* ignore */ }
  }
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(7.6).text(
    'Authorised Signatory',
    margin + sumLeftW + 4,
    y + bankH - 13,
    { width: sumRightW - 8, align: 'center', lineBreak: false }
  );
  y += bankH;

  // Footer Registered/Head Office line + page numbers
  const headOffice = sup.headOfficeAddress || [sup.address, sup.city, sup.state, sup.pinCode].filter(Boolean).join(', ');
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    if (invoice.invoiceStatus === 'CANCELLED') {
      drawCancelledWatermark(doc);
    }
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(6.8).fillColor('#475569').text(
      sanitizePdfText(`Regd/Head Office: ${headOffice || '-'}${sup.cinNo ? `   |   CIN: ${sup.cinNo}` : ''}   |   Page ${i + 1} of ${range.count}`),
      margin,
      doc.page.height - 15,
      { align: 'center', width: pageWidth, lineBreak: false }
    );
  }
}

function renderThermal(doc, invoice, widthMm = 80) {
  const sup = invoice.supplierSnapshotJson || {};
  const cust = invoice.customerSnapshotJson || {};
  const items = invoice.items || [];
  const pageWidth = mmToPt(widthMm);
  const mx = widthMm === 58 ? 8 : 11;
  const cw = pageWidth - mx * 2;
  const fsBase = widthMm === 58 ? 7 : 8;
  const fsSmall = widthMm === 58 ? 6.2 : 7;
  let y = 10;

  const dotted = () => {
    doc.moveTo(mx, y).lineTo(mx + cw, y).dash(1.5, { space: 1.5 }).strokeColor('#000000').lineWidth(0.6).stroke().undash();
    y += 5;
  };

  if (invoice.invoiceStatus === 'CANCELLED') {
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(fsBase + 1).text('*** CANCELLED INVOICE ***', mx, y, { width: cw, align: 'center' });
    y = doc.y + 3;
  }

  doc.fillColor('#000000').font('Helvetica-Bold').fontSize(widthMm === 58 ? 9.5 : 11).text(
    sanitizePdfText(String(sup.businessName || 'BUSINESS').toUpperCase()),
    mx,
    y,
    { width: cw, align: 'center' }
  );
  y = doc.y + 1;
  doc.font('Helvetica').fontSize(fsSmall);
  const addr = [sup.address, sup.city, sup.state, sup.pinCode].filter(Boolean).join(', ');
  if (addr) {
    doc.text(sanitizePdfText(addr), mx, y, { width: cw, align: 'center' });
    y = doc.y + 1;
  }
  if (sup.mobile) {
    doc.text(sanitizePdfText(`Ph: ${sup.mobile}`), mx, y, { width: cw, align: 'center' });
    y = doc.y + 1;
  }
  if (sup.gstin) {
    doc.text(sanitizePdfText(`GSTIN: ${sup.gstin}`), mx, y, { width: cw, align: 'center' });
    y = doc.y + 1;
  }
  doc.font('Helvetica-Bold').fontSize(fsBase + 0.5).text(
    sanitizePdfText(docTitleForType(invoice.invoiceType, invoice.invoiceStatus).toUpperCase()),
    mx,
    y + 2,
    { width: cw, align: 'center' }
  );
  y = doc.y + 4;
  dotted();

  doc.font('Helvetica').fontSize(fsBase);
  doc.text(sanitizePdfText(`Bill No: ${invoice.invoiceNo}   Date: ${dayjs(invoice.invoiceDate).format('DD/MM/YY hh:mm A')}`), mx, y, { width: cw });
  y = doc.y + 1;
  if (cust.name) {
    doc.font('Helvetica-Bold').text(sanitizePdfText(`Customer: ${cust.name}${cust.mobile ? ` (${cust.mobile})` : ''}`), mx, y, { width: cw });
    doc.font('Helvetica');
    y = doc.y + 1;
  }
  if (invoice.paymentMethod) {
    doc.text(sanitizePdfText(`Mode: ${invoice.paymentMethod}${invoice.paymentStatus ? `   Status: ${invoice.paymentStatus}` : ''}`), mx, y, { width: cw });
    y = doc.y + 2;
  }
  dotted();

  const qtyW = widthMm === 58 ? 28 : 34;
  const amtW = widthMm === 58 ? 44 : 56;
  const itemW = cw - qtyW - amtW;

  doc.font('Helvetica-Bold').fontSize(fsBase);
  doc.text('Item', mx, y, { width: itemW });
  doc.text('Qty', mx + itemW, y, { width: qtyW, align: 'center' });
  doc.text('Amt', mx + itemW + qtyW, y, { width: amtW, align: 'right' });
  y = doc.y + 3;
  dotted();

  doc.font('Helvetica').fontSize(fsBase);
  for (const it of items) {
    const label = sanitizePdfText(`${it.productName}${Number(it.gstRate) > 0 ? ` (${Number(it.gstRate)}%)` : ''}`);
    const h = doc.heightOfString(label, { width: itemW });
    doc.text(label, mx, y, { width: itemW });
    doc.text(sanitizePdfText(`${fmtQty(it.quantity)}${it.unit}`), mx + itemW, y, { width: qtyW, align: 'center' });
    doc.text(Number(it.lineTotal || 0).toFixed(2), mx + itemW + qtyW, y, { width: amtW, align: 'right' });
    y += Math.max(10, h + 2);
  }
  y += 2;
  dotted();

  const rowLR = (l, r, bold = false) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? fsBase + 1 : fsBase);
    doc.text(sanitizePdfText(l), mx, y, { width: cw * 0.56 });
    doc.text(sanitizePdfText(r), mx + cw * 0.56, y, { width: cw * 0.44, align: 'right' });
    y = Math.max(doc.y, y + 10);
  };

  rowLR('Subtotal', Number(invoice.subtotalGross || 0).toFixed(2));
  if (Number(invoice.totalDiscount || 0) > 0) rowLR('(-) Discount', Number(invoice.totalDiscount).toFixed(2));
  if (Number(invoice.cgstTotal || 0) > 0) {
    rowLR('CGST', Number(invoice.cgstTotal).toFixed(2));
    rowLR('SGST', Number(invoice.sgstTotal).toFixed(2));
  }
  if (Number(invoice.igstTotal || 0) > 0) rowLR('IGST', Number(invoice.igstTotal).toFixed(2));
  if (Number(invoice.otherChargesTotal || 0) > 0) rowLR('Other Charges', Number(invoice.otherChargesTotal).toFixed(2));
  if (Number(invoice.roundOff || 0) !== 0) rowLR('Round Off', Number(invoice.roundOff).toFixed(2));
  dotted();
  rowLR('TOTAL', `Rs ${Number(invoice.grandTotal || 0).toFixed(2)}`, true);
  rowLR('Paid', `Rs ${Number(invoice.paidAmount || 0).toFixed(2)}`);
  if (Number(invoice.balanceDue || 0) > 0) rowLR('Balance Due', `Rs ${Number(invoice.balanceDue).toFixed(2)}`, true);
  y += 3;
  dotted();
  doc.font('Helvetica').fontSize(fsSmall).text(
    sanitizePdfText(`Thank you Visiting ${sup.businessName || 'Our Shop'}`),
    mx,
    y,
    { width: cw, align: 'center' }
  );
  return doc.y + 8;
}

export async function buildQuickBillingPdfBuffer(invoice, layout = 'A4', options = {}) {
  const mode = String(layout || invoice.templateSnapshot || 'A4').toUpperCase();
  if (mode === 'THERMAL_58' || mode === 'THERMAL_80') {
    const widthMm = mode === 'THERMAL_58' ? 58 : 80;
    const pageWidth = mmToPt(widthMm);
    const scratch = new PDFDocument({ size: [pageWidth, 4000], margin: 0, autoFirstPage: true });
    const endY = renderThermal(scratch, invoice, widthMm);
    const height = Math.max(170, Math.ceil(endY + 10));

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: [pageWidth, height], margin: 0, autoFirstPage: true });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      renderThermal(doc, invoice, widthMm);
      doc.end();
    });
  }

  const orientation = String(options.orientation || invoice.pdfOrientation || 'LANDSCAPE').toUpperCase() === 'PORTRAIT'
    ? 'PORTRAIT'
    : 'LANDSCAPE';
  const copyType = String(options.copyType || invoice.copyType || 'ORIGINAL').toUpperCase();

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: orientation === 'LANDSCAPE' && mode !== 'COMPACT' ? 'landscape' : 'portrait',
      margin: mode === 'COMPACT' ? 18 : 22,
      bufferPages: true
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    renderReferenceGstInvoice(doc, invoice, {
      orientation: mode === 'COMPACT' ? 'PORTRAIT' : orientation,
      copyType,
      compact: mode === 'COMPACT'
    });
    doc.end();
  });
}
