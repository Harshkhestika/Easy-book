import crypto from 'crypto';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  authenticatePro,
  requireProOwner,
  requireProPermission,
  signProAccessToken,
  signProRefreshToken
} from '../../middleware/proAuth.js';
import { decryptSensitive, encryptSensitive, hashProToken } from '../../utils/proCrypto.js';
import { buildStorageKey, proUpload, resolveVaultPath } from '../../utils/proVault.js';
import {
  ALL_PRO_PERMISSION_KEYS,
  PRO_PERMISSION_CATALOG,
  generateNextProMemberId,
  logProActivity,
  notifyProWorkspace,
  seedDefaultProRoles
} from './proPermissions.js';

const router = express.Router();

const registerSchema = z.object({
  accountType: z.enum(['CA_FIRM', 'DIRECTOR_OWNER', 'VENDOR_CONSULTANT']),
  fullName: z.string().min(2),
  email: z.string().email(),
  mobile: z.string().min(6),
  password: z.string().min(8),
  confirmPassword: z.string().optional(),
  firmName: z.string().min(2),
  address: z.string().min(3),
  city: z.string().min(2),
  state: z.string().min(2),
  country: z.string().default('India'),
  pinCode: z.string().min(4),
  website: z.string().optional().nullable(),
  caMembershipNo: z.string().optional().nullable(),
  frnNo: z.string().optional().nullable(),
  designation: z.string().optional().nullable(),
  practiceType: z.string().optional().nullable(),
  cinNo: z.string().optional().nullable(),
  businessType: z.string().optional().nullable(),
  serviceCategory: z.string().optional().nullable(),
  businessRegDetails: z.string().optional().nullable()
});

async function issueProSession(tx, proUser, req) {
  const sessionId = crypto.randomUUID();
  const familyId = crypto.randomUUID();
  const accessToken = signProAccessToken(proUser);
  const refreshToken = signProRefreshToken(proUser, sessionId, familyId);

  await tx.proSession.create({
    data: {
      id: sessionId,
      userId: proUser.id,
      workspaceId: proUser.workspaceId,
      refreshTokenHash: hashProToken(refreshToken),
      familyId,
      userAgent: req.headers['user-agent']?.slice(0, 220) || null,
      ipAddress: req.ip || null,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    }
  });

  return { accessToken, refreshToken, sessionId };
}

function sanitizeWorkspace(ws) {
  if (!ws) return null;
  return {
    id: ws.id,
    workspaceCode: ws.workspaceCode,
    accountType: ws.accountType,
    firmName: ws.firmName,
    address: ws.address,
    city: ws.city,
    state: ws.state,
    country: ws.country,
    pinCode: ws.pinCode,
    website: ws.website,
    hasLogo: Boolean(ws.logoKey),
    brandPrimaryColor: ws.brandPrimaryColor,
    brandAccentColor: ws.brandAccentColor,
    reportHeaderNote: ws.reportHeaderNote,
    reportFooterNote: ws.reportFooterNote,
    emailSignature: ws.emailSignature,
    caMembershipNo: ws.caMembershipNo,
    frnNo: ws.frnNo,
    designation: ws.designation,
    practiceType: ws.practiceType,
    cinNo: ws.cinNo,
    businessType: ws.businessType,
    serviceCategory: ws.serviceCategory,
    businessRegDetails: ws.businessRegDetails,
    credentialStatus: ws.credentialStatus,
    hasCredentialDoc: Boolean(ws.credentialDocKey),
    credentialNotes: ws.credentialNotes,
    retentionDays: ws.retentionDays,
    createdAt: ws.createdAt
  };
}

function sanitizeProUser(u, effectivePerms = null) {
  const perms = effectivePerms || (u.isOwner
    ? ALL_PRO_PERMISSION_KEYS
    : Array.from(new Set([...(u.role?.permissionKeys || []), ...(u.permissionKeys || [])])));
  return {
    id: u.id,
    workspaceId: u.workspaceId,
    employeeId: u.employeeId,
    fullName: u.fullName,
    email: u.email,
    mobile: u.mobile,
    designation: u.designation,
    department: u.department,
    roleKey: u.roleKey,
    roleId: u.roleId,
    roleName: u.role?.name || (u.isOwner ? 'Workspace Owner' : u.roleKey),
    isOwner: u.isOwner,
    isActive: u.isActive,
    emailVerified: u.emailVerified,
    twoFactorEnabled: u.twoFactorEnabled,
    joiningDate: u.joiningDate,
    lastLoginAt: u.lastLoginAt,
    permissions: perms
  };
}

