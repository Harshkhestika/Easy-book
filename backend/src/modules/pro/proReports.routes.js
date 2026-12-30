import express from 'express';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { assertProClientAccess, authenticatePro, requireProPermission } from '../../middleware/proAuth.js';
import { computeClientFinancialAnalytics } from './proFinanceTax.routes.js';
import { sendTableExport, sanitizePdfText } from './proExportHelper.js';
import { logProActivity, notifyProWorkspace } from './proPermissions.js';

const router = express.Router();
router.use(authenticatePro);

export async function buildProfessionalReportPdfBuffer(report, workspace, client) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42, bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const primary = workspace?.brandPrimaryColor || '#101827';
    const accent = workspace?.brandAccentColor || '#12B8A6';

    // Firm Branding Header
    doc.rect(0, 0, doc.page.width, 82).fill(primary);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(17).text(sanitizePdfText(workspace?.firmName || 'BillMaster Professional'), 42, 22);
    doc.font('Helvetica').fontSize(9).fillColor('#CBD5E1').text(
      sanitizePdfText(`${workspace?.address || ''}, ${workspace?.city || ''}, ${workspace?.state || ''} ${workspace?.workspaceCode ? `| ${workspace.workspaceCode}` : ''}`),
      42,
      44
    );
    if (workspace?.reportHeaderNote) {
      doc.fontSize(8).fillColor('#D6B46A').text(sanitizePdfText(workspace.reportHeaderNote), 42, 58);
    }

    // Confidentiality + Status Banner
    doc.fillColor(primary);
    doc.font('Helvetica-Bold').fontSize(15).text(sanitizePdfText(report.title), 42, 98, { width: 511 });
    doc.font('Helvetica').fontSize(9).fillColor('#475569').text(
      sanitizePdfText(`Report No: ${report.reportNo}   |   Status: ${report.status} (v${report.version})   |   ${report.confidentialLabel || 'CONFIDENTIAL'}`),
      42
    );
    doc.text(
      sanitizePdfText(`Client: ${client?.companyName || ''} (${client?.clientCode || ''})   |   Prepared By: ${report.preparedByName}${report.reviewedByName ? `   |   Reviewed By: ${report.reviewedByName}` : ''}`),
      42
    );
    doc.moveTo(42, doc.y + 6).lineTo(doc.page.width - 42, doc.y + 6).strokeColor(accent).lineWidth(1.5).stroke();
    doc.y += 14;

    if (report.status !== 'FINALIZED' && report.status !== 'PUBLISHED') {
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#B45309').text(
        'NOTICE: This is a preliminary / review report generated from stored workspace records and is NOT a finalized statutory certificate.',
        42,
        doc.y,
        { width: 511 }
      );
      doc.y += 8;
    }

    const payload = report.payloadJson || {};
    const sections = Array.isArray(payload.sections) ? payload.sections : [];

    for (const sec of sections) {
      if (doc.y > doc.page.height - 110) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(11).fillColor(primary).text(sanitizePdfText(sec.heading || 'Summary'), 42, doc.y, { width: 511 });
      doc.y += 6;
      if (Array.isArray(sec.rows)) {
        sec.rows.forEach((row, idx) => {
          const labelTxt = sanitizePdfText(row.label || '');
          const valTxt = sanitizePdfText(row.value ?? '');
          doc.font('Helvetica').fontSize(9);
          const lh = doc.heightOfString(labelTxt || ' ', { width: 325 });
          doc.font('Helvetica-Bold').fontSize(9);
          const vh = doc.heightOfString(valTxt || ' ', { width: 168 });
          const rowH = Math.max(18, Math.max(lh, vh) + 8);
          if (doc.y + rowH > doc.page.height - 54) doc.addPage();
          const y = doc.y;
          if (idx % 2 === 1) {
            doc.rect(42, y, 511, rowH).fill('#F8FAFC');
          }
          doc.moveTo(42, y + rowH).lineTo(553, y + rowH).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
          doc.font('Helvetica').fontSize(9).fillColor('#1E293B').text(labelTxt, 48, y + 4, { width: 325 });
          doc.font('Helvetica-Bold').fontSize(9).fillColor('#101827').text(valTxt, 380, y + 4, { width: 168, align: 'right' });
          doc.y = y + rowH;
        });
      } else if (sec.text) {
        doc.font('Helvetica').fontSize(9).fillColor('#334155').text(sanitizePdfText(sec.text), 42, doc.y, { width: 511 });
      }
      doc.y += 12;
    }

    if (report.notes) {
      if (doc.y > doc.page.height - 90) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(10).fillColor(primary).text('Notes & Observations', 42, doc.y);
      doc.font('Helvetica').fontSize(9).fillColor('#334155').text(sanitizePdfText(report.notes), 42, doc.y + 3, { width: 511 });
      doc.y += 10;
    }

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      const footerY = doc.page.height - 32;
      doc.font('Helvetica').fontSize(8).fillColor('#64748B').text(
        sanitizePdfText(`${workspace?.reportFooterNote || `Generated via BillMaster Professional | ${new Date().toISOString().slice(0, 10)}`}   |   Page ${i + 1} of ${range.count}`),
        42,
        footerY,
        { align: 'center', width: doc.page.width - 84, lineBreak: false }
      );
    }

    doc.end();
  });
}

