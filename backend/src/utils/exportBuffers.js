import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

function formatCell(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val);
}

export async function buildExcelBuffer({ sheetName = 'Report', title, subtitle, columns, rows, summaryLines = [] }) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName.slice(0, 31));

  ws.addRow([title]);
  ws.getRow(1).font = { bold: true, size: 14 };
  if (subtitle) {
    ws.addRow([subtitle]);
    ws.getRow(2).font = { italic: true, size: 10, color: { argb: 'FF555555' } };
  }
  ws.addRow([]);

  const headerRow = ws.addRow(columns.map((c) => c.header));
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };

  for (const r of rows) {
    ws.addRow(columns.map((c) => (typeof c.value === 'function' ? c.value(r) : r[c.key] ?? '')));
  }

  if (summaryLines.length) {
    ws.addRow([]);
    for (const line of summaryLines) {
      const sr = ws.addRow([line.label, line.value]);
      sr.font = { bold: true };
    }
  }

  columns.forEach((c, idx) => {
    ws.getColumn(idx + 1).width = c.width || 18;
  });

  return wb.xlsx.writeBuffer();
}

export function buildCsvBuffer({ columns, rows }) {
  const esc = (v) => {
    const str = formatCell(v);
    if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
    return str;
  };
  const header = columns.map((c) => esc(c.header)).join(',');
  const body = rows.map((r) => columns.map((c) => esc(typeof c.value === 'function' ? c.value(r) : r[c.key])).join(','));
  return Buffer.from([header, ...body].join('\n'), 'utf8');
}

export async function buildPdfBuffer({ title, subtitle, columns, rows, summaryLines = [], landscape = true }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: landscape ? 'landscape' : 'portrait',
      margin: 36
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(15).font('Helvetica-Bold').text(title);
    if (subtitle) {
      doc.moveDown(0.2).fontSize(9).font('Helvetica').fillColor('#475569').text(subtitle);
    }
    doc.fillColor('#0F172A').moveDown(0.6);

    const usableWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const totalWeight = columns.reduce((s, c) => s + (c.width || 15), 0);
    const colWidths = columns.map((c) => ((c.width || 15) / totalWeight) * usableWidth);

    const drawHeader = () => {
      const y = doc.y;
      doc.rect(doc.page.margins.left, y, usableWidth, 20).fill('#1E293B');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
      let x = doc.page.margins.left + 4;
      columns.forEach((c, idx) => {
        doc.text(c.header, x, y + 6, { width: colWidths[idx] - 8, ellipsis: true, lineBreak: false });
        x += colWidths[idx];
      });
      doc.fillColor('#0F172A').y = y + 22;
    };

    drawHeader();

    doc.font('Helvetica').fontSize(8);
    rows.forEach((r, rowIdx) => {
      if (doc.y > doc.page.height - 70) {
        doc.addPage();
        drawHeader();
        doc.font('Helvetica').fontSize(8);
      }
      const y = doc.y;
      if (rowIdx % 2 === 1) {
        doc.rect(doc.page.margins.left, y, usableWidth, 18).fill('#F8FAFC');
        doc.fillColor('#0F172A');
      }
      let x = doc.page.margins.left + 4;
      columns.forEach((c, idx) => {
        const raw = typeof c.value === 'function' ? c.value(r) : r[c.key];
        doc.text(formatCell(raw), x, y + 5, { width: colWidths[idx] - 8, ellipsis: true, lineBreak: false });
        x += colWidths[idx];
      });
      doc.y = y + 18;
    });

    if (summaryLines.length) {
      doc.moveDown(0.8);
      doc.font('Helvetica-Bold').fontSize(9);
      summaryLines.forEach((s) => {
        doc.text(`${s.label}: ${formatCell(s.value)}`);
      });
    }

    doc.end();
  });
}