// 1. Register Independent Professional Workspace (Primary Administrator)
router.post('/auth/register', proUpload.fields([{ name: 'logo', maxCount: 1 }, { name: 'credentialDoc', maxCount: 1 }]), async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body);
    if (body.confirmPassword && body.password !== body.confirmPassword) {
      throw new AppError('Password and Confirm Password do not match', 400, 'PASSWORD_MISMATCH');
    }

    const emailNorm = body.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(body.password, 10);
    const logoFile = req.files?.logo?.[0];
    const credFile = req.files?.credentialDoc?.[0];

    const result = await prisma.$transaction(async (tx) => {
      const wsCount = await tx.proWorkspace.count();
      const workspaceCode = `PRO-${new Date().getFullYear()}-${String(wsCount + 1).padStart(4, '0')}`;

      const workspace = await tx.proWorkspace.create({
        data: {
          workspaceCode,
          accountType: body.accountType,
          firmName: body.firmName.trim(),
          address: body.address.trim(),
          city: body.city.trim(),
          state: body.state.trim(),
          country: body.country.trim() || 'India',
          pinCode: body.pinCode.trim(),
          website: body.website || null,
          logoKey: logoFile ? buildStorageKey(logoFile, 'onboarding') : null,
          caMembershipNo: body.caMembershipNo || null,
          frnNo: body.frnNo || null,
          designation: body.designation || null,
          practiceType: body.practiceType || null,
          cinNo: body.cinNo || null,
          businessType: body.businessType || null,
          serviceCategory: body.serviceCategory || null,
          businessRegDetails: body.businessRegDetails || null,
          // Never claim CA verified automatically; require review when credential doc is submitted
          credentialStatus: credFile ? 'PENDING_REVIEW' : 'UNVERIFIED',
          credentialDocKey: credFile ? buildStorageKey(credFile, 'onboarding') : null
        }
      });

      const roles = await seedDefaultProRoles(tx, workspace.id);
      const ownerRole = roles.find((r) => r.roleKey === 'WORKSPACE_OWNER');

      const verifyRaw = crypto.randomBytes(24).toString('hex');
      const ownerId = await generateNextProMemberId(tx, true);
      const proUser = await tx.proUser.create({
        data: {
          workspaceId: workspace.id,
          employeeId: ownerId,
          fullName: body.fullName.trim(),
          email: emailNorm,
          mobile: body.mobile.trim(),
          passwordHash,
          designation: body.designation || (body.accountType === 'CA_FIRM' ? 'Managing Partner / CA' : 'Primary Administrator'),
          department: 'Administration',
          roleKey: 'WORKSPACE_OWNER',
          roleId: ownerRole?.id || null,
          permissionKeys: ALL_PRO_PERMISSION_KEYS,
          isOwner: true,
          emailVerified: false,
          emailVerifyTokenHash: hashProToken(verifyRaw),
          lastLoginAt: new Date()
        },
        include: { role: true }
      });

      const tokens = await issueProSession(tx, proUser, req);

      await tx.proLoginHistory.create({
        data: {
          workspaceId: workspace.id,
          userId: proUser.id,
          email: emailNorm,
          status: 'SUCCESS',
          ipAddress: req.ip || null,
          userAgent: req.headers['user-agent']?.slice(0, 220) || null
        }
      });

      await logProActivity(tx, {
        workspaceId: workspace.id,
        actorUserId: proUser.id,
        actorName: proUser.fullName,
        actorRole: 'WORKSPACE_OWNER',
        action: 'WORKSPACE_REGISTERED',
        entityType: 'ProWorkspace',
        entityId: workspace.id,
        summary: `Registered professional workspace ${workspaceCode} (${workspace.firmName})`,
        req
      });

      await notifyProWorkspace(tx, {
        workspaceId: workspace.id,
        userId: proUser.id,
        type: 'WELCOME',
        title: 'Professional Workspace Created',
        message: `Workspace ${workspaceCode} is active. Complete firm branding and add your first client company.`,
        linkRoute: '/professional/settings'
      });

      return { workspace, proUser, tokens, emailVerifyToken: verifyRaw };
    });

    res.status(201).json({
      message: 'Professional workspace registered successfully',
      workspace: sanitizeWorkspace(result.workspace),
      user: sanitizeProUser(result.proUser, ALL_PRO_PERMISSION_KEYS),
      accessToken: result.tokens.accessToken,
      refreshToken: result.tokens.refreshToken,
      emailVerificationPreviewToken: result.emailVerifyToken
    });
  } catch (err) {
    next(err);
  }
});

