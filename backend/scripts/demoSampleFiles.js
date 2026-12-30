import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { PRO_VAULT_ROOT } from '../src/utils/proVault.js';

function createPdfFile(destPath, { title, clientName, category, lines = [] }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const stream = fs.createWriteStream(destPath);
    doc.pipe(stream);

    doc.rect(0, 0, doc.page.width, 72).fill('#101827');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(15).text(title, 48, 22);
    doc.font('Helvetica').fontSize(9).fillColor('#D6B46A').text(
      'DEMO DATA — NOT A REAL FINANCIAL OR STATUTORY DOCUMENT',
      48,
      44
    );

    doc.fillColor('#101827').moveDown(3);
    doc.font('Helvetica-Bold').fontSize(11).text(`Client: ${clientName}`);
    doc.font('Helvetica').fontSize(9.5).fillColor('#475569').text(`Category: ${category}   |   Synthetic Demo Artifact`);
    doc.moveDown(1);

    doc.moveTo(48, doc.y).lineTo(doc.page.width - 48, doc.y).strokeColor('#12B8A6').lineWidth(1.2).stroke();
    doc.moveDown(0.8);

    for (const line of lines) {
      doc.font('Helvetica').fontSize(10).fillColor('#1E293B').text(line);
      doc.moveDown(0.35);
    }

    doc.font('Helvetica').fontSize(8).fillColor('#64748B').text(
      'Generated strictly for EasyBooks Professional Demo & QA verification.',
      48,
      doc.page.height - 48,
      { align: 'center', width: doc.page.width - 96 }
    );
    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

async function createXlsxFile(destPath, sheetName, headers, rows) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  ws.addRow(['DEMO DATA — NOT A REAL FINANCIAL OR STATUTORY DOCUMENT']).font = { bold: true, color: { argb: 'FFB45309' } };
  ws.addRow(headers).font = { bold: true };
  for (const r of rows) ws.addRow(r);
  ws.columns.forEach((c) => { c.width = 22; });
  await wb.xlsx.writeFile(destPath);
}

