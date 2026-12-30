import express from 'express';
import { authenticate, requireAnyPermission, requireOwner } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { createRoleSchema, updateRoleSchema } from '../../validators/role.validator.js';
import * as ctrl from './roles.controller.js';

const router = express.Router();

router.get('/', authenticate, requireAnyPermission('roles.manage', 'staff.view', 'staff.assign_role'), ctrl.list);
router.post('/', authenticate, requireOwner, validateBody(createRoleSchema), ctrl.create);
router.patch('/:id', authenticate, requireOwner, validateBody(updateRoleSchema), ctrl.update);
router.post('/:id/duplicate', authenticate, requireOwner, ctrl.duplicate);
router.delete('/:id', authenticate, requireOwner, ctrl.remove);

export default router;
