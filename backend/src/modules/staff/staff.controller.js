import * as staffService from './staff.service.js';
import { getSuperEmployeesForPortal } from '../super-admin/superEmployeeAccess.helper.js';

function getMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] || null };
}

export async function listSuperEmployees(_req, res, next) {
  try {
    const superEmployees = await getSuperEmployeesForPortal('WAREHOUSE_ERP');
    res.json({ portalKey: 'WAREHOUSE_ERP', superEmployees });
  } catch (err) {
    next(err);
  }
}

export async function permissionsCatalogue(req, res, next) {
  try {
    const perms = await staffService.getPermissionsCatalogue(req);
    res.json(perms);
  } catch (err) {
    next(err);
  }
}

export async function listStaff(req, res, next) {
  try {
    const data = await staffService.listCompanyStaff(req, req.query);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function createStaff(req, res, next) {
  try {
    const created = await staffService.createStaffMember(req, req.body, getMeta(req));
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
}

export async function myProfile(req, res, next) {
  try {
    const detail = await staffService.getStaffDetail(req, req.user.id);
    res.json(detail);
  } catch (err) {
    next(err);
  }
}

export async function staffDetail(req, res, next) {
  try {
    const detail = await staffService.getStaffDetail(req, req.params.id);
    res.json(detail);
  } catch (err) {
    next(err);
  }
}

export async function updateStaff(req, res, next) {
  try {
    const updated = await staffService.updateStaffDetails(req, req.params.id, req.body, getMeta(req));
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

export async function changeBranch(req, res, next) {
  try {
    const result = await staffService.changeStaffBranch(req.user, req.params.id, req.body.branchId, getMeta(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function updatePermissions(req, res, next) {
  try {
    const result = await staffService.updateStaffPermissions(req, req.params.id, req.body, getMeta(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function toggleStatus(req, res, next) {
  try {
    const result = await staffService.toggleStaffStatus(req, req.params.id, req.body.isActive, getMeta(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function resetPassword(req, res, next) {
  try {
    const result = await staffService.resetStaffPassword(req, req.params.id, req.body, getMeta(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function deleteStaff(req, res, next) {
  try {
    const result = await staffService.softDeleteStaffMember(req.user, req.params.id, req.body?.reason, getMeta(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function restoreStaff(req, res, next) {
  try {
    const result = await staffService.restoreStaffMember(req.user, req.params.id, getMeta(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
}