// 2. Professional Login (Completely separate from ERP logins)
// CA / Workspace Owners can sign in using either Email OR their 7-digit Owner ID.
// Employees must sign in using their 6-digit Employee ID only.
router.post('/auth/login', async (req, res, next) => {
  try {
    const parsed = z.object({
      identifier: z.string().optional(),
      email: z.string().optional(),
      employeeId: z.string().optional(),
      password: z.string().min(1),
      workspaceCode: z.string().optional(),
      twoFactorCode: z.string().optional()
    }).parse(req.body);

    const { password, workspaceCode, twoFactorCode } = parsed;
    const rawIdentifier = String(parsed.identifier ?? parsed.email ?? parsed.employeeId ?? '').trim();
    if (!rawIdentifier) {
      throw new AppError('Enter CA Owner Email / 7-digit Owner ID or 6-digit Employee ID', 400, 'PRO_IDENTIFIER_REQUIRED');
    }

    const isEmailLogin = rawIdentifier.includes('@');
    if (!isEmailLogin && !/^\d{6,7}$/.test(rawIdentifier)) {
      throw new AppError('Enter a valid 7-digit CA Owner ID, 6-digit Employee ID, or Owner email address', 400, 'PRO_INVALID_IDENTIFIER');
    }

    const wsFilter = workspaceCode ? { workspace: { workspaceCode: workspaceCode.trim().toUpperCase() } } : {};
    const emailNorm = isEmailLogin ? rawIdentifier.toLowerCase() : null;

    const candidates = await prisma.proUser.findMany({
      where: {
        isDeleted: false,
        ...wsFilter,
        ...(isEmailLogin ? { email: emailNorm } : { employeeId: rawIdentifier })
      },
      include: { workspace: true, role: true }
    });

    let matchedUser = null;
    for (const cand of candidates) {
      if (await bcrypt.compare(password, cand.passwordHash)) {
        // Enforce ID-only login for employees; email login only for CA / Workspace Owners
        if (isEmailLogin && !cand.isOwner) {
          await prisma.proLoginHistory.create({
            data: {
              workspaceId: cand.workspaceId,
              userId: cand.id,
              email: emailNorm || cand.email,
              status: 'FAILED',
              reason: 'Employee attempted email login (6-digit ID required)',
              ipAddress: req.ip || null,
              userAgent: req.headers['user-agent']?.slice(0, 220) || null
            }
          });
          throw new AppError(
            'Employees must sign in using their 6-digit Employee ID only. Email sign-in is only enabled for CA / Workspace Owners.',
            403,
            'PRO_EMPLOYEE_ID_ONLY'
          );
        }
        matchedUser = cand;
        break;
      }
    }

    if (!matchedUser) {
      await prisma.proLoginHistory.create({
        data: {
          workspaceId: candidates[0]?.workspaceId || null,
          userId: candidates[0]?.id || null,
          email: emailNorm || candidates[0]?.email || rawIdentifier,
          status: 'FAILED',
          reason: 'Invalid credentials',
          ipAddress: req.ip || null,
          userAgent: req.headers['user-agent']?.slice(0, 220) || null
        }
      });
      throw new AppError('Invalid Professional Portal credentials', 401, 'PRO_INVALID_CREDENTIALS');
    }

    if (matchedUser.isOwner && !isEmailLogin && !/^\d{7}$/.test(rawIdentifier)) {
      throw new AppError('CA / Workspace Owner ID login requires your 7-digit Owner ID', 401, 'PRO_INVALID_OWNER_ID');
    }
    if (!matchedUser.isOwner && !/^\d{6}$/.test(rawIdentifier)) {
      throw new AppError('Employee login requires your 6-digit Employee ID', 401, 'PRO_INVALID_EMPLOYEE_ID');
    }

    if (!matchedUser.isActive || !matchedUser.workspace?.isActive) {
      throw new AppError('Account or workspace is suspended/inactive', 403, 'PRO_ACCOUNT_INACTIVE');
    }

    const logIdentifier = emailNorm || matchedUser.email;

    if (matchedUser.twoFactorEnabled) {
      if (!twoFactorCode) {
        const otp = String(Math.floor(100000 + Math.random() * 900000));
        await prisma.proUser.update({
          where: { id: matchedUser.id },
          data: {
            twoFactorCodeHash: hashProToken(otp),
            twoFactorExpiresAt: new Date(Date.now() + 10 * 60 * 1000)
          }
        });
        await prisma.proLoginHistory.create({
          data: {
            workspaceId: matchedUser.workspaceId,
            userId: matchedUser.id,
            email: logIdentifier,
            status: '2FA_CHALLENGE',
            ipAddress: req.ip || null,
            userAgent: req.headers['user-agent']?.slice(0, 220) || null
          }
        });
        return res.json({
          requiresTwoFactor: true,
          message: 'Two-factor verification code generated',
          devTwoFactorCode: env.nodeEnv !== 'production' ? otp : undefined
        });
      }

      if (
        !matchedUser.twoFactorCodeHash ||
        !matchedUser.twoFactorExpiresAt ||
        matchedUser.twoFactorExpiresAt < new Date() ||
        matchedUser.twoFactorCodeHash !== hashProToken(twoFactorCode.trim())
      ) {
        throw new AppError('Invalid or expired 2FA code', 401, 'INVALID_2FA_CODE');
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.proUser.update({
        where: { id: matchedUser.id },
        data: { lastLoginAt: new Date(), twoFactorCodeHash: null, twoFactorExpiresAt: null },
        include: { role: true, workspace: true }
      });
      const tokens = await issueProSession(tx, updated, req);
      await tx.proLoginHistory.create({
        data: {
          workspaceId: updated.workspaceId,
          userId: updated.id,
          email: logIdentifier,
          status: 'SUCCESS',
          ipAddress: req.ip || null,
          userAgent: req.headers['user-agent']?.slice(0, 220) || null
        }
      });
      await logProActivity(tx, {
        workspaceId: updated.workspaceId,
        actorUserId: updated.id,
        actorName: updated.fullName,
        actorRole: updated.role?.name || updated.roleKey,
        action: 'LOGIN',
        entityType: 'ProUser',
        entityId: updated.id,
        summary: `${updated.fullName} signed in to ${updated.workspace.workspaceCode}`,
        req
      });
      return { updated, tokens };
    });

    res.json({
      workspace: sanitizeWorkspace(result.updated.workspace),
      user: sanitizeProUser(result.updated),
      accessToken: result.tokens.accessToken,
      refreshToken: result.tokens.refreshToken
    });
  } catch (err) {
    next(err);
  }
});

