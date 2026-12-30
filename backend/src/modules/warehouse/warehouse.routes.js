import express from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { upload } from '../../config/multer.js';
import {
  confirmReceiptSchema,
  createDispatchSchema,
  createExternalDispatchSchema,
  createStockRequestSchema,
  externalDestinationSchema,
  investigateDiscrepancySchema,
  manualDispatchReceiptSchema,
  resolveDiscrepancySchema,
  reverseDispatchReceiptSchema,
  reviewStockRequestSchema,
  updateExternalDestinationSchema,
  updateExternalDispatchStatusSchema
} from '../../validators/warehouse.validator.js';
import * as ctrl from './warehouse.controller.js';

const router = express.Router();

// Directory & catalog (accessible to branch employees & owner to request stock)
router.get('/directory', authenticate, ctrl.directory);
router.get('/catalog/:warehouseId', authenticate, ctrl.catalog);

// Warehouse & Owner Distribution Overview
router.get('/overview', authenticate, ctrl.overview);

// Branch Stock Requests
router.get('/requests', authenticate, ctrl.listRequests);
router.post('/requests', authenticate, requirePermission('stock_request.create'), validateBody(createStockRequestSchema), ctrl.createRequest);
router.get('/requests/:id', authenticate, ctrl.requestDetail);
router.post('/requests/:id/review', authenticate, validateBody(reviewStockRequestSchema), ctrl.reviewRequest);

// Dispatches (Warehouse -> Branch & External Destinations)
router.get('/dispatches', authenticate, ctrl.listDispatches);
router.get('/dispatches/dashboard', authenticate, ctrl.dispatchesDashboard);
router.get('/dispatches/export/:format', authenticate, ctrl.exportDispatches);
router.post('/dispatches', authenticate, requirePermission('warehouse.dispatch'), validateBody(createDispatchSchema), ctrl.createDispatch);

// Reusable External Destinations
router.get('/destinations', authenticate, ctrl.listDestinations);
router.post('/destinations', authenticate, requirePermission('dispatch.manage_destinations'), validateBody(externalDestinationSchema), ctrl.createDestination);
router.patch('/destinations/:id', authenticate, requirePermission('dispatch.manage_destinations'), validateBody(updateExternalDestinationSchema), ctrl.updateDestination);

// Manual / External Dispatches + Owner-Controlled Manual Receiving
router.post(
  '/external-dispatches',
  authenticate,
  requirePermission('dispatch.external_create'),
  upload.any(),
  validateBody(createExternalDispatchSchema),
  ctrl.createExternalDispatch
);
router.post('/external-dispatches/:id/confirm', authenticate, requirePermission('dispatch.external_confirm'), ctrl.confirmExternalDispatchDraft);
router.patch(
  '/external-dispatches/:id/status',
  authenticate,
  requirePermission('dispatch.external_confirm'),
  validateBody(updateExternalDispatchStatusSchema),
  ctrl.updateExternalDispatchStatus
);
router.post(
  '/external-dispatches/:id/receive',
  authenticate,
  upload.any(),
  validateBody(manualDispatchReceiptSchema),
  ctrl.recordManualDispatchReceipt
);
router.post(
  '/external-dispatches/:id/receipts/:receiptId/reverse',
  authenticate,
  validateBody(reverseDispatchReceiptSchema),
  ctrl.reverseManualDispatchReceipt
);

// Receipts / GRN (Destination Branch verifies every product)
router.get('/receipts', authenticate, ctrl.listReceipts);
router.post(
  '/dispatches/:id/receipt',
  authenticate,
  requirePermission('stock_receipt.confirm'),
  upload.any(),
  validateBody(confirmReceiptSchema),
  ctrl.confirmReceipt
);

// Discrepancies (Shortages, Excess & Damaged Stock)
router.get('/discrepancies', authenticate, ctrl.listDiscrepancies);
router.post(
  '/discrepancies/:id/investigate',
  authenticate,
  requirePermission('discrepancy.manage'),
  validateBody(investigateDiscrepancySchema),
  ctrl.investigateDiscrepancy
);
router.post(
  '/discrepancies/:id/resolve',
  authenticate,
  requirePermission('discrepancy.manage'),
  validateBody(resolveDiscrepancySchema),
  ctrl.resolveDiscrepancy
);

export default router;
