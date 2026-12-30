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

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin: [env.clientUrl, 'http://localhost:5173', 'http://localhost:5175'],
    credentials: true
  }));
  app.use(express.json({ limit: '2mb' }));
  app.use(rateLimit({ windowMs: 60 * 1000, max: 1500 }));

  app.use('/uploads', express.static(path.resolve(process.cwd(), env.uploadDir)));

  app.use('/api/v1', healthRoutes);
  app.use('/api/v1/auth', portalGateMiddleware('WAREHOUSE_ERP'), authRoutes);
  app.use('/api/v1/company', companyRoutes);
  app.use('/api/v1/branches', branchesRoutes);
  app.use('/api/v1/staff', staffRoutes);
  app.use('/api/v1/roles', rolesRoutes);
  app.use('/api/v1/analytics', analyticsRoutes);
  app.use('/api/v1/products', productsRoutes);
  app.use('/api/v1/inventory', inventoryRoutes);
  app.use('/api/v1/billing', billingRoutes);
  app.use('/api/v1/purchases', purchasesRoutes);
  app.use('/api/v1/transfers', transfersRoutes);
  app.use('/api/v1/accounting', accountingRoutes);
  app.use('/api/v1/expenses', expensesRoutes);
  app.use('/api/v1/reports', reportsRoutes);
  app.use('/api/v1/monitoring', monitoringRoutes);
  app.use('/api/v1/warehouse', warehouseRoutes);
  app.use('/api/v1/hr', hrRoutes);
  app.use('/api/v1/manufacturing', manufacturingRoutes);

  // BillMaster Professional — Isolated Audit, CA Firm & Client Management Portal
  app.use('/api/v1/pro', portalGateMiddleware('CA_AUDIT'), proAuthRoutes);
  app.use('/api/v1/pro', portalGateMiddleware('CA_AUDIT'), proTeamRoutes);
  app.use('/api/v1/pro', portalGateMiddleware('CA_AUDIT'), proDashboardRoutes);
  app.use('/api/v1/pro', portalGateMiddleware('CA_AUDIT'), proClientsRoutes);
  app.use('/api/v1/pro', portalGateMiddleware('CA_AUDIT'), proDocumentsRoutes);
  app.use('/api/v1/pro', portalGateMiddleware('CA_AUDIT'), proAuditsRoutes);
  app.use('/api/v1/pro', portalGateMiddleware('CA_AUDIT'), proFinanceTaxRoutes);
  app.use('/api/v1/pro', portalGateMiddleware('CA_AUDIT'), proReportsRoutes);
  app.use('/api/v1/pro', portalGateMiddleware('CA_AUDIT'), proFeesPortalRouter);

  // Independent Read-Only Client Portal
  app.use('/api/v1/client-portal', portalGateMiddleware('CA_AUDIT'), clientPortalRouter);

  // BillMaster Quick Billing — Independent Lightweight GST Bill Generator
  app.use('/api/v1/quick-billing', portalGateMiddleware('BILLNITI'), quickBillingAuthRoutes);
  app.use('/api/v1/quick-billing', portalGateMiddleware('BILLNITI'), quickBillingBusinessRoutes);
  app.use('/api/v1/quick-billing', portalGateMiddleware('BILLNITI'), quickBillingInvoicesRoutes);

  // BillMaster Super Admin Control Center
  app.use('/api/v1/super-admin', superAdminPublicAndAdsRoutes);
  app.use('/api/v1/super-admin', superAdminAuthRoutes);
  app.use('/api/v1/super-admin', superAdminDashboardRoutes);
  app.use('/api/v1/super-admin', superAdminUsersAndDbRoutes);
  app.use('/api/v1/super-admin', superAdminFilesAndOpsRoutes);
  app.use('/api/v1/super-admin', superAdminRevenueOffersRoutes);
  app.use('/api/v1/super-admin', superAdminDatabaseCrudRoutes);
  app.use('/api/v1/super-admin', superAdminPlatformOps2Routes);

  app.get('/api/v1/docs.json', (_req, res) => res.json(openApiSpec));
  app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