// 3. Refresh token rotation
router.post('/auth/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = z.object({ refreshToken: z.string().min(10) }).parse(req.body);
    let payload;
    try {
      payload = jwt.verify(refreshToken, env.jwtRefreshSecret);
    } catch {
      throw new AppError('Invalid or expired refresh token', 401, 'PRO_INVALID_REFRESH');
    }
    if (payload.scope !== 'PRO_REFRESH' || !payload.sid) {
      throw new AppError('Invalid token domain', 403, 'CROSS_PORTAL_FORBIDDEN');
    }

    const session = await prisma.proSession.findUnique({
      where: { id: payload.sid },
      include: { user: { include: { role: true, workspace: true } } }
    });
    if (!session || !session.user?.isActive || session.user.isDeleted) {
      throw new AppError('Session invalid or inactive', 401, 'PRO_SESSION_REVOKED');
    }

    if (session.revokedAt || session.loggedOutAt || session.refreshTokenHash !== hashProToken(refreshToken)) {
      await prisma.$transaction([
        prisma.proSession.updateMany({ where: { familyId: session.familyId, revokedAt: null }, data: { revokedAt: new Date() } }),
        prisma.proUser.update({ where: { id: session.userId }, data: { tokenVersion: { increment: 1 } } })
      ]);
      throw new AppError('Refresh token reuse detected. Sessions revoked.', 401, 'PRO_TOKEN_REUSE');
    }

    if (session.expiresAt < new Date()) {
      throw new AppError('Refresh session expired', 401, 'PRO_SESSION_EXPIRED');
    }

    const rotated = await prisma.$transaction(async (tx) => {
      await tx.proSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
      const newSessionId = crypto.randomUUID();
      const nextRefresh = signProRefreshToken(session.user, newSessionId, session.familyId);
      const nextAccess = signProAccessToken(session.user);
      await tx.proSession.create({
        data: {
          id: newSessionId,
          userId: session.userId,
          workspaceId: session.workspaceId,
          refreshTokenHash: hashProToken(nextRefresh),
          familyId: session.familyId,
          userAgent: req.headers['user-agent']?.slice(0, 220) || session.userAgent,
          ipAddress: req.ip || session.ipAddress,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        }
      });
      return { accessToken: nextAccess, refreshToken: nextRefresh };
    });

    res.json(rotated);
  } catch (err) {
    next(err);
  }
});

