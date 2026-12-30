import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { ensurePlatformSeeded } from './superAdmin.seed.js';
import { assertEmployeePortalAccess, syncAndComputeEmployeeAccess } from './superEmployeeAccess.helper.js';

export const PLATFORM_UPLOAD_DIR = path.resolve(process.cwd(), 'platform_uploads');
export const PLATFORM_BACKUP_DIR = path.resolve(process.cwd(), 'platform_backups');
export const PLATFORM_AD_MEDIA_DIR = path.resolve(process.cwd(), 'platform_ad_media');
for (const d of [PLATFORM_UPLOAD_DIR, PLATFORM_BACKUP_DIR, PLATFORM_AD_MEDIA_DIR]) {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
}

export const SA_FEATURES = [
  'Dashboard', 'Employees', 'Database', 'Revenue',
  'Ads', 'Reports', 'Control', 'Support',
  'Updates', 'Storage', 'Offers', 'Activity',
  'Users', 'Security', 'Integrations', 'Backup', 'SoftwareInfo'
];

export const SA_ACTIONS = ['view', 'create', 'edit', 'delete', 'export', 'approve'];
export const SA_DB_GRANULAR_ACTIONS = [
  'view', 'viewSensitive', 'create', 'edit', 'deactivate',
  'delete', 'import', 'export', 'backup', 'restore', 'viewSchema'
];
export const SA_AD_GRANULAR_ACTIONS = [
  'view', 'create', 'edit', 'uploadMedia', 'manageOffers',
  'manageCampaigns', 'publish', 'pause', 'delete', 'viewAnalytics'
];

export function buildFullPermissionsMatrix(value = true) {
  const matrix = {};
  for (const feat of SA_FEATURES) {
    matrix[feat] = Object.fromEntries(SA_ACTIONS.map((a) => [a, value]));
  }
  return matrix;
}

export function issueSuperAdminTokens(account, accountType = 'SUPER_ADMIN') {
  const uid = accountType === 'EMPLOYEE' ? account.employeeCode : account.uid;
  const accessToken = jwt.sign(
    {
      sub: account.id,
      uid,
      email: account.email,
      accountType,
      tokenDomain: 'SUPER_ADMIN',
      tokenVersion: account.tokenVersion
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn || '15m' }
  );
  const refreshToken = jwt.sign(
    {
      sub: account.id,
      accountType,
      tokenDomain: 'SUPER_ADMIN_REFRESH',
      tokenVersion: account.tokenVersion
    },
    env.jwtRefreshSecret,
    { expiresIn: env.jwtRefreshExpiresIn || '7d' }
  );
  return { accessToken, refreshToken };
}

export async function authenticateSuperAdmin(req, _res, next) {
  try {
    await ensurePlatformSeeded();
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      throw new AppError('Super Admin authentication required', 401, 'SA_UNAUTHORIZED');
    }
    const token = header.slice(7);
    let payload;
    try {
      payload = jwt.verify(token, env.jwtAccessSecret);
    } catch {
      throw new AppError('Invalid or expired Super Admin session', 401, 'SA_TOKEN_EXPIRED');
    }

    if (payload.tokenDomain !== 'SUPER_ADMIN') {
      throw new AppError('Cross-portal token rejected for Super Admin control center', 403, 'SA_FORBIDDEN_DOMAIN');
    }

    if (payload.accountType === 'EMPLOYEE') {
      const emp = await prisma.platformEmployee.findUnique({
        where: { id: payload.sub },
        include: { designation: true, portalAccesses: true }
      });
      if (!emp || emp.status !== 'ACTIVE' || emp.tokenVersion !== payload.tokenVersion) {
        throw new AppError('Platform employee session revoked or account suspended', 401, 'SA_SESSION_REVOKED');
      }
      const computedAccess = await syncAndComputeEmployeeAccess(emp, { syncDb: true });
      req.saEmployee = emp;
      req.superAdmin = {
        id: emp.id,
        uid: emp.employeeCode,
        fullName: emp.fullName,
        email: emp.email,
        mobile: emp.mobile,
        role: emp.designation?.name || 'SUPER_EMPLOYEE',
        department: emp.department,
        accountType: 'EMPLOYEE',
        isSuperEmployee: Boolean(emp.isSuperEmployee),
        assignedPortals: computedAccess.assignedPortals,
        portalAccesses: computedAccess.portalAccesses,
        activePortalMap: computedAccess.activePortalMap,
        assignedModules: Array.isArray(emp.assignedModulesJson) ? emp.assignedModulesJson : [],
        permissionsJson: [],
        permissionsMatrix: emp.permissionsMatrixJson || {},
        isActive: emp.status === 'ACTIVE',
        tokenVersion: emp.tokenVersion,
        lastLoginAt: emp.lastLoginAt,
        createdAt: emp.createdAt
      };
      return next();
    }

    const admin = await prisma.superAdmin.findUnique({ where: { id: payload.sub } });
    if (!admin || !admin.isActive || admin.tokenVersion !== payload.tokenVersion) {
      throw new AppError('Super Admin session revoked or account disabled', 401, 'SA_SESSION_REVOKED');
    }

    req.superAdmin = {
      ...admin,
      accountType: 'SUPER_ADMIN',
      assignedPortals: ['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE'],
      permissionsMatrix: buildFullPermissionsMatrix(true)
    };
    next();
  } catch (err) {
    next(err);
  }
}

