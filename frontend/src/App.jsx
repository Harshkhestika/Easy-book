import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ProtectedRoute } from './routes/ProtectedRoute.jsx';
import LandingPage from './pages/public/LandingPage.jsx';
import CommonAuthPage from './pages/auth/CommonAuthPage.jsx';
import OwnerLoginPage from './pages/auth/OwnerLoginPage.jsx';
import OwnerRegisterPage from './pages/auth/OwnerRegisterPage.jsx';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage.jsx';
import ChangePasswordPage from './pages/auth/ChangePasswordPage.jsx';
import OwnerDashboard from './dashboards/OwnerDashboard.jsx';
import EmployeeDashboard from './dashboards/EmployeeDashboard.jsx';
import BranchesPage from './pages/branches/BranchesPage.jsx';
import BranchDetailPage from './pages/branches/BranchDetailPage.jsx';
import CompanySettingsPage from './pages/settings/CompanySettingsPage.jsx';
import EmployeeManagementPage from './pages/owner/EmployeeManagementPage.jsx';
import RolesPermissionsPage from './pages/owner/RolesPermissionsPage.jsx';
import PendingRegistrationsPage from './pages/owner/PendingRegistrationsPage.jsx';
import EmployeeProfilePage from './pages/employee/EmployeeProfilePage.jsx';
import ExpensesPage from './pages/expenses/ExpensesPage.jsx';
import ProductsPage from './pages/inventory/ProductsPage.jsx';
import InventoryPage from './pages/inventory/InventoryPage.jsx';
import StockInwardPage from './pages/inventory/StockInwardPage.jsx';
import StockOutwardPage from './pages/inventory/StockOutwardPage.jsx';
import CustomersPage from './pages/billing/CustomersPage.jsx';
import BillingCreatePage from './pages/billing/BillingCreatePage.jsx';
import SalesHistoryPage from './pages/billing/SalesHistoryPage.jsx';
import SuppliersPage from './pages/purchases/SuppliersPage.jsx';
import SupplierHistoryPage from './pages/purchases/SupplierHistoryPage.jsx';
import PurchasesPage from './pages/purchases/PurchasesPage.jsx';
import TransfersPage from './pages/inventory/TransfersPage.jsx';
import GstLedgersPage from './pages/accounting/GstLedgersPage.jsx';
import PendingPaymentsPage from './pages/accounting/PendingPaymentsPage.jsx';
import AnalyticsReportsPage from './pages/reports/AnalyticsReportsPage.jsx';
import NotificationsPage from './pages/monitoring/NotificationsPage.jsx';
import ActivityMonitoringPage from './pages/monitoring/ActivityMonitoringPage.jsx';
import WarehouseDashboard from './pages/warehouse/WarehouseDashboard.jsx';
import WarehouseRequestsPage from './pages/warehouse/WarehouseRequestsPage.jsx';
import WarehouseDispatchPage from './pages/warehouse/WarehouseDispatchPage.jsx';
import WarehouseDiscrepanciesPage from './pages/warehouse/WarehouseDiscrepanciesPage.jsx';
import BranchRequestStockPage from './pages/warehouse/BranchRequestStockPage.jsx';
import BranchReceiveStockPage from './pages/warehouse/BranchReceiveStockPage.jsx';
import OwnerWarehouseHubPage from './pages/warehouse/OwnerWarehouseHubPage.jsx';
import HrDashboardPage from './pages/hr/HrDashboardPage.jsx';
import AttendanceManagementPage from './pages/hr/AttendanceManagementPage.jsx';
import AttendanceApprovalsPage from './pages/hr/AttendanceApprovalsPage.jsx';
import LeaveManagementPage from './pages/hr/LeaveManagementPage.jsx';
import HolidaysWeeklyOffsPage from './pages/hr/HolidaysWeeklyOffsPage.jsx';
import SalaryManagementPage from './pages/hr/SalaryManagementPage.jsx';
import PayrollProcessingPage from './pages/hr/PayrollProcessingPage.jsx';
import SalarySlipsPage from './pages/hr/SalarySlipsPage.jsx';
import HrReportsPage from './pages/hr/HrReportsPage.jsx';
import HrSettingsPage from './pages/hr/HrSettingsPage.jsx';
import ManufacturingDashboardPage from './pages/manufacturing/ManufacturingDashboardPage.jsx';
import RawMaterialsPage from './pages/manufacturing/RawMaterialsPage.jsx';
import BomManagementPage from './pages/manufacturing/BomManagementPage.jsx';
import ProductionOrdersPage from './pages/manufacturing/ProductionOrdersPage.jsx';
import ManufacturingReportsPage from './pages/manufacturing/ManufacturingReportsPage.jsx';
import { ProAuthProvider, useProAuth } from './context/ProAuthContext.jsx';
import ProfessionalLandingPage from './pages/public/ProfessionalLandingPage.jsx';
import {
  ProAcceptInvitationPage,
  ProForgotPasswordPage,
  ProLoginPage,
  ProRegisterPage,
  ProResetPasswordPage
} from './pages/pro/ProAuthPages.jsx';
import ProDashboardPage from './pages/pro/ProDashboardPage.jsx';
import { ProClientsListPage, ProCreateClientPage } from './pages/pro/ProClientsPage.jsx';
import ProClientWorkspacePage from './pages/pro/ProClientWorkspacePage.jsx';
import {
  ProAuditsListPage,
  ProComplianceIndexPage,
  ProDocumentsIndexPage,
  ProFeesPage,
  ProFinanceIndexPage,
  ProReportsIndexPage,
  ProTemplatesPage
} from './pages/pro/ProWorkspaceModulesPage.jsx';
import {
  ProActivityLogsPage,
  ProEmployeesPage,
  ProNotificationsPage,
  ProRolesPage,
  ProSettingsPage
} from './pages/pro/ProTeamSettingsPages.jsx';
import { ClientPortalDashboardPage, ClientPortalLoginPage } from './pages/pro/ClientPortalPages.jsx';
import ProDemoAccountsPage from './pages/pro/ProDemoAccountsPage.jsx';
import ProAuditDetailPage from './pages/pro/ProAuditDetailPage.jsx';
import { QuickBillingProvider, useQuickBilling } from './context/QuickBillingContext.jsx';
import { SuperAdminAuthProvider } from './portals/super-admin/context/SuperAdminAuthContext.jsx';
import { renderSuperAdminRoutes } from './portals/super-admin/routes/SuperAdminRoutes.jsx';
import QuickBillingAuthPage from './pages/quickBilling/QuickBillingAuthPage.jsx';
import QuickBillingSetupPage from './pages/quickBilling/QuickBillingSetupPage.jsx';
import QuickBillingDashboardPage from './pages/quickBilling/QuickBillingDashboardPage.jsx';
import QuickBillingCreatePage from './pages/quickBilling/QuickBillingCreatePage.jsx';
import QuickBillingBillsPage from './pages/quickBilling/QuickBillingBillsPage.jsx';
import {
  QuickBillingCreditNotesPage,
  QuickBillingDeliveryChallansPage,
  QuickBillingPaymentsReceivedPage
} from './pages/quickBilling/QuickBillingSalesExtrasPages.jsx';
import QuickBillingCustomersPage from './pages/quickBilling/QuickBillingCustomersPage.jsx';
import QuickBillingReportsPage from './pages/quickBilling/QuickBillingReportsPage.jsx';
import { QuickBillingBusinessProfilePage, QuickBillingSettingsPage } from './pages/quickBilling/QuickBillingBusinessAndSettingsPages.jsx';
import PublicSharedInvoicePage from './pages/quickBilling/PublicSharedInvoicePage.jsx';

