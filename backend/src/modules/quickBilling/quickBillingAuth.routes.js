import crypto from 'crypto';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import { hashProToken } from '../../utils/proCrypto.js';
import {
  authenticateQuickBilling,
  logBillingActivity,
  signQbAccessToken,
  signQbRefreshToken
} from './quickBillingAuth.js';
import { BILLING_UNITS, INDIAN_STATES, STANDARD_GST_RATES, resolveStateAndCode } from './indianStates.js';

const router = express.Router();

const BUSINESS_TYPES = [
  'RETAIL_SHOP',
  'WHOLESALE_BUSINESS',
  'TRADER',
  'MANUFACTURER',
  'SERVICE_PROVIDER',
  'FREELANCER',
  'DISTRIBUTOR',
  'OTHER'
];

const GST_STATUSES = ['REGULAR', 'COMPOSITION', 'UNREGISTERED', 'SEZ_EXPORT', 'OTHER'];

async function issueQbSession(tx, profile, req) {
  const sessionId = crypto.randomUUID();
  const familyId = crypto.randomUUID();
  const accessToken = signQbAccessToken(profile);
  const refreshToken = signQbRefreshToken(profile, sessionId, familyId);

  await tx.billingSession.create({
    data: {
      id: sessionId,
      profileId: profile.id,
      refreshTokenHash: hashProToken(refreshToken),
      familyId,
      userAgent: req.headers['user-agent']?.slice(0, 220) || null,
      ipAddress: req.ip || null,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    }
  });

  return { accessToken, refreshToken, sessionId };
}

export function sanitizeQbProfile(profile) {
  return {
    id: profile.id,
    fullName: profile.fullName,
    email: profile.email,
    mobile: profile.mobile,
    sourcePortal: profile.sourcePortal,
    emailVerified: profile.emailVerified,
    lastLoginAt: profile.lastLoginAt
  };
}

export function sanitizeQbBusiness(b) {
  if (!b) return null;
  return {
    id: b.id,
    businessCode: b.businessCode,
    businessName: b.businessName,
    ownerName: b.ownerName,
    businessType: b.businessType,
    address: b.address,
    city: b.city,
    state: b.state,
    stateCode: b.stateCode,
    pinCode: b.pinCode,
    mobile: b.mobile,
    email: b.email,
    website: b.website,
    gstStatus: b.gstStatus,
    gstin: b.gstin,
    pan: b.pan,
    hasLogo: Boolean(b.logoKey),
    hasSignature: Boolean(b.signatureKey),
    invoicePrefix: b.invoicePrefix,
    financialYear: b.financialYear,
    defaultCurrency: b.defaultCurrency,
    defaultTerms: b.defaultTerms,
    headOfficeAddress: b.headOfficeAddress,
    cinNo: b.cinNo,
    profileCompleted: b.profileCompleted,
    settings: b.settings || null,
    createdAt: b.createdAt
  };
}

async function getProfileBusinesses(profileId) {
  const memberships = await prisma.billingMembership.findMany({
    where: { profileId, isActive: true, business: { isActive: true } },
    include: { business: { include: { settings: true } } },
    orderBy: { createdAt: 'asc' }
  });
  return memberships.map((m) => sanitizeQbBusiness(m.business));
}

// Public metadata catalog for dropdowns (Indian states, units, GST rates)
router.get('/meta', (_req, res) => {
  res.json({
    states: INDIAN_STATES,
    units: BILLING_UNITS,
    gstRates: STANDARD_GST_RATES,
    businessTypes: BUSINESS_TYPES,
    gstStatuses: GST_STATUSES
  });
});

