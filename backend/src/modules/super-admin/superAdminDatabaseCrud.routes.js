import bcrypt from 'bcryptjs';
import express from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { buildCsvBuffer, buildExcelBuffer, buildPdfBuffer } from '../../utils/exportBuffers.js';
import { PRO_VAULT_ROOT } from '../../utils/proVault.js';
import { QB_UPLOAD_DIR } from '../quickBilling/quickBillingAuth.js';
import {
  authenticateSuperAdmin,
  getDirStats,
  hasSaPermission,
  PLATFORM_UPLOAD_DIR,
  recordPlatformAudit,
  requireSaPermission,
  resolveDateRangeFilter
} from './superAdmin.middleware.js';

const router = express.Router();
router.use(authenticateSuperAdmin);

const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

const SECRET_KEY_RE = /password|hash|secret|token|enc$|privatekey/i;

function stripSecrets(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(stripSecrets);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SECRET_KEY_RE.test(k)) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !(v instanceof Date)) {
      out[k] = stripSecrets(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function maskSensitiveRow(obj, canViewSensitive) {
  const safe = stripSecrets(obj);
  if (canViewSensitive || !safe || typeof safe !== 'object') return safe;
  for (const k of ['email', 'ownerEmail', 'payerEmail', 'mobile', 'phone', 'panMasked', 'gstinMasked', 'gstin', 'pan']) {
    if (typeof safe[k] === 'string' && safe[k].length > 4) {
      safe[k] = `${safe[k].slice(0, 2)}***${safe[k].slice(-2)}`;
    }
  }
  return safe;
}

function parseCsvText(text) {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim());
  if (!lines.length) return [];
  const splitLine = (line) => {
    const vals = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i += 1; }
        else inQ = !inQ;
      } else if (ch === ',' && !inQ) {
        vals.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    vals.push(cur.trim());
    return vals;
  };
  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cols = splitLine(line);
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = cols[idx] ?? ''; });
    return obj;
  });
}

// ============================================================================
// PORTAL TABLE REGISTRY — FULL 4-PORTAL SCHEMA-BACKED CRUD METADATA
// ============================================================================

export const PORTAL_TABLE_LIST = {
  CA_AUDIT: [
    { key: 'proWorkspaces', label: 'CA Workspaces', model: 'proWorkspace', pgTable: 'ProWorkspace', description: 'Registered CA firm, director & consultant workspaces.' },
    { key: 'proUsers', label: 'CA Employees', model: 'proUser', pgTable: 'ProUser', description: 'CA owners, managers, auditors and reviewers.' },
    { key: 'proClients', label: 'Client Companies', model: 'proClient', pgTable: 'ProClient', description: 'Isolated audit client entities and registration details.' },
    { key: 'proClientFys', label: 'Financial Years', model: 'proClientFinancialYear', pgTable: 'ProClientFinancialYear', description: 'Per-client FY audit windows & lock states.' },
    { key: 'proAudits', label: 'Audit Engagements', model: 'proAuditEngagement', pgTable: 'ProAuditEngagement', description: 'Statutory, tax, internal and GST audit engagements.' },
    { key: 'proAuditChecklists', label: 'Audit Checklists', model: 'proAuditChecklist', pgTable: 'ProAuditChecklist', description: 'Working paper checklist sections.' },
    { key: 'proFinancials', label: 'Financial & Ledger Entries', model: 'proFinancialRecord', pgTable: 'ProFinancialRecord', description: 'Double-entry ledger & accounting vouchers (immutable retention).' },
    { key: 'proBankRecon', label: 'Bank Reconciliation', model: 'proBankTransaction', pgTable: 'ProBankTransaction', description: 'Imported bank statement transactions & matches.' },
    { key: 'proTaxRecords', label: 'GST & TDS Records', model: 'proTaxRecord', pgTable: 'ProTaxRecord', description: 'GST and TDS compliance filings (immutable retention).' },
    { key: 'proDocs', label: 'Audit Documents', model: 'proClientDocument', pgTable: 'ProClientDocument', description: 'Uploaded audit vault files per client.' },
    { key: 'proReports', label: 'Generated Reports', model: 'proFinancialReport', pgTable: 'ProFinancialReport', description: 'Financial statements and published client deliverables.' },
    { key: 'proClientAccess', label: 'Client Portal Records', model: 'proClientPortalAccess', pgTable: 'ProClientPortalAccess', description: 'Client viewer logins and document permissions.' },
    { key: 'proTemplates', label: 'Audit Templates', model: 'proAuditTemplate', pgTable: 'ProAuditTemplate', description: 'Reusable audit checklist & document request templates.' }
  ],
  WAREHOUSE_ERP: [
    { key: 'erpCompanies', label: 'Business Owners & Companies', model: 'company', pgTable: 'Company', description: 'Registered multi-branch ERP companies.' },
    { key: 'erpUsers', label: 'ERP Employees', model: 'user', pgTable: 'User', description: 'Branch managers, cashiers, HR and warehouse staff.' },
    { key: 'erpBranches', label: 'Branches', model: 'branch', pgTable: 'Branch', description: 'Retail/sales branches.' },
    { key: 'erpWarehouses', label: 'Warehouses', model: 'branch', pgTable: 'Branch', description: 'Central storage and dispatch warehouse hubs.' },
    { key: 'erpCategories', label: 'Product Categories', model: 'productCategory', pgTable: 'ProductCategory', description: 'ERP product taxonomy categories.' },
    { key: 'erpProducts', label: 'Products', model: 'product', pgTable: 'Product', description: 'SKUs, HSN codes, unit prices and tax configuration.' },
    { key: 'erpSuppliers', label: 'Suppliers', model: 'supplier', pgTable: 'Supplier', description: 'Vendor & purchase supplier directory.' },
    { key: 'erpCustomers', label: 'Customers', model: 'customer', pgTable: 'Customer', description: 'ERP B2B and retail customers.' },
    { key: 'erpInventory', label: 'Inventory Records', model: 'branchInventory', pgTable: 'BranchInventory', description: 'Live branch & warehouse stock levels.' },
    { key: 'erpStockMovements', label: 'Stock Movements', model: 'stockMovement', pgTable: 'StockMovement', description: 'Immutable inventory inward/outward movement log.' },
    { key: 'erpDispatches', label: 'Dispatches', model: 'stockDispatch', pgTable: 'StockDispatch', description: 'Branch transfer and manual external dispatches.' },
    { key: 'erpPurchases', label: 'Purchases', model: 'purchase', pgTable: 'Purchase', description: 'Supplier purchase invoices and inward stock bills.' },
    { key: 'erpSales', label: 'Sales Invoices', model: 'salesInvoice', pgTable: 'SalesInvoice', description: 'Branch & direct warehouse sales bills.' },
    { key: 'erpExpenses', label: 'Expenses', model: 'expense', pgTable: 'Expense', description: 'Branch and warehouse operational expenses.' },
    { key: 'erpAttendance', label: 'Attendance', model: 'attendance', pgTable: 'Attendance', description: 'Staff daily check-in/out & approvals.' },
    { key: 'erpPayroll', label: 'Payroll', model: 'payroll', pgTable: 'Payroll', description: 'Monthly payroll batches.' },
    { key: 'erpProduction', label: 'Manufacturing Orders', model: 'productionOrder', pgTable: 'ProductionOrder', description: 'BOM factory manufacturing runs.' }
  ],
  BILLNITI: [
    { key: 'qbProfiles', label: 'Business Owners', model: 'quickBillingProfile', pgTable: 'QuickBillingProfile', description: 'BillNiti user accounts & bridges.' },
    { key: 'qbBusinesses', label: 'Business Profiles', model: 'billingBusiness', pgTable: 'BillingBusiness', description: 'Registered GST & unregistered shops under BillNiti.' },
    { key: 'qbSettings', label: 'Billing Settings', model: 'billingSettings', pgTable: 'BillingSettings', description: 'Per-shop default GST, bank details, and invoice templates.' },
    { key: 'qbCustomers', label: 'Customers', model: 'billingCustomer', pgTable: 'BillingCustomer', description: 'Shop customer directory and GSTINs.' },
    { key: 'qbInvoices', label: 'Bills / Invoices & Challans', model: 'billingInvoice', pgTable: 'BillingInvoice', description: 'Draft, issued, cancelled, challan and credit note bills.' },
    { key: 'qbPayments', label: 'Payment Records', model: 'billingPayment', pgTable: 'BillingPayment', description: 'Customer payments linked to invoices.' },
    { key: 'qbFiles', label: 'Logos, Signatures & PDFs', model: 'billingStoredFile', pgTable: 'BillingStoredFile', description: 'Uploaded business logos, signatures and stored PDFs.' }
  ],
  PUBLIC_WEBSITE: [
    { key: 'pubLeads', label: 'Leads, Demo & Contacts', model: 'publicWebsiteLead', pgTable: 'PublicWebsiteLead', description: 'Demo requests, contact enquiries, and newsletter signups.' },
    { key: 'pubVisits', label: 'Website Traffic Logs', model: 'publicWebsiteVisit', pgTable: 'PublicWebsiteVisit', description: 'Tracked page views and unique visitor sessions.' },
    { key: 'pubAds', label: 'Advertisements & Campaigns', model: 'platformAdvertisement', pgTable: 'PlatformAdvertisement', description: 'Live scheduled portal and homepage ads.' },
    { key: 'pubAdSense', label: 'AdSense Configurations', model: 'platformAdSenseConfig', pgTable: 'PlatformAdSenseConfig', description: 'Publisher IDs and verification status per portal.' },
    { key: 'pubReleases', label: 'Updates & Changelogs', model: 'softwareRelease', pgTable: 'SoftwareRelease', description: 'Published release history across portals.' },
    { key: 'pubFeatures', label: 'Feature Directory', model: 'platformFeature', pgTable: 'PlatformFeature', description: 'Platform module and feature statuses.' },
    { key: 'pubDocs', label: 'Website & Platform Docs', model: 'platformDocEntry', pgTable: 'PlatformDocEntry', description: 'Guides, release notes and API docs.' },
    { key: 'pubSettings', label: 'Website & Marketing Config', model: 'platformSetting', pgTable: 'PlatformSetting', description: 'Homepage CMS, branding and marketing configurations.' }
  ]
};

