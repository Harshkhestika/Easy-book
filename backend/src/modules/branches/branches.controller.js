import * as branchesService from './branches.service.js';

function getMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] || null };
}

export async function list(req, res, next) {
  try {
    const includeInactive = req.query.includeInactive === 'true';
    const data = await branchesService.listBranches(req, includeInactive);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function create(req, res, next) {
  try {
    const branch = await branchesService.createBranch(req.user, req.body, getMeta(req));
    res.status(201).json(branch);
  } catch (err) {
    next(err);
  }
}

export async function details(req, res, next) {
  try {
    const data = await branchesService.getBranchDetails(req, req.params.id);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function update(req, res, next) {
  try {
    const updated = await branchesService.updateBranch(req.user, req.params.id, req.body, getMeta(req));
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

export async function deactivate(req, res, next) {
  try {
    const updated = await branchesService.setBranchActiveState(req.user, req.params.id, false, getMeta(req));
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

export async function activate(req, res, next) {
  try {
    const updated = await branchesService.setBranchActiveState(req.user, req.params.id, true, getMeta(req));
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

export async function assignEmployee(req, res, next) {
  try {
    const assignment = await branchesService.assignEmployeeToBranch(req.user, req.params.id, req.body.userId, getMeta(req));
    res.json(assignment);
  } catch (err) {
    next(err);
  }
}

export async function convertType(req, res, next) {
  try {
    const updated = await branchesService.convertBranchType(req.user, req.params.id, req.body, getMeta(req));
    res.json(updated);
  } catch (err) {
    next(err);
  }
}
