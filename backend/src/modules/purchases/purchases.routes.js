import express from 'express';
import { authenticate, requireAnyPermission, requirePermission } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import {
  createPurchaseSchema,
  createSupplierSchema,
  debitNoteSchema,
  updateSupplierSchema
} from '../../validators/purchase.validator.js';
import * as ctrl from './purchases.controller.js';

const router = express.Router();

router.get('/suppliers', authenticate, requireAnyPermission('supplier.view', 'purchase.view', 'purchase.create', 'stock.inward'), ctrl.listSuppliers);
router.post('/suppliers', authenticate, requireAnyPermission('supplier.create', 'purchase.create'), validateBody(createSupplierSchema), ctrl.createSupplier);
router.patch('/suppliers/:id', authenticate, requireAnyPermission('supplier.edit', 'purchase.create'), validateBody(updateSupplierSchema), ctrl.updateSupplier);
router.get('/suppliers/export/excel', authenticate, requireAnyPermission('supplier.export', 'reports.export', 'purchase.reports'), ctrl.exportSuppliersExcel);
router.get('/suppliers/export/pdf', authenticate, requireAnyPermission('supplier.export', 'reports.export', 'purchase.reports'), ctrl.exportSuppliersPdf);
router.get('/suppliers/:id/profile', authenticate, requireAnyPermission('supplier.history', 'supplier.view', 'purchase.view'), ctrl.supplierProfile);

router.get('/supplier-history', authenticate, requireAnyPermission('supplier.history', 'purchase.view', 'warehouse.view', 'purchase.reports'), ctrl.supplierHistory);
router.get('/products/:productId/suppliers', authenticate, requireAnyPermission('supplier.history', 'inventory.view', 'warehouse.view', 'purchase.view'), ctrl.productSuppliers);

router.get('/', authenticate, requirePermission('purchase.view'), ctrl.listPurchases);
router.post('/', authenticate, requirePermission('purchase.create'), validateBody(createPurchaseSchema), ctrl.createPurchase);
router.post('/:id/debit-note', authenticate, requirePermission('purchase.create'), validateBody(debitNoteSchema), ctrl.debitNote);

export default router;