// 1. List Workspace or Client Reports + Register Export
router.get('/reports', requireProPermission('pro.report.prepare', 'pro.report.review', 'pro.report.download', 'pro.client.view'), async (req, res, next) => {
  try {
    const { clientId, status, reportType, financialYearId, sharedWithClient, search } = req.query;
    const reports = await prisma.proFinancialReport.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        ...(req.proUser.isOwner ? {} : { clientId: { in: req.assignedClientIds } }),
        ...(clientId && clientId !== 'ALL' ? { clientId: String(clientId) } : {}),
        ...(status && status !== 'ALL' ? { status: String(status) } : {}),
        ...(reportType && reportType !== 'ALL' ? { reportType: String(reportType) } : {}),
        ...(financialYearId && financialYearId !== 'ALL' ? { financialYearId: String(financialYearId) } : {}),
        ...(sharedWithClient === 'true' ? { sharedWithClient: true } : sharedWithClient === 'false' ? { sharedWithClient: false } : {}),
        ...(search ? {
          OR: [
            { title: { contains: String(search), mode: 'insensitive' } },
            { reportNo: { contains: String(search), mode: 'insensitive' } }
          ]
        } : {})
      },
      include: {
        client: { select: { id: true, clientCode: true, companyName: true } },
        financialYear: { select: { id: true, label: true } },
        versions: { orderBy: { versionNumber: 'desc' } }
      },
      orderBy: { updatedAt: 'desc' }
    });
    res.json(reports);
  } catch (err) {
    next(err);
  }
});

router.get('/reports/export/:format', requireProPermission('pro.report.prepare', 'pro.report.review', 'pro.report.download', 'pro.client.view'), async (req, res, next) => {
  try {
    const { clientId, status, reportType, financialYearId, sharedWithClient, search } = req.query;
    const reports = await prisma.proFinancialReport.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        ...(req.proUser.isOwner ? {} : { clientId: { in: req.assignedClientIds } }),
        ...(clientId && clientId !== 'ALL' ? { clientId: String(clientId) } : {}),
        ...(status && status !== 'ALL' ? { status: String(status) } : {}),
        ...(reportType && reportType !== 'ALL' ? { reportType: String(reportType) } : {}),
        ...(financialYearId && financialYearId !== 'ALL' ? { financialYearId: String(financialYearId) } : {}),
        ...(sharedWithClient === 'true' ? { sharedWithClient: true } : sharedWithClient === 'false' ? { sharedWithClient: false } : {}),
        ...(search ? {
          OR: [
            { title: { contains: String(search), mode: 'insensitive' } },
            { reportNo: { contains: String(search), mode: 'insensitive' } }
          ]
        } : {})
      },
      include: { client: { select: { companyName: true } }, financialYear: { select: { label: true } } },
      orderBy: { updatedAt: 'desc' }
    });
    return sendTableExport({
      res,
      format: req.params.format,
      title: 'Workspace Financial & Audit Reports Register',
      subtitle: `${reports.length} report(s)`,
      filename: 'pro-reports-register',
      firmName: req.proWorkspace?.firmName,
      columns: [
        { key: 'reportNo', label: 'Report #', width: 16 },
        { key: 'client', label: 'Client Company', width: 28 },
        { key: 'reportType', label: 'Report Type', width: 20 },
        { key: 'title', label: 'Title', width: 34 },
        { key: 'status', label: 'Status', width: 12 },
        { key: 'shared', label: 'Portal Visibility', width: 14 }
      ],
      rows: reports.map((r) => ({
        reportNo: r.reportNo,
        client: r.client?.companyName || '',
        reportType: r.reportType,
        title: r.title,
        status: r.status,
        shared: r.sharedWithClient ? 'Published' : 'Internal Only'
      }))
    });
  } catch (err) {
    next(err);
  }
});

