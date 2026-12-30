import { prisma } from '../../config/prisma.js';
import * as purchasesService from './purchases.service.js';
import * as supplierHistoryService from './supplierHistory.service.js';

function getMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] || null };
}

export async function listSuppliers(req, res, next) {
  try {
    res.json(await purchasesService.listSuppliers(req.companyId, req.query.search));
  } catch (err) {
    next(err);
  }
}

export async function createSupplier(req, res, next) {
  try {
    res.status(201).json(await purchasesService.createSupplier(prisma, req.companyId, req.body));
  } catch (err) {
    next(err);
  }
}

export async function updateSupplier(req, res, next) {
  try {
    res.json(await supplierHistoryService.updateSupplierDetails(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function supplierHistory(req, res, next) {
  try {
    res.json(await supplierHistoryService.getSupplierHistory(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function supplierProfile(req, res, next) {
  try {
    res.json(await supplierHistoryService.getSupplierProfile(req, req.params.id));
  } catch (err) {
    next(err);
  }
}

export async function productSuppliers(req, res, next) {
  try {
    res.json(await supplierHistoryService.getProductSupplierHistory(req, req.params.productId));
  } catch (err) {
    next(err);
  }
}

export async function exportSuppliersExcel(req, res, next) {
  try {
    const { buffer, filename } = await supplierHistoryService.generateSupplierExcel(req, req.query);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function exportSuppliersPdf(req, res, next) {
  try {
    const { buffer, filename } = await supplierHistoryService.generateSupplierPdf(req, req.query);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function listPurchases(req, res, next) {
  try {
    res.json(await purchasesService.listPurchases(req, req.query));
  } catch (err) {
    next(err);
  }
}

export async function createPurchase(req, res, next) {
  try {
    const result = await purchasesService.createPurchase(req, req.body, getMeta(req));
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function debitNote(req, res, next) {
  try {
    res.status(201).json(await purchasesService.createPurchaseReturnDebitNote(req, req.params.id, req.body, getMeta(req)));
  } catch (err) {
    next(err);
  }
}