const PERM_ALIAS = {
  deactivate: 'edit',
  import: 'create',
  viewSchema: 'view',
  backup: 'export',
  restore: 'approve',
  viewSensitive: 'approve',
  uploadMedia: 'create',
  manageOffers: 'edit',
  manageCampaigns: 'edit',
  publish: 'approve',
  pause: 'edit',
  viewAnalytics: 'view'
};

export function hasSaPermission(actor, feature, action = 'view') {
  if (!actor) return false;
  if (actor.accountType === 'SUPER_ADMIN' || actor.role === 'SUPER_ADMIN') return true;
  if (Array.isArray(actor.permissionsJson) && actor.permissionsJson.includes('*')) return true;
  const featObj = actor.permissionsMatrix?.[feature] || (feature === 'Reports' ? actor.permissionsMatrix?.Activity : null);
  if (!featObj) return false;
  if (featObj[action] !== undefined) return Boolean(featObj[action]);
  const fallback = PERM_ALIAS[action];
  return fallback ? Boolean(featObj[fallback]) : false;
}

export function requireSaPermission(feature, action = 'view') {
  return async (req, _res, next) => {
    try {
      if (!hasSaPermission(req.superAdmin, feature, action)) {
        await recordPlatformAudit(prisma, {
          actorType: req.superAdmin?.accountType || 'EMPLOYEE',
          actorName: req.superAdmin?.fullName || 'Unknown',
          portalKey: 'SUPER_ADMIN',
          moduleKey: feature,
          action: `PERMISSION_DENIED_${feature.toUpperCase()}_${action.toUpperCase()}`,
          status: 'DENIED',
          detailsJson: req.superAdmin?.accountType === 'EMPLOYEE' ? { actorEmployeeId: req.superAdmin.id, employeeCode: req.superAdmin.uid } : null,
          ipAddress: req.ip
        }).catch(() => {});
        throw new AppError(`Access denied: missing ${feature} -> ${action} permission`, 403, 'SA_PERMISSION_DENIED');
      }

      const targetPortal = req.params?.portalKey || req.params?.key || req.query?.portalKey;
      if (targetPortal && req.superAdmin?.accountType === 'EMPLOYEE') {
        assertEmployeePortalAccess(req.superAdmin, targetPortal, action || req.method);
      }
      return next();
    } catch (err) {
      next(err);
    }
  };
}

