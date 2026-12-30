import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import express from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { hashProToken } from '../../utils/proCrypto.js';
import { authenticateSuperAdmin, issueSuperAdminTokens, recordPlatformAudit } from './superAdmin.middleware.js';
import { ensurePlatformSeeded } from './superAdmin.seed.js';
import { syncAndComputeEmployeeAccess } from './superEmployeeAccess.helper.js';

const router = express.Router();

function sanitizeAdmin(admin) {
  return {
    id: admin.id,
    uid: admin.uid,
    fullName: admin.fullName,
    email: admin.email,
    mobile: admin.mobile,
    role: admin.role,
    department: admin.department || null,
    accountType: admin.accountType || 'SUPER_ADMIN',
    isSuperEmployee: Boolean(admin.isSuperEmployee),
    assignedPortals: admin.assignedPortals || ['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE'],
    portalAccesses: admin.portalAccesses || [],
    activePortalMap: admin.activePortalMap || {},
    assignedModules: admin.assignedModules || [],
    permissions: admin.permissionsJson,
    permissionsMatrix: admin.permissionsMatrix || null,
    isActive: admin.isActive,
    lastLoginAt: admin.lastLoginAt,
    createdAt: admin.createdAt
  };
}

// Public Platform Config (drives Homepage Portal Cards, Registration Toggles & Maintenance Banner)
router.get('/public/platform-config', async (_req, res, next) => {
  try {
    await ensurePlatformSeeded();
    const [portals, settings, announcements] = await Promise.all([
      prisma.platformPortal.findMany({ orderBy: { displayOrder: 'asc' } }),
      prisma.platformSetting.findMany({
        where: { key: { in: ['general', 'branding', 'homepage', 'registration', 'maintenance'] } }
      }),
      prisma.platformModule.findMany({
        select: { key: true, portalKey: true, isActive: true, isVisible: true }
      })
    ]);
    const settingMap = Object.fromEntries(settings.map((s) => [s.key, s.valueJson]));
    res.json({ portals, settings: settingMap, moduleStates: announcements });
  } catch (err) {
    next(err);
  }
});

