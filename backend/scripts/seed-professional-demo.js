import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/config/prisma.js';
import { ALL_PRO_PERMISSION_KEYS, generateNextProMemberId, seedDefaultProRoles } from '../src/modules/pro/proPermissions.js';
import { computeClientFinancialAnalytics } from '../src/modules/pro/proFinanceTax.routes.js';
import { encryptSensitive, hashProToken, maskIdentifier } from '../src/utils/proCrypto.js';
import { generateDemoSampleFiles } from './demoSampleFiles.js';

export const DEMO_PASSWORD = process.env.DEMO_PORTAL_PASSWORD || 'Demo@12345';

const FY_DEFS = {
  '2024-25': { startDate: new Date('2024-04-01'), endDate: new Date('2025-03-31'), isCurrent: false },
  '2025-26': { startDate: new Date('2025-04-01'), endDate: new Date('2026-03-31'), isCurrent: true },
  '2026-27': { startDate: new Date('2026-04-01'), endDate: new Date('2027-03-31'), isCurrent: false }
};

const WORKSPACE_DEFS = [
  {
    workspaceCode: 'PRO-DEMO-CA-01',
    accountType: 'CA_FIRM',
    firmName: 'Sharma & Associates Chartered Accountants',
    address: '[DEMO] 504 Maker Chambers V, Nariman Point',
    city: 'Mumbai',
    state: 'Maharashtra',
    pinCode: '400021',
    caMembershipNo: 'DEMO-CA-10421',
    frnNo: 'DEMO-FRN-001W',
    designation: 'Managing Partner',
    practiceType: 'Statutory Audit, GST & Corporate Advisory',
    employees: [
      { employeeId: '1000001', fullName: 'Amit Sharma', email: 'ca.admin@easybooks.demo', mobile: '9000000101', roleKey: 'WORKSPACE_OWNER', designation: 'Managing Partner', department: 'Practice Leadership', isOwner: true, isActive: true },
      { employeeId: '100001', fullName: 'Priya Verma', email: 'senior.ca@easybooks.demo', mobile: '9000000102', roleKey: 'AUDIT_MANAGER', designation: 'Senior Audit Manager', department: 'Statutory Audit', isOwner: false, isActive: true },
      { employeeId: '100002', fullName: 'Rohit Kumar', email: 'accountant1@easybooks.demo', mobile: '9000000103', roleKey: 'AUDIT_EMPLOYEE', designation: 'Audit Executive', department: 'Assurance Team A', isOwner: false, isActive: true },
      { employeeId: '100003', fullName: 'Anjali Singh', email: 'accountant2@easybooks.demo', mobile: '9000000104', roleKey: 'AUDIT_EMPLOYEE', designation: 'Audit Associate', department: 'Assurance Team B', isOwner: false, isActive: true },
      { employeeId: '100004', fullName: 'Karan Malhotra', email: 'reviewer@easybooks.demo', mobile: '9000000105', roleKey: 'EXTERNAL_REVIEWER', designation: 'External Quality Reviewer', department: 'Quality Review', isOwner: false, isActive: true },
      { employeeId: '100009', fullName: 'Suspended Demo Staff', email: 'suspended.staff@easybooks.demo', mobile: '9000000109', roleKey: 'AUDIT_EMPLOYEE', designation: 'Former Associate', department: 'Archive', isOwner: false, isActive: false }
    ]
  },
  {
    workspaceCode: 'PRO-DEMO-DIR-02',
    accountType: 'DIRECTOR_OWNER',
    firmName: 'Horizon Technologies Private Limited',
    address: '[DEMO] 12th Floor Cyber Towers, Hitech City',
    city: 'Hyderabad',
    state: 'Telangana',
    pinCode: '500081',
    cinNo: 'DEMO-CIN-HTPL-2025',
    designation: 'Managing Director',
    businessType: 'Software & Multi-Division Group',
    employees: [
      { employeeId: '1000002', fullName: 'Rahul Mehta', email: 'director@easybooks.demo', mobile: '9000000201', roleKey: 'WORKSPACE_OWNER', designation: 'Managing Director', department: 'Board', isOwner: true, isActive: true },
      { employeeId: '100005', fullName: 'Sneha Kapoor', email: 'finance.manager@easybooks.demo', mobile: '9000000202', roleKey: 'AUDIT_MANAGER', customRoleName: 'Finance Manager', designation: 'Finance Manager', department: 'Corporate Finance', isOwner: false, isActive: true },
      { employeeId: '100006', fullName: 'Vikram Jain', email: 'finance.employee@easybooks.demo', mobile: '9000000203', roleKey: 'AUDIT_EMPLOYEE', designation: 'Finance Executive', department: 'Retail Division Finance', isOwner: false, isActive: true }
    ]
  },
  {
    workspaceCode: 'PRO-DEMO-CON-03',
    accountType: 'VENDOR_CONSULTANT',
    firmName: 'Gupta Financial Consultancy',
    address: '[DEMO] 28 Connaught Arcade',
    city: 'New Delhi',
    state: 'Delhi',
    pinCode: '110001',
    designation: 'Principal Financial Consultant',
    serviceCategory: 'Tax Advisory & SME Bookkeeping',
    businessRegDetails: 'DEMO-CONSULT-REG-03',
    employees: [
      { employeeId: '1000003', fullName: 'Neha Gupta', email: 'consultant@easybooks.demo', mobile: '9000000301', roleKey: 'WORKSPACE_OWNER', designation: 'Principal Consultant', department: 'Advisory', isOwner: true, isActive: true },
      { employeeId: '100007', fullName: 'Pooja Arora', email: 'junior.consultant@easybooks.demo', mobile: '9000000302', roleKey: 'AUDIT_EMPLOYEE', designation: 'Accounts Consultant', department: 'Client Books', isOwner: false, isActive: true }
    ]
  }
];

