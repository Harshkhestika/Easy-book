import express from 'express';
import { authenticate, requireOwner } from '../../middleware/auth.js';
import * as ctrl from './monitoring.controller.js';

const router = express.Router();

router.get('/notifications', authenticate, ctrl.listNotifications);
router.patch('/notifications/:id/read', authenticate, ctrl.markRead);
router.post('/notifications/read-all', authenticate, ctrl.markAllRead);
router.get('/audit-logs', authenticate, requireOwner, ctrl.auditLogs);

export default router;
