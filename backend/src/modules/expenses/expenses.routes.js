import express from 'express';
import { authenticate, requireAnyPermission, requireOwner } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { upload } from '../../config/multer.js';
import {
  approveExpenseSchema,
  cancelExpenseSchema,
  createBranchExpenseSchema,
  createExpenseCategorySchema,
  updateExpenseCategorySchema,
  updateExpenseSchema
} from '../../validators/expense.validator.js';
import * as ctrl from './expenses.controller.js';

const router = express.Router();

router.get('/categories', authenticate, requireAnyPermission('expenses.view', 'expenses.create', 'expenses.edit', 'reports.expense'), ctrl.listCategories);
router.post('/categories', authenticate, requireOwner, validateBody(createExpenseCategorySchema), ctrl.createCategory);
router.patch('/categories/:id', authenticate, requireOwner, validateBody(updateExpenseCategorySchema), ctrl.updateCategory);

router.get('/export/excel', authenticate, requireAnyPermission('expenses.export', 'reports.export'), ctrl.exportExcel);
router.get('/export/pdf', authenticate, requireAnyPermission('expenses.export', 'reports.export'), ctrl.exportPdf);
router.get('/export/csv', authenticate, requireAnyPermission('expenses.export', 'reports.export'), ctrl.exportCsv);

router.get('/', authenticate, requireAnyPermission('expenses.view', 'reports.expense', 'reports.branch'), ctrl.list);
router.post('/', authenticate, requireAnyPermission('expenses.create'), upload.single('attachment'), validateBody(createBranchExpenseSchema), ctrl.create);
router.patch('/:id', authenticate, requireAnyPermission('expenses.edit', 'expenses.approve'), validateBody(updateExpenseSchema), ctrl.update);
router.post('/:id/approve', authenticate, requireAnyPermission('expenses.approve'), validateBody(approveExpenseSchema), ctrl.approve);
router.post('/:id/cancel', authenticate, requireAnyPermission('expenses.cancel'), validateBody(cancelExpenseSchema), ctrl.cancel);

export default router;