const CLIENT_DEFS = [
  // Workspace A (5 clients)
  {
    workspaceCode: 'PRO-DEMO-CA-01',
    clientCode: 'DEMO-CL-001',
    companyName: 'Sunrise Retail Private Limited',
    clientType: 'PRIVATE_LIMITED',
    industry: 'Retail',
    city: 'Mumbai',
    state: 'Maharashtra',
    contactPerson: 'Suresh Menon',
    email: 'sunrise.client@easybooks.demo',
    mobile: '9111100001',
    pan: 'DEMOPAN001',
    gstin: '99DEMO00001A1Z0',
    cin: 'DEMO-CIN-SUNRISE',
    fys: ['2024-25', '2025-26', '2026-27'],
    scale: 1.25,
    assignEmails: ['senior.ca@easybooks.demo', 'accountant1@easybooks.demo', 'reviewer@easybooks.demo'],
    portalEmail: 'sunrise.client@easybooks.demo',
    portalLoginId: 'DEMO-SUNRISE-PORTAL',
    portalAllowUpload: true
  },
  {
    workspaceCode: 'PRO-DEMO-CA-01',
    clientCode: 'DEMO-CL-002',
    companyName: 'BlueSky Manufacturing Private Limited',
    clientType: 'PRIVATE_LIMITED',
    industry: 'Manufacturing',
    city: 'Pune',
    state: 'Maharashtra',
    contactPerson: 'Kunal Deshmukh',
    email: 'bluesky.client@easybooks.demo',
    mobile: '9111100002',
    pan: 'DEMOPAN002',
    gstin: '99DEMO00002B1Z0',
    cin: 'DEMO-CIN-BLUESKY',
    fys: ['2024-25', '2025-26'],
    scale: 1.6,
    assignEmails: ['senior.ca@easybooks.demo', 'accountant1@easybooks.demo'],
    portalEmail: 'bluesky.client@easybooks.demo',
    portalLoginId: 'DEMO-BLUESKY-PORTAL',
    portalAllowUpload: false
  },
  {
    workspaceCode: 'PRO-DEMO-CA-01',
    clientCode: 'DEMO-CL-003',
    companyName: 'GreenLeaf Traders',
    clientType: 'PARTNERSHIP',
    industry: 'Wholesale Trading',
    city: 'Ahmedabad',
    state: 'Gujarat',
    contactPerson: 'Mahesh Patel',
    email: 'greenleaf.client@easybooks.demo',
    mobile: '9111100003',
    pan: 'DEMOPAN003',
    gstin: '99DEMO00003C1Z0',
    fys: ['2025-26', '2026-27'],
    scale: 1.0,
    assignEmails: ['senior.ca@easybooks.demo', 'accountant2@easybooks.demo'],
    portalEmail: 'greenleaf.client@easybooks.demo',
    portalLoginId: 'DEMO-GREENLEAF-PORTAL',
    portalAllowUpload: true
  },
  {
    workspaceCode: 'PRO-DEMO-CA-01',
    clientCode: 'DEMO-CL-004',
    companyName: 'Royal Hospitality LLP',
    clientType: 'LLP',
    industry: 'Hospitality',
    city: 'Jaipur',
    state: 'Rajasthan',
    contactPerson: 'Devika Rathore',
    email: 'royal.client@easybooks.demo',
    mobile: '9111100004',
    pan: 'DEMOPAN004',
    gstin: '99DEMO00004D1Z0',
    llpin: 'DEMO-LLPIN-ROYAL',
    fys: ['2025-26'],
    scale: 0.9,
    assignEmails: ['accountant2@easybooks.demo'],
    portalEmail: null
  },
  {
    workspaceCode: 'PRO-DEMO-CA-01',
    clientCode: 'DEMO-CL-005',
    companyName: 'TechNova Solutions Private Limited',
    clientType: 'PRIVATE_LIMITED',
    industry: 'IT Services',
    city: 'Bengaluru',
    state: 'Karnataka',
    contactPerson: 'Arvind Krishnan',
    email: 'technova.client@easybooks.demo',
    mobile: '9111100005',
    pan: 'DEMOPAN005',
    gstin: '99DEMO00005E1Z0',
    cin: 'DEMO-CIN-TECHNOVA',
    fys: ['2024-25', '2025-26', '2026-27'],
    scale: 1.4,
    assignEmails: ['senior.ca@easybooks.demo', 'accountant1@easybooks.demo', 'reviewer@easybooks.demo'],
    portalEmail: null
  },
  // Workspace B (2 clients)
  {
    workspaceCode: 'PRO-DEMO-DIR-02',
    clientCode: 'DEMO-CL-006',
    companyName: 'Horizon Technologies Private Limited',
    clientType: 'PRIVATE_LIMITED',
    industry: 'Software and IT Services',
    city: 'Hyderabad',
    state: 'Telangana',
    contactPerson: 'Rahul Mehta',
    email: 'horizon.client@easybooks.demo',
    mobile: '9111100006',
    pan: 'DEMOPAN006',
    gstin: '99DEMO00006F1Z0',
    cin: 'DEMO-CIN-HORIZON',
    fys: ['2025-26', '2026-27'],
    scale: 1.8,
    assignEmails: ['finance.manager@easybooks.demo'],
    portalEmail: 'horizon.client@easybooks.demo',
    portalLoginId: 'DEMO-HORIZON-PORTAL',
    portalAllowUpload: false
  },
  {
    workspaceCode: 'PRO-DEMO-DIR-02',
    clientCode: 'DEMO-CL-007',
    companyName: 'Horizon Retail Division',
    clientType: 'OTHER',
    industry: 'Retail',
    city: 'Hyderabad',
    state: 'Telangana',
    contactPerson: 'Sneha Kapoor',
    email: 'horizon.retail@easybooks.demo',
    mobile: '9111100007',
    pan: 'DEMOPAN007',
    fys: ['2025-26'],
    scale: 0.85,
    assignEmails: ['finance.manager@easybooks.demo', 'finance.employee@easybooks.demo'],
    portalEmail: null
  },
  // Workspace C (3 clients)
  {
    workspaceCode: 'PRO-DEMO-CON-03',
    clientCode: 'DEMO-CL-008',
    companyName: 'Gupta Electricals',
    clientType: 'PROPRIETORSHIP',
    industry: 'Electrical Trading',
    city: 'New Delhi',
    state: 'Delhi',
    contactPerson: 'Ramesh Gupta',
    email: 'gupta.client@easybooks.demo',
    mobile: '9111100008',
    pan: 'DEMOPAN008',
    gstin: '99DEMO00008H1Z0',
    fys: ['2025-26', '2026-27'],
    scale: 0.75,
    assignEmails: ['junior.consultant@easybooks.demo'],
    portalEmail: 'gupta.client@easybooks.demo',
    portalLoginId: 'DEMO-GUPTA-PORTAL',
    portalAllowUpload: true
  },
  {
    workspaceCode: 'PRO-DEMO-CON-03',
    clientCode: 'DEMO-CL-009',
    companyName: 'CityMart Distributors',
    clientType: 'PARTNERSHIP',
    industry: 'Distribution',
    city: 'Noida',
    state: 'Uttar Pradesh',
    contactPerson: 'Harish Bansal',
    email: 'citymart.client@easybooks.demo',
    mobile: '9111100009',
    pan: 'DEMOPAN009',
    gstin: '99DEMO00009J1Z0',
    fys: ['2025-26'],
    scale: 1.1,
    assignEmails: ['junior.consultant@easybooks.demo'],
    portalEmail: null
  },
  {
    workspaceCode: 'PRO-DEMO-CON-03',
    clientCode: 'DEMO-CL-010',
    companyName: 'Urban Build Projects',
    clientType: 'PRIVATE_LIMITED',
    industry: 'Construction',
    city: 'Gurugram',
    state: 'Haryana',
    contactPerson: 'Vikrant Sood',
    email: 'urbanbuild.client@easybooks.demo',
    mobile: '9111100010',
    pan: 'DEMOPAN010',
    gstin: '99DEMO00010K1Z0',
    cin: 'DEMO-CIN-URBANBUILD',
    fys: ['2025-26'],
    scale: 1.5,
    assignEmails: [], // Unassigned intentionally so Junior Consultant boundary tests can prove 403
    portalEmail: null
  }
];

const CHECKLIST_CATEGORIES_15 = [
  { category: 'Company Documentation', title: 'Verify entity incorporation & statutory master records (DEMO)' },
  { category: 'Bank Reconciliation', title: 'Reconcile main operating bank accounts against ledger' },
  { category: 'Sales Verification', title: 'Trace sample sales invoices to dispatch & collections' },
  { category: 'Purchase Verification', title: 'Verify vendor bills & supporting GRNs' },
  { category: 'Expense Verification', title: 'Vouch rent, utilities, transport & bank charges' },
  { category: 'Fixed Assets', title: 'Verify fixed asset additions & capitalization invoices' },
  { category: 'Inventory', title: 'Review closing stock valuation schedule (DEMO)' },
  { category: 'Receivables', title: 'Confirm debtor ageing & overdue balances' },
  { category: 'Payables', title: 'Review creditor ageing & pending vendor settlements' },
  { category: 'Loans', title: 'Verify term loan schedule & interest expense consistency' },
  { category: 'Payroll', title: 'Reconcile monthly payroll register & payouts' },
  { category: 'GST', title: 'Match GSTR-3B output GST & GSTR-2B input credit (DEMO)' },
  { category: 'TDS', title: 'Verify 194C / 194I / 194J TDS deductions & challans (DEMO)' },
  { category: 'Financial Statements', title: 'Check Trial Balance equilibrium & P&L / BS tie-out' },
  { category: 'Compliance', title: 'Review open statutory notices & compliance deadlines (DEMO)' }
];

