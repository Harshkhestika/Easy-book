import express from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  assertProClientAccess,
  authenticatePro,
  requireProPermission
} from '../../middleware/proAuth.js';
import { decryptSensitive, encryptSensitive, maskIdentifier } from '../../utils/proCrypto.js';
import { sendTableExport } from './proExportHelper.js';
import { logProActivity, notifyProWorkspace } from './proPermissions.js';

const router = express.Router();
router.use(authenticatePro);

function formatClient(client, req, includeSensitive = false) {
  const canSeeSensitive = req.proUser.isOwner || req.proPermissions.includes('pro.client.sensitive');
  const reveal = includeSensitive && canSeeSensitive;
  return {
    id: client.id,
    workspaceId: client.workspaceId,
    clientCode: client.clientCode,
    companyName: client.companyName,
    tradeName: client.tradeName,
    clientType: client.clientType,
    groupName: client.groupName,
    businessType: client.businessType,
    industry: client.industry,
    incorporationDate: client.incorporationDate,
    registeredAddress: client.registeredAddress,
    officeAddress: client.officeAddress,
    city: client.city,
    state: client.state,
    country: client.country,
    pinCode: client.pinCode,
    website: client.website,
    contactPerson: client.contactPerson,
    email: client.email,
    mobile: client.mobile,
    pan: reveal ? decryptSensitive(client.panEnc) : client.panMasked,
    tan: reveal ? decryptSensitive(client.tanEnc) : maskIdentifier(decryptSensitive(client.tanEnc)),
    gstin: reveal ? decryptSensitive(client.gstinEnc) : client.gstinMasked,
    cin: reveal ? decryptSensitive(client.cinEnc) : maskIdentifier(decryptSensitive(client.cinEnc)),
    llpin: reveal ? decryptSensitive(client.llpinEnc) : maskIdentifier(decryptSensitive(client.llpinEnc)),
    regNumber: reveal ? decryptSensitive(client.regNumberEnc) : maskIdentifier(decryptSensitive(client.regNumberEnc)),
    panMasked: client.panMasked,
    gstinMasked: client.gstinMasked,
    accountingMethod: client.accountingMethod,
    currency: client.currency,
    openingBalance: Number(client.openingBalance || 0),
    bankAccountsJson: client.bankAccountsJson || [],
    gstRegistered: client.gstRegistered,
    tdsApplicable: client.tdsApplicable,
    taxAuditApplicable: client.taxAuditApplicable,
    statutoryCategories: client.statutoryCategories || [],
    defaultFyLabel: client.defaultFyLabel,
    isActive: client.isActive,
    financialYears: client.financialYears,
    assignments: client.assignments,
    createdAt: client.createdAt,
    updatedAt: client.updatedAt
  };
}

async function seedDefaultClientTree(tx, { workspaceId, clientId, fyId, fyLabel, userId }) {
  const companyDocs = await tx.proClientFolder.create({
    data: { workspaceId, clientId, name: 'Company Documents', isSystem: true, sortOrder: 1, createdById: userId }
  });
  for (const sub of ['Incorporation Certificate', 'MOA', 'AOA', 'PAN', 'TAN', 'Other Registrations']) {
    await tx.proClientFolder.create({
      data: { workspaceId, clientId, parentId: companyDocs.id, name: sub, isSystem: true, createdById: userId }
    });
  }

  const fyRoot = await tx.proClientFolder.create({
    data: { workspaceId, clientId, financialYearId: fyId, name: `Financial Year ${fyLabel}`, isSystem: true, sortOrder: 2, createdById: userId }
  });
  for (const sub of ['Sales', 'Purchases', 'Expenses', 'Bank Statements', 'GST', 'TDS', 'Balance Sheet', 'Profit & Loss', 'Audit Working Papers', 'Final Reports']) {
    await tx.proClientFolder.create({
      data: { workspaceId, clientId, financialYearId: fyId, parentId: fyRoot.id, name: sub, isSystem: true, createdById: userId }
    });
  }

  for (const extra of ['Legal Documents', 'Agreements', 'Notices', 'Correspondence']) {
    await tx.proClientFolder.create({
      data: { workspaceId, clientId, name: extra, isSystem: true, sortOrder: 5, createdById: userId }
    });
  }
}

