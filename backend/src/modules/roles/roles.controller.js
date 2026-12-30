import * as rolesService from './roles.service.js';

function getMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] || null };
}

export async function list(req, res, next) {
  try {
    res.json(await rolesService.listRoles(req));
  } catch (err) {
    next(err);
  }
}

export async function create(req, res, next) {
  try {
    res.status(201).json(await rolesService.createCustomRole(req.user, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function update(req, res, next) {
  try {
    res.json(await rolesService.updateCustomRole(req.user, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function duplicate(req, res, next) {
  try {
    res.status(201).json(await rolesService.duplicateCustomRole(req.user, req.params.id, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function remove(req, res, next) {
  try {
    const reassignToRoleId = req.body?.reassignToRoleId || req.query?.reassignToRoleId || null;
    res.json(await rolesService.deleteCustomRole(req.user, req.params.id, { reassignToRoleId }, getMeta(req)));
  } catch (err) {
    next(err);
  }
}
