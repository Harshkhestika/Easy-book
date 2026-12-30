import express from 'express';
import { authenticate, requireAnyPermission, requirePermission } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import {
  addProductionExpenseSchema,
  completeProductionSchema,
  consumeMaterialSchema,
  createBomSchema,
  createProductionOrderSchema,
  transitionProductionOrderSchema,
  updateBomSchema
} from '../../validators/manufacturing.validator.js';
import * as ctrl from './manufacturing.controller.js';

const router = express.Router();

// Dashboard & Reports
router.get('/dashboard', authenticate, requireAnyPermission('manufacturing.view_raw_materials', 'manufacturing.view_costs', 'manufacturing.view_profit'), ctrl.dashboard);
router.get('/reports', authenticate, requireAnyPermission('manufacturing.view_costs', 'manufacturing.view_profit', 'manufacturing.export'), ctrl.reports);
router.get('/reports/export/:format', authenticate, requireAnyPermission('manufacturing.export', 'manufacturing.view_costs', 'manufacturing.view_profit'), ctrl.exportReport);

// Raw Materials & Product Classifications Catalog
router.get('/materials', authenticate, requireAnyPermission('manufacturing.view_raw_materials', 'manufacturing.manage_raw_stock', 'inventory.view'), ctrl.rawMaterials);

// Bill of Materials (BOM)
router.get('/boms', authenticate, requireAnyPermission('manufacturing.bom_create', 'manufacturing.bom_edit', 'manufacturing.order_create'), ctrl.listBoms);
router.post('/boms', authenticate, requirePermission('manufacturing.bom_create'), validateBody(createBomSchema), ctrl.createBom);
router.patch('/boms/:id', authenticate, requireAnyPermission('manufacturing.bom_edit', 'manufacturing.bom_create'), validateBody(updateBomSchema), ctrl.updateBom);

// Production Orders & Workflow
router.get('/orders', authenticate, requireAnyPermission('manufacturing.order_create', 'manufacturing.order_approve', 'manufacturing.order_start', 'manufacturing.consume_materials', 'manufacturing.complete_production'), ctrl.listOrders);
router.get('/orders/:id', authenticate, requireAnyPermission('manufacturing.order_create', 'manufacturing.order_approve', 'manufacturing.order_start', 'manufacturing.consume_materials', 'manufacturing.complete_production'), ctrl.orderDetail);
router.post('/orders', authenticate, requirePermission('manufacturing.order_create'), validateBody(createProductionOrderSchema), ctrl.createOrder);
router.post('/orders/:id/transition', authenticate, requireAnyPermission('manufacturing.order_create', 'manufacturing.order_approve', 'manufacturing.order_start'), validateBody(transitionProductionOrderSchema), ctrl.transitionOrder);

// Raw Material Consumption / Return / Wastage
router.post('/orders/:id/consume', authenticate, requirePermission('manufacturing.consume_materials'), validateBody(consumeMaterialSchema), ctrl.consumeMaterials);

// Production Expenses & Overhead Allocation
router.post('/expenses', authenticate, requirePermission('manufacturing.manage_charges'), validateBody(addProductionExpenseSchema), ctrl.addExpense);

// Quality Inspection & Finished Goods Completion
router.post('/orders/:id/complete', authenticate, requirePermission('manufacturing.complete_production'), validateBody(completeProductionSchema), ctrl.completeBatch);

export default router;
