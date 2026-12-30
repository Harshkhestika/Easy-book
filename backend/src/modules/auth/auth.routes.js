import express from 'express';
import rateLimit from 'express-rate-limit';
import { validateBody } from '../../middleware/validate.js';
import { authenticate, requireOwner } from '../../middleware/auth.js';
import {
  approveRequestSchema,
  changePasswordSchema,
  employeeLoginSchema,
  employeeRegisterSchema,
  firstBranchSchema,
  forgotPasswordSchema,
  ownerLoginSchema,
  ownerRegisterSchema,
  refreshTokenSchema,
  rejectRequestSchema,
  resetPasswordSchema
} from '../../validators/auth.validator.js';
import * as ctrl from './auth.controller.js';

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many authentication attempts. Try again later.' } }
});

router.get('/company-lookup/:companyCode', ctrl.companyLookup);

router.post('/owner-register', authLimiter, validateBody(ownerRegisterSchema), ctrl.ownerRegister);
router.post('/owner-login', authLimiter, validateBody(ownerLoginSchema), ctrl.ownerLogin);
router.post('/owner-first-branch', authenticate, requireOwner, validateBody(firstBranchSchema), ctrl.createFirstBranch);

router.post('/employee-register', authLimiter, validateBody(employeeRegisterSchema), ctrl.employeeRegister);
router.post('/employee-login', authLimiter, validateBody(employeeLoginSchema), ctrl.employeeLogin);

router.get('/pending-requests', authenticate, requireOwner, ctrl.listPendingRequests);
router.post('/requests/:id/approve', authenticate, requireOwner, validateBody(approveRequestSchema), ctrl.approveRequest);
router.post('/requests/:id/reject', authenticate, requireOwner, validateBody(rejectRequestSchema), ctrl.rejectRequest);

router.post('/refresh', validateBody(refreshTokenSchema), ctrl.refresh);
router.post('/logout', authenticate, ctrl.logout);
router.post('/forgot-password', authLimiter, validateBody(forgotPasswordSchema), ctrl.forgotPassword);
router.post('/reset-password', authLimiter, validateBody(resetPasswordSchema), ctrl.resetPassword);
router.post('/change-password', authenticate, validateBody(changePasswordSchema), ctrl.changePassword);
router.get('/me', authenticate, ctrl.me);

export default router;
