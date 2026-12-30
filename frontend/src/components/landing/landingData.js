import {
  BarChart3, Boxes, Building2, Calculator, ClipboardCheck, Factory, Layers, Package,
  Receipt, ShoppingCart, Store, Truck, Users, Warehouse
} from 'lucide-react';

export const PRODUCT_MENU_ITEMS = [
  {
    id: 'inventory-management',
    label: 'Inventory Management',
    desc: 'SKU, HSN, barcodes, multi-unit conversion & stock audit logs',
    icon: Package
  },
  {
    id: 'warehouse-management',
    label: 'Warehouse Management',
    desc: 'Stock requests, branch & external dispatches, GRNs & shortages',
    icon: Warehouse
  },
  {
    id: 'purchase-management',
    label: 'Purchase Management',
    desc: 'Bulk inward, supplier history, GST input & debit notes',
    icon: ShoppingCart
  },
  {
    id: 'sales-billing',
    label: 'Sales & Billing',
    desc: 'Fast GST invoicing, A4 PDFs, 58mm/80mm thermal receipts & returns',
    icon: Receipt
  },
  {
    id: 'manufacturing',
    label: 'Manufacturing',
    desc: 'Raw materials, BOMs, production orders, QC & unit costing',
    icon: Factory
  },
  {
    id: 'finance-accounting',
    label: 'Finance & Accounting',
    desc: 'Double-entry vouchers, expenses, cash, GST & Trial Balance',
    icon: Calculator
  },
  {
    id: 'hr-payroll',
    label: 'HR & Payroll',
    desc: 'Attendance approvals, leaves, holidays, salaries & payslips',
    icon: Users
  },
  {
    id: 'business-analytics',
    label: 'Business Analytics',
    desc: 'Branch comparisons, margins, stock valuation & exports',
    icon: BarChart3
  }
];

export const SOLUTIONS_MENU_ITEMS = [
  {
    id: 'solutions-section',
    label: 'Retail Businesses',
    desc: 'Multi-counter GST billing, thermal receipts & branch inventory',
    icon: Store
  },
  {
    id: 'solutions-section',
    label: 'Wholesale Businesses',
    desc: 'Bulk purchases, carton-to-piece units & credit tracking',
    icon: Boxes
  },
  {
    id: 'solutions-section',
    label: 'Distributors',
    desc: 'External customer dispatches, LR/vehicle logs & POD receipts',
    icon: Truck
  },
  {
    id: 'solutions-section',
    label: 'Warehouses',
    desc: 'Central stock hubs, GRN verification & discrepancy tracking',
    icon: Warehouse
  },
  {
    id: 'solutions-section',
    label: 'Manufacturing Companies',
    desc: 'Versioned BOMs, raw consumption, QC & batch profitability',
    icon: Factory
  },
  {
    id: 'solutions-section',
    label: 'Multi-Branch Businesses',
    desc: 'Company-wide visibility with isolated branch operations',
    icon: Building2
  }
];

export const RESOURCES_MENU_ITEMS = [
  { id: 'features-showcase', label: 'Features', desc: 'Explore all 8 connected BillMaster modules', type: 'scroll' },
  { id: 'analytics-section', label: 'Reports & Analytics', desc: 'Executive dashboards, P&L, Excel & PDF exports', type: 'scroll' },
  { id: 'help-center', label: 'Help Center', desc: 'Quick onboarding guide for owners & staff', type: 'modal' },
  { id: 'faqs-section', label: 'FAQs', desc: 'Common questions about BillMaster ERP', type: 'scroll' }
];

export const TRADE_WORKFLOW = [
  { label: 'Supplier', desc: 'Verified supplier profile & GSTIN', icon: Truck },
  { label: 'Purchase', desc: 'Bulk inward or purchase bill', icon: ShoppingCart },
  { label: 'Inventory', desc: 'Base-unit stock & weighted avg cost', icon: Package },
  { label: 'Warehouse', desc: 'Central storage & dispatch hub', icon: Warehouse },
  { label: 'Branch / Customer', desc: 'Internal transfer or external delivery', icon: Building2 },
  { label: 'Sales', desc: 'GST invoice & thermal receipt', icon: Receipt },
  { label: 'Finance & Reports', desc: 'Ledgers, P&L & Excel/PDF exports', icon: BarChart3 }
];

export const MANUFACTURING_WORKFLOW = [
  { label: 'Supplier', desc: 'Raw material & packaging vendor', icon: Truck },
  { label: 'Raw Materials', desc: 'Flour, components & consumables', icon: Boxes },
  { label: 'BOM Recipe', desc: 'Versioned formula & wastage %', icon: Layers },
  { label: 'Production', desc: 'Material issue, labour & utilities', icon: Factory },
  { label: 'Finished Goods', desc: 'Only QC-accepted stock enters', icon: ClipboardCheck },
  { label: 'Warehouse', desc: 'Ready for branch or buyer dispatch', icon: Warehouse },
  { label: 'Customer Sales', desc: 'Direct wholesale or branch retail', icon: Receipt },
  { label: 'Profitability', desc: 'Actual unit cost vs selling margin', icon: BarChart3 }
];