function buildBalancedFinancialSeed(workspaceId, clientId, fyId, fyLabel, scale, createdById) {
  const yearStart = Number(fyLabel.slice(0, 4));
  const dateAt = (monthIdx, day) => {
    // monthIdx 0 = April yearStart, 11 = March yearStart+1
    const m = (3 + (monthIdx % 12)) % 12;
    const y = m >= 3 ? yearStart : yearStart + 1;
    const d = Math.min(28, Math.max(1, day));
    return new Date(Date.UTC(y, m, d));
  };

  const rows = [];
  let seq = 1;
  const pushPair = (dt, drItem, crItem, ref) => {
    const amt = Number(drItem.amount);
    rows.push({
      workspaceId,
      clientId,
      financialYearId: fyId,
      entryNo: `FIN-DEMO-${fyLabel}-${String(seq++).padStart(4, '0')}`,
      entryDate: dt,
      entryType: drItem.entryType,
      accountHead: drItem.accountHead,
      counterparty: drItem.counterparty || null,
      invoiceRef: ref || null,
      debitAmount: amt,
      creditAmount: 0,
      taxAmount: Number(drItem.taxAmount || 0),
      description: `[DEMO] ${drItem.desc}`,
      createdById
    });
    rows.push({
      workspaceId,
      clientId,
      financialYearId: fyId,
      entryNo: `FIN-DEMO-${fyLabel}-${String(seq++).padStart(4, '0')}`,
      entryDate: dt,
      entryType: crItem.entryType,
      accountHead: crItem.accountHead,
      counterparty: crItem.counterparty || null,
      invoiceRef: ref || null,
      debitAmount: 0,
      creditAmount: amt,
      taxAmount: Number(crItem.taxAmount || 0),
      description: `[DEMO] ${crItem.desc}`,
      createdById
    });
  };

  // Opening Capital & Term Loan + Inventory (exact Dr=Cr)
  const capAmt = Math.round(1200000 * scale);
  const invAmt = Math.round(350000 * scale);
  const loanAmt = Math.round(500000 * scale);
  pushPair(
    dateAt(0, 1),
    { entryType: 'BANK_TXN', accountHead: 'HDFC Corporate Bank A/c', amount: capAmt, desc: 'Opening Share Capital Deposit' },
    { entryType: 'CAPITAL', accountHead: 'Share Capital & Reserves', amount: capAmt, desc: 'Promoter Capital Contribution' },
    `OPEN-${fyLabel}-CAP`
  );
  pushPair(
    dateAt(0, 2),
    { entryType: 'INVENTORY', accountHead: 'Opening Stock Inventory', amount: invAmt, desc: 'Opening Inventory Valuation' },
    { entryType: 'CAPITAL', accountHead: 'Opening Stock Reserve', amount: invAmt, desc: 'Opening Inventory Reserve' },
    `OPEN-${fyLabel}-INV`
  );
  pushPair(
    dateAt(0, 5),
    { entryType: 'BANK_TXN', accountHead: 'HDFC Corporate Bank A/c', amount: loanAmt, desc: 'Working Capital Term Loan Credit' },
    { entryType: 'LOAN', accountHead: 'Secured Term Loan', amount: loanAmt, desc: 'Bank Term Loan Disbursal' },
    `LOAN-${fyLabel}-01`
  );

  let totalSales = 0;
  let totalOutputGst = 0;
  let totalPurchases = 0;
  let totalInputGst = 0;
  const monthStats = [];

  // 110 Sales entries across 12 months (~9-10 per month)
  for (let i = 0; i < 110; i++) {
    const m = i % 12;
    const day = 3 + ((i * 2) % 24);
    const amt = Math.round((14000 + (i % 7) * 2500) * scale);
    const gst = Number((amt * 0.18).toFixed(2));
    totalSales += amt;
    totalOutputGst += gst;
    const isCredit = i % 4 === 0; // ~28 receivables
    pushPair(
      dateAt(m, day),
      {
        entryType: isCredit ? 'RECEIVABLE' : 'BANK_TXN',
        accountHead: isCredit ? 'Trade Debtors / Receivables' : 'HDFC Corporate Bank A/c',
        counterparty: `Demo Customer ${(i % 15) + 1}`,
        amount: amt,
        desc: `Invoice collection for Sales #SL-${i + 1}`
      },
      {
        entryType: 'SALES_REVENUE',
        accountHead: m % 2 === 0 ? 'Domestic Sales & Services' : 'B2B Contract Revenue',
        counterparty: `Demo Customer ${(i % 15) + 1}`,
        amount: amt,
        taxAmount: gst,
        desc: `Taxable Sales Revenue #SL-${i + 1}`
      },
      `SL-${fyLabel}-${String(i + 1).padStart(3, '0')}`
    );
  }

  // 85 Purchase entries across 12 months
  for (let i = 0; i < 85; i++) {
    const m = i % 12;
    const day = 4 + ((i * 3) % 23);
    const amt = Math.round((9500 + (i % 5) * 1800) * scale);
    const gst = Number((amt * 0.18).toFixed(2));
    totalPurchases += amt;
    totalInputGst += gst;
    const isCredit = i % 3 === 0; // ~29 payables
    pushPair(
      dateAt(m, day),
      {
        entryType: 'PURCHASE',
        accountHead: 'Material & Merchandise Purchases',
        counterparty: `Demo Vendor ${(i % 10) + 1}`,
        amount: amt,
        taxAmount: gst,
        desc: `Supplier Bill #PR-${i + 1}`
      },
      {
        entryType: isCredit ? 'PAYABLE' : 'BANK_TXN',
        accountHead: isCredit ? 'Trade Creditors / Payables' : 'HDFC Corporate Bank A/c',
        counterparty: `Demo Vendor ${(i % 10) + 1}`,
        amount: amt,
        desc: `Vendor obligation / payout #PR-${i + 1}`
      },
      `PR-${fyLabel}-${String(i + 1).padStart(3, '0')}`
    );
  }

  // 60 Expense entries (Salaries, Rent, Electricity, Transport, Bank Charges, Loan Interest)
  const expTemplates = [
    { entryType: 'PAYROLL', head: 'Staff Salaries & Wages', base: 42000 },
    { entryType: 'INDIRECT_EXPENSE', head: 'Office & Commercial Rent', base: 18000 },
    { entryType: 'INDIRECT_EXPENSE', head: 'Electricity & Utilities', base: 5200 },
    { entryType: 'DIRECT_EXPENSE', head: 'Freight & Transportation', base: 6400 },
    { entryType: 'INDIRECT_EXPENSE', head: 'Bank Charges & Processing', base: 1250 },
    { entryType: 'INDIRECT_EXPENSE', head: 'Term Loan Interest', base: 4800 }
  ];
  for (let i = 0; i < 60; i++) {
    const m = i % 12;
    const tpl = expTemplates[i % expTemplates.length];
    const amt = Math.round(tpl.base * scale);
    pushPair(
      dateAt(m, 25),
      { entryType: tpl.entryType, accountHead: tpl.head, amount: amt, desc: `${tpl.head} (Month ${m + 1})` },
      { entryType: 'BANK_TXN', accountHead: 'HDFC Corporate Bank A/c', amount: amt, desc: `Bank payment — ${tpl.head}` },
      `EXP-${fyLabel}-${String(i + 1).padStart(3, '0')}`
    );
  }

  // 10 Fixed Assets entries
  for (let i = 0; i < 10; i++) {
    const amt = Math.round((45000 + i * 5000) * scale);
    pushPair(
      dateAt(i % 10, 12),
      { entryType: 'FIXED_ASSET', accountHead: i % 2 === 0 ? 'IT Hardware & Servers' : 'Office Equipment & Machinery', amount: amt, desc: `Capital Asset #FA-${i + 1}` },
      { entryType: 'BANK_TXN', accountHead: 'HDFC Corporate Bank A/c', amount: amt, desc: `Asset CapEx Payment #FA-${i + 1}` },
      `FA-${fyLabel}-${String(i + 1).padStart(2, '0')}`
    );
  }

  // 20 Journal Adjustment Entries (balanced Dr/Cr)
  for (let i = 0; i < 20; i++) {
    const amt = Math.round((3000 + i * 500) * scale);
    pushPair(
      dateAt(i % 12, 27),
      { entryType: 'JOURNAL_ENTRY', accountHead: 'Audit Accrual & Provision Dr', amount: amt, desc: `Journal Adjustment Dr #JV-${i + 1}` },
      { entryType: 'JOURNAL_ENTRY', accountHead: 'Audit Accrual & Provision Cr', amount: amt, desc: `Journal Adjustment Cr #JV-${i + 1}` },
      `JV-${fyLabel}-${String(i + 1).padStart(2, '0')}`
    );
  }

  // 1 intentional duplicate-looking indirect expense for Risk Scanner demo (paired with Bank so Assets=Liabilities+Equity stays exact!)
  pushPair(
    dateAt(9, 18),
    { entryType: 'INDIRECT_EXPENSE', accountHead: 'Office & Commercial Rent', amount: 20000, desc: 'Manual Review Round Expense Sample A' },
    { entryType: 'BANK_TXN', accountHead: 'HDFC Corporate Bank A/c', amount: 20000, desc: 'Bank debit round amount A' },
    `RISK-DUP-${fyLabel}-A`
  );
  pushPair(
    dateAt(9, 18),
    { entryType: 'INDIRECT_EXPENSE', accountHead: 'Office & Commercial Rent', amount: 20000, desc: 'Manual Review Round Expense Sample B' },
    { entryType: 'BANK_TXN', accountHead: 'HDFC Corporate Bank A/c', amount: 20000, desc: 'Bank debit round amount B' },
    `RISK-DUP-${fyLabel}-B`
  );

  void monthStats;
  return {
    rows,
    totals: {
      totalSales,
      totalOutputGst,
      totalPurchases,
      totalInputGst
    }
  };
}