// Super Admin & Platform Employee Login (Email or SA-XXXX / EMP-XXXX UID)
router.post('/auth/login', async (req, res, next) => {
  try {
    await ensurePlatformSeeded();
    const { identifier, password } = z.object({
      identifier: z.string().min(2),
      password: z.string().min(4)
    }).parse(req.body);

    const ident = identifier.trim();
    const admin = await prisma.superAdmin.findFirst({
      where: {
        OR: [
          { email: ident.toLowerCase() },
          { uid: ident.toUpperCase() }
        ]
      }
    });

    if (admin) {
      if (!(await bcrypt.compare(password, admin.passwordHash))) {
        await recordPlatformAudit(prisma, {
          actorType: 'SUPER_ADMIN',
          actorName: ident,
          portalKey: 'SUPER_ADMIN',
          action: 'SA_LOGIN_FAILED',
          status: 'DENIED',
          ipAddress: req.ip
        });
        throw new AppError('Invalid Super Admin credentials', 401, 'SA_INVALID_CREDENTIALS');
      }
      if (!admin.isActive) {
        throw new AppError('Super Admin account is suspended', 403, 'SA_SUSPENDED');
      }
      const updated = await prisma.superAdmin.update({
        where: { id: admin.id },
        data: { lastLoginAt: new Date() }
      });
      const tokens = issueSuperAdminTokens(updated, 'SUPER_ADMIN');
      await prisma.superAdminSession.create({
        data: {
          adminId: updated.id,
          refreshTokenHash: hashProToken(tokens.refreshToken),
          familyId: crypto.randomUUID(),
          userAgent: req.headers['user-agent'] || null,
          ipAddress: req.ip || null,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        }
      });
      await recordPlatformAudit(prisma, {
        actorAdminId: updated.id,
        actorType: 'SUPER_ADMIN',
        actorName: updated.fullName,
        portalKey: 'SUPER_ADMIN',
        action: 'SA_LOGIN_SUCCESS',
        targetType: 'SuperAdmin',
        targetId: updated.id,
        ipAddress: req.ip
      });
      return res.json({ admin: sanitizeAdmin(updated), ...tokens });
    }

    // Check Platform Employee (Super Employee) login
    const emp = await prisma.platformEmployee.findFirst({
      where: {
        OR: [
          { email: ident.toLowerCase() },
          { employeeCode: ident.toUpperCase() }
        ]
      },
      include: { designation: true, portalAccesses: true }
    });

    if (!emp || !(await bcrypt.compare(password, emp.passwordHash))) {
      await recordPlatformAudit(prisma, {
        actorType: 'EMPLOYEE',
        actorName: ident,
        portalKey: 'SUPER_ADMIN',
        action: 'SA_EMPLOYEE_LOGIN_FAILED',
        status: 'DENIED',
        ipAddress: req.ip
      });
      throw new AppError('Invalid Super Admin or Employee credentials', 401, 'SA_INVALID_CREDENTIALS');
    }

    if (emp.status !== 'ACTIVE') {
      throw new AppError(`Platform Employee account is ${emp.status}. Contact Platform Owner.`, 403, 'SA_EMPLOYEE_SUSPENDED');
    }

    const updatedEmp = await prisma.platformEmployee.update({
      where: { id: emp.id },
      data: { lastLoginAt: new Date() },
      include: { designation: true, portalAccesses: true }
    });
    const computedAccess = await syncAndComputeEmployeeAccess(updatedEmp, { syncDb: true });

    const tokens = issueSuperAdminTokens(updatedEmp, 'EMPLOYEE');
    await prisma.platformEmployeeSession.create({
      data: {
        employeeId: updatedEmp.id,
        refreshTokenHash: hashProToken(tokens.refreshToken),
        familyId: crypto.randomUUID(),
        userAgent: req.headers['user-agent'] || null,
        ipAddress: req.ip || null,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      }
    });

    await recordPlatformAudit(prisma, {
      actorType: 'EMPLOYEE',
      actorName: updatedEmp.fullName,
      portalKey: 'SUPER_ADMIN',
      moduleKey: 'AUTH',
      action: 'SA_EMPLOYEE_LOGIN_SUCCESS',
      targetType: 'PlatformEmployee',
      targetId: updatedEmp.id,
      detailsJson: { actorEmployeeId: updatedEmp.id, employeeCode: updatedEmp.employeeCode, assignedPortals: computedAccess.assignedPortals },
      ipAddress: req.ip
    });

    return res.json({
      admin: sanitizeAdmin({
        ...updatedEmp,
        uid: updatedEmp.employeeCode,
        role: updatedEmp.designation?.name || 'SUPER_EMPLOYEE',
        department: updatedEmp.department,
        accountType: 'EMPLOYEE',
        isSuperEmployee: Boolean(updatedEmp.isSuperEmployee),
        assignedPortals: computedAccess.assignedPortals,
        portalAccesses: computedAccess.portalAccesses,
        activePortalMap: computedAccess.activePortalMap,
        assignedModules: Array.isArray(updatedEmp.assignedModulesJson) ? updatedEmp.assignedModulesJson : [],
        permissionsJson: [],
        permissionsMatrix: updatedEmp.permissionsMatrixJson || {},
        isActive: true
      }),
      ...tokens
    });
  } catch (err) {
    next(err);
  }
});

