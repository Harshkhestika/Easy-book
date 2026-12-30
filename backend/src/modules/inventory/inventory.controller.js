import * as inventoryService from './inventory.service.js';
import * as bulkInwardService from './bulkInward.service.js';

function getMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] || null };
}

export async function list(req, res, next) {
  try {
    res.json(await inventoryService.listInventory(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function inward(req, res, next) {
  try {
    const result = await inventoryService.recordStockInward(req, req.body, req.file?.filename || null, getMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function adjust(req, res, next) {
  try {
    const result = await inventoryService.adjustStock(req, req.body, getMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function history(req, res, next) {
  try {
    res.json(await inventoryService.getProductHistory(req, req.params.productId, req.query));
  } catch (err) {
    next(err);
  }
}

export async function setBranchPrice(req, res, next) {
  try {
    res.json(await inventoryService.setBranchSellingPrice(req, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listBulkInwards(req, res, next) {
  try {
    res.json(await bulkInwardService.listBulkInwards(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function getBulkInwardDetail(req, res, next) {
  try {
    res.json(await bulkInwardService.getBulkInwardDetail(req, req.params.id));
  } catch (err) {
    next(err);
  }
}

export async function createBulkInward(req, res, next) {
  try {
    const result = await bulkInwardService.createOrSaveBulkInward(req, req.body, req.file?.filename || null, getMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function confirmBulkInward(req, res, next) {
  try {
    res.json(await bulkInwardService.confirmBulkInwardDraft(req, req.params.id, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function exportBulkInwards(req, res, next) {
  try {
    const { buffer, filename, contentType } = await bulkInwardService.exportBulkInwardReport(req, req.params.format, req.query);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function exportUnitConversions(req, res, next) {
  try {
    const { buffer, filename, contentType } = await bulkInwardService.exportUnitConversionsReport(req, req.params.format);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}
