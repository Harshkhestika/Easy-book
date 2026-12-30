import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';

export const FOUR_PORTAL_KEYS = ['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE'];

export const PORTAL_MODULES_CATALOG = {
  CA_AUDIT: [
    'DATABASE', 'USERS', 'CLIENT_COMPANIES', 'AUDIT_ENGAGEMENTS',
    'FINANCIALS', 'REPORTS', 'REVENUE', 'ADS', 'UPDATES', 'ACTIVITY', 'STORAGE', 'OFFERS'
  ],
  WAREHOUSE_ERP: [
    'DATABASE', 'USERS', 'BRANCHES', 'WAREHOUSES', 'INVENTORY',
    'BILLING', 'HR_PAYROLL', 'REVENUE', 'ADS', 'UPDATES', 'ACTIVITY', 'STORAGE', 'OFFERS'
  ],
  BILLNITI: [
    'DATABASE', 'USERS', 'BUSINESS_PROFILES', 'INVOICES',
    'REVENUE', 'ADS', 'UPDATES', 'ACTIVITY', 'STORAGE', 'OFFERS'
  ],
  PUBLIC_WEBSITE: [
    'DATABASE', 'HOMEPAGE', 'LEADS', 'ADS', 'CAMPAIGNS',
    'SEO', 'UPDATES', 'ACTIVITY', 'STORAGE', 'OFFERS'
  ]
};

export const WRITE_ACTIONS = new Set([
  'create', 'edit', 'delete', 'approve', 'deactivate', 'import',
  'restore', 'publish', 'pause', 'uploadMedia', 'manageOffers', 'manageCampaigns', 'manage'
]);

export function normalizePortalKey(val) {
  if (!val) return null;
  const up = String(val).trim().toUpperCase();
  return FOUR_PORTAL_KEYS.includes(up) ? up : null;
}

/**
 * Computes live portal access state for a PlatformEmployee, expiring temporary grants whose validUntil passed.
 */
export async function syncAndComputeEmployeeAccess(employee, { syncDb = true } = {}) {
  if (!employee) {
    return {
      assignedPortals: [],
      portalAccesses: [],
      activePortalMap: {}
    };
  }

  let rows = Array.isArray(employee.portalAccesses)
    ? employee.portalAccesses
    : await prisma.platformEmployeePortalAccess.findMany({
        where: { employeeId: employee.id },
        orderBy: { createdAt: 'asc' }
      });

  const now = new Date();
  const expiredIds = [];

  for (const r of rows) {
    if (
      r.status === 'ACTIVE' &&
      r.accessType === 'TEMPORARY' &&
      r.validUntil &&
      new Date(r.validUntil) < now
    ) {
      expiredIds.push(r.id);
      r.status = 'EXPIRED';
    }
  }

  if (syncDb && expiredIds.length > 0) {
    await prisma.platformEmployeePortalAccess.updateMany({
      where: { id: { in: expiredIds }, status: 'ACTIVE' },
      data: { status: 'EXPIRED' }
    }).catch(() => {});
  }

  const activePortalMap = {};
  const assignedPortals = [];

  if (rows.length > 0) {
    for (const r of rows) {
      if (r.status !== 'ACTIVE') continue;
      if (r.validFrom && new Date(r.validFrom) > now) continue;
      if (r.validUntil && new Date(r.validUntil) < now) continue;
      assignedPortals.push(r.portalKey);
      activePortalMap[r.portalKey] = {
        id: r.id,
        portalKey: r.portalKey,
        modules: Array.isArray(r.modulesJson) ? r.modulesJson : [],
        permissions: r.permissionsJson && typeof r.permissionsJson === 'object' ? r.permissionsJson : {},
        readOnly: Boolean(r.readOnly),
        accessType: r.accessType || 'PERMANENT',
        validFrom: r.validFrom,
        validUntil: r.validUntil,
        status: r.status
      };
    }
  } else {
    // Legacy compatibility fallback only when zero relational PlatformEmployeePortalAccess rows exist
    const legacyPortals = Array.isArray(employee.assignedPortalsJson) ? employee.assignedPortalsJson : [];
    const legacyModules = Array.isArray(employee.assignedModulesJson) ? employee.assignedModulesJson : [];
    for (const pk of legacyPortals) {
      const cleanPk = normalizePortalKey(pk);
      if (!cleanPk) continue;
      assignedPortals.push(cleanPk);
      activePortalMap[cleanPk] = {
        id: null,
        portalKey: cleanPk,
        modules: legacyModules,
        permissions: {},
        readOnly: false,
        accessType: 'PERMANENT',
        validFrom: null,
        validUntil: null,
        status: 'ACTIVE'
      };
    }
  }

  return {
    assignedPortals,
    portalAccesses: rows.map((r) => ({
      id: r.id,
      portalKey: r.portalKey,
      modules: Array.isArray(r.modulesJson) ? r.modulesJson : [],
      permissions: r.permissionsJson || {},
      readOnly: Boolean(r.readOnly),
      accessType: r.accessType,
      validFrom: r.validFrom,
      validUntil: r.validUntil,
      status: r.status,
      assignedByName: r.assignedByName,
      revokedByName: r.revokedByName,
      revokedAt: r.revokedAt
    })),
    activePortalMap
  };
}

