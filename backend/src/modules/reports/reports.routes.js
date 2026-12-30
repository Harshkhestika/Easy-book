import express from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import * as ctrl from './reports.controller.js';

const router = express.Router();

router.get('/financials', authenticate, requirePermission('reports.branch'), ctrl.financials);
router.get('/export/excel', authenticate, requirePermission('reports.branch'), ctrl.exportExcel);
router.get('/export/pdf', authenticate, requirePermission('reports.branch'), ctrl.exportPdf);

export default router;
