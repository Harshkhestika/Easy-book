export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'BillMaster Multi-Branch ERP & GST Accounting API',
    version: '1.0.0',
    description: 'Production REST API for multi-branch Indian accounting, GST billing, inventory, purchases, and analytics.'
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }
    }
  },
  paths: {
    '/health': { get: { summary: 'API and PostgreSQL health check', responses: { 200: { description: 'OK' } } } },
    '/auth/owner-register': { post: { summary: 'Register Company + Owner (Generates COM & OWN UID)', responses: { 201: { description: 'Created' } } } },
    '/auth/owner-login': { post: { summary: 'Owner Login (Email / Username / Owner UID)', responses: { 200: { description: 'OK' } } } },
    '/auth/owner-first-branch': { post: { summary: 'Add first branch after Owner registration', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/auth/company-lookup/{companyCode}': { get: { summary: 'Lookup company & active branches for employee registration', responses: { 200: { description: 'OK' } } } },
    '/auth/employee-register': { post: { summary: 'Submit Employee Registration Request (Pending Owner Approval)', responses: { 201: { description: 'Created' } } } },
    '/auth/employee-login': { post: { summary: 'Employee Login using Backend UID + Password', responses: { 200: { description: 'OK' } } } },
    '/auth/pending-requests': { get: { summary: 'List employee registration requests (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/auth/requests/{id}/approve': { post: { summary: 'Approve employee, assign branch & generate EMP UID (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/auth/requests/{id}/reject': { post: { summary: 'Reject employee registration request (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/auth/refresh': { post: { summary: 'Rotate refresh token & issue new access token', responses: { 200: { description: 'OK' } } } },
    '/auth/logout': { post: { summary: 'Revoke active user session', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/auth/forgot-password': { post: { summary: 'Request password reset token', responses: { 200: { description: 'OK' } } } },
    '/auth/reset-password': { post: { summary: 'Reset password using token', responses: { 200: { description: 'OK' } } } },
    '/auth/change-password': { post: { summary: 'Change password while authenticated', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/auth/me': { get: { summary: 'Get authenticated profile, company & branch scope', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/company': {
      get: { summary: 'Get current company profile & counts', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      patch: { summary: 'Update company settings (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } }
    },
    '/company/logo': { post: { summary: 'Upload company logo (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/branches': {
      get: { summary: 'List branches with real-time financial & stock metrics', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create new branch with auto BR-XXX ID (Owner only)', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/branches/{id}': {
      get: { summary: 'Get complete branch detail overview (branch-scoped)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      patch: { summary: 'Edit branch details (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } }
    },
    '/branches/{id}/deactivate': { patch: { summary: 'Soft-deactivate branch preserving history (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/branches/{id}/activate': { patch: { summary: 'Reactivate branch (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/branches/{id}/assign-employee': { post: { summary: 'Assign/reassign employee to branch (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/staff': {
      get: { summary: 'List & search employees/accountants by UID (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create staff account directly with auto UID (Owner only)', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/staff/me/profile': { get: { summary: 'Get authenticated employee/user profile', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/staff/permissions/catalogue': { get: { summary: 'List all RBAC permission keys (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/staff/{id}': {
      get: { summary: 'Get staff detail, activity & login history (Owner or Self)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      patch: { summary: 'Edit staff profile details (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } }
    },
    '/staff/{id}/branch': { patch: { summary: 'Change assigned branch (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/staff/{id}/permissions': { put: { summary: 'Set employee granular permissions (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/staff/{id}/status': { patch: { summary: 'Activate or deactivate employee (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/staff/{id}/reset-password': { post: { summary: 'Owner reset employee password (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/analytics/owner-overview': { get: { summary: 'Power BI company-wide & filtered analytics (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/analytics/employee-overview': { get: { summary: 'Branch-locked Employee Dashboard metrics', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/products': {
      get: { summary: 'List products (branch-filtered for employees)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create master product & opening branch stock', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/products/{id}/branch-availability': { put: { summary: 'Toggle branch availability for product (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/inventory': { get: { summary: 'List branch inventory & low-stock items', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/inventory/inward': { post: { summary: 'Idempotent Stock Inward with optional document upload', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/inventory/adjust': { post: { summary: 'Authorized stock adjustment with reason & negative stock guard', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/inventory/branch-price': { patch: { summary: 'Set branch-specific selling price override (Owner/authorized)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/inventory/history/{productId}': { get: { summary: 'Product movement ledger & opening/closing summary', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/billing/customers': {
      get: { summary: 'List company customers & dues', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create customer + Sundry Debtors ledger', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/billing/invoices': {
      get: { summary: 'List branch-scoped sales invoices', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create GST Sales Invoice (DRAFT or CONFIRM + atomic stock + voucher)', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/billing/invoices/{id}/pdf': { get: { summary: 'Download A4, pattern, or thermal (58mm/80mm) GST Invoice PDF', security: [{ bearerAuth: [] }], responses: { 200: { description: 'PDF' } } } },
    '/billing/invoices/{id}/confirm': { post: { summary: 'Confirm draft GST invoice', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/billing/invoices/{id}/cancel': { post: { summary: 'Cancel invoice with stock restore & voucher reversal', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/billing/invoices/{id}/return': { post: { summary: 'Record Sales Return + Credit Note voucher', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/purchases/suppliers': {
      get: { summary: 'List suppliers & payable dues', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create supplier + Sundry Creditors ledger', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/purchases': {
      get: { summary: 'List branch-scoped purchase records', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Record GST purchase + stock update + voucher', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/purchases/{id}/debit-note': { post: { summary: 'Purchase Return + Debit Note voucher', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/transfers': {
      get: { summary: 'List inter-branch stock transfers', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Initiate inter-branch stock transfer', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/transfers/{id}/dispatch': { post: { summary: 'Dispatch requested transfer (IN_TRANSIT)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/transfers/{id}/receive': { post: { summary: 'Receive in-transit transfer at destination branch', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/transfers/{id}/cancel': { post: { summary: 'Cancel transfer & restore source stock (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/accounting/gst-overview': { get: { summary: 'GST Output vs Input ITC summary & rate slabs (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/accounting/ledgers': {
      get: { summary: 'Chart of Accounts & Trial Balance (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create ledger account (Owner only)', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/accounting/vouchers': {
      get: { summary: 'Voucher Daybook (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Post balanced manual Journal/Contra/Payment/Receipt voucher', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/accounting/pending-payments': { get: { summary: 'Receivables, payables & payment history (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/accounting/receivables/settle': { post: { summary: 'Collect customer invoice due & post RECEIPT voucher', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/accounting/payables/settle': { post: { summary: 'Pay supplier bill due & post PAYMENT voucher', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/accounting/cashbook': { get: { summary: 'List branch expenses & other incomes (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/accounting/expenses': { post: { summary: 'Record operating expense + PAYMENT voucher', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/accounting/incomes': { post: { summary: 'Record non-sales income + RECEIPT voucher', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/reports/financials': { get: { summary: 'Accurate P&L, Balance Sheet, Product, Stock & Staff analytics', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/reports/export/excel': { get: { summary: 'Download ExcelJS (.xlsx) report', security: [{ bearerAuth: [] }], responses: { 200: { description: 'XLSX' } } } },
    '/reports/export/pdf': { get: { summary: 'Download A4 PDF report', security: [{ bearerAuth: [] }], responses: { 200: { description: 'PDF' } } } },
    '/monitoring/notifications': { get: { summary: 'List real-time notifications & unread count', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/monitoring/notifications/{id}/read': { patch: { summary: 'Mark notification read', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/monitoring/notifications/read-all': { post: { summary: 'Mark all notifications read', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/monitoring/audit-logs': { get: { summary: 'Audit logs, activity feed & login history (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/branches/{id}/convert-type': { post: { summary: 'Controlled conversion between REGULAR Branch and WAREHOUSE (Owner only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/warehouse/directory': { get: { summary: 'List active company warehouses', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/warehouse/catalog/{warehouseId}': { get: { summary: 'View available warehouse stock catalog', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/warehouse/overview': { get: { summary: 'Warehouse & Owner distribution KPIs, shortages, in-transit metrics', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/warehouse/requests': {
      get: { summary: 'List branch-to-warehouse stock requests', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Branch employee requests products from a warehouse', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/warehouse/requests/{id}/review': { post: { summary: 'Approve, partially approve, reject, or cancel a stock request', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/warehouse/dispatches': {
      get: { summary: 'List dispatches (warehouse -> destination branch)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create & confirm dispatch with stock lock + In-Transit tracking', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/warehouse/dispatches/{id}/receipt': { post: { summary: 'Confirm physical GRN receipt per product & auto-detect shortages/excess/damage', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/warehouse/discrepancies': { get: { summary: 'List shortages, excess & damaged stock reports', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/warehouse/discrepancies/{id}/investigate': { post: { summary: 'Warehouse manager adds investigation notes & status update', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/warehouse/discrepancies/{id}/resolve': { post: { summary: 'Resolve discrepancy (Accept Excess, Write Off Damage, Replacement Dispatch)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/roles': {
      get: { summary: 'List system & custom roles with permission assignments', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create custom role with granular permissions & branch scope', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/roles/{id}': {
      patch: { summary: 'Update role name, scope, permissions & sync active users', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      delete: { summary: 'Safely delete custom role after optional user reassignment', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } }
    },
    '/roles/{id}/duplicate': { post: { summary: 'Clone an existing role and its permission matrix', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/expenses': {
      get: { summary: 'List branch/warehouse daily expenses with summary KPIs & approval status', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Record daily expense with receipt upload & threshold approval workflow', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/expenses/categories': {
      get: { summary: 'List seeded & custom company expense categories', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Create custom expense category (Owner only)', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/expenses/{id}/review': { post: { summary: 'Approve or reject a pending-approval daily expense', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/expenses/{id}/cancel': { post: { summary: 'Soft-cancel expense with ledger reversal voucher', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/expenses/export': { get: { summary: 'Export filtered expenses as Excel (.xlsx), PDF, or CSV', security: [{ bearerAuth: [] }], responses: { 200: { description: 'File' } } } },
    '/purchases/supplier-history': { get: { summary: 'Unified external supplier delivery & purchase history', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/purchases/supplier-history/export': { get: { summary: 'Export supplier reports in Excel (.xlsx) or PDF', security: [{ bearerAuth: [] }], responses: { 200: { description: 'File' } } } },
    '/purchases/suppliers/{id}/profile': { get: { summary: 'Detailed Supplier Profile with product breakdown & supply transactions', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/purchases/products/{productId}/suppliers': { get: { summary: 'Product-level supplier & purchase traceability history', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/hr/dashboard': { get: { summary: 'Company or branch-scoped HR & Payroll dashboard KPIs', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/hr/attendance/mark': { post: { summary: 'Employee submit daily attendance with server timestamp', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/hr/attendance/{id}/review': { post: { summary: 'Manager/Owner approve, reject, or correct attendance', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } } },
    '/hr/leaves': {
      get: { summary: 'List leave requests', security: [{ bearerAuth: [] }], responses: { 200: { description: 'OK' } } },
      post: { summary: 'Apply for leave with holiday/weekly-off exclusion', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } }
    },
    '/hr/payroll/generate': { post: { summary: 'Generate monthly payroll run from approved attendance', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/hr/payroll/payments': { post: { summary: 'Record full or partial salary payout + single ledger expense', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } } },
    '/hr/salary-slips/{itemId}/pdf': { get: { summary: 'Download employee A4 Salary Slip PDF', security: [{ bearerAuth: [] }], responses: { 200: { description: 'PDF' } } } }
  }
};
