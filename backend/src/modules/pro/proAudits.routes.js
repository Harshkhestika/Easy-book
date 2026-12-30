import express from 'express';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { assertProClientAccess, authenticatePro, requireProPermission } from '../../middleware/proAuth.js';
import { sendTableExport } from './proExportHelper.js';
import { logProActivity, notifyProWorkspace } from './proPermissions.js';

const router = express.Router();
router.use(authenticatePro);

const STARTER_CHECKLIST = [
  { title: 'Verify Certificate of Incorporation, MOA, AOA & PAN/GST registrations', category: 'Company Documentation' },
  { title: 'Obtain & tie out closing Bank Statements with Ledger balances', category: 'Bank & Cash' },
  { title: 'Vouch sample Sales Invoices against GSTR-1 & Revenue ledger', category: 'Revenue & Sales' },
  { title: 'Vouch Purchase Bills & Input Tax Credit against GSTR-2B/Books', category: 'Purchases' },
  { title: 'Vouch Operating Expenses, Rent, Electricity & Payroll vouchers', category: 'Expenses' },
  { title: 'Review Fixed Assets Register & depreciation schedule', category: 'Fixed Assets' },
  { title: 'Verify Inventory count sheets & valuation methodology', category: 'Inventory' },
  { title: 'Confirm Receivables & Payables ageing and balance confirmations', category: 'Receivables' },
  { title: 'Review Creditor settlements & cut-off liabilities', category: 'Payables' },
  { title: 'Verify Loans schedule & finance interest expense consistency', category: 'Loans & Liabilities' },
  { title: 'Reconcile monthly Payroll register & statutory deductions', category: 'Payroll' },
  { title: 'Check GSTR-3B output vs GSTR-2B ITC reconciliation', category: 'GST' },
  { title: 'Check TDS deductions, challan deposits & 26Q reconciliation', category: 'TDS' },
  { title: 'Perform Analytical Review of Financial Statements & Ratios', category: 'Financial Statements' },
  { title: 'Review statutory compliance deadlines & open notices', category: 'Statutory Compliance' }
];

// ============================================================================
// 1. REUSABLE AUDIT TEMPLATES
// ============================================================================
router.get('/templates', requireProPermission('pro.audit.view', 'pro.audit.manage'), async (req, res, next) => {
  try {
    const templates = await prisma.proAuditTemplate.findMany({
      where: { workspaceId: req.proWorkspaceId, isActive: true },
      orderBy: [{ auditType: 'asc' }, { version: 'desc' }]
    });
    res.json(templates);
  } catch (err) {
    next(err);
  }
});

router.post('/templates', requireProPermission('pro.audit.manage'), async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(2),
      auditType: z.string().default('STATUTORY_AUDIT'),
      description: z.string().optional(),
      checklistItemsJson: z.array(z.object({
        title: z.string(),
        category: z.string(),
        description: z.string().optional()
      })).default(STARTER_CHECKLIST),
      docRequestItemsJson: z.any().optional(),
      wpTemplatesJson: z.any().optional(),
      queryTemplatesJson: z.any().optional()
    }).parse(req.body);

    const existingCount = await prisma.proAuditTemplate.count({
      where: { workspaceId: req.proWorkspaceId, name: body.name.trim() }
    });

    const tpl = await prisma.proAuditTemplate.create({
      data: {
        workspaceId: req.proWorkspaceId,
        name: body.name.trim(),
        auditType: body.auditType,
        version: existingCount + 1,
        description: body.description || null,
        checklistItemsJson: body.checklistItemsJson,
        docRequestItemsJson: body.docRequestItemsJson || null,
        wpTemplatesJson: body.wpTemplatesJson || null,
        queryTemplatesJson: body.queryTemplatesJson || null,
        createdById: req.proUser.id
      }
    });
    res.status(201).json(tpl);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 2. AUDIT ENGAGEMENTS LIST, FILTERS & EXPORT
// ============================================================================
function buildAuditWhere(req) {
  const { clientId, status, auditType, riskLevel, managerUserId, financialYearId, dateFrom, dateTo, search } = req.query;
  return {
    workspaceId: req.proWorkspaceId,
    ...(req.proUser.isOwner ? {} : { clientId: { in: req.assignedClientIds } }),
    ...(clientId && clientId !== 'ALL' ? { clientId: String(clientId) } : {}),
    ...(status && status !== 'ALL' ? { status: String(status) } : {}),
    ...(auditType && auditType !== 'ALL' ? { auditType: String(auditType) } : {}),
    ...(riskLevel && riskLevel !== 'ALL' ? { riskLevel: String(riskLevel) } : {}),
    ...(managerUserId && managerUserId !== 'ALL' ? { managerUserId: String(managerUserId) } : {}),
    ...(financialYearId && financialYearId !== 'ALL' ? { financialYearId: String(financialYearId) } : {}),
    ...(dateFrom || dateTo ? {
      startDate: {
        ...(dateFrom ? { gte: new Date(String(dateFrom)) } : {}),
        ...(dateTo ? { lte: new Date(String(dateTo)) } : {})
      }
    } : {}),
    ...(search ? {
      OR: [
        { name: { contains: String(search), mode: 'insensitive' } },
        { engagementNo: { contains: String(search), mode: 'insensitive' } },
        { auditPeriod: { contains: String(search), mode: 'insensitive' } }
      ]
    } : {})
  };
}