// 4. Logout & Logout All Devices
router.post('/auth/logout', authenticatePro, async (req, res, next) => {
  try {
    const rawRefresh = req.body?.refreshToken;
    if (rawRefresh) {
      await prisma.proSession.updateMany({
        where: { userId: req.proUser.id, refreshTokenHash: hashProToken(rawRefresh), loggedOutAt: null },
        data: { loggedOutAt: new Date(), revokedAt: new Date() }
      });
    }
    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      action: 'LOGOUT',
      entityType: 'ProUser',
      entityId: req.proUser.id,
      summary: `${req.proUser.fullName} signed out`,
      req
    });
    res.json({ message: 'Signed out cleanly' });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/logout-all', authenticatePro, async (req, res, next) => {
  try {
    await prisma.$transaction([
      prisma.proSession.updateMany({
        where: { userId: req.proUser.id, revokedAt: null },
        data: { revokedAt: new Date(), loggedOutAt: new Date() }
      }),
      prisma.proUser.update({
        where: { id: req.proUser.id },
        data: { tokenVersion: { increment: 1 } }
      })
    ]);
    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      action: 'LOGOUT_ALL_DEVICES',
      entityType: 'ProUser',
      entityId: req.proUser.id,
      summary: `${req.proUser.fullName} revoked all active sessions`,
      req
    });
    res.json({ message: 'Logged out from all active sessions' });
  } catch (err) {
    next(err);
  }
});

