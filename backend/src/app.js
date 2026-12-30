import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { openApiSpec } from './config/swagger.js';
import healthRoutes from './routes/health.routes.js';
import authRoutes from './modules/auth/auth.routes.js';
import companyRoutes from './modules/company/company.routes.js';
import branchesRoutes from './modules/branches/branches.routes.js';
import staffRoutes from './modules/staff/staff.routes.js';
import rolesRoutes from './modules/roles/roles.routes.js';
import analyticsRoutes from './modules/analytics/analytics.routes.js';
import productsRoutes from './modules/products/products.routes.js';
import inventoryRoutes from './modules/inventory/inventory.routes.js';
import billingRoutes from './modules/billing/billing.routes.js';
import purchasesRoutes from './modules/purchases/purchases.routes.js';
import transfersRoutes from './modules/transfers/transfers.routes.js';
import accountingRoutes from './modules/accounting/accounting.routes.js';
import expensesRoutes from './modules/expenses/expenses.routes.js';
import reportsRoutes from './modules/reports/reports.routes.js';
import monitoringRoutes from './modules/monitoring/monitoring.routes.js';
import warehouseRoutes from './modules/warehouse/warehouse.routes.js';
import hrRoutes from './modules/hr/hr.routes.js';
import manufacturingRoutes from './modules/manufacturing/manufacturing.routes.js';
import proAuthRoutes from './modules/pro/proAuth.routes.js';
import proTeamRoutes from './modules/pro/proTeam.routes.js';
import proDashboardRoutes from './modules/pro/proDashboard.routes.js';
import proClientsRoutes from './modules/pro/proClients.routes.js';
import proDocumentsRoutes from './modules/pro/proDocuments.routes.js';
import proAuditsRoutes from './modules/pro/proAudits.routes.js';
import proFinanceTaxRoutes from './modules/pro/proFinanceTax.routes.js';
import proReportsRoutes from './modules/pro/proReports.routes.js';
import { clientPortalRouter, proFeesPortalRouter } from './modules/pro/proFeesPortal.routes.js';
import quickBillingAuthRoutes from './modules/quickBilling/quickBillingAuth.routes.js';
import quickBillingBusinessRoutes from './modules/quickBilling/quickBillingBusiness.routes.js';
import quickBillingInvoicesRoutes from './modules/quickBilling/quickBillingInvoices.routes.js';
import superAdminAuthRoutes from './modules/super-admin/superAdminAuth.routes.js';
import superAdminDashboardRoutes from './modules/super-admin/superAdminDashboard.routes.js';
import superAdminUsersAndDbRoutes from './modules/super-admin/superAdminUsersAndDb.routes.js';
import superAdminFilesAndOpsRoutes from './modules/super-admin/superAdminFilesAndOps.routes.js';
import superAdminPublicAndAdsRoutes from './modules/super-admin/superAdminPublicAndAds.routes.js';
import superAdminRevenueOffersRoutes from './modules/super-admin/superAdminRevenueOffers.routes.js';
import superAdminPlatformOps2Routes from './modules/super-admin/superAdminPlatformOps2.routes.js';
import superAdminDatabaseCrudRoutes from './modules/super-admin/superAdminDatabaseCrud.routes.js';
import { portalGateMiddleware } from './modules/super-admin/superAdmin.middleware.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const configuredOrigins = String(env.clientUrl || '')
    .split(',')
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowedOrigins = new Set([
    ...configuredOrigins,
    'http://localhost:5173',
    'http://localhost:5175'
  ]);
  const hasExplicitProdClientUrl = Boolean(process.env.CLIENT_URL && !/^http:\/\/localhost/i.test(process.env.CLIENT_URL));

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const norm = origin.replace(/\/+$/, '');
      if (allowedOrigins.has(norm)) return callback(null, true);
      if (!hasExplicitProdClientUrl && /^https:\/\/[a-z0-9-]+\.netlify\.app$/i.test(norm)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true
  }));
  app.use(express.json({ limit: '2mb' }));
  app.use(rateLimit({ windowMs: 60 * 1000, max: 1500 }));

  app.use('/uploads', express.static(path.resolve(process.cwd(), env.uploadDir)));

  app.get('/', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'BillMaster API',
      apiBase: '/api/v1',
      health: '/api/v1/health',
      docs: '/api/v1/docs'
    });
  });

  // Mount routes under /api/v1 (canonical), /api, and root '' so both /api/v1/pro/auth/login and /pro/auth/login work cleanly
  const mountRoutes = (prefix) => {
    app.use(`${prefix}`, healthRoutes);
    app.use(`${prefix}/auth`, portalGateMiddleware('WAREHOUSE_ERP'), authRoutes);
    app.use(`${prefix}/company`, companyRoutes);
    app.use(`${prefix}/branches`, branchesRoutes);
    app.use(`${prefix}/staff`, staffRoutes);
    app.use(`${prefix}/roles`, rolesRoutes);
    app.use(`${prefix}/analytics`, analyticsRoutes);
    app.use(`${prefix}/products`, productsRoutes);
    app.use(`${prefix}/inventory`, inventoryRoutes);
    app.use(`${prefix}/billing`, billingRoutes);
    app.use(`${prefix}/purchases`, purchasesRoutes);
    app.use(`${prefix}/transfers`, transfersRoutes);
    app.use(`${prefix}/accounting`, accountingRoutes);
    app.use(`${prefix}/expenses`, expensesRoutes);
    app.use(`${prefix}/reports`, reportsRoutes);
    app.use(`${prefix}/monitoring`, monitoringRoutes);
    app.use(`${prefix}/warehouse`, warehouseRoutes);
    app.use(`${prefix}/hr`, hrRoutes);
    app.use(`${prefix}/manufacturing`, manufacturingRoutes);

    // BillMaster Professional — Isolated Audit, CA Firm & Client Management Portal
    app.use(`${prefix}/pro`, portalGateMiddleware('CA_AUDIT'), proAuthRoutes);
    app.use(`${prefix}/pro`, portalGateMiddleware('CA_AUDIT'), proTeamRoutes);
    app.use(`${prefix}/pro`, portalGateMiddleware('CA_AUDIT'), proDashboardRoutes);
    app.use(`${prefix}/pro`, portalGateMiddleware('CA_AUDIT'), proClientsRoutes);
    app.use(`${prefix}/pro`, portalGateMiddleware('CA_AUDIT'), proDocumentsRoutes);
    app.use(`${prefix}/pro`, portalGateMiddleware('CA_AUDIT'), proAuditsRoutes);
    app.use(`${prefix}/pro`, portalGateMiddleware('CA_AUDIT'), proFinanceTaxRoutes);
    app.use(`${prefix}/pro`, portalGateMiddleware('CA_AUDIT'), proReportsRoutes);
    app.use(`${prefix}/pro`, portalGateMiddleware('CA_AUDIT'), proFeesPortalRouter);

    // Independent Read-Only Client Portal
    app.use(`${prefix}/client-portal`, portalGateMiddleware('CA_AUDIT'), clientPortalRouter);

    // BillMaster Quick Billing — Independent Lightweight GST Bill Generator
    app.use(`${prefix}/quick-billing`, portalGateMiddleware('BILLNITI'), quickBillingAuthRoutes);
    app.use(`${prefix}/quick-billing`, portalGateMiddleware('BILLNITI'), quickBillingBusinessRoutes);
    app.use(`${prefix}/quick-billing`, portalGateMiddleware('BILLNITI'), quickBillingInvoicesRoutes);

    // BillMaster Super Admin Control Center
    app.use(`${prefix}/super-admin`, superAdminPublicAndAdsRoutes);
    app.use(`${prefix}/super-admin`, superAdminAuthRoutes);
    app.use(`${prefix}/super-admin`, superAdminDashboardRoutes);
    app.use(`${prefix}/super-admin`, superAdminUsersAndDbRoutes);
    app.use(`${prefix}/super-admin`, superAdminFilesAndOpsRoutes);
    app.use(`${prefix}/super-admin`, superAdminRevenueOffersRoutes);
    app.use(`${prefix}/super-admin`, superAdminDatabaseCrudRoutes);
    app.use(`${prefix}/super-admin`, superAdminPlatformOps2Routes);
  };

  for (const prefix of ['/api/v1', '/api', '']) {
    mountRoutes(prefix);
  }

  app.get('/api/v1/docs.json', (_req, res) => res.json(openApiSpec));
  app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