router.get('/audits', requireProPermission('pro.audit.view'), async (req, res, next) => {
  try {
    const where = buildAuditWhere(req);
    const audits = await prisma.proAuditEngagement.findMany({
      where,
      include: {
        client: { select: { id: true, clientCode: true, companyName: true } },
        financialYear: { select: { id: true, label: true } },
        checklists: { include: { items: { select: { status: true } } } },
        _count: { select: { workingPapers: true, observations: true, queries: true } }
      },
      orderBy: { updatedAt: 'desc' }
    });
    res.json(audits);
  } catch (err) {
    next(err);
  }
});

router.get('/audits/export/:format', requireProPermission('pro.audit.view'), async (req, res, next) => {
  try {
    const audits = await prisma.proAuditEngagement.findMany({
      where: buildAuditWhere(req),
      include: {
        client: { select: { companyName: true } },
        financialYear: { select: { label: true } },
        checklists: { include: { items: { select: { status: true } } } }
      },
      orderBy: { updatedAt: 'desc' }
    });

    const rows = audits.map((a) => {
      const items = a.checklists.flatMap((c) => c.items || []);
      const done = items.filter((i) => ['COMPLETED', 'APPROVED', 'NOT_APPLICABLE'].includes(i.status)).length;
      const pct = items.length ? Math.round((done / items.length) * 100) : 0;
      return {
        engagementNo: a.engagementNo,
        client: a.client?.companyName || '',
        name: a.name,
        auditType: a.auditType,
        fy: a.financialYear?.label || a.auditPeriod,
        riskLevel: a.riskLevel,
        progress: `${pct}% (${done}/${items.length})`,
        status: a.status
      };
    });

    return sendTableExport({
      res,
      format: req.params.format,
      title: 'Audit Engagements Register',
      subtitle: `${rows.length} engagements`,
      filename: 'pro-audit-engagements',
      firmName: req.proWorkspace?.firmName,
      columns: [
        { key: 'engagementNo', label: 'Ref #', width: 16 },
        { key: 'client', label: 'Client', width: 26 },
        { key: 'name', label: 'Engagement', width: 30 },
        { key: 'auditType', label: 'Type', width: 18 },
        { key: 'fy', label: 'FY', width: 12 },
        { key: 'riskLevel', label: 'Risk', width: 11 },
        { key: 'progress', label: 'Progress', width: 16 },
        { key: 'status', label: 'Status', width: 16 }
      ],
      rows
    });
  } catch (err) {
    next(err);
  }
});

router.get('/clients/:clientId/audits', requireProPermission('pro.audit.view'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const { status, auditType, riskLevel, financialYearId, search } = req.query;
    const audits = await prisma.proAuditEngagement.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        clientId: req.params.clientId,
        ...(status && status !== 'ALL' ? { status: String(status) } : {}),
        ...(auditType && auditType !== 'ALL' ? { auditType: String(auditType) } : {}),
        ...(riskLevel && riskLevel !== 'ALL' ? { riskLevel: String(riskLevel) } : {}),
        ...(financialYearId && financialYearId !== 'ALL' ? { financialYearId: String(financialYearId) } : {}),
        ...(search ? {
          OR: [
            { name: { contains: String(search), mode: 'insensitive' } },
            { engagementNo: { contains: String(search), mode: 'insensitive' } }
          ]
        } : {})
      },
      include: {
        financialYear: { select: { id: true, label: true } },
        checklists: { include: { items: { orderBy: { sortOrder: 'asc' } } } },
        workingPapers: { orderBy: { refNo: 'asc' } },
        observations: { orderBy: { createdAt: 'desc' } },
        queries: { orderBy: { createdAt: 'desc' } }
      },
      orderBy: { updatedAt: 'desc' }
    });
    res.json(audits);
  } catch (err) {
    next(err);
  }
});

