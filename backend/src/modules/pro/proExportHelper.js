import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';

export function sanitizePdfText(value) {
  if (value === undefined || value === null) return '';
  return String(value)
    .replace(/\u20B9/g, 'Rs. ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '|')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, ' ');
}

function computeColumnWidths(columns, totalWidth) {
  const weights = columns.map((c) => Math.max(8, Number(c.width) || 18));
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  let widths = weights.map((w) => (w / sum) * totalWidth);

  const minWidth = Math.min(48, totalWidth / Math.max(1, columns.length));
  let deficit = 0;
  let flexibleSum = 0;
  widths = widths.map((w) => {
    if (w < minWidth) {
      deficit += minWidth - w;
      return minWidth;
    }
    flexibleSum += w - minWidth;
    return w;
  });

  if (deficit > 0 && flexibleSum > 0) {
    widths = widths.map((w) => {
      if (w <= minWidth) return w;
      return w - ((w - minWidth) / flexibleSum) * deficit;
    });
  }
  return widths;
}

export async function buildTablePdfBuffer({ title, subtitle, firmName, columns = [], rows = [], footerNote }) {
  return new Promise((resolve, reject) => {
    const totalColWeight = columns.reduce((s, c) => s + (Number(c.width) || 18), 0);
    const landscape = columns.length > 5 || totalColWeight > 105;
    const doc = new PDFDocument({
      size: 'A4',
      layout: landscape ? 'landscape' : 'portrait',
      margin: 28,
      bufferPages: true
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const marginX = 28;
    const pageWidth = doc.page.width - marginX * 2;
    const bottomLimit = doc.page.height - 44;
    const colWidths = computeColumnWidths(columns, pageWidth);
    const colXs = [];
    let accX = marginX;
    for (const w of colWidths) {
      colXs.push(accX);
      accX += w;
    }

    const drawBanner = () => {
      doc.rect(0, 0, doc.page.width, 58).fill('#101827');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(13).text(
        sanitizePdfText(firmName || 'BillMaster Professional'),
        marginX,
        14,
        { width: pageWidth, lineBreak: false, ellipsis: true }
      );
      doc.font('Helvetica').fontSize(8.5).fillColor('#D6B46A').text(
        sanitizePdfText(`${title}${subtitle ? `  |  ${subtitle}` : ''}`),
        marginX,
        34,
        { width: pageWidth, lineBreak: false, ellipsis: true }
      );
    };

    const drawTableHeader = (yPos) => {
      doc.font('Helvetica-Bold').fontSize(7.5);
      let headerH = 22;
      columns.forEach((col, i) => {
        const h = doc.heightOfString(sanitizePdfText(col.label), { width: Math.max(20, colWidths[i] - 8) });
        if (h + 10 > headerH) headerH = h + 10;
      });
      doc.rect(marginX, yPos, pageWidth, headerH).fill('#17243A');
      doc.fillColor('#FFFFFF');
      columns.forEach((col, i) => {
        doc.text(sanitizePdfText(col.label), colXs[i] + 4, yPos + 5, {
          width: Math.max(20, colWidths[i] - 8),
          align: col.align || 'left'
        });
      });
      return yPos + headerH;
    };

    drawBanner();
    let y = drawTableHeader(70);

    if (rows.length === 0) {
      doc.rect(marginX, y, pageWidth, 28).fill('#F8FAFC');
      doc.fillColor('#64748B').font('Helvetica').fontSize(8.5).text(
        'No records match the selected filters.',
        marginX + 8,
        y + 9,
        { width: pageWidth - 16, align: 'center' }
      );
    }

    rows.forEach((r, idx) => {
      doc.font('Helvetica').fontSize(7.5);
      let rowH = 18;
      const cellTexts = columns.map((col, i) => {
        const raw = r[col.key] !== undefined && r[col.key] !== null ? sanitizePdfText(r[col.key]) : '';
        const h = doc.heightOfString(raw || ' ', { width: Math.max(20, colWidths[i] - 8) });
        if (h + 9 > rowH) rowH = Math.min(90, h + 9);
        return raw;
      });

      if (y + rowH > bottomLimit) {
        doc.addPage();
        drawBanner();
        y = drawTableHeader(70);
      }

      if (idx % 2 === 1) {
        doc.rect(marginX, y, pageWidth, rowH).fill('#F8FAFC');
      }
      doc.moveTo(marginX, y + rowH).lineTo(marginX + pageWidth, y + rowH).strokeColor('#E2E8F0').lineWidth(0.5).stroke();

      doc.fillColor('#1E293B').font('Helvetica').fontSize(7.5);
      columns.forEach((col, i) => {
        doc.text(cellTexts[i], colXs[i] + 4, y + 4.5, {
          width: Math.max(20, colWidths[i] - 8),
          height: rowH - 6,
          align: col.align || 'left',
          ellipsis: true
        });
      });

      y += rowH;
    });

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      doc.font('Helvetica').fontSize(7.5).fillColor('#64748B').text(
        sanitizePdfText(`${footerNote || 'CONFIDENTIAL - Generated via BillMaster Professional'}  |  ${new Date().toISOString().slice(0, 10)}  |  Page ${i + 1} of ${range.count}`),
        marginX,
        doc.page.height - 24,
        { align: 'center', width: pageWidth, lineBreak: false }
      );
    }
    doc.end();
  });
}

export async function buildTableXlsxBuffer({ title, subtitle, columns = [], rows = [] }) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(title.replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Export');
  ws.addRow([title]).font = { bold: true, size: 13 };
  if (subtitle) ws.addRow([subtitle]).font = { size: 10, color: { argb: 'FF475569' } };
  ws.addRow([]);

  const hdr = ws.addRow(columns.map((c) => c.label));
  hdr.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  hdr.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF101827' } };

  for (const r of rows) {
    ws.addRow(columns.map((c) => {
      const val = r[c.key];
      if (c.numeric && val !== null && val !== undefined && val !== '') return Number(val);
      return val ?? '';
    }));
  }

  columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = c.width || 20;
    if (c.numeric) col.numFmt = '#,##0.00';
  });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export function buildTableCsvBuffer({ columns = [], rows = [] }) {
  const header = columns.map((c) => `"${String(c.label).replace(/"/g, '""')}"`).join(',');
  const lines = rows.map((r) =>
    columns.map((c) => `"${String(r[c.key] ?? '').replace(/"/g, '""')}"`).join(',')
  );
  return Buffer.from([header, ...lines].join('\n'), 'utf8');
}

export async function sendTableExport({ res, format, title, subtitle, filename, columns, rows, firmName }) {
  const fmt = String(format || 'csv').toLowerCase();
  if (fmt === 'pdf') {
    const buf = await buildTablePdfBuffer({ title, subtitle, firmName, columns, rows });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
    return res.send(buf);
  }
  if (fmt === 'xlsx' || fmt === 'excel') {
    const buf = await buildTableXlsxBuffer({ title, subtitle, columns, rows });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
    return res.send(buf);
  }
  const buf = buildTableCsvBuffer({ columns, rows });
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
  return res.send(buf);
}