// 1. List Workspace Clients (strictly scoped by assignment for non-owners)
function buildClientWhere(req) {
  const { search, clientType, groupName, industry, isActive, assignedUserId, fyLabel } = req.query;
  return {
    workspaceId: req.proWorkspaceId,
    ...(isActive === 'false' ? { isActive: false } : isActive === 'ALL' ? {} : { isActive: true }),
    ...(req.proUser.isOwner ? {} : { id: { in: req.assignedClientIds } }),
    ...(clientType && clientType !== 'ALL' ? { clientType: String(clientType) } : {}),
    ...(groupName && groupName !== 'ALL' ? { groupName: String(groupName) } : {}),
    ...(industry && industry !== 'ALL' ? { industry: { contains: String(industry), mode: 'insensitive' } } : {}),
    ...(assignedUserId && assignedUserId !== 'ALL' ? { assignments: { some: { userId: String(assignedUserId) } } } : {}),
    ...(fyLabel && fyLabel !== 'ALL' ? { financialYears: { some: { label: String(fyLabel) } } } : {}),
    ...(search ? {
      OR: [
        { companyName: { contains: String(search), mode: 'insensitive' } },
        { clientCode: { contains: String(search), mode: 'insensitive' } },
        { industry: { contains: String(search), mode: 'insensitive' } },
        { city: { contains: String(search), mode: 'insensitive' } }
      ]
    } : {})
  };
}