// 2. Generate Report from Actual Stored Client Data
router.post('/clients/:clientId/reports', requireProPermission('pro.report.prepare'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId);
    const body = z.object({
      reportType: z.string().default('PNL'),
      title: z.string().optional(),
      financialYearId: z.string().optional().nullable(),
      engagementId: z.string().optional().nullable(),
      notes: z.string().optional(),
      confidentialLabel: z.string().default('CONFIDENTIAL - FOR REVIEW'),
      customSections: z.array(z.any()).optional()
    }).parse(req.body);

    const [records, bankTxns, taxRecords, observations, wpList, docs] = await Promise.all([
      prisma.proFinancialRecord.findMany({
        where: { clientId: client.id, ...(body.financialYearId ? { financialYearId: body.financialYearId } : {}) }
      }),
      prisma.proBankTransaction.findMany({
        where: { clientId: client.id, ...(body.financialYearId ? { financialYearId: body.financialYearId } : {}) }
      }),
      prisma.proTaxRecord.findMany({ where: { clientId: client.id } }),
      prisma.proAuditObservation.findMany({ where: { clientId: client.id } }),
      prisma.proWorkingPaper.findMany({ where: { clientId: client.id } }),
      prisma.proClientDocument.findMany({ where: { clientId: client.id, isDeleted: false } })
    ]);

    const a = computeClientFinancialAnalytics(records, bankTxns);
    const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    let sections = body.customSections || [];
    if (!sections.length) {
      if (body.reportType === 'PNL') {
        sections = [{
          heading: 'Income Statement / Profit & Loss',
          rows: [
            { label: 'Total Sales / Revenue', value: fmt(a.incomeStatement.totalRevenue) },
            { label: 'Direct Expenses & Purchases', value: fmt(a.incomeStatement.directExpenses) },
            { label: 'Gross Profit', value: fmt(a.incomeStatement.grossProfit) },
            { label: 'Indirect & Operating Expenses', value: fmt(a.incomeStatement.indirectExpenses) },
            { label: 'Other Income', value: fmt(a.incomeStatement.otherIncome) },
            { label: 'Net Profit / (Loss)', value: fmt(a.incomeStatement.netProfit) }
          ]
        }];
      } else if (body.reportType === 'BALANCE_SHEET') {
        sections = [
          {
            heading: 'Assets',
            rows: [
              { label: 'Fixed Assets', value: fmt(a.balanceSheet.fixedAssets) },
              { label: 'Current Assets (Cash, Bank, Inventory, Receivables)', value: fmt(a.balanceSheet.currentAssets) },
              { label: 'Total Assets', value: fmt(a.balanceSheet.totalAssets) }
            ]
          },
          {
            heading: 'Liabilities & Equity',
            rows: [
              { label: 'Trade Payables', value: fmt(a.balanceSheet.payables) },
              { label: 'Loans & Liabilities', value: fmt(a.balanceSheet.loansLiabilities) },
              { label: 'Capital / Owner Equity', value: fmt(a.balanceSheet.capital) },
              { label: 'Retained Earnings / Net Profit', value: fmt(a.balanceSheet.retainedEarnings) },
              { label: 'Total Liabilities & Equity', value: fmt(a.balanceSheet.totalLiabilities + a.balanceSheet.totalEquity) }
            ]
          }
        ];
      } else if (body.reportType === 'CASH_FLOW') {
        sections = [{
          heading: 'Cash Flow Statement Summary',
          rows: [
            { label: 'Operating Cash Inflows', value: fmt(a.cashFlow.operatingInflows) },
            { label: 'Operating Cash Outflows', value: fmt(a.cashFlow.operatingOutflows) },
            { label: 'Net Cash From Operating Activities', value: fmt(a.cashFlow.netOperatingCashFlow) },
            { label: 'Net Cash From Investing Activities (Fixed Assets)', value: fmt(a.cashFlow.investingActivities) },
            { label: 'Net Cash From Financing Activities (Capital & Loans)', value: fmt(a.cashFlow.financingActivities) }
          ]
        }];
      } else if (body.reportType === 'TRIAL_BALANCE') {
        let totalDr = 0;
        let totalCr = 0;
        const tbRows = a.trialBalance.map((t) => {
          totalDr += Number(t.debit || 0);
          totalCr += Number(t.credit || 0);
          return {
            label: `${t.accountHead} (${t.entryType})`,
            value: `Dr ${fmt(t.debit)} | Cr ${fmt(t.credit)}`
          };
        });
        tbRows.push({ label: 'TOTAL TRIAL BALANCE', value: `Dr ${fmt(totalDr)} | Cr ${fmt(totalCr)}` });
        sections = [{
          heading: 'Trial Balance Schedule',
          rows: tbRows
        }];
      } else if (body.reportType === 'RATIO_ANALYSIS') {
        sections = [{
          heading: 'Key Financial Ratios',
          rows: [
            { label: 'Gross Profit Margin (%)', value: `${a.ratios.grossMarginPct}%` },
            { label: 'Net Profit Margin (%)', value: `${a.ratios.netMarginPct}%` },
            { label: 'Current Ratio', value: String(a.ratios.currentRatio) },
            { label: 'Debt-to-Equity Ratio', value: String(a.ratios.debtToEquity) }
          ]
        }];
      } else if (body.reportType === 'AUDIT_OBSERVATION' || body.reportType === 'MANAGEMENT_LETTER') {
        sections = [{
          heading: 'Audit Observations & Management Recommendations',
          rows: observations.length
            ? observations.map((o) => ({ label: `[${o.severity}] ${o.title} (${o.area})`, value: o.status }))
            : [{ label: 'Observations Logged', value: '0 open findings recorded' }]
        }];
      } else if (body.reportType === 'WORKING_PAPER_INDEX') {
        sections = [{
          heading: 'Working Paper Index',
          rows: wpList.map((w) => ({ label: `${w.refNo} — ${w.title}`, value: `${w.status} (v${w.version})` }))
        }];
      } else if (body.reportType === 'GST_SUMMARY' || body.reportType === 'TDS_SUMMARY') {
        const cat = body.reportType === 'GST_SUMMARY' ? 'GST' : 'TDS';
        const filteredTax = taxRecords.filter((t) => t.taxCategory === cat);
        sections = [{
          heading: `${cat} Compliance Summary`,
          rows: filteredTax.map((t) => ({
            label: `${t.periodLabel} — ${t.sectionOrReturn} (${t.status})`,
            value: fmt(t.taxAmount)
          }))
        }];
      } else if (body.reportType === 'AUDIT_PROGRESS' || body.reportType === 'AUDIT_SUMMARY') {
        const engagements = await prisma.proAuditEngagement.findMany({
          where: { clientId: client.id, ...(body.financialYearId ? { financialYearId: body.financialYearId } : {}) },
          include: { checklists: { include: { items: true } } }
        });
        sections = [
          {
            heading: 'Audit Engagement Progress',
            rows: engagements.length
              ? engagements.map((e) => {
                  const items = e.checklists.flatMap((c) => c.items || []);
                  const done = items.filter((i) => i.status === 'COMPLETED' || i.status === 'APPROVED').length;
                  return {
                    label: `${e.engagementNo} — ${e.name} (${e.auditType})`,
                    value: `${e.status} (${done}/${items.length} checklist items)`
                  };
                })
              : [{ label: 'Audit Engagements', value: '0 engagements found' }]
          },
          {
            heading: 'Financial & Evidence Readiness',
            rows: [
              { label: 'Validated Financial Records', value: records.length },
              { label: 'Net Revenue', value: fmt(a.incomeStatement.totalRevenue) },
              { label: 'Net Profit', value: fmt(a.incomeStatement.netProfit) },
              { label: 'Working Papers Prepared', value: wpList.length },
              { label: 'Audit Observations Logged', value: observations.length },
              { label: 'Uploaded Vault Documents', value: docs.length },
              { label: 'Bank Transactions Reconciled', value: `${a.ratios.reconciledBankCount}/${a.ratios.totalBankCount}` }
            ]
          }
        ];
      } else {
        sections = [{
          heading: `Client Summary — ${client.companyName}`,
          rows: [
            { label: 'Validated Financial Records', value: records.length },
            { label: 'Net Revenue', value: fmt(a.incomeStatement.totalRevenue) },
            { label: 'Net Profit', value: fmt(a.incomeStatement.netProfit) },
            { label: 'Uploaded Vault Documents', value: docs.length },
            { label: 'Bank Transactions Reconciled', value: `${a.ratios.reconciledBankCount}/${a.ratios.totalBankCount}` }
          ]
        }];
      }
    }

    const report = await prisma.$transaction(async (tx) => {
      const count = await tx.proFinancialReport.count({ where: { workspaceId: req.proWorkspaceId } });
      const reportNo = `RPT-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;
      const payloadJson = { generatedAt: new Date().toISOString(), sections, snapshotTotals: a.incomeStatement };

      const created = await tx.proFinancialReport.create({
        data: {
          workspaceId: req.proWorkspaceId,
          clientId: client.id,
          financialYearId: body.financialYearId || null,
          engagementId: body.engagementId || null,
          reportNo,
          reportType: body.reportType,
          title: body.title?.trim() || `${body.reportType.replace(/_/g, ' ')} — ${client.companyName}`,
          status: 'DRAFT',
          payloadJson,
          preparedByName: req.proUser.fullName,
          notes: body.notes || null,
          confidentialLabel: body.confidentialLabel,
          createdById: req.proUser.id
        }
      });

      await tx.proReportVersion.create({
        data: {
          reportId: created.id,
          versionNumber: 1,
          status: 'DRAFT',
          payloadJson,
          changedByName: req.proUser.fullName,
          changeNote: 'Initial report draft generated from stored workspace records'
        }
      });

      await logProActivity(tx, {
        workspaceId: req.proWorkspaceId,
        actorUserId: req.proUser.id,
        actorName: req.proUser.fullName,
        actorRole: req.proUser.role?.name || req.proUser.roleKey,
        clientId: client.id,
        action: 'REPORT_CREATED',
        entityType: 'ProFinancialReport',
        entityId: created.id,
        summary: `Generated ${reportNo} (${created.title})`,
        req
      });

      return tx.proFinancialReport.findUnique({
        where: { id: created.id },
        include: { versions: true, client: { select: { id: true, clientCode: true, companyName: true } } }
      });
    });

    res.status(201).json(report);
  } catch (err) {
    next(err);
  }
});

// 3. Review, Approve, Finalize & Publish Report
router.patch('/reports/:reportId/status', requireProPermission('pro.report.review', 'pro.report.approve', 'pro.report.publish'), async (req, res, next) => {
  try {
    const existing = await prisma.proFinancialReport.findFirst({
      where: { id: req.params.reportId, workspaceId: req.proWorkspaceId },
      include: { client: true }
    });
    if (!existing) throw new AppError('Report not found', 404, 'REPORT_NOT_FOUND');
    await assertProClientAccess(req, existing.clientId);

    const { status, changeNote, sharedWithClient } = req.body;
    if (status === 'APPROVED' || status === 'FINALIZED') {
      if (!req.proUser.isOwner && !req.proPermissions.includes('pro.report.approve')) {
        throw new AppError('pro.report.approve permission required', 403, 'APPROVAL_FORBIDDEN');
      }
    }
    if (status === 'PUBLISHED' || sharedWithClient === true) {
      if (!req.proUser.isOwner && !req.proPermissions.includes('pro.report.publish')) {
        throw new AppError('pro.report.publish permission required', 403, 'PUBLISH_FORBIDDEN');
      }
    }

    const nextVer = existing.version + 1;
    const updated = await prisma.$transaction(async (tx) => {
      const rpt = await tx.proFinancialReport.update({
        where: { id: existing.id },
        data: {
          ...(status ? { status } : {}),
          ...(typeof sharedWithClient === 'boolean' ? { sharedWithClient } : {}),
          ...(status === 'PUBLISHED' ? { sharedWithClient: true, publishedAt: new Date() } : {}),
          ...(status === 'REVIEWED' ? { reviewedByName: req.proUser.fullName } : {}),
          ...(status === 'APPROVED' || status === 'FINALIZED' ? { approvedById: req.proUser.id, approvedAt: new Date() } : {}),
          version: nextVer
        },
        include: { versions: { orderBy: { versionNumber: 'desc' } } }
      });

      await tx.proReportVersion.create({
        data: {
          reportId: rpt.id,
          versionNumber: nextVer,
          status: rpt.status,
          payloadJson: rpt.payloadJson,
          changedByName: req.proUser.fullName,
          changeNote: changeNote || `Status changed to ${rpt.status}`
        }
      });

      if (rpt.status === 'PUBLISHED') {
        await notifyProWorkspace(tx, {
          workspaceId: req.proWorkspaceId,
          clientId: existing.clientId,
          type: 'REPORT_PUBLISHED',
          title: `Report Published (${existing.reportNo})`,
          message: `${existing.title} is now published to ${existing.client.companyName} Client Portal.`,
          linkRoute: `/professional/clients/${existing.clientId}`
        });
      }

      await logProActivity(tx, {
        workspaceId: req.proWorkspaceId,
        actorUserId: req.proUser.id,
        actorName: req.proUser.fullName,
        actorRole: req.proUser.role?.name || req.proUser.roleKey,
        clientId: existing.clientId,
        action: rpt.status === 'PUBLISHED' ? 'REPORT_PUBLISHED' : 'REPORT_UPDATED',
        entityType: 'ProFinancialReport',
        entityId: rpt.id,
        summary: `Updated ${existing.reportNo} -> ${rpt.status}`,
        req
      });

      return rpt;
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// 4. Export Report (PDF / Excel / CSV)
router.get('/reports/:reportId/export/:format', requireProPermission('pro.report.download', 'pro.report.prepare', 'pro.report.review', 'pro.client.view'), async (req, res, next) => {
  try {
    const report = await prisma.proFinancialReport.findFirst({
      where: { id: req.params.reportId, workspaceId: req.proWorkspaceId },
      include: { client: true, workspace: true }
    });
    if (!report) throw new AppError('Report not found', 404, 'REPORT_NOT_FOUND');
    await assertProClientAccess(req, report.clientId);

    const fmt = String(req.params.format || 'pdf').toLowerCase();
    const sections = Array.isArray(report.payloadJson?.sections) ? report.payloadJson.sections : [];
    const flatRows = [];
    for (const s of sections) {
      for (const r of (s.rows || [])) {
        flatRows.push({ section: s.heading, item: r.label, value: r.value });
      }
    }

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: report.clientId,
      action: 'REPORT_EXPORTED',
      entityType: 'ProFinancialReport',
      entityId: report.id,
      summary: `Exported ${report.reportNo} as ${fmt.toUpperCase()}`,
      req
    });

    if (fmt === 'pdf') {
      const buf = await buildProfessionalReportPdfBuffer(report, report.workspace, report.client);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${report.reportNo}.pdf"`);
      return res.send(buf);
    }

    if (fmt === 'excel' || fmt === 'xlsx') {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet(report.reportNo.slice(0, 31));
      ws.addRow([report.title]).font = { bold: true, size: 13 };
      ws.addRow([`Client: ${report.client.companyName} | Firm: ${report.workspace.firmName} | Status: ${report.status}`]);
      ws.addRow([]);
      const hdr = ws.addRow(['Section', 'Particulars', 'Value']);
      hdr.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      hdr.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF101827' } };
      flatRows.forEach((r) => ws.addRow([r.section, r.item, String(r.value)]));
      ws.getColumn(1).width = 28;
      ws.getColumn(2).width = 48;
      ws.getColumn(3).width = 22;
      const buf = await wb.xlsx.writeBuffer();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${report.reportNo}.xlsx"`);
      return res.send(Buffer.from(buf));
    }

    const csv = ['Section,Particulars,Value']
      .concat(flatRows.map((r) => `"${String(r.section).replace(/"/g, '""')}","${String(r.item).replace(/"/g, '""')}","${String(r.value).replace(/"/g, '""')}"`))
      .join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${report.reportNo}.csv"`);
    res.send(Buffer.from(csv, 'utf8'));
  } catch (err) {
    next(err);
  }
});

export default router;