// 1. Register dedicated Quick Billing user + initial business profile
router.post('/auth/register', async (req, res, next) => {
  try {
    const body = z.object({
      fullName: z.string().min(2),
      mobile: z.string().min(6),
      email: z.string().email(),
      password: z.string().min(6),
      confirmPassword: z.string().optional(),
      businessName: z.string().min(2),
      businessType: z.enum(BUSINESS_TYPES).default('RETAIL_SHOP'),
      gstStatus: z.enum(GST_STATUSES).default('UNREGISTERED'),
      state: z.string().optional(),
      gstin: z.string().optional().nullable()
    }).parse(req.body);

    if (body.confirmPassword && body.password !== body.confirmPassword) {
      throw new AppError('Password and Confirm Password do not match', 400, 'PASSWORD_MISMATCH');
    }

    const emailNorm = body.email.trim().toLowerCase();
    const existing = await prisma.quickBillingProfile.findUnique({ where: { email: emailNorm } });
    if (existing) {
      throw new AppError(
        'An account with this email already exists in Quick Billing. Please sign in instead.',
        409,
        'QB_EMAIL_EXISTS'
      );
    }

    const passwordHash = await bcrypt.hash(body.password, 10);
    const verifyRaw = crypto.randomBytes(20).toString('hex');
    const resolvedState = resolveStateAndCode(body.state || 'Delhi', 'Delhi', '07');

    const result = await prisma.$transaction(async (tx) => {
      const profile = await tx.quickBillingProfile.create({
        data: {
          fullName: body.fullName.trim(),
          email: emailNorm,
          mobile: body.mobile.trim(),
          passwordHash,
          sourcePortal: 'QUICK_BILLING',
          emailVerified: false,
          emailVerifyTokenHash: hashProToken(verifyRaw),
          lastLoginAt: new Date()
        }
      });

      const bCount = await tx.billingBusiness.count();
      const businessCode = `QB-${new Date().getFullYear()}-${String(bCount + 1).padStart(4, '0')}`;
      const cleanGstin = body.gstStatus === 'UNREGISTERED' ? null : (body.gstin?.trim().toUpperCase() || null);

      const business = await tx.billingBusiness.create({
        data: {
          ownerProfileId: profile.id,
          businessCode,
          businessName: body.businessName.trim(),
          ownerName: body.fullName.trim(),
          businessType: body.businessType,
          state: resolvedState.name,
          stateCode: resolvedState.code,
          mobile: body.mobile.trim(),
          email: emailNorm,
          gstStatus: body.gstStatus,
          gstin: cleanGstin,
          invoicePrefix: 'EB',
          financialYear: '2026-27',
          defaultCurrency: 'INR',
          profileCompleted: false
        }
      });

      await tx.billingMembership.create({
        data: {
          businessId: business.id,
          profileId: profile.id,
          role: 'OWNER',
          permissions: ['*']
        }
      });

      const settings = await tx.billingSettings.create({
        data: {
          businessId: business.id,
          defaultGstRate: body.gstStatus === 'REGULAR' || body.gstStatus === 'SEZ_EXPORT' ? 18 : 0,
          defaultUnit: 'PCS',
          defaultDiscountType: 'FIXED',
          defaultPaymentMethod: 'CASH',
          financialYear: '2026-27',
          termsAndConditions: 'Goods once sold will not be taken back. Subject to local jurisdiction.'
        }
      });

      await logBillingActivity(tx, {
        businessId: business.id,
        profileId: profile.id,
        actorName: profile.fullName,
        action: 'BUSINESS_REGISTERED',
        entityType: 'BillingBusiness',
        entityId: business.id,
        summary: `Registered Quick Billing business "${business.businessName}" (${businessCode})`
      });

      const tokens = await issueQbSession(tx, profile, req);
      return { profile, business: { ...business, settings }, tokens, verifyRaw };
    });

    res.status(201).json({
      message: 'Quick Billing account created successfully',
      profile: sanitizeQbProfile(result.profile),
      businesses: [sanitizeQbBusiness(result.business)],
      accessToken: result.tokens.accessToken,
      refreshToken: result.tokens.refreshToken,
      emailVerifyPreviewToken: env.nodeEnv !== 'production' ? result.verifyRaw : undefined
    });
  } catch (err) {
    next(err);
  }
});