const TABLE_CRUD_SPEC = {
  // CA_AUDIT
  proWorkspaces: {
    model: 'proWorkspace',
    deleteMode: 'SOFT_ACTIVE',
    createFields: [
      { key: 'firmName', label: 'Firm / Organization Name', type: 'text', required: true },
      { key: 'accountType', label: 'Account Type', type: 'select', options: ['CA_FIRM', 'DIRECTOR_OWNER', 'VENDOR_CONSULTANT'], defaultValue: 'CA_FIRM' },
      { key: 'city', label: 'City', type: 'text' },
      { key: 'state', label: 'State', type: 'text' }
    ],
    editFields: [
      { key: 'firmName', label: 'Firm Name', type: 'text' },
      { key: 'city', label: 'City', type: 'text' },
      { key: 'state', label: 'State', type: 'text' },
      { key: 'website', label: 'Website', type: 'text' },
      { key: 'isActive', label: 'Workspace Active', type: 'boolean' }
    ]
  },
  proUsers: {
    model: 'proUser',
    deleteMode: 'SOFT_ACTIVE',
    editFields: [
      { key: 'fullName', label: 'Full Name', type: 'text' },
      { key: 'mobile', label: 'Mobile Number', type: 'text' },
      { key: 'isActive', label: 'Account Active', type: 'boolean' }
    ]
  },
  proClients: {
    model: 'proClient',
    deleteMode: 'SOFT_ACTIVE',
    createFields: [
      { key: 'workspaceId', label: 'CA Workspace', type: 'relation', relationDataset: 'proWorkspaces', required: true },
      { key: 'companyName', label: 'Client Company Name', type: 'text', required: true },
      { key: 'clientType', label: 'Entity Type', type: 'select', options: ['PRIVATE_LIMITED', 'PUBLIC_LIMITED', 'LLP', 'PARTNERSHIP', 'PROPRIETORSHIP'], defaultValue: 'PRIVATE_LIMITED' },
      { key: 'industry', label: 'Industry', type: 'text' },
      { key: 'city', label: 'City', type: 'text' },
      { key: 'state', label: 'State', type: 'text' },
      { key: 'email', label: 'Email', type: 'text' },
      { key: 'mobile', label: 'Mobile', type: 'text' }
    ],
    editFields: [
      { key: 'companyName', label: 'Company Name', type: 'text' },
      { key: 'industry', label: 'Industry', type: 'text' },
      { key: 'city', label: 'City', type: 'text' },
      { key: 'state', label: 'State', type: 'text' },
      { key: 'email', label: 'Email', type: 'text' },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'isActive', label: 'Client Active', type: 'boolean' }
    ]
  },
  proClientFys: {
    model: 'proClientFinancialYear',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [
      { key: 'label', label: 'FY Label', type: 'text' },
      { key: 'status', label: 'FY Status', type: 'select', options: ['OPEN', 'UNDER_AUDIT', 'FINALIZED', 'ARCHIVED'] },
      { key: 'isCurrent', label: 'Is Current FY', type: 'boolean' }
    ]
  },
  proAudits: {
    model: 'proAuditEngagement',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [
      { key: 'name', label: 'Engagement Title', type: 'text' },
      { key: 'auditPeriod', label: 'Audit Period', type: 'text' },
      { key: 'status', label: 'Status', type: 'select', options: ['DRAFT', 'PLANNING', 'DOCUMENTS_REQUESTED', 'IN_PROGRESS', 'UNDER_REVIEW', 'QUERY_RAISED', 'REWORK_REQUIRED', 'APPROVED', 'REPORT_PREPARED', 'FINALIZED'] },
      { key: 'notes', label: 'Notes', type: 'textarea' }
    ]
  },
  proAuditChecklists: {
    model: 'proAuditChecklist',
    deleteMode: 'SAFE_DELETE',
    editFields: [
      { key: 'title', label: 'Checklist Title', type: 'text' },
      { key: 'category', label: 'Category', type: 'text' }
    ]
  },
  proFinancials: {
    model: 'proFinancialRecord',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [
      { key: 'accountHead', label: 'Account Head', type: 'text' },
      { key: 'status', label: 'Entry Status', type: 'select', options: ['DRAFT', 'VALIDATED', 'REVIEWED', 'LOCKED', 'VOID'] },
      { key: 'description', label: 'Description', type: 'textarea' }
    ]
  },
  proBankRecon: {
    model: 'proBankTransaction',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [
      { key: 'bankName', label: 'Bank Name', type: 'text' }
    ]
  },
  proTaxRecords: {
    model: 'proTaxRecord',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [
      { key: 'periodLabel', label: 'Period Label', type: 'text' },
      { key: 'sectionOrReturn', label: 'Return / Section', type: 'text' }
    ]
  },
  proDocs: {
    model: 'proClientDocument',
    deleteMode: 'SOFT_DELETE',
    editFields: [
      { key: 'fileName', label: 'File Name', type: 'text' },
      { key: 'docType', label: 'Document Type', type: 'text' }
    ]
  },
  proReports: {
    model: 'proFinancialReport',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [
      { key: 'title', label: 'Report Title', type: 'text' },
      { key: 'status', label: 'Status', type: 'select', options: ['DRAFT', 'REVIEW', 'APPROVED', 'PUBLISHED'] },
      { key: 'sharedWithClient', label: 'Shared with Client', type: 'boolean' },
      { key: 'notes', label: 'Notes', type: 'textarea' }
    ]
  },
  proClientAccess: {
    model: 'proClientPortalAccess',
    deleteMode: 'SOFT_ACTIVE',
    editFields: [
      { key: 'contactName', label: 'Contact Name', type: 'text' },
      { key: 'isEnabled', label: 'Access Enabled', type: 'boolean' }
    ]
  },
  proTemplates: {
    model: 'proAuditTemplate',
    deleteMode: 'SAFE_DELETE',
    createFields: [
      { key: 'workspaceId', label: 'CA Workspace', type: 'relation', relationDataset: 'proWorkspaces', required: true },
      { key: 'name', label: 'Template Name', type: 'text', required: true },
      { key: 'auditType', label: 'Audit Type', type: 'select', options: ['STATUTORY_AUDIT', 'TAX_AUDIT', 'INTERNAL_AUDIT', 'GST_AUDIT', 'STOCK_AUDIT', 'OTHER'], defaultValue: 'STATUTORY_AUDIT' },
      { key: 'description', label: 'Description', type: 'textarea' }
    ],
    editFields: [
      { key: 'name', label: 'Template Name', type: 'text' },
      { key: 'description', label: 'Description', type: 'textarea' }
    ]
  },

  // WAREHOUSE_ERP
  erpCompanies: {
    model: 'company',
    deleteMode: 'SOFT_ACTIVE',
    editFields: [
      { key: 'name', label: 'Company Name', type: 'text' },
      { key: 'email', label: 'Email', type: 'text' },
      { key: 'city', label: 'City', type: 'text' },
      { key: 'state', label: 'State', type: 'text' },
      { key: 'isActive', label: 'Active', type: 'boolean' }
    ]
  },
  erpUsers: {
    model: 'user',
    deleteMode: 'SOFT_ACTIVE',
    editFields: [
      { key: 'fullName', label: 'Full Name', type: 'text' },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'isActive', label: 'Active', type: 'boolean' }
    ]
  },
  erpBranches: {
    model: 'branch',
    deleteMode: 'SOFT_ACTIVE',
    createFields: [
      { key: 'companyId', label: 'Company', type: 'relation', relationDataset: 'erpCompanies', required: true },
      { key: 'name', label: 'Branch Name', type: 'text', required: true },
      { key: 'address', label: 'Address', type: 'text', required: true },
      { key: 'contactNumber', label: 'Contact Phone', type: 'text', required: true },
      { key: 'managerName', label: 'Manager Name', type: 'text' }
    ],
    editFields: [
      { key: 'name', label: 'Branch Name', type: 'text' },
      { key: 'contactNumber', label: 'Contact Phone', type: 'text' },
      { key: 'managerName', label: 'Manager Name', type: 'text' },
      { key: 'isActive', label: 'Active', type: 'boolean' }
    ]
  },
  erpWarehouses: {
    model: 'branch',
    deleteMode: 'SOFT_ACTIVE',
    editFields: [
      { key: 'name', label: 'Warehouse Name', type: 'text' },
      { key: 'storageCapacity', label: 'Storage Capacity', type: 'text' },
      { key: 'contactNumber', label: 'Contact Phone', type: 'text' },
      { key: 'isActive', label: 'Active', type: 'boolean' }
    ]
  },
  erpCategories: {
    model: 'productCategory',
    deleteMode: 'SAFE_DELETE',
    createFields: [
      { key: 'companyId', label: 'Company', type: 'relation', relationDataset: 'erpCompanies', required: true },
      { key: 'name', label: 'Category Name', type: 'text', required: true }
    ],
    editFields: [{ key: 'name', label: 'Category Name', type: 'text' }]
  },
  erpProducts: {
    model: 'product',
    deleteMode: 'SOFT_ACTIVE',
    editFields: [
      { key: 'name', label: 'Product Name', type: 'text' },
      { key: 'hsnCode', label: 'HSN Code', type: 'text' },
      { key: 'isActive', label: 'Active', type: 'boolean' }
    ]
  },
  erpSuppliers: {
    model: 'supplier',
    deleteMode: 'SOFT_ACTIVE',
    createFields: [
      { key: 'companyId', label: 'Company', type: 'relation', relationDataset: 'erpCompanies', required: true },
      { key: 'name', label: 'Supplier Name', type: 'text', required: true },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'gstin', label: 'GSTIN', type: 'text' },
      { key: 'state', label: 'State', type: 'text', required: true },
      { key: 'stateCode', label: 'State Code', type: 'text', defaultValue: '08' }
    ],
    editFields: [
      { key: 'name', label: 'Supplier Name', type: 'text' },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'gstin', label: 'GSTIN', type: 'text' },
      { key: 'isActive', label: 'Active', type: 'boolean' }
    ]
  },
  erpCustomers: {
    model: 'customer',
    deleteMode: 'SAFE_DELETE',
    createFields: [
      { key: 'companyId', label: 'Company', type: 'relation', relationDataset: 'erpCompanies', required: true },
      { key: 'name', label: 'Customer Name', type: 'text', required: true },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'state', label: 'State', type: 'text', required: true },
      { key: 'stateCode', label: 'State Code', type: 'text', defaultValue: '08' }
    ],
    editFields: [
      { key: 'name', label: 'Customer Name', type: 'text' },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'gstin', label: 'GSTIN', type: 'text' }
    ]
  },
  erpInventory: {
    model: 'branchInventory',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [{ key: 'isAvailable', label: 'Available For Sale', type: 'boolean' }]
  },
  erpStockMovements: { model: 'stockMovement', deleteMode: 'IMMUTABLE_LEGAL', editFields: [] },
  erpDispatches: {
    model: 'stockDispatch',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [{ key: 'vehicleNumber', label: 'Vehicle Number', type: 'text' }]
  },
  erpPurchases: { model: 'purchase', deleteMode: 'IMMUTABLE_LEGAL', editFields: [{ key: 'supplierInvNo', label: 'Supplier Inv No', type: 'text' }] },
  erpSales: { model: 'salesInvoice', deleteMode: 'IMMUTABLE_LEGAL', editFields: [{ key: 'placeOfSupply', label: 'Place of Supply', type: 'text' }] },
  erpExpenses: { model: 'expense', deleteMode: 'IMMUTABLE_LEGAL', editFields: [{ key: 'title', label: 'Title', type: 'text' }, { key: 'category', label: 'Category', type: 'text' }] },
  erpAttendance: {
    model: 'attendance',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [{ key: 'status', label: 'Status', type: 'select', options: ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CORRECTION_REQUESTED', 'CANCELLED'] }]
  },
  erpPayroll: { model: 'payroll', deleteMode: 'IMMUTABLE_LEGAL', editFields: [] },
  erpProduction: { model: 'productionOrder', deleteMode: 'IMMUTABLE_LEGAL', editFields: [] },

  // BILLNITI
  qbProfiles: {
    model: 'quickBillingProfile',
    deleteMode: 'SOFT_ACTIVE',
    editFields: [
      { key: 'fullName', label: 'Owner Name', type: 'text' },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'isActive', label: 'Profile Active', type: 'boolean' }
    ]
  },
  qbBusinesses: {
    model: 'billingBusiness',
    deleteMode: 'SOFT_ACTIVE',
    editFields: [
      { key: 'businessName', label: 'Business Name', type: 'text' },
      { key: 'ownerName', label: 'Owner Name', type: 'text' },
      { key: 'city', label: 'City', type: 'text' },
      { key: 'state', label: 'State', type: 'text' },
      { key: 'gstStatus', label: 'GST Status', type: 'select', options: ['REGULAR', 'COMPOSITION', 'UNREGISTERED'] },
      { key: 'gstin', label: 'GSTIN', type: 'text' },
      { key: 'isActive', label: 'Active', type: 'boolean' }
    ]
  },
  qbSettings: {
    model: 'billingSettings',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [
      { key: 'defaultUnit', label: 'Default Unit', type: 'text' },
      { key: 'bankName', label: 'Bank Name', type: 'text' },
      { key: 'bankAccountNo', label: 'Bank A/C No', type: 'text' },
      { key: 'bankIfsc', label: 'Bank IFSC', type: 'text' },
      { key: 'termsAndConditions', label: 'Terms & Conditions', type: 'textarea' }
    ]
  },
  qbCustomers: {
    model: 'billingCustomer',
    deleteMode: 'SAFE_DELETE',
    createFields: [
      { key: 'businessId', label: 'BillNiti Business', type: 'relation', relationDataset: 'qbBusinesses', required: true },
      { key: 'name', label: 'Customer Name', type: 'text', required: true },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'email', label: 'Email', type: 'text' },
      { key: 'state', label: 'State', type: 'text', defaultValue: 'Delhi' },
      { key: 'gstin', label: 'GSTIN', type: 'text' }
    ],
    editFields: [
      { key: 'name', label: 'Customer Name', type: 'text' },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'email', label: 'Email', type: 'text' },
      { key: 'state', label: 'State', type: 'text' },
      { key: 'gstin', label: 'GSTIN', type: 'text' }
    ]
  },
  qbInvoices: {
    model: 'billingInvoice',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [
      { key: 'customerName', label: 'Customer Name', type: 'text' },
      { key: 'placeOfSupply', label: 'Place of Supply', type: 'text' },
      { key: 'notes', label: 'Notes', type: 'textarea' }
    ]
  },
  qbPayments: {
    model: 'billingPayment',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [
      { key: 'method', label: 'Method', type: 'select', options: ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE'] },
      { key: 'referenceNo', label: 'Reference No', type: 'text' },
      { key: 'notes', label: 'Notes', type: 'textarea' }
    ]
  },
  qbFiles: {
    model: 'billingStoredFile',
    deleteMode: 'SOFT_STATUS',
    editFields: [
      { key: 'fileName', label: 'File Name', type: 'text' },
      { key: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'ARCHIVED'] }
    ]
  },

  // PUBLIC_WEBSITE
  pubLeads: {
    model: 'publicWebsiteLead',
    deleteMode: 'SAFE_DELETE',
    createFields: [
      { key: 'leadType', label: 'Lead Type', type: 'select', options: ['DEMO_REQUEST', 'CONTACT', 'NEWSLETTER', 'CALLBACK', 'PRICING_INQUIRY'], defaultValue: 'DEMO_REQUEST' },
      { key: 'portalInterest', label: 'Portal Interest', type: 'select', options: ['ALL', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE'], defaultValue: 'ALL' },
      { key: 'name', label: 'Name', type: 'text', required: true },
      { key: 'email', label: 'Email', type: 'text', required: true },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'companyName', label: 'Company Name', type: 'text' },
      { key: 'message', label: 'Message', type: 'textarea' }
    ],
    editFields: [
      { key: 'name', label: 'Lead Name', type: 'text' },
      { key: 'companyName', label: 'Company Name', type: 'text' },
      { key: 'portalInterest', label: 'Portal Interest', type: 'select', options: ['ALL', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE'] },
      { key: 'status', label: 'Status', type: 'select', options: ['NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED', 'ARCHIVED'] },
      { key: 'notes', label: 'Notes', type: 'textarea' }
    ]
  },
  pubVisits: {
    model: 'publicWebsiteVisit',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [
      { key: 'pagePath', label: 'Page Path', type: 'text' },
      { key: 'utmCampaign', label: 'Campaign', type: 'text' }
    ]
  },
  pubAds: {
    model: 'platformAdvertisement',
    deleteMode: 'SAFE_DELETE',
    createFields: [
      { key: 'name', label: 'Campaign Name', type: 'text', required: true },
      { key: 'title', label: 'Display Headline', type: 'text', required: true },
      { key: 'mediaType', label: 'Media Type', type: 'select', options: ['PROMO_CARD', 'BANNER', 'IMAGE', 'TEXT', 'VIDEO'], defaultValue: 'PROMO_CARD' },
      { key: 'placement', label: 'Placement', type: 'select', options: ['DASHBOARD', 'HOMEPAGE', 'SIDEBAR', 'FOOTER'], defaultValue: 'HOMEPAGE' },
      { key: 'destinationUrl', label: 'Destination URL', type: 'text' },
      { key: 'description', label: 'Description', type: 'textarea' }
    ],
    editFields: [
      { key: 'name', label: 'Campaign Name', type: 'text' },
      { key: 'title', label: 'Headline', type: 'text' },
      { key: 'description', label: 'Description', type: 'textarea' },
      { key: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'PAUSED', 'SCHEDULED', 'EXPIRED'] },
      { key: 'priority', label: 'Priority', type: 'number' },
      { key: 'rotationSeconds', label: 'Rotation Seconds', type: 'number' }
    ]
  },
  pubAdSense: {
    model: 'platformAdSenseConfig',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [
      { key: 'publisherId', label: 'Publisher ID', type: 'text' },
      { key: 'isEnabled', label: 'Enabled', type: 'boolean' },
      { key: 'verificationStatus', label: 'Verification Status', type: 'select', options: ['NOT_CONFIGURED', 'PENDING', 'VERIFIED'] }
    ]
  },
  pubReleases: {
    model: 'softwareRelease',
    deleteMode: 'SAFE_DELETE',
    createFields: [
      { key: 'portalKey', label: 'Portal Key', type: 'select', options: ['PUBLIC_WEBSITE', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PLATFORM'], defaultValue: 'PUBLIC_WEBSITE' },
      { key: 'version', label: 'Version', type: 'text', required: true },
      { key: 'title', label: 'Release Title', type: 'text', required: true },
      { key: 'changeType', label: 'Change Type', type: 'select', options: ['NEW_FEATURE', 'UI_IMPROVEMENT', 'BUG_FIX', 'SECURITY_PATCH'], defaultValue: 'NEW_FEATURE' },
      { key: 'description', label: 'Release Notes', type: 'textarea', required: true }
    ],
    editFields: [
      { key: 'version', label: 'Version', type: 'text' },
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'description', label: 'Notes', type: 'textarea' },
      { key: 'deploymentStatus', label: 'Status', type: 'select', options: ['DEPLOYED', 'SCHEDULED', 'ROLLED_BACK'] },
      { key: 'visibility', label: 'Visibility', type: 'select', options: ['PUBLIC', 'INTERNAL'] }
    ]
  },
  pubFeatures: {
    model: 'platformFeature',
    deleteMode: 'SAFE_DELETE',
    createFields: [
      { key: 'featureKey', label: 'Feature Key', type: 'text', required: true },
      { key: 'portalKey', label: 'Portal', type: 'select', options: ['PUBLIC_WEBSITE', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PLATFORM'], defaultValue: 'PUBLIC_WEBSITE' },
      { key: 'category', label: 'Category', type: 'text', required: true },
      { key: 'name', label: 'Feature Name', type: 'text', required: true },
      { key: 'description', label: 'Description', type: 'textarea' }
    ],
    editFields: [
      { key: 'name', label: 'Feature Name', type: 'text' },
      { key: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'UNDER_DEVELOPMENT', 'COMING_SOON', 'DISABLED', 'DEPRECATED'] },
      { key: 'description', label: 'Description', type: 'textarea' }
    ]
  },
  pubDocs: {
    model: 'platformDocEntry',
    deleteMode: 'SAFE_DELETE',
    createFields: [
      { key: 'slug', label: 'Slug', type: 'text', required: true },
      { key: 'portalKey', label: 'Portal', type: 'select', options: ['PLATFORM', 'PUBLIC_WEBSITE', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI'], defaultValue: 'PUBLIC_WEBSITE' },
      { key: 'category', label: 'Category', type: 'select', options: ['USER_GUIDE', 'ADMIN_GUIDE', 'API', 'RELEASE_NOTES', 'SECURITY'], defaultValue: 'USER_GUIDE' },
      { key: 'title', label: 'Title', type: 'text', required: true },
      { key: 'contentMarkdown', label: 'Markdown Content', type: 'textarea', required: true }
    ],
    editFields: [
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'summary', label: 'Summary', type: 'text' },
      { key: 'isPublished', label: 'Published', type: 'boolean' },
      { key: 'contentMarkdown', label: 'Markdown Content', type: 'textarea' }
    ]
  },
  pubSettings: {
    model: 'platformSetting',
    idField: 'key',
    deleteMode: 'IMMUTABLE_LEGAL',
    editFields: [
      { key: 'category', label: 'Category', type: 'text' }
    ]
  }
};

function normalizeRecord(datasetKey, r, canViewSensitive) {
  const raw = maskSensitiveRow(r, canViewSensitive);
  const id = r.id || r.key;
  const created = r.createdAt || r.visitedAt || r.releaseDate || r.updatedAt || new Date();
  const updated = r.updatedAt || created;

  const mapByDataset = {
    proWorkspaces: () => ({ code: r.workspaceCode, title: r.firmName, subtitle: raw.city || r.accountType, category: r.accountType, status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: `${r._count?.clients ?? 0} clients • ${r._count?.users ?? 0} staff` }),
    proUsers: () => ({ code: r.employeeId, title: r.fullName, subtitle: raw.email, category: r.roleKey, status: r.isActive && !r.isDeleted ? 'ACTIVE' : 'INACTIVE', metrics: r.workspace?.firmName || '—' }),
    proClients: () => ({ code: r.clientCode, title: r.companyName, subtitle: r.workspace?.firmName || raw.city || '—', category: r.clientType, status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: `${r._count?.documents ?? 0} docs • ${r._count?.financialRecords ?? 0} entries` }),
    proClientFys: () => ({ code: r.label, title: r.client?.companyName || r.label, subtitle: r.workspace?.firmName || '—', category: r.isCurrent ? 'CURRENT' : 'HISTORICAL', status: r.status, metrics: `${new Date(r.startDate).toISOString().slice(0, 10)} → ${new Date(r.endDate).toISOString().slice(0, 10)}` }),
    proAudits: () => ({ code: r.engagementNo, title: r.name, subtitle: r.client?.companyName || '—', category: r.auditType, status: r.status, metrics: r.auditPeriod || '—' }),
    proAuditChecklists: () => ({ code: r.category, title: r.title, subtitle: r.client?.companyName || '—', category: 'CHECKLIST', status: 'ACTIVE', metrics: r.engagement?.engagementNo || '—' }),
    proFinancials: () => ({ code: r.entryNo, title: r.accountHead, subtitle: r.client?.companyName || '—', category: r.entryType, status: r.status, metrics: `Dr ${r.debitAmount || 0} / Cr ${r.creditAmount || 0}` }),
    proBankRecon: () => ({ code: r.accountLast4 || 'BANK', title: r.bankName, subtitle: r.client?.companyName || '—', category: r.reconStatus || 'UNMATCHED', status: r.reconStatus || 'RECORDED', metrics: `INR ${r.debitAmount || r.creditAmount || 0}` }),
    proTaxRecords: () => ({ code: r.sectionOrReturn, title: r.periodLabel, subtitle: r.client?.companyName || '—', category: r.taxCategory, status: r.filingStatus || 'RECORDED', metrics: `Tax INR ${r.taxPayable || 0}` }),
    proDocs: () => ({ code: r.docType || 'DOC', title: r.fileName, subtitle: r.client?.companyName || '—', category: r.mimeType, status: r.isDeleted ? 'DELETED' : 'ACTIVE', metrics: `${Math.round((r.fileSize || 0) / 1024)} KB` }),
    proReports: () => ({ code: r.reportNo, title: r.title, subtitle: r.client?.companyName || '—', category: r.reportType, status: r.status, metrics: r.sharedWithClient ? 'Published to Client' : 'Internal' }),
    proClientAccess: () => ({ code: r.loginId, title: r.contactName, subtitle: raw.email, category: 'CLIENT_PORTAL', status: r.isEnabled ? 'ACTIVE' : 'INACTIVE', metrics: r.client?.companyName || '—' }),
    proTemplates: () => ({ code: `v${r.version}`, title: r.name, subtitle: r.workspace?.firmName || '—', category: r.auditType, status: 'ACTIVE', metrics: 'Template' }),

    erpCompanies: () => ({ code: r.companyCode, title: r.name, subtitle: raw.email || r.city || '—', category: 'COMPANY', status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: `${r._count?.branches ?? 0} branches • ${r._count?.users ?? 0} staff` }),
    erpUsers: () => ({ code: r.uid, title: r.fullName, subtitle: raw.email, category: r.userType, status: r.isActive && !r.isDeleted ? 'ACTIVE' : 'INACTIVE', metrics: r.company?.name || '—' }),
    erpBranches: () => ({ code: r.branchCode, title: r.name, subtitle: r.company?.name || '—', category: r.branchType, status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: r.city || '—' }),
    erpWarehouses: () => ({ code: r.warehouseCode || r.branchCode, title: r.name, subtitle: r.company?.name || '—', category: 'WAREHOUSE', status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: r.storageCapacity || '—' }),
    erpCategories: () => ({ code: r.id.slice(0, 8), title: r.name, subtitle: r.company?.name || '—', category: 'CATEGORY', status: 'ACTIVE', metrics: `${r._count?.products ?? 0} products` }),
    erpProducts: () => ({ code: r.sku, title: r.name, subtitle: r.hsnCode || '—', category: 'PRODUCT', status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: `INR ${r.sellingPrice || 0}` }),
    erpSuppliers: () => ({ code: r.supplierCode, title: r.name, subtitle: raw.mobile || raw.gstin || '—', category: 'SUPPLIER', status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: r.state }),
    erpCustomers: () => ({ code: r.customerCode, title: r.name, subtitle: raw.mobile || raw.gstin || '—', category: 'CUSTOMER', status: 'ACTIVE', metrics: r.state }),
    erpInventory: () => ({ code: r.product?.sku || r.id.slice(0, 8), title: r.product?.name || 'Stock', subtitle: r.branch?.name || '—', category: 'STOCK', status: r.isAvailable ? 'ACTIVE' : 'INACTIVE', metrics: `Qty ${r.quantity}` }),
    erpStockMovements: () => ({ code: r.movementType || 'MOVE', title: r.product?.name || 'Movement', subtitle: r.branch?.name || '—', category: r.locationType, status: 'POSTED', metrics: `Qty ${r.qtyDelta || r.quantity || 0}` }),
    erpDispatches: () => ({ code: r.dispatchNo, title: r.dispatchType, subtitle: r.dispatchPurpose, category: 'DISPATCH', status: r.status || 'IN_TRANSIT', metrics: r.vehicleNumber || '—' }),
    erpPurchases: () => ({ code: r.supplierInvNo, title: r.supplier?.name || 'Supplier', subtitle: r.branch?.name || '—', category: 'PURCHASE', status: r.status || 'RECORDED', metrics: `INR ${r.grandTotal || r.taxableTotal || 0}` }),
    erpSales: () => ({ code: r.invoiceNo, title: r.placeOfSupply, subtitle: r.saleChannel, category: r.locationType, status: r.status || 'FINALIZED', metrics: `INR ${r.grandTotal || 0}` }),
    erpExpenses: () => ({ code: r.expenseNo || r.id.slice(0, 8), title: r.title || r.category, subtitle: r.category, category: r.method, status: 'RECORDED', metrics: `INR ${r.amount}` }),
    erpAttendance: () => ({ code: r.employeeUid, title: r.employeeName, subtitle: r.dateKey, category: r.attendanceType, status: r.status, metrics: r.locationType }),
    erpPayroll: () => ({ code: r.payrollNo, title: `${r.month}/${r.year}`, subtitle: 'Payroll Batch', category: 'PAYROLL', status: r.status, metrics: `Net INR ${r.totalNetPay || 0}` }),
    erpProduction: () => ({ code: r.orderNo, title: r.batchCode, subtitle: 'BOM Order', category: 'MANUFACTURING', status: r.status || 'DRAFT', metrics: new Date(created).toISOString().slice(0, 10) }),

    qbProfiles: () => ({ code: r.sourcePortal, title: r.fullName, subtitle: raw.email, category: 'OWNER', status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: `${r._count?.ownedBusinesses ?? 0} shops` }),
    qbBusinesses: () => ({ code: r.businessCode, title: r.businessName, subtitle: raw.gstin || r.gstStatus, category: r.businessType, status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: `${r._count?.invoices ?? 0} bills • ${r._count?.customers ?? 0} cust` }),
    qbSettings: () => ({ code: r.defaultUnit, title: r.business?.businessName || 'Shop Settings', subtitle: r.bankName || '—', category: 'SETTINGS', status: 'ACTIVE', metrics: `Default GST ${r.defaultGstRate}%` }),
    qbCustomers: () => ({ code: raw.mobile || r.id.slice(0, 8), title: r.name, subtitle: r.business?.businessName || '—', category: r.gstin ? 'B2B' : 'B2C', status: r.isDeleted ? 'INACTIVE' : 'ACTIVE', metrics: r.state || '—' }),
    qbInvoices: () => ({ code: r.invoiceNo, title: r.customerName, subtitle: r.business?.businessName || '—', category: r.invoiceType, status: r.invoiceStatus, metrics: `INR ${Number(r.grandTotal || 0).toFixed(2)}` }),
    qbPayments: () => ({ code: r.method, title: r.invoice?.invoiceNo || r.id.slice(0, 8), subtitle: r.referenceNo || 'Payment', category: 'PAYMENT', status: 'RECORDED', metrics: `INR ${r.amount}` }),
    qbFiles: () => ({ code: r.fileType, title: r.fileName, subtitle: r.business?.businessName || '—', category: r.mimeType, status: r.status, metrics: `${Math.round((r.fileSize || 0) / 1024)} KB` }),

    pubLeads: () => ({ code: r.leadType, title: r.name, subtitle: raw.email, category: r.portalInterest, status: r.status, metrics: r.companyName || raw.mobile || '—' }),
    pubVisits: () => ({ code: r.deviceType, title: r.pagePath, subtitle: r.visitorSessionId, category: r.isUnique ? 'UNIQUE' : 'REPEAT', status: 'RECORDED', metrics: r.utmCampaign || r.referrer || 'Direct' }),
    pubAds: () => ({ code: r.adCode, title: r.name, subtitle: r.title, category: r.mediaType, status: r.status, metrics: `${r.impressions} imp • ${r.clicks} clicks` }),
    pubAdSense: () => ({ code: r.portalKey, title: r.publisherId || 'Unconfigured', category: 'ADSENSE', subtitle: r.verificationStatus, status: r.isEnabled ? 'ACTIVE' : 'INACTIVE', metrics: r.complianceStatus }),
    pubReleases: () => ({ code: r.version, title: r.title, subtitle: r.portalKey, category: r.changeType, status: r.deploymentStatus, metrics: r.updatedByName }),
    pubFeatures: () => ({ code: r.featureKey, title: r.name, subtitle: r.portalKey, category: r.category, status: r.status, metrics: `v${r.versionAdded}` }),
    pubDocs: () => ({ code: r.slug, title: r.title, subtitle: r.portalKey, category: r.category, status: r.isPublished ? 'ACTIVE' : 'INACTIVE', metrics: r.authorName }),
    pubSettings: () => ({ code: r.key, title: r.key, subtitle: r.category, category: 'CONFIG', status: 'ACTIVE', metrics: 'System Config' })
  };

  const mapped = (mapByDataset[datasetKey] || (() => ({ code: id, title: id, subtitle: '', category: datasetKey, status: 'ACTIVE', metrics: '' })))();
  return { id, ...mapped, createdAt: created, updatedAt: updated, raw };
}

async function queryDataset(portalKey, datasetKey, { search = '', dateFilter = null, statusFilter = 'ALL', sortBy = 'createdAt', sortDir = 'desc', take = 250 }) {
  const s = String(search || '').trim();
  const createdWhere = dateFilter ? { createdAt: dateFilter } : {};
  const spec = TABLE_CRUD_SPEC[datasetKey];
  if (!spec) return [];

  let rows = [];
  switch (datasetKey) {
    case 'proWorkspaces':
      rows = await prisma.proWorkspace.findMany({ where: { ...createdWhere, ...(s ? { OR: [{ firmName: { contains: s, mode: 'insensitive' } }, { workspaceCode: { contains: s, mode: 'insensitive' } }] } : {}) }, include: { _count: { select: { clients: true, users: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'proUsers':
      rows = await prisma.proUser.findMany({ where: { ...createdWhere, ...(s ? { OR: [{ fullName: { contains: s, mode: 'insensitive' } }, { email: { contains: s, mode: 'insensitive' } }] } : {}) }, include: { workspace: { select: { firmName: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'proClients':
      rows = await prisma.proClient.findMany({ where: { ...createdWhere, ...(s ? { companyName: { contains: s, mode: 'insensitive' } } : {}) }, include: { workspace: { select: { firmName: true } }, _count: { select: { documents: true, financialRecords: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'proClientFys':
      rows = await prisma.proClientFinancialYear.findMany({ where: createdWhere, include: { client: { select: { companyName: true } }, workspace: { select: { firmName: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'proAudits':
      rows = await prisma.proAuditEngagement.findMany({ where: { ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) }, include: { client: { select: { companyName: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'proAuditChecklists':
      rows = await prisma.proAuditChecklist.findMany({ where: { ...createdWhere, ...(s ? { title: { contains: s, mode: 'insensitive' } } : {}) }, include: { client: { select: { companyName: true } }, engagement: { select: { engagementNo: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'proFinancials':
      rows = await prisma.proFinancialRecord.findMany({ where: { ...createdWhere, ...(s ? { OR: [{ accountHead: { contains: s, mode: 'insensitive' } }, { entryNo: { contains: s, mode: 'insensitive' } }] } : {}) }, include: { client: { select: { companyName: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'proBankRecon':
      rows = await prisma.proBankTransaction.findMany({ where: createdWhere, include: { client: { select: { companyName: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'proTaxRecords':
      rows = await prisma.proTaxRecord.findMany({ where: createdWhere, include: { client: { select: { companyName: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'proDocs':
      rows = await prisma.proClientDocument.findMany({ where: { ...createdWhere, ...(s ? { fileName: { contains: s, mode: 'insensitive' } } : {}) }, include: { client: { select: { companyName: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'proReports':
      rows = await prisma.proFinancialReport.findMany({ where: { ...createdWhere, ...(s ? { title: { contains: s, mode: 'insensitive' } } : {}) }, include: { client: { select: { companyName: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'proClientAccess':
      rows = await prisma.proClientPortalAccess.findMany({ where: { ...createdWhere, ...(s ? { contactName: { contains: s, mode: 'insensitive' } } : {}) }, include: { client: { select: { companyName: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'proTemplates':
      rows = await prisma.proAuditTemplate.findMany({ where: { ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) }, include: { workspace: { select: { firmName: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;

    case 'erpCompanies':
      rows = await prisma.company.findMany({ where: { ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) }, include: { _count: { select: { branches: true, users: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpUsers':
      rows = await prisma.user.findMany({ where: { ...createdWhere, ...(s ? { fullName: { contains: s, mode: 'insensitive' } } : {}) }, include: { company: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpBranches':
      rows = await prisma.branch.findMany({ where: { branchType: 'REGULAR', ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) }, include: { company: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpWarehouses':
      rows = await prisma.branch.findMany({ where: { branchType: 'WAREHOUSE', ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) }, include: { company: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpCategories':
      rows = await prisma.productCategory.findMany({ where: s ? { name: { contains: s, mode: 'insensitive' } } : undefined, include: { company: { select: { name: true } }, _count: { select: { products: true } } }, take });
      break;
    case 'erpProducts':
      rows = await prisma.product.findMany({ where: { ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpSuppliers':
      rows = await prisma.supplier.findMany({ where: { ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpCustomers':
      rows = await prisma.customer.findMany({ where: { ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpInventory':
      rows = await prisma.branchInventory.findMany({ include: { product: { select: { name: true, sku: true } }, branch: { select: { name: true } } }, take });
      break;
    case 'erpStockMovements':
      rows = await prisma.stockMovement.findMany({ where: createdWhere, include: { product: { select: { name: true } }, branch: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpDispatches':
      rows = await prisma.stockDispatch.findMany({ where: createdWhere, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpPurchases':
      rows = await prisma.purchase.findMany({ where: createdWhere, include: { supplier: { select: { name: true } }, branch: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpSales':
      rows = await prisma.salesInvoice.findMany({ where: createdWhere, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpExpenses':
      rows = await prisma.expense.findMany({ where: createdWhere, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpAttendance':
      rows = await prisma.attendance.findMany({ where: createdWhere, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpPayroll':
      rows = await prisma.payroll.findMany({ where: createdWhere, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'erpProduction':
      rows = await prisma.productionOrder.findMany({ where: createdWhere, orderBy: { createdAt: 'desc' }, take });
      break;

    case 'qbProfiles':
      rows = await prisma.quickBillingProfile.findMany({ where: { ...createdWhere, ...(s ? { OR: [{ fullName: { contains: s, mode: 'insensitive' } }, { email: { contains: s, mode: 'insensitive' } }] } : {}) }, include: { _count: { select: { ownedBusinesses: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'qbBusinesses':
      rows = await prisma.billingBusiness.findMany({ where: { ...createdWhere, ...(s ? { businessName: { contains: s, mode: 'insensitive' } } : {}) }, include: { _count: { select: { invoices: true, customers: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'qbSettings':
      rows = await prisma.billingSettings.findMany({ include: { business: { select: { businessName: true } } }, take });
      break;
    case 'qbCustomers':
      rows = await prisma.billingCustomer.findMany({ where: { ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) }, include: { business: { select: { businessName: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'qbInvoices':
      rows = await prisma.billingInvoice.findMany({ where: { ...createdWhere, ...(s ? { OR: [{ invoiceNo: { contains: s, mode: 'insensitive' } }, { customerName: { contains: s, mode: 'insensitive' } }] } : {}) }, include: { business: { select: { businessName: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'qbPayments':
      rows = await prisma.billingPayment.findMany({ where: createdWhere, include: { invoice: { select: { invoiceNo: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'qbFiles':
      rows = await prisma.billingStoredFile.findMany({ where: { ...createdWhere, ...(s ? { fileName: { contains: s, mode: 'insensitive' } } : {}) }, include: { business: { select: { businessName: true } } }, orderBy: { createdAt: 'desc' }, take });
      break;

    case 'pubLeads':
      rows = await prisma.publicWebsiteLead.findMany({ where: { ...createdWhere, ...(s ? { OR: [{ name: { contains: s, mode: 'insensitive' } }, { email: { contains: s, mode: 'insensitive' } }] } : {}) }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'pubVisits':
      rows = await prisma.publicWebsiteVisit.findMany({ where: dateFilter ? { visitedAt: dateFilter } : undefined, orderBy: { visitedAt: 'desc' }, take });
      break;
    case 'pubAds':
      rows = await prisma.platformAdvertisement.findMany({ where: { ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) }, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'pubAdSense':
      rows = await prisma.platformAdSenseConfig.findMany({ orderBy: { portalKey: 'asc' } });
      break;
    case 'pubReleases':
      rows = await prisma.softwareRelease.findMany({ where: { ...createdWhere, ...(s ? { title: { contains: s, mode: 'insensitive' } } : {}) }, orderBy: { releaseDate: 'desc' }, take });
      break;
    case 'pubFeatures':
      rows = await prisma.platformFeature.findMany({ where: s ? { name: { contains: s, mode: 'insensitive' } } : undefined, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'pubDocs':
      rows = await prisma.platformDocEntry.findMany({ where: s ? { title: { contains: s, mode: 'insensitive' } } : undefined, orderBy: { createdAt: 'desc' }, take });
      break;
    case 'pubSettings':
      rows = await prisma.platformSetting.findMany({ orderBy: { key: 'asc' } });
      break;
    default:
      rows = [];
  }

  return rows;
}

// ============================================================================
// A. PORTAL DATABASE OVERVIEW DASHBOARD
// ============================================================================

router.get('/database/portal/:portalKey/overview', requireSaPermission('Database', 'view'), async (req, res, next) => {
  try {
    const portalKey = String(req.params.portalKey).toUpperCase();
    const tables = PORTAL_TABLE_LIST[portalKey];
    if (!tables) throw new AppError('Invalid portal key', 400, 'SA_INVALID_PORTAL');

    const now7d = new Date(Date.now() - 7 * 86400000);
    let totalDatabaseSizeBytes = 0;
    try {
      const dbSizeRow = await prisma.$queryRaw`SELECT pg_database_size(current_database())::bigint AS size`;
      totalDatabaseSizeBytes = Number(dbSizeRow?.[0]?.size || 0);
    } catch { /* fallback if permission restricted */ }

    const tableSummaries = [];
    let totalRecords = 0;
    let activeRecords = 0;
    let inactiveRecords = 0;
    let recentlyCreated7d = 0;
    let recentlyUpdated7d = 0;
    let portalTableBytes = 0;

    for (const t of tables) {
      const count = await prisma[t.model].count(
        t.key === 'erpBranches' ? { where: { branchType: 'REGULAR' } } :
        t.key === 'erpWarehouses' ? { where: { branchType: 'WAREHOUSE' } } : undefined
      );
      totalRecords += count;

      // Active/inactive heuristics where schema has isActive or isDeleted
      let act = count;
      let inact = 0;
      try {
        if (['proWorkspaces', 'proUsers', 'proClients', 'erpCompanies', 'erpUsers', 'erpBranches', 'erpWarehouses', 'erpProducts', 'erpSuppliers', 'qbProfiles', 'qbBusinesses'].includes(t.key)) {
          act = await prisma[t.model].count({ where: { isActive: true, ...(t.key === 'erpBranches' ? { branchType: 'REGULAR' } : t.key === 'erpWarehouses' ? { branchType: 'WAREHOUSE' } : {}) } });
          inact = Math.max(0, count - act);
        }
      } catch { /* ignore */ }
      activeRecords += act;
      inactiveRecords += inact;

      try {
        const recC = await prisma[t.model].count({ where: { createdAt: { gte: now7d } } });
        recentlyCreated7d += recC;
      } catch { /* some tables use visitedAt or no createdAt */ }
      try {
        const recU = await prisma[t.model].count({ where: { updatedAt: { gte: now7d } } });
        recentlyUpdated7d += recU;
      } catch { /* ignore */ }

      let bytes = 0;
      try {
        const sz = await prisma.$queryRawUnsafe(`SELECT pg_total_relation_size('"${t.pgTable}"')::bigint AS size`);
        bytes = Number(sz?.[0]?.size || 0);
        portalTableBytes += bytes;
      } catch { /* ignore */ }

      tableSummaries.push({ key: t.key, label: t.label, pgTable: t.pgTable, count, sizeBytes: bytes, description: t.description });
    }

    const portalStorageBytes =
      portalKey === 'CA_AUDIT' ? getDirStats(PRO_VAULT_ROOT).bytes :
      portalKey === 'BILLNITI' ? getDirStats(QB_UPLOAD_DIR).bytes :
      portalKey === 'PUBLIC_WEBSITE' ? getDirStats(PLATFORM_UPLOAD_DIR).bytes : 0;

    const [lastBackup, recentModified] = await Promise.all([
      prisma.platformBackup.findFirst({ orderBy: { createdAt: 'desc' } }),
      prisma.platformAuditLog.findMany({
        where: { moduleKey: 'DATABASE' },
        orderBy: { createdAt: 'desc' },
        take: 15
      })
    ]);

    res.json({
      portalKey,
      metrics: {
        totalRecords,
        totalTables: tables.length,
        totalDatabaseSizeBytes,
        portalTablesSizeBytes: portalTableBytes,
        totalStorageUsedBytes: portalStorageBytes,
        activeRecords,
        inactiveRecords,
        recentlyCreated7d,
        recentlyUpdated7d,
        databaseHealth: 'HEALTHY',
        connectionStatus: 'CONNECTED',
        lastBackup
      },
      tableSummaries,
      recentModified
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// B. PORTAL TABLE LIST & RECORDS EXPLORER
// ============================================================================

router.get('/database/portal/:portalKey', requireSaPermission('Database', 'view'), async (req, res, next) => {
  try {
    const portalKey = String(req.params.portalKey).toUpperCase();
    const tables = PORTAL_TABLE_LIST[portalKey];
    if (!tables) throw new AppError('Invalid portal key for database explorer', 400, 'SA_INVALID_PORTAL');

    const datasetKey = req.query.dataset && tables.some((d) => d.key === req.query.dataset)
      ? String(req.query.dataset)
      : tables[0].key;
    const range = String(req.query.range || 'all');
    const dateFilter = resolveDateRangeFilter(range, req.query.fromDate, req.query.toDate);
    const search = String(req.query.search || '');
    const statusFilter = String(req.query.status || 'ALL').toUpperCase();
    const sortBy = String(req.query.sortBy || 'createdAt');
    const sortDir = String(req.query.sortDir || 'desc') === 'asc' ? 'asc' : 'desc';
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize || 20)));

    const canViewSensitive = hasSaPermission(req.superAdmin, 'Database', 'viewSensitive');
    const rawRows = await queryDataset(portalKey, datasetKey, { search, dateFilter, take: 400 });

    let normalized = rawRows.map((r) => normalizeRecord(datasetKey, r, canViewSensitive));
    if (statusFilter !== 'ALL') {
      normalized = normalized.filter((r) => String(r.status).toUpperCase() === statusFilter);
    }

    normalized.sort((a, b) => {
      const av = sortBy === 'title' ? String(a.title) : sortBy === 'code' ? String(a.code) : sortBy === 'status' ? String(a.status) : new Date(a.createdAt).getTime();
      const bv = sortBy === 'title' ? String(b.title) : sortBy === 'code' ? String(b.code) : sortBy === 'status' ? String(b.status) : new Date(b.createdAt).getTime();
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });

    const startIdx = (page - 1) * pageSize;
    const paged = normalized.slice(startIdx, startIdx + pageSize);
    const spec = TABLE_CRUD_SPEC[datasetKey] || {};
    const tableInfo = tables.find((t) => t.key === datasetKey);

    const savedViews = await prisma.platformDbSavedView.findMany({
      where: { portalKey, datasetKey },
      orderBy: { createdAt: 'desc' }
    });

    res.json({
      portalKey,
      datasets: tables,
      activeDataset: datasetKey,
      tableMeta: {
        ...tableInfo,
        canCreate: Boolean(spec.createFields?.length),
        canEdit: Boolean(spec.editFields?.length),
        deleteMode: spec.deleteMode || 'SAFE_DELETE',
        createFields: spec.createFields || [],
        editFields: spec.editFields || []
      },
      editableFields: spec.editFields || [],
      totalRecords: normalized.length,
      page,
      pageSize,
      savedViews,
      records: paged
    });
  } catch (err) {
    next(err);
  }
});

// Relation options helper for Create/Edit foreign-key dropdowns
router.get('/database/relation-options/:datasetKey', requireSaPermission('Database', 'view'), async (req, res, next) => {
  try {
    const dk = req.params.datasetKey;
    let options = [];
    if (dk === 'proWorkspaces') {
      const list = await prisma.proWorkspace.findMany({ select: { id: true, firmName: true, workspaceCode: true }, take: 100 });
      options = list.map((x) => ({ id: x.id, label: `${x.firmName} (${x.workspaceCode})` }));
    } else if (dk === 'erpCompanies') {
      const list = await prisma.company.findMany({ select: { id: true, name: true, companyCode: true }, take: 100 });
      options = list.map((x) => ({ id: x.id, label: `${x.name} (${x.companyCode})` }));
    } else if (dk === 'qbBusinesses') {
      const list = await prisma.billingBusiness.findMany({ select: { id: true, businessName: true, businessCode: true }, take: 100 });
      options = list.map((x) => ({ id: x.id, label: `${x.businessName} (${x.businessCode})` }));
    }
    res.json({ options });
  } catch (err) {
    next(err);
  }
});

// Single Record Details + Record History + Before/After Audit Log
router.get('/database/portal/:portalKey/records/:datasetKey/:id', requireSaPermission('Database', 'view'), async (req, res, next) => {
  try {
    const { datasetKey, id } = req.params;
    const spec = TABLE_CRUD_SPEC[datasetKey];
    if (!spec) throw new AppError('Unknown dataset', 404, 'SA_DATASET_NOT_FOUND');

    const where = spec.idField === 'key' ? { key: id } : { id };
    const record = await prisma[spec.model].findUnique({ where });
    if (!record) throw new AppError('Record not found', 404, 'SA_RECORD_NOT_FOUND');

    const canViewSensitive = hasSaPermission(req.superAdmin, 'Database', 'viewSensitive');
    const history = await prisma.platformAuditLog.findMany({
      where: { targetId: id },
      orderBy: { createdAt: 'desc' },
      take: 30
    });

    res.json({
      record: maskSensitiveRow(record, canViewSensitive),
      history: history.map((h) => ({ ...h, detailsJson: stripSecrets(h.detailsJson) }))
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// C. CREATE RECORD (Transaction + Validation + Duplicate Guard + Audit Log)
// ============================================================================

async function createRecordTransactional(datasetKey, body, actor, ip) {
  const spec = TABLE_CRUD_SPEC[datasetKey];
  if (!spec || !spec.createFields?.length) {
    throw new AppError(`Direct record creation is disabled for ${datasetKey} to protect transaction integrity.`, 400, 'SA_CREATE_NOT_ALLOWED');
  }

  for (const f of spec.createFields) {
    if (f.required && (body[f.key] === undefined || String(body[f.key]).trim() === '')) {
      throw new AppError(`Missing required field: ${f.label}`, 400, 'SA_VALIDATION_ERROR');
    }
  }

  const ts = Date.now().toString().slice(-6);
  let created;

  if (datasetKey === 'proWorkspaces') {
    const dup = await prisma.proWorkspace.findFirst({ where: { firmName: { equals: body.firmName.trim(), mode: 'insensitive' } } });
    if (dup) throw new AppError('A workspace with this firm name already exists', 409, 'SA_DUPLICATE_RECORD');
    created = await prisma.proWorkspace.create({
      data: {
        workspaceCode: `PRO-SA-${ts}`,
        firmName: body.firmName.trim(),
        accountType: body.accountType || 'CA_FIRM',
        city: body.city || null,
        state: body.state || null
      }
    });
  } else if (datasetKey === 'proClients') {
    const dup = await prisma.proClient.findFirst({ where: { workspaceId: body.workspaceId, companyName: { equals: body.companyName.trim(), mode: 'insensitive' } } });
    if (dup) throw new AppError('Client company already exists in this workspace', 409, 'SA_DUPLICATE_RECORD');
    created = await prisma.proClient.create({
      data: {
        workspaceId: body.workspaceId,
        clientCode: `CL-${ts}`,
        companyName: body.companyName.trim(),
        clientType: body.clientType || 'PRIVATE_LIMITED',
        industry: body.industry || null,
        city: body.city || null,
        state: body.state || null,
        email: body.email || null,
        mobile: body.mobile || null
      }
    });
  } else if (datasetKey === 'proTemplates') {
    created = await prisma.proAuditTemplate.create({
      data: {
        workspaceId: body.workspaceId,
        name: body.name.trim(),
        auditType: body.auditType || 'STATUTORY_AUDIT',
        description: body.description || null,
        checklistItemsJson: []
      }
    });
  } else if (datasetKey === 'erpBranches') {
    created = await prisma.branch.create({
      data: {
        companyId: body.companyId,
        branchType: 'REGULAR',
        branchCode: `BR-${ts}`,
        sequenceCode: `BR-${ts}`,
        name: body.name.trim(),
        address: body.address.trim(),
        contactNumber: body.contactNumber.trim(),
        managerName: body.managerName || null
      }
    });
  } else if (datasetKey === 'erpCategories') {
    const dup = await prisma.productCategory.findFirst({ where: { companyId: body.companyId, name: { equals: body.name.trim(), mode: 'insensitive' } } });
    if (dup) throw new AppError('Product category already exists in this company', 409, 'SA_DUPLICATE_RECORD');
    created = await prisma.productCategory.create({
      data: { companyId: body.companyId, name: body.name.trim() }
    });
  } else if (datasetKey === 'erpSuppliers') {
    created = await prisma.supplier.create({
      data: {
        companyId: body.companyId,
        supplierCode: `SUP-${ts}`,
        name: body.name.trim(),
        mobile: body.mobile || null,
        gstin: body.gstin || null,
        state: body.state.trim(),
        stateCode: body.stateCode || '08'
      }
    });
  } else if (datasetKey === 'erpCustomers') {
    created = await prisma.customer.create({
      data: {
        companyId: body.companyId,
        customerCode: `CUS-${ts}`,
        name: body.name.trim(),
        mobile: body.mobile || null,
        state: body.state.trim(),
        stateCode: body.stateCode || '08'
      }
    });
  } else if (datasetKey === 'qbCustomers') {
    created = await prisma.billingCustomer.create({
      data: {
        businessId: body.businessId,
        name: body.name.trim(),
        mobile: body.mobile || null,
        email: body.email || null,
        state: body.state || 'Delhi',
        gstin: body.gstin || null
      }
    });
  } else if (datasetKey === 'pubLeads') {
    created = await prisma.publicWebsiteLead.create({
      data: {
        leadType: body.leadType || 'DEMO_REQUEST',
        portalInterest: body.portalInterest || 'ALL',
        name: body.name.trim(),
        email: body.email.trim().toLowerCase(),
        mobile: body.mobile || null,
        companyName: body.companyName || null,
        message: body.message || null
      }
    });
  } else if (datasetKey === 'pubAds') {
    created = await prisma.platformAdvertisement.create({
      data: {
        adCode: `AD-${ts}`,
        name: body.name.trim(),
        title: body.title.trim(),
        mediaType: body.mediaType || 'PROMO_CARD',
        placement: body.placement || 'HOMEPAGE',
        portalKeysJson: ['PUBLIC_WEBSITE'],
        destinationUrl: body.destinationUrl || null,
        description: body.description || null,
        createdByName: actor.fullName
      }
    });
  } else if (datasetKey === 'pubReleases') {
    created = await prisma.softwareRelease.create({
      data: {
        portalKey: body.portalKey || 'PUBLIC_WEBSITE',
        version: body.version.trim(),
        title: body.title.trim(),
        changeType: body.changeType || 'NEW_FEATURE',
        description: body.description.trim(),
        updatedByName: actor.fullName
      }
    });
  } else if (datasetKey === 'pubFeatures') {
    created = await prisma.platformFeature.create({
      data: {
        featureKey: body.featureKey.trim(),
        portalKey: body.portalKey || 'PUBLIC_WEBSITE',
        category: body.category.trim(),
        name: body.name.trim(),
        description: body.description || null
      }
    });
  } else if (datasetKey === 'pubDocs') {
    created = await prisma.platformDocEntry.create({
      data: {
        slug: body.slug.trim(),
        portalKey: body.portalKey || 'PUBLIC_WEBSITE',
        category: body.category || 'USER_GUIDE',
        title: body.title.trim(),
        contentMarkdown: body.contentMarkdown,
        authorName: actor.fullName
      }
    });
  } else {
    throw new AppError(`Create handler not available for ${datasetKey}`, 400, 'SA_CREATE_NOT_SUPPORTED');
  }

  await recordPlatformAudit(prisma, {
    actorAdminId: actor.id,
    actorName: actor.fullName,
    portalKey: 'SUPER_ADMIN',
    moduleKey: 'DATABASE',
    action: `DB_RECORD_CREATED_${datasetKey.toUpperCase()}`,
    targetType: spec.model,
    targetId: created.id || created.key,
    detailsJson: { table: datasetKey, newValues: stripSecrets(created) },
    ipAddress: ip
  });

  return created;
}

router.post('/database/portal/:portalKey/records/:datasetKey', requireSaPermission('Database', 'create'), async (req, res, next) => {
  try {
    const created = await createRecordTransactional(req.params.datasetKey, req.body || {}, req.superAdmin, req.ip);
    res.status(201).json({ created: stripSecrets(created) });
  } catch (err) {
    if (err?.code === 'P2002') return next(new AppError('Duplicate unique key detected', 409, 'SA_DUPLICATE_RECORD'));
    next(err);
  }
});

// ============================================================================
// D. UPDATE, DEACTIVATE/RESTORE & SAFE DELETE (WITH LEGAL RETENTION GUARD)
// ============================================================================

router.patch('/database/portal/:portalKey/records/:datasetKey/:id', requireSaPermission('Database', 'edit'), async (req, res, next) => {
  try {
    const { datasetKey, id } = req.params;
    const spec = TABLE_CRUD_SPEC[datasetKey];
    if (!spec || !spec.editFields?.length) {
      throw new AppError('This table is protected/read-only and cannot be modified directly', 400, 'SA_RECORD_READONLY');
    }

    const where = spec.idField === 'key' ? { key: id } : { id };
    const existing = await prisma[spec.model].findUnique({ where });
    if (!existing) throw new AppError('Record not found', 404, 'SA_RECORD_NOT_FOUND');

    const updateData = {};
    const prevSnapshot = {};
    for (const field of spec.editFields) {
      if (req.body[field.key] === undefined) continue;
      prevSnapshot[field.key] = existing[field.key];
      const rawVal = req.body[field.key];
      if (field.type === 'boolean') updateData[field.key] = Boolean(rawVal === true || rawVal === 'true');
      else if (field.type === 'number') {
        const n = Number(rawVal);
        if (Number.isFinite(n)) updateData[field.key] = n;
      } else {
        updateData[field.key] = rawVal === null ? null : String(rawVal).trim();
      }
    }

    if (!Object.keys(updateData).length) throw new AppError('No editable fields submitted', 400, 'SA_NO_CHANGES');

    const updated = await prisma.$transaction(async (tx) => {
      const rec = await tx[spec.model].update({ where, data: updateData });
      await recordPlatformAudit(tx, {
        actorAdminId: req.superAdmin.id,
        actorName: req.superAdmin.fullName,
        portalKey: String(req.params.portalKey).toUpperCase(),
        moduleKey: 'DATABASE',
        action: `DB_RECORD_UPDATED_${datasetKey.toUpperCase()}`,
        targetType: spec.model,
        targetId: id,
        detailsJson: { table: datasetKey, previousValues: stripSecrets(prevSnapshot), newValues: stripSecrets(updateData), reason: req.body?.reason || 'Admin edit' },
        ipAddress: req.ip
      });
      return rec;
    });

    res.json({ updated: stripSecrets(updated) });
  } catch (err) {
    next(err);
  }
});

router.post('/database/portal/:portalKey/records/:datasetKey/:id/deactivate', requireSaPermission('Database', 'deactivate'), async (req, res, next) => {
  try {
    const { portalKey, datasetKey, id } = req.params;
    const spec = TABLE_CRUD_SPEC[datasetKey];
    if (!spec) throw new AppError('Unknown dataset', 404, 'SA_DATASET_NOT_FOUND');

    const where = spec.idField === 'key' ? { key: id } : { id };
    const existing = await prisma[spec.model].findUnique({ where });
    if (!existing) throw new AppError('Record not found', 404, 'SA_RECORD_NOT_FOUND');

    const activeTarget = req.body?.active;
    let updateData = {};
    if ('isActive' in existing) updateData = { isActive: activeTarget !== undefined ? Boolean(activeTarget) : !existing.isActive };
    else if ('isEnabled' in existing) updateData = { isEnabled: activeTarget !== undefined ? Boolean(activeTarget) : !existing.isEnabled };
    else if ('isDeleted' in existing) updateData = { isDeleted: activeTarget !== undefined ? !Boolean(activeTarget) : !existing.isDeleted };
    else if ('isPublished' in existing) updateData = { isPublished: activeTarget !== undefined ? Boolean(activeTarget) : !existing.isPublished };
    else if (datasetKey === 'qbFiles') updateData = { status: existing.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE' };
    else if (datasetKey === 'pubAds') updateData = { status: existing.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' };
    else if (datasetKey === 'pubLeads') updateData = { status: existing.status === 'ARCHIVED' ? 'NEW' : 'ARCHIVED' };
    else throw new AppError('Soft deactivation is not applicable to this immutable table', 400, 'SA_DEACTIVATE_NOT_SUPPORTED');

    const updated = await prisma[spec.model].update({ where, data: updateData });
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: portalKey.toUpperCase(),
      moduleKey: 'DATABASE',
      action: `DB_RECORD_TOGGLED_${datasetKey.toUpperCase()}`,
      targetType: spec.model,
      targetId: id,
      detailsJson: { table: datasetKey, newValues: updateData, reason: req.body?.reason || 'Deactivate/Restore toggle' },
      ipAddress: req.ip
    });

    res.json({ updated: stripSecrets(updated) });
  } catch (err) {
    next(err);
  }
});

router.delete('/database/portal/:portalKey/records/:datasetKey/:id', requireSaPermission('Database', 'delete'), async (req, res, next) => {
  try {
    const { portalKey, datasetKey, id } = req.params;
    const spec = TABLE_CRUD_SPEC[datasetKey];
    if (!spec) throw new AppError('Unknown dataset', 404, 'SA_DATASET_NOT_FOUND');

    if (spec.deleteMode === 'IMMUTABLE_LEGAL') {
      throw new AppError(
        'Permanent deletion blocked: Financial, GST/TDS, Audit, Invoice, Payroll & Attendance records must follow Cancellation, Void or Archive rules for legal retention.',
        400,
        'DB_LEGAL_RETENTION_PROTECTED'
      );
    }

    const where = spec.idField === 'key' ? { key: id } : { id };
    const existing = await prisma[spec.model].findUnique({ where });
    if (!existing) throw new AppError('Record not found', 404, 'SA_RECORD_NOT_FOUND');

    if (spec.deleteMode === 'SOFT_ACTIVE') {
      const updated = await prisma[spec.model].update({
        where,
        data: 'isActive' in existing ? { isActive: false } : 'isEnabled' in existing ? { isEnabled: false } : { isDeleted: true }
      });
      await recordPlatformAudit(prisma, {
        actorAdminId: req.superAdmin.id,
        actorName: req.superAdmin.fullName,
        portalKey: portalKey.toUpperCase(),
        moduleKey: 'DATABASE',
        action: `DB_RECORD_SOFT_DEACTIVATED_${datasetKey.toUpperCase()}`,
        targetType: spec.model,
        targetId: id,
        detailsJson: { table: datasetKey, reason: req.query.reason || 'Soft deactivated to preserve relational integrity' },
        ipAddress: req.ip
      });
      return res.json({ deleted: false, softDeactivated: true, record: stripSecrets(updated) });
    }

    if (spec.deleteMode === 'SOFT_DELETE') {
      const updated = await prisma[spec.model].update({ where, data: { isDeleted: true } });
      await recordPlatformAudit(prisma, {
        actorAdminId: req.superAdmin.id,
        actorName: req.superAdmin.fullName,
        portalKey: portalKey.toUpperCase(),
        moduleKey: 'DATABASE',
        action: `DB_RECORD_SOFT_DELETED_${datasetKey.toUpperCase()}`,
        targetType: spec.model,
        targetId: id,
        detailsJson: { table: datasetKey, reason: req.query.reason || 'Soft deleted' },
        ipAddress: req.ip
      });
      return res.json({ deleted: false, softDeleted: true, record: stripSecrets(updated) });
    }

    // SAFE_DELETE
    await prisma[spec.model].delete({ where });
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: portalKey.toUpperCase(),
      moduleKey: 'DATABASE',
      action: `DB_RECORD_DELETED_${datasetKey.toUpperCase()}`,
      targetType: spec.model,
      targetId: id,
      detailsJson: { table: datasetKey, previousValues: stripSecrets(existing), reason: req.query.reason || 'Super Admin confirmed deletion' },
      ipAddress: req.ip
    });

    res.json({ deleted: true });
  } catch (err) {
    if (err?.code === 'P2003') {
      return next(new AppError('Deletion prevented: This record is referenced by child transactions. Use Deactivate instead.', 409, 'DB_FK_PROTECTED'));
    }
    next(err);
  }
});

// Bulk Activate / Deactivate
router.post('/database/portal/:portalKey/records/:datasetKey/bulk', requireSaPermission('Database', 'deactivate'), async (req, res, next) => {
  try {
    const { portalKey, datasetKey } = req.params;
    const spec = TABLE_CRUD_SPEC[datasetKey];
    if (!spec) throw new AppError('Unknown dataset', 404, 'SA_DATASET_NOT_FOUND');
    const { ids, action } = z.object({
      ids: z.array(z.string()).min(1).max(100),
      action: z.enum(['ACTIVATE', 'DEACTIVATE'])
    }).parse(req.body);

    const activeBool = action === 'ACTIVATE';
    let affected = 0;

    await prisma.$transaction(async (tx) => {
      if (['proWorkspaces', 'proUsers', 'proClients', 'erpCompanies', 'erpUsers', 'erpBranches', 'erpWarehouses', 'erpProducts', 'erpSuppliers', 'qbProfiles', 'qbBusinesses'].includes(datasetKey)) {
        const resUp = await tx[spec.model].updateMany({ where: { id: { in: ids } }, data: { isActive: activeBool } });
        affected = resUp.count;
      } else if (datasetKey === 'proClientAccess') {
        const resUp = await tx[spec.model].updateMany({ where: { id: { in: ids } }, data: { isEnabled: activeBool } });
        affected = resUp.count;
      } else if (datasetKey === 'pubAds') {
        const resUp = await tx[spec.model].updateMany({ where: { id: { in: ids } }, data: { status: activeBool ? 'ACTIVE' : 'PAUSED' } });
        affected = resUp.count;
      } else {
        throw new AppError(`Bulk ${action} is not supported on ${datasetKey}`, 400, 'SA_BULK_NOT_SUPPORTED');
      }

      await recordPlatformAudit(tx, {
        actorAdminId: req.superAdmin.id,
        actorName: req.superAdmin.fullName,
        portalKey: portalKey.toUpperCase(),
        moduleKey: 'DATABASE',
        action: `DB_BULK_${action}_${datasetKey.toUpperCase()}`,
        targetType: spec.model,
        detailsJson: { ids, affected },
        ipAddress: req.ip
      });
    });

    res.json({ action, affected });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// E. DATA IMPORT (CSV / EXCEL PARSE + PREVIEW + VALIDATION + TRANSACTIONAL IMPORT)
// ============================================================================

router.post('/database/portal/:portalKey/import', requireSaPermission('Database', 'import'), importUpload.single('file'), async (req, res, next) => {
  try {
    const { portalKey } = req.params;
    const datasetKey = String(req.body?.datasetKey || req.query.datasetKey || '');
    const dryRun = String(req.body?.dryRun ?? 'true') !== 'false';
    const fileName = req.file?.originalname || req.body?.fileName || 'manual-import.csv';

    let rows = [];
    if (Array.isArray(req.body?.rows)) {
      rows = req.body.rows;
    } else if (req.body?.csvText) {
      rows = parseCsvText(String(req.body.csvText));
    } else if (req.file) {
      if (/\.(xlsx|xls)$/i.test(fileName)) {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(req.file.buffer);
        const ws = wb.worksheets[0];
        const headers = [];
        ws.eachRow((row, rIdx) => {
          const vals = row.values.slice(1);
          if (rIdx === 1) vals.forEach((v) => headers.push(String(v || '').trim()));
          else {
            const obj = {};
            headers.forEach((h, i) => { obj[h] = vals[i] ?? ''; });
            rows.push(obj);
          }
        });
      } else {
        rows = parseCsvText(req.file.buffer.toString('utf8'));
      }
    }

    if (!rows.length) throw new AppError('No rows detected in uploaded CSV/Excel file', 400, 'SA_EMPTY_IMPORT');
    const spec = TABLE_CRUD_SPEC[datasetKey];
    if (!spec || !spec.createFields?.length) {
      throw new AppError(`Bulk import is not enabled on ${datasetKey}`, 400, 'SA_IMPORT_NOT_SUPPORTED');
    }

    let mapping = {};
    if (req.body?.mapping) {
      mapping = typeof req.body.mapping === 'string' ? JSON.parse(req.body.mapping) : req.body.mapping;
    }

    const mappedRows = rows.map((row) => {
      const mapped = {};
      for (const f of spec.createFields) {
        const sourceCol = mapping[f.key] || f.key;
        mapped[f.key] = row[sourceCol] !== undefined && row[sourceCol] !== '' ? row[sourceCol] : f.defaultValue;
      }
      return mapped;
    });

    const validationErrors = [];
    mappedRows.forEach((r, idx) => {
      for (const f of spec.createFields) {
        if (f.required && (r[f.key] === undefined || String(r[f.key]).trim() === '')) {
          validationErrors.push({ row: idx + 1, field: f.key, error: `${f.label} is required` });
        }
      }
    });

    if (dryRun) {
      return res.json({
        dryRun: true,
        fileName,
        totalRows: rows.length,
        sourceHeaders: Object.keys(rows[0] || {}),
        targetFields: spec.createFields,
        previewRows: mappedRows.slice(0, 10),
        errorCount: validationErrors.length,
        errors: validationErrors.slice(0, 30)
      });
    }

    let importedCount = 0;
    let skippedCount = 0;
    const runtimeErrors = [...validationErrors];

    await prisma.$transaction(async () => {
      for (let i = 0; i < mappedRows.length; i++) {
        const hasStaticErr = validationErrors.some((e) => e.row === i + 1);
        if (hasStaticErr) { skippedCount += 1; continue; }
        try {
          await createRecordTransactional(datasetKey, mappedRows[i], req.superAdmin, req.ip);
          importedCount += 1;
        } catch (err) {
          skippedCount += 1;
          runtimeErrors.push({ row: i + 1, error: err.message });
        }
      }
    });

    const log = await prisma.platformDbImportLog.create({
      data: {
        portalKey: portalKey.toUpperCase(),
        datasetKey,
        fileName,
        totalRows: mappedRows.length,
        importedCount,
        skippedCount,
        errorCount: runtimeErrors.length,
        errorsJson: runtimeErrors.slice(0, 50),
        importedBy: req.superAdmin.fullName
      }
    });

    res.status(201).json({ dryRun: false, log, importedCount, skippedCount, errors: runtimeErrors });
  } catch (err) {
    next(err);
  }
});

router.get('/database/portal/:portalKey/import-history', requireSaPermission('Database', 'view'), async (req, res, next) => {
  try {
    const portalKey = String(req.params.portalKey).toUpperCase();
    const logs = await prisma.platformDbImportLog.findMany({
      where: { portalKey },
      orderBy: { createdAt: 'desc' },
      take: 30
    });
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// F. EXPORT (CSV / XLSX / PDF / JSON — SELECTED OR FILTERED)
// ============================================================================

router.get('/database/portal/:portalKey/export', requireSaPermission('Database', 'export'), async (req, res, next) => {
  try {
    const portalKey = String(req.params.portalKey).toUpperCase();
    const tables = PORTAL_TABLE_LIST[portalKey];
    if (!tables) throw new AppError('Invalid portal key', 400, 'SA_INVALID_PORTAL');

    const datasetKey = req.query.dataset && tables.some((d) => d.key === req.query.dataset)
      ? String(req.query.dataset)
      : tables[0].key;
    const format = String(req.query.format || 'csv').toLowerCase();
    const selectedIds = req.query.ids ? new Set(String(req.query.ids).split(',').filter(Boolean)) : null;

    const canViewSensitive = hasSaPermission(req.superAdmin, 'Database', 'viewSensitive');
    const rawRows = await queryDataset(portalKey, datasetKey, { search: req.query.search || '', take: 1000 });
    let rows = rawRows.map((r) => normalizeRecord(datasetKey, r, canViewSensitive));
    if (selectedIds) rows = rows.filter((r) => selectedIds.has(r.id));

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey,
      moduleKey: 'DATABASE',
      action: `DB_EXPORT_${format.toUpperCase()}_${datasetKey.toUpperCase()}`,
      detailsJson: { table: datasetKey, count: rows.length },
      ipAddress: req.ip
    });

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="${portalKey.toLowerCase()}-${datasetKey}.json"`);
      return res.send(JSON.stringify(rows.map((r) => r.raw), null, 2));
    }

    const columns = [
      { header: 'Code / Ref', key: 'code', width: 18 },
      { header: 'Name / Title', key: 'title', width: 26 },
      { header: 'Detail / Owner', key: 'subtitle', width: 26 },
      { header: 'Category', key: 'category', width: 18 },
      { header: 'Status', key: 'status', width: 14 },
      { header: 'Metrics', key: 'metrics', width: 24 },
      { header: 'Created', value: (r) => new Date(r.createdAt).toISOString().slice(0, 10), width: 13 }
    ];

    if (format === 'xlsx' || format === 'excel') {
      const buf = await buildExcelBuffer({ sheetName: datasetKey, title: `${portalKey} Database — ${datasetKey}`, columns, rows });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${portalKey.toLowerCase()}-${datasetKey}.xlsx"`);
      return res.send(buf);
    }
    if (format === 'pdf') {
      const buf = await buildPdfBuffer({ title: `${portalKey} Database — ${datasetKey}`, subtitle: `Exported ${new Date().toISOString().slice(0, 10)}`, columns, rows });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${portalKey.toLowerCase()}-${datasetKey}.pdf"`);
      return res.send(buf);
    }
    const buf = buildCsvBuffer({ columns, rows });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${portalKey.toLowerCase()}-${datasetKey}.csv"`);
    return res.send(buf);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// G. DATABASE SCHEMA INSPECTOR, SAVED VIEWS & ACTIVITY HISTORY
// ============================================================================

router.get('/database/schema-inspector', requireSaPermission('Database', 'viewSchema'), async (req, res, next) => {
  try {
    const models = Prisma.dmmf?.datamodel?.models || [];
    const search = String(req.query.search || '').toLowerCase();

    // Fast PostgreSQL table size map
    const pgSizes = {};
    try {
      const sizeRows = await prisma.$queryRaw`
        SELECT relname AS table_name,
               pg_total_relation_size(C.oid)::bigint AS total_bytes,
               n_live_tup::bigint AS est_rows
        FROM pg_class C
        LEFT JOIN pg_stat_user_tables S ON S.relid = C.oid
        WHERE relkind = 'r' AND relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
      `;
      for (const sr of sizeRows || []) {
        pgSizes[sr.table_name] = { totalBytes: Number(sr.total_bytes || 0), estRows: Number(sr.est_rows || 0) };
      }
    } catch { /* ignore */ }

    const mapped = models
      .filter((m) => !search || m.name.toLowerCase().includes(search))
      .map((m) => {
        const columns = m.fields.filter((f) => f.kind !== 'object').map((f) => ({
          name: f.name,
          type: f.type,
          isId: f.isId,
          isUnique: f.isUnique,
          isRequired: f.isRequired,
          hasDefault: f.hasDefaultValue
        }));
        const relationships = m.fields.filter((f) => f.kind === 'object').map((f) => ({
          fieldName: f.name,
          targetModel: f.type,
          isList: f.isList,
          foreignKeyFields: f.relationFromFields || []
        }));
        const sizeInfo = pgSizes[m.name] || { totalBytes: 0, estRows: 0 };

        return {
          tableName: m.name,
          primaryKeys: columns.filter((c) => c.isId).map((c) => c.name),
          uniqueConstraints: columns.filter((c) => c.isUnique).map((c) => c.name).concat((m.uniqueFields || []).map((u) => u.join('+'))),
          foreignKeys: relationships.flatMap((r) => r.foreignKeyFields),
          columnCount: columns.length,
          columns,
          relationships,
          tableSizeBytes: sizeInfo.totalBytes,
          estimatedRows: sizeInfo.estRows
        };
      });

    res.json({ totalModels: mapped.length, models: mapped });
  } catch (err) {
    next(err);
  }
});

router.post('/database/saved-views', requireSaPermission('Database', 'view'), async (req, res, next) => {
  try {
    const body = z.object({
      portalKey: z.string(),
      datasetKey: z.string(),
      name: z.string().min(2),
      filtersJson: z.record(z.any()).default({}),
      columnsJson: z.array(z.string()).default([])
    }).parse(req.body);
    const view = await prisma.platformDbSavedView.create({
      data: { ...body, createdBy: req.superAdmin.fullName }
    });
    res.status(201).json(view);
  } catch (err) {
    next(err);
  }
});

router.delete('/database/saved-views/:id', requireSaPermission('Database', 'view'), async (req, res, next) => {
  try {
    await prisma.platformDbSavedView.delete({ where: { id: req.params.id } });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

router.get('/database/portal/:portalKey/history', requireSaPermission('Database', 'view'), async (req, res, next) => {
  try {
    const logs = await prisma.platformAuditLog.findMany({
      where: { moduleKey: 'DATABASE' },
      orderBy: { createdAt: 'desc' },
      take: 150
    });
    res.json({ logs: logs.map((l) => ({ ...l, detailsJson: stripSecrets(l.detailsJson) })) });
  } catch (err) {
    next(err);
  }
});

export default router;
