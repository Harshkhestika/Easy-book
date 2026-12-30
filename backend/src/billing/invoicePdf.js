import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import dayjs from 'dayjs';
import { numberToIndianWords } from './gstEngine.js';

const FONT_CANDIDATES = [
  '/System/Library/Fonts/SFNS.ttf',
  '/System/Library/Fonts/Geneva.ttf',
  '/System/Library/Fonts/Supplemental/Georgia.ttf'
];

let RESOLVED_UNICODE_FONT = null;
for (const candidate of FONT_CANDIDATES) {
  if (!fs.existsSync(candidate)) continue;
  try {
    const probe = new PDFDocument();
    probe.font(candidate);
    if (probe._font?.font?.hasGlyphForCodePoint?.(0x20B9)) {
      RESOLVED_UNICODE_FONT = candidate;
      break;
    }
  } catch {
    // try next system font
  }
}

const CURRENCY = RESOLVED_UNICODE_FONT ? '₹' : 'Rs ';

const PAYMENT_MODE_LABELS = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  BANK_TRANSFER: 'Bank Transfer',
  CHEQUE: 'Cheque',
  CREDIT: 'Credit'
};

function mmToPt(mm) {
  return Math.round((mm * 72) / 25.4);
}

function formatQty(val) {
  const num = Number(val || 0);
  if (Number.isInteger(num)) return String(num);
  return num.toFixed(3).replace(/\.?0+$/, '');
}