function formatStorageBytes(bytes = 0) {
  const value = Number(bytes || 0);
  if (value <= 0) return '0 B';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(2)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function computeClientStorageMap(workspaceId, clientIds) {
  const storageByClient = {};
  if (!clientIds.length) return storageByClient;

  const docs = await prisma.proClientDocument.findMany({
    where: { workspaceId, clientId: { in: clientIds }, isDeleted: false },
    select: {
      clientId: true,
      storageKey: true,
      fileSize: true,
      versions: { select: { storageKey: true, fileSize: true } }
    }
  });

  const seenByClient = new Map();
  for (const doc of docs) {
    if (!seenByClient.has(doc.clientId)) seenByClient.set(doc.clientId, new Map());
    const keySizes = seenByClient.get(doc.clientId);
    if (doc.storageKey && !keySizes.has(doc.storageKey)) {
      keySizes.set(doc.storageKey, Number(doc.fileSize || 0));
    }
    for (const v of doc.versions || []) {
      if (v.storageKey && !keySizes.has(v.storageKey)) {
        keySizes.set(v.storageKey, Number(v.fileSize || 0));
      }
    }
  }

  for (const [clientId, keySizes] of seenByClient.entries()) {
    let total = 0;
    for (const size of keySizes.values()) total += size;
    storageByClient[clientId] = total;
  }
  return storageByClient;
}

router.get('/clients', requireProPermission('pro.client.view'), async (req, res, next) => {
  try {
    const where = buildClientWhere(req);

    const clients = await prisma.proClient.findMany({
      where,
      include: {
        financialYears: { orderBy: { startDate: 'desc' } },
        assignments: { include: { user: { select: { id: true, fullName: true, employeeId: true } } } },
        _count: { select: { documents: { where: { isDeleted: false } }, engagements: true, queries: true } }
      },
      orderBy: { updatedAt: 'desc' }
    });

    const storageByClient = await computeClientStorageMap(req.proWorkspaceId, clients.map((c) => c.id));

    res.json(clients.map((c) => ({
      ...formatClient(c, req, false),
      _count: c._count,
      storageBytes: storageByClient[c.id] || 0
    })));
  } catch (err) {
    next(err);
  }
});

router.get('/clients/export/:format', requireProPermission('pro.client.view'), async (req, res, next) => {
  try {
    const clients = await prisma.proClient.findMany({
      where: buildClientWhere(req),
      include: {
        financialYears: true,
        assignments: { include: { user: { select: { fullName: true } } } },
        _count: { select: { documents: { where: { isDeleted: false } }, engagements: true } }
      },
      orderBy: { companyName: 'asc' }
    });
    const storageByClient = await computeClientStorageMap(req.proWorkspaceId, clients.map((c) => c.id));
    return sendTableExport({
      res,
      format: req.params.format,
      title: 'Workspace Client Portfolio Directory',
      subtitle: `${clients.length} client entity record(s)`,
      filename: 'pro-clients-directory',
      firmName: req.proWorkspace?.firmName,
      columns: [
        { key: 'clientCode', label: 'Code', width: 16 },
        { key: 'companyName', label: 'Company Name', width: 32 },
        { key: 'clientType', label: 'Type', width: 18 },
        { key: 'industry', label: 'Industry', width: 18 },
        { key: 'city', label: 'City', width: 14 },
        { key: 'pan', label: 'PAN', width: 14 },
        { key: 'gstin', label: 'GSTIN', width: 18 },
        { key: 'docsCount', label: 'Docs', width: 8 },
        { key: 'auditsCount', label: 'Audits', width: 8 },
        { key: 'storageUsed', label: 'Storage Used', width: 14 },
        { key: 'assigned', label: 'Assigned Team', width: 24 }
      ],
      rows: clients.map((c) => {
        const fc = formatClient(c, req, false);
        return {
          clientCode: fc.clientCode,
          companyName: fc.companyName,
          clientType: fc.clientType,
          industry: fc.industry || '',
          city: fc.city || '',
          pan: fc.pan || '',
          gstin: fc.gstin || '',
          docsCount: c._count?.documents || 0,
          auditsCount: c._count?.engagements || 0,
          storageUsed: formatStorageBytes(storageByClient[c.id] || 0),
          assigned: c.assignments.map((a) => a.user?.fullName).filter(Boolean).join(', ')
        };
      })
    });
  } catch (err) {
    next(err);
  }
});

// 2. Create New Client Workspace (Onboarding)
router.post('/clients', requireProPermission('pro.client.create'), async (req, res, next) => {
  try {
    const body = z.object({
      companyName: z.string().min(2),
      tradeName: z.string().optional().nullable(),
      clientType: z.enum([
        'PRIVATE_LIMITED', 'PUBLIC_LIMITED', 'LLP', 'PARTNERSHIP', 'PROPRIETORSHIP',
        'INDIVIDUAL', 'STARTUP', 'TRUST_SOCIETY', 'NGO', 'LOCAL_VENDOR', 'OTHER'
      ]).default('PRIVATE_LIMITED'),
      groupName: z.string().optional().nullable(),
      businessType: z.string().optional().nullable(),
      industry: z.string().optional().nullable(),
      incorporationDate: z.string().optional().nullable(),
      registeredAddress: z.string().optional().nullable(),
      officeAddress: z.string().optional().nullable(),
      city: z.string().optional().nullable(),
      state: z.string().optional().nullable(),
      country: z.string().default('India'),
      pinCode: z.string().optional().nullable(),
      website: z.string().optional().nullable(),
      contactPerson: z.string().optional().nullable(),
      email: z.string().optional().nullable(),
      mobile: z.string().optional().nullable(),
      pan: z.string().optional().nullable(),
      tan: z.string().optional().nullable(),
      gstin: z.string().optional().nullable(),
      cin: z.string().optional().nullable(),
      llpin: z.string().optional().nullable(),
      regNumber: z.string().optional().nullable(),
      accountingMethod: z.enum(['ACCRUAL', 'CASH']).default('ACCRUAL'),
      currency: z.string().default('INR'),
      openingBalance: z.union([z.number(), z.string()]).default(0),
      bankAccountsJson: z.any().optional(),
      gstRegistered: z.boolean().default(true),
      tdsApplicable: z.boolean().default(true),
      taxAuditApplicable: z.boolean().default(false),
      statutoryCategories: z.array(z.string()).default([]),
      defaultFyLabel: z.string().default('2025-26'),
      fyStartDate: z.string().optional(),
      fyEndDate: z.string().optional(),
      assignedEmployeeIds: z.array(z.string()).default([])
    }).parse(req.body);

    const created = await prisma.$transaction(async (tx) => {
      const count = await tx.proClient.count({ where: { workspaceId: req.proWorkspaceId } });
      const clientCode = `CL-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

      const client = await tx.proClient.create({
        data: {
          workspaceId: req.proWorkspaceId,
          clientCode,
          companyName: body.companyName.trim(),
          tradeName: body.tradeName || null,
          clientType: body.clientType,
          groupName: body.groupName || null,
          businessType: body.businessType || null,
          industry: body.industry || null,
          incorporationDate: body.incorporationDate ? new Date(body.incorporationDate) : null,
          registeredAddress: body.registeredAddress || null,
          officeAddress: body.officeAddress || null,
          city: body.city || null,
          state: body.state || null,
          country: body.country || 'India',
          pinCode: body.pinCode || null,
          website: body.website || null,
          contactPerson: body.contactPerson || null,
          email: body.email || null,
          mobile: body.mobile || null,
          panEnc: encryptSensitive(body.pan?.toUpperCase()),
          tanEnc: encryptSensitive(body.tan?.toUpperCase()),
          gstinEnc: encryptSensitive(body.gstin?.toUpperCase()),
          cinEnc: encryptSensitive(body.cin?.toUpperCase()),
          llpinEnc: encryptSensitive(body.llpin?.toUpperCase()),
          regNumberEnc: encryptSensitive(body.regNumber),
          panMasked: maskIdentifier(body.pan?.toUpperCase()),
          gstinMasked: maskIdentifier(body.gstin?.toUpperCase()),
          accountingMethod: body.accountingMethod,
          currency: body.currency || 'INR',
          openingBalance: Number(body.openingBalance || 0),
          bankAccountsJson: body.bankAccountsJson || [],
          gstRegistered: body.gstRegistered,
          tdsApplicable: body.tdsApplicable,
          taxAuditApplicable: body.taxAuditApplicable,
          statutoryCategories: body.statutoryCategories,
          defaultFyLabel: body.defaultFyLabel || '2025-26',
          createdById: req.proUser.id
        }
      });

      const fy = await tx.proClientFinancialYear.create({
        data: {
          workspaceId: req.proWorkspaceId,
          clientId: client.id,
          label: body.defaultFyLabel || '2025-26',
          startDate: body.fyStartDate ? new Date(body.fyStartDate) : new Date('2025-04-01'),
          endDate: body.fyEndDate ? new Date(body.fyEndDate) : new Date('2026-03-31'),
          isCurrent: true
        }
      });

      await seedDefaultClientTree(tx, {
        workspaceId: req.proWorkspaceId,
        clientId: client.id,
        fyId: fy.id,
        fyLabel: fy.label,
        userId: req.proUser.id
      });

      const assigneeSet = new Set(body.assignedEmployeeIds);
      if (!req.proUser.isOwner) assigneeSet.add(req.proUser.id);
      for (const empId of assigneeSet) {
        const emp = await tx.proUser.findFirst({ where: { id: empId, workspaceId: req.proWorkspaceId, isDeleted: false } });
        if (emp) {
          await tx.proClientAssignment.create({
            data: {
              workspaceId: req.proWorkspaceId,
              clientId: client.id,
              userId: emp.id,
              responsibility: emp.designation || 'Assigned Team',
              canViewFinancials: true,
              canEditFinancials: true,
              canManageDocs: true,
              canManageAudit: true,
              assignedById: req.proUser.id
            }
          });
          await notifyProWorkspace(tx, {
            workspaceId: req.proWorkspaceId,
            userId: emp.id,
            clientId: client.id,
            type: 'CLIENT_ASSIGNED',
            title: 'New Client Assigned',
            message: `You were assigned to client ${client.companyName} (${client.clientCode}).`,
            linkRoute: `/professional/clients/${client.id}`
          });
        }
      }

      await logProActivity(tx, {
        workspaceId: req.proWorkspaceId,
        actorUserId: req.proUser.id,
        actorName: req.proUser.fullName,
        actorRole: req.proUser.role?.name || req.proUser.roleKey,
        clientId: client.id,
        action: 'CLIENT_CREATED',
        entityType: 'ProClient',
        entityId: client.id,
        summary: `Created client workspace ${client.companyName} (${clientCode})`,
        req
      });

      return tx.proClient.findUnique({
        where: { id: client.id },
        include: {
          financialYears: true,
          assignments: { include: { user: { select: { id: true, fullName: true, employeeId: true } } } }
        }
      });
    });

    res.status(201).json(formatClient(created, req, true));
  } catch (err) {
    next(err);
  }
});

// 3. Detailed Client Workspace & Real-Time Health/Financial Overview
router.get('/clients/:clientId', requireProPermission('pro.client.view'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const fyId = req.query.fyId && req.query.fyId !== 'ALL' ? String(req.query.fyId) : undefined;

    const client = await prisma.proClient.findUnique({
      where: { id: req.params.clientId },
      include: {
        financialYears: { orderBy: { startDate: 'desc' } },
        assignments: {
          include: {
            user: { select: { id: true, employeeId: true, fullName: true, email: true, designation: true, roleKey: true } }
          }
        }
      }
    });

    const activeFyId = fyId || client.financialYears.find((f) => f.isCurrent)?.id || client.financialYears[0]?.id;

    const [records, engagements, checklistItems, docsCount, docRequests, queries, riskAlerts, taxRecords, bankTxns, reports, feeInvoices] = await Promise.all([
      prisma.proFinancialRecord.findMany({
        where: { clientId: client.id, ...(activeFyId ? { financialYearId: activeFyId } : {}) }
      }),
      prisma.proAuditEngagement.findMany({
        where: { clientId: client.id, ...(activeFyId ? { financialYearId: activeFyId } : {}) },
        orderBy: { updatedAt: 'desc' }
      }),
      prisma.proAuditChecklistItem.findMany({
        where: { checklist: { clientId: client.id } },
        select: { status: true }
      }),
      prisma.proClientDocument.count({ where: { clientId: client.id, isDeleted: false } }),
      prisma.proDocumentRequest.findMany({ where: { clientId: client.id } }),
      prisma.proAuditQuery.findMany({ where: { clientId: client.id } }),
      prisma.proRiskAlert.findMany({ where: { clientId: client.id, status: 'OPEN' } }),
      prisma.proTaxRecord.findMany({ where: { clientId: client.id, ...(activeFyId ? { financialYearId: activeFyId } : {}) } }),
      prisma.proBankTransaction.findMany({ where: { clientId: client.id, ...(activeFyId ? { financialYearId: activeFyId } : {}) } }),
      prisma.proFinancialReport.findMany({ where: { clientId: client.id, ...(activeFyId ? { financialYearId: activeFyId } : {}) }, orderBy: { updatedAt: 'desc' } }),
      prisma.proFeeInvoice.findMany({ where: { clientId: client.id } })
    ]);

    // Compute real financial metrics strictly from saved financial records
    let revenue = 0;
    let directExpenses = 0;
    let indirectExpenses = 0;
    let assets = 0;
    let liabilities = 0;
    let receivables = 0;
    let payables = 0;
    const monthlyChartMap = new Map();

    for (const r of records) {
      const dr = Number(r.debitAmount || 0);
      const cr = Number(r.creditAmount || 0);
      const mKey = r.entryDate.toISOString().slice(0, 7);
      if (!monthlyChartMap.has(mKey)) monthlyChartMap.set(mKey, { month: mKey, revenue: 0, expense: 0 });
      const mRow = monthlyChartMap.get(mKey);

      if (r.entryType === 'SALES_REVENUE') {
        const val = cr || dr;
        revenue += val;
        mRow.revenue += val;
      } else if (['PURCHASE', 'DIRECT_EXPENSE'].includes(r.entryType)) {
        const val = dr || cr;
        directExpenses += val;
        mRow.expense += val;
      } else if (['INDIRECT_EXPENSE', 'PAYROLL'].includes(r.entryType)) {
        const val = dr || cr;
        indirectExpenses += val;
        mRow.expense += val;
      } else if (['FIXED_ASSET', 'BANK_TXN', 'CASH_TXN', 'INVENTORY'].includes(r.entryType)) {
        assets += Math.max(0, dr - cr);
      } else if (['LIABILITY', 'LOAN'].includes(r.entryType)) {
        liabilities += Math.max(0, cr - dr);
      } else if (r.entryType === 'RECEIVABLE') {
        receivables += Math.max(0, dr - cr);
        assets += Math.max(0, dr - cr);
      } else if (r.entryType === 'PAYABLE') {
        payables += Math.max(0, cr - dr);
        liabilities += Math.max(0, cr - dr);
      }
    }

    const totalExpenses = directExpenses + indirectExpenses;
    const netProfit = revenue - totalExpenses;
    const totalChecklist = checklistItems.length;
    const doneChecklist = checklistItems.filter((c) => c.status === 'COMPLETED' || c.status === 'NOT_APPLICABLE').length;
    const auditCompletion = totalChecklist > 0 ? Math.round((doneChecklist / totalChecklist) * 100) : 0;

    // Client Health Readiness Indicator (explicitly labeled non-statutory readiness metric)
    const totalReqItems = docRequests.reduce((s, d) => s + (Array.isArray(d.itemsJson) ? d.itemsJson.length : 0), 0);
    const recvReqItems = docRequests.reduce(
      (s, d) => s + (Array.isArray(d.itemsJson) ? d.itemsJson.filter((i) => i.status !== 'PENDING').length : 0),
      0
    );
    const docScore = totalReqItems > 0 ? Math.round((recvReqItems / totalReqItems) * 30) : (docsCount > 0 ? 30 : 10);
    const finScore = records.length > 0 ? 25 : 0;
    const reconciledCount = bankTxns.filter((b) => b.matchStatus === 'RECONCILED').length;
    const reconScore = bankTxns.length > 0 ? Math.round((reconciledCount / bankTxns.length) * 20) : 10;
    const auditScore = Math.round((auditCompletion / 100) * 15);
    const unresolvedQueries = queries.filter((q) => !['RESOLVED', 'CLOSED'].includes(q.status)).length;
    const queryPenalty = Math.min(10, unresolvedQueries * 2);
    const healthScore = Math.max(0, Math.min(100, docScore + finScore + reconScore + auditScore + (10 - queryPenalty)));

    res.json({
      client: formatClient(client, req, true),
      activeFinancialYearId: activeFyId,
      hasFinancialData: records.length > 0,
      summary: {
        revenue,
        totalExpenses,
        netProfit,
        assets,
        liabilities,
        receivables,
        payables,
        auditCompletion,
        docsCount,
        openRiskAlerts: riskAlerts.length,
        unresolvedQueries,
        taxRecordsCount: taxRecords.length,
        reportsCount: reports.length,
        outstandingFees: feeInvoices.reduce((s, inv) => s + Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount)), 0)
      },
      healthScore: {
        score: healthScore,
        disclaimer: 'Internal documentation & audit readiness score — not a statutory audit opinion or compliance certification.',
        breakdown: { docScore, finScore, reconScore, auditScore, queryScore: 10 - queryPenalty }
      },
      charts: {
        monthlyRevenueExpense: Array.from(monthlyChartMap.values()).sort((a, b) => a.month.localeCompare(b.month))
      },
      engagements,
      reports
    });
  } catch (err) {
    next(err);
  }
});

// 4. Update Client Profile
router.patch('/clients/:clientId', requireProPermission('pro.client.edit'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId);
    const b = req.body;
    const data = {};
    for (const f of [
      'companyName', 'tradeName', 'clientType', 'groupName', 'businessType', 'industry',
      'registeredAddress', 'officeAddress', 'city', 'state', 'country', 'pinCode',
      'website', 'contactPerson', 'email', 'mobile', 'accountingMethod', 'currency',
      'gstRegistered', 'tdsApplicable', 'taxAuditApplicable', 'statutoryCategories',
      'bankAccountsJson', 'isActive'
    ]) {
      if (b[f] !== undefined) data[f] = b[f];
    }
    if (b.openingBalance !== undefined) data.openingBalance = Number(b.openingBalance || 0);
    if (b.pan !== undefined) {
      data.panEnc = encryptSensitive(b.pan?.toUpperCase());
      data.panMasked = maskIdentifier(b.pan?.toUpperCase());
    }
    if (b.tan !== undefined) data.tanEnc = encryptSensitive(b.tan?.toUpperCase());
    if (b.gstin !== undefined) {
      data.gstinEnc = encryptSensitive(b.gstin?.toUpperCase());
      data.gstinMasked = maskIdentifier(b.gstin?.toUpperCase());
    }
    if (b.cin !== undefined) data.cinEnc = encryptSensitive(b.cin?.toUpperCase());
    if (b.llpin !== undefined) data.llpinEnc = encryptSensitive(b.llpin?.toUpperCase());
    if (b.regNumber !== undefined) data.regNumberEnc = encryptSensitive(b.regNumber);

    const updated = await prisma.proClient.update({ where: { id: client.id }, data, include: { financialYears: true } });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: client.id,
      action: 'CLIENT_UPDATED',
      entityType: 'ProClient',
      entityId: client.id,
      summary: `Updated client profile for ${updated.companyName}`,
      req
    });

    res.json(formatClient(updated, req, true));
  } catch (err) {
    next(err);
  }
});

// 5. Client Financial Years Management (Multi-FY Workspace)
router.post('/clients/:clientId/financial-years', requireProPermission('pro.client.edit'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId);
    const body = z.object({
      label: z.string().min(4),
      startDate: z.string(),
      endDate: z.string(),
      isCurrent: z.boolean().default(false)
    }).parse(req.body);

    const fy = await prisma.$transaction(async (tx) => {
      if (body.isCurrent) {
        await tx.proClientFinancialYear.updateMany({ where: { clientId: client.id }, data: { isCurrent: false } });
      }
      const created = await tx.proClientFinancialYear.create({
        data: {
          workspaceId: req.proWorkspaceId,
          clientId: client.id,
          label: body.label.trim(),
          startDate: new Date(body.startDate),
          endDate: new Date(body.endDate),
          isCurrent: body.isCurrent
        }
      });

      const fyRoot = await tx.proClientFolder.create({
        data: { workspaceId: req.proWorkspaceId, clientId: client.id, financialYearId: created.id, name: `Financial Year ${created.label}`, isSystem: true, createdById: req.proUser.id }
      });
      for (const sub of ['Sales', 'Purchases', 'Expenses', 'Banking', 'GST', 'TDS', 'Audit Documents']) {
        await tx.proClientFolder.create({
          data: { workspaceId: req.proWorkspaceId, clientId: client.id, financialYearId: created.id, parentId: fyRoot.id, name: sub, isSystem: true, createdById: req.proUser.id }
        });
      }
      return created;
    });

    res.status(201).json(fy);
  } catch (err) {
    next(err);
  }
});

// 6. Client Team Assignments (Owner / Authorized Manager)
router.post('/clients/:clientId/assignments', requireProPermission('pro.employee.manage'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId);
    const body = z.object({
      userId: z.string().uuid(),
      responsibility: z.string().default('Audit Associate'),
      canViewFinancials: z.boolean().default(true),
      canEditFinancials: z.boolean().default(false),
      canManageDocs: z.boolean().default(true),
      canManageAudit: z.boolean().default(true),
      canReview: z.boolean().default(false),
      canPublish: z.boolean().default(false)
    }).parse(req.body);

    const emp = await prisma.proUser.findFirst({ where: { id: body.userId, workspaceId: req.proWorkspaceId, isDeleted: false } });
    if (!emp) throw new AppError('Team member not found in workspace', 404, 'EMPLOYEE_NOT_FOUND');

    const assignment = await prisma.proClientAssignment.upsert({
      where: { clientId_userId: { clientId: client.id, userId: emp.id } },
      update: {
        responsibility: body.responsibility,
        canViewFinancials: body.canViewFinancials,
        canEditFinancials: body.canEditFinancials,
        canManageDocs: body.canManageDocs,
        canManageAudit: body.canManageAudit,
        canReview: body.canReview,
        canPublish: body.canPublish
      },
      create: {
        workspaceId: req.proWorkspaceId,
        clientId: client.id,
        userId: emp.id,
        responsibility: body.responsibility,
        canViewFinancials: body.canViewFinancials,
        canEditFinancials: body.canEditFinancials,
        canManageDocs: body.canManageDocs,
        canManageAudit: body.canManageAudit,
        canReview: body.canReview,
        canPublish: body.canPublish,
        assignedById: req.proUser.id
      },
      include: { user: { select: { id: true, fullName: true, employeeId: true, email: true } } }
    });

    await notifyProWorkspace(prisma, {
      workspaceId: req.proWorkspaceId,
      userId: emp.id,
      clientId: client.id,
      type: 'CLIENT_ASSIGNED',
      title: 'Client Assignment Updated',
      message: `Assigned to ${client.companyName} (${body.responsibility}).`,
      linkRoute: `/professional/clients/${client.id}`
    });

    res.status(201).json(assignment);
  } catch (err) {
    next(err);
  }
});

router.delete('/clients/:clientId/assignments/:userId', requireProPermission('pro.employee.manage'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    await prisma.proClientAssignment.deleteMany({
      where: { clientId: req.params.clientId, userId: req.params.userId, workspaceId: req.proWorkspaceId }
    });
    res.json({ message: 'Assignment removed' });
  } catch (err) {
    next(err);
  }
});

export default router;
