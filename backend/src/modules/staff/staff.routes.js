import express from 'express';
import { authenticate, requireAnyPermission, requireOwner } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import {
  changeStaffBranchSchema,
  createStaffSchema,
  deleteStaffSchema,
  resetStaffPasswordSchema,
  toggleStaffStatusSchema,
  updateStaffPermissionsSchema,
  updateStaffSchema
} from '../../validators/staff.validator.js';
import * as ctrl from './staff.controller.js';

const router = express.Router();

router.get('/me/profile', authenticate, ctrl.myProfile);
router.get('/permissions/catalogue', authenticate, requireAnyPermission('staff.view', 'staff.manage_permissions', 'roles.manage'), ctrl.permissionsCatalogue);
router.get('/super-employees', authenticate, requireAnyPermission('staff.view', 'staff.create', 'staff.edit'), ctrl.listSuperEmployees);

router.get('/', authenticate, requireAnyPermission('staff.view', 'staff.create', 'staff.edit'), ctrl.listStaff);
router.post('/', authenticate, requireAnyPermission('staff.create'), validateBody(createStaffSchema), ctrl.createStaff);
router.get('/:id', authenticate, ctrl.staffDetail);
router.patch('/:id', authenticate, requireAnyPermission('staff.edit', 'staff.assign_role'), validateBody(updateStaffSchema), ctrl.updateStaff);
router.patch('/:id/branch', authenticate, requireOwner, validateBody(changeStaffBranchSchema), ctrl.changeBranch);
router.put('/:id/permissions', authenticate, requireAnyPermission('staff.manage_permissions', 'staff.assign_role'), validateBody(updateStaffPermissionsSchema), ctrl.updatePermissions);
router.patch('/:id/status', authenticate, requireAnyPermission('staff.deactivate'), validateBody(toggleStaffStatusSchema), ctrl.toggleStatus);
router.post('/:id/reset-password', authenticate, requireAnyPermission('staff.edit'), validateBody(resetStaffPasswordSchema), ctrl.resetPassword);
router.delete('/:id', authenticate, requireOwner, validateBody(deleteStaffSchema), ctrl.deleteStaff);
router.post('/:id/restore', authenticate, requireOwner, ctrl.restoreStaff);

export default router;
