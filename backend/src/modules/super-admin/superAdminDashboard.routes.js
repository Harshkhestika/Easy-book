import express from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { PRO_VAULT_ROOT } from '../../utils/proVault.js';
import { QB_UPLOAD_DIR } from '../quickBilling/quickBillingAuth.js';
import { authenticateSuperAdmin, getDirStats, invalidatePortalCache, PLATFORM_UPLOAD_DIR, recordPlatformAudit, requireSaPermission, resolveDateRangeFilter } from './superAdmin.middleware.js';
import { assertEmployeePortalAccess } from './superEmployeeAccess.helper.js';

const router = express.Router();
router.use(authenticateSuperAdmin);

// 1. LIVE SUPER ADMIN DASHBOARD ANALYTICS (17+ Main KPIs, 4 Portal Cards, 8 Real DB Charts)
router.get('/dashboard', requireSaPermission('Dashboard', 'view'), async (req, res, next) => {
  try {
    const { range = '30d', fromDate, toDate } = req.query;
    const dateFilter = resolveDateRangeFilter(String(range), fromDate, toDate);
    const start = dateFilter?.gte || null;
    const end = dateFilter?.lte || new Date();
    const createdWhere = dateFilter ? { createdAt: dateFilter } : {};
    const visitWhere = dateFilter ? { visitedAt: dateFilter } : {};
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

    const [
      erpUsers, activeErpUsers, suspendedErpUsers, pendingErpUsers,
      proUsers, activeProUsers, suspendedProUsers,
      proClientPortalUsers,
      qbProfiles, activeQbProfiles, suspendedQbProfiles,
      superAdmins, platformEmployees,
      companies, activeCompanies, branches, warehouses,
      proWorkspaces, proClients, proActiveEngagements, proCompletedReports,
      qbBusinesses, activeQbBusinesses, qbCustomers,
      erpInvoices, qbInvoices,
      proDocs, qbFiles, platformFiles,
      portals,
      erpUsersTimeline, proUsersTimeline, qbProfilesTimeline,
      erpInvTimeline, qbInvTimeline,
      allSubs, allTxns, allOffers, allAllocations, allAds,
      pubVisitsTotal, pubUniqueVisits, pubLeadsDemo, pubLeadsContact, pubLeadsTotal,
      pubVisitsTimeline, pubLeadsTimeline, storageAllocations
    ] = await Promise.all([
      prisma.user.count({ where: createdWhere }),
      prisma.user.count({ where: { isActive: true, isDeleted: false } }),
      prisma.user.count({ where: { OR: [{ isActive: false }, { isDeleted: true }] } }),
      prisma.employeeRegistrationRequest.count({ where: { status: 'PENDING_APPROVAL' } }),
      prisma.proUser.count({ where: createdWhere }),
      prisma.proUser.count({ where: { isActive: true, isDeleted: false } }),
      prisma.proUser.count({ where: { OR: [{ isActive: false }, { isDeleted: true }] } }),
      prisma.proClientPortalAccess.count({ where: { isEnabled: true } }),
      prisma.quickBillingProfile.count({ where: createdWhere }),
      prisma.quickBillingProfile.count({ where: { isActive: true } }),
      prisma.quickBillingProfile.count({ where: { isActive: false } }),
      prisma.superAdmin.count(),
      prisma.platformEmployee.count(),
      prisma.company.count(),
      prisma.company.count({ where: { isActive: true } }),
      prisma.branch.count(),
      prisma.branch.count({ where: { branchType: 'WAREHOUSE' } }),
      prisma.proWorkspace.count(),
      prisma.proClient.count(),
      prisma.proAuditEngagement.count({ where: { status: { notIn: ['FINALIZED', 'PUBLISHED', 'CLOSED', 'CANCELLED'].filter((v) => ['DRAFT', 'PLANNING', 'DOCUMENTS_REQUESTED', 'IN_PROGRESS', 'UNDER_REVIEW', 'QUERY_RAISED', 'REWORK_REQUIRED', 'APPROVED', 'REPORT_PREPARED', 'FINALIZED'].includes(v)) } } }),
      prisma.proFinancialReport.count({ where: { sharedWithClient: true } }),
      prisma.billingBusiness.count(),
      prisma.billingBusiness.count({ where: { isActive: true } }),
      prisma.billingCustomer.count(),
      prisma.salesInvoice.count({ where: createdWhere }),
      prisma.billingInvoice.count({ where: createdWhere }),
      prisma.proClientDocument.count({ where: { isDeleted: false } }),
      prisma.billingStoredFile.count({ where: { status: { not: 'DELETED' } } }),
      prisma.platformFile.count({ where: { status: { not: 'DELETED' } } }),
      prisma.platformPortal.findMany({ orderBy: { displayOrder: 'asc' } }),
      prisma.user.findMany({ select: { createdAt: true }, orderBy: { createdAt: 'asc' } }),
      prisma.proUser.findMany({ select: { createdAt: true }, orderBy: { createdAt: 'asc' } }),
      prisma.quickBillingProfile.findMany({ select: { createdAt: true }, orderBy: { createdAt: 'asc' } }),
      prisma.salesInvoice.findMany({ select: { createdAt: true, grandTotal: true }, orderBy: { createdAt: 'asc' } }),
      prisma.billingInvoice.findMany({ select: { invoiceDate: true, grandTotal: true }, orderBy: { invoiceDate: 'asc' } }),
      prisma.platformSubscription.findMany(),
      prisma.platformPaymentTransaction.findMany({ orderBy: { createdAt: 'asc' } }),
      prisma.platformOffer.findMany(),
      prisma.platformOfferAllocation.findMany(),
      prisma.platformAdvertisement.findMany({ orderBy: { priority: 'asc' } }),
      prisma.publicWebsiteVisit.count({ where: visitWhere }),
      prisma.publicWebsiteVisit.count({ where: { ...visitWhere, isUnique: true } }),
      prisma.publicWebsiteLead.count({ where: { ...createdWhere, leadType: 'DEMO_REQUEST' } }),
      prisma.publicWebsiteLead.count({ where: { ...createdWhere, leadType: 'CONTACT' } }),
      prisma.publicWebsiteLead.count({ where: createdWhere }),
      prisma.publicWebsiteVisit.findMany({ select: { visitedAt: true, isUnique: true }, orderBy: { visitedAt: 'asc' }, take: 2000 }),
      prisma.publicWebsiteLead.findMany({ select: { createdAt: true, leadType: true }, orderBy: { createdAt: 'asc' }, take: 1000 }),
      prisma.platformStorageAllocation.findMany({ where: { status: 'ACTIVE' } })
    ]);

    const allErpTotal = await prisma.user.count();
    const allProTotal = await prisma.proUser.count();
    const allQbTotal = await prisma.quickBillingProfile.count();
    const totalRegisteredUsers = allErpTotal + allProTotal + allQbTotal + superAdmins + proClientPortalUsers + platformEmployees;
    const totalActiveUsers = activeErpUsers + activeProUsers + activeQbProfiles + proClientPortalUsers + superAdmins;
    const totalSuspendedAccounts = suspendedErpUsers + suspendedProUsers + suspendedQbProfiles;
    const totalErpInvoicesAll = await prisma.salesInvoice.count();
    const totalQbInvoicesAll = await prisma.billingInvoice.count();

    const qbDisk = getDirStats(QB_UPLOAD_DIR);
    const proDisk = getDirStats(PRO_VAULT_ROOT);
    const platDisk = getDirStats(PLATFORM_UPLOAD_DIR);
    const totalStorageBytes = qbDisk.bytes + proDisk.bytes + platDisk.bytes;
    const totalStorageUsedMb = Number((totalStorageBytes / (1024 * 1024)).toFixed(2));
    const allocatedStorageMb = storageAllocations.reduce((s, a) => s + a.totalAllocatedMb, 0) || Math.max(1024, (proWorkspaces + qbBusinesses + companies) * 500);
    const totalAvailableStorageMb = Math.max(0, Number((allocatedStorageMb - totalStorageUsedMb).toFixed(2)));

    // Strictly verified revenue from PlatformPaymentTransaction (paymentStatus === 'SUCCESS')
    const verifiedTxns = allTxns.filter((t) => t.paymentStatus === 'SUCCESS');
    const periodVerifiedTxns = dateFilter
      ? verifiedTxns.filter((t) => {
          const dt = new Date(t.paidAt || t.createdAt);
          return (!dateFilter.gte || dt >= dateFilter.gte) && (!dateFilter.lte || dt <= dateFilter.lte);
        })
      : verifiedTxns;
    const totalRevenue = verifiedTxns.reduce((s, t) => s + Number(t.netAmount || 0), 0);
    const monthlyRevenue = verifiedTxns
      .filter((t) => new Date(t.paidAt || t.createdAt) >= monthStart)
      .reduce((s, t) => s + Number(t.netAmount || 0), 0);

    // Subscriptions breakdown
    const activePremiumAccounts = allSubs.filter((s) => (s.planType === 'PREMIUM' || s.planType === 'LIFETIME') && s.status === 'ACTIVE').length;
    const freeAccounts = allSubs.filter((s) => s.planType === 'FREE').length;
    const trialAccounts = allSubs.filter((s) => s.planType === 'TRIAL' || s.status === 'TRIAL').length;
    const expiredAccounts = allSubs.filter((s) => s.status === 'EXPIRED' || s.planType === 'EXPIRED').length;

    // Monthly series (last 6 months)
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      months.push({
        key,
        month: d.toLocaleString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' }),
        erpUsers: 0, caUsers: 0, billNitiUsers: 0,
        erpInvoices: 0, billNitiInvoices: 0,
        caRevenue: 0, erpRevenue: 0, billNitiRevenue: 0,
        subsNew: 0, subsPremium: 0,
        visits: 0, uniqueVisits: 0, leads: 0
      });
    }
    const mMap = Object.fromEntries(months.map((m) => [m.key, m]));
    for (const u of erpUsersTimeline) { const k = new Date(u.createdAt).toISOString().slice(0, 7); if (mMap[k]) mMap[k].erpUsers += 1; }
    for (const u of proUsersTimeline) { const k = new Date(u.createdAt).toISOString().slice(0, 7); if (mMap[k]) mMap[k].caUsers += 1; }
    for (const u of qbProfilesTimeline) { const k = new Date(u.createdAt).toISOString().slice(0, 7); if (mMap[k]) mMap[k].billNitiUsers += 1; }
    for (const inv of erpInvTimeline) { const k = new Date(inv.createdAt).toISOString().slice(0, 7); if (mMap[k]) mMap[k].erpInvoices += 1; }
    for (const inv of qbInvTimeline) { const k = new Date(inv.invoiceDate).toISOString().slice(0, 7); if (mMap[k]) mMap[k].billNitiInvoices += 1; }
    for (const t of periodVerifiedTxns) {
      const k = new Date(t.paidAt || t.createdAt).toISOString().slice(0, 7);
      if (mMap[k]) {
        if (t.portalKey === 'CA_AUDIT') mMap[k].caRevenue += t.netAmount;
        else if (t.portalKey === 'WAREHOUSE_ERP') mMap[k].erpRevenue += t.netAmount;
        else if (t.portalKey === 'BILLNITI') mMap[k].billNitiRevenue += t.netAmount;
      }
    }
    for (const s of allSubs) {
      const k = new Date(s.createdAt).toISOString().slice(0, 7);
      if (mMap[k]) {
        mMap[k].subsNew += 1;
        if (s.planType === 'PREMIUM' || s.planType === 'LIFETIME') mMap[k].subsPremium += 1;
      }
    }
    for (const v of pubVisitsTimeline) {
      const k = new Date(v.visitedAt).toISOString().slice(0, 7);
      if (mMap[k]) {
        mMap[k].visits += 1;
        if (v.isUnique) mMap[k].uniqueVisits += 1;
      }
    }
    for (const l of pubLeadsTimeline) {
      const k = new Date(l.createdAt).toISOString().slice(0, 7);
      if (mMap[k]) mMap[k].leads += 1;
    }

    const portalMonthlyRev = (pk) =>
      verifiedTxns.filter((t) => t.portalKey === pk && new Date(t.paidAt || t.createdAt) >= monthStart).reduce((s, t) => s + t.netAmount, 0);

    res.json({
      range: { key: range, start, end },
      kpis: {
        totalRegisteredUsers,
        totalActiveUsers,
        totalBusinesses: companies + proWorkspaces + qbBusinesses,
        totalEmployees: allErpTotal + allProTotal + platformEmployees,
        totalPortals: portals.length,
        activePortals: portals.filter((p) => p.isEnabled).length,
        totalRevenue,
        monthlyRevenue,
        totalSubscriptions: allSubs.length,
        activePremiumAccounts,
        freeAccounts,
        trialAccounts,
        expiredAccounts,
        totalStorageBytes,
        totalStorageUsedMb,
        allocatedStorageMb,
        totalAvailableStorageMb,
        totalGeneratedBills: totalErpInvoicesAll + totalQbInvoicesAll,
        totalCaClients: proClients,
        totalCaWorkspaces: proWorkspaces,
        totalWarehouseBranches: warehouses,
        totalBranches: branches,
        totalBillNitiBusinesses: qbBusinesses,
        totalUploadedFiles: proDocs + qbFiles + platformFiles,
        suspendedAccounts: totalSuspendedAccounts,
        pendingApprovals: pendingErpUsers
      },
      portalCards: {
        CA_AUDIT: {
          portalKey: 'CA_AUDIT',
          name: 'CA Audit Portal',
          workspaces: proWorkspaces,
          employees: allProTotal,
          clients: proClients,
          activeAudits: proActiveEngagements,
          completedReports: proCompletedReports,
          monthlyRevenue: portalMonthlyRev('CA_AUDIT'),
          storageBytes: proDisk.bytes
        },
        WAREHOUSE_ERP: {
          portalKey: 'WAREHOUSE_ERP',
          name: 'Warehouse ERP',
          businesses: companies,
          branches,
          warehouses,
          employees: allErpTotal,
          activeSubscriptions: allSubs.filter((s) => s.portalKey === 'WAREHOUSE_ERP' && s.status === 'ACTIVE').length,
          monthlyRevenue: portalMonthlyRev('WAREHOUSE_ERP'),
          storageBytes: 0
        },
        BILLNITI: {
          portalKey: 'BILLNITI',
          name: 'BillNiti Quick Billing',
          businesses: qbBusinesses,
          billsGenerated: totalQbInvoicesAll,
          customers: qbCustomers,
          activeUsers: activeQbProfiles,
          premiumUsers: allSubs.filter((s) => s.portalKey === 'BILLNITI' && (s.planType === 'PREMIUM' || s.planType === 'LIFETIME') && s.status === 'ACTIVE').length,
          monthlyRevenue: portalMonthlyRev('BILLNITI'),
          storageBytes: qbDisk.bytes
        },
        PUBLIC_WEBSITE: {
          portalKey: 'PUBLIC_WEBSITE',
          name: 'Public Website & Marketing',
          visitors: pubVisitsTotal,
          uniqueVisitors: pubUniqueVisits,
          pageViews: pubVisitsTotal,
          leadsGenerated: pubLeadsTotal,
          demoRequests: pubLeadsDemo,
          contactSubmissions: pubLeadsContact,
          storageBytes: platDisk.bytes,
          activeCampaigns: allAds.filter((a) => a.status === 'ACTIVE').length
        }
      },
      periodActivity: {
        newErpUsers: erpUsers,
        newCaUsers: proUsers,
        newBillNitiUsers: qbProfiles,
        newErpInvoices: erpInvoices,
        newBillNitiInvoices: qbInvoices
      },
      charts: {
        userRegistrationGrowth: months.map(({ month, erpUsers: e, caUsers: c, billNitiUsers: b }) => ({
          month, WarehouseERP: e, CAAudit: c, BillNiti: b, Total: e + c + b
        })),
        revenueTimeline: months.map(({ month, caRevenue, erpRevenue, billNitiRevenue }) => ({
          month, CAAudit: caRevenue, WarehouseERP: erpRevenue, BillNiti: billNitiRevenue, Total: caRevenue + erpRevenue + billNitiRevenue
        })),
        subscriptionGrowth: months.map(({ month, subsNew, subsPremium }) => ({
          month, TotalSubscriptions: subsNew, Premium: subsPremium
        })),
        storageUsageByPortal: [
          { portal: 'BillNiti PDFs & Assets', mb: Number((qbDisk.bytes / (1024 * 1024)).toFixed(2)), bytes: qbDisk.bytes, files: qbDisk.files },
          { portal: 'CA Audit Vault', mb: Number((proDisk.bytes / (1024 * 1024)).toFixed(2)), bytes: proDisk.bytes, files: proDisk.files },
          { portal: 'Platform & Website', mb: Number((platDisk.bytes / (1024 * 1024)).toFixed(2)), bytes: platDisk.bytes, files: platDisk.files }
        ],
        freeVsPremiumUsers: [
          { name: 'Premium / Lifetime', value: activePremiumAccounts },
          { name: 'Free Accounts', value: freeAccounts },
          { name: 'Trial Accounts', value: trialAccounts },
          { name: 'Expired Accounts', value: expiredAccounts }
        ],
        offerUsage: allOffers.slice(0, 8).map((o) => ({
          code: o.offerCode,
          used: o.usedCount,
          allocated: allAllocations.filter((a) => a.offerId === o.id).length
        })),
        websiteTraffic: months.map(({ month, visits, uniqueVisits, leads }) => ({
          month, PageViews: visits, UniqueVisitors: uniqueVisits, Leads: leads
        })),
        adPerformance: allAds.slice(0, 8).map((a) => ({
          name: a.adCode,
          Impressions: a.impressions,
          Clicks: a.clicks
        })),
        portalUserDistribution: [
          { name: 'Warehouse ERP', value: allErpTotal },
          { name: 'CA Audit Pro', value: allProTotal + proClientPortalUsers },
          { name: 'BillNiti Quick Billing', value: allQbTotal },
          { name: 'Super Admin & Staff', value: superAdmins + platformEmployees }
        ],
        monthlyInvoiceGeneration: months.map(({ month, erpInvoices: e, billNitiInvoices: b }) => ({
          month, WarehouseERP: e, BillNiti: b, Total: e + b
        })),
        activeVsInactiveBusinesses: [
          { category: 'ERP Companies', Active: activeCompanies, Inactive: companies - activeCompanies },
          { category: 'BillNiti Shops', Active: activeQbBusinesses, Inactive: qbBusinesses - activeQbBusinesses },
          { category: 'CA Workspaces', Active: proWorkspaces, Inactive: 0 }
        ],
        portalUsageStats: [
          { portal: 'Warehouse ERP', Users: allErpTotal, Businesses: companies, Records: erpInvoices + branches },
          { portal: 'CA Audit Portal', Users: allProTotal, Businesses: proWorkspaces, Records: proClients + proDocs },
          { portal: 'BillNiti Billing', Users: allQbTotal, Businesses: qbBusinesses, Records: qbInvoices + qbFiles }
        ]
      },
      employeeAccess: req.superAdmin.accountType === 'EMPLOYEE'
        ? {
            assignedPortals: req.superAdmin.assignedPortals || [],
            portalAccesses: req.superAdmin.portalAccesses || [],
            activePortalMap: req.superAdmin.activePortalMap || {}
          }
        : null
    });
  } catch (err) {
    next(err);
  }
});