function QuickBillingProtectedRoute({ children }) {
  const { qbProfile, loading } = useQuickBilling();
  if (loading) return null;
  if (!qbProfile) return <Navigate to="/quick-billing/auth" replace />;
  return children;
}

function ProProtectedRoute({ children }) {
  const { proUser, loading } = useProAuth();
  if (loading) return null;
  if (!proUser) return <Navigate to="/professional/login" replace />;
  return children;
}

function HomeRedirect() {
  const { user, authReady } = useAuth();
  if (!authReady) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (user.userType === 'OWNER') return <Navigate to="/owner/dashboard" replace />;
  if (user.assignedBranch?.branchType === 'WAREHOUSE') return <Navigate to="/warehouse/dashboard" replace />;
  return <Navigate to="/employee/dashboard" replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ProAuthProvider>
          <QuickBillingProvider>
            <SuperAdminAuthProvider>
              <BrowserRouter>
                <Routes>
                  {renderSuperAdminRoutes()}
                <Route path="/" element={<LandingPage />} />
                {/* Independent Quick Billing Mini Portal */}
                <Route path="/quick-billing" element={<Navigate to="/quick-billing/auth" replace />} />
                <Route path="/quick-billing/auth" element={<QuickBillingAuthPage />} />
                <Route path="/quick-billing/setup" element={<QuickBillingProtectedRoute><QuickBillingSetupPage /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/dashboard" element={<QuickBillingProtectedRoute><QuickBillingDashboardPage /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/bills" element={<QuickBillingProtectedRoute><QuickBillingBillsPage /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/bills/new" element={<QuickBillingProtectedRoute><QuickBillingCreatePage /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/bills/:invoiceId/edit" element={<QuickBillingProtectedRoute><QuickBillingCreatePage /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/challans" element={<QuickBillingProtectedRoute><QuickBillingDeliveryChallansPage /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/challans/new" element={<QuickBillingProtectedRoute><QuickBillingCreatePage presetInvoiceType="DELIVERY_CHALLAN" /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/challans/:invoiceId/edit" element={<QuickBillingProtectedRoute><QuickBillingCreatePage presetInvoiceType="DELIVERY_CHALLAN" /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/credit-notes" element={<QuickBillingProtectedRoute><QuickBillingCreditNotesPage /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/credit-notes/new" element={<QuickBillingProtectedRoute><QuickBillingCreatePage presetInvoiceType="CREDIT_NOTE" /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/credit-notes/:invoiceId/edit" element={<QuickBillingProtectedRoute><QuickBillingCreatePage presetInvoiceType="CREDIT_NOTE" /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/payments" element={<QuickBillingProtectedRoute><QuickBillingPaymentsReceivedPage /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/customers" element={<QuickBillingProtectedRoute><QuickBillingCustomersPage /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/reports" element={<QuickBillingProtectedRoute><QuickBillingReportsPage /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/business" element={<QuickBillingProtectedRoute><QuickBillingBusinessProfilePage /></QuickBillingProtectedRoute>} />
                <Route path="/quick-billing/settings" element={<QuickBillingProtectedRoute><QuickBillingSettingsPage /></QuickBillingProtectedRoute>} />
                <Route path="/billing/invoice/share/:token" element={<PublicSharedInvoicePage />} />
              <Route path="/professional" element={<ProfessionalLandingPage />} />
              <Route path="/professional/login" element={<ProLoginPage />} />
              <Route path="/professional/register" element={<ProRegisterPage />} />
              <Route path="/professional/forgot-password" element={<ProForgotPasswordPage />} />
              <Route path="/professional/reset-password" element={<ProResetPasswordPage />} />
              <Route path="/professional/accept-invitation" element={<ProAcceptInvitationPage />} />
              {import.meta.env.DEV && <Route path="/professional/demo-accounts" element={<ProDemoAccountsPage />} />}
              <Route path="/professional/dashboard" element={<ProProtectedRoute><ProDashboardPage /></ProProtectedRoute>} />
              <Route path="/professional/clients" element={<ProProtectedRoute><ProClientsListPage /></ProProtectedRoute>} />
              <Route path="/professional/clients/new" element={<ProProtectedRoute><ProCreateClientPage /></ProProtectedRoute>} />
              <Route path="/professional/clients/:clientId" element={<ProProtectedRoute><ProClientWorkspacePage /></ProProtectedRoute>} />
              <Route path="/professional/audits" element={<ProProtectedRoute><ProAuditsListPage /></ProProtectedRoute>} />
              <Route path="/professional/audits/:engagementId" element={<ProProtectedRoute><ProAuditDetailPage /></ProProtectedRoute>} />
              <Route path="/professional/templates" element={<ProProtectedRoute><ProTemplatesPage /></ProProtectedRoute>} />
              <Route path="/professional/finance" element={<ProProtectedRoute><ProFinanceIndexPage /></ProProtectedRoute>} />
              <Route path="/professional/compliance" element={<ProProtectedRoute><ProComplianceIndexPage /></ProProtectedRoute>} />
              <Route path="/professional/documents" element={<ProProtectedRoute><ProDocumentsIndexPage /></ProProtectedRoute>} />
              <Route path="/professional/employees" element={<ProProtectedRoute><ProEmployeesPage /></ProProtectedRoute>} />
              <Route path="/professional/roles" element={<ProProtectedRoute><ProRolesPage /></ProProtectedRoute>} />
              <Route path="/professional/activity" element={<ProProtectedRoute><ProActivityLogsPage /></ProProtectedRoute>} />
              <Route path="/professional/reports" element={<ProProtectedRoute><ProReportsIndexPage /></ProProtectedRoute>} />
              <Route path="/professional/fees" element={<ProProtectedRoute><ProFeesPage /></ProProtectedRoute>} />
              <Route path="/professional/notifications" element={<ProProtectedRoute><ProNotificationsPage /></ProProtectedRoute>} />
              <Route path="/professional/settings" element={<ProProtectedRoute><ProSettingsPage /></ProProtectedRoute>} />

              {/* Independent Read-Only Client Portal */}
              <Route path="/client-portal/login" element={<ClientPortalLoginPage />} />
              <Route path="/client-portal/activate" element={<ClientPortalLoginPage />} />
              <Route path="/client-portal/secure-access" element={<ClientPortalLoginPage />} />
              <Route path="/client-portal/dashboard" element={<ClientPortalDashboardPage />} />
            <Route path="/login" element={<CommonAuthPage />} />
            <Route path="/register" element={<Navigate to="/owner/register" replace />} />
            <Route path="/owner/login" element={<OwnerLoginPage />} />
            <Route path="/owner/register" element={<OwnerRegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route
              path="/change-password"
              element={
                <ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}>
                  <ChangePasswordPage />
                </ProtectedRoute>
              }
            />

            {/* Owner Routes */}
            <Route path="/owner/dashboard" element={<ProtectedRoute allowedTypes={['OWNER']}><OwnerDashboard /></ProtectedRoute>} />
            <Route path="/owner/branches" element={<ProtectedRoute allowedTypes={['OWNER']}><BranchesPage /></ProtectedRoute>} />
            <Route path="/owner/branches/:id" element={<ProtectedRoute allowedTypes={['OWNER']}><BranchDetailPage /></ProtectedRoute>} />
            <Route path="/owner/settings" element={<ProtectedRoute allowedTypes={['OWNER']}><CompanySettingsPage /></ProtectedRoute>} />

            <Route path="/owner/employees" element={<ProtectedRoute allowedTypes={['OWNER']}><EmployeeManagementPage /></ProtectedRoute>} />
            <Route path="/owner/roles" element={<ProtectedRoute allowedTypes={['OWNER']}><RolesPermissionsPage /></ProtectedRoute>} />
            <Route path="/owner/pending-registrations" element={<ProtectedRoute allowedTypes={['OWNER']}><PendingRegistrationsPage /></ProtectedRoute>} />
            <Route path="/owner/staff" element={<ProtectedRoute allowedTypes={['OWNER']}><EmployeeManagementPage /></ProtectedRoute>} />
            <Route path="/owner/products" element={<ProtectedRoute allowedTypes={['OWNER']}><ProductsPage /></ProtectedRoute>} />
            <Route path="/owner/inventory" element={<ProtectedRoute allowedTypes={['OWNER']}><InventoryPage /></ProtectedRoute>} />
            <Route path="/owner/sales" element={<ProtectedRoute allowedTypes={['OWNER']}><SalesHistoryPage /></ProtectedRoute>} />
            <Route path="/owner/billing" element={<ProtectedRoute allowedTypes={['OWNER']}><BillingCreatePage /></ProtectedRoute>} />
            <Route path="/owner/purchases" element={<ProtectedRoute allowedTypes={['OWNER']}><PurchasesPage /></ProtectedRoute>} />
            <Route path="/owner/expenses" element={<ProtectedRoute allowedTypes={['OWNER']}><ExpensesPage /></ProtectedRoute>} />
            <Route path="/owner/suppliers" element={<ProtectedRoute allowedTypes={['OWNER']}><SuppliersPage /></ProtectedRoute>} />
            <Route path="/owner/supplier-history" element={<ProtectedRoute allowedTypes={['OWNER']}><SupplierHistoryPage /></ProtectedRoute>} />
            <Route path="/owner/transfers" element={<ProtectedRoute allowedTypes={['OWNER']}><TransfersPage /></ProtectedRoute>} />
            <Route path="/owner/warehouses" element={<ProtectedRoute allowedTypes={['OWNER']}><OwnerWarehouseHubPage /></ProtectedRoute>} />
            <Route path="/owner/gst" element={<ProtectedRoute allowedTypes={['OWNER']}><GstLedgersPage /></ProtectedRoute>} />
            <Route path="/owner/pending-payments" element={<ProtectedRoute allowedTypes={['OWNER']}><PendingPaymentsPage /></ProtectedRoute>} />
            <Route path="/owner/analytics" element={<ProtectedRoute allowedTypes={['OWNER']}><AnalyticsReportsPage /></ProtectedRoute>} />
            <Route path="/owner/notifications" element={<ProtectedRoute allowedTypes={['OWNER']}><NotificationsPage /></ProtectedRoute>} />
            <Route path="/owner/activity" element={<ProtectedRoute allowedTypes={['OWNER']}><ActivityMonitoringPage /></ProtectedRoute>} />

            {/* Owner HR & Payroll Routes */}
            <Route path="/owner/hr/dashboard" element={<ProtectedRoute allowedTypes={['OWNER']}><HrDashboardPage /></ProtectedRoute>} />
            <Route path="/owner/hr/staff" element={<ProtectedRoute allowedTypes={['OWNER']}><EmployeeManagementPage /></ProtectedRoute>} />
            <Route path="/owner/hr/attendance" element={<ProtectedRoute allowedTypes={['OWNER']}><AttendanceManagementPage /></ProtectedRoute>} />
            <Route path="/owner/hr/attendance-approvals" element={<ProtectedRoute allowedTypes={['OWNER']}><AttendanceApprovalsPage /></ProtectedRoute>} />
            <Route path="/owner/hr/leaves" element={<ProtectedRoute allowedTypes={['OWNER']}><LeaveManagementPage /></ProtectedRoute>} />
            <Route path="/owner/hr/holidays" element={<ProtectedRoute allowedTypes={['OWNER']}><HolidaysWeeklyOffsPage /></ProtectedRoute>} />
            <Route path="/owner/hr/salaries" element={<ProtectedRoute allowedTypes={['OWNER']}><SalaryManagementPage /></ProtectedRoute>} />
            <Route path="/owner/hr/payroll" element={<ProtectedRoute allowedTypes={['OWNER']}><PayrollProcessingPage /></ProtectedRoute>} />
            <Route path="/owner/hr/salary-slips" element={<ProtectedRoute allowedTypes={['OWNER']}><SalarySlipsPage /></ProtectedRoute>} />
            <Route path="/owner/hr/reports" element={<ProtectedRoute allowedTypes={['OWNER']}><HrReportsPage /></ProtectedRoute>} />
            <Route path="/owner/hr/settings" element={<ProtectedRoute allowedTypes={['OWNER']}><HrSettingsPage /></ProtectedRoute>} />

            {/* Owner & Factory Manufacturing Routes */}
            <Route path="/owner/manufacturing/dashboard" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><ManufacturingDashboardPage /></ProtectedRoute>} />
            <Route path="/owner/manufacturing/raw-materials" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><RawMaterialsPage /></ProtectedRoute>} />
            <Route path="/owner/manufacturing/boms" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><BomManagementPage /></ProtectedRoute>} />
            <Route path="/owner/manufacturing/orders" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><ProductionOrdersPage /></ProtectedRoute>} />
            <Route path="/owner/manufacturing/reports" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><ManufacturingReportsPage /></ProtectedRoute>} />

            {/* Employee Routes (Permission & Branch Guarded) */}
            <Route path="/employee/dashboard" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']}><EmployeeDashboard /></ProtectedRoute>} />
            <Route path="/employee/profile" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']}><EmployeeProfilePage /></ProtectedRoute>} />
            <Route path="/employee/inventory" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['inventory.view']}><InventoryPage /></ProtectedRoute>} />
            <Route path="/employee/stock-inward" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['inventory.manual_adjust_add']}><StockInwardPage /></ProtectedRoute>} />
            <Route path="/employee/stock-outward" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['stock.outward']}><StockOutwardPage /></ProtectedRoute>} />
            <Route path="/employee/low-stock" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['inventory.view']}><InventoryPage lowStockDefault /></ProtectedRoute>} />
            <Route path="/employee/billing" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['billing.create']}><BillingCreatePage /></ProtectedRoute>} />
            <Route path="/employee/sales-history" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['billing.history']}><SalesHistoryPage /></ProtectedRoute>} />
            <Route path="/employee/customers" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['customer.view']}><CustomersPage /></ProtectedRoute>} />
            <Route path="/employee/purchases" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['purchase.view', 'purchase.create']}><PurchasesPage /></ProtectedRoute>} />
            <Route path="/employee/suppliers" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['supplier.view']}><SuppliersPage /></ProtectedRoute>} />
            <Route path="/employee/expenses" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['expenses.view', 'expenses.create']}><ExpensesPage /></ProtectedRoute>} />
            <Route path="/employee/staff" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['staff.view', 'staff.create', 'staff.edit']}><EmployeeManagementPage /></ProtectedRoute>} />
            <Route path="/employee/request-stock" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['stock_request.create', 'stock_request.view']}><BranchRequestStockPage /></ProtectedRoute>} />
            <Route path="/employee/receive-stock" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['stock_receipt.confirm']}><BranchReceiveStockPage /></ProtectedRoute>} />
            <Route path="/employee/notifications" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']}><NotificationsPage /></ProtectedRoute>} />
            <Route path="/employee/reports" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['reports.branch']}><AnalyticsReportsPage /></ProtectedRoute>} />

            {/* Employee HR & Payroll Routes */}
            <Route path="/employee/hr-dashboard" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['attendance.view_own', 'attendance.view_branch', 'leave.view_own']}><HrDashboardPage /></ProtectedRoute>} />
            <Route path="/employee/hr-attendance" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['attendance.view_own', 'attendance.mark', 'attendance.view_branch']}><AttendanceManagementPage /></ProtectedRoute>} />
            <Route path="/employee/hr-attendance-approvals" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['attendance.approve', 'attendance.reject', 'attendance.correct']}><AttendanceApprovalsPage /></ProtectedRoute>} />
            <Route path="/employee/hr-leaves" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['leave.apply', 'leave.view_own', 'leave.view_branch', 'leave.approve']}><LeaveManagementPage /></ProtectedRoute>} />
            <Route path="/employee/hr-holidays" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['attendance.view_own', 'hr.manage_holidays', 'hr.manage_weekly_offs']}><HolidaysWeeklyOffsPage /></ProtectedRoute>} />
            <Route path="/employee/hr-salaries" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['salary.view_own', 'salary.view_employees', 'salary.create', 'salary.edit']}><SalaryManagementPage /></ProtectedRoute>} />
            <Route path="/employee/hr-payroll" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['payroll.generate', 'payroll.review', 'salary.record_payment']}><PayrollProcessingPage /></ProtectedRoute>} />
            <Route path="/employee/hr-salary-slips" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['salary.view_own', 'salary.view_employees']}><SalarySlipsPage /></ProtectedRoute>} />
            <Route path="/employee/hr-reports" element={<ProtectedRoute allowedTypes={['EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['attendance.view_branch', 'attendance.export', 'salary.reports']}><HrReportsPage /></ProtectedRoute>} />

            {/* Warehouse Routes (Warehouse Staff & Owner) */}
            <Route path="/warehouse/dashboard" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><WarehouseDashboard /></ProtectedRoute>} />
            <Route path="/warehouse/inventory" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><InventoryPage /></ProtectedRoute>} />
            <Route path="/warehouse/stock-inward" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><StockInwardPage /></ProtectedRoute>} />
            <Route path="/warehouse/products" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><ProductsPage /></ProtectedRoute>} />
            <Route path="/warehouse/requests" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><WarehouseRequestsPage /></ProtectedRoute>} />
            <Route path="/warehouse/dispatches" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><WarehouseDispatchPage mode="DISPATCH" /></ProtectedRoute>} />
            <Route path="/warehouse/in-transit" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><WarehouseDispatchPage mode="IN_TRANSIT" /></ProtectedRoute>} />
            <Route path="/warehouse/receipts" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><WarehouseDispatchPage mode="RECEIPTS" /></ProtectedRoute>} />
            <Route path="/warehouse/discrepancies" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><WarehouseDiscrepanciesPage /></ProtectedRoute>} />
            <Route path="/warehouse/suppliers" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['supplier.view', 'stock.inward', 'purchase.create']}><SuppliersPage /></ProtectedRoute>} />
            <Route path="/warehouse/supplier-history" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['supplier.history', 'supplier.view', 'warehouse.view']}><SupplierHistoryPage /></ProtectedRoute>} />
            <Route path="/warehouse/expenses" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['expenses.view', 'expenses.create']}><ExpensesPage /></ProtectedRoute>} />
            <Route path="/warehouse/sales" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['warehouse.sale', 'billing.create']}><BillingCreatePage /></ProtectedRoute>} />
            <Route path="/warehouse/sales-history" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['warehouse.sale', 'billing.history']}><SalesHistoryPage /></ProtectedRoute>} />
            <Route path="/warehouse/movements" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><InventoryPage /></ProtectedRoute>} />
            <Route path="/warehouse/staff" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><EmployeeProfilePage /></ProtectedRoute>} />
            <Route path="/warehouse/team" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['staff.view', 'staff.create', 'staff.edit']}><EmployeeManagementPage /></ProtectedRoute>} />
            <Route path="/warehouse/notifications" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><NotificationsPage /></ProtectedRoute>} />
            <Route path="/warehouse/reports" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><AnalyticsReportsPage /></ProtectedRoute>} />
            <Route path="/warehouse/settings" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']}><EmployeeProfilePage /></ProtectedRoute>} />

            {/* Warehouse HR & Payroll Routes */}
            <Route path="/warehouse/hr-dashboard" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['attendance.view_own', 'attendance.view_branch', 'leave.view_own']}><HrDashboardPage /></ProtectedRoute>} />
            <Route path="/warehouse/hr-attendance" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['attendance.view_own', 'attendance.mark', 'attendance.view_branch']}><AttendanceManagementPage /></ProtectedRoute>} />
            <Route path="/warehouse/hr-attendance-approvals" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['attendance.approve', 'attendance.reject', 'attendance.correct']}><AttendanceApprovalsPage /></ProtectedRoute>} />
            <Route path="/warehouse/hr-leaves" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['leave.apply', 'leave.view_own', 'leave.view_branch', 'leave.approve']}><LeaveManagementPage /></ProtectedRoute>} />
            <Route path="/warehouse/hr-holidays" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['attendance.view_own', 'hr.manage_holidays', 'hr.manage_weekly_offs']}><HolidaysWeeklyOffsPage /></ProtectedRoute>} />
            <Route path="/warehouse/hr-salaries" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['salary.view_own', 'salary.view_employees', 'salary.create', 'salary.edit']}><SalaryManagementPage /></ProtectedRoute>} />
            <Route path="/warehouse/hr-payroll" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['payroll.generate', 'payroll.review', 'salary.record_payment']}><PayrollProcessingPage /></ProtectedRoute>} />
            <Route path="/warehouse/hr-salary-slips" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['salary.view_own', 'salary.view_employees']}><SalarySlipsPage /></ProtectedRoute>} />
            <Route path="/warehouse/hr-reports" element={<ProtectedRoute allowedTypes={['OWNER', 'EMPLOYEE', 'ACCOUNTANT']} requiredAnyPermissions={['attendance.view_branch', 'attendance.export', 'salary.reports']}><HrReportsPage /></ProtectedRoute>} />

            <Route path="*" element={<HomeRedirect />} />
            </Routes>
              </BrowserRouter>
            </SuperAdminAuthProvider>
          </QuickBillingProvider>
        </ProAuthProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
