import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const SYSTEM_PERMISSIONS = [
  // Dashboard
  { key: 'dashboard.view', module: 'dashboard', description: 'View dashboard overview' },
  { key: 'dashboard.branch_stats', module: 'dashboard', description: 'View branch-level statistics' },
  { key: 'dashboard.company_stats', module: 'dashboard', description: 'View company-wide statistics' },
  { key: 'reports.branch', module: 'dashboard', description: 'View branch-level reports' },

  // Billing & Sales
  { key: 'billing.create', module: 'billing', description: 'Create GST sales bills' },
  { key: 'billing.edit_draft', module: 'billing', description: 'Edit draft sales invoices' },
  { key: 'billing.cancel', module: 'billing', description: 'Cancel or void bills with authorization' },
  { key: 'billing.history', module: 'billing', description: 'View bills and sales history' },
  { key: 'billing.print', module: 'billing', description: 'Print thermal and A4 invoices' },
  { key: 'billing.pdf', module: 'billing', description: 'Download PDF invoices' },
  { key: 'billing.discount', module: 'billing', description: 'Apply line/bill discounts' },
  { key: 'billing.edit_price', module: 'billing', description: 'Edit selling prices during billing' },
  { key: 'billing.return', module: 'billing', description: 'Process customer sales returns' },
  { key: 'customer.view', module: 'billing', description: 'View and manage customer details' },

  // Products & Inventory
  { key: 'inventory.view', module: 'inventory', description: 'View products and branch inventory levels' },
  { key: 'product.create', module: 'inventory', description: 'Add new products to catalogue' },
  { key: 'product.edit', module: 'inventory', description: 'Edit product details' },
  { key: 'product.delete', module: 'inventory', description: 'Delete or deactivate products' },
  { key: 'stock.inward', module: 'inventory', description: 'Increase stock / record stock inward' },
  { key: 'stock.outward', module: 'inventory', description: 'Decrease stock / record stock outward' },
  { key: 'stock.adjust', module: 'inventory', description: 'Adjust stock with audit reason' },
  { key: 'inventory.history', module: 'inventory', description: 'View product stock movement history' },
  { key: 'product.view_cost', module: 'inventory', description: 'View product purchase cost and valuation' },
  { key: 'product.view_profit', module: 'inventory', description: 'View product margin and profit figures' },
  { key: 'inventory.manual_adjust_add', module: 'inventory', description: 'Owner-authorized positive stock correction' },

  // Purchase & Suppliers
  { key: 'supplier.view', module: 'purchases', description: 'View suppliers' },
  { key: 'supplier.create', module: 'purchases', description: 'Add new suppliers' },
  { key: 'supplier.edit', module: 'purchases', description: 'Edit supplier details' },
  { key: 'purchase.create', module: 'purchases', description: 'Create supplier purchases' },
  { key: 'purchase.view', module: 'purchases', description: 'View purchase records' },
  { key: 'purchase.receive', module: 'purchases', description: 'Receive purchased stock into warehouse' },
  { key: 'supplier.history', module: 'purchases', description: 'View supplier history and product traceability' },
  { key: 'purchase.reports', module: 'purchases', description: 'View purchase analytics and reports' },
  { key: 'supplier.export', module: 'purchases', description: 'Export confidential supplier reports' },

  // Warehouse
  { key: 'warehouse.view', module: 'warehouse', description: 'View warehouse stock and dashboard' },
  { key: 'warehouse.inward', module: 'warehouse', description: 'Add warehouse inward stock' },
  { key: 'warehouse.manage', module: 'warehouse', description: 'Manage branch stock requests' },
  { key: 'warehouse.approve', module: 'warehouse', description: 'Approve incoming stock requests' },
  { key: 'warehouse.dispatch', module: 'warehouse', description: 'Dispatch products to branches' },
  { key: 'warehouse.dispatch_history', module: 'warehouse', description: 'View warehouse dispatch history' },
  { key: 'warehouse.receipts', module: 'warehouse', description: 'Manage warehouse delivery receipts' },
  { key: 'warehouse.sale', module: 'warehouse', description: 'Create direct external customer sales from warehouse' },
  { key: 'stock_request.create', module: 'warehouse', description: 'Request stock from company warehouses' },
  { key: 'stock_request.view', module: 'warehouse', description: 'Track branch stock requests and dispatches' },
  { key: 'stock_receipt.confirm', module: 'warehouse', description: 'Verify physical deliveries and record GRN receipts' },
  { key: 'discrepancy.manage', module: 'warehouse', description: 'Investigate and resolve shortage, excess, and damage reports' },

  // Branch Staff
  { key: 'staff.view', module: 'staff', description: 'View branch employees' },
  { key: 'staff.create', module: 'staff', description: 'Add employees to assigned branch' },
  { key: 'staff.edit', module: 'staff', description: 'Edit branch employees' },
  { key: 'staff.deactivate', module: 'staff', description: 'Activate or deactivate branch employees' },
  { key: 'staff.assign_role', module: 'staff', description: 'Assign authorized roles to branch staff' },
  { key: 'staff.manage_permissions', module: 'staff', description: 'Manage permissions within granted limits' },

  // Expenses
  { key: 'expenses.view', module: 'expenses', description: 'View daily branch/warehouse expenses' },
  { key: 'expenses.create', module: 'expenses', description: 'Add daily branch/warehouse expenses' },
  { key: 'expenses.edit', module: 'expenses', description: 'Edit expense records' },
  { key: 'expenses.cancel', module: 'expenses', description: 'Delete or cancel expenses with authorization' },
  { key: 'expenses.approve', module: 'expenses', description: 'Approve pending expense entries' },
  { key: 'expenses.export', module: 'expenses', description: 'Export expense reports (Excel/PDF/CSV)' },

  // Reports & Accounting
  { key: 'reports.sales', module: 'reports', description: 'View sales reports' },
  { key: 'reports.profit', module: 'reports', description: 'View profit and loss reports' },
  { key: 'reports.purchase', module: 'reports', description: 'View purchase reports' },
  { key: 'reports.expense', module: 'reports', description: 'View expense reports' },
  { key: 'reports.gst', module: 'reports', description: 'View GST tax reports' },
  { key: 'reports.payment', module: 'reports', description: 'View payment and settlement reports' },
  { key: 'reports.export', module: 'reports', description: 'Export financial reports' },
  { key: 'audit.view', module: 'reports', description: 'View audit logs' },

  // Settings
  { key: 'settings.view', module: 'settings', description: 'View settings' },
  { key: 'settings.branch', module: 'settings', description: 'Edit branch settings' },
  { key: 'settings.company', module: 'settings', description: 'Manage company settings' },
  { key: 'roles.manage', module: 'settings', description: 'Manage roles and permissions' },

  // HR & Attendance
  { key: 'attendance.view_own', module: 'hr_attendance', description: 'View own attendance history and calendar' },
  { key: 'attendance.mark', module: 'hr_attendance', description: 'Submit daily attendance, check-in, and check-out' },
  { key: 'attendance.view_branch', module: 'hr_attendance', description: 'View branch or warehouse team attendance' },
  { key: 'attendance.approve', module: 'hr_attendance', description: 'Approve pending team attendance submissions' },
  { key: 'attendance.reject', module: 'hr_attendance', description: 'Reject team attendance submissions with reason' },
  { key: 'attendance.correct', module: 'hr_attendance', description: 'Correct approved or flagged attendance entries' },
  { key: 'attendance.export', module: 'hr_attendance', description: 'Export attendance reports' },

  // HR & Leaves
  { key: 'leave.apply', module: 'hr_leave', description: 'Apply for leave requests' },
  { key: 'leave.view_own', module: 'hr_leave', description: 'View own leave requests and balances' },
  { key: 'leave.view_branch', module: 'hr_leave', description: 'View branch team leave requests and balances' },
  { key: 'leave.approve', module: 'hr_leave', description: 'Approve team leave requests' },
  { key: 'leave.reject', module: 'hr_leave', description: 'Reject team leave requests' },
  { key: 'leave.manage_balances', module: 'hr_leave', description: 'Adjust employee leave balances' },
  { key: 'leave.manage_policies', module: 'hr_leave', description: 'Configure leave types and allowances' },

  // HR & Salary / Payroll
  { key: 'salary.view_own', module: 'hr_salary', description: 'View own salary structure and salary slips' },
  { key: 'salary.view_employees', module: 'hr_salary', description: 'View salary structures for authorized employees' },
  { key: 'salary.create', module: 'hr_salary', description: 'Create employee salary structures' },
  { key: 'salary.edit', module: 'hr_salary', description: 'Modify employee salary structures' },
  { key: 'salary.manage_advances', module: 'hr_salary', description: 'Create, approve, and track salary advances' },
  { key: 'payroll.generate', module: 'hr_salary', description: 'Generate monthly payroll previews' },
  { key: 'payroll.review', module: 'hr_salary', description: 'Review and submit monthly payroll' },
  { key: 'payroll.approve', module: 'hr_salary', description: 'Finalize and approve company payroll' },
  { key: 'salary.record_payment', module: 'hr_salary', description: 'Record salary and partial salary payouts' },
  { key: 'salary.reports', module: 'hr_salary', description: 'View HR and salary summary reports' },
  { key: 'salary.export', module: 'hr_salary', description: 'Export salary slips and payroll reports' },

  // HR Settings & Policies
  { key: 'hr.manage_holidays', module: 'hr_settings', description: 'Create and manage company or branch holidays' },
  { key: 'hr.manage_weekly_offs', module: 'hr_settings', description: 'Configure branch and warehouse weekly-off rules' },
  { key: 'hr.manage_attendance_policy', module: 'hr_settings', description: 'Configure check-in, grace, overtime & calculation rules' },
  { key: 'hr.manage_salary_components', module: 'hr_settings', description: 'Configure salary earning & deduction components' },
  { key: 'hr.manage_leave_policies', module: 'hr_settings', description: 'Manage company leave policy rules' },

  // Module 13: External Warehouse Dispatch & Manual Receiving
  { key: 'dispatch.external_create', module: 'warehouse_dispatch', description: 'Create manual external dispatches to customers, sites, or dealers' },
  { key: 'dispatch.external_view', module: 'warehouse_dispatch', description: 'View external and manual dispatch records' },
  { key: 'dispatch.external_edit_draft', module: 'warehouse_dispatch', description: 'Edit draft external dispatches' },
  { key: 'dispatch.external_confirm', module: 'warehouse_dispatch', description: 'Confirm manual dispatch and deduct warehouse stock' },
  { key: 'dispatch.receive_manual', module: 'warehouse_dispatch', description: 'Mark manual/external dispatches as received (Owner/Authorized)' },
  { key: 'dispatch.receive_partial', module: 'warehouse_dispatch', description: 'Record partial delivery receipts for manual dispatches' },
  { key: 'dispatch.record_shortage_damage', module: 'warehouse_dispatch', description: 'Record shortage, damage, and POD during manual dispatch receipt' },
  { key: 'dispatch.manage_destinations', module: 'warehouse_dispatch', description: 'Manage reusable external destination address book' },

  // Module 13: Bulk Multi-Product Stock Inward
  { key: 'inward.bulk_create', module: 'stock_inward', description: 'Create multi-product bulk stock inward entries' },
  { key: 'inward.edit_draft', module: 'stock_inward', description: 'Edit draft bulk stock inward transactions' },
  { key: 'inward.confirm', module: 'stock_inward', description: 'Confirm bulk stock inward and commit stock atomically' },
  { key: 'inward.history', module: 'stock_inward', description: 'View stock inward history logs and items' },
  { key: 'inward.export', module: 'stock_inward', description: 'Export bulk stock inward reports' },

  // Module 13: Product Units & Conversion
  { key: 'units.view', module: 'units', description: 'View product units and conversion factors' },
  { key: 'units.create', module: 'units', description: 'Create custom units for products' },
  { key: 'units.edit_conversion', module: 'units', description: 'Edit product unit conversion factors' },
  { key: 'units.manage_product', module: 'units', description: 'Configure purchase, sales, and dispatch units on products' },

  // Module 13: Factory & Manufacturing Management
  { key: 'manufacturing.view_raw_materials', module: 'manufacturing', description: 'View raw materials, semi-finished, and packaging stock' },
  { key: 'manufacturing.raw_purchase', module: 'manufacturing', description: 'Purchase raw materials from suppliers' },
  { key: 'manufacturing.manage_raw_stock', module: 'manufacturing', description: 'Manage raw material stock and reorder alerts' },
  { key: 'manufacturing.bom_create', module: 'manufacturing', description: 'Create Bills of Materials (BOM) recipes' },
  { key: 'manufacturing.bom_edit', module: 'manufacturing', description: 'Edit BOM versions and components' },
  { key: 'manufacturing.order_create', module: 'manufacturing', description: 'Create production orders and calculate shortages' },
  { key: 'manufacturing.order_approve', module: 'manufacturing', description: 'Approve production orders and alternate material issues' },
  { key: 'manufacturing.order_start', module: 'manufacturing', description: 'Start manufacturing production batches' },
  { key: 'manufacturing.consume_materials', module: 'manufacturing', description: 'Record actual raw material consumption, returns & wastage' },
  { key: 'manufacturing.complete_production', module: 'manufacturing', description: 'Record produced quantity, rejection, and quality inspection' },
  { key: 'manufacturing.approve_finished_goods', module: 'manufacturing', description: 'Accept finished goods into sellable warehouse stock' },
  { key: 'manufacturing.manage_charges', module: 'manufacturing', description: 'Add labour, electricity, machine & production overheads' },
  { key: 'manufacturing.view_costs', module: 'manufacturing', description: 'View manufacturing cost breakdown & unit costs' },
  { key: 'manufacturing.view_profit', module: 'manufacturing', description: 'View manufacturing gross profit & cost comparisons' },
  { key: 'manufacturing.export', module: 'manufacturing', description: 'Export manufacturing, BOM & profitability reports' },
  { key: 'manufacturing.settings', module: 'manufacturing', description: 'Configure company manufacturing & costing policies' }
];

export async function seedSystemCatalogue() {
  for (const perm of SYSTEM_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: perm.key },
      update: { module: perm.module, description: perm.description },
      create: perm
    });
  }

  console.log(`Seeded ${SYSTEM_PERMISSIONS.length} system RBAC permission definitions.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedSystemCatalogue()
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
