import * as bomService from './bom.service.js';
import * as productionService from './production.service.js';
import * as reportsService from './manufacturingReports.service.js';

function getMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] || null };
}

export async function dashboard(req, res, next) {
  try {
    res.json(await reportsService.getManufacturingDashboard(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function rawMaterials(req, res, next) {
  try {
    res.json(await bomService.listRawMaterialsCatalog(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function listBoms(req, res, next) {
  try {
    res.json(await bomService.listBoms(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function createBom(req, res, next) {
  try {
    res.status(201).json(await bomService.createBom(req, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function updateBom(req, res, next) {
  try {
    res.json(await bomService.updateBom(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listOrders(req, res, next) {
  try {
    res.json(await productionService.listProductionOrders(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function orderDetail(req, res, next) {
  try {
    res.json(await productionService.getProductionOrderDetail(req, req.params.id));
  } catch (err) {
    next(err);
  }
}

export async function createOrder(req, res, next) {
  try {
    const result = await productionService.createProductionOrder(req, req.body, getMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function transitionOrder(req, res, next) {
  try {
    res.json(await productionService.transitionProductionOrder(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function consumeMaterials(req, res, next) {
  try {
    const result = await productionService.recordMaterialConsumption(req, req.params.id, req.body, getMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function addExpense(req, res, next) {
  try {
    res.status(201).json(await productionService.addProductionExpense(req, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function completeBatch(req, res, next) {
  try {
    const result = await productionService.completeProductionBatch(req, req.params.id, req.body, getMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function reports(req, res, next) {
  try {
    res.json(await reportsService.getManufacturingReports(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function exportReport(req, res, next) {
  try {
    const { buffer, filename, contentType } = await reportsService.exportManufacturingReport(req, req.params.format, req.query);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}
