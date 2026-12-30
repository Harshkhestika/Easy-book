import { prisma } from '../../config/prisma.js';
import * as authService from './auth.service.js';

function getMeta(req) {
  return {
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'] || null
  };
}

export async function ownerRegister(req, res, next) {
  try {
    const result = await authService.registerCompanyOwner(req.body, getMeta(req));
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function createFirstBranch(req, res, next) {
  try {
    const branch = await authService.createFirstBranchForOwner(req.user, req.body, getMeta(req));
    res.status(201).json(branch);
  } catch (err) {
    next(err);
  }
}

export async function ownerLogin(req, res, next) {
  try {
    const result = await authService.loginOwner(req.body, getMeta(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function companyLookup(req, res, next) {
  try {
    const company = await authService.lookupCompanyForRegistration(req.params.companyCode);
    res.json(company);
  } catch (err) {
    next(err);
  }
}

export async function employeeRegister(req, res, next) {
  try {
    const result = await authService.registerEmployeeRequest(req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function listPendingRequests(req, res, next) {
  try {
    const requests = await authService.listRegistrationRequests(req.companyId);
    res.json(requests);
  } catch (err) {
    next(err);
  }
}

export async function approveRequest(req, res, next) {
  try {
    const result = await authService.approveRegistrationRequest(req.user, req.params.id, req.body, getMeta(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function rejectRequest(req, res, next) {
  try {
    const result = await authService.rejectRegistrationRequest(req.user, req.params.id, req.body.reason, getMeta(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function employeeLogin(req, res, next) {
  try {
    const result = await authService.loginEmployee(req.body, getMeta(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function refresh(req, res, next) {
  try {
    const result = await authService.refreshAuthSession(req.body.refreshToken, getMeta(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function logout(req, res, next) {
  try {
    const result = await authService.logoutSession(req.user.id, req.body?.refreshToken);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function forgotPassword(req, res, next) {
  try {
    const result = await authService.requestPasswordReset(req.body.identifier);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function resetPassword(req, res, next) {
  try {
    const result = await authService.completePasswordReset(req.body, getMeta(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function changePassword(req, res, next) {
  try {
    const result = await authService.changeUserPassword(req.user, req.body, getMeta(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function me(req, res, next) {
  try {
    const branches = await prisma.branch.findMany({
      where: { companyId: req.companyId, id: { in: req.allowedBranchIds } },
      orderBy: { branchCode: 'asc' }
    });
    const permissions = await prisma.permission.findMany({ orderBy: { module: 'asc' } });
    res.json({
      user: authService.sanitizeUser(req.user),
      company: req.user.company,
      branches,
      allPermissions: req.user.userType === 'OWNER' ? permissions : []
    });
  } catch (err) {
    next(err);
  }
}
