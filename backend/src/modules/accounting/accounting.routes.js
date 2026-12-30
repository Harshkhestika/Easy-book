import express from 'express';
import { authenticate, requireOwner } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import {
  createExpenseSchema,
  createIncomeSchema,
  createLedgerSchema,
  createVoucherSchema,
  settlePayableSchema,
  settleReceivableSchema
} from '../../validators/accounting.validator.js';
import * as ctrl from './accounting.controller.js';

const router = express.Router();

router.get('/gst-overview', authenticate, requireOwner, ctrl.gstOverview);
router.get('/ledgers', authenticate, requireOwner, ctrl.ledgers);
router.post('/ledgers', authenticate, requireOwner, validateBody(createLedgerSchema), ctrl.createLedger);
router.get('/vouchers', authenticate, requireOwner, ctrl.vouchers);
router.post('/vouchers', authenticate, requireOwner, validateBody(createVoucherSchema), ctrl.createVoucher);
router.get('/pending-payments', authenticate, requireOwner, ctrl.pendingPayments);
router.post('/receivables/settle', authenticate, requireOwner, validateBody(settleReceivableSchema), ctrl.settleReceivable);
router.post('/payables/settle', authenticate, requireOwner, validateBody(settlePayableSchema), ctrl.settlePayable);
router.get('/cashbook', authenticate, requireOwner, ctrl.cashbook);
router.post('/expenses', authenticate, requireOwner, validateBody(createExpenseSchema), ctrl.createExpense);
router.post('/incomes', authenticate, requireOwner, validateBody(createIncomeSchema), ctrl.createIncome);

export default router;