// Refresh Token
router.post('/auth/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = z.object({ refreshToken: z.string().min(10) }).parse(req.body);
    let payload;
    try {
      payload = jwt.verify(refreshToken, env.jwtRefreshSecret);
    } catch {
      throw new AppError('Refresh token expired', 401, 'SA_REFRESH_EXPIRED');
    }
    if (payload.tokenDomain !== 'SUPER_ADMIN_REFRESH') {
      throw new AppError('Invalid refresh domain', 403, 'SA_FORBIDDEN');
    }
    const tokenHash = hashProToken(refreshToken);

    if (payload.accountType === 'EMPLOYEE') {
      const session = await prisma.platformEmployeeSession.findFirst({
        where: { employeeId: payload.sub, refreshTokenHash: tokenHash, revokedAt: null },
        include: { employee: { include: { designation: true, portalAccesses: true } } }
      });
      if (!session || session.employee.status !== 'ACTIVE' || session.expiresAt < new Date()) {
        throw new AppError('Employee session invalid', 401, 'SA_SESSION_INVALID');
      }
      const nextTokens = issueSuperAdminTokens(session.employee, 'EMPLOYEE');
      await prisma.platformEmployeeSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
      await prisma.platformEmployeeSession.create({
        data: {
          employeeId: session.employee.id,
          refreshTokenHash: hashProToken(nextTokens.refreshToken),
          familyId: session.familyId,
          userAgent: req.headers['user-agent'] || null,
          ipAddress: req.ip || null,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        }
      });
      const e = session.employee;
      const computedAccess = await syncAndComputeEmployeeAccess(e, { syncDb: true });
      return res.json({
        admin: sanitizeAdmin({
          ...e,
          uid: e.employeeCode,
          role: e.designation?.name || 'SUPER_EMPLOYEE',
          department: e.department,
          accountType: 'EMPLOYEE',
          isSuperEmployee: Boolean(e.isSuperEmployee),
          assignedPortals: computedAccess.assignedPortals,
          portalAccesses: computedAccess.portalAccesses,
          activePortalMap: computedAccess.activePortalMap,
          assignedModules: Array.isArray(e.assignedModulesJson) ? e.assignedModulesJson : [],
          permissionsJson: [],
          permissionsMatrix: e.permissionsMatrixJson || {},
          isActive: true
        }),
        ...nextTokens
      });
    }

    const session = await prisma.superAdminSession.findFirst({
      where: { adminId: payload.sub, refreshTokenHash: tokenHash, revokedAt: null },
      include: { admin: true }
    });
    if (!session || !session.admin.isActive || session.expiresAt < new Date()) {
      throw new AppError('Super Admin session invalid', 401, 'SA_SESSION_INVALID');
    }

    const nextTokens = issueSuperAdminTokens(session.admin, 'SUPER_ADMIN');
    await prisma.superAdminSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() }
    });
    await prisma.superAdminSession.create({
      data: {
        adminId: session.admin.id,
        refreshTokenHash: hashProToken(nextTokens.refreshToken),
        familyId: session.familyId,
        userAgent: req.headers['user-agent'] || null,
        ipAddress: req.ip || null,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      }
    });

    res.json({ admin: sanitizeAdmin(session.admin), ...nextTokens });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/logout', authenticateSuperAdmin, async (req, res, next) => {
  try {
    const { allDevices = false } = req.body || {};
    if (req.superAdmin.accountType === 'EMPLOYEE') {
      if (allDevices) {
        await prisma.platformEmployeeSession.updateMany({
          where: { employeeId: req.superAdmin.id, revokedAt: null },
          data: { revokedAt: new Date() }
        });
        await prisma.platformEmployee.update({
          where: { id: req.superAdmin.id },
          data: { tokenVersion: { increment: 1 } }
        });
      } else if (req.body?.refreshToken) {
        await prisma.platformEmployeeSession.updateMany({
          where: { employeeId: req.superAdmin.id, refreshTokenHash: hashProToken(req.body.refreshToken) },
          data: { revokedAt: new Date() }
        });
      }
    } else {
      if (allDevices) {
        await prisma.superAdminSession.updateMany({
          where: { adminId: req.superAdmin.id, revokedAt: null },
          data: { revokedAt: new Date() }
        });
        await prisma.superAdmin.update({
          where: { id: req.superAdmin.id },
          data: { tokenVersion: { increment: 1 } }
        });
      } else if (req.body?.refreshToken) {
        await prisma.superAdminSession.updateMany({
          where: { adminId: req.superAdmin.id, refreshTokenHash: hashProToken(req.body.refreshToken) },
          data: { revokedAt: new Date() }
        });
      }
    }
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.accountType === 'SUPER_ADMIN' ? req.superAdmin.id : null,
      actorType: req.superAdmin.accountType || 'SUPER_ADMIN',
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      action: allDevices ? 'SA_LOGOUT_ALL' : 'SA_LOGOUT',
      ipAddress: req.ip
    });
    res.json({ message: 'Signed out successfully' });
  } catch (err) {
    next(err);
  }
});

router.get('/auth/me', authenticateSuperAdmin, (req, res) => {
  res.json({ admin: sanitizeAdmin(req.superAdmin) });
});

router.patch('/auth/profile', authenticateSuperAdmin, async (req, res, next) => {
  try {
    const body = z.object({
      fullName: z.string().min(2).optional(),
      mobile: z.string().optional().nullable()
    }).parse(req.body);
    const updated = await prisma.superAdmin.update({
      where: { id: req.superAdmin.id },
      data: {
        ...(body.fullName ? { fullName: body.fullName.trim() } : {}),
        ...(body.mobile !== undefined ? { mobile: body.mobile?.trim() || null } : {})
      }
    });
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: updated.fullName,
      portalKey: 'SUPER_ADMIN',
      action: 'SA_PROFILE_UPDATED',
      targetType: 'SuperAdmin',
      targetId: updated.id,
      ipAddress: req.ip
    });
    res.json({ admin: sanitizeAdmin(updated) });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/change-password', authenticateSuperAdmin, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = z.object({
      currentPassword: z.string().min(4),
      newPassword: z.string().min(8)
    }).parse(req.body);
    if (!(await bcrypt.compare(currentPassword, req.superAdmin.passwordHash))) {
      throw new AppError('Current password is incorrect', 400, 'SA_WRONG_PASSWORD');
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.superAdmin.update({
      where: { id: req.superAdmin.id },
      data: { passwordHash, tokenVersion: { increment: 1 } }
    });
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      action: 'SA_PASSWORD_CHANGED',
      ipAddress: req.ip
    });
    res.json({ message: 'Password updated cleanly. Please sign in again.' });
  } catch (err) {
    next(err);
  }
});

export default router;
