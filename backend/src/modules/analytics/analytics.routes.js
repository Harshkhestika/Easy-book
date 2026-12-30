import express from 'express';
import { authenticate, requireOwner } from '../../middleware/auth.js';
import * as ctrl from './analytics.controller.js';

const router = express.Router();

router.get('/owner-overview', authenticate, requireOwner, ctrl.ownerOverview);
router.get('/employee-overview', authenticate, ctrl.employeeOverview);

export default router;
