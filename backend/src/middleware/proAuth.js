import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from './errorHandler.js';

export function signProAccessToken(proUser) {
  return jwt.sign(
    {
      scope: 'PRO_USER',
      sub: proUser.id,
      workspaceId: proUser.workspaceId,
      roleKey: proUser.roleKey,
      isOwner: proUser.isOwner,
      tokenVersion: proUser.tokenVersion
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn }
  );
}

export function signProRefreshToken(proUser, sessionId, familyId) {
  return jwt.sign(
    {
      scope: 'PRO_REFRESH',
      sub: proUser.id,
      workspaceId: proUser.workspaceId,
      sid: sessionId,
      familyId
    },
    env.jwtRefreshSecret,
    { expiresIn: env.jwtRefreshExpiresIn }
  );
}

export function signClientPortalToken(access) {
  return jwt.sign(
    {
      scope: 'PRO_CLIENT_PORTAL',
      sub: access.id,
      workspaceId: access.workspaceId,
      clientId: access.clientId,
      tokenVersion: access.tokenVersion
    },
    env.jwtAccessSecret,
    { expiresIn: '12h' }
  );
}

export async function authenticatePro(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AppError('Missing Professional Portal access token', 401, 'PRO_UNAUTHORIZED');
    }
    const token = authHeader.slice(7);
    let payload;
    try {
      payload = jwt.verify(token, env.jwtAccessSecret);
    } catch {
      throw new AppError('Invalid or expired Professional access token', 401, 'PRO_INVALID_TOKEN');
    }

    // Strict domain separation: reject ERP or Client Portal tokens
    if (payload.scope !== 'PRO_USER') {
      throw new AppError('Invalid token domain for BillMaster Professional', 403, 'CROSS_PORTAL_FORBIDDEN');
    }

    const proUser = await prisma.proUser.findUnique({
      where: { id: payload.sub },
      include: {
        workspace: true,
        role: true,
        clientAssignments: true
      }
    });

    if (
      !proUser ||
      !proUser.isActive ||
      proUser.isDeleted ||
      !proUser.workspace?.isActive ||
      proUser.tokenVersion !== payload.tokenVersion
    ) {
      throw new AppError('Professional session revoked or account deactivated', 401, 'PRO_SESSION_REVOKED');
    }

    const effectivePerms = proUser.isOwner
      ? ['*']
      : Array.from(new Set([...(proUser.role?.permissionKeys || []), ...(proUser.permissionKeys || [])]));

    req.proUser = proUser;
    req.proWorkspace = proUser.workspace;
    req.proWorkspaceId = proUser.workspaceId;
    req.proPermissions = effectivePerms;
    req.assignedClientIds = proUser.clientAssignments.map((a) => a.clientId);
    req.clientAssignmentMap = Object.fromEntries(proUser.clientAssignments.map((a) => [a.clientId, a]));

    next();
  } catch (err) {
    next(err);
  }
}

export function requireProOwner(req, _res, next) {
  if (!req.proUser?.isOwner) {
    return next(new AppError('Only Workspace Primary Administrator can perform this action', 403, 'PRO_OWNER_ONLY'));
  }
  next();
}

export function requireProPermission(...keys) {
  const flat = keys.flat();
  return (req, _res, next) => {
    if (req.proUser?.isOwner || req.proPermissions?.includes('*')) return next();
    if (!flat.some((k) => req.proPermissions?.includes(k))) {
      return next(new AppError(`Missing required Professional permission: ${flat.join(' or ')}`, 403, 'PRO_FORBIDDEN'));
    }
    next();
  };
}

/**
 * Enforces strict tenant isolation + client-level assignment & optional assignment capability check.
 */
export async function assertProClientAccess(req, clientId, assignmentCap = null) {
  if (!clientId) throw new AppError('Client ID is required', 400, 'CLIENT_ID_REQUIRED');

  const client = await prisma.proClient.findFirst({
    where: { id: clientId, workspaceId: req.proWorkspaceId }
  });
  if (!client) {
    throw new AppError('Client workspace not found or cross-tenant access denied', 404, 'CLIENT_NOT_FOUND');
  }

  if (req.proUser?.isOwner) return { client, assignment: null };

  const assignment = req.clientAssignmentMap?.[clientId];
  if (!assignment) {
    throw new AppError('You are not assigned to this client workspace', 403, 'CLIENT_UNASSIGNED');
  }
  if (assignmentCap && !assignment[assignmentCap]) {
    throw new AppError(`Client-level permission denied (${assignmentCap})`, 403, 'CLIENT_CAP_FORBIDDEN');
  }

  return { client, assignment };
}

export async function authenticateClientPortal(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AppError('Missing Client Portal access token', 401, 'PORTAL_UNAUTHORIZED');
    }
    const token = authHeader.slice(7);
    let payload;
    try {
      payload = jwt.verify(token, env.jwtAccessSecret);
    } catch {
      throw new AppError('Invalid or expired Client Portal token', 401, 'PORTAL_INVALID_TOKEN');
    }

    if (payload.scope !== 'PRO_CLIENT_PORTAL') {
      throw new AppError('Invalid token scope for Client Portal', 403, 'CROSS_PORTAL_FORBIDDEN');
    }

    const access = await prisma.proClientPortalAccess.findUnique({
      where: { id: payload.sub },
      include: { client: true, workspace: true }
    });

    if (
      !access ||
      !access.isEnabled ||
      !access.client?.isActive ||
      !access.workspace?.isActive ||
      access.tokenVersion !== payload.tokenVersion ||
      (access.expiresAt && access.expiresAt < new Date())
    ) {
      throw new AppError('Client Portal access disabled, expired, or revoked', 401, 'PORTAL_REVOKED');
    }

    // Strict IDOR protection: if clientId param/query/body exists and mismatches, reject immediately
    const requestedClientId = req.params?.clientId || req.query?.clientId || req.body?.clientId;
    if (requestedClientId && requestedClientId !== access.clientId) {
      throw new AppError('Cross-client access denied', 403, 'IDOR_BLOCKED');
    }

    req.portalAccess = access;
    req.portalClient = access.client;
    req.portalWorkspace = access.workspace;
    req.portalClientId = access.clientId;
    req.portalWorkspaceId = access.workspaceId;
    next();
  } catch (err) {
    next(err);
  }
}
