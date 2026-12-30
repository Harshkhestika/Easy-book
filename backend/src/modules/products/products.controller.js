import * as productsService from './products.service.js';

function getMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] || null };
}

export async function meta(req, res, next) {
  try {
    res.json(await productsService.getProductMeta(req.companyId));
  } catch (err) {
    next(err);
  }
}

export async function addCategory(req, res, next) {
  try {
    res.status(201).json(await productsService.createCategory(req.companyId, req.body.name));
  } catch (err) {
    next(err);
  }
}

export async function addUnit(req, res, next) {
  try {
    res.status(201).json(await productsService.createUnit(req.companyId, req.body));
  } catch (err) {
    next(err);
  }
}

export async function getUnits(req, res, next) {
  try {
    res.json(await productsService.getProductUnits(req.companyId, req.params.id));
  } catch (err) {
    next(err);
  }
}

export async function saveUnits(req, res, next) {
  try {
    res.json(await productsService.saveProductUnits(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function list(req, res, next) {
  try {
    res.json(await productsService.listProducts(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function create(req, res, next) {
  try {
    res.status(201).json(await productsService.createProduct(req, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function update(req, res, next) {
  try {
    res.json(await productsService.updateProduct(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function setBranches(req, res, next) {
  try {
    res.json(await productsService.setBranchAvailability(req.user, req.params.id, req.body.branchIds, getMeta(req)));
  } catch (err) {
    next(err);
  }
}
