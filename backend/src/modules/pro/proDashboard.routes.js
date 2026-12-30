import express from 'express';
import { prisma } from '../../config/prisma.js';
import { authenticatePro } from '../../middleware/proAuth.js';

const router = express.Router();
router.use(authenticatePro);

function scopedClientWhere(req) {
  if (req.proUser.isOwner) return { workspaceId: req.proWorkspaceId, isActive: true };
  return { workspaceId: req.proWorkspaceId, isActive: true, id: { in: req.assignedClientIds } };
}

router.get('/dashboard', async (req, res, next) => {
  try {
    const clientWhere = scopedClientWhere(req);
    const clientIdsFilter = req.proUser.isOwner ? undefined : { in: req.assignedClientIds };
    const now = new Date();
    const next14Days = new Date(now.getTime() + 14 * 86400000);

    const [
      clients,
      engagements,
      checklistStats,
      docRequests,
      complianceTasks,
      reports,
      recentDocs,
      recentLogs,
      finRecords,
      riskAlerts,
      openQueries
    ] = await Promise.all([
      prisma.proClient.findMany({
        where: clientWhere,
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true, clientCode: true, companyName: true, clientType: true,
          industry: true, city: true, state: true, isActive: true, updatedAt: true
        }
      }),
      prisma.proAuditEngagement.findMany({
        where: { workspaceId: req.proWorkspaceId, ...(clientIdsFilter ? { clientId: clientIdsFilter } : {}) },
        include: { client: { select: { id: true, companyName: true, clientCode: true } } },
        orderBy: { updatedAt: 'desc' }
      }),
      prisma.proAuditChecklistItem.findMany({
        where: { checklist: { workspaceId: req.proWorkspaceId, ...(clientIdsFilter ? { clientId: clientIdsFilter } : {}) } },
        select: { status: true }
      }),
      prisma.proDocumentRequest.findMany({
        where: { workspaceId: req.proWorkspaceId, ...(clientIdsFilter ? { clientId: clientIdsFilter } : {}) },
        select: { id: true, status: true, clientId: true, title: true, dueDate: true }
      }),
      prisma.proComplianceTask.findMany({
        where: { workspaceId: req.proWorkspaceId, ...(clientIdsFilter ? { clientId: clientIdsFilter } : {}) },
        include: { client: { select: { id: true, companyName: true } } },
        orderBy: { dueDate: 'asc' }
      }),
      prisma.proFinancialReport.findMany({
        where: { workspaceId: req.proWorkspaceId, ...(clientIdsFilter ? { clientId: clientIdsFilter } : {}) },
        include: { client: { select: { id: true, companyName: true, clientCode: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 12
      }),
      prisma.proClientDocument.findMany({
        where: { workspaceId: req.proWorkspaceId, isDeleted: false, ...(clientIdsFilter ? { clientId: clientIdsFilter } : {}) },
        include: { client: { select: { id: true, companyName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 10
      }),
      prisma.proActivityLog.findMany({
        where: { workspaceId: req.proWorkspaceId, ...(clientIdsFilter ? { clientId: clientIdsFilter } : {}) },
        orderBy: { createdAt: 'desc' },
        take: 15
      }),
      prisma.proFinancialRecord.findMany({
        where: { workspaceId: req.proWorkspaceId, ...(clientIdsFilter ? { clientId: clientIdsFilter } : {}) },
        select: {
          clientId: true, entryType: true, debitAmount: true, creditAmount: true, entryDate: true,
          financialYear: { select: { label: true } }
        }
      }),
      prisma.proRiskAlert.count({
        where: { workspaceId: req.proWorkspaceId, status: 'OPEN', ...(clientIdsFilter ? { clientId: clientIdsFilter } : {}) }
      }),
      prisma.proAuditQuery.count({
        where: { workspaceId: req.proWorkspaceId, status: { in: ['OPEN', 'WAITING_FOR_CLIENT', 'RESPONSE_RECEIVED'] }, ...(clientIdsFilter ? { clientId: clientIdsFilter } : {}) }
      })
    ]);

    const completedAudits = engagements.filter((e) => ['FINALIZED', 'PUBLISHED', 'CLOSED'].includes(e.status)).length;
    const ongoingAudits = engagements.filter((e) => !['FINALIZED', 'PUBLISHED', 'CLOSED'].includes(e.status)).length;
    const pendingReviews = engagements.filter((e) => e.status === 'UNDER_REVIEW').length;
    const pendingDocuments = docRequests.filter((d) => ['PENDING', 'PARTIALLY_RECEIVED'].includes(d.status)).length;
    const upcomingDeadlines = complianceTasks.filter((t) => t.status !== 'COMPLETED' && t.dueDate >= now && t.dueDate <= next14Days);
    const overdueTasks = complianceTasks.filter((t) => t.status !== 'COMPLETED' && t.dueDate < now);
    const readyToPublish = reports.filter((r) => r.status === 'APPROVED' || r.status === 'FINALIZED').length;

    const totalChecklistItems = checklistStats.length;
    const completedChecklistItems = checklistStats.filter((c) => c.status === 'COMPLETED' || c.status === 'NOT_APPLICABLE').length;
    const auditCompletionPct = totalChecklistItems > 0 ? Math.round((completedChecklistItems / totalChecklistItems) * 100) : 0;

    // Client-wise Revenue & Expense overview
    const clientFinanceMap = new Map();
    const monthlyMap = new Map();
    const fyCompMap = new Map();

    for (const c of clients) {
      clientFinanceMap.set(c.id, { clientId: c.id, name: c.companyName, revenue: 0, expense: 0 });
    }

    for (const r of finRecords) {
      const cf = clientFinanceMap.get(r.clientId);
      const amt = Number(r.creditAmount || 0) || Number(r.debitAmount || 0);
      const monthKey = r.entryDate.toISOString().slice(0, 7);
      const fyLabel = r.financialYear?.label || 'FY';

      if (!monthlyMap.has(monthKey)) monthlyMap.set(monthKey, { month: monthKey, revenue: 0, expense: 0, entries: 0 });
      const mRow = monthlyMap.get(monthKey);
      mRow.entries += 1;

      if (!fyCompMap.has(fyLabel)) fyCompMap.set(fyLabel, { fy: fyLabel, revenue: 0, expense: 0 });
      const fyRow = fyCompMap.get(fyLabel);

      if (r.entryType === 'SALES_REVENUE') {
        const rev = Number(r.creditAmount || 0) || Number(r.debitAmount || 0);
        if (cf) cf.revenue += rev;
        mRow.revenue += rev;
        fyRow.revenue += rev;
      } else if (['DIRECT_EXPENSE', 'INDIRECT_EXPENSE', 'PURCHASE', 'PAYROLL'].includes(r.entryType)) {
        const exp = Number(r.debitAmount || 0) || Number(r.creditAmount || 0);
        if (cf) cf.expense += exp;
        mRow.expense += exp;
        fyRow.expense += exp;
      } else {
        // general activity tracking
        void amt;
      }
    }

    // Industry distribution
    const industryCount = new Map();
    for (const c of clients) {
      const ind = c.industry || c.clientType;
      industryCount.set(ind, (industryCount.get(ind) || 0) + 1);
    }

    // Employee productivity (Workspace Owner / Manager view)
    let employeeProductivity = [];
    if (req.proUser.isOwner || req.proPermissions.includes('pro.employee.manage')) {
      const team = await prisma.proUser.findMany({
        where: { workspaceId: req.proWorkspaceId, isDeleted: false, isActive: true },
        select: { id: true, fullName: true, employeeId: true, _count: { select: { clientAssignments: true } } }
      });
      const wpCounts = await prisma.proWorkingPaper.groupBy({
        by: ['preparedById'],
        where: { workspaceId: req.proWorkspaceId },
        _count: true
      });
      const wpMap = Object.fromEntries(wpCounts.map((w) => [w.preparedById, w._count]));
      employeeProductivity = team.map((t) => ({
        userId: t.id,
        employeeId: t.employeeId,
        fullName: t.fullName,
        assignedClients: t._count.clientAssignments,
        workingPapersPrepared: wpMap[t.id] || 0
      }));
    }

    res.json({
      kpis: {
        totalClients: clients.length,
        activeClients: clients.filter((c) => c.isActive).length,
        completedAudits,
        ongoingAudits,
        pendingReviews,
        pendingDocuments,
        upcomingDeadlinesCount: upcomingDeadlines.length,
        overdueTasksCount: overdueTasks.length,
        reportsReadyToPublish: readyToPublish,
        openRiskAlerts: riskAlerts,
        openQueries,
        auditCompletionPct
      },
      charts: {
        clientRevenueExpense: Array.from(clientFinanceMap.values()).filter((x) => x.revenue > 0 || x.expense > 0).slice(0, 10),
        workBreakdown: [
          { name: 'Completed Audits', value: completedAudits },
          { name: 'Ongoing Audits', value: ongoingAudits },
          { name: 'Pending Reviews', value: pendingReviews }
        ],
        monthlyActivity: Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month)).slice(-12),
        industryDistribution: Array.from(industryCount.entries()).map(([name, value]) => ({ name, value })),
        fyComparison: Array.from(fyCompMap.values()),
        employeeProductivity
      },
      lists: {
        recentClients: clients.slice(0, 8),
        pendingTasks: overdueTasks.concat(upcomingDeadlines).slice(0, 10),
        recentUploads: recentDocs,
        recentReports: reports,
        reviewQueue: engagements.filter((e) => ['UNDER_REVIEW', 'QUERY_RAISED', 'REWORK_REQUIRED'].includes(e.status)),
        upcomingDeadlines: upcomingDeadlines.slice(0, 8),
        teamActivity: recentLogs
      }
    });
  } catch (err) {
    next(err);
  }
});

// Permission-aware Global Search across Workspace
router.get('/search', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.json({ clients: [], documents: [], audits: [], workingPapers: [], reports: [], queries: [] });

    const clientScope = req.proUser.isOwner
      ? { workspaceId: req.proWorkspaceId }
      : { workspaceId: req.proWorkspaceId, id: { in: req.assignedClientIds } };
    const subScope = req.proUser.isOwner
      ? { workspaceId: req.proWorkspaceId }
      : { workspaceId: req.proWorkspaceId, clientId: { in: req.assignedClientIds } };

    const [clients, documents, audits, workingPapers, reports, queries] = await Promise.all([
      prisma.proClient.findMany({
        where: { ...clientScope, OR: [{ companyName: { contains: q, mode: 'insensitive' } }, { clientCode: { contains: q, mode: 'insensitive' } }] },
        take: 8
      }),
      prisma.proClientDocument.findMany({
        where: { ...subScope, isDeleted: false, OR: [{ title: { contains: q, mode: 'insensitive' } }, { originalName: { contains: q, mode: 'insensitive' } }] },
        include: { client: { select: { companyName: true } } },
        take: 8
      }),
      prisma.proAuditEngagement.findMany({
        where: { ...subScope, OR: [{ name: { contains: q, mode: 'insensitive' } }, { engagementNo: { contains: q, mode: 'insensitive' } }] },
        include: { client: { select: { companyName: true } } },
        take: 8
      }),
      prisma.proWorkingPaper.findMany({
        where: { ...subScope, OR: [{ title: { contains: q, mode: 'insensitive' } }, { refNo: { contains: q, mode: 'insensitive' } }] },
        include: { client: { select: { companyName: true } } },
        take: 8
      }),
      prisma.proFinancialReport.findMany({
        where: { ...subScope, OR: [{ title: { contains: q, mode: 'insensitive' } }, { reportNo: { contains: q, mode: 'insensitive' } }] },
        include: { client: { select: { companyName: true } } },
        take: 8
      }),
      prisma.proAuditQuery.findMany({
        where: { ...subScope, OR: [{ subject: { contains: q, mode: 'insensitive' } }, { queryNo: { contains: q, mode: 'insensitive' } }] },
        include: { client: { select: { companyName: true } } },
        take: 8
      })
    ]);

    res.json({ clients, documents, audits, workingPapers, reports, queries });
  } catch (err) {
    next(err);
  }
});

export default router;