export function requirePortalAccess(portalResolver, actionOrMethod) {
  return async (req, _res, next) => {
    try {
      if (req.superAdmin?.accountType === 'EMPLOYEE') {
        const portalKey = typeof portalResolver === 'function' ? portalResolver(req) : (req.params?.[portalResolver] || portalResolver);
        assertEmployeePortalAccess(req.superAdmin, portalKey, actionOrMethod || req.method);
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function resolveDateRangeFilter(preset = 'all', fromStr, toStr) {
  const now = new Date();
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  if (!preset || preset === 'all') return null;
  if (preset === 'today') return { gte: startOfDay(now), lte: endOfDay(now) };
  if (preset === 'yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    return { gte: startOfDay(y), lte: endOfDay(y) };
  }
  if (preset === '7d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    return { gte: startOfDay(d), lte: endOfDay(now) };
  }
  if (preset === '30d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 29);
    return { gte: startOfDay(d), lte: endOfDay(now) };
  }
  if (preset === 'month') {
    return { gte: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0), lte: endOfDay(now) };
  }
  if (preset === 'last_month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    return { gte: start, lte: end };
  }
  if (preset === 'quarter') {
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
    return { gte: new Date(now.getFullYear(), qStartMonth, 1, 0, 0, 0, 0), lte: endOfDay(now) };
  }
  if (preset === 'fy') {
    const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return { gte: new Date(fyStartYear, 3, 1, 0, 0, 0, 0), lte: endOfDay(now) };
  }
  if (preset === 'prev_fy') {
    const fyStartYear = (now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1) - 1;
    return {
      gte: new Date(fyStartYear, 3, 1, 0, 0, 0, 0),
      lte: new Date(fyStartYear + 1, 2, 31, 23, 59, 59, 999)
    };
  }
  if (preset === 'custom' && (fromStr || toStr)) {
    const out = {};
    if (fromStr) out.gte = new Date(`${fromStr}T00:00:00.000Z`);
    if (toStr) out.lte = new Date(`${toStr}T23:59:59.999Z`);
    return Object.keys(out).length ? out : null;
  }
  return null;
}

export function getFinancialYearLabel(d = new Date()) {
  const dt = new Date(d);
  const startYear = dt.getMonth() >= 3 ? dt.getFullYear() : dt.getFullYear() - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

let knownAdminIds = new Set();

export async function recordPlatformAudit(txOrPrisma, {
  actorAdminId = null,
  actorType = 'SUPER_ADMIN',
  actorName = 'System',
  portalKey = null,
  moduleKey = null,
  action,
  targetType = null,
  targetId = null,
  status = 'SUCCESS',
  ipAddress = null,
  detailsJson = null
}) {
  let safeAdminId = actorAdminId;
  let safeType = actorType;
  let safeDetails = detailsJson;
  if (safeAdminId) {
    if (!knownAdminIds.has(safeAdminId)) {
      const exists = await txOrPrisma.superAdmin.findUnique({ where: { id: safeAdminId }, select: { id: true } });
      if (exists) {
        knownAdminIds.add(exists.id);
      } else {
        safeDetails = { ...(typeof detailsJson === 'object' && detailsJson ? detailsJson : {}), actorEmployeeId: safeAdminId };
        safeAdminId = null;
        safeType = 'EMPLOYEE';
      }
    }
  }
  return txOrPrisma.platformAuditLog.create({
    data: {
      actorAdminId: safeAdminId,
      actorType: safeType,
      actorName,
      portalKey,
      moduleKey,
      action,
      targetType,
      targetId,
      status,
      ipAddress,
      detailsJson: safeDetails
    }
  });
}

const ALLOWED_FILE_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml'
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(PLATFORM_UPLOAD_DIR)) fs.mkdirSync(PLATFORM_UPLOAD_DIR, { recursive: true });
    cb(null, PLATFORM_UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const cleanBase = path.basename(file.originalname || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${cleanBase}`);
  }
});

export const platformFileUpload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_FILE_MIMES.has(file.mimetype)) {
      return cb(new AppError('Unsupported file format. Allowed: PDF, DOCX, XLSX, CSV, PNG, JPG, JPEG, WEBP, SVG', 400, 'SA_INVALID_FILE'));
    }
    cb(null, true);
  }
});

export function resolvePlatformFilePath(baseDir, storageKey) {
  if (!storageKey) return null;
  const resolved = path.resolve(baseDir, storageKey);
  if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) {
    throw new AppError('Invalid file path rejected', 403, 'SA_PATH_TRAVERSAL_BLOCKED');
  }
  return resolved;
}

export function getDirStats(dirPath) {
  if (!fs.existsSync(dirPath)) return { files: 0, bytes: 0 };
  let files = 0;
  let bytes = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const sub = getDirStats(full);
      files += sub.files;
      bytes += sub.bytes;
    } else {
      files += 1;
      try { bytes += fs.statSync(full).size; } catch { /* ignore */ }
    }
  }
  return { files, bytes };
}

let portalCache = null;
let portalCacheAt = 0;

export function invalidatePortalCache() {
  portalCache = null;
  portalCacheAt = 0;
}

export function portalGateMiddleware(portalKey) {
  return async (req, _res, next) => {
    try {
      const now = Date.now();
      if (!portalCache || now - portalCacheAt > 5000) {
        try {
          const list = await prisma.platformPortal.findMany({
            select: { key: true, name: true, isEnabled: true, allowRegistration: true, allowLogin: true, maintenanceMode: true, maintenanceMessage: true }
          });
          portalCache = Object.fromEntries(list.map((p) => [p.key, p]));
          portalCacheAt = now;
        } catch (gateErr) {
          if (gateErr?.code === 'P2021') {
            console.warn('[PortalGate] PlatformPortal table not initialized yet; bypassing gate safely.');
            return next();
          }
          throw gateErr;
        }
      }
      const p = portalCache[portalKey];
      if (p && p.isEnabled === false) {
        throw new AppError(
          `${p.name} is temporarily disabled by the Platform Super Admin. Your data remains safely preserved.`,
          503,
          'PORTAL_DISABLED'
        );
      }
      if (p && p.maintenanceMode === true) {
        throw new AppError(
          p.maintenanceMessage || `${p.name} is currently undergoing scheduled maintenance. Please check back shortly.`,
          503,
          'PORTAL_MAINTENANCE'
        );
      }
      if (p && p.allowRegistration === false && /\/register$/i.test(req.path)) {
        throw new AppError(
          `New registrations for ${p.name} are currently closed by the Platform Administrator.`,
          403,
          'PORTAL_REGISTRATION_CLOSED'
        );
      }
      if (p && p.allowLogin === false && /\/login$/i.test(req.path)) {
        throw new AppError(
          `Logins for ${p.name} are temporarily paused by the Platform Administrator.`,
          403,
          'PORTAL_LOGIN_DISABLED'
        );
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
