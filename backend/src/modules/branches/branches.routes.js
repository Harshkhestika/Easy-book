import express from 'express';
import { authenticate, requireOwner } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import {
  assignEmployeeBranchSchema,
  convertBranchTypeSchema,
  createBranchSchema,
  updateBranchSchema
} from '../../validators/companyBranch.validator.js';
import * as ctrl from './branches.controller.js';

const router = express.Router();

router.get('/', authenticate, ctrl.list);
router.post('/', authenticate, requireOwner, validateBody(createBranchSchema), ctrl.create);
router.get('/:id', authenticate, ctrl.details);
router.patch('/:id', authenticate, requireOwner, validateBody(updateBranchSchema), ctrl.update);
router.post('/:id/convert-type', authenticate, requireOwner, validateBody(convertBranchTypeSchema), ctrl.convertType);
router.patch('/:id/deactivate', authenticate, requireOwner, ctrl.deactivate);
router.patch('/:id/activate', authenticate, requireOwner, ctrl.activate);
router.post('/:id/assign-employee', authenticate, requireOwner, validateBody(assignEmployeeBranchSchema), ctrl.assignEmployee);

export default router;