export async function generateDemoSampleFiles(workspaceId, clientCode, companyName) {
  const relDir = path.posix.join(workspaceId, 'DEMO-SAMPLES', clientCode);
  const absDir = path.join(PRO_VAULT_ROOT, relDir);
  fs.mkdirSync(absDir, { recursive: true });

  const specs = [
    {
      key: 'sales_invoice',
      ext: 'pdf',
      title: `Tax Invoice Sample #INV-DEMO-101`,
      originalName: `${clientCode}-Sales-Invoice-Sample.pdf`,
      mimeType: 'application/pdf',
      category: 'INVOICE',
      sharedWithClient: true,
      isRestricted: false,
      lines: [
        'Supplier: Synthetic Demo Party Ltd (GSTIN: 99DEMO00001A1Z0)',
        `Customer: ${companyName}`,
        'Taxable Value: Rs. 1,25,000.00 | CGST (9%): Rs. 11,250.00 | SGST (9%): Rs. 11,250.00',
        'Total Invoice Value: Rs. 1,47,500.00'
      ]
    },
    {
      key: 'purchase_invoice',
      ext: 'pdf',
      title: 'Purchase Voucher Sample #PUR-DEMO-204',
      originalName: `${clientCode}-Purchase-Invoice-Sample.pdf`,
      mimeType: 'application/pdf',
      category: 'INVOICE',
      sharedWithClient: true,
      isRestricted: false,
      lines: [
        'Vendor: Apex Demo Suppliers',
        `Billed To: ${companyName}`,
        'Taxable Purchase: Rs. 80,000.00 | ITC Eligible GST: Rs. 14,400.00'
      ]
    },
    {
      key: 'bank_statement',
      ext: 'pdf',
      title: 'Demo Bank Statement Extract — HDFC Synthetic A/c ****4821',
      originalName: `${clientCode}-Bank-Statement-FY25-26.pdf`,
      mimeType: 'application/pdf',
      category: 'BANK_STATEMENT',
      sharedWithClient: true,
      isRestricted: false,
      lines: [
        `Account Holder: ${companyName} (DEMO ACCOUNT)`,
        'Period: Apr 2025 – Mar 2026',
        'Opening Demo Balance: Rs. 4,50,000.00 | Closing Demo Balance: Rs. 12,84,200.00'
      ]
    },
    {
      key: 'expense_receipt',
      ext: 'pdf',
      title: 'Expense Voucher Pack — Rent & Utilities (DEMO)',
      originalName: `${clientCode}-Expense-Receipts-Q4.pdf`,
      mimeType: 'application/pdf',
      category: 'OTHER',
      sharedWithClient: true,
      isRestricted: false,
      lines: [
        `Entity: ${companyName}`,
        'Commercial Lease Rent + Electricity + Logistics Test Vouchers'
      ]
    },
    {
      key: 'incorporation_sample',
      ext: 'pdf',
      title: 'Entity Profile & Incorporation Summary (SYNTHETIC SAMPLE)',
      originalName: `${clientCode}-Entity-Profile-Sample.pdf`,
      mimeType: 'application/pdf',
      category: 'INCORPORATION_DOC',
      sharedWithClient: true,
      isRestricted: false,
      lines: [
        `Entity: ${companyName}`,
        'Synthetic ID: TEST-REG-ONLY (Not an actual MCA / PAN / GSTIN record)'
      ]
    },
    {
      key: 'agreement_sample',
      ext: 'pdf',
      title: 'Service Engagement & Retainer Agreement (DEMO)',
      originalName: `${clientCode}-Engagement-Agreement.pdf`,
      mimeType: 'application/pdf',
      category: 'AGREEMENT',
      sharedWithClient: true,
      isRestricted: false,
      lines: [
        `Client: ${companyName}`,
        'Scope: Periodic Accounting Review, GST/TDS Reconciliation & Management Reporting'
      ]
    },
    {
      key: 'working_paper_sample',
      ext: 'pdf',
      title: 'Internal Audit Working Paper Schedule WP-001 (RESTRICTED)',
      originalName: `${clientCode}-Internal-WP-001.pdf`,
      mimeType: 'application/pdf',
      category: 'WORKING_PAPER',
      sharedWithClient: false,
      isRestricted: true,
      lines: [
        `Client: ${companyName}`,
        'Internal Audit Evidence — Restricted from Client Portal View',
        'Sample tested: Revenue cut-off, Bank reconciliation & GST 2B matching'
      ]
    },
    {
      key: 'mgmt_letter_sample',
      ext: 'pdf',
      title: 'Draft Management Letter & Internal Control Notes (DEMO)',
      originalName: `${clientCode}-Management-Letter-Sample.pdf`,
      mimeType: 'application/pdf',
      category: 'AUDIT_REPORT',
      sharedWithClient: true,
      isRestricted: false,
      lines: [
        `Issued For: ${companyName}`,
        'Summary of internal control observations and reconciliation recommendations.'
      ]
    },
    {
      key: 'gst_tds_xlsx',
      ext: 'xlsx',
      title: 'GST & TDS Working Workbook (DEMO)',
      originalName: `${clientCode}-GST-TDS-Working.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      category: 'GST_RETURN',
      sharedWithClient: true,
      isRestricted: false,
      headers: ['Period', 'Category', 'Section/Return', 'Taxable (INR)', 'Tax (INR)', 'Note'],
      rows: [
        ['Q1 FY25-26', 'GST', 'GSTR-3B (DEMO)', 450000, 81000, 'DEMO / NOT FOR FILING'],
        ['Q2 FY25-26', 'TDS', '26Q 194J (DEMO)', 180000, 18000, 'DEMO / NOT FOR FILING']
      ]
    },
    {
      key: 'ledger_csv',
      ext: 'csv',
      title: 'Financial Ledger Sample Import CSV (DEMO)',
      originalName: `${clientCode}-Ledger-Sample.csv`,
      mimeType: 'text/csv',
      category: 'FINANCIAL_STATEMENT',
      sharedWithClient: false,
      isRestricted: false,
      csvContent: [
        'Date,EntryType,AccountHead,Debit,Credit,Counterparty,InvoiceRef',
        '2025-11-10,SALES_REVENUE,Demo Product Sales,0,75000,Sample Buyer Co,INV-CSV-01',
        '2025-11-10,BANK_TXN,HDFC Demo Bank,75000,0,Sample Buyer Co,INV-CSV-01'
      ].join('\n')
    }
  ];

  const created = [];
  for (const s of specs) {
    const fileName = s.originalName;
    const absPath = path.join(absDir, fileName);
    const storageKey = path.posix.join(relDir, fileName);

    if (s.ext === 'pdf') {
      await createPdfFile(absPath, {
        title: s.title,
        clientName: companyName,
        category: s.category,
        lines: s.lines
      });
    } else if (s.ext === 'xlsx') {
      await createXlsxFile(absPath, 'GST_TDS_Demo', s.headers, s.rows);
    } else if (s.ext === 'csv') {
      fs.writeFileSync(absPath, s.csvContent, 'utf8');
    }

    const stat = fs.statSync(absPath);
    created.push({
      key: s.key,
      title: s.title,
      fileName,
      originalName: s.originalName,
      mimeType: s.mimeType,
      fileSize: stat.size,
      storageKey,
      category: s.category,
      sharedWithClient: s.sharedWithClient,
      isRestricted: s.isRestricted
    });
  }

  return created;
}