export function streamInvoicePdf(res, invoice, format = 'a4', options = {}) {
  const isThermal = format === 'thermal';
  const isPattern = format === 'pattern';
  const { company, branch, customer, items } = invoice;
  const widthMm = options.paperWidth === 58 || options.paperWidth === 80
    ? options.paperWidth
    : (company?.thermalPaperWidth === 58 ? 58 : 80);
  const disposition = options.disposition === 'attachment' ? 'attachment' : 'inline';
  const safeInvNo = invoice.invoiceNo.replace(/\//g, '-');

  if (!isThermal) {
    const doc = new PDFDocument({ size: 'A4', margin: 36 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeInvNo}${isPattern ? '-pattern' : ''}.pdf"`);
    doc.pipe(res);
    if (isPattern) {
      renderPatternA4Pdf(doc, company, branch, customer, invoice, items);
    } else {
      renderA4Pdf(doc, company, branch, customer, invoice, items);
    }
    doc.end();
    return;
  }

  const pageWidth = mmToPt(widthMm);

  // Pass 1: Measure exact dynamic height so receipt fits content without blank tail or page breaks
  const scratchDoc = new PDFDocument({ size: [pageWidth, 4000], margin: 0, autoFirstPage: true });
  const contentBottomY = renderThermalReceiptLayout(scratchDoc, company, branch, customer, invoice, items, widthMm);
  const pageHeight = Math.max(180, Math.ceil(contentBottomY + (widthMm === 58 ? 10 : 12)));

  // Pass 2: Render final single-page thermal roll PDF at exact content height
  const doc = new PDFDocument({ size: [pageWidth, pageHeight], margin: 0, autoFirstPage: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeInvNo}-thermal-${widthMm}mm.pdf"`);
  doc.pipe(res);
  renderThermalReceiptLayout(doc, company, branch, customer, invoice, items, widthMm);
  doc.end();
}

function renderA4Pdf(doc, company, branch, customer, invoice, items) {
  const startX = 36;
  const pageWidth = 523;

  // Company Logo if present
  if (company.logoUrl) {
    const absLogo = path.resolve(process.cwd(), company.logoUrl.replace(/^\//, ''));
    if (fs.existsSync(absLogo)) {
      try {
        doc.image(absLogo, startX, 36, { width: 48, height: 48 });
      } catch {
        // ignore invalid image
      }
    }
  }

  const headerTextX = company.logoUrl ? startX + 58 : startX;
  doc.fontSize(16).fillColor('#0F1F3D').text(company.name, headerTextX, 36);
  doc.fontSize(9).fillColor('#475569')
    .text(`${branch.name} (${branch.branchCode})`, headerTextX, 56)
    .text(`${branch.address}, ${branch.city}, ${branch.state} - ${branch.pinCode}`, headerTextX, 68)
    .text(`GSTIN: ${branch.gstin || company.gstin || 'Unregistered'} | Ph: ${branch.contactNumber}`, headerTextX, 80);

  doc.fontSize(14).fillColor('#2563EB').text('TAX INVOICE', 400, 36, { align: 'right', width: 159 });
  doc.fontSize(9).fillColor('#0F172A')
    .text(`Invoice #: ${invoice.invoiceNo}`, 400, 56, { align: 'right', width: 159 })
    .text(`Date: ${dayjs(invoice.invoiceDate).format('DD MMM YYYY')}`, 400, 69, { align: 'right', width: 159 })
    .text(`Status: ${invoice.status}`, 400, 82, { align: 'right', width: 159 });

  doc.moveTo(startX, 102).lineTo(startX + pageWidth, 102).strokeColor('#CBD5E1').stroke();

  // Customer Details
  doc.fontSize(9).fillColor('#64748B').text('BILL TO:', startX, 112);
  doc.fontSize(10).fillColor('#0F172A').text(customer.name, startX, 125);
  doc.fontSize(9).fillColor('#475569')
    .text(`Mobile: ${customer.mobile || '-'} | GSTIN: ${customer.gstin || 'Consumer / B2C'}`, startX, 139)
    .text(`Place of Supply: ${invoice.placeOfSupply} (${invoice.placeOfSupplyCode})`, startX, 152);

  // Table Header
  let y = 180;
  doc.rect(startX, y, pageWidth, 20).fill('#2563EB');
  doc.fillColor('#FFFFFF').fontSize(8.5);
  doc.text('#', startX + 5, y + 6, { width: 20 });
  doc.text('Item / Description', startX + 25, y + 6, { width: 165 });
  doc.text('HSN', startX + 195, y + 6, { width: 45 });
  doc.text('Qty', startX + 240, y + 6, { width: 45, align: 'right' });
  doc.text('Rate', startX + 290, y + 6, { width: 55, align: 'right' });
  doc.text('Taxable', startX + 350, y + 6, { width: 60, align: 'right' });
  doc.text('GST', startX + 415, y + 6, { width: 45, align: 'right' });
  doc.text('Total', startX + 465, y + 6, { width: 52, align: 'right' });

  y += 24;
  doc.fillColor('#0F172A').fontSize(8.5);
  items.forEach((item, idx) => {
    const gstAmt = (Number(item.cgst) + Number(item.sgst) + Number(item.igst)).toFixed(2);
    doc.text(String(idx + 1), startX + 5, y, { width: 20 });
    doc.text(item.product?.name || 'Item', startX + 25, y, { width: 165 });
    doc.text(item.hsnCode, startX + 195, y, { width: 45 });
    doc.text(`${Number(item.quantity)} ${item.unitSymbol}`, startX + 240, y, { width: 45, align: 'right' });
    doc.text(Number(item.rate).toFixed(2), startX + 290, y, { width: 55, align: 'right' });
    doc.text(Number(item.taxable).toFixed(2), startX + 350, y, { width: 60, align: 'right' });
    doc.text(`${gstAmt} (${Number(item.gstRate)}%)`, startX + 415, y, { width: 45, align: 'right' });
    doc.text(Number(item.lineTotal).toFixed(2), startX + 465, y, { width: 52, align: 'right' });
    y += 20;
    doc.moveTo(startX, y - 4).lineTo(startX + pageWidth, y - 4).strokeColor('#E2E8F0').stroke();
  });

  // Totals & GST Breakup
  y += 10;
  const totalsX = 340;
  doc.fontSize(9).fillColor('#475569');
  doc.text('Taxable Value:', totalsX, y);
  doc.text(`Rs. ${Number(invoice.taxableTotal).toFixed(2)}`, totalsX + 90, y, { align: 'right', width: 120 });
  y += 14;

  if (Number(invoice.cgstTotal) > 0) {
    doc.text('CGST:', totalsX, y);
    doc.text(`Rs. ${Number(invoice.cgstTotal).toFixed(2)}`, totalsX + 90, y, { align: 'right', width: 120 });
    y += 14;
    doc.text('SGST:', totalsX, y);
    doc.text(`Rs. ${Number(invoice.sgstTotal).toFixed(2)}`, totalsX + 90, y, { align: 'right', width: 120 });
    y += 14;
  } else {
    doc.text('IGST:', totalsX, y);
    doc.text(`Rs. ${Number(invoice.igstTotal).toFixed(2)}`, totalsX + 90, y, { align: 'right', width: 120 });
    y += 14;
  }

  doc.text('Round Off:', totalsX, y);
  doc.text(`Rs. ${Number(invoice.roundOff).toFixed(2)}`, totalsX + 90, y, { align: 'right', width: 120 });
  y += 16;

  doc.fontSize(11).fillColor('#0F1F3D');
  doc.text('Grand Total:', totalsX, y);
  doc.text(`Rs. ${Number(invoice.grandTotal).toFixed(2)}`, totalsX + 90, y, { align: 'right', width: 120 });
  y += 22;

  doc.fontSize(9).fillColor('#0F172A').text(`Amount in Words: ${numberToIndianWords(invoice.grandTotal)}`, startX, y);
  y += 16;
  doc.fontSize(8.5).fillColor('#475569')
    .text(`Payment Method: ${invoice.paymentMethod} | Paid: Rs. ${Number(invoice.amountPaid).toFixed(2)} | Balance Due: Rs. ${Number(invoice.balanceDue).toFixed(2)}`, startX, y);

  y += 32;
  doc.text('Terms & Conditions:', startX, y);
  doc.fontSize(8).text('1. Goods once sold will be governed by company return policy. 2. Subject to local jurisdiction.', startX, y + 12);

  doc.fontSize(9).fillColor('#0F1F3D').text(`For ${company.name}`, 400, y + 10, { align: 'right', width: 159 });
  doc.fontSize(8).fillColor('#64748B').text('Authorized Signatory', 400, y + 42, { align: 'right', width: 159 });
}

function renderThermalReceiptLayout(doc, company, branch, customer, invoice, items, widthMm = 80) {
  const is58 = widthMm === 58;
  const pageWidth = mmToPt(widthMm);
  const marginX = is58 ? 7 : 10;
  const contentW = pageWidth - marginX * 2;
  let y = is58 ? 8 : 10;

  const fsShop = is58 ? 9.5 : 11;
  const fsTitle = is58 ? 8 : 9.2;
  const fsBody = is58 ? 6.8 : 8;
  const fsSmall = is58 ? 6.2 : 7;
  const fsTotal = is58 ? 8.5 : 9.8;

  const baseFont = RESOLVED_UNICODE_FONT || 'Helvetica';
  const useFontBoldFallback = !RESOLVED_UNICODE_FONT;

  const applyFont = (size, bold = false) => {
    if (useFontBoldFallback) {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
    } else {
      doc.font(baseFont).fontSize(size);
    }
    doc.fillColor('#000000').strokeColor('#000000');
  };

  const drawText = (str, x, topY, opts = {}, bold = false, size = fsBody) => {
    applyFont(size, bold);
    const strokeOpt = !useFontBoldFallback && bold ? { fill: true, stroke: true } : {};
    if (!useFontBoldFallback && bold) doc.lineWidth(0.26);
    doc.text(str, x, topY, { ...opts, ...strokeOpt });
    return doc.heightOfString(str, opts);
  };

  const drawDottedLine = (topY, x1 = marginX, x2 = marginX + contentW) => {
    doc.save()
      .moveTo(x1, topY)
      .lineTo(x2, topY)
      .dash(1.2, { space: 1.4 })
      .lineWidth(0.55)
      .strokeColor('#000000')
      .stroke()
      .undash()
      .restore();
  };

  // 1. Centered Company Header
  const shopName = (company?.name || 'COMPANY NAME').toUpperCase();
  const h1 = drawText(shopName, marginX, y, { width: contentW, align: 'center' }, true, fsShop);
  y += h1 + 1.5;

  const addrText = branch?.address || company?.address || '';
  if (addrText) {
    const ha = drawText(addrText.toUpperCase(), marginX, y, { width: contentW, align: 'center' }, false, fsBody);
    y += ha + 1;
  }

  const cityStatePin = [branch?.city || company?.city, branch?.state || company?.state]
    .filter(Boolean)
    .join(', ')
    .toUpperCase();
  const pin = branch?.pinCode || company?.pinCode || '';
  if (cityStatePin) {
    const hc = drawText(pin ? `${cityStatePin} - ${pin}` : cityStatePin, marginX, y, { width: contentW, align: 'center' }, false, fsBody);
    y += hc + 1;
  }

  const contactNo = branch?.contactNumber || company?.mobile || '';
  if (contactNo) {
    const hp = drawText(`PH : ${contactNo}`, marginX, y, { width: contentW, align: 'center' }, false, fsBody);
    y += hp + 1;
  }

  const gstin = branch?.gstin || company?.gstin || '';
  if (gstin) {
    const hg = drawText(`GSTIN: ${gstin.toUpperCase()}`, marginX, y, { width: contentW, align: 'center' }, false, fsBody);
    y += hg + 3;
  }

  // Invoice Title (e.g. Retail Invoice)
  const invTitle = company?.thermalInvoiceTitle || 'Retail Invoice';
  const ht = drawText(invTitle, marginX, y, { width: contentW, align: 'center' }, true, fsTitle);
  y += ht + 8;

  // 2. Invoice Information Block
  const formattedDate = dayjs(invoice.invoiceDate).format('DD/MM/YYYY, hh:mm A');
  y += drawText(`Date : ${formattedDate}`, marginX, y, { width: contentW }, false, fsBody) + 5;

  if (company?.thermalShowCustomerDetails !== false && customer?.name) {
    y += drawText(customer.name, marginX, y, { width: contentW }, true, fsBody) + 1.5;
    if (customer.gstin) {
      y += drawText(`Cust GSTIN: ${customer.gstin}`, marginX, y, { width: contentW }, false, fsSmall) + 1.5;
    }
    y += 3;
  }

  y += drawText(`Bill No: ${invoice.invoiceNo}`, marginX, y, { width: contentW }, false, fsBody) + 1.5;
  y += drawText(`Payment Mode: ${PAYMENT_MODE_LABELS[invoice.paymentMethod] || invoice.paymentMethod}`, marginX, y, { width: contentW }, false, fsBody) + 5;

  if (invoice.deliveryRef) {
    y += drawText(`DR Ref : ${invoice.deliveryRef}`, marginX, y, { width: contentW }, false, fsBody) + 5;
  }

  // 3. Product Items Table (Item | Qty | Amt)
  const itemColW = Math.round(contentW * (is58 ? 0.54 : 0.56));
  const qtyColW = Math.round(contentW * 0.16);
  const amtColW = contentW - itemColW - qtyColW;
  const qtyX = marginX + itemColW;
  const amtX = qtyX + qtyColW;

  const hItem = drawText('Item', marginX, y, { width: itemColW }, true, fsBody);
  drawText('Qty', qtyX, y, { width: qtyColW, align: 'center' }, true, fsBody);
  drawText('Amt', amtX, y, { width: amtColW, align: 'right' }, true, fsBody);
  y += hItem + 3;
  drawDottedLine(y);
  y += 4;

  let totalQtySum = 0;
  let subtotalGross = 0;

  (items || []).forEach((item) => {
    const qty = Number(item.quantity || 0);
    const grossPreTax = invoice.isTaxInclusive
      ? Number(item.taxable || 0) + Number(item.discount || 0)
      : Number(item.rate || 0) * qty;
    totalQtySum += qty;
    subtotalGross += grossPreTax;

    const itemName = item.product?.name || 'Item';
    const rowH = drawText(itemName, marginX, y, { width: itemColW - 2 }, false, fsBody);
    drawText(formatQty(qty), qtyX, y, { width: qtyColW, align: 'center' }, false, fsBody);
    drawText(grossPreTax.toFixed(2), amtX, y, { width: amtColW, align: 'right' }, false, fsBody);

    y += Math.max(rowH, fsBody + 2) + 3.5;
    drawDottedLine(y);
    y += 4;
  });

  // Sub Total row
  const hSub = drawText('Sub Total', marginX, y, { width: itemColW }, true, fsBody);
  drawText(formatQty(totalQtySum), qtyX, y, { width: qtyColW, align: 'center' }, false, fsBody);
  drawText(subtotalGross.toFixed(2), amtX, y, { width: amtColW, align: 'right' }, false, fsBody);
  y += hSub + 3.5;
  drawDottedLine(y);
  y += 5;

  // 4. Discount & Dynamic Per-Rate GST Breakdown
  const taxValW = is58 ? 44 : 58;
  const taxLabelX = marginX + Math.round(contentW * (is58 ? 0.14 : 0.24));
  const taxLabelW = pageWidth - marginX - taxLabelX - taxValW - 2;
  const taxValX = pageWidth - marginX - taxValW;

  const discountAmt = Number(invoice.discountTotal || 0);
  if (company?.thermalShowDiscount !== false && discountAmt > 0) {
    const hd = drawText('(-) Discount', taxLabelX, y, { width: taxLabelW, align: 'center' }, true, fsBody);
    drawText(discountAmt.toFixed(2), taxValX, y, { width: taxValW, align: 'right' }, true, fsBody);
    y += hd + 2.5;
  }

  if (company?.thermalShowGstBreakdown !== false) {
    const rateGroups = new Map();
    for (const it of items || []) {
      const rate = Number(it.gstRate || 0);
      const cur = rateGroups.get(rate) || { cgst: 0, sgst: 0, igst: 0 };
      cur.cgst += Number(it.cgst || 0);
      cur.sgst += Number(it.sgst || 0);
      cur.igst += Number(it.igst || 0);
      rateGroups.set(rate, cur);
    }

    const sortedRates = Array.from(rateGroups.entries()).sort((a, b) => b[0] - a[0]);
    let printedSlab = false;

    for (const [rate, sums] of sortedRates) {
      if (sums.cgst > 0 || sums.sgst > 0) {
        printedSlab = true;
        const halfPct = (rate / 2).toFixed(2);
        const h1g = drawText(`CGST @ ${halfPct}%`, taxLabelX, y, { width: taxLabelW, align: 'right' }, false, fsSmall);
        drawText(sums.cgst.toFixed(2), taxValX, y, { width: taxValW, align: 'right' }, false, fsSmall);
        y += h1g + 1.5;

        const h2g = drawText(`SGST @ ${halfPct}%`, taxLabelX, y, { width: taxLabelW, align: 'right' }, false, fsSmall);
        drawText(sums.sgst.toFixed(2), taxValX, y, { width: taxValW, align: 'right' }, false, fsSmall);
        y += h2g + 2;
      } else if (sums.igst > 0) {
        printedSlab = true;
        const hi = drawText(`IGST @ ${rate.toFixed(2)}%`, taxLabelX, y, { width: taxLabelW, align: 'right' }, false, fsSmall);
        drawText(sums.igst.toFixed(2), taxValX, y, { width: taxValW, align: 'right' }, false, fsSmall);
        y += hi + 2;
      }
    }

    if (!printedSlab) {
      if (Number(invoice.cgstTotal) > 0) {
        const hc = drawText('CGST', taxLabelX, y, { width: taxLabelW, align: 'right' }, false, fsSmall);
        drawText(Number(invoice.cgstTotal).toFixed(2), taxValX, y, { width: taxValW, align: 'right' }, false, fsSmall);
        y += hc + 1.5;
        const hs = drawText('SGST', taxLabelX, y, { width: taxLabelW, align: 'right' }, false, fsSmall);
        drawText(Number(invoice.sgstTotal).toFixed(2), taxValX, y, { width: taxValW, align: 'right' }, false, fsSmall);
        y += hs + 2;
      } else if (Number(invoice.igstTotal) > 0) {
        const hi = drawText('IGST', taxLabelX, y, { width: taxLabelW, align: 'right' }, false, fsSmall);
        drawText(Number(invoice.igstTotal).toFixed(2), taxValX, y, { width: taxValW, align: 'right' }, false, fsSmall);
        y += hi + 2;
      }
    }

    const roundOffVal = Number(invoice.roundOff || 0);
    if (Math.abs(roundOffVal) >= 0.01) {
      const hr = drawText('Round Off', taxLabelX, y, { width: taxLabelW, align: 'right' }, false, fsSmall);
      drawText(`${roundOffVal > 0 ? '+' : ''}${roundOffVal.toFixed(2)}`, taxValX, y, { width: taxValW, align: 'right' }, false, fsSmall);
      y += hr + 2;
    }
  }

  y += 1.5;
  drawDottedLine(y);
  y += 5;

  // 5. TOTAL Row
  const leftSummaryW = Math.round(contentW * 0.5);
  const rightSummaryW = contentW - leftSummaryW;
  const grandTotalNum = Number(invoice.grandTotal || 0);
  const hTot = drawText('TOTAL', marginX, y, { width: leftSummaryW }, true, fsTotal);
  drawText(`${CURRENCY}${grandTotalNum.toFixed(2)}`, marginX + leftSummaryW, y, { width: rightSummaryW, align: 'right' }, true, fsTotal);
  y += hTot + 4;
  drawDottedLine(y);
  y += 6;

  // 6. Payment Details
  if (company?.thermalShowPaymentDetails !== false) {
    const paidNum = Number(invoice.amountPaid || 0);
    const balNum = Number(invoice.balanceDue || 0);
    const tenderedNum = invoice.cashTendered != null
      ? Number(invoice.cashTendered)
      : (invoice.paymentMethod === 'CASH' && paidNum > 0 ? paidNum : 0);

    if (paidNum > 0) {
      const modeLabel = PAYMENT_MODE_LABELS[invoice.paymentMethod] || invoice.paymentMethod;
      const hp1 = drawText(`${modeLabel} :`, marginX, y, { width: leftSummaryW }, false, fsBody);
      drawText(`${CURRENCY}${paidNum.toFixed(2)}`, marginX + leftSummaryW, y, { width: rightSummaryW, align: 'right' }, false, fsBody);
      y += hp1 + 3.5;
    }

    if (tenderedNum > 0) {
      const hp2 = drawText('Cash tendered:', marginX, y, { width: leftSummaryW }, false, fsBody);
      drawText(`${CURRENCY}${tenderedNum.toFixed(2)}`, marginX + leftSummaryW, y, { width: rightSummaryW, align: 'right' }, false, fsBody);
      y += hp2 + 3.5;

      if (tenderedNum > paidNum + 0.009) {
        const hcng = drawText('Change / Balance:', marginX, y, { width: leftSummaryW }, false, fsBody);
        drawText(`${CURRENCY}${(tenderedNum - paidNum).toFixed(2)}`, marginX + leftSummaryW, y, { width: rightSummaryW, align: 'right' }, false, fsBody);
        y += hcng + 3.5;
      }
    }

    if (balNum > 0 || ['CREDIT'].includes(invoice.paymentMethod) || ['CONFIRMED', 'PARTIALLY_PAID', 'DRAFT'].includes(invoice.status)) {
      const hbal = drawText('Balance Due:', marginX, y, { width: leftSummaryW }, false, fsBody);
      drawText(`${CURRENCY}${balNum.toFixed(2)}`, marginX + leftSummaryW, y, { width: rightSummaryW, align: 'right' }, false, fsBody);
      y += hbal + 2.5;

      const hst = drawText(`Payment Status: ${invoice.status.replace(/_/g, ' ')}`, marginX, y, { width: contentW }, false, fsSmall);
      y += hst + 3;
    }
  }

  // 7. Footer (E & O.E. + optional custom message)
  if (company?.thermalShowFooter !== false) {
    if (company?.thermalFooterMessage) {
      y += 2;
      y += drawText(company.thermalFooterMessage, marginX, y, { width: contentW, align: 'center' }, false, fsSmall) + 2;
    }
    const heo = drawText('E & O.E.', marginX, y, { width: contentW, align: 'right' }, true, fsSmall);
    y += heo;
  }

  return y;
}

function renderPatternA4Pdf(doc, company, branch, customer, invoice, items) {
  const X = 38;
  const W = 519;
  const GREEN_DARK = '#548235';
  const GREEN_TITLE = '#80A873';
  const GREEN_LIGHT = '#C6E0B4';
  const BORDER = '#334155';
  const STRIPE = '#F8FAFC';

  const useFont = RESOLVED_UNICODE_FONT || 'Helvetica';
  const setBody = (size = 8.5, bold = false, color = '#0F172A') => {
    if (!RESOLVED_UNICODE_FONT) {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color);
    } else {
      doc.font(useFont).fontSize(size).fillColor(color).strokeColor(color);
    }
  };
  const drawStr = (str, x, y, opts = {}, size = 8.5, bold = false, color = '#0F172A') => {
    setBody(size, bold, color);
    if (RESOLVED_UNICODE_FONT && bold) {
      doc.lineWidth(0.25);
      doc.text(str, x, y, { ...opts, fill: true, stroke: true });
    } else {
      doc.text(str, x, y, opts);
    }
  };

  // Header Left: Company Info
  let ly = 36;
  drawStr(company?.name || 'Company Name', X, ly, { width: 290 }, 16, true, '#0F172A');
  ly += 22;
  const compAddr = branch?.address || company?.address || '';
  const compCityState = [branch?.city || company?.city, branch?.state || company?.state, branch?.pinCode || company?.pinCode].filter(Boolean).join(', ');
  drawStr(compAddr, X, ly, { width: 280 }, 8.5, false, '#334155');
  ly += 12;
  drawStr(compCityState, X, ly, { width: 280 }, 8.5, false, '#334155');
  ly += 12;
  drawStr(`Phone: ${branch?.contactNumber || company?.mobile || '-'}`, X, ly, { width: 280 }, 8.5, false, '#334155');
  ly += 12;
  drawStr(`GSTIN: ${branch?.gstin || company?.gstin || 'Unregistered'}`, X, ly, { width: 280 }, 8.5, false, '#334155');
  ly += 12;
  if (company?.email) {
    drawStr(`Email: ${company.email}`, X, ly, { width: 280 }, 8.5, false, '#334155');
  }

  // Header Right: Sage-green INVOICE + Boxed Metadata
  drawStr('INVOICE', 370, 34, { width: 187, align: 'right' }, 24, true, GREEN_TITLE);
  const metaRows = [
    ['DATE', dayjs(invoice.invoiceDate).format('DD/MM/YYYY')],
    ['INVOICE #', invoice.invoiceNo],
    ['CUSTOMER ID', customer?.customerCode || '-']
  ];
  let my = 68;
  metaRows.forEach(([label, val]) => {
    drawStr(label, 355, my + 2.5, { width: 85, align: 'right' }, 8, true, '#334155');
    doc.rect(448, my, 109, 14).strokeColor('#94A3B8').lineWidth(0.7).stroke();
    drawStr(val, 450, my + 2.5, { width: 105, align: 'center' }, 8, false, '#0F172A');
    my += 15;
  });

  // BILL TO / SHIP TO Headers
  let y = 136;
  const colW = 210;
  doc.rect(X, y, colW, 16).fill(GREEN_DARK);
  drawStr('BILL TO:', X + 6, y + 4, { width: colW - 10 }, 8.5, true, '#FFFFFF');

  const shipX = X + 255;
  doc.rect(shipX, y, colW, 16).fill(GREEN_DARK);
  drawStr('SHIP TO:', shipX + 6, y + 4, { width: colW - 10 }, 8.5, true, '#FFFFFF');

  y += 20;
  const custAddr = customer?.address || `${invoice.placeOfSupply || ''}`;
  const custPhone = customer?.mobile || '-';
  const custGstin = customer?.gstin ? `GSTIN: ${customer.gstin}` : 'Consumer / B2C';
  [X, shipX].forEach((cx) => {
    let cy = y;
    drawStr(customer?.name || 'Walk-in Customer', cx + 4, cy, { width: colW - 8 }, 8.5, true);
    cy += 12;
    drawStr(custAddr, cx + 4, cy, { width: colW - 8 }, 8, false, '#334155');
    cy += 11;
    drawStr(`Place of Supply: ${invoice.placeOfSupply} (${invoice.placeOfSupplyCode})`, cx + 4, cy, { width: colW - 8 }, 8, false, '#334155');
    cy += 11;
    drawStr(`Phone: ${custPhone}`, cx + 4, cy, { width: colW - 8 }, 8, false, '#334155');
    cy += 11;
    drawStr(custGstin, cx + 4, cy, { width: colW - 8 }, 8, false, '#334155');
  });

  // Logistics Order Bar (6 columns)
  y = 224;
  const logCols = [
    ['SALESPERSON', invoice.createdByUid || '-'],
    ['P.O. #', invoice.deliveryRef || '-'],
    ['SHIP DATE', dayjs(invoice.invoiceDate).format('DD/MM/YYYY')],
    ['SHIP VIA', PAYMENT_MODE_LABELS[invoice.paymentMethod] || invoice.paymentMethod],
    ['F.O.B.', branch?.city || company?.city || '-'],
    ['TERMS', invoice.paymentMethod === 'CREDIT' && invoice.dueDate ? `Due ${dayjs(invoice.dueDate).format('DD/MM/YY')}` : (PAYMENT_MODE_LABELS[invoice.paymentMethod] || 'Immediate')]
  ];
  const logWidths = [82, 74, 72, 76, 80, 135];
  doc.rect(X, y, W, 16).fill(GREEN_DARK);
  let lx = X;
  logCols.forEach(([title], idx) => {
    drawStr(title, lx + 2, y + 4.5, { width: logWidths[idx] - 4, align: 'center' }, 7.5, true, '#FFFFFF');
    lx += logWidths[idx];
  });
  y += 16;
  lx = X;
  logCols.forEach(([, val], idx) => {
    doc.rect(lx, y, logWidths[idx], 16).strokeColor(BORDER).lineWidth(0.6).stroke();
    drawStr(val, lx + 3, y + 4.5, { width: logWidths[idx] - 6, align: 'center' }, 7.5);
    lx += logWidths[idx];
  });

  // Main Itemized Ledger Table (ITEM # | DESCRIPTION | QTY | UNIT PRICE | TOTAL)
  y += 26;
  const tCols = [
    { title: 'ITEM #', w: 78, align: 'center' },
    { title: 'DESCRIPTION', w: 233, align: 'left' },
    { title: 'QTY', w: 48, align: 'center' },
    { title: 'UNIT PRICE', w: 78, align: 'right' },
    { title: 'TOTAL', w: 82, align: 'right' }
  ];
  doc.rect(X, y, W, 16).fill(GREEN_DARK);
  let tx = X;
  tCols.forEach((c) => {
    drawStr(c.title, tx + 4, y + 4.5, { width: c.w - 8, align: 'center' }, 8, true, '#FFFFFF');
    tx += c.w;
  });
  y += 16;

  const rowH = 16;
  const displayRows = Math.max(12, (items || []).length);
  for (let i = 0; i < displayRows; i += 1) {
    const it = (items || [])[i];
    if (i % 2 === 1) {
      doc.rect(X, y, W, rowH).fill(STRIPE);
    }
    doc.rect(X, y, W, rowH).strokeColor('#CBD5E1').lineWidth(0.5).stroke();
    let cx = X;
    tCols.forEach((c, ci) => {
      if (ci > 0) {
        doc.moveTo(cx, y).lineTo(cx, y + rowH).strokeColor(BORDER).lineWidth(0.6).stroke();
      }
      cx += c.w;
    });

    if (it) {
      const preTaxLine = invoice.isTaxInclusive
        ? Number(it.taxable || 0) + Number(it.discount || 0)
        : Number(it.rate || 0) * Number(it.quantity || 0);
      cx = X;
      drawStr(it.product?.sku || it.hsnCode || '-', cx + 4, y + 4.5, { width: tCols[0].w - 8 }, 7.5);
      cx += tCols[0].w;
      drawStr(it.product?.name || 'Item', cx + 5, y + 4.5, { width: tCols[1].w - 10, ellipsis: true, height: 11 }, 7.5);
      cx += tCols[1].w;
      drawStr(formatQty(it.quantity), cx + 3, y + 4.5, { width: tCols[2].w - 6, align: 'center' }, 7.5);
      cx += tCols[2].w;
      drawStr(Number(it.rate || 0).toFixed(2), cx + 4, y + 4.5, { width: tCols[3].w - 8, align: 'right' }, 7.5);
      cx += tCols[3].w;
      drawStr(preTaxLine.toFixed(2), cx + 4, y + 4.5, { width: tCols[4].w - 8, align: 'right' }, 7.5);
    } else {
      const totalColX = X + tCols[0].w + tCols[1].w + tCols[2].w + tCols[3].w;
      drawStr('-', totalColX + 4, y + 4.5, { width: tCols[4].w - 8, align: 'right' }, 7.5, false, '#64748B');
    }
    y += rowH;
  }
  doc.rect(X, y - displayRows * rowH, W, displayRows * rowH).strokeColor(BORDER).lineWidth(0.8).stroke();

  // Bottom Section: Left Comments Box + Right Summary Block
  const bottomY = y + 12;
  doc.rect(X, bottomY, 270, 16).fill('#B4B4B4');
  drawStr('Other Comments or Special Instructions', X + 6, bottomY + 4.5, { width: 258 }, 8, true, '#0F172A');
  doc.rect(X, bottomY + 16, 270, 74).strokeColor('#94A3B8').lineWidth(0.7).stroke();
  const commentText = invoice.notes || `1. Payment Status: ${invoice.status.replace(/_/g, ' ')} (Paid: ${CURRENCY}${Number(invoice.amountPaid).toFixed(2)}, Due: ${CURRENCY}${Number(invoice.balanceDue).toFixed(2)})\n2. Please include invoice # ${invoice.invoiceNo} on your remittance.`;
  drawStr(commentText, X + 8, bottomY + 23, { width: 254 }, 7.8, false, '#1E293B');

  // Right Totals Breakdown
  const taxableSum = Number(invoice.taxableTotal || 0);
  const discountSum = Number(invoice.discountTotal || 0);
  const subtotalPreDisc = taxableSum + discountSum;
  const totalTax = Number(invoice.cgstTotal || 0) + Number(invoice.sgstTotal || 0) + Number(invoice.igstTotal || 0);
  const effRate = taxableSum > 0 ? ((totalTax / taxableSum) * 100).toFixed(2) : '0.00';
  const roundOffVal = Number(invoice.roundOff || 0);

  const sumRows = [
    ['SUBTOTAL', subtotalPreDisc.toFixed(2), false],
    ['DISCOUNT', discountSum > 0 ? `-${discountSum.toFixed(2)}` : '-', true],
    ['TAX RATE', `${effRate}%`, true],
    ['TAX (GST)', totalTax.toFixed(2), false],
    ['OTHER / ROUND OFF', Math.abs(roundOffVal) >= 0.01 ? roundOffVal.toFixed(2) : '-', true]
  ];
  let sy = bottomY;
  const sumLabelX = 365;
  const sumBoxX = 468;
  const sumBoxW = 89;
  sumRows.forEach(([label, val, boxed]) => {
    drawStr(label, sumLabelX, sy + 2.5, { width: 96, align: 'left' }, 7.5, false, '#0F172A');
    if (boxed) {
      doc.rect(sumBoxX, sy, sumBoxW, 14).strokeColor('#CBD5E1').lineWidth(0.6).stroke();
    }
    drawStr(val, sumBoxX + 4, sy + 2.5, { width: sumBoxW - 8, align: 'right' }, 8);
    sy += 15;
  });

  // Highlighted Green TOTAL row
  drawStr('TOTAL', sumLabelX, sy + 4, { width: 96 }, 8.5, true);
  doc.rect(sumBoxX, sy, sumBoxW, 18).fill(GREEN_LIGHT);
  drawStr(`${CURRENCY}${Number(invoice.grandTotal || 0).toFixed(2)}`, sumBoxX + 4, sy + 4.5, { width: sumBoxW - 8, align: 'right' }, 9, true);

  sy += 28;
  drawStr('Make all checks / payments payable to', 360, sy, { width: 195, align: 'center' }, 7.5);
  drawStr(company?.name || 'Company Name', 360, sy + 11, { width: 195, align: 'center' }, 8, true);

  // Centered Footer
  const footerY = Math.max(sy + 34, bottomY + 118);
  drawStr('If you have any questions about this invoice, please contact', X, footerY, { width: W, align: 'center' }, 8, false, '#334155');
  drawStr(`${branch?.contactNumber || company?.mobile || ''}  |  ${company?.email || ''}`, X, footerY + 11, { width: W, align: 'center' }, 8, false, '#334155');
  drawStr('Thank You For Your Business!', X, footerY + 25, { width: W, align: 'center' }, 10, true, '#0F172A');
}