export async function seedProfessionalDemo() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED_IN_PROD !== 'true') {
    throw new Error('Refusing to seed demo credentials in production environment');
  }

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const wsMap = new Map(); // workspaceCode -> { ws, usersByEmail, rolesByKey }

  // 1. Workspaces, Roles & Team Members (Idempotent)
  for (const wDef of WORKSPACE_DEFS) {
    let ws = await prisma.proWorkspace.findUnique({ where: { workspaceCode: wDef.workspaceCode } });
    if (!ws) {
      ws = await prisma.proWorkspace.create({
        data: {
          workspaceCode: wDef.workspaceCode,
          accountType: wDef.accountType,
          firmName: wDef.firmName,
          address: wDef.address,
          city: wDef.city,
          state: wDef.state,
          country: 'India',
          pinCode: wDef.pinCode,
          caMembershipNo: wDef.caMembershipNo || null,
          frnNo: wDef.frnNo || null,
          designation: wDef.designation || null,
          practiceType: wDef.practiceType || null,
          cinNo: wDef.cinNo || null,
          businessType: wDef.businessType || null,
          serviceCategory: wDef.serviceCategory || null,
          businessRegDetails: wDef.businessRegDetails || null,
          credentialStatus: 'PENDING_REVIEW',
          credentialNotes: 'DEMO WORKSPACE — Synthetic accounts & non-statutory sample data only.',
          reportHeaderNote: `${wDef.firmName} • DEMO REPORT`,
          reportFooterNote: 'DEMO DATA — GENERATED FOR EASYBOOKS PROFESSIONAL TESTING ONLY'
        }
      });
    }

    let roles = await prisma.proRole.findMany({ where: { workspaceId: ws.id } });
    if (!roles.length) {
      await seedDefaultProRoles(prisma, ws.id);
      roles = await prisma.proRole.findMany({ where: { workspaceId: ws.id } });
    }
    const roleMap = new Map(roles.map((r) => [r.roleKey, r]));

    // Ensure Finance Manager custom role exists in Workspace B
    if (wDef.workspaceCode === 'PRO-DEMO-DIR-02' && !roles.find((r) => r.name === 'Finance Manager')) {
      const seniorPerms = roleMap.get('AUDIT_MANAGER')?.permissionKeys || [];
      const customFm = await prisma.proRole.create({
        data: {
          workspaceId: ws.id,
          name: 'Finance Manager',
          roleKey: 'CUSTOM',
          description: 'Custom Finance Manager role with client review, finance, tax & reporting permissions.',
          permissionKeys: seniorPerms,
          isSystem: false
        }
      });
      roles.push(customFm);
    }

    const usersByEmail = new Map();
    let empSeq = await prisma.proUser.count({ where: { workspaceId: ws.id } });

    for (const emp of wDef.employees) {
      const emailNorm = emp.email.toLowerCase();
      let user = await prisma.proUser.findUnique({
        where: { workspaceId_email: { workspaceId: ws.id, email: emailNorm } }
      });

      const targetRole = emp.customRoleName
        ? roles.find((r) => r.name === emp.customRoleName) || roleMap.get(emp.roleKey)
        : roleMap.get(emp.roleKey);

      if (!user) {
        empSeq += 1;
        const memberId = emp.employeeId || await generateNextProMemberId(prisma, emp.isOwner);
        user = await prisma.proUser.create({
          data: {
            workspaceId: ws.id,
            employeeId: memberId,
            fullName: emp.fullName,
            email: emailNorm,
            mobile: emp.mobile,
            passwordHash,
            designation: emp.designation,
            department: emp.department,
            roleId: targetRole?.id || null,
            roleKey: emp.isOwner ? 'WORKSPACE_OWNER' : (targetRole?.roleKey || emp.roleKey),
            permissionKeys: emp.isOwner ? ALL_PRO_PERMISSION_KEYS : (targetRole?.permissionKeys || []),
            isOwner: emp.isOwner,
            isActive: emp.isActive,
            emailVerified: true
          }
        });

        // Create accepted invitation trail for non-owners using supported workflow audit
        if (!emp.isOwner) {
          const ownerUser = Array.from(usersByEmail.values()).find((u) => u.isOwner);
          await prisma.proEmployeeInvitation.create({
            data: {
              workspaceId: ws.id,
              email: emailNorm,
              fullName: emp.fullName,
              mobile: emp.mobile,
              designation: emp.designation,
              department: emp.department,
              roleId: targetRole?.id || null,
              permissionKeys: targetRole?.permissionKeys || [],
              tokenHash: hashProToken(`demo-accepted-${ws.id}-${emailNorm}`),
              status: 'ACCEPTED',
              acceptedAt: new Date(),
              invitedById: ownerUser?.id || user.id,
              expiresAt: new Date(Date.now() + 30 * 86400000)
            }
          });
        }
      }
      usersByEmail.set(emailNorm, user);
    }

    // Pending invitation example in Workspace A for invitation flow testing
    if (wDef.workspaceCode === 'PRO-DEMO-CA-01') {
      const ownerUser = Array.from(usersByEmail.values()).find((u) => u.isOwner);
      const pendingHash = hashProToken('demo-pending-employee-invite-2026');
      const existingInv = await prisma.proEmployeeInvitation.findUnique({ where: { tokenHash: pendingHash } });
      if (!existingInv && ownerUser) {
        await prisma.proEmployeeInvitation.create({
          data: {
            workspaceId: ws.id,
            email: 'pending.associate@easybooks.demo',
            fullName: 'Pending Demo Associate',
            mobile: '9000000199',
            designation: 'Audit Trainee',
            department: 'Assurance',
            roleId: roleMap.get('AUDIT_EMPLOYEE')?.id,
            permissionKeys: roleMap.get('AUDIT_EMPLOYEE')?.permissionKeys || [],
            tokenHash: pendingHash,
            status: 'PENDING',
            invitedById: ownerUser.id,
            expiresAt: new Date(Date.now() + 14 * 86400000)
          }
        });
      }
    }

    // Workspace Audit Templates (2 per workspace if empty)
    const tplCount = await prisma.proAuditTemplate.count({ where: { workspaceId: ws.id } });
    if (tplCount === 0) {
      const ownerUser = Array.from(usersByEmail.values()).find((u) => u.isOwner);
      await prisma.proAuditTemplate.createMany({
        data: [
          {
            workspaceId: ws.id,
            name: 'Statutory Financial Audit Master Template (DEMO)',
            auditType: 'STATUTORY_AUDIT',
            description: 'Comprehensive 15-category checklist for annual financial audits.',
            checklistItemsJson: CHECKLIST_CATEGORIES_15,
            createdById: ownerUser.id
          },
          {
            workspaceId: ws.id,
            name: 'GST & TDS Compliance Verification Template (DEMO)',
            auditType: 'GST_AUDIT',
            description: 'Output tax, GSTR-2B ITC & TDS 26Q section tie-out.',
            checklistItemsJson: CHECKLIST_CATEGORIES_15.filter((c) => ['GST', 'TDS', 'Sales Verification', 'Purchase Verification', 'Compliance'].includes(c.category)),
            createdById: ownerUser.id
          }
        ]
      });
    }

    wsMap.set(wDef.workspaceCode, { ws, usersByEmail, roleMap });
  }

  // 2. Clients, Folders, Financials, Bank Recon, Tax, Audits, Reports, Portal & Fees (Idempotent per clientCode)
  const ENGAGEMENT_MODES = [
    { auditType: 'STATUTORY_AUDIT', status: 'PUBLISHED', riskLevel: 'LOW' },
    { auditType: 'INTERNAL_AUDIT', status: 'FINALIZED', riskLevel: 'MEDIUM' },
    { auditType: 'TAX_AUDIT', status: 'APPROVED', riskLevel: 'MEDIUM' },
    { auditType: 'GST_AUDIT', status: 'REPORT_PREPARED', riskLevel: 'HIGH' },
    { auditType: 'STOCK_AUDIT', status: 'UNDER_REVIEW', riskLevel: 'HIGH' },
    { auditType: 'BANK_AUDIT', status: 'QUERY_RAISED', riskLevel: 'MEDIUM' },
    { auditType: 'FINANCIAL_REVIEW', status: 'REWORK_REQUIRED', riskLevel: 'MEDIUM' },
    { auditType: 'COMPLIANCE_REVIEW', status: 'IN_PROGRESS', riskLevel: 'LOW' },
    { auditType: 'DUE_DILIGENCE', status: 'DOCUMENTS_REQUESTED', riskLevel: 'HIGH' },
    { auditType: 'CONCURRENT_AUDIT', status: 'PLANNING', riskLevel: 'LOW' },
    { auditType: 'MANAGEMENT_AUDIT', status: 'DRAFT', riskLevel: 'LOW' },
    { auditType: 'SPECIAL_AUDIT', status: 'CLOSED', riskLevel: 'MEDIUM' }
  ];

  let engGlobalIdx = 0;
  let repGlobalIdx = 0;
  let feeGlobalIdx = 0;
  let qryGlobalIdx = 0;

  for (let cIdx = 0; cIdx < CLIENT_DEFS.length; cIdx++) {
    const cDef = CLIENT_DEFS[cIdx];
    const { ws, usersByEmail } = wsMap.get(cDef.workspaceCode);
    const ownerUser = Array.from(usersByEmail.values()).find((u) => u.isOwner);

    let client = await prisma.proClient.findUnique({
      where: { workspaceId_clientCode: { workspaceId: ws.id, clientCode: cDef.clientCode } },
      include: { financialYears: true }
    });

    if (client) {
      // Already seeded client; skip duplication for strict idempotency
      continue;
    }

    client = await prisma.proClient.create({
      data: {
        workspaceId: ws.id,
        clientCode: cDef.clientCode,
        companyName: cDef.companyName,
        clientType: cDef.clientType,
        industry: cDef.industry,
        city: cDef.city,
        state: cDef.state,
        country: 'India',
        registeredAddress: `[DEMO] Industrial / Commercial Plaza, ${cDef.city}`,
        contactPerson: cDef.contactPerson,
        email: cDef.email,
        mobile: cDef.mobile,
        panEnc: encryptSensitive(cDef.pan),
        panMasked: maskIdentifier(cDef.pan),
        gstinEnc: encryptSensitive(cDef.gstin),
        gstinMasked: maskIdentifier(cDef.gstin),
        cinEnc: encryptSensitive(cDef.cin),
        llpinEnc: encryptSensitive(cDef.llpin),
        accountingMethod: 'ACCRUAL',
        currency: 'INR',
        openingBalance: 100000,
        bankAccountsJson: [{ bankName: 'HDFC Corporate Bank (DEMO)', accountLast4: '4821', ifsc: 'DEMO0004821' }],
        gstRegistered: Boolean(cDef.gstin),
        tdsApplicable: true,
        taxAuditApplicable: true,
        statutoryCategories: ['GST', 'TDS', 'Income Tax', 'ROC'],
        defaultFyLabel: '2025-26',
        createdById: ownerUser.id
      }
    });

    // Financial Years
    const fyRecords = [];
    for (const fyLabel of cDef.fys) {
      const def = FY_DEFS[fyLabel];
      const fy = await prisma.proClientFinancialYear.create({
        data: {
          workspaceId: ws.id,
          clientId: client.id,
          label: fyLabel,
          startDate: def.startDate,
          endDate: def.endDate,
          isCurrent: def.isCurrent
        }
      });
      fyRecords.push(fy);
    }
    const currentFy = fyRecords.find((f) => f.isCurrent) || fyRecords[0];

    // Nested Folder Tree matching Section 6
    const createFolder = (name, parentId = null, financialYearId = null, isSystem = true) =>
      prisma.proClientFolder.create({
        data: {
          workspaceId: ws.id,
          clientId: client.id,
          parentId,
          financialYearId,
          name,
          isSystem,
          createdById: ownerUser.id
        }
      });

    await createFolder('Company Profile');
    const regFolder = await createFolder('Registration Documents');
    const fyFoldersMap = new Map();
    for (const fy of fyRecords) {
      const fyRoot = await createFolder(`Financial Year ${fy.label}`, null, fy.id);
      const subNames = [
        'Sales', 'Purchases', 'Expenses', 'Bank Statements',
        'GST', 'TDS', 'Financial Statements', 'Audit Working Papers', 'Final Reports'
      ];
      const subMap = {};
      for (const sn of subNames) {
        const sub = await createFolder(sn, fyRoot.id, fy.id);
        subMap[sn] = sub;
      }
      fyFoldersMap.set(fy.id, { fyRoot, subMap });
    }
    const legalRoot = await createFolder('Legal Documents');
    const agreementsFolder = await createFolder('Agreements', legalRoot.id);
    await createFolder('Notices', legalRoot.id);
    await createFolder('Correspondence', legalRoot.id);
    await createFolder('Custom Folders', null, null, false);

    // Team Assignments
    for (const email of cDef.assignEmails) {
      const emp = usersByEmail.get(email.toLowerCase());
      if (!emp) continue;
      const isReviewer = emp.roleKey === 'EXTERNAL_REVIEWER';
      const isManager = emp.roleKey === 'AUDIT_MANAGER';
      await prisma.proClientAssignment.create({
        data: {
          workspaceId: ws.id,
          clientId: client.id,
          userId: emp.id,
          responsibility: isReviewer ? 'Independent Quality Reviewer' : isManager ? 'Engagement Manager' : 'Audit & Accounting Execution',
          canViewFinancials: true,
          canEditFinancials: !isReviewer,
          canManageDocs: !isReviewer,
          canManageAudit: true,
          canReview: isManager || isReviewer,
          canPublish: false,
          assignedById: ownerUser.id
        }
      });
    }

    // Generate Real Vault Sample Files & DB Document Records + Multi-Version Example
    const sampleFiles = await generateDemoSampleFiles(ws.id, cDef.clientCode, cDef.companyName);
    const activeSubMap = fyFoldersMap.get(currentFy.id).subMap;
    const keyToFolder = {
      sales_invoice: activeSubMap['Sales'].id,
      purchase_invoice: activeSubMap['Purchases'].id,
      bank_statement: activeSubMap['Bank Statements'].id,
      expense_receipt: activeSubMap['Expenses'].id,
      incorporation_sample: regFolder.id,
      agreement_sample: agreementsFolder.id,
      working_paper_sample: activeSubMap['Audit Working Papers'].id,
      mgmt_letter_sample: activeSubMap['Final Reports'].id,
      gst_tds_xlsx: activeSubMap['GST'].id,
      ledger_csv: activeSubMap['Financial Statements'].id
    };

    const createdDocMap = {};
    for (const sf of sampleFiles) {
      const doc = await prisma.proClientDocument.create({
        data: {
          workspaceId: ws.id,
          clientId: client.id,
          financialYearId: ['incorporation_sample', 'agreement_sample'].includes(sf.key) ? null : currentFy.id,
          folderId: keyToFolder[sf.key] || null,
          title: sf.title,
          fileName: sf.fileName,
          originalName: sf.originalName,
          mimeType: sf.mimeType,
          fileSize: sf.fileSize,
          storageKey: sf.storageKey,
          category: sf.category,
          tags: ['DEMO', cDef.industry],
          sharedWithClient: sf.sharedWithClient,
          isRestricted: sf.isRestricted,
          versionNumber: sf.key === 'bank_statement' ? 2 : 1,
          uploadedById: ownerUser.id,
          uploadedByName: ownerUser.fullName
        }
      });
      await prisma.proDocumentVersion.create({
        data: {
          documentId: doc.id,
          versionNumber: 1,
          fileName: sf.originalName,
          mimeType: sf.mimeType,
          fileSize: sf.fileSize,
          storageKey: sf.storageKey,
          uploadedByName: ownerUser.fullName,
          changeNote: 'Initial DEMO vault upload'
        }
      });
      if (sf.key === 'bank_statement') {
        await prisma.proDocumentVersion.create({
          data: {
            documentId: doc.id,
            versionNumber: 2,
            fileName: sf.originalName,
            mimeType: sf.mimeType,
            fileSize: sf.fileSize,
            storageKey: sf.storageKey,
            uploadedByName: ownerUser.fullName,
            changeNote: 'Re-uploaded verified full-year bank extract'
          }
        });
      }
      createdDocMap[sf.key] = doc;
    }

    // Balanced Interconnected Financials across each client's FYs
    const fySummaryMap = new Map();
    for (const fy of fyRecords) {
      const scaleFactor = fy.isCurrent ? cDef.scale : cDef.scale * 0.85;
      const finData = buildBalancedFinancialSeed(ws.id, client.id, fy.id, fy.label, scaleFactor, ownerUser.id);
      await prisma.proFinancialRecord.createMany({ data: finData.rows });
      fySummaryMap.set(fy.id, finData);

      // Bank Transactions (35 per client current FY, 12 for historical FYs) for recon testing
      const bankCount = fy.isCurrent ? 35 : 12;
      const sampleRecords = await prisma.proFinancialRecord.findMany({
        where: { clientId: client.id, financialYearId: fy.id, entryType: 'BANK_TXN' },
        take: bankCount,
        orderBy: { entryDate: 'asc' }
      });
      const bankRows = [];
      for (let bIdx = 0; bIdx < sampleRecords.length; bIdx++) {
        const sr = sampleRecords[bIdx];
        let matchStatus = 'RECONCILED';
        let matchedRecordId = sr.id;
        let amtDr = Number(sr.creditAmount); // Bank credit vs book debit and vice versa
        let amtCr = Number(sr.debitAmount);
        let desc = `${sr.description}`;
        let note = 'Matched exact book ref';

        if (bIdx % 7 === 1) {
          matchStatus = 'UNMATCHED';
          matchedRecordId = null;
          amtCr = amtCr ? amtCr + 125 : 0; // intentional amount discrepancy
          note = 'Amount mismatch requires review';
        } else if (bIdx % 7 === 2) {
          matchStatus = 'SUGGESTED';
          matchedRecordId = sr.id;
          note = 'Auto-suggested date/amount candidate';
        } else if (bIdx === 10) {
          matchStatus = 'DUPLICATE_FLAG';
          matchedRecordId = null;
          desc = `POSSIBLE DUPLICATE: ${sr.description}`;
          note = 'Duplicate-looking statement debit';
        }

        bankRows.push({
          workspaceId: ws.id,
          clientId: client.id,
          financialYearId: fy.id,
          bankName: 'HDFC Corporate Bank (DEMO)',
          accountLast4: '4821',
          txnDate: bIdx % 7 === 2 ? new Date(sr.entryDate.getTime() + 2 * 86400000) : sr.entryDate,
          description: desc,
          referenceNo: sr.invoiceRef || `UTR-DEMO-${bIdx + 1}`,
          debitAmount: amtDr,
          creditAmount: amtCr,
          matchStatus,
          matchedRecordId,
          reconcileNote: note,
          reconciledById: matchStatus === 'RECONCILED' ? ownerUser.id : null,
          reconciledAt: matchStatus === 'RECONCILED' ? new Date() : null
        });
      }
      await prisma.proBankTransaction.createMany({ data: bankRows });

      // Mathematically Consistent GST & TDS Tax Records (DEMO / NOT FOR FILING)
      const gstOut = Number(finData.totals.totalOutputGst.toFixed(2));
      const gstIn = Number(finData.totals.totalInputGst.toFixed(2));
      await prisma.proTaxRecord.createMany({
        data: [
          {
            workspaceId: ws.id,
            clientId: client.id,
            financialYearId: fy.id,
            taxCategory: 'GST',
            periodLabel: `FY ${fy.label} Summary (DEMO / NOT FOR FILING)`,
            sectionOrReturn: 'GSTR-3B Annual Consolidation (DEMO)',
            taxableAmount: finData.totals.totalSales,
            taxAmount: gstOut,
            itcClaimed: gstIn,
            challanOrRef: `DEMO-GST-CHLN-${cDef.clientCode}`,
            dueDate: new Date('2026-04-20'),
            status: fy.isCurrent ? 'RECONCILED' : 'COMPLETED',
            notes: 'DEMO / NOT FOR FILING — Computed directly from seeded sales & purchase tax totals.',
            evidenceDocId: createdDocMap.gst_tds_xlsx?.id || null,
            createdById: ownerUser.id
          },
          {
            workspaceId: ws.id,
            clientId: client.id,
            financialYearId: fy.id,
            taxCategory: 'TDS',
            periodLabel: `Q3-Q4 FY ${fy.label} (DEMO / NOT FOR FILING)`,
            sectionOrReturn: '194J / 194I / 194C (DEMO)',
            taxableAmount: Math.round(180000 * cDef.scale),
            taxAmount: Math.round(18000 * cDef.scale),
            itcClaimed: 0,
            challanOrRef: `DEMO-TDS-CHLN-${cDef.clientCode}`,
            dueDate: new Date('2026-05-07'),
            status: fy.isCurrent ? 'PENDING' : 'COMPLETED',
            notes: 'DEMO / NOT FOR FILING — Synthetic TDS deduction & deposit register.',
            createdById: ownerUser.id
          }
        ]
      });
    }

    // Audit Engagements (2 on first 6 clients, 1 on remaining 4 = 16 engagements covering ALL 12 stages!)
    const engagementsForClient = cIdx < 6 ? 2 : 1;
    let primaryEngagement = null;
    for (let eIdx = 0; eIdx < engagementsForClient; eIdx++) {
      const mode = ENGAGEMENT_MODES[engGlobalIdx % ENGAGEMENT_MODES.length];
      engGlobalIdx += 1;
      const eng = await prisma.proAuditEngagement.create({
        data: {
          workspaceId: ws.id,
          clientId: client.id,
          financialYearId: currentFy.id,
          engagementNo: `AUD-DEMO-${String(engGlobalIdx).padStart(4, '0')}`,
          name: `${cDef.companyName} — ${mode.auditType.replace(/_/g, ' ')} FY ${currentFy.label}`,
          auditType: mode.auditType,
          status: mode.status,
          riskLevel: mode.riskLevel,
          auditPeriod: `FY ${currentFy.label}`,
          auditScope: '[DEMO] Ledger vouching, bank reconciliation, GST/TDS tie-out & financial review.',
          managerUserId: ownerUser.id,
          teamUserIds: cDef.assignEmails.map((em) => usersByEmail.get(em.toLowerCase())?.id).filter(Boolean),
          startDate: new Date('2026-01-05'),
          targetDate: new Date('2026-06-30'),
          approvedById: ['APPROVED', 'REPORT_PREPARED', 'FINALIZED', 'PUBLISHED', 'CLOSED'].includes(mode.status) ? ownerUser.id : null,
          approvedAt: ['APPROVED', 'REPORT_PREPARED', 'FINALIZED', 'PUBLISHED', 'CLOSED'].includes(mode.status) ? new Date() : null,
          publishedAt: mode.status === 'PUBLISHED' ? new Date() : null,
          createdById: ownerUser.id
        }
      });
      if (!primaryEngagement) primaryEngagement = eng;

      // Full 15-category Audit Checklist per primary engagement (or subset on secondary)
      const checklistCats = eIdx === 0 ? CHECKLIST_CATEGORIES_15 : CHECKLIST_CATEGORIES_15.slice(0, 6);
      const cl = await prisma.proAuditChecklist.create({
        data: {
          workspaceId: ws.id,
          engagementId: eng.id,
          clientId: client.id,
          title: `${mode.auditType.replace(/_/g, ' ')} Checklist`,
          category: 'Comprehensive Audit Procedures',
          assignedUserId: ownerUser.id
        }
      });
      const statuses = ['COMPLETED', 'COMPLETED', 'IN_PROGRESS', 'PENDING', 'FLAGGED'];
      for (let i = 0; i < checklistCats.length; i++) {
        const st = statuses[(i + engGlobalIdx) % statuses.length];
        await prisma.proAuditChecklistItem.create({
          data: {
            checklistId: cl.id,
            title: checklistCats[i].title,
            category: checklistCats[i].category,
            status: st,
            evidenceDocId: createdDocMap.bank_statement?.id || null,
            signedOffById: st === 'COMPLETED' ? ownerUser.id : null,
            signedOffAt: st === 'COMPLETED' ? new Date() : null,
            sortOrder: i + 1
          }
        });
      }

      // Observations (2 per engagement)
      await prisma.proAuditObservation.createMany({
        data: [
          {
            workspaceId: ws.id,
            engagementId: eng.id,
            clientId: client.id,
            title: 'Duplicate-looking rent voucher requires confirmation',
            severity: 'MEDIUM',
            area: 'Expense Controls',
            description: 'Two equal round-amount expense entries of Rs. 20,000 observed on same date.',
            recommendation: 'Enforce unique vendor invoice ref validation in booking workflow.',
            status: mode.status === 'PUBLISHED' ? 'PUBLISHED' : 'OPEN',
            sharedWithClient: mode.status === 'PUBLISHED',
            createdById: ownerUser.id
          },
          {
            workspaceId: ws.id,
            engagementId: eng.id,
            clientId: client.id,
            title: 'Unmatched bank statement clearing differences',
            severity: 'HIGH',
            area: 'Bank Reconciliation',
            description: 'Minor bank clearing variance flagged during FY reconciliation.',
            recommendation: 'Obtain signed vendor credit notes and update bank mapping.',
            status: 'IN_REVIEW',
            sharedWithClient: false,
            createdById: ownerUser.id
          }
        ]
      });
    }

    // Working Papers WP-001 through WP-005 per client
    const wpTitles = [
      ['WP-001', 'Cash & Bank Reconciliation Schedule', 'HDFC Corporate Bank A/c', 'PREPARED'],
      ['WP-002', 'Sales Cut-Off & Revenue Testing', 'Domestic Sales & Services', 'UNDER_REVIEW'],
      ['WP-003', 'Purchase Vouching & ITC Eligibility', 'Material & Merchandise Purchases', 'REVIEWED'],
      ['WP-004', 'Fixed Asset Additions & Capitalization', 'IT Hardware & Servers', 'APPROVED'],
      ['WP-005', 'Payroll & Statutory TDS Reconciliation', 'Staff Salaries & Wages', 'APPROVED']
    ];
    for (const [refNo, title, ledger, wpStatus] of wpTitles) {
      await prisma.proWorkingPaper.create({
        data: {
          workspaceId: ws.id,
          engagementId: primaryEngagement.id,
          clientId: client.id,
          financialYearId: currentFy.id,
          refNo,
          title,
          description: `[DEMO] Audit working paper verifying ${ledger}.`,
          linkedLedger: ledger,
          linkedDocId: createdDocMap.working_paper_sample?.id || null,
          calculationsText: 'Sample verified with 100% mathematical tie-out to General Ledger.',
          status: wpStatus,
          preparedById: ownerUser.id,
          reviewedById: ['REVIEWED', 'APPROVED'].includes(wpStatus) ? ownerUser.id : null,
          reviewedAt: ['REVIEWED', 'APPROVED'].includes(wpStatus) ? new Date() : null
        }
      });
    }

    // Audit Queries across all statuses
    const querySpecs = [
      ['Missing purchase invoice for vendor PR-004', 'INVOICE', 'WAITING_FOR_CLIENT', true, 'HIGH'],
      ['Bank transaction clearing variance Rs. 125', 'BANK', 'RESPONSE_RECEIVED', true, 'MEDIUM'],
      ['GST 2B input credit difference on Q3 purchase', 'GST', 'OPEN', false, 'HIGH'],
      ['Unexplained round expense Rs. 20,000 confirmation', 'EXPENSE', 'RESOLVED', true, 'LOW']
    ];
    for (const [subj, _tag, qStat, shared, prio] of querySpecs) {
      qryGlobalIdx += 1;
      await prisma.proAuditQuery.create({
        data: {
          workspaceId: ws.id,
          engagementId: primaryEngagement.id,
          clientId: client.id,
          financialYearId: currentFy.id,
          queryNo: `QRY-DEMO-${String(qryGlobalIdx).padStart(4, '0')}`,
          subject: subj,
          description: `[DEMO] Auditor clarification request regarding: ${subj}.`,
          priority: prio,
          dueDate: new Date('2026-05-15'),
          status: qStat,
          sharedWithClient: shared,
          commentsJson: qStat === 'RESPONSE_RECEIVED'
            ? [{ id: 'c1', authorName: cDef.contactPerson, authorRole: 'Client Viewer', text: 'Supporting bank advice uploaded for verification.', createdAt: new Date().toISOString() }]
            : [],
          createdById: ownerUser.id
        }
      });
    }

    // Document Requests
    await prisma.proDocumentRequest.createMany({
      data: [
        {
          workspaceId: ws.id,
          clientId: client.id,
          financialYearId: currentFy.id,
          title: 'FY 2025-26 Bank Statement & Sales Register (DEMO)',
          description: 'Please upload complete PDF bank statement and sales summary.',
          itemsJson: [
            { id: 'item-1', label: 'Bank Statement Full Year', category: 'BANK_STATEMENT', status: 'RECEIVED', docId: createdDocMap.bank_statement?.id || null },
            { id: 'item-2', label: 'Sales Register Excel', category: 'GST_RETURN', status: 'RECEIVED', docId: createdDocMap.gst_tds_xlsx?.id || null }
          ],
          dueDate: new Date('2026-03-31'),
          status: 'COMPLETED',
          allowClientUpload: Boolean(cDef.portalAllowUpload),
          createdById: ownerUser.id
        },
        {
          workspaceId: ws.id,
          clientId: client.id,
          financialYearId: currentFy.id,
          title: 'Q4 TDS Challans & Payroll Sheet (DEMO)',
          description: 'Awaiting signed payroll breakup and TDS 26Q challans.',
          itemsJson: [
            { id: 'item-3', label: 'TDS 26Q Challans', category: 'TDS_DOCUMENT', status: 'PENDING', docId: null },
            { id: 'item-4', label: 'Payroll Register Q4', category: 'OTHER', status: 'PENDING', docId: null }
          ],
          dueDate: new Date(Date.now() + 7 * 86400000),
          status: 'PENDING',
          allowClientUpload: Boolean(cDef.portalAllowUpload),
          createdById: ownerUser.id
        }
      ]
    });

    // Compliance Calendar Deadlines (explicitly labeled DEMO dates)
    await prisma.proComplianceTask.createMany({
      data: [
        {
          workspaceId: ws.id,
          clientId: client.id,
          financialYearId: currentFy.id,
          title: '[DEMO] GSTR-3B Monthly Reconciliation Review',
          category: 'GST',
          dueDate: new Date(Date.now() + 5 * 86400000),
          status: 'UPCOMING',
          notes: 'DEMO deadline — configurable in Compliance Calendar.',
          createdById: ownerUser.id
        },
        {
          workspaceId: ws.id,
          clientId: client.id,
          financialYearId: currentFy.id,
          title: '[DEMO] Quarterly TDS 26Q Working Tie-Out',
          category: 'TDS',
          dueDate: new Date(Date.now() - 4 * 86400000),
          status: 'OVERDUE',
          notes: 'DEMO overdue task for testing deadline alerts.',
          createdById: ownerUser.id
        },
        {
          workspaceId: ws.id,
          clientId: client.id,
          financialYearId: currentFy.id,
          title: '[DEMO] Advance Tax Workings Sign-Off',
          category: 'INCOME_TAX',
          dueDate: new Date('2026-03-15'),
          status: 'COMPLETED',
          createdById: ownerUser.id
        }
      ]
    });

    // Generate Published & Draft Reports computed directly from stored records
    const clientRecords = await prisma.proFinancialRecord.findMany({ where: { clientId: client.id, financialYearId: currentFy.id } });
    const clientBankTxns = await prisma.proBankTransaction.findMany({ where: { clientId: client.id, financialYearId: currentFy.id } });
    const analytics = computeClientFinancialAnalytics(clientRecords, clientBankTxns);
    const fmt = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const reportBlueprints = [
      {
        reportType: 'PNL',
        title: `[DEMO] Profit & Loss Statement FY ${currentFy.label}`,
        status: 'PUBLISHED',
        shared: true,
        sections: [{
          heading: 'Income Statement / Profit & Loss (DEMO)',
          rows: [
            { label: 'Total Sales / Revenue', value: fmt(analytics.incomeStatement.totalRevenue) },
            { label: 'Direct Expenses & Purchases', value: fmt(analytics.incomeStatement.directExpenses) },
            { label: 'Gross Profit', value: fmt(analytics.incomeStatement.grossProfit) },
            { label: 'Indirect & Operating Expenses', value: fmt(analytics.incomeStatement.indirectExpenses) },
            { label: 'Net Profit / (Loss)', value: fmt(analytics.incomeStatement.netProfit) }
          ]
        }]
      },
      {
        reportType: 'BALANCE_SHEET',
        title: `[DEMO] Balance Sheet Summary FY ${currentFy.label}`,
        status: 'PUBLISHED',
        shared: true,
        sections: [
          {
            heading: 'Assets (DEMO)',
            rows: [
              { label: 'Fixed Assets', value: fmt(analytics.balanceSheet.fixedAssets) },
              { label: 'Current Assets', value: fmt(analytics.balanceSheet.currentAssets) },
              { label: 'Total Assets', value: fmt(analytics.balanceSheet.totalAssets) }
            ]
          },
          {
            heading: 'Liabilities & Equity (DEMO)',
            rows: [
              { label: 'Trade Payables', value: fmt(analytics.balanceSheet.payables) },
              { label: 'Loans & Liabilities', value: fmt(analytics.balanceSheet.loansLiabilities) },
              { label: 'Capital / Owner Equity', value: fmt(analytics.balanceSheet.capital) },
              { label: 'Retained Earnings / Net Profit', value: fmt(analytics.balanceSheet.retainedEarnings) },
              { label: 'Total Liabilities & Equity', value: fmt(analytics.balanceSheet.totalLiabilities + analytics.balanceSheet.totalEquity) }
            ]
          }
        ]
      },
      {
        reportType: 'AUDIT_SUMMARY',
        title: `[DEMO] Audit Review & Observations Summary FY ${currentFy.label}`,
        status: 'DRAFT',
        shared: false,
        sections: [{
          heading: 'Internal Audit Review Draft (DEMO)',
          rows: [
            { label: 'Entries Audited', value: String(clientRecords.length) },
            { label: 'Net Profit', value: fmt(analytics.incomeStatement.netProfit) },
            { label: 'Bank Reconciliation', value: `${analytics.ratios.reconciledBankCount}/${analytics.ratios.totalBankCount}` }
          ]
        }]
      }
    ];

    const publishedIds = [];
    for (const rb of reportBlueprints) {
      repGlobalIdx += 1;
      const reportNo = `RPT-DEMO-${String(repGlobalIdx).padStart(4, '0')}`;
      const payloadJson = { generatedAt: new Date().toISOString(), sections: rb.sections, snapshotTotals: analytics.incomeStatement };
      const rep = await prisma.proFinancialReport.create({
        data: {
          workspaceId: ws.id,
          clientId: client.id,
          financialYearId: currentFy.id,
          engagementId: primaryEngagement.id,
          reportNo,
          reportType: rb.reportType,
          title: rb.title,
          status: rb.status,
          sharedWithClient: rb.shared,
          preparedByName: ownerUser.fullName,
          reviewedByName: rb.status === 'PUBLISHED' ? ownerUser.fullName : null,
          publishedAt: rb.status === 'PUBLISHED' ? new Date() : null,
          confidentialLabel: 'DEMO DATA — NOT A STATUTORY FILING',
          payloadJson,
          createdById: ownerUser.id
        }
      });
      await prisma.proReportVersion.create({
        data: {
          reportId: rep.id,
          versionNumber: 1,
          status: rb.status,
          payloadJson,
          changedByName: ownerUser.fullName,
          changeNote: 'Seeded from verified double-entry demo books'
        }
      });
      if (rb.shared) publishedIds.push(rep.id);
    }

    // Read-Only Client Portal Access for the 5 designated clients
    if (cDef.portalEmail) {
      const publicFolderIds = [
        activeSubMap['Sales'].id,
        activeSubMap['Purchases'].id,
        activeSubMap['Bank Statements'].id,
        activeSubMap['GST'].id,
        activeSubMap['Final Reports'].id
      ];
      await prisma.proClientPortalAccess.create({
        data: {
          workspaceId: ws.id,
          clientId: client.id,
          loginId: cDef.portalLoginId,
          email: cDef.portalEmail.toLowerCase(),
          contactName: cDef.contactPerson,
          passwordHash,
          isEnabled: true,
          allowClientUpload: cDef.portalAllowUpload,
          visibleFolderIds: publicFolderIds,
          visibleReportIds: publishedIds,
          visibleFyIds: fyRecords.map((f) => f.id),
          createdById: ownerUser.id
        }
      });

      // Add a Revoked Portal Access & Expired Invite on Sunrise Retail (client 1) for automated security tests
      if (cDef.clientCode === 'DEMO-CL-001') {
        await prisma.proClientPortalAccess.create({
          data: {
            workspaceId: ws.id,
            clientId: client.id,
            loginId: 'DEMO-SUNRISE-REVOKED',
            email: 'revoked.client@easybooks.demo',
            contactName: 'Revoked Former Contact',
            passwordHash,
            isEnabled: false,
            tokenVersion: 3,
            createdById: ownerUser.id
          }
        });
        await prisma.proClientPortalAccess.create({
          data: {
            workspaceId: ws.id,
            clientId: client.id,
            loginId: 'DEMO-SUNRISE-EXPIRED-INV',
            email: 'expired.invite@easybooks.demo',
            contactName: 'Expired Invite User',
            inviteTokenHash: hashProToken('expired-demo-invite-token-2026'),
            inviteExpiresAt: new Date(Date.now() - 86400000),
            isEnabled: true,
            createdById: ownerUser.id
          }
        });
      }
    }

    // Professional Fee Invoices (PAID, PARTIALLY_PAID, UNPAID cycling across clients)
    feeGlobalIdx += 1;
    const baseFee = Math.round(25000 * cDef.scale);
    const gstFee = Number((baseFee * 0.18).toFixed(2));
    const totalFee = Number((baseFee + gstFee).toFixed(2));
    const feeMode = cIdx % 3; // 0 = PAID, 1 = PARTIALLY_PAID, 2 = UNPAID
    const paidFee = feeMode === 0 ? totalFee : feeMode === 1 ? Number((totalFee / 2).toFixed(2)) : 0;
    const feeStatus = feeMode === 0 ? 'PAID' : feeMode === 1 ? 'PARTIALLY_PAID' : 'UNPAID';

    const feeInv = await prisma.proFeeInvoice.create({
      data: {
        workspaceId: ws.id,
        clientId: client.id,
        invoiceNo: `PROF-DEMO-${String(feeGlobalIdx).padStart(4, '0')}`,
        title: `[DEMO] Audit & Monthly Compliance Retainer — ${cDef.companyName}`,
        dueDate: new Date(Date.now() + 15 * 86400000),
        itemsJson: [
          { description: 'Quarterly Statutory Review & Financial Reporting (DEMO)', amount: Math.round(baseFee * 0.6) },
          { description: 'GST & TDS Return Working Reconciliation (DEMO)', amount: baseFee - Math.round(baseFee * 0.6) }
        ],
        subtotal: baseFee,
        taxRate: 18,
        taxAmount: gstFee,
        totalAmount: totalFee,
        paidAmount: paidFee,
        status: feeStatus,
        notes: 'DEMO FEE INVOICE — No real payment gateway linked.',
        createdById: ownerUser.id
      }
    });
    if (paidFee > 0) {
      await prisma.proFeePayment.create({
        data: {
          feeInvoiceId: feeInv.id,
          amount: paidFee,
          method: 'BANK_TRANSFER',
          referenceNo: `NEFT-DEMO-${feeGlobalIdx}`,
          notes: 'DEMO recorded retainer payment',
          recordedById: ownerUser.id
        }
      });
    }

    await prisma.proActivityLog.create({
      data: {
        workspaceId: ws.id,
        actorUserId: ownerUser.id,
        actorName: ownerUser.fullName,
        actorRole: 'Workspace Owner',
        clientId: client.id,
        action: 'DEMO_CLIENT_SEEDED',
        entityType: 'ProClient',
        entityId: client.id,
        summary: `[DEMO] Seeded ${cDef.companyName} (${cDef.clientCode}) with ${fyRecords.length} FYs and balanced books`
      }
    });
  }

  return {
    workspacesSeeded: WORKSPACE_DEFS.length,
    clientsSeeded: CLIENT_DEFS.length,
    demoPassword: DEMO_PASSWORD
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedProfessionalDemo()
    .then((summary) => {
      console.log('EasyBooks Professional Demo Seed Summary:', summary);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Demo seed failed:', err);
      process.exit(1);
    });
}
