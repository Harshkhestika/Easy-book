import express from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { upload } from '../../config/multer.js';
import {
  branchSellingPriceSchema,
  createBulkInwardSchema,
  stockAdjustmentSchema,
  stockInwardSchema
} from '../../validators/inventory.validator.js';
import * as ctrl from './inventory.controller.js';

const router = express.Router();

router.get('/', authenticate, requirePermission('inventory.view'), ctrl.list);
router.post('/inward', authenticate, requirePermission('stock.inward'), upload.single('document'), validateBody(stockInwardSchema), ctrl.inward);
router.get('/bulk-inward', authenticate, requirePermission('inventory.view'), ctrl.listBulkInwards);
router.get('/bulk-inward/export/:format', authenticate, requirePermission('inventory.view'), ctrl.exportBulkInwards);
router.get('/bulk-inward/:id', authenticate, requirePermission('inventory.view'), ctrl.getBulkInwardDetail);
router.post(
  '/bulk-inward',
  authenticate,
  requirePermission('stock.inward'),
  upload.single('document'),
  validateBody(createBulkInwardSchema),
  ctrl.createBulkInward
);
router.post('/bulk-inward/:id/confirm', authenticate, requirePermission('stock.inward'), ctrl.confirmBulkInward);
router.get('/units/export/:format', authenticate, requirePermission('inventory.view'), ctrl.exportUnitConversions);
router.post('/adjust', authenticate, requirePermission('stock.outward'), validateBody(stockAdjustmentSchema), ctrl.adjust);
router.get('/history/:productId', authenticate, requirePermission('inventory.view'), ctrl.history);
router.patch('/branch-price', authenticate, requirePermission('product.edit'), validateBody(branchSellingPriceSchema), ctrl.setBranchPrice);

export default router;
