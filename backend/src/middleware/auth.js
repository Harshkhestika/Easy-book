import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from './errorHandler.js';

export async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AppError('Missing access token', 401, 'UNAUTHORIZED');
    }

    const token = authHeader.slice(7);
    let payload;
    try {
      payload = jwt.verify(token, env.jwtAccessSecret);
    } catch {
      throw new AppError('Invalid or expired access token', 401, 'INVALID_TOKEN');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        company: true,
        branchAssignments: {
          where: { isCurrent: true },
          include: { branch: true }
        },
        userPermissions: {
          where: { granted: true },
          include: { permission: true }
        },
        role: {
          include: {
            rolePermissions: { include: { permission: true } }
          }
        }
      }
    });

    if (!user || !user.isActive || user.isDeleted || user.tokenVersion !== payload.tokenVersion) {
      throw new AppError('User inactive, deleted, or session revoked', 401, 'SESSION_REVOKED');
    }

    let allowedBranchIds = [];
    if (user.userType === 'OWNER') {
      const branches = await prisma.branch.findMany({
        where: { companyId: user.companyId, isActive: true },
        select: { id: true }
      });
      allowedBranchIds = branches.map((b) => b.id);
    } else if (user.userType === 'EMPLOYEE') {
      const currentAssignment = user.branchAssignments[0];
      if (!currentAssignment || !currentAssignment.branch?.isActive) {
        throw new AppError('No active branch assigned to this employee', 403, 'NO_ASSIGNED_BRANCH');
      }
      allowedBranchIds = [currentAssignment.branchId];
    } else {
      allowedBranchIds = user.branchAssignments.filter((a) => a.branch?.isActive).map((a) => a.branchId);
    }

    const requestedBranchId = req.query.branchId || req.body?.branchId || req.params?.branchId;
    if (requestedBranchId && requestedBranchId !== 'ALL') {
      if (!allowedBranchIds.includes(requestedBranchId)) {
        throw new AppError('Access to requested branch is denied', 403, 'BRANCH_FORBIDDEN');
      }
      req.scopedBranchIds = [requestedBranchId];
    } else if (user.userType === 'EMPLOYEE') {
      req.scopedBranchIds = allowedBranchIds;
    } else {
      req.scopedBranchIds = allowedBranchIds;
    }

    req.user = user;
    req.companyId = user.companyId;
    req.allowedBranchIds = allowedBranchIds;
    req.permissionKeys = user.userPermissions.map((up) => up.permission.key);

    next();
  } catch (err) {
    next(err);
  }
}

export function requireOwner(req, _res, next) {
  if (req.user?.userType !== 'OWNER') {
    return next(new AppError('Only Company Owners can access this resource', 403, 'OWNER_ONLY'));
  }
  next();
}

export function requirePermission(permissionKey) {
  return (req, _res, next) => {
    if (req.user?.userType === 'OWNER') return next();
    if (!req.permissionKeys?.includes(permissionKey)) {
      return next(new AppError(`Missing required permission: ${permissionKey}`, 403, 'FORBIDDEN'));
    }
    next();
  };
}

export function requireAnyPermission(...permissionKeys) {
  const flatKeys = permissionKeys.flat();
  return (req, _res, next) => {
    if (req.user?.userType === 'OWNER') return next();
    if (!flatKeys.some((k) => req.permissionKeys?.includes(k))) {
      return next(new AppError(`Missing one of required permissions: ${flatKeys.join(', ')}`, 403, 'FORBIDDEN'));
    }
    next();
  };
}