// 2. PORTAL MANAGEMENT
router.get('/portals', async (_req, res, next) => {
  try {
    const [portals, modules] = await Promise.all([
      prisma.platformPortal.findMany({ orderBy: { displayOrder: 'asc' } }),
      prisma.platformModule.findMany({ orderBy: { displayOrder: 'asc' } })
    ]);

    const stats = {
      WAREHOUSE_ERP: {
        users: await prisma.user.count(),
        activeUsers: await prisma.user.count({ where: { isActive: true, isDeleted: false } }),
        pendingUsers: await prisma.employeeRegistrationRequest.count({ where: { status: 'PENDING_APPROVAL' } }),
        businesses: await prisma.company.count(),
        storageBytes: 0
      },
      CA_AUDIT: {
        users: await prisma.proUser.count(),
        activeUsers: await prisma.proUser.count({ where: { isActive: true, isDeleted: false } }),
        pendingUsers: 0,
        businesses: await prisma.proWorkspace.count(),
        storageBytes: getDirStats(PRO_VAULT_ROOT).bytes
      },
      BILLNITI: {
        users: await prisma.quickBillingProfile.count(),
        activeUsers: await prisma.quickBillingProfile.count({ where: { isActive: true } }),
        pendingUsers: 0,
        businesses: await prisma.billingBusiness.count(),
        storageBytes: getDirStats(QB_UPLOAD_DIR).bytes
      },
      PUBLIC_WEBSITE: {
        users: 0,
        activeUsers: 0,
        pendingUsers: 0,
        businesses: 1,
        storageBytes: getDirStats(PLATFORM_UPLOAD_DIR).bytes
      }
    };

    res.json({
      portals: portals.map((p) => ({
        ...p,
        stats: stats[p.key] || { users: 0, activeUsers: 0, pendingUsers: 0, businesses: 0, storageBytes: 0 },
        moduleCount: modules.filter((m) => m.portalKey === p.key).length
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.get('/portals/:key', async (req, res, next) => {
  try {
    const key = String(req.params.key).toUpperCase();
    assertEmployeePortalAccess(req.superAdmin, key, 'view');
    const portal = await prisma.platformPortal.findUnique({ where: { key } });
    if (!portal) throw new AppError('Portal not found', 404, 'SA_PORTAL_NOT_FOUND');

    const [modules, recentLogs] = await Promise.all([
      prisma.platformModule.findMany({ where: { portalKey: key }, include: { category: true }, orderBy: { displayOrder: 'asc' } }),
      prisma.platformAuditLog.findMany({ where: { portalKey: key }, orderBy: { createdAt: 'desc' }, take: 25 })
    ]);

    let registeredUsers = [];
    let businesses = [];
    let storageBytes = 0;

    if (key === 'WAREHOUSE_ERP') {
      registeredUsers = await prisma.user.findMany({
        select: { id: true, uid: true, fullName: true, email: true, userType: true, isActive: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 40
      });
      businesses = await prisma.company.findMany({ select: { id: true, companyCode: true, name: true, isActive: true, createdAt: true }, take: 40 });
    } else if (key === 'CA_AUDIT') {
      registeredUsers = await prisma.proUser.findMany({
        select: { id: true, employeeId: true, fullName: true, email: true, roleKey: true, isActive: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 40
      });
      businesses = await prisma.proWorkspace.findMany({ select: { id: true, workspaceCode: true, firmName: true, isActive: true, createdAt: true }, take: 40 });
      storageBytes = getDirStats(PRO_VAULT_ROOT).bytes;
    } else if (key === 'BILLNITI') {
      registeredUsers = await prisma.quickBillingProfile.findMany({
        select: { id: true, fullName: true, email: true, mobile: true, sourcePortal: true, isActive: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 40
      });
      businesses = await prisma.billingBusiness.findMany({ select: { id: true, businessCode: true, businessName: true, gstStatus: true, isActive: true, createdAt: true }, take: 40 });
      storageBytes = getDirStats(QB_UPLOAD_DIR).bytes;
    }

    res.json({ portal, modules, registeredUsers, businesses, recentLogs, storageBytes });
  } catch (err) {
    next(err);
  }
});

router.patch('/portals/:key', requireSaPermission('Control', 'edit'), async (req, res, next) => {
  try {
    const key = String(req.params.key).toUpperCase();
    const portal = await prisma.platformPortal.findUnique({ where: { key } });
    if (!portal) throw new AppError('Portal not found', 404, 'SA_PORTAL_NOT_FOUND');

    const body = z.object({
      name: z.string().min(2).optional(),
      tagline: z.string().optional().nullable(),
      description: z.string().optional().nullable(),
      icon: z.string().optional(),
      routePath: z.string().optional(),
      loginRoute: z.string().optional(),
      isEnabled: z.boolean().optional(),
      showOnHomepage: z.boolean().optional(),
      allowRegistration: z.boolean().optional(),
      allowLogin: z.boolean().optional(),
      maintenanceMode: z.boolean().optional(),
      maintenanceMessage: z.string().optional().nullable(),
      trialEnabled: z.boolean().optional(),
      subscriptionRequired: z.boolean().optional(),
      announcementText: z.string().optional().nullable(),
      announcementActive: z.boolean().optional(),
      displayOrder: z.coerce.number().int().optional(),
      accessPolicyJson: z.record(z.any()).optional(),
      settingsJson: z.record(z.any()).optional()
    }).parse(req.body);

    const updated = await prisma.platformPortal.update({ where: { key }, data: body });
    invalidatePortalCache();
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: key,
      action: body.isEnabled === false ? 'PORTAL_DISABLED' : body.isEnabled === true ? 'PORTAL_ENABLED' : 'PORTAL_UPDATED',
      targetType: 'PlatformPortal',
      targetId: updated.id,
      detailsJson: body,
      ipAddress: req.ip
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// 3. CATEGORY & MODULE HIERARCHY MANAGEMENT
router.get('/categories', async (_req, res, next) => {
  try {
    const categories = await prisma.platformCategory.findMany({
      include: { _count: { select: { modules: true } } },
      orderBy: { displayOrder: 'asc' }
    });
    res.json({ categories });
  } catch (err) {
    next(err);
  }
});

router.post('/categories', async (req, res, next) => {
  try {
    const body = z.object({
      key: z.string().min(2).max(50).optional(),
      name: z.string().min(2),
      description: z.string().optional().nullable(),
      icon: z.string().default('FolderTree'),
      displayOrder: z.coerce.number().int().default(10)
    }).parse(req.body);
    const key = (body.key || `CAT_${body.name.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase()}`).slice(0, 50);
    const created = await prisma.platformCategory.create({ data: { ...body, key } });
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      action: 'CATEGORY_CREATED',
      targetType: 'PlatformCategory',
      targetId: created.id,
      detailsJson: created,
      ipAddress: req.ip
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/categories/:id', async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(2).optional(),
      description: z.string().optional().nullable(),
      icon: z.string().optional(),
      displayOrder: z.coerce.number().int().optional(),
      isActive: z.boolean().optional()
    }).parse(req.body);
    const updated = await prisma.platformCategory.update({ where: { id: req.params.id }, data: body });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/categories/:id', async (req, res, next) => {
  try {
    const depCount = await prisma.platformModule.count({ where: { categoryId: req.params.id } });
    if (depCount > 0) {
      throw new AppError(`Category has ${depCount} linked module(s). Move or deactivate them before deleting.`, 409, 'SA_CATEGORY_HAS_MODULES');
    }
    await prisma.platformCategory.delete({ where: { id: req.params.id } });
    res.json({ message: 'Category deleted cleanly' });
  } catch (err) {
    next(err);
  }
});

router.get('/modules', async (req, res, next) => {
  try {
    const { portalKey, categoryId, search } = req.query;
    const modules = await prisma.platformModule.findMany({
      where: {
        ...(portalKey && portalKey !== 'ALL' ? { portalKey: String(portalKey) } : {}),
        ...(categoryId && categoryId !== 'ALL' ? { categoryId: String(categoryId) } : {}),
        ...(search ? { OR: [{ name: { contains: String(search), mode: 'insensitive' } }, { key: { contains: String(search), mode: 'insensitive' } }] } : {})
      },
      include: { category: true, parentModule: true, submodules: true },
      orderBy: [{ portalKey: 'asc' }, { displayOrder: 'asc' }]
    });
    res.json({ modules });
  } catch (err) {
    next(err);
  }
});

router.post('/modules', async (req, res, next) => {
  try {
    const body = z.object({
      portalKey: z.string().min(2),
      categoryId: z.string().optional().nullable(),
      parentModuleId: z.string().optional().nullable(),
      key: z.string().min(2).max(60).optional(),
      name: z.string().min(2),
      description: z.string().optional().nullable(),
      icon: z.string().default('Box'),
      routePath: z.string().optional().nullable(),
      displayOrder: z.coerce.number().int().default(10),
      isActive: z.boolean().default(true),
      isVisible: z.boolean().default(true),
      allowedRolesJson: z.array(z.string()).default(['*']),
      dependenciesJson: z.array(z.string()).default([])
    }).parse(req.body);

    const key = (body.key || `${body.portalKey.toLowerCase()}.${body.name.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase()}`).slice(0, 60);
    const created = await prisma.platformModule.create({
      data: { ...body, key, categoryId: body.categoryId || null, parentModuleId: body.parentModuleId || null }
    });
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: body.portalKey,
      moduleKey: created.key,
      action: 'MODULE_CREATED',
      targetType: 'PlatformModule',
      targetId: created.id,
      ipAddress: req.ip
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/modules/:id', async (req, res, next) => {
  try {
    const body = z.object({
      categoryId: z.string().optional().nullable(),
      parentModuleId: z.string().optional().nullable(),
      name: z.string().min(2).optional(),
      description: z.string().optional().nullable(),
      icon: z.string().optional(),
      routePath: z.string().optional().nullable(),
      displayOrder: z.coerce.number().int().optional(),
      isActive: z.boolean().optional(),
      isVisible: z.boolean().optional(),
      allowedRolesJson: z.array(z.string()).optional(),
      dependenciesJson: z.array(z.string()).optional()
    }).parse(req.body);

    const updated = await prisma.platformModule.update({ where: { id: req.params.id }, data: body });
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: updated.portalKey,
      moduleKey: updated.key,
      action: body.isActive === false ? 'MODULE_DEACTIVATED' : body.isActive === true ? 'MODULE_ACTIVATED' : 'MODULE_UPDATED',
      targetType: 'PlatformModule',
      targetId: updated.id,
      detailsJson: body,
      ipAddress: req.ip
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/modules/:id', async (req, res, next) => {
  try {
    const subCount = await prisma.platformModule.count({ where: { parentModuleId: req.params.id } });
    if (subCount > 0) {
      throw new AppError(`Module has ${subCount} active submodule(s). Remove or detach submodules before deleting, or deactivate instead.`, 409, 'SA_MODULE_HAS_SUBMODULES');
    }
    const mod = await prisma.platformModule.delete({ where: { id: req.params.id } });
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: mod.portalKey,
      moduleKey: mod.key,
      action: 'MODULE_DELETED',
      targetType: 'PlatformModule',
      targetId: mod.id,
      ipAddress: req.ip
    });
    res.json({ message: 'Module deleted cleanly' });
  } catch (err) {
    next(err);
  }
});

export default router;
