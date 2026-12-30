import express from 'express';
import { authenticate, requireAnyPermission, requireOwner, requirePermission } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import {
  branchAvailabilitySchema,
  createCategorySchema,
  createProductSchema,
  createUnitSchema,
  productUnitsPayloadSchema,
  updateProductSchema
} from '../../validators/inventory.validator.js';
import * as ctrl from './products.controller.js';

const router = express.Router();

router.get('/meta', authenticate, ctrl.meta);
router.post('/categories', authenticate, requirePermission('product.create'), validateBody(createCategorySchema), ctrl.addCategory);
router.post('/units', authenticate, requireAnyPermission('units.create', 'product.create'), validateBody(createUnitSchema), ctrl.addUnit);
router.get('/', authenticate, ctrl.list);
router.post('/', authenticate, requirePermission('product.create'), validateBody(createProductSchema), ctrl.create);
router.get('/:id/units', authenticate, requireAnyPermission('units.view', 'inventory.view', 'product.edit'), ctrl.getUnits);
router.put('/:id/units', authenticate, requireAnyPermission('units.manage_product', 'units.edit_conversion', 'product.edit'), validateBody(productUnitsPayloadSchema), ctrl.saveUnits);
router.patch('/:id', authenticate, requirePermission('product.edit'), validateBody(updateProductSchema), ctrl.update);
router.put('/:id/branch-availability', authenticate, requireOwner, validateBody(branchAvailabilitySchema), ctrl.setBranches);

export default router;