// Dedicated Individual Engagement Workspace Detail
router.get('/audits/:engagementId', requireProPermission('pro.audit.view'), async (req, res, next) => {
  try {
    const engagement = await prisma.proAuditEngagement.findFirst({
      where: { id: req.params.engagementId, workspaceId: req.proWorkspaceId },
      include: {
        client: {
          select: {
            id: true, clientCode: true, companyName: true, clientType: true, industry: true,
            financialYears: { orderBy: { startDate: 'desc' } }
          }
        },
        financialYear: { select: { id: true, label: true, startDate: true, endDate: true } },
        checklists: { include: { items: { orderBy: { sortOrder: 'asc' } } } },
        workingPapers: { orderBy: { refNo: 'asc' } },
        observations: { orderBy: { createdAt: 'desc' } },
        queries: { orderBy: { createdAt: 'desc' } },
        reports: { orderBy: { createdAt: 'desc' } }
      }
    });
    if (!engagement) throw new AppError('Audit engagement not found', 404, 'AUDIT_NOT_FOUND');
    await assertProClientAccess(req, engagement.clientId);

    const [docRequests, clientDocs, teamUsers, activityLogs] = await Promise.all([
      prisma.proDocumentRequest.findMany({
        where: { clientId: engagement.clientId, workspaceId: req.proWorkspaceId },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.proClientDocument.findMany({
        where: { clientId: engagement.clientId, workspaceId: req.proWorkspaceId, isDeleted: false },
        select: { id: true, title: true, originalName: true, category: true, versionNumber: true, sharedWithClient: true, createdAt: true },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.proUser.findMany({
        where: { workspaceId: req.proWorkspaceId, isDeleted: false, isActive: true },
        select: { id: true, fullName: true, employeeId: true, roleKey: true, designation: true }
      }),
      prisma.proActivityLog.findMany({
        where: { workspaceId: req.proWorkspaceId, clientId: engagement.clientId },
        orderBy: { createdAt: 'desc' },
        take: 40
      })
    ]);

    res.json({
      engagement,
      docRequests,
      clientDocs,
      teamUsers,
      activityLogs
    });
  } catch (err) {
    next(err);
  }
});

// Create Audit Engagement (Supports Multi-Step Wizard Payload)
router.post('/clients/:clientId/audits', requireProPermission('pro.audit.manage'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId, 'canManageAudit');
    const body = z.object({
      name: z.string().min(2),
      auditType: z.enum([
        'STATUTORY_AUDIT', 'INTERNAL_AUDIT', 'TAX_AUDIT', 'GST_AUDIT', 'CONCURRENT_AUDIT',
        'STOCK_AUDIT', 'BANK_AUDIT', 'SPECIAL_AUDIT', 'MANAGEMENT_AUDIT', 'DUE_DILIGENCE',
        'FINANCIAL_REVIEW', 'COMPLIANCE_REVIEW', 'OTHER'
      ]),
      financialYearId: z.string().optional().nullable(),
      auditPeriod: z.string().default('FY 2025-26'),
      riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
      auditScope: z.string().optional().nullable(),
      objectives: z.string().optional().nullable(),
      materiality: z.string().optional().nullable(),
      strategy: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
      managerUserId: z.string().optional().nullable(),
      teamUserIds: z.array(z.string()).default([]),
      startDate: z.string().optional().nullable(),
      targetDate: z.string().optional().nullable(),
      templateId: z.string().optional().nullable(),
      customChecklistItems: z.array(z.object({
        title: z.string().min(1),
        category: z.string().default('General'),
        description: z.string().optional()
      })).optional(),
      docRequirements: z.array(z.object({
        label: z.string().min(1),
        category: z.string().default('OTHER')
      })).optional(),
      docDueDate: z.string().optional().nullable(),
      includeStarterChecklist: z.boolean().default(true)
    }).parse(req.body);

    const created = await prisma.$transaction(async (tx) => {
      const count = await tx.proAuditEngagement.count({ where: { workspaceId: req.proWorkspaceId } });
      const engagementNo = `AUD-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

      const eng = await tx.proAuditEngagement.create({
        data: {
          workspaceId: req.proWorkspaceId,
          clientId: client.id,
          financialYearId: body.financialYearId || null,
          engagementNo,
          name: body.name.trim(),
          auditType: body.auditType,
          status: 'PLANNING',
          riskLevel: body.riskLevel,
          auditPeriod: body.auditPeriod,
          auditScope: body.auditScope || null,
          objectives: body.objectives || null,
          materiality: body.materiality || null,
          strategy: body.strategy || null,
          notes: body.notes || null,
          managerUserId: body.managerUserId || req.proUser.id,
          teamUserIds: body.teamUserIds,
          startDate: body.startDate ? new Date(body.startDate) : new Date(),
          targetDate: body.targetDate ? new Date(body.targetDate) : null,
          createdById: req.proUser.id
        }
      });

      let checklistSeed = body.customChecklistItems?.length
        ? body.customChecklistItems
        : (body.includeStarterChecklist ? STARTER_CHECKLIST : []);

      if (body.templateId && !body.customChecklistItems?.length) {
        const tpl = await tx.proAuditTemplate.findFirst({ where: { id: body.templateId, workspaceId: req.proWorkspaceId } });
        if (tpl && Array.isArray(tpl.checklistItemsJson)) checklistSeed = tpl.checklistItemsJson;
      }

      if (checklistSeed.length) {
        const cl = await tx.proAuditChecklist.create({
          data: {
            workspaceId: req.proWorkspaceId,
            engagementId: eng.id,
            clientId: client.id,
            title: `${body.auditType.replace(/_/g, ' ')} Core Checklist`,
            category: 'Standard Audit Procedures',
            assignedUserId: body.managerUserId || req.proUser.id
          }
        });
        for (let i = 0; i < checklistSeed.length; i++) {
          await tx.proAuditChecklistItem.create({
            data: {
              checklistId: cl.id,
              title: checklistSeed[i].title,
              category: checklistSeed[i].category || 'General',
              description: checklistSeed[i].description || null,
              sortOrder: i + 1
            }
          });
        }
      }

      if (body.docRequirements?.length) {
        await tx.proDocumentRequest.create({
          data: {
            workspaceId: req.proWorkspaceId,
            clientId: client.id,
            financialYearId: body.financialYearId || null,
            title: `${engagementNo} Required Documents`,
            description: `Initial document request created via Audit Wizard for ${eng.name}`,
            itemsJson: body.docRequirements.map((d, idx) => ({
              id: `req-${idx + 1}`,
              label: d.label,
              category: d.category || 'OTHER',
              status: 'PENDING',
              docId: null
            })),
            dueDate: body.docDueDate ? new Date(body.docDueDate) : null,
            status: 'PENDING',
            createdById: req.proUser.id
          }
        });
      }

      await logProActivity(tx, {
        workspaceId: req.proWorkspaceId,
        actorUserId: req.proUser.id,
        actorName: req.proUser.fullName,
        actorRole: req.proUser.role?.name || req.proUser.roleKey,
        clientId: client.id,
        action: 'AUDIT_CREATED',
        entityType: 'ProAuditEngagement',
        entityId: eng.id,
        summary: `Started ${body.auditType} engagement ${engagementNo} ("${eng.name}")`,
        req
      });

      return tx.proAuditEngagement.findUnique({
        where: { id: eng.id },
        include: { checklists: { include: { items: true } }, client: true }
      });
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

// Controlled Audit Update & Planning Save + Transition Safeguards
router.patch('/audits/:engagementId', requireProPermission('pro.audit.manage', 'pro.audit.review', 'pro.audit.approve'), async (req, res, next) => {
  try {
    const existing = await prisma.proAuditEngagement.findFirst({
      where: { id: req.params.engagementId, workspaceId: req.proWorkspaceId },
      include: { checklists: { include: { items: true } } }
    });
    if (!existing) throw new AppError('Audit engagement not found', 404, 'AUDIT_NOT_FOUND');
    await assertProClientAccess(req, existing.clientId);

    const nextStatus = req.body.status;
    if (['APPROVED', 'FINALIZED', 'PUBLISHED', 'CLOSED'].includes(nextStatus)) {
      if (!req.proUser.isOwner && !req.proPermissions.includes('pro.audit.approve')) {
        throw new AppError('Audit approval permission required to approve, finalize, publish, or close engagement', 403, 'APPROVAL_REQUIRED');
      }
    }

    // Controlled closure check: prevent premature CLOSING when items remain PENDING/REWORK unless Owner confirms forceClose
    if (nextStatus === 'CLOSED' && existing.status !== 'CLOSED' && !req.body.forceClose) {
      const items = existing.checklists.flatMap((c) => c.items || []);
      const incomplete = items.filter((i) => !['COMPLETED', 'APPROVED', 'NOT_APPLICABLE'].includes(i.status));
      if (incomplete.length > 0 && !['APPROVED', 'FINALIZED', 'PUBLISHED'].includes(existing.status)) {
        throw new AppError(
          `Cannot close engagement while ${incomplete.length} checklist procedure(s) are incomplete and engagement is not yet Approved/Finalized`,
          400,
          'CLOSURE_BLOCKED'
        );
      }
    }

    if (existing.status === 'CLOSED' && nextStatus && nextStatus !== 'CLOSED') {
      if (!req.proUser.isOwner && !req.proPermissions.includes('pro.audit.approve')) {
        throw new AppError('Authorization required to reopen a closed engagement', 403, 'REOPEN_FORBIDDEN');
      }
      if (!String(req.body.reopenReason || '').trim()) {
        throw new AppError('A reason is required to reopen a closed engagement', 400, 'REOPEN_REASON_REQUIRED');
      }
    }

    const updated = await prisma.proAuditEngagement.update({
      where: { id: existing.id },
      data: {
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(req.body.riskLevel ? { riskLevel: req.body.riskLevel } : {}),
        ...(req.body.auditScope !== undefined ? { auditScope: req.body.auditScope } : {}),
        ...(req.body.objectives !== undefined ? { objectives: req.body.objectives } : {}),
        ...(req.body.materiality !== undefined ? { materiality: req.body.materiality } : {}),
        ...(req.body.strategy !== undefined ? { strategy: req.body.strategy } : {}),
        ...(req.body.notes !== undefined ? { notes: req.body.notes } : {}),
        ...(req.body.managerUserId !== undefined ? { managerUserId: req.body.managerUserId || null } : {}),
        ...(req.body.startDate !== undefined ? { startDate: req.body.startDate ? new Date(req.body.startDate) : null } : {}),
        ...(req.body.targetDate !== undefined ? { targetDate: req.body.targetDate ? new Date(req.body.targetDate) : null } : {}),
        ...(req.body.reopenReason ? { reopenReason: req.body.reopenReason } : {}),
        ...(req.body.cancelledReason ? { cancelledReason: req.body.cancelledReason } : {}),
        ...(Array.isArray(req.body.teamUserIds) ? { teamUserIds: req.body.teamUserIds } : {}),
        ...(nextStatus === 'APPROVED' ? { approvedById: req.proUser.id, approvedAt: new Date() } : {}),
        ...(nextStatus === 'PUBLISHED' ? { publishedAt: new Date() } : {}),
        ...(nextStatus === 'CLOSED' || nextStatus === 'FINALIZED' ? { completedAt: new Date() } : {})
      },
      include: { checklists: { include: { items: true } }, workingPapers: true, observations: true, queries: true }
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: existing.clientId,
      action: 'AUDIT_UPDATED',
      entityType: 'ProAuditEngagement',
      entityId: existing.id,
      summary: `Updated audit ${existing.engagementNo} (${existing.status} -> ${updated.status})`,
      req
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 3. CHECKLISTS (WITH CONTROLLED REVIEW/APPROVAL) & EXPORTS
// ============================================================================
router.post('/audits/:engagementId/checklist-items', requireProPermission('pro.audit.manage', 'pro.wp.edit'), async (req, res, next) => {
  try {
    const eng = await prisma.proAuditEngagement.findFirst({
      where: { id: req.params.engagementId, workspaceId: req.proWorkspaceId },
      include: { checklists: true }
    });
    if (!eng) throw new AppError('Engagement not found', 404, 'AUDIT_NOT_FOUND');
    await assertProClientAccess(req, eng.clientId);

    const body = z.object({
      checklistId: z.string().optional(),
      title: z.string().min(2),
      category: z.string().default('Other Procedures'),
      description: z.string().optional(),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
      dueDate: z.string().optional().nullable(),
      assignedUserId: z.string().optional().nullable()
    }).parse(req.body);

    let clId = body.checklistId || eng.checklists[0]?.id;
    if (!clId) {
      const cl = await prisma.proAuditChecklist.create({
        data: {
          workspaceId: req.proWorkspaceId,
          engagementId: eng.id,
          clientId: eng.clientId,
          title: 'Audit Checklist',
          category: body.category
        }
      });
      clId = cl.id;
    }

    const item = await prisma.proAuditChecklistItem.create({
      data: {
        checklistId: clId,
        title: body.title.trim(),
        category: body.category,
        description: body.description || null,
        priority: body.priority,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        assignedUserId: body.assignedUserId || null
      }
    });
    res.status(201).json(item);
  } catch (err) {
    next(err);
  }
});

router.patch('/checklist-items/:itemId', requireProPermission('pro.wp.edit', 'pro.audit.review', 'pro.audit.approve', 'pro.audit.manage'), async (req, res, next) => {
  try {
    const item = await prisma.proAuditChecklistItem.findUnique({
      where: { id: req.params.itemId },
      include: { checklist: true }
    });
    if (!item || item.checklist.workspaceId !== req.proWorkspaceId) {
      throw new AppError('Checklist item not found', 404, 'ITEM_NOT_FOUND');
    }
    await assertProClientAccess(req, item.checklist.clientId);

    const nextStatus = req.body.status;
    if (['APPROVED', 'REWORK_REQUIRED'].includes(nextStatus)) {
      if (!req.proUser.isOwner && !req.proPermissions.includes('pro.audit.review') && !req.proPermissions.includes('pro.audit.approve')) {
        throw new AppError('Reviewer or Approval permission required to approve or request rework', 403, 'REVIEW_REQUIRED');
      }
      if (nextStatus === 'APPROVED' && item.assignedUserId && item.assignedUserId === req.proUser.id && !req.proUser.isOwner) {
        throw new AppError('Segregation of duties: you cannot approve your own assigned checklist task', 403, 'SOD_VIOLATION');
      }
      if (nextStatus === 'REWORK_REQUIRED' && !String(req.body.reworkReason || req.body.reviewerComment || '').trim()) {
        throw new AppError('Please provide a comment or reason when requesting rework', 400, 'REWORK_REASON_REQUIRED');
      }
    }

    const data = {};
    for (const f of ['status', 'notes', 'observations', 'reviewerComment', 'evidenceDocId', 'assignedUserId', 'priority', 'reworkReason']) {
      if (req.body[f] !== undefined) data[f] = req.body[f];
    }
    if (req.body.dueDate !== undefined) data.dueDate = req.body.dueDate ? new Date(req.body.dueDate) : null;

    if (req.body.signOff || nextStatus === 'APPROVED') {
      if (!req.proUser.isOwner && !req.proPermissions.includes('pro.audit.review') && !req.proPermissions.includes('pro.audit.approve')) {
        throw new AppError('Reviewer permission required to sign off checklist item', 403, 'REVIEW_REQUIRED');
      }
      data.signedOffById = req.proUser.id;
      data.signedOffAt = new Date();
      data.reviewedById = req.proUser.id;
      data.reviewedAt = new Date();
      data.status = nextStatus === 'APPROVED' ? 'APPROVED' : 'COMPLETED';
    }

    const updated = await prisma.proAuditChecklistItem.update({ where: { id: item.id }, data });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.get('/audits/:engagementId/checklists/export/:format', requireProPermission('pro.audit.view'), async (req, res, next) => {
  try {
    const eng = await prisma.proAuditEngagement.findFirst({
      where: { id: req.params.engagementId, workspaceId: req.proWorkspaceId },
      include: { client: true, checklists: { include: { items: { orderBy: { sortOrder: 'asc' } } } } }
    });
    if (!eng) throw new AppError('Engagement not found', 404, 'AUDIT_NOT_FOUND');
    await assertProClientAccess(req, eng.clientId);

    const items = eng.checklists.flatMap((c) => c.items || []);
    return sendTableExport({
      res,
      format: req.params.format,
      title: `Audit Checklist — ${eng.engagementNo} (${eng.client.companyName})`,
      subtitle: eng.name,
      filename: `${eng.engagementNo}-checklist`,
      firmName: req.proWorkspace?.firmName,
      columns: [
        { key: 'category', label: 'Category', width: 22 },
        { key: 'title', label: 'Audit Procedure', width: 38 },
        { key: 'priority', label: 'Priority', width: 12 },
        { key: 'status', label: 'Status', width: 16 },
        { key: 'notes', label: 'Notes', width: 28 }
      ],
      rows: items.map((i) => ({
        category: i.category,
        title: i.title,
        priority: i.priority || 'MEDIUM',
        status: i.status,
        notes: i.notes || i.reviewerComment || ''
      }))
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 4. WORKING PAPERS + PDF & REGISTER EXPORT
// ============================================================================
router.get('/clients/:clientId/working-papers', requireProPermission('pro.wp.view'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const { engagementId, status, search } = req.query;
    const list = await prisma.proWorkingPaper.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        clientId: req.params.clientId,
        ...(engagementId && engagementId !== 'ALL' ? { engagementId: String(engagementId) } : {}),
        ...(status && status !== 'ALL' ? { status: String(status) } : {}),
        ...(search ? {
          OR: [
            { title: { contains: String(search), mode: 'insensitive' } },
            { refNo: { contains: String(search), mode: 'insensitive' } }
          ]
        } : {})
      },
      orderBy: { refNo: 'asc' }
    });
    res.json(list);
  } catch (err) {
    next(err);
  }
});

router.post('/clients/:clientId/working-papers', requireProPermission('pro.wp.edit'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const body = z.object({
      engagementId: z.string().optional().nullable(),
      financialYearId: z.string().optional().nullable(),
      refNo: z.string().optional(),
      title: z.string().min(2),
      description: z.string().optional().nullable(),
      linkedLedger: z.string().optional().nullable(),
      linkedDocId: z.string().optional().nullable(),
      attachmentDocId: z.string().optional().nullable(),
      calculationsText: z.string().optional().nullable(),
      workDataJson: z.any().optional()
    }).parse(req.body);

    const count = await prisma.proWorkingPaper.count({ where: { clientId: req.params.clientId } });
    const refNo = body.refNo?.trim() || `WP-${String(count + 1).padStart(3, '0')}`;

    const wp = await prisma.proWorkingPaper.create({
      data: {
        workspaceId: req.proWorkspaceId,
        clientId: req.params.clientId,
        engagementId: body.engagementId || null,
        financialYearId: body.financialYearId || null,
        refNo,
        title: body.title.trim(),
        description: body.description || null,
        linkedLedger: body.linkedLedger || null,
        linkedDocId: body.linkedDocId || null,
        attachmentDocId: body.attachmentDocId || null,
        calculationsText: body.calculationsText || null,
        workDataJson: body.workDataJson || null,
        preparedById: req.proUser.id,
        versionHistoryJson: [{
          version: 1,
          changedBy: req.proUser.fullName,
          changedAt: new Date().toISOString(),
          summary: 'Initial working paper prepared'
        }]
      }
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: req.params.clientId,
      action: 'WORKING_PAPER_CREATED',
      entityType: 'ProWorkingPaper',
      entityId: wp.id,
      summary: `Created working paper ${refNo} — ${wp.title}`,
      req
    });

    res.status(201).json(wp);
  } catch (err) {
    next(err);
  }
});

router.patch('/working-papers/:wpId', requireProPermission('pro.wp.edit', 'pro.audit.review', 'pro.audit.approve'), async (req, res, next) => {
  try {
    const wp = await prisma.proWorkingPaper.findFirst({
      where: { id: req.params.wpId, workspaceId: req.proWorkspaceId }
    });
    if (!wp) throw new AppError('Working paper not found', 404, 'WP_NOT_FOUND');
    await assertProClientAccess(req, wp.clientId);

    if (['REVIEWED', 'APPROVED'].includes(req.body.status)) {
      if (!req.proUser.isOwner && !req.proPermissions.includes('pro.audit.review') && !req.proPermissions.includes('pro.audit.approve')) {
        throw new AppError('Reviewer permission required', 403, 'REVIEW_REQUIRED');
      }
      if (req.body.status === 'APPROVED' && wp.preparedById === req.proUser.id && !req.proUser.isOwner) {
        throw new AppError('Segregation of duties: preparer cannot approve own working paper', 403, 'SOD_VIOLATION');
      }
    }

    const history = Array.isArray(wp.versionHistoryJson) ? [...wp.versionHistoryJson] : [];
    const nextVer = wp.version + 1;
    history.push({
      version: nextVer,
      changedBy: req.proUser.fullName,
      changedAt: new Date().toISOString(),
      prevStatus: wp.status,
      nextStatus: req.body.status || wp.status,
      summary: req.body.changeNote || 'Updated working paper'
    });

    const data = { version: nextVer, versionHistoryJson: history };
    for (const f of ['title', 'description', 'linkedLedger', 'calculationsText', 'workDataJson', 'status', 'reviewerComments', 'attachmentDocId', 'linkedDocId']) {
      if (req.body[f] !== undefined) data[f] = req.body[f];
    }
    if (['REVIEWED', 'APPROVED', 'CHANGES_REQUESTED'].includes(req.body.status)) {
      data.reviewedById = req.proUser.id;
      data.reviewedAt = new Date();
    }

    const updated = await prisma.proWorkingPaper.update({ where: { id: wp.id }, data });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.get('/working-papers/:wpId/pdf', requireProPermission('pro.wp.view'), async (req, res, next) => {
  try {
    const wp = await prisma.proWorkingPaper.findFirst({
      where: { id: req.params.wpId, workspaceId: req.proWorkspaceId },
      include: { client: true, workspace: true }
    });
    if (!wp) throw new AppError('Working paper not found', 404, 'WP_NOT_FOUND');
    await assertProClientAccess(req, wp.clientId);

    const buf = await new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 42 });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.rect(0, 0, doc.page.width, 64).fill('#101827');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(15).text(wp.workspace.firmName, 42, 18);
      doc.font('Helvetica').fontSize(9).fillColor('#D6B46A').text(`WORKING PAPER ${wp.refNo}  •  CONFIDENTIAL INTERNAL SCHEDULE`, 42, 40);

      doc.fillColor('#101827').moveDown(3);
      doc.font('Helvetica-Bold').fontSize(13).text(wp.title);
      doc.font('Helvetica').fontSize(9.5).fillColor('#475569')
        .text(`Client: ${wp.client.companyName} (${wp.client.clientCode})  |  Status: ${wp.status} (v${wp.version})`)
        .text(`Linked Ledger: ${wp.linkedLedger || 'N/A'}`)
        .moveDown(1);

      if (wp.description) {
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#101827').text('Scope & Objective');
        doc.font('Helvetica').fontSize(9.5).fillColor('#334155').text(wp.description).moveDown(0.7);
      }
      if (wp.calculationsText) {
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#101827').text('Calculations & Audit Evidence Summary');
        doc.font('Helvetica').fontSize(9.5).fillColor('#334155').text(wp.calculationsText).moveDown(0.7);
      }
      if (wp.reviewerComments) {
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#B45309').text('Reviewer Comments');
        doc.font('Helvetica').fontSize(9.5).fillColor('#334155').text(wp.reviewerComments);
      }
      doc.end();
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${wp.refNo}.pdf"`);
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 5. FINDINGS / OBSERVATIONS & AUDIT QUERIES + EXPORTS
// ============================================================================
router.post('/audits/:engagementId/observations', requireProPermission('pro.wp.edit', 'pro.audit.review', 'pro.audit.manage'), async (req, res, next) => {
  try {
    const eng = await prisma.proAuditEngagement.findFirst({ where: { id: req.params.engagementId, workspaceId: req.proWorkspaceId } });
    if (!eng) throw new AppError('Engagement not found', 404, 'AUDIT_NOT_FOUND');
    await assertProClientAccess(req, eng.clientId);

    const body = z.object({
      title: z.string().min(2),
      severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
      area: z.string().default('Financial Controls'),
      description: z.string().min(2),
      rootCause: z.string().optional().nullable(),
      financialImpact: z.coerce.number().optional().nullable(),
      evidenceDocId: z.string().optional().nullable(),
      assignedUserId: z.string().optional().nullable(),
      recommendation: z.string().optional().nullable(),
      sharedWithClient: z.boolean().default(false)
    }).parse(req.body);

    const count = await prisma.proAuditObservation.count({ where: { workspaceId: req.proWorkspaceId } });
    const findingRef = `FND-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

    const obs = await prisma.proAuditObservation.create({
      data: {
        workspaceId: req.proWorkspaceId,
        engagementId: eng.id,
        clientId: eng.clientId,
        findingRef,
        title: body.title.trim(),
        severity: body.severity,
        area: body.area,
        description: body.description,
        rootCause: body.rootCause || null,
        financialImpact: body.financialImpact ?? null,
        evidenceDocId: body.evidenceDocId || null,
        assignedUserId: body.assignedUserId || null,
        recommendation: body.recommendation || null,
        sharedWithClient: body.sharedWithClient,
        createdById: req.proUser.id
      }
    });
    res.status(201).json(obs);
  } catch (err) {
    next(err);
  }
});

router.patch('/observations/:obsId', requireProPermission('pro.audit.review', 'pro.audit.approve', 'pro.wp.edit'), async (req, res, next) => {
  try {
    const obs = await prisma.proAuditObservation.findFirst({ where: { id: req.params.obsId, workspaceId: req.proWorkspaceId } });
    if (!obs) throw new AppError('Observation not found', 404, 'NOT_FOUND');
    await assertProClientAccess(req, obs.clientId);

    const updated = await prisma.proAuditObservation.update({
      where: { id: obs.id },
      data: {
        ...(req.body.status ? { status: req.body.status } : {}),
        ...(req.body.severity ? { severity: req.body.severity } : {}),
        ...(req.body.rootCause !== undefined ? { rootCause: req.body.rootCause } : {}),
        ...(req.body.recommendation !== undefined ? { recommendation: req.body.recommendation } : {}),
        ...(req.body.managementResponse !== undefined ? { managementResponse: req.body.managementResponse } : {}),
        ...(typeof req.body.sharedWithClient === 'boolean' ? { sharedWithClient: req.body.sharedWithClient } : {}),
        reviewedById: req.proUser.id
      }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.get('/audits/:engagementId/observations/export/:format', requireProPermission('pro.audit.view'), async (req, res, next) => {
  try {
    const eng = await prisma.proAuditEngagement.findFirst({
      where: { id: req.params.engagementId, workspaceId: req.proWorkspaceId },
      include: { client: true, observations: { orderBy: { createdAt: 'desc' } } }
    });
    if (!eng) throw new AppError('Engagement not found', 404, 'AUDIT_NOT_FOUND');
    await assertProClientAccess(req, eng.clientId);

    return sendTableExport({
      res,
      format: req.params.format,
      title: `Audit Findings & Observations — ${eng.engagementNo}`,
      subtitle: eng.client.companyName,
      filename: `${eng.engagementNo}-findings`,
      firmName: req.proWorkspace?.firmName,
      columns: [
        { key: 'findingRef', label: 'Ref', width: 15 },
        { key: 'severity', label: 'Risk', width: 11 },
        { key: 'area', label: 'Audit Area', width: 18 },
        { key: 'title', label: 'Finding', width: 32 },
        { key: 'status', label: 'Status', width: 16 }
      ],
      rows: eng.observations.map((o) => ({
        findingRef: o.findingRef || o.id.slice(0, 8),
        severity: o.severity,
        area: o.area,
        title: o.title,
        status: o.status
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.get('/clients/:clientId/queries', requireProPermission('pro.audit.view', 'pro.wp.view'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const { engagementId, status, priority, sharedWithClient, search } = req.query;
    const list = await prisma.proAuditQuery.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        clientId: req.params.clientId,
        ...(engagementId && engagementId !== 'ALL' ? { engagementId: String(engagementId) } : {}),
        ...(status && status !== 'ALL' ? { status: String(status) } : {}),
        ...(priority && priority !== 'ALL' ? { priority: String(priority) } : {}),
        ...(sharedWithClient === 'true' ? { sharedWithClient: true } : sharedWithClient === 'false' ? { sharedWithClient: false } : {}),
        ...(search ? {
          OR: [
            { subject: { contains: String(search), mode: 'insensitive' } },
            { queryNo: { contains: String(search), mode: 'insensitive' } }
          ]
        } : {})
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(list);
  } catch (err) {
    next(err);
  }
});

router.post('/clients/:clientId/queries', requireProPermission('pro.wp.edit', 'pro.audit.manage', 'pro.audit.review'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId);
    const body = z.object({
      engagementId: z.string().optional().nullable(),
      financialYearId: z.string().optional().nullable(),
      subject: z.string().min(2),
      description: z.string().min(2),
      relatedDocId: z.string().optional().nullable(),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
      dueDate: z.string().optional().nullable(),
      assignedUserId: z.string().optional().nullable(),
      sharedWithClient: z.boolean().default(true)
    }).parse(req.body);

    const count = await prisma.proAuditQuery.count({ where: { workspaceId: req.proWorkspaceId } });
    const queryNo = `QRY-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

    const q = await prisma.proAuditQuery.create({
      data: {
        workspaceId: req.proWorkspaceId,
        clientId: client.id,
        engagementId: body.engagementId || null,
        financialYearId: body.financialYearId || null,
        queryNo,
        subject: body.subject.trim(),
        description: body.description,
        relatedDocId: body.relatedDocId || null,
        priority: body.priority,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        assignedUserId: body.assignedUserId || null,
        sharedWithClient: body.sharedWithClient,
        status: body.sharedWithClient ? 'WAITING_FOR_CLIENT' : 'OPEN',
        commentsJson: [],
        createdById: req.proUser.id
      }
    });

    await notifyProWorkspace(prisma, {
      workspaceId: req.proWorkspaceId,
      userId: body.assignedUserId || null,
      clientId: client.id,
      type: 'AUDIT_QUERY',
      title: `Audit Query Raised (${queryNo})`,
      message: `${body.subject} — ${client.companyName}`,
      linkRoute: `/professional/clients/${client.id}`
    });

    res.status(201).json(q);
  } catch (err) {
    next(err);
  }
});

router.patch('/queries/:queryId', requireProPermission('pro.wp.edit', 'pro.audit.review', 'pro.audit.manage'), async (req, res, next) => {
  try {
    const q = await prisma.proAuditQuery.findFirst({ where: { id: req.params.queryId, workspaceId: req.proWorkspaceId } });
    if (!q) throw new AppError('Query not found', 404, 'QUERY_NOT_FOUND');
    await assertProClientAccess(req, q.clientId);

    const comments = Array.isArray(q.commentsJson) ? [...q.commentsJson] : [];
    if (req.body.comment) {
      comments.push({
        id: Date.now().toString(36),
        authorName: req.proUser.fullName,
        authorRole: req.proUser.role?.name || req.proUser.roleKey,
        text: String(req.body.comment).trim(),
        createdAt: new Date().toISOString()
      });
    }

    const updated = await prisma.proAuditQuery.update({
      where: { id: q.id },
      data: {
        ...(req.body.status ? { status: req.body.status } : {}),
        ...(typeof req.body.sharedWithClient === 'boolean' ? { sharedWithClient: req.body.sharedWithClient } : {}),
        ...(req.body.comment ? { commentsJson: comments } : {})
      }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

export default router;