// 5. Forgot & Reset Password + Email Verification
router.post('/auth/forgot-password', async (req, res, next) => {
  try {
    const { email, workspaceCode } = z.object({
      email: z.string().email(),
      workspaceCode: z.string().optional()
    }).parse(req.body);

    const user = await prisma.proUser.findFirst({
      where: {
        email: email.trim().toLowerCase(),
        isActive: true,
        isDeleted: false,
        ...(workspaceCode ? { workspace: { workspaceCode: workspaceCode.trim().toUpperCase() } } : {})
      }
    });

    if (!user) {
      return res.json({ message: 'If an account matches this email, a reset link has been generated.' });
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    await prisma.proPasswordReset.create({
      data: {
        workspaceId: user.workspaceId,
        userId: user.id,
        tokenHash: hashProToken(rawToken),
        expiresAt: new Date(Date.now() + 30 * 60 * 1000)
      }
    });

    res.json({
      message: 'Password reset token generated cleanly.',
      resetTokenPreview: env.nodeEnv !== 'production' ? rawToken : undefined
    });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/reset-password', async (req, res, next) => {
  try {
    const { token, newPassword } = z.object({
      token: z.string().min(10),
      newPassword: z.string().min(8)
    }).parse(req.body);

    const record = await prisma.proPasswordReset.findUnique({ where: { tokenHash: hashProToken(token.trim()) } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new AppError('Invalid or expired password reset token', 400, 'INVALID_RESET_TOKEN');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.$transaction([
      prisma.proPasswordReset.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      prisma.proUser.update({ where: { id: record.userId }, data: { passwordHash, tokenVersion: { increment: 1 } } }),
      prisma.proSession.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } })
    ]);

    res.json({ message: 'Password reset successful. Please sign in.' });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/verify-email', async (req, res, next) => {
  try {
    const { token } = z.object({ token: z.string().min(10) }).parse(req.body);
    const user = await prisma.proUser.findFirst({ where: { emailVerifyTokenHash: hashProToken(token.trim()) } });
    if (!user) throw new AppError('Invalid email verification token', 400, 'INVALID_VERIFY_TOKEN');
    await prisma.proUser.update({
      where: { id: user.id },
      data: { emailVerified: true, emailVerifyTokenHash: null }
    });
    res.json({ message: 'Email verified successfully' });
  } catch (err) {
    next(err);
  }
});

// 6. Accept Employee Invitation & Activate Account
router.get('/auth/invitation/:token', async (req, res, next) => {
  try {
    const inv = await prisma.proEmployeeInvitation.findUnique({
      where: { tokenHash: hashProToken(req.params.token) },
      include: { workspace: true, role: true }
    });
    if (!inv || inv.status !== 'PENDING' || inv.expiresAt < new Date()) {
      throw new AppError('Invitation invalid or expired', 404, 'INVITE_INVALID');
    }
    res.json({
      fullName: inv.fullName,
      email: inv.email,
      mobile: inv.mobile,
      designation: inv.designation,
      department: inv.department,
      firmName: inv.workspace.firmName,
      workspaceCode: inv.workspace.workspaceCode,
      roleName: inv.role?.name || 'Team Member'
    });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/accept-invitation', async (req, res, next) => {
  try {
    const { token, password } = z.object({
      token: z.string().min(10),
      password: z.string().min(8)
    }).parse(req.body);

    const inv = await prisma.proEmployeeInvitation.findUnique({
      where: { tokenHash: hashProToken(token.trim()) },
      include: { role: true, workspace: true }
    });
    if (!inv || inv.status !== 'PENDING' || inv.expiresAt < new Date()) {
      throw new AppError('Invitation link is invalid or expired', 400, 'INVITE_INVALID');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await prisma.$transaction(async (tx) => {
      const existing = await tx.proUser.findUnique({
        where: { workspaceId_email: { workspaceId: inv.workspaceId, email: inv.email } }
      });
      if (existing) throw new AppError('Employee email already active in workspace', 409, 'DUPLICATE_EMAIL');

      const employeeId = await generateNextProMemberId(tx, false);

      const proUser = await tx.proUser.create({
        data: {
          workspaceId: inv.workspaceId,
          employeeId,
          fullName: inv.fullName,
          email: inv.email,
          mobile: inv.mobile,
          passwordHash,
          designation: inv.designation,
          department: inv.department,
          roleKey: inv.role?.roleKey || 'AUDIT_EMPLOYEE',
          roleId: inv.roleId,
          permissionKeys: inv.permissionKeys || [],
          isOwner: false,
          emailVerified: true,
          lastLoginAt: new Date()
        },
        include: { role: true, workspace: true }
      });

      await tx.proEmployeeInvitation.update({
        where: { id: inv.id },
        data: { status: 'ACCEPTED', acceptedAt: new Date() }
      });

      const tokens = await issueProSession(tx, proUser, req);
      await logProActivity(tx, {
        workspaceId: inv.workspaceId,
        actorUserId: proUser.id,
        actorName: proUser.fullName,
        actorRole: proUser.role?.name || proUser.roleKey,
        action: 'INVITATION_ACCEPTED',
        entityType: 'ProUser',
        entityId: proUser.id,
        summary: `${proUser.fullName} (${employeeId}) accepted invitation and joined workspace`,
        req
      });
      return { proUser, tokens };
    });

    res.status(201).json({
      workspace: sanitizeWorkspace(created.proUser.workspace),
      user: sanitizeProUser(created.proUser),
      accessToken: created.tokens.accessToken,
      refreshToken: created.tokens.refreshToken
    });
  } catch (err) {
    next(err);
  }
});

// 7. Authenticated Profile, Sessions & Login History
router.get('/auth/me', authenticatePro, async (req, res, next) => {
  try {
    const [sessions, loginHistory, unreadCount] = await Promise.all([
      prisma.proSession.findMany({
        where: { userId: req.proUser.id, revokedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, ipAddress: true, userAgent: true, createdAt: true, expiresAt: true }
      }),
      prisma.proLoginHistory.findMany({
        where: { workspaceId: req.proWorkspaceId, ...(req.proUser.isOwner ? {} : { userId: req.proUser.id }) },
        orderBy: { createdAt: 'desc' },
        take: 25
      }),
      prisma.proNotification.count({
        where: { workspaceId: req.proWorkspaceId, OR: [{ userId: req.proUser.id }, { userId: null }], readAt: null }
      })
    ]);

    res.json({
      workspace: sanitizeWorkspace(req.proWorkspace),
      user: sanitizeProUser(req.proUser, req.proPermissions),
      assignedClientIds: req.assignedClientIds,
      permissionCatalog: PRO_PERMISSION_CATALOG,
      sessions,
      loginHistory,
      unreadNotifications: unreadCount
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/auth/security', authenticatePro, async (req, res, next) => {
  try {
    const { currentPassword, newPassword, twoFactorEnabled, revokeSessionId } = req.body;
    if (revokeSessionId) {
      await prisma.proSession.updateMany({
        where: { id: revokeSessionId, userId: req.proUser.id },
        data: { revokedAt: new Date() }
      });
      return res.json({ message: 'Session revoked' });
    }
    const updates = {};
    if (typeof twoFactorEnabled === 'boolean') updates.twoFactorEnabled = twoFactorEnabled;
    if (newPassword) {
      if (!currentPassword || !(await bcrypt.compare(currentPassword, req.proUser.passwordHash))) {
        throw new AppError('Current password is incorrect', 400, 'INVALID_PASSWORD');
      }
      if (newPassword.length < 8) throw new AppError('New password must be at least 8 characters', 400, 'WEAK_PASSWORD');
      updates.passwordHash = await bcrypt.hash(newPassword, 10);
      updates.tokenVersion = { increment: 1 };
    }
    const updated = await prisma.proUser.update({
      where: { id: req.proUser.id },
      data: updates,
      include: { role: true }
    });
    res.json({ message: 'Security settings updated', user: sanitizeProUser(updated) });
  } catch (err) {
    next(err);
  }
});

// 8. Workspace Branding, Profile & Credential Verification Submission
router.patch(
  '/workspace',
  authenticatePro,
  requireProPermission('pro.settings.manage'),
  proUpload.fields([{ name: 'logo', maxCount: 1 }, { name: 'credentialDoc', maxCount: 1 }]),
  async (req, res, next) => {
    try {
      const b = req.body;
      const logoFile = req.files?.logo?.[0];
      const credFile = req.files?.credentialDoc?.[0];

      const data = {};
      for (const field of [
        'firmName', 'address', 'city', 'state', 'country', 'pinCode', 'website',
        'brandPrimaryColor', 'brandAccentColor', 'reportHeaderNote', 'reportFooterNote',
        'emailSignature', 'caMembershipNo', 'frnNo', 'designation', 'practiceType', 'cinNo',
        'businessType', 'serviceCategory', 'businessRegDetails'
      ]) {
        if (b[field] !== undefined) data[field] = b[field];
      }
      if (b.retentionDays !== undefined) data.retentionDays = Number(b.retentionDays) || 2555;
      if (logoFile) data.logoKey = buildStorageKey(logoFile, req.proWorkspaceId);
      if (credFile) {
        data.credentialDocKey = buildStorageKey(credFile, req.proWorkspaceId);
        data.credentialStatus = 'PENDING_REVIEW';
      }

      const updated = await prisma.proWorkspace.update({
        where: { id: req.proWorkspaceId },
        data
      });

      await logProActivity(prisma, {
        workspaceId: req.proWorkspaceId,
        actorUserId: req.proUser.id,
        actorName: req.proUser.fullName,
        actorRole: req.proUser.role?.name || req.proUser.roleKey,
        action: 'WORKSPACE_UPDATED',
        entityType: 'ProWorkspace',
        entityId: updated.id,
        summary: `Updated workspace profile / branding settings`,
        req
      });

      res.json({ workspace: sanitizeWorkspace(updated) });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/workspace/logo', authenticatePro, (req, res, next) => {
  try {
    if (!req.proWorkspace?.logoKey) throw new AppError('No logo uploaded', 404, 'NOT_FOUND');
    const filePath = resolveVaultPath(req.proWorkspace.logoKey);
    res.sendFile(filePath);
  } catch (err) {
    next(err);
  }
});

// Helper used by sensitive reveal endpoint if needed
export { decryptSensitive, encryptSensitive, sanitizeProUser, sanitizeWorkspace };
export default router;
