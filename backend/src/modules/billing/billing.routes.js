import express from 'express';
import { authenticate, requireAnyPermission } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import {
  cancelInvoiceSchema,
  createCustomerSchema,
  createInvoiceSchema,
  salesReturnSchema
} from '../../validators/billing.validator.js';
import * as ctrl from './billing.controller.js';

const router = express.Router();

router.get('/customers', authenticate, ctrl.listCustomers);
router.post('/customers', authenticate, validateBody(createCustomerSchema), ctrl.createCustomer);

router.get('/invoices', authenticate, requireAnyPermission('billing.history', 'warehouse.sale', 'billing.create'), ctrl.listInvoices);
router.get('/invoices/:id', authenticate, ctrl.getInvoice);
router.get('/invoices/:id/pdf', authenticate, ctrl.downloadPdf);
router.post('/invoices', authenticate, requireAnyPermission('billing.create', 'warehouse.sale'), validateBody(createInvoiceSchema), ctrl.createInvoice);
router.post('/invoices/:id/confirm', authenticate, requireAnyPermission('billing.create', 'warehouse.sale'), ctrl.confirmDraft);
router.post('/invoices/:id/cancel', authenticate, requireAnyPermission('billing.create', 'warehouse.sale'), validateBody(cancelInvoiceSchema), ctrl.cancelInvoice);
router.post('/invoices/:id/return', authenticate, requireAnyPermission('billing.create', 'warehouse.sale'), validateBody(salesReturnSchema), ctrl.returnInvoice);

export default router;