/**
 * Throws 403 if an EMPLOYEE actor does not hold active access to portalKey,
 * or attempts a write operation on a readOnly portal assignment.
 */
export function assertEmployeePortalAccess(actor, rawPortalKey, actionOrMethod = 'GET') {
  if (!actor || actor.accountType !== 'EMPLOYEE') return;
  const portalKey = normalizePortalKey(rawPortalKey);
  if (!portalKey) return;

  const grant = actor.activePortalMap?.[portalKey];
  if (!grant) {
    throw new AppError(
      `Portal access denied: not authorized or assignment revoked/expired for ${portalKey}`,
      403,
      'SA_PORTAL_ACCESS_DENIED'
    );
  }

  const norm = String(actionOrMethod || 'GET').toUpperCase();
  const isWriteMethod = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(norm) || WRITE_ACTIONS.has(String(actionOrMethod || '').trim());
  if (grant.readOnly && isWriteMethod) {
    throw new AppError(
      `Read-only restriction: write action blocked on ${portalKey}`,
      403,
      'SA_READ_ONLY_PORTAL'
    );
  }
}

/**
 * Returns active Super Employees assigned to a specific portal for automatic display
 * inside that portal's own Employee Management section ("Super Employees" category).
 * Never returns passwordHash or tokens.
 */
export async function getSuperEmployeesForPortal(portalKey) {
  const cleanPk = normalizePortalKey(portalKey);
  if (!cleanPk) return [];

  const allEmployees = await prisma.platformEmployee.findMany({
    where: { status: 'ACTIVE', isSuperEmployee: true },
    include: {
      designation: { select: { id: true, name: true, code: true } },
      portalAccesses: true
    },
    orderBy: { createdAt: 'desc' }
  });

  const results = [];
  for (const emp of allEmployees) {
    const computed = await syncAndComputeEmployeeAccess(emp, { syncDb: true });
    const grant = computed.activePortalMap[cleanPk];
    if (!grant) continue;

    const grantedFeatures = Object.entries(emp.permissionsMatrixJson || {})
      .filter(([, acts]) => acts && Object.values(acts).some(Boolean))
      .map(([feat]) => feat);

    results.push({
      id: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      email: emp.email,
      mobile: emp.mobile,
      designation: emp.designation?.name || 'Super Employee',
      designationCode: emp.designation?.code || null,
      department: emp.department,
      category: 'Super Employees',
      source: 'SUPER_ADMIN_CENTRAL',
      portalKey: cleanPk,
      readOnly: Boolean(grant.readOnly),
      accessType: grant.accessType || 'PERMANENT',
      validFrom: grant.validFrom,
      validUntil: grant.validUntil,
      allowedModules: grant.modules || [],
      portalPermissions: grant.permissions || {},
      grantedFeatures,
      assignedPortals: computed.assignedPortals,
      joiningDate: emp.joiningDate,
      lastLoginAt: emp.lastLoginAt,
      status: emp.status
    });
  }
  return results;
}