// 2. Login via Quick Billing standalone OR existing BillMaster ERP / Professional Portal credentials
router.post('/auth/login', async (req, res, next) => {
  try {
    const body = z.object({
      identifier: z.string().optional(),
      email: z.string().optional(),
      password: z.string().min(1)
    }).parse(req.body);

    const ident = String(body.identifier ?? body.email ?? '').trim();
    if (!ident) throw new AppError('Email or login ID is required', 400, 'QB_IDENTIFIER_REQUIRED');
    const identLower = ident.toLowerCase();

    let matchedProfile = null;

    // A) Try existing QuickBillingProfile directly (if it has its own passwordHash)
    const directProfile = await prisma.quickBillingProfile.findUnique({ where: { email: identLower } });
    if (directProfile) {
      if (!directProfile.isActive) {
        throw new AppError('Quick Billing account is inactive', 403, 'QB_INACTIVE');
      }
      if (directProfile.passwordHash && await bcrypt.compare(body.password, directProfile.passwordHash)) {
        matchedProfile = directProfile;
      }
    }

    // B) Try existing Main BillMaster ERP User (without creating duplicate ERP user)
    if (!matchedProfile) {
      const erpUser = await prisma.user.findFirst({
        where: {
          isDeleted: false,
          isActive: true,
          OR: [{ email: identLower }, { username: ident }, { uid: ident.toUpperCase() }]
        }
      });
      if (erpUser && await bcrypt.compare(body.password, erpUser.passwordHash)) {
        matchedProfile = await prisma.quickBillingProfile.findFirst({
          where: { OR: [{ erpUserId: erpUser.id }, { email: erpUser.email.toLowerCase() }] }
        });
        if (!matchedProfile) {
          matchedProfile = await prisma.quickBillingProfile.create({
            data: {
              fullName: erpUser.fullName,
              email: erpUser.email.toLowerCase(),
              mobile: erpUser.mobile || null,
              sourcePortal: 'ERP',
              erpUserId: erpUser.id,
              emailVerified: true,
              lastLoginAt: new Date()
            }
          });
        } else if (!matchedProfile.erpUserId) {
          matchedProfile = await prisma.quickBillingProfile.update({
            where: { id: matchedProfile.id },
            data: { erpUserId: erpUser.id }
          });
        }
      }
    }

    // C) Try existing BillMaster Professional Portal ProUser (CA Owner via email/ID or Staff via ID)
    if (!matchedProfile) {
      const proCandidates = await prisma.proUser.findMany({
        where: {
          isDeleted: false,
          isActive: true,
          OR: [{ email: identLower }, { employeeId: ident }]
        }
      });
      for (const cand of proCandidates) {
        if (await bcrypt.compare(body.password, cand.passwordHash)) {
          matchedProfile = await prisma.quickBillingProfile.findFirst({
            where: { OR: [{ proUserId: cand.id }, { email: cand.email.toLowerCase() }] }
          });
          if (!matchedProfile) {
            matchedProfile = await prisma.quickBillingProfile.create({
              data: {
                fullName: cand.fullName,
                email: cand.email.toLowerCase(),
                mobile: cand.mobile || null,
                sourcePortal: 'PRO',
                proUserId: cand.id,
                emailVerified: cand.emailVerified,
                lastLoginAt: new Date()
              }
            });
          } else if (!matchedProfile.proUserId) {
            matchedProfile = await prisma.quickBillingProfile.update({
              where: { id: matchedProfile.id },
              data: { proUserId: cand.id }
            });
          }
          break;
        }
      }
    }

    if (!matchedProfile) {
      throw new AppError('Invalid Quick Billing / BillMaster credentials', 401, 'QB_INVALID_CREDENTIALS');
    }
    if (!matchedProfile.isActive) {
      throw new AppError('Quick Billing account is suspended/inactive', 403, 'QB_ACCOUNT_INACTIVE');
    }

    const updatedProfile = await prisma.quickBillingProfile.update({
      where: { id: matchedProfile.id },
      data: { lastLoginAt: new Date() }
    });
    const tokens = await prisma.$transaction((tx) => issueQbSession(tx, updatedProfile, req));
    const businesses = await getProfileBusinesses(updatedProfile.id);

    res.json({
      profile: sanitizeQbProfile(updatedProfile),
      businesses,
      needsBusinessSetup: businesses.length === 0,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken
    });
  } catch (err) {
    next(err);
  }
});

