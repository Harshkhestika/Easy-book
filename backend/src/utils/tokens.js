import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';

export function hashToken(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      uid: user.uid,
      userType: user.userType,
      companyId: user.companyId,
      tokenVersion: user.tokenVersion
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn }
  );
}

export function signRefreshToken(user, sessionId, familyId) {
  return jwt.sign(
    {
      sub: user.id,
      sid: sessionId,
      familyId,
      type: 'refresh',
      jti: crypto.randomUUID()
    },
    env.jwtRefreshSecret,
    { expiresIn: env.jwtRefreshExpiresIn }
  );
}

export async function issueSessionTokens(tx, user, meta = {}) {
  const sessionId = crypto.randomUUID();
  const familyId = crypto.randomUUID();
  const refreshToken = signRefreshToken(user, sessionId, familyId);
  const accessToken = signAccessToken(user);

  await tx.userSession.create({
    data: {
      id: sessionId,
      userId: user.id,
      refreshTokenHash: hashToken(refreshToken),
      familyId,
      userAgent: meta.userAgent || null,
      ipAddress: meta.ipAddress || null,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    }
  });

  return { accessToken, refreshToken, sessionId };
}

export async function rotateRefreshToken(rawRefreshToken, meta = {}) {
  let payload;
  try {
    payload = jwt.verify(rawRefreshToken, env.jwtRefreshSecret);
  } catch {
    throw new AppError('Invalid or expired refresh token', 401, 'INVALID_REFRESH_TOKEN');
  }

  if (payload.type !== 'refresh' || !payload.sid) {
    throw new AppError('Malformed refresh token', 401, 'INVALID_REFRESH_TOKEN');
  }

  const session = await prisma.userSession.findUnique({
    where: { id: payload.sid },
    include: { user: true }
  });

  if (!session || !session.user || !session.user.isActive || session.user.isDeleted) {
    throw new AppError('Session not found or user inactive', 401, 'SESSION_REVOKED');
  }

  // Refresh token reuse detection
  if (session.revokedAt || session.loggedOutAt || session.refreshTokenHash !== hashToken(rawRefreshToken)) {
    await prisma.$transaction([
      prisma.userSession.updateMany({
        where: { familyId: session.familyId, revokedAt: null },
        data: { revokedAt: new Date() }
      }),
      prisma.user.update({
        where: { id: session.userId },
        data: { tokenVersion: { increment: 1 } }
      })
    ]);
    throw new AppError('Refresh token reuse detected. All sessions in family revoked.', 401, 'TOKEN_REUSE_DETECTED');
  }

  if (session.expiresAt < new Date()) {
    throw new AppError('Refresh session expired. Please sign in again.', 401, 'SESSION_EXPIRED');
  }

  return prisma.$transaction(async (tx) => {
    await tx.userSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() }
    });

    const newSessionId = crypto.randomUUID();
    const newRefreshToken = signRefreshToken(session.user, newSessionId, session.familyId);
    const newAccessToken = signAccessToken(session.user);

    await tx.userSession.create({
      data: {
        id: newSessionId,
        userId: session.userId,
        refreshTokenHash: hashToken(newRefreshToken),
        familyId: session.familyId,
        userAgent: meta.userAgent || session.userAgent,
        ipAddress: meta.ipAddress || session.ipAddress,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      }
    });

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      user: session.user
    };
  });
}
