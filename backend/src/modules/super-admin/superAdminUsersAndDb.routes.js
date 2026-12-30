import bcrypt from 'bcryptjs';
import express from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { authenticateSuperAdmin, recordPlatformAudit } from './superAdmin.middleware.js';

const router = express.Router();
router.use(authenticateSuperAdmin);

// 1. UNIFIED CROSS-PORTAL USER DIRECTORY + SEGMENTS
router.get('/users', async (req, res, next) => {
  try {
    const { portal = 'ALL', segment = 'ALL', status = 'ALL', search = '', fromDate = '', toDate = '' } = req.query;

    const [superAdmins, erpUsers, proUsers, proClientsPortal, qbProfiles] = await Promise.all([
      prisma.superAdmin.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.user.findMany({
        include: {
          company: { select: { id: true, name: true, companyCode: true } },
          branchAssignments: { include: { branch: { select: { id: true, name: true, branchType: true } } }, take: 1 },
          role: { select: { name: true } }
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.proUser.findMany({
        include: { workspace: { select: { id: true, firmName: true, workspaceCode: true } }, role: { select: { name: true } } },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.proClientPortalAccess.findMany({
        include: { client: { select: { id: true, companyName: true } }, workspace: { select: { firmName: true } } },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.quickBillingProfile.findMany({
        include: { ownedBusinesses: { select: { id: true, businessName: true, businessCode: true } } },
        orderBy: { createdAt: 'desc' }
      })
    ]);

    const normalized = [];

    for (const sa of superAdmins) {
      normalized.push({
        id: sa.id,
        uid: sa.uid,
        name: sa.fullName,
        email: sa.email,
        mobile: sa.mobile || '—',
        accountType: 'Super Admin',
        segmentKey: 'SUPER_ADMINS',
        portal: 'SUPER_ADMIN',
        portalLabel: 'Super Admin',
        businessName: 'BillMaster Platform',
        registrationDate: sa.createdAt,
        lastLogin: sa.lastLoginAt,
        status: sa.isActive ? 'ACTIVE' : 'SUSPENDED'
      });
    }

    for (const u of erpUsers) {
      const isOwner = u.userType === 'OWNER';
      const isWh = u.branchAssignments?.[0]?.branch?.branchType === 'WAREHOUSE';
      const seg = isOwner ? 'WAREHOUSE_OWNERS' : 'WAREHOUSE_EMPLOYEES';
      const acctStatus = u.isDeleted ? 'DELETED' : !u.isActive ? 'SUSPENDED' : 'ACTIVE';
      normalized.push({
        id: u.id,
        uid: u.uid,
        name: u.fullName,
        email: u.email,
        mobile: u.mobile || '—',
        accountType: u.role?.name || u.userType,
        segmentKey: isOwner ? 'BUSINESS_OWNERS' : seg,
        altSegmentKey: seg,
        portal: 'WAREHOUSE_ERP',
        portalLabel: isWh ? 'Warehouse ERP' : 'Main ERP / Branch',
        businessName: u.company?.name || '—',
        registrationDate: u.createdAt,
        lastLogin: u.lastLoginAt,
        status: acctStatus
      });
    }

    for (const pu of proUsers) {
      const isProOwner = pu.isOwner || pu.roleKey === 'WORKSPACE_OWNER';
      normalized.push({
        id: pu.id,
        uid: pu.employeeId,
        name: pu.fullName,
        email: pu.email,
        mobile: pu.mobile || '—',
        accountType: pu.role?.name || pu.roleKey,
        segmentKey: isProOwner ? 'CA_PROFESSIONALS' : 'CA_EMPLOYEES',
        altSegmentKey: isProOwner ? 'CA_PROFESSIONALS' : 'CA_EMPLOYEES',
        portal: 'CA_AUDIT',
        portalLabel: 'CA Audit Portal',
        businessName: pu.workspace?.firmName || '—',
        registrationDate: pu.createdAt,
        lastLogin: pu.lastLoginAt,
        status: !pu.isActive || pu.isDeleted ? 'SUSPENDED' : 'ACTIVE'
      });
    }

    for (const cp of proClientsPortal) {
      normalized.push({
        id: cp.id,
        uid: cp.loginId || 'CLIENT',
        name: cp.contactName,
        email: cp.email,
        mobile: '—',
        accountType: 'Client Viewer (Read-Only)',
        segmentKey: 'CA_CLIENTS',
        portal: 'CA_AUDIT',
        portalLabel: 'CA Client Portal',
        businessName: cp.client?.companyName || cp.workspace?.firmName || '—',
        registrationDate: cp.createdAt,
        lastLogin: cp.lastLoginAt,
        status: cp.isEnabled ? 'ACTIVE' : 'SUSPENDED'
      });
    }

    for (const qb of qbProfiles) {
      normalized.push({
        id: qb.id,
        uid: qb.sourcePortal,
        name: qb.fullName,
        email: qb.email,
        mobile: qb.mobile || '—',
        accountType: `BillNiti Owner (${qb.ownedBusinesses.length} shop${qb.ownedBusinesses.length === 1 ? '' : 's'})`,
        segmentKey: 'BILLNITI_USERS',
        portal: 'BILLNITI',
        portalLabel: 'BillNiti Quick Billing',
        businessName: qb.ownedBusinesses[0]?.businessName || 'Not Configured',
        registrationDate: qb.createdAt,
        lastLogin: qb.lastLoginAt,
        status: qb.isActive ? 'ACTIVE' : 'SUSPENDED'
      });
    }

    const q = String(search || '').trim().toLowerCase();
    const filtered = normalized.filter((u) => {
      if (portal !== 'ALL' && u.portal !== portal) return false;
      if (segment !== 'ALL' && u.segmentKey !== segment && u.altSegmentKey !== segment) return false;
      if (status !== 'ALL' && u.status !== status) return false;
      if (fromDate && new Date(u.registrationDate) < new Date(String(fromDate))) return false;
      if (toDate && new Date(u.registrationDate) > new Date(`${String(toDate)}T23:59:59.999Z`)) return false;
      if (q) {
        return (
          String(u.name).toLowerCase().includes(q) ||
          String(u.email).toLowerCase().includes(q) ||
          String(u.uid).toLowerCase().includes(q) ||
          String(u.businessName).toLowerCase().includes(q)
        );
      }
      return true;
    });

    res.json({ total: filtered.length, users: filtered });
  } catch (err) {
    next(err);
  }
});

// Create New Super Admin Account
router.post('/users/super-admins', async (req, res, next) => {
  try {
    const body = z.object({
      fullName: z.string().min(2),
      email: z.string().email(),
      mobile: z.string().optional().nullable(),
      password: z.string().min(8),
      permissionsJson: z.array(z.string()).default(['*'])
    }).parse(req.body);

    const existing = await prisma.superAdmin.findUnique({ where: { email: body.email.toLowerCase() } });
    if (existing) throw new AppError('Super Admin email already exists', 409, 'SA_EMAIL_EXISTS');

    const count = await prisma.superAdmin.count();
    const uid = `SA-${String(count + 1).padStart(4, '0')}`;
    const created = await prisma.superAdmin.create({
      data: {
        uid,
        fullName: body.fullName.trim(),
        email: body.email.trim().toLowerCase(),
        mobile: body.mobile?.trim() || null,
        passwordHash: await bcrypt.hash(body.password, 10),
        role: 'SUPER_ADMIN',
        permissionsJson: body.permissionsJson
      }
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      action: 'SUPER_ADMIN_CREATED',
      targetType: 'SuperAdmin',
      targetId: created.id,
      ipAddress: req.ip
    });

    res.status(201).json({ id: created.id, uid: created.uid, fullName: created.fullName, email: created.email });
  } catch (err) {
    next(err);
  }
});

// Platform-Level Activate / Suspend / Restore User (never deletes records or alters business-owner internal role trees)
router.patch('/users/:portalKey/:userId/status', async (req, res, next) => {
  try {
    const portalKey = String(req.params.portalKey).toUpperCase();
    const userId = req.params.userId;
    const { active, reason = 'Platform moderation action' } = z.object({
      active: z.boolean(),
      reason: z.string().optional()
    }).parse(req.body);

    if (portalKey === 'SUPER_ADMIN') {
      if (userId === req.superAdmin.id && !active) {
        throw new AppError('You cannot suspend your own active Super Admin session', 400, 'SA_SELF_SUSPEND_BLOCKED');
      }
      await prisma.superAdmin.update({
        where: { id: userId },
        data: { isActive: active, ...(active ? {} : { tokenVersion: { increment: 1 } }) }
      });
    } else if (portalKey === 'WAREHOUSE_ERP') {
      await prisma.user.update({
        where: { id: userId },
        data: {
          isActive: active,
          ...(active ? {} : { tokenVersion: { increment: 1 } })
        }
      });
      if (!active) {
        await prisma.userSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      }
    } else if (portalKey === 'CA_AUDIT') {
      const proU = await prisma.proUser.findUnique({ where: { id: userId } });
      if (proU) {
        await prisma.proUser.update({
          where: { id: userId },
          data: { isActive: active, ...(active ? {} : { tokenVersion: { increment: 1 } }) }
        });
        if (!active) {
          await prisma.proSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
        }
      } else {
        await prisma.proClientPortalAccess.update({
          where: { id: userId },
          data: { isEnabled: active }
        });
      }
    } else if (portalKey === 'BILLNITI') {
      await prisma.quickBillingProfile.update({
        where: { id: userId },
        data: { isActive: active, ...(active ? {} : { tokenVersion: { increment: 1 } }) }
      });
      if (!active) {
        await prisma.billingSession.updateMany({ where: { profileId: userId, revokedAt: null }, data: { revokedAt: new Date() } });
      }
    } else {
      throw new AppError('Unsupported portal key', 400, 'SA_INVALID_PORTAL');
    }

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey,
      action: active ? 'USER_ACTIVATED_OR_RESTORED' : 'USER_SUSPENDED',
      targetType: 'User',
      targetId: userId,
      detailsJson: { active, reason },
      ipAddress: req.ip
    });

    res.json({ message: active ? 'Account activated' : 'Account suspended & active sessions revoked', active });
  } catch (err) {
    next(err);
  }
});

// Businesses Summary Directory across all Portals
router.get('/businesses', async (_req, res, next) => {
  try {
    const [companies, workspaces, qbBusinesses] = await Promise.all([
      prisma.company.findMany({ include: { _count: { select: { branches: true, users: true, salesInvoices: true } } }, orderBy: { createdAt: 'desc' } }),
      prisma.proWorkspace.findMany({ include: { _count: { select: { users: true, clients: true, documents: true } } }, orderBy: { createdAt: 'desc' } }),
      prisma.billingBusiness.findMany({ include: { ownerProfile: { select: { fullName: true, email: true } }, _count: { select: { invoices: true, customers: true } } }, orderBy: { createdAt: 'desc' } })
    ]);
    res.json({ companies, workspaces, qbBusinesses });
  } catch (err) {
    next(err);
  }
});

// Permissions Matrix Overview (Platform & ERP Granular Catalog)
router.get('/permissions', async (_req, res, next) => {
  try {
    const [erpPerms, superAdmins, modules] = await Promise.all([
      prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { key: 'asc' }] }),
      prisma.superAdmin.findMany({ select: { id: true, uid: true, fullName: true, email: true, permissionsJson: true, isActive: true } }),
      prisma.platformModule.findMany({ select: { id: true, portalKey: true, key: true, name: true, allowedRolesJson: true, isActive: true } })
    ]);
    res.json({ erpPermissions: erpPerms, superAdmins, modulePermissions: modules });
  } catch (err) {
    next(err);
  }
});

// 2. DATABASE MANAGEMENT CENTER (Safe Predefined Prisma Groups — ZERO Raw SQL!)
const DB_GROUPS = [
  { key: 'users', label: 'ERP & Warehouse Users', module: 'Warehouse ERP', status: 'HEALTHY' },
  { key: 'pro_users', label: 'CA Audit Professionals & Staff', module: 'CA Audit Portal', status: 'HEALTHY' },
  { key: 'qb_profiles', label: 'BillNiti Quick Billing Profiles', module: 'BillNiti', status: 'HEALTHY' },
  { key: 'companies', label: 'ERP Companies / Businesses', module: 'Warehouse ERP', status: 'HEALTHY' },
  { key: 'branches', label: 'Branches', module: 'Warehouse ERP', status: 'HEALTHY' },
  { key: 'warehouses', label: 'Warehouses', module: 'Warehouse ERP', status: 'HEALTHY' },
  { key: 'pro_workspaces', label: 'CA Firm Workspaces', module: 'CA Audit Portal', status: 'HEALTHY' },
  { key: 'pro_clients', label: 'CA Audit Clients', module: 'CA Audit Portal', status: 'HEALTHY' },
  { key: 'pro_audits', label: 'Audit Engagements', module: 'CA Audit Portal', status: 'HEALTHY' },
  { key: 'pro_financials', label: 'CA Financial Ledger Entries', module: 'CA Audit Portal', status: 'HEALTHY' },
  { key: 'invoices', label: 'BillNiti & ERP Invoices', module: 'Sales & Billing', status: 'HEALTHY' },
  { key: 'customers', label: 'Customers (All Portals)', module: 'CRM & Sales', status: 'HEALTHY' },
  { key: 'suppliers', label: 'Suppliers (Warehouse ERP)', module: 'Purchases', status: 'HEALTHY' },
  { key: 'files', label: 'Uploaded File Metadata', module: 'File Manager', status: 'HEALTHY' },
  { key: 'permissions', label: 'Permissions Catalog', module: 'RBAC Security', status: 'HEALTHY' },
  { key: 'logs', label: 'Platform & Activity Logs', module: 'Monitoring', status: 'HEALTHY' }
];

router.get('/database/overview', async (_req, res, next) => {
  try {
    const counts = {
      users: await prisma.user.count(),
      pro_users: await prisma.proUser.count(),
      qb_profiles: await prisma.quickBillingProfile.count(),
      companies: await prisma.company.count(),
      branches: await prisma.branch.count({ where: { branchType: 'REGULAR' } }),
      warehouses: await prisma.branch.count({ where: { branchType: 'WAREHOUSE' } }),
      pro_workspaces: await prisma.proWorkspace.count(),
      pro_clients: await prisma.proClient.count(),
      pro_audits: await prisma.proAuditEngagement.count(),
      pro_financials: await prisma.proFinancialRecord.count(),
      invoices: (await prisma.salesInvoice.count()) + (await prisma.billingInvoice.count()),
      customers: (await prisma.customer.count()) + (await prisma.billingCustomer.count()),
      suppliers: await prisma.supplier.count(),
      files: (await prisma.billingStoredFile.count({ where: { status: { not: 'DELETED' } } })) + (await prisma.proClientDocument.count()) + (await prisma.platformFile.count({ where: { status: { not: 'DELETED' } } })),
      permissions: await prisma.permission.count(),
      logs: (await prisma.platformAuditLog.count()) + (await prisma.billingActivityLog.count()) + (await prisma.proActivityLog.count())
    };

    const groups = DB_GROUPS.map((g) => ({
      ...g,
      recordCount: counts[g.key] ?? 0,
      lastChecked: new Date()
    }));

    res.json({ engine: 'PostgreSQL + Prisma ORM (Read-Only Safe Explorer)', groups });
  } catch (err) {
    next(err);
  }
});

router.get('/database/records/:groupKey', async (req, res, next) => {
  try {
    const { groupKey } = req.params;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;
    const search = String(req.query.search || '').trim();

    let total = 0;
    let records = [];

    if (groupKey === 'users') {
      const where = search ? { OR: [{ fullName: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }] } : {};
      [total, records] = await Promise.all([
        prisma.user.count({ where }),
        prisma.user.findMany({ where, skip, take: limit, select: { id: true, uid: true, fullName: true, email: true, userType: true, isActive: true, createdAt: true }, orderBy: { createdAt: 'desc' } })
      ]);
    } else if (groupKey === 'pro_users') {
      const where = search ? { OR: [{ fullName: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }] } : {};
      [total, records] = await Promise.all([
        prisma.proUser.count({ where }),
        prisma.proUser.findMany({ where, skip, take: limit, select: { id: true, employeeId: true, fullName: true, email: true, roleKey: true, isActive: true, createdAt: true }, orderBy: { createdAt: 'desc' } })
      ]);
    } else if (groupKey === 'qb_profiles') {
      const where = search ? { OR: [{ fullName: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }] } : {};
      [total, records] = await Promise.all([
        prisma.quickBillingProfile.count({ where }),
        prisma.quickBillingProfile.findMany({ where, skip, take: limit, select: { id: true, fullName: true, email: true, mobile: true, sourcePortal: true, isActive: true, createdAt: true }, orderBy: { createdAt: 'desc' } })
      ]);
    } else if (groupKey === 'companies') {
      [total, records] = await Promise.all([
        prisma.company.count(),
        prisma.company.findMany({ skip, take: limit, select: { id: true, companyCode: true, name: true, city: true, state: true, gstin: true, isActive: true, createdAt: true }, orderBy: { createdAt: 'desc' } })
      ]);
    } else if (groupKey === 'branches' || groupKey === 'warehouses') {
      const where = { branchType: groupKey === 'warehouses' ? 'WAREHOUSE' : 'REGULAR' };
      [total, records] = await Promise.all([
        prisma.branch.count({ where }),
        prisma.branch.findMany({ where, skip, take: limit, select: { id: true, branchCode: true, name: true, branchType: true, city: true, state: true, isActive: true, createdAt: true }, orderBy: { createdAt: 'desc' } })
      ]);
    } else if (groupKey === 'pro_workspaces') {
      [total, records] = await Promise.all([
        prisma.proWorkspace.count(),
        prisma.proWorkspace.findMany({ skip, take: limit, select: { id: true, workspaceCode: true, firmName: true, accountType: true, city: true, state: true, isActive: true, createdAt: true }, orderBy: { createdAt: 'desc' } })
      ]);
    } else if (groupKey === 'pro_clients') {
      [total, records] = await Promise.all([
        prisma.proClient.count(),
        prisma.proClient.findMany({ skip, take: limit, select: { id: true, clientCode: true, companyName: true, businessType: true, industry: true, defaultFyLabel: true, isActive: true, createdAt: true }, orderBy: { createdAt: 'desc' } })
      ]);
    } else if (groupKey === 'pro_audits') {
      [total, records] = await Promise.all([
        prisma.proAuditEngagement.count(),
        prisma.proAuditEngagement.findMany({ skip, take: limit, select: { id: true, engagementNo: true, name: true, auditType: true, auditPeriod: true, status: true, riskLevel: true, createdAt: true }, orderBy: { createdAt: 'desc' } })
      ]);
    } else if (groupKey === 'pro_financials') {
      [total, records] = await Promise.all([
        prisma.proFinancialRecord.count(),
        prisma.proFinancialRecord.findMany({ skip, take: limit, select: { id: true, entryNo: true, entryType: true, accountHead: true, debitAmount: true, creditAmount: true, entryDate: true }, orderBy: { entryDate: 'desc' } })
      ]);
    } else if (groupKey === 'invoices') {
      [total, records] = await Promise.all([
        prisma.billingInvoice.count(),
        prisma.billingInvoice.findMany({ skip, take: limit, select: { id: true, invoiceNo: true, invoiceType: true, invoiceStatus: true, paymentStatus: true, grandTotal: true, invoiceDate: true, isArchived: true }, orderBy: { invoiceDate: 'desc' } })
      ]);
    } else if (groupKey === 'customers') {
      [total, records] = await Promise.all([
        prisma.billingCustomer.count(),
        prisma.billingCustomer.findMany({ skip, take: limit, select: { id: true, name: true, mobile: true, gstStatus: true, state: true, isDeleted: true, createdAt: true }, orderBy: { createdAt: 'desc' } })
      ]);
    } else if (groupKey === 'suppliers') {
      [total, records] = await Promise.all([
        prisma.supplier.count(),
        prisma.supplier.findMany({ skip, take: limit, select: { id: true, name: true, phone: true, gstin: true, createdAt: true }, orderBy: { createdAt: 'desc' } })
      ]);
    } else if (groupKey === 'files') {
      [total, records] = await Promise.all([
        prisma.billingStoredFile.count(),
        prisma.billingStoredFile.findMany({ skip, take: limit, select: { id: true, fileName: true, fileType: true, mimeType: true, fileSize: true, status: true, createdAt: true }, orderBy: { createdAt: 'desc' } })
      ]);
    } else if (groupKey === 'permissions') {
      [total, records] = await Promise.all([
        prisma.permission.count(),
        prisma.permission.findMany({ skip, take: limit, orderBy: { key: 'asc' } })
      ]);
    } else if (groupKey === 'logs') {
      [total, records] = await Promise.all([
        prisma.platformAuditLog.count(),
        prisma.platformAuditLog.findMany({ skip, take: limit, orderBy: { createdAt: 'desc' } })
      ]);
    } else {
      throw new AppError('Unknown database inspection group', 404, 'SA_DB_GROUP_NOT_FOUND');
    }

    res.json({ groupKey, total, page, limit, records });
  } catch (err) {
    next(err);
  }
});

export default router;