// 3. Seamless SSO Exchange for an already logged-in ERP or CA Professional user
router.post('/auth/sso-exchange', async (req, res, next) => {
  try {
    const { portalToken } = z.object({ portalToken: z.string().min(10) }).parse(req.body);
    let payload;
    try {
      payload = jwt.verify(portalToken, env.jwtAccessSecret);
    } catch {
      throw new AppError('Existing session token expired. Please sign in manually.', 401, 'QB_SSO_EXPIRED');
    }

    let profile = null;
    if (payload.scope === 'PRO_USER') {
      const proUser = await prisma.proUser.findUnique({ where: { id: payload.sub } });
      if (!proUser || !proUser.isActive || proUser.isDeleted || proUser.tokenVersion !== payload.tokenVersion) {
        throw new AppError('Professional Portal session no longer active', 401, 'QB_SSO_INVALID');
      }
      profile = await prisma.quickBillingProfile.findFirst({
        where: { OR: [{ proUserId: proUser.id }, { email: proUser.email.toLowerCase() }] }
      });
      if (!profile) {
        profile = await prisma.quickBillingProfile.create({
          data: {
            fullName: proUser.fullName,
            email: proUser.email.toLowerCase(),
            mobile: proUser.mobile || null,
            sourcePortal: 'PRO',
            proUserId: proUser.id,
            emailVerified: proUser.emailVerified,
            lastLoginAt: new Date()
          }
        });
      }
    } else if (!payload.scope) {
      // Main BillMaster ERP User token
      const erpUser = await prisma.user.findUnique({ where: { id: payload.sub } });
      if (!erpUser || !erpUser.isActive || erpUser.isDeleted || erpUser.tokenVersion !== payload.tokenVersion) {
        throw new AppError('BillMaster ERP session no longer active', 401, 'QB_SSO_INVALID');
      }
      profile = await prisma.quickBillingProfile.findFirst({
        where: { OR: [{ erpUserId: erpUser.id }, { email: erpUser.email.toLowerCase() }] }
      });
      if (!profile) {
        profile = await prisma.quickBillingProfile.create({
          data: {
            fullName: erpUser.fullName,
            email: erpUser.email.toLowerCase(),
            mobile: erpUser.mobile || null,
            sourcePortal: 'ERP',
            erpUserId: erpUser.id,
            emailVerified: true,
            lastLoginAt: new Date()
          }
        });
      }
    } else {
      throw new AppError('Unsupported session type for Quick Billing exchange', 403, 'QB_SSO_UNSUPPORTED');
    }

    const tokens = await prisma.$transaction((tx) => issueQbSession(tx, profile, req));
    const businesses = await getProfileBusinesses(profile.id);

    res.json({
      profile: sanitizeQbProfile(profile),
      businesses,
      needsBusinessSetup: businesses.length === 0,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken
    });
  } catch (err) {
    next(err);
  }
});