export const BUSINESS_SOLUTIONS = [
  {
    title: 'Retail Businesses',
    description: 'Manage products, fast GST billing, customers, branch stock, and 58mm/80mm thermal receipt printing across every counter.',
    highlights: ['Barcode & SKU counter search', 'A4 & thermal GST invoices', 'Sales returns & credit notes'],
    accent: 'from-teal-500/15 to-emerald-500/5',
    badge: 'POS & Branch Retail'
  },
  {
    title: 'Wholesale Businesses',
    description: 'Manage bulk supplier purchases, carton-to-piece unit conversions, batch numbers, and credit settlements cleanly.',
    highlights: ['Buy in Cartons, sell in Boxes/PCS', 'Bulk multi-product stock inward', 'Supplier & customer balance due'],
    accent: 'from-amber-400/15 to-amber-500/5',
    badge: 'High-Volume Trade'
  },
  {
    title: 'Warehouses & Distributors',
    description: 'Manage centralized stock inward, supplier traceability, branch transfers, manual external dispatches, and delivery POD receipts.',
    highlights: ['Branch & external site dispatch', 'LR, driver & vehicle logs', 'GRN shortage & damage claims'],
    accent: 'from-sky-500/15 to-blue-500/5',
    badge: 'Logistics & Supply'
  },
  {
    title: 'Manufacturing Companies',
    description: 'Manage raw materials, multi-version Bills of Materials, production orders, labour/utility overheads, QC acceptance, and batch cost.',
    highlights: ['BOM shortage validation', 'Only QC-accepted units stocked', 'Finished goods gross profit'],
    accent: 'from-emerald-500/15 to-teal-500/5',
    badge: 'Factory & Production'
  },
  {
    title: 'Multi-Branch Businesses',
    description: 'Run retail branches, regional warehouses, and head-office finance with strict branch isolation and consolidated owner control.',
    highlights: ['Per-branch pricing & stock locks', 'Inter-branch & warehouse transfers', 'Consolidated P&L & analytics'],
    accent: 'from-indigo-500/15 to-slate-500/5',
    badge: 'Enterprise Scale'
  }
];

export const FAQ_ITEMS = [
  {
    q: 'What is BillMaster ERP?',
    a: 'BillMaster is a multi-branch business management and GST accounting ERP built for retail shops, wholesalers, warehouses, distributors, and factories. It unifies inventory, purchasing, warehousing, GST billing, manufacturing, double-entry finance, and HR & payroll inside one database-backed platform.'
  },
  {
    q: 'Can I manage multiple branches?',
    a: 'Yes. Company Owners can create and manage unlimited regular retail branches and centralized warehouse branches. Each location maintains isolated inventory, branch-level selling prices, expenses, and sales histories while rolling up into company-wide owner analytics.'
  },
  {
    q: 'Can I manage warehouses?',
    a: 'Yes. Dedicated Warehouse branches handle supplier purchases, bulk multi-product stock inward, branch stock replenishment requests, inter-branch transfers, in-transit tracking, external dispatches (customers, project sites, dealers), GRN verification, and shortage/damage discrepancies.'
  },
  {
    q: 'Can different employees have different permissions?',
    a: 'Yes. BillMaster includes a custom Roles & Permissions engine with 133 granular permission keys spanning billing, inventory, warehouse operations, external dispatch receiving, manufacturing, expenses, accounting, and HR/payroll. Owners and authorized managers assign scoped access per branch or warehouse.'
  },
  {
    q: 'Can BillMaster manage suppliers and purchases?',
    a: 'Yes. You can maintain supplier directories with GSTIN and state codes, record multi-product supplier purchase bills or bulk stock inward drafts, track supplier-wise product purchase histories, manage credit balances and settlements, and issue purchase debit notes.'
  },
  {
    q: 'Does BillMaster support GST billing?',
    a: 'Yes. BillMaster computes CGST + SGST for intra-state invoices and IGST for inter-state invoices automatically, supports tax-inclusive or tax-exclusive pricing, tracks GST Input/Output ledgers, and generates downloadable A4 PDFs as well as 58mm and 80mm thermal receipts.'
  },
  {
    q: 'Can I manage manufacturing and raw materials?',
    a: 'Yes. When Manufacturing is enabled in Company Settings, BillMaster unlocks Raw Material & Packaging classifications, versioned Bills of Materials (BOM) with wastage %, Production Orders with shortage validation, material issue/return/wastage logs, overhead cost allocation, QC acceptance filtering, and finished-goods profitability reports.'
  },
  {
    q: 'Can I manage staff attendance and salary?',
    a: 'Yes. The integrated HR & Payroll module manages daily staff check-in/out attendance submissions, manager attendance approvals, leave requests and balances, holidays and weekly-off policies, confidential salary structures, salary advances, monthly payroll runs, downloadable salary slips, and payout tracking.'
  },
  {
    q: 'Can I download reports in Excel and PDF?',
    a: 'Yes. Financial P&L statements, warehouse dispatch registers, bulk stock inward histories, product unit conversion matrices, manufacturing profitability reports, and supplier/expense logs support clean Excel (.xlsx), PDF (.pdf), and CSV (.csv) exports.'
  },
  {
    q: 'Can I use BillMaster for different business types?',
    a: 'Yes. In Company Settings, Owners can configure their company for Retail Shops, Wholesale Businesses, Warehouses, Distributors, or Factory & Manufacturing Companies—enabling only the workflows and sidebar modules relevant to how your business operates.'
  }
];
