import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';

export const QB_UPLOAD_DIR = path.resolve(process.cwd(), 'qb_uploads');
if (!fs.existsSync(QB_UPLOAD_DIR)) {
  fs.mkdirSync(QB_UPLOAD_DIR, { recursive: true });
}

export function signQbAccessToken(profile) {
  return jwt.sign(
    {
      scope: 'QUICK_BILLING',
      sub: profile.id,
      email: profile.email,
      tokenVersion: profile.tokenVersion
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn }
  );
}

export function signQbRefreshToken(profile, sessionId, familyId) {
  return jwt.sign(
    {
      scope: 'QUICK_BILLING_REFRESH',
      sub: profile.id,
      sid: sessionId,
      familyId
    },
    env.jwtRefreshSecret,
    { expiresIn: env.jwtRefreshExpiresIn }
  );
}

export async function authenticateQuickBilling(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AppError('Missing Quick Billing access token', 401, 'QB_UNAUTHORIZED');
    }
    const token = authHeader.slice(7);
    let payload;
    try {
      payload = jwt.verify(token, env.jwtAccessSecret);
    } catch {
      throw new AppError('Invalid or expired Quick Billing session', 401, 'QB_INVALID_TOKEN');
    }

    if (payload.scope !== 'QUICK_BILLING') {
      throw new AppError('Invalid token scope for Quick Billing', 403, 'QB_SCOPE_FORBIDDEN');
    }

    const profile = await prisma.quickBillingProfile.findUnique({
      where: { id: payload.sub },
      include: {
        memberships: {
          where: { isActive: true },
          include: {
            business: {
              include: { settings: true }
            }
          }
        }
      }
    });

    if (!profile || !profile.isActive || profile.tokenVersion !== payload.tokenVersion) {
      throw new AppError('Quick Billing account inactive or session revoked', 401, 'QB_SESSION_REVOKED');
    }

    req.qbProfile = profile;
    req.qbBusinesses = profile.memberships.map((m) => m.business).filter((b) => b?.isActive);
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireQuickBusiness(req, _res, next) {
  try {
    const businessId = req.params.businessId || req.headers['x-qb-business-id'] || req.query.businessId;
    if (!businessId) {
      throw new AppError('Active Quick Billing business is required', 400, 'QB_BUSINESS_REQUIRED');
    }

    const membership = await prisma.billingMembership.findFirst({
      where: {
        businessId: String(businessId),
        profileId: req.qbProfile.id,
        isActive: true,
        business: { isActive: true }
      },
      include: {
        business: { include: { settings: true } }
      }
    });

    if (!membership) {
      throw new AppError('You do not have access to this Quick Billing business', 403, 'QB_BUSINESS_FORBIDDEN');
    }

    req.qbMembership = membership;
    req.qbBusiness = membership.business;
    req.qbBusinessId = membership.business.id;
    next();
  } catch (err) {
    next(err);
  }
}

export async function logBillingActivity(txOrPrisma, { businessId, profileId = null, actorName, action, entityType, entityId = null, summary, detailsJson = null }) {
  return txOrPrisma.billingActivityLog.create({
    data: { businessId, profileId, actorName, action, entityType, entityId, summary, detailsJson }
  });
}

const imageStorage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const sub = req.params.businessId || 'general';
    const dir = path.join(QB_UPLOAD_DIR, sub);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const safeExt = path.extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 10) || '.png';
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${safeExt}`);
  }
});

export const qbAssetUpload = multer({
  storage: imageStorage,
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /^image\/(png|jpeg|jpg|webp|svg\+xml)$/i.test(file.mimetype);
    if (!ok) return cb(new AppError('Only PNG, JPG, WEBP, or SVG images are allowed', 400, 'QB_INVALID_FILE'));
    return cb(null, true);
  }
});

export const qbAttachmentUpload = multer({
  storage: imageStorage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /^(image\/(png|jpeg|jpg|webp|svg\+xml)|application\/pdf|text\/csv)$/i.test(file.mimetype);
    if (!ok) return cb(new AppError('Only PDF, CSV, or Image files are allowed', 400, 'QB_INVALID_FILE'));
    return cb(null, true);
  }
});

export function saveQbBufferToDisk(businessId, subDir, fileName, buffer) {
  const dir = path.resolve(QB_UPLOAD_DIR, String(businessId), subDir);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const safeName = String(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const absPath = path.join(dir, safeName);
  fs.writeFileSync(absPath, buffer);
  const stat = fs.statSync(absPath);
  const storageKey = `${businessId}/${subDir}/${safeName}`;
  return { storageKey, fileSize: stat.size, absPath };
}

export function getQbDiskFileSize(storageKey) {
  const absPath = resolveQbAssetPath(storageKey);
  if (!absPath) return 0;
  try {
    return fs.statSync(absPath).size;
  } catch {
    return 0;
  }
}

export function deleteQbDiskFile(storageKey) {
  const absPath = resolveQbAssetPath(storageKey);
  if (absPath && fs.existsSync(absPath)) {
    try { fs.unlinkSync(absPath); } catch { /* ignore */ }
  }
}

export function resolveQbAssetPath(storageKey) {
  if (!storageKey) return null;
  const resolved = path.resolve(QB_UPLOAD_DIR, storageKey);
  if (!resolved.startsWith(QB_UPLOAD_DIR)) {
    throw new AppError('Invalid asset path', 403, 'QB_INVALID_ASSET');
  }
  return fs.existsSync(resolved) ? resolved : null;
}