// 4. Refresh / Logout / Forgot & Reset Password
router.post('/auth/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = z.object({ refreshToken: z.string().min(10) }).parse(req.body);
    let payload;
    try {
      payload = jwt.verify(refreshToken, env.jwtRefreshSecret);
    } catch {
      throw new AppError('Invalid or expired refresh token', 401, 'QB_INVALID_REFRESH');
    }
    if (payload.scope !== 'QUICK_BILLING_REFRESH' || !payload.sid) {
      throw new AppError('Invalid token domain', 403, 'QB_SCOPE_FORBIDDEN');
    }
    const session = await prisma.billingSession.findUnique({
      where: { id: payload.sid },
      include: { profile: true }
    });
    if (!session || !session.profile?.isActive || session.revokedAt || session.loggedOutAt || session.refreshTokenHash !== hashProToken(refreshToken) || session.expiresAt < new Date()) {
      throw new AppError('Quick Billing session invalid or expired', 401, 'QB_SESSION_REVOKED');
    }
    const rotated = await prisma.$transaction(async (tx) => {
      await tx.billingSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
      const newSid = crypto.randomUUID();
      const nextAccess = signQbAccessToken(session.profile);
      const nextRefresh = signQbRefreshToken(session.profile, newSid, session.familyId);
      await tx.billingSession.create({
        data: {
          id: newSid,
          profileId: session.profileId,
          refreshTokenHash: hashProToken(nextRefresh),
          familyId: session.familyId,
          userAgent: session.userAgent,
          ipAddress: session.ipAddress,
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

router.post('/auth/logout', authenticateQuickBilling, async (req, res, next) => {
  try {
    const rawRefresh = req.body?.refreshToken;
    if (rawRefresh) {
      await prisma.billingSession.updateMany({
        where: { profileId: req.qbProfile.id, refreshTokenHash: hashProToken(rawRefresh), loggedOutAt: null },
        data: { loggedOutAt: new Date(), revokedAt: new Date() }
      });
    }
    res.json({ message: 'Signed out cleanly' });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/logout-all', authenticateQuickBilling, async (req, res, next) => {
  try {
    await prisma.$transaction([
      prisma.billingSession.updateMany({ where: { profileId: req.qbProfile.id, revokedAt: null }, data: { revokedAt: new Date(), loggedOutAt: new Date() } }),
      prisma.quickBillingProfile.update({ where: { id: req.qbProfile.id }, data: { tokenVersion: { increment: 1 } } })
    ]);
    res.json({ message: 'All Quick Billing sessions revoked' });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/forgot-password', async (req, res, next) => {
  try {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const profile = await prisma.quickBillingProfile.findUnique({ where: { email: email.trim().toLowerCase() } });
    let devResetToken;
    if (profile && profile.isActive) {
      const raw = crypto.randomBytes(24).toString('hex');
      await prisma.billingPasswordReset.create({
        data: {
          profileId: profile.id,
          tokenHash: hashProToken(raw),
          expiresAt: new Date(Date.now() + 60 * 60 * 1000)
        }
      });
      if (env.nodeEnv !== 'production') devResetToken = raw;
    }
    res.json({
      message: 'If a Quick Billing account matches this email, a password reset link has been generated.',
      devResetToken
    });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/reset-password', async (req, res, next) => {
  try {
    const { token, newPassword } = z.object({
      token: z.string().min(10),
      newPassword: z.string().min(6)
    }).parse(req.body);

    const rec = await prisma.billingPasswordReset.findUnique({ where: { tokenHash: hashProToken(token.trim()) } });
    if (!rec || rec.usedAt || rec.expiresAt < new Date()) {
      throw new AppError('Invalid or expired password reset token', 400, 'QB_INVALID_RESET_TOKEN');
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.$transaction([
      prisma.quickBillingProfile.update({
        where: { id: rec.profileId },
        data: { passwordHash, tokenVersion: { increment: 1 } }
      }),
      prisma.billingPasswordReset.update({ where: { id: rec.id }, data: { usedAt: new Date() } }),
      prisma.billingSession.updateMany({ where: { profileId: rec.profileId, revokedAt: null }, data: { revokedAt: new Date() } })
    ]);
    res.json({ message: 'Password updated successfully. Please sign in.' });
  } catch (err) {
    next(err);
  }
});

router.get('/auth/me', authenticateQuickBilling, async (req, res, next) => {
  try {
    const [businesses, sessions] = await Promise.all([
      getProfileBusinesses(req.qbProfile.id),
      prisma.billingSession.findMany({
        where: { profileId: req.qbProfile.id, revokedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, ipAddress: true, userAgent: true, createdAt: true, expiresAt: true }
      })
    ]);
    res.json({
      profile: sanitizeQbProfile(req.qbProfile),
      businesses,
      sessions
    });
  } catch (err) {
    next(err);
  }
});

export default router;
