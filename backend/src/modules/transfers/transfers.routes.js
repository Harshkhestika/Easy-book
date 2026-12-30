import express from 'express';
import { authenticate, requireOwner, requirePermission } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { cancelTransferSchema, createTransferSchema } from '../../validators/transfer.validator.js';
import * as ctrl from './transfers.controller.js';

const router = express.Router();

router.get('/', authenticate, requirePermission('inventory.view'), ctrl.list);
router.post('/', authenticate, requirePermission('stock.outward'), validateBody(createTransferSchema), ctrl.create);
router.post('/:id/dispatch', authenticate, requirePermission('stock.outward'), ctrl.dispatch);
router.post('/:id/receive', authenticate, requirePermission('stock.inward'), ctrl.receive);
router.post('/:id/cancel', authenticate, requireOwner, validateBody(cancelTransferSchema), ctrl.cancel);

export default router;
