import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import express from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { buildCsvBuffer, buildExcelBuffer, buildPdfBuffer } from '../../utils/exportBuffers.js';
import { PRO_VAULT_ROOT } from '../../utils/proVault.js';
import { QB_UPLOAD_DIR } from '../quickBilling/quickBillingAuth.js';
import {
  authenticateSuperAdmin,
  getDirStats,
  PLATFORM_UPLOAD_DIR,
  recordPlatformAudit,
  requireSaPermission,
  resolveDateRangeFilter,
  SA_FEATURES
} from './superAdmin.middleware.js';
import {
  assertEmployeePortalAccess,
  FOUR_PORTAL_KEYS,
  getSuperEmployeesForPortal,
  normalizePortalKey,
  PORTAL_MODULES_CATALOG,
  syncAndComputeEmployeeAccess
} from './superEmployeeAccess.helper.js';

const router = express.Router();
router.use(authenticateSuperAdmin);

// ============================================================================
// 1. PORTAL-WISE DATABASE EXPLORER & EXPORTS (CA_AUDIT, WAREHOUSE_ERP, BILLNITI, PUBLIC_WEBSITE)
// ============================================================================

const PORTAL_DATASETS = {
  CA_AUDIT: [
    { key: 'proWorkspaces', label: 'CA Workspaces' },
    { key: 'proUsers', label: 'CA Employees & Owners' },
    { key: 'proClients', label: 'Client Companies' },
    { key: 'proAudits', label: 'Audit Engagements' },
    { key: 'proFinancials', label: 'Financial & Ledger Entries' },
    { key: 'proDocs', label: 'Audit Documents' },
    { key: 'proReports', label: 'Generated & Shared Reports' },
    { key: 'proClientAccess', label: 'Client Portal Access' }
  ],
  WAREHOUSE_ERP: [
    { key: 'erpCompanies', label: 'Business Owners & Companies' },
    { key: 'erpUsers', label: 'ERP Employees' },
    { key: 'erpBranches', label: 'Branches & Warehouses' },
    { key: 'erpProducts', label: 'Products & Inventory' },
    { key: 'erpPurchases', label: 'Suppliers & Purchases' },
    { key: 'erpSales', label: 'Sales Invoices' },
    { key: 'erpExpenses', label: 'Expenses' },
    { key: 'erpAttendance', label: 'Attendance & Payroll' }
  ],
  BILLNITI: [
    { key: 'qbProfiles', label: 'BillNiti Owners / Profiles' },
    { key: 'qbBusinesses', label: 'Registered Shops / Businesses' },
    { key: 'qbCustomers', label: 'Customers' },
    { key: 'qbInvoices', label: 'Generated, Draft & Cancelled Bills' },
    { key: 'qbPayments', label: 'Payment Records' },
    { key: 'qbFiles', label: 'Stored Logos, Signatures & PDFs' }
  ],
  PUBLIC_WEBSITE: [
    { key: 'pubLeads', label: 'Demo, Contact & Newsletter Leads' },
    { key: 'pubVisits', label: 'Visitor Analytics & Traffic' },
    { key: 'pubAds', label: 'Website Campaigns & Ads' },
    { key: 'pubReleases', label: 'Public Release Changelogs' }
  ]
};

async function fetchDatasetRows(datasetKey, { search = '', dateFilter = null, take = 120 }) {
  const s = String(search || '').trim();
  const createdWhere = dateFilter ? { createdAt: dateFilter } : {};

  switch (datasetKey) {
    case 'proWorkspaces': {
      const rows = await prisma.proWorkspace.findMany({
        where: { ...createdWhere, ...(s ? { OR: [{ firmName: { contains: s, mode: 'insensitive' } }, { workspaceCode: { contains: s, mode: 'insensitive' } }] } : {}) },
        include: { users: { where: { isOwner: true }, select: { fullName: true, email: true }, take: 1 }, _count: { select: { users: true, clients: true, engagements: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.workspaceCode, title: r.firmName, subtitle: r.users?.[0]?.email || r.city || '—', category: r.accountType, status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: `${r._count.clients} clients • ${r._count.users} staff • ${r._count.engagements} audits`, createdAt: r.createdAt, raw: r }));
    }
    case 'proUsers': {
      const rows = await prisma.proUser.findMany({
        where: { ...createdWhere, ...(s ? { OR: [{ fullName: { contains: s, mode: 'insensitive' } }, { email: { contains: s, mode: 'insensitive' } }] } : {}) },
        include: { workspace: { select: { firmName: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.employeeId, title: r.fullName, subtitle: r.email, category: r.roleKey, status: r.isActive && !r.isDeleted ? 'ACTIVE' : 'SUSPENDED', metrics: r.workspace?.firmName || '—', createdAt: r.createdAt, raw: r }));
    }
    case 'proClients': {
      const rows = await prisma.proClient.findMany({
        where: { ...createdWhere, ...(s ? { companyName: { contains: s, mode: 'insensitive' } } : {}) },
        include: { workspace: { select: { firmName: true } }, _count: { select: { documents: true, engagements: true, financialRecords: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.clientCode || r.id.slice(0, 8), title: r.companyName, subtitle: r.workspace?.firmName || '—', category: r.industry || r.businessType, status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: `${r._count.documents} docs • ${r._count.financialRecords} entries`, createdAt: r.createdAt, raw: r }));
    }
    case 'proAudits': {
      const rows = await prisma.proAuditEngagement.findMany({
        where: { ...createdWhere, ...(s ? { OR: [{ name: { contains: s, mode: 'insensitive' } }, { engagementNo: { contains: s, mode: 'insensitive' } }] } : {}) },
        include: { client: { select: { companyName: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.engagementNo, title: r.name, subtitle: r.client?.companyName || '—', category: r.auditType, status: r.status, metrics: r.auditPeriod || '—', createdAt: r.createdAt, raw: r }));
    }
    case 'proFinancials': {
      const rows = await prisma.proFinancialRecord.findMany({
        where: { ...createdWhere, ...(s ? { OR: [{ accountHead: { contains: s, mode: 'insensitive' } }, { entryNo: { contains: s, mode: 'insensitive' } }] } : {}) },
        include: { client: { select: { companyName: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.entryNo || r.id.slice(0, 8), title: r.accountHead, subtitle: r.client?.companyName || '—', category: r.entryType, status: r.status || 'VALIDATED', metrics: `Dr ${r.debitAmount || 0} / Cr ${r.creditAmount || 0}`, createdAt: r.createdAt, raw: r }));
    }
    case 'proDocs': {
      const rows = await prisma.proClientDocument.findMany({
        where: { isDeleted: false, ...createdWhere, ...(s ? { fileName: { contains: s, mode: 'insensitive' } } : {}) },
        include: { client: { select: { companyName: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.docType || 'DOC', title: r.fileName, subtitle: r.client?.companyName || '—', category: r.mimeType, status: 'STORED', metrics: `${Math.round((r.fileSize || 0) / 1024)} KB`, createdAt: r.createdAt, raw: r }));
    }
    case 'proReports': {
      const rows = await prisma.proFinancialReport.findMany({
        where: { ...createdWhere, ...(s ? { title: { contains: s, mode: 'insensitive' } } : {}) },
        include: { client: { select: { companyName: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.reportNo, title: r.title, subtitle: r.client?.companyName || '—', category: r.reportType, status: r.status, metrics: r.sharedWithClient ? 'Shared with client' : 'Internal', createdAt: r.createdAt, raw: r }));
    }
    case 'proClientAccess': {
      const rows = await prisma.proClientPortalAccess.findMany({
        where: { ...createdWhere, ...(s ? { OR: [{ contactName: { contains: s, mode: 'insensitive' } }, { email: { contains: s, mode: 'insensitive' } }] } : {}) },
        include: { client: { select: { companyName: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.loginId, title: r.contactName, subtitle: r.email, category: 'CLIENT_PORTAL', status: r.isEnabled ? 'ACTIVE' : 'DISABLED', metrics: r.client?.companyName || '—', createdAt: r.createdAt, raw: r }));
    }

    // WAREHOUSE ERP
    case 'erpCompanies': {
      const rows = await prisma.company.findMany({
        where: { ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) },
        include: { _count: { select: { branches: true, users: true, products: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.companyCode, title: r.name, subtitle: r.email || '—', category: r.businessType || 'ERP', status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: `${r._count.branches} branches • ${r._count.users} staff`, createdAt: r.createdAt, raw: r }));
    }
    case 'erpUsers': {
      const rows = await prisma.user.findMany({
        where: { ...createdWhere, ...(s ? { OR: [{ fullName: { contains: s, mode: 'insensitive' } }, { email: { contains: s, mode: 'insensitive' } }] } : {}) },
        include: { company: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.uid, title: r.fullName, subtitle: r.email, category: r.userType, status: r.isActive && !r.isDeleted ? 'ACTIVE' : 'SUSPENDED', metrics: r.company?.name || '—', createdAt: r.createdAt, raw: r }));
    }
    case 'erpBranches': {
      const rows = await prisma.branch.findMany({
        where: { ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) },
        include: { company: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.branchCode || r.id.slice(0, 8), title: r.name, subtitle: r.company?.name || '—', category: r.branchType, status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: r.city || '—', createdAt: r.createdAt, raw: r }));
    }
    case 'erpProducts': {
      const rows = await prisma.product.findMany({
        where: { ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.sku, title: r.name, subtitle: r.hsnCode || '—', category: 'PRODUCT', status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: `INR ${r.sellingPrice || 0}`, createdAt: r.createdAt, raw: r }));
    }
    case 'erpPurchases': {
      const rows = await prisma.purchase.findMany({
        where: createdWhere,
        include: { supplier: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.purchaseNo || r.id.slice(0, 8), title: r.supplier?.name || 'Supplier', subtitle: `INR ${r.totalAmount || 0}`, category: 'PURCHASE', status: r.status || 'RECORDED', metrics: new Date(r.createdAt).toISOString().slice(0, 10), createdAt: r.createdAt, raw: r }));
    }
    case 'erpSales': {
      const rows = await prisma.salesInvoice.findMany({
        where: createdWhere,
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.invoiceNo, title: r.customerName || 'Walk-in', subtitle: `INR ${r.grandTotal || 0}`, category: r.paymentMode || 'CASH', status: r.status || 'FINALIZED', metrics: new Date(r.createdAt).toISOString().slice(0, 10), createdAt: r.createdAt, raw: r }));
    }
    case 'erpExpenses': {
      const rows = await prisma.expense.findMany({ where: createdWhere, orderBy: { createdAt: 'desc' }, take });
      return rows.map((r) => ({ id: r.id, code: r.expenseNo || r.id.slice(0, 8), title: r.title || r.category, subtitle: `INR ${r.amount || 0}`, category: r.category || 'EXPENSE', status: r.status || 'APPROVED', metrics: new Date(r.createdAt).toISOString().slice(0, 10), createdAt: r.createdAt, raw: r }));
    }
    case 'erpAttendance': {
      const rows = await prisma.attendance.findMany({ where: createdWhere, orderBy: { createdAt: 'desc' }, take });
      return rows.map((r) => ({ id: r.id, code: r.attendanceType || 'PRESENT', title: r.userId.slice(0, 8), subtitle: r.status, category: 'HR_ATTENDANCE', status: r.status, metrics: new Date(r.date || r.createdAt).toISOString().slice(0, 10), createdAt: r.createdAt, raw: r }));
    }

    // BILLNITI QUICK BILLING
    case 'qbProfiles': {
      const rows = await prisma.quickBillingProfile.findMany({
        where: { ...createdWhere, ...(s ? { OR: [{ fullName: { contains: s, mode: 'insensitive' } }, { email: { contains: s, mode: 'insensitive' } }] } : {}) },
        include: { _count: { select: { ownedBusinesses: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.sourcePortal, title: r.fullName, subtitle: r.email, category: 'BILLNITI_OWNER', status: r.isActive ? 'ACTIVE' : 'SUSPENDED', metrics: `${r._count.ownedBusinesses} shops`, createdAt: r.createdAt, raw: r }));
    }
    case 'qbBusinesses': {
      const rows = await prisma.billingBusiness.findMany({
        where: { ...createdWhere, ...(s ? { businessName: { contains: s, mode: 'insensitive' } } : {}) },
        include: { _count: { select: { invoices: true, customers: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.businessCode, title: r.businessName, subtitle: r.gstin || r.gstStatus, category: r.businessType || 'SHOP', status: r.isActive ? 'ACTIVE' : 'INACTIVE', metrics: `${r._count.invoices} bills • ${r._count.customers} customers`, createdAt: r.createdAt, raw: r }));
    }
    case 'qbCustomers': {
      const rows = await prisma.billingCustomer.findMany({
        where: { ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) },
        include: { business: { select: { businessName: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.mobile || r.id.slice(0, 8), title: r.name, subtitle: r.business?.businessName || '—', category: r.gstin ? 'B2B' : 'B2C', status: 'ACTIVE', metrics: r.city || r.state || '—', createdAt: r.createdAt, raw: r }));
    }
    case 'qbInvoices': {
      const rows = await prisma.billingInvoice.findMany({
        where: { ...createdWhere, ...(s ? { OR: [{ invoiceNo: { contains: s, mode: 'insensitive' } }, { customerName: { contains: s, mode: 'insensitive' } }] } : {}) },
        include: { business: { select: { businessName: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.invoiceNo, title: r.customerName, subtitle: r.business?.businessName || '—', category: r.invoiceType, status: r.invoiceStatus, metrics: `INR ${Number(r.grandTotal || 0).toFixed(2)}`, createdAt: r.createdAt, raw: r }));
    }
    case 'qbPayments': {
      const rows = await prisma.billingPayment.findMany({
        where: createdWhere,
        include: { invoice: { select: { invoiceNo: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.method || 'CASH', title: r.invoice?.invoiceNo || r.id.slice(0, 8), subtitle: `INR ${r.amount}`, category: 'PAYMENT', status: 'RECORDED', metrics: new Date(r.paymentDate || r.createdAt).toISOString().slice(0, 10), createdAt: r.createdAt, raw: r }));
    }
    case 'qbFiles': {
      const rows = await prisma.billingStoredFile.findMany({
        where: { status: { not: 'DELETED' }, ...createdWhere, ...(s ? { fileName: { contains: s, mode: 'insensitive' } } : {}) },
        include: { business: { select: { businessName: true } } },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.fileType, title: r.fileName, subtitle: r.business?.businessName || '—', category: r.mimeType, status: r.status, metrics: `${Math.round((r.fileSize || 0) / 1024)} KB`, createdAt: r.createdAt, raw: r }));
    }

    // PUBLIC WEBSITE & MARKETING
    case 'pubLeads': {
      const rows = await prisma.publicWebsiteLead.findMany({
        where: { ...createdWhere, ...(s ? { OR: [{ name: { contains: s, mode: 'insensitive' } }, { email: { contains: s, mode: 'insensitive' } }] } : {}) },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.leadType, title: r.name, subtitle: r.email, category: r.portalInterest, status: r.status, metrics: r.companyName || r.mobile || '—', createdAt: r.createdAt, raw: r }));
    }
    case 'pubVisits': {
      const visitWhere = dateFilter ? { visitedAt: dateFilter } : {};
      const rows = await prisma.publicWebsiteVisit.findMany({
        where: { ...visitWhere, ...(s ? { pagePath: { contains: s, mode: 'insensitive' } } : {}) },
        orderBy: { visitedAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.deviceType, title: r.pagePath, subtitle: r.visitorSessionId, category: r.isUnique ? 'UNIQUE' : 'REPEAT', status: 'RECORDED', metrics: r.utmCampaign || r.referrer || 'Direct', createdAt: r.visitedAt, raw: r }));
    }
    case 'pubAds': {
      const rows = await prisma.platformAdvertisement.findMany({
        where: { ...createdWhere, ...(s ? { name: { contains: s, mode: 'insensitive' } } : {}) },
        orderBy: { createdAt: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.adCode, title: r.name, subtitle: r.title, category: r.mediaType, status: r.status, metrics: `${r.impressions} imp • ${r.clicks} clicks`, createdAt: r.createdAt, raw: r }));
    }
    case 'pubReleases': {
      const rows = await prisma.softwareRelease.findMany({
        where: { ...createdWhere, ...(s ? { title: { contains: s, mode: 'insensitive' } } : {}) },
        orderBy: { releaseDate: 'desc' },
        take
      });
      return rows.map((r) => ({ id: r.id, code: r.version, title: r.title, subtitle: r.portalKey, category: r.changeType, status: r.deploymentStatus, metrics: r.updatedByName, createdAt: r.releaseDate, raw: r }));
    }
    default:
      return [];
  }
}

const DATASET_EDIT_SPECS = {
  // CA_AUDIT
  proWorkspaces: {
    model: 'proWorkspace',
    fields: [
      { key: 'firmName', label: 'Firm / Organization Name', type: 'text' },
      { key: 'city', label: 'City', type: 'text' },
      { key: 'state', label: 'State', type: 'text' },
      { key: 'website', label: 'Website', type: 'text' },
      { key: 'isActive', label: 'Workspace Active', type: 'boolean' }
    ]
  },
  proUsers: {
    model: 'proUser',
    fields: [
      { key: 'fullName', label: 'Full Name', type: 'text' },
      { key: 'mobile', label: 'Mobile Number', type: 'text' },
      { key: 'isActive', label: 'Account Active', type: 'boolean' }
    ]
  },
  proClients: {
    model: 'proClient',
    fields: [
      { key: 'companyName', label: 'Company Name', type: 'text' },
      { key: 'businessType', label: 'Business Type', type: 'text' },
      { key: 'industry', label: 'Industry', type: 'text' },
      { key: 'city', label: 'City', type: 'text' },
      { key: 'state', label: 'State', type: 'text' },
      { key: 'email', label: 'Email', type: 'text' },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'isActive', label: 'Client Active', type: 'boolean' }
    ]
  },
  proAudits: {
    model: 'proAuditEngagement',
    fields: [
      { key: 'name', label: 'Engagement Title', type: 'text' },
      { key: 'auditPeriod', label: 'Audit Period', type: 'text' },
      { key: 'status', label: 'Status', type: 'select', options: ['DRAFT', 'PLANNING', 'DOCUMENTS_REQUESTED', 'IN_PROGRESS', 'UNDER_REVIEW', 'QUERY_RAISED', 'REWORK_REQUIRED', 'APPROVED', 'REPORT_PREPARED', 'FINALIZED'] },
      { key: 'notes', label: 'Notes', type: 'textarea' }
    ]
  },
  proFinancials: {
    model: 'proFinancialRecord',
    fields: [
      { key: 'accountHead', label: 'Account Head', type: 'text' },
      { key: 'counterparty', label: 'Counterparty', type: 'text' },
      { key: 'status', label: 'Status', type: 'select', options: ['DRAFT', 'VALIDATED', 'REVIEWED', 'LOCKED', 'VOID'] },
      { key: 'description', label: 'Description', type: 'textarea' }
    ]
  },
  proDocs: {
    model: 'proClientDocument',
    fields: [
      { key: 'fileName', label: 'File Name', type: 'text' },
      { key: 'docType', label: 'Document Type', type: 'text' }
    ]
  },
  proReports: {
    model: 'proFinancialReport',
    fields: [
      { key: 'title', label: 'Report Title', type: 'text' },
      { key: 'status', label: 'Report Status', type: 'select', options: ['DRAFT', 'REVIEW', 'APPROVED', 'PUBLISHED'] },
      { key: 'sharedWithClient', label: 'Shared with Client', type: 'boolean' },
      { key: 'notes', label: 'Notes', type: 'textarea' }
    ]
  },
  proClientAccess: {
    model: 'proClientPortalAccess',
    fields: [
      { key: 'contactName', label: 'Contact Name', type: 'text' },
      { key: 'isEnabled', label: 'Portal Access Enabled', type: 'boolean' }
    ]
  },
  // WAREHOUSE_ERP
  erpCompanies: {
    model: 'company',
    fields: [
      { key: 'name', label: 'Company Name', type: 'text' },
      { key: 'email', label: 'Email', type: 'text' },
      { key: 'city', label: 'City', type: 'text' },
      { key: 'state', label: 'State', type: 'text' },
      { key: 'isActive', label: 'Company Active', type: 'boolean' }
    ]
  },
  erpUsers: {
    model: 'user',
    fields: [
      { key: 'fullName', label: 'Full Name', type: 'text' },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'isActive', label: 'Account Active', type: 'boolean' }
    ]
  },
  erpBranches: {
    model: 'branch',
    fields: [
      { key: 'name', label: 'Branch / Warehouse Name', type: 'text' },
      { key: 'contactNumber', label: 'Contact Number', type: 'text' },
      { key: 'email', label: 'Email', type: 'text' },
      { key: 'managerName', label: 'Manager Name', type: 'text' },
      { key: 'isActive', label: 'Active', type: 'boolean' }
    ]
  },
  erpProducts: {
    model: 'product',
    fields: [
      { key: 'name', label: 'Product Name', type: 'text' },
      { key: 'hsnCode', label: 'HSN Code', type: 'text' },
      { key: 'isActive', label: 'Product Active', type: 'boolean' }
    ]
  },
  erpPurchases: {
    model: 'purchase',
    fields: [
      { key: 'supplierInvNo', label: 'Supplier Invoice No', type: 'text' },
      { key: 'notes', label: 'Notes', type: 'textarea' }
    ]
  },
  erpSales: {
    model: 'salesInvoice',
    fields: [
      { key: 'customerName', label: 'Customer Name', type: 'text' },
      { key: 'placeOfSupply', label: 'Place of Supply', type: 'text' },
      { key: 'notes', label: 'Notes', type: 'textarea' }
    ]
  },
  erpExpenses: {
    model: 'expense',
    fields: [
      { key: 'title', label: 'Expense Title', type: 'text' },
      { key: 'category', label: 'Category', type: 'text' }
    ]
  },
  erpAttendance: {
    model: 'attendance',
    fields: [
      { key: 'employeeName', label: 'Employee Name', type: 'text' },
      { key: 'status', label: 'Approval Status', type: 'select', options: ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CORRECTION_REQUESTED', 'CANCELLED'] }
    ]
  },
  erpSuppliers: {
    model: 'supplier',
    fields: [
      { key: 'name', label: 'Supplier Name', type: 'text' },
      { key: 'phone', label: 'Phone', type: 'text' },
      { key: 'gstin', label: 'GSTIN', type: 'text' }
    ]
  },
  // BILLNITI
  qbProfiles: {
    model: 'quickBillingProfile',
    fields: [
      { key: 'fullName', label: 'Owner Name', type: 'text' },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'isActive', label: 'Profile Active', type: 'boolean' }
    ]
  },
  qbBusinesses: {
    model: 'billingBusiness',
    fields: [
      { key: 'businessName', label: 'Business Name', type: 'text' },
      { key: 'ownerName', label: 'Owner Name', type: 'text' },
      { key: 'city', label: 'City', type: 'text' },
      { key: 'state', label: 'State', type: 'text' },
      { key: 'gstStatus', label: 'GST Status', type: 'select', options: ['REGULAR', 'COMPOSITION', 'UNREGISTERED'] },
      { key: 'gstin', label: 'GSTIN', type: 'text' },
      { key: 'isActive', label: 'Business Active', type: 'boolean' }
    ]
  },
  qbCustomers: {
    model: 'billingCustomer',
    fields: [
      { key: 'name', label: 'Customer Name', type: 'text' },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'email', label: 'Email', type: 'text' },
      { key: 'state', label: 'State', type: 'text' },
      { key: 'gstin', label: 'GSTIN', type: 'text' }
    ]
  },
  qbInvoices: {
    model: 'billingInvoice',
    fields: [
      { key: 'customerName', label: 'Customer Name', type: 'text' },
      { key: 'placeOfSupply', label: 'Place of Supply', type: 'text' },
      { key: 'notes', label: 'Invoice Notes', type: 'textarea' }
    ]
  },
  qbPayments: {
    model: 'billingPayment',
    fields: [
      { key: 'method', label: 'Method', type: 'select', options: ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE'] },
      { key: 'referenceNo', label: 'Reference No', type: 'text' },
      { key: 'notes', label: 'Notes', type: 'textarea' }
    ]
  },
  qbFiles: {
    model: 'billingStoredFile',
    fields: [
      { key: 'fileName', label: 'File Name', type: 'text' },
      { key: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'ARCHIVED'] }
    ]
  },
  // PUBLIC WEBSITE
  pubLeads: {
    model: 'publicWebsiteLead',
    fields: [
      { key: 'name', label: 'Lead Name', type: 'text' },
      { key: 'companyName', label: 'Company Name', type: 'text' },
      { key: 'mobile', label: 'Mobile', type: 'text' },
      { key: 'portalInterest', label: 'Portal Interest', type: 'select', options: ['ALL', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE'] },
      { key: 'status', label: 'Status', type: 'select', options: ['NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED', 'ARCHIVED'] },
      { key: 'notes', label: 'Follow-up Notes', type: 'textarea' }
    ]
  },
  pubVisits: {
    model: 'publicWebsiteVisit',
    fields: [
      { key: 'pagePath', label: 'Page Path', type: 'text' },
      { key: 'utmCampaign', label: 'UTM Campaign', type: 'text' }
    ]
  },
  pubAds: {
    model: 'platformAdvertisement',
    fields: [
      { key: 'name', label: 'Campaign Name', type: 'text' },
      { key: 'title', label: 'Headline', type: 'text' },
      { key: 'description', label: 'Description', type: 'textarea' },
      { key: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'PAUSED', 'SCHEDULED', 'EXPIRED'] },
      { key: 'priority', label: 'Priority', type: 'number' },
      { key: 'rotationSeconds', label: 'Rotation Seconds', type: 'number' }
    ]
  },
  pubReleases: {
    model: 'softwareRelease',
    fields: [
      { key: 'version', label: 'Version', type: 'text' },
      { key: 'title', label: 'Release Title', type: 'text' },
      { key: 'description', label: 'Release Notes', type: 'textarea' },
      { key: 'deploymentStatus', label: 'Status', type: 'select', options: ['DEPLOYED', 'SCHEDULED', 'ROLLED_BACK'] },
      { key: 'visibility', label: 'Visibility', type: 'select', options: ['PUBLIC', 'INTERNAL'] }
    ]
  }
};

const CLASSIC_GROUP_TO_DATASET = {
  users: 'erpUsers',
  pro_users: 'proUsers',
  qb_profiles: 'qbProfiles',
  companies: 'erpCompanies',
  branches: 'erpBranches',
  warehouses: 'erpBranches',
  pro_workspaces: 'proWorkspaces',
  pro_clients: 'proClients',
  pro_audits: 'proAudits',
  pro_financials: 'proFinancials',
  invoices: 'qbInvoices',
  customers: 'qbCustomers',
  suppliers: 'erpSuppliers',
  files: 'qbFiles'
};

async function applyDatasetPatch(datasetKey, id, payload, actor, ip) {
  const spec = DATASET_EDIT_SPECS[datasetKey];
  if (!spec) throw new AppError('This record type is read-only for compliance safety', 400, 'SA_RECORD_READONLY');

  const updateData = {};
  for (const field of spec.fields) {
    if (payload[field.key] === undefined) continue;
    const rawVal = payload[field.key];
    if (field.type === 'boolean') {
      updateData[field.key] = Boolean(rawVal === true || rawVal === 'true');
    } else if (field.type === 'number') {
      const n = Number(rawVal);
      if (Number.isFinite(n)) updateData[field.key] = n;
    } else {
      updateData[field.key] = rawVal === null ? null : String(rawVal).trim();
    }
  }

  if (Object.keys(updateData).length === 0) {
    throw new AppError('No editable fields submitted', 400, 'SA_NO_CHANGES');
  }

  const updated = await prisma[spec.model].update({ where: { id }, data: updateData });
  await recordPlatformAudit(prisma, {
    actorAdminId: actor.id,
    actorName: actor.fullName,
    portalKey: 'SUPER_ADMIN',
    moduleKey: 'DATABASE',
    action: `DB_RECORD_EDITED_${datasetKey.toUpperCase()}`,
    targetType: spec.model,
    targetId: id,
    detailsJson: updateData,
    ipAddress: ip
  });
  return updated;
}

router.get('/database/portal/:portalKey', requireSaPermission('Database', 'view'), async (req, res, next) => {
  try {
    const portalKey = String(req.params.portalKey).toUpperCase();
    const datasets = PORTAL_DATASETS[portalKey];
    if (!datasets) throw new AppError('Invalid portal key for database explorer', 400, 'SA_INVALID_PORTAL');

    const datasetKey = req.query.dataset && datasets.some((d) => d.key === req.query.dataset)
      ? String(req.query.dataset)
      : datasets[0].key;
    const range = String(req.query.range || 'all');
    const dateFilter = resolveDateRangeFilter(range, req.query.fromDate, req.query.toDate);
    const search = String(req.query.search || '');
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize || 25)));

    const allRows = await fetchDatasetRows(datasetKey, { search, dateFilter, take: 250 });
    const startIdx = (page - 1) * pageSize;
    const paged = allRows.slice(startIdx, startIdx + pageSize);

    res.json({
      portalKey,
      datasets,
      activeDataset: datasetKey,
      editableFields: DATASET_EDIT_SPECS[datasetKey]?.fields || [],
      totalRecords: allRows.length,
      page,
      pageSize,
      records: paged
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/database/portal/:portalKey/records/:datasetKey/:id', requireSaPermission('Database', 'edit'), async (req, res, next) => {
  try {
    const { datasetKey, id } = req.params;
    const updated = await applyDatasetPatch(datasetKey, id, req.body || {}, req.superAdmin, req.ip);
    res.json({ updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/database/records/:groupKey/:id', requireSaPermission('Database', 'edit'), async (req, res, next) => {
  try {
    const datasetKey = CLASSIC_GROUP_TO_DATASET[req.params.groupKey];
    if (!datasetKey) throw new AppError('Classic group is read-only', 400, 'SA_GROUP_READONLY');
    const updated = await applyDatasetPatch(datasetKey, req.params.id, req.body || {}, req.superAdmin, req.ip);
    res.json({ updated });
  } catch (err) {
    next(err);
  }
});

router.get('/database/classic-edit-fields/:groupKey', requireSaPermission('Database', 'view'), (req, res) => {
  const datasetKey = CLASSIC_GROUP_TO_DATASET[req.params.groupKey];
  res.json({ fields: datasetKey ? (DATASET_EDIT_SPECS[datasetKey]?.fields || []) : [] });
});

router.get('/database/portal/:portalKey/export', requireSaPermission('Database', 'export'), async (req, res, next) => {
  try {
    const portalKey = String(req.params.portalKey).toUpperCase();
    const datasets = PORTAL_DATASETS[portalKey];
    if (!datasets) throw new AppError('Invalid portal key', 400, 'SA_INVALID_PORTAL');
    const datasetKey = req.query.dataset && datasets.some((d) => d.key === req.query.dataset)
      ? String(req.query.dataset)
      : datasets[0].key;
    const format = String(req.query.format || 'csv').toLowerCase();
    const rows = await fetchDatasetRows(datasetKey, { search: req.query.search || '', take: 500 });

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
// 2. SOFTWARE UPDATES & VERSION RELEASES
// ============================================================================

router.get('/releases', requireSaPermission('Updates', 'view'), async (req, res, next) => {
  try {
    const portal = req.query.portal ? String(req.query.portal).toUpperCase() : 'ALL';
    const changeType = req.query.changeType ? String(req.query.changeType).toUpperCase() : 'ALL';
    const search = String(req.query.search || '').trim();

    const where = {
      ...(portal !== 'ALL' ? { portalKey: portal } : {}),
      ...(changeType !== 'ALL' ? { changeType } : {}),
      ...(search ? {
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { version: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } }
        ]
      } : {})
    };

    const releases = await prisma.softwareRelease.findMany({ where, orderBy: [{ releaseDate: 'desc' }, { createdAt: 'desc' }], take: 200 });
    const latestByPortal = {};
    for (const pk of ['PLATFORM', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE']) {
      latestByPortal[pk] = await prisma.softwareRelease.findFirst({ where: { portalKey: pk }, orderBy: { releaseDate: 'desc' } });
    }
    res.json({ releases, latestByPortal });
  } catch (err) {
    next(err);
  }
});

router.post('/releases', requireSaPermission('Updates', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      portalKey: z.enum(['PLATFORM', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE']),
      version: z.string().min(2),
      title: z.string().min(3),
      description: z.string().min(5),
      changeType: z.enum(['NEW_FEATURE', 'UI_IMPROVEMENT', 'BUG_FIX', 'SECURITY_PATCH', 'PERFORMANCE', 'DB_MIGRATION', 'API_UPDATE', 'CONFIG_UPDATE']),
      category: z.string().default('RELEASE'),
      visibility: z.enum(['PUBLIC', 'INTERNAL']).default('PUBLIC'),
      deploymentStatus: z.enum(['DEPLOYED', 'SCHEDULED', 'ROLLED_BACK']).default('DEPLOYED'),
      rollbackAvailable: z.boolean().default(true),
      releaseDate: z.string().optional()
    }).parse(req.body);

    const created = await prisma.softwareRelease.create({
      data: {
        ...body,
        releaseDate: body.releaseDate ? new Date(body.releaseDate) : new Date(),
        updatedByName: req.superAdmin.fullName
      }
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: body.portalKey,
      moduleKey: 'RELEASES',
      action: 'SOFTWARE_RELEASE_PUBLISHED',
      targetType: 'SoftwareRelease',
      targetId: created.id,
      detailsJson: { version: body.version, changeType: body.changeType },
      ipAddress: req.ip
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/releases/:id', requireSaPermission('Updates', 'edit'), async (req, res, next) => {
  try {
    const body = z.object({
      deploymentStatus: z.enum(['DEPLOYED', 'SCHEDULED', 'ROLLED_BACK']).optional(),
      visibility: z.enum(['PUBLIC', 'INTERNAL']).optional(),
      title: z.string().min(3).optional(),
      description: z.string().min(5).optional()
    }).parse(req.body);
    const updated = await prisma.softwareRelease.update({ where: { id: req.params.id }, data: body });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 3. USER FULL PROFILE DETAIL VIEW (Subscriptions, Storage, Payments, Offers, Logins)
// ============================================================================

router.get('/users/:portalKey/:userId/detail', requireSaPermission('Users', 'view'), async (req, res, next) => {
  try {
    const portalKey = String(req.params.portalKey).toUpperCase();
    const userId = req.params.userId;

    let profile = null;
    let businesses = [];
    let loginHistory = [];
    let employees = [];
    let physicalUsedBytes = 0;

    if (portalKey === 'WAREHOUSE_ERP') {
      const u = await prisma.user.findUnique({
        where: { id: userId },
        include: { company: true, role: true, sessions: { orderBy: { createdAt: 'desc' }, take: 15 } }
      });
      if (!u) throw new AppError('ERP User not found', 404, 'SA_USER_NOT_FOUND');
      profile = { id: u.id, uid: u.uid, fullName: u.fullName, email: u.email, mobile: u.mobile, role: u.role?.name || u.userType, status: u.isActive && !u.isDeleted ? 'ACTIVE' : 'SUSPENDED', registrationDate: u.createdAt, lastLoginAt: u.lastLoginAt, portalKey };
      if (u.company) {
        businesses = [{ id: u.company.id, name: u.company.name, code: u.company.companyCode }];
        employees = await prisma.user.findMany({ where: { companyId: u.company.id }, select: { id: true, uid: true, fullName: true, email: true, userType: true, isActive: true }, take: 50 });
      }
      loginHistory = u.sessions || [];
    } else if (portalKey === 'CA_AUDIT') {
      const u = await prisma.proUser.findUnique({
        where: { id: userId },
        include: { workspace: true, role: true, sessions: { orderBy: { createdAt: 'desc' }, take: 15 } }
      });
      if (!u) throw new AppError('CA Portal User not found', 404, 'SA_USER_NOT_FOUND');
      profile = { id: u.id, uid: u.employeeId, fullName: u.fullName, email: u.email, mobile: u.mobile, role: u.role?.name || u.roleKey, status: u.isActive && !u.isDeleted ? 'ACTIVE' : 'SUSPENDED', registrationDate: u.createdAt, lastLoginAt: u.lastLoginAt, portalKey };
      if (u.workspace) {
        businesses = [{ id: u.workspace.id, name: u.workspace.firmName, code: u.workspace.workspaceCode }];
        employees = await prisma.proUser.findMany({ where: { workspaceId: u.workspace.id }, select: { id: true, employeeId: true, fullName: true, email: true, roleKey: true, isActive: true }, take: 50 });
        const docAgg = await prisma.proClientDocument.aggregate({ where: { workspaceId: u.workspace.id, isDeleted: false }, _sum: { fileSize: true } });
        physicalUsedBytes = docAgg._sum.fileSize || 0;
      }
      loginHistory = u.sessions || [];
    } else if (portalKey === 'BILLNITI') {
      const u = await prisma.quickBillingProfile.findUnique({
        where: { id: userId },
        include: { ownedBusinesses: true, sessions: { orderBy: { createdAt: 'desc' }, take: 15 } }
      });
      if (!u) throw new AppError('BillNiti User not found', 404, 'SA_USER_NOT_FOUND');
      profile = { id: u.id, uid: u.sourcePortal, fullName: u.fullName, email: u.email, mobile: u.mobile, role: 'Quick Billing Owner', status: u.isActive ? 'ACTIVE' : 'SUSPENDED', registrationDate: u.createdAt, lastLoginAt: u.lastLoginAt, portalKey };
      businesses = u.ownedBusinesses.map((b) => ({ id: b.id, name: b.businessName, code: b.businessCode, gstStatus: b.gstStatus }));
      if (businesses.length) {
        const fileAgg = await prisma.billingStoredFile.aggregate({ where: { businessId: { in: businesses.map((b) => b.id) }, status: { not: 'DELETED' } }, _sum: { fileSize: true } });
        physicalUsedBytes = fileAgg._sum.fileSize || 0;
      }
      loginHistory = u.sessions || [];
    } else {
      throw new AppError('Detail inspection currently supports WAREHOUSE_ERP, CA_AUDIT, and BILLNITI users', 400, 'SA_INVALID_PORTAL');
    }

    const [subscriptions, payments, offerAllocations, referrals, storageAllocations, activityLogs] = await Promise.all([
      prisma.platformSubscription.findMany({ where: { OR: [{ userId }, { ownerEmail: profile.email }] }, orderBy: { createdAt: 'desc' } }),
      prisma.platformPaymentTransaction.findMany({ where: { OR: [{ userId }, { payerEmail: profile.email }] }, orderBy: { createdAt: 'desc' }, take: 25 }),
      prisma.platformOfferAllocation.findMany({ where: { OR: [{ userId }, { targetEmail: profile.email }] }, include: { offer: true }, orderBy: { createdAt: 'desc' } }),
      prisma.platformReferral.findMany({ where: { OR: [{ referrerEmail: profile.email }, { referredEmail: profile.email }] }, orderBy: { createdAt: 'desc' } }),
      prisma.platformStorageAllocation.findMany({ where: { OR: [{ ownerId: userId }, { ownerEmail: profile.email }] }, orderBy: { createdAt: 'desc' } }),
      prisma.platformAuditLog.findMany({ where: { OR: [{ targetId: userId }, { actorName: profile.fullName }] }, orderBy: { createdAt: 'desc' }, take: 25 })
    ]);

    const activeQuotaMb = storageAllocations.filter((s) => s.status === 'ACTIVE').reduce((sum, s) => sum + s.totalAllocatedMb, 0) || 1024;
    const usedMb = Number((physicalUsedBytes / (1024 * 1024)).toFixed(2));

    res.json({
      profile,
      businesses,
      employees,
      subscription: subscriptions[0] || null,
      subscriptions,
      storage: { usedBytes: physicalUsedBytes, usedMb, allocatedMb: activeQuotaMb, allocations: storageAllocations },
      payments,
      offerAllocations,
      referrals,
      loginHistory,
      activityLogs
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 4. PLATFORM EMPLOYEES, DESIGNATIONS & RBAC PERMISSION MATRIX
// ============================================================================

router.get('/designations', requireSaPermission('Employees', 'view'), async (_req, res, next) => {
  try {
    const designations = await prisma.platformDesignation.findMany({
      include: { _count: { select: { employees: true } } },
      orderBy: { name: 'asc' }
    });
    res.json({ designations, features: SA_FEATURES });
  } catch (err) {
    next(err);
  }
});

router.post('/designations', requireSaPermission('Employees', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      code: z.string().min(2).max(24),
      name: z.string().min(2).max(80),
      description: z.string().optional().nullable(),
      defaultPermissionsJson: z.record(z.any()).default({})
    }).parse(req.body);
    const created = await prisma.platformDesignation.create({
      data: { ...body, code: body.code.trim().toUpperCase() }
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/designations/:id', requireSaPermission('Employees', 'edit'), async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(2).optional(),
      description: z.string().optional().nullable(),
      defaultPermissionsJson: z.record(z.any()).optional(),
      isActive: z.boolean().optional()
    }).parse(req.body);
    const updated = await prisma.platformDesignation.update({ where: { id: req.params.id }, data: body });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

const portalAssignmentSchema = z.object({
  portalKey: z.enum(['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE']),
  modules: z.array(z.string()).default([]),
  permissions: z.record(z.any()).default({}),
  readOnly: z.boolean().default(false),
  accessType: z.enum(['PERMANENT', 'TEMPORARY']).default('PERMANENT'),
  validFrom: z.string().optional().nullable(),
  validUntil: z.string().optional().nullable()
});

async function generateUniqueEmpCode(customCode) {
  if (customCode && customCode.trim()) return customCode.trim().toUpperCase();
  const rows = await prisma.platformEmployee.findMany({ select: { employeeCode: true } });
  let maxNum = 0;
  for (const r of rows) {
    const m = /^EMP-(\d+)$/i.exec(r.employeeCode || '');
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `EMP-${String(maxNum + 1).padStart(4, '0')}`;
}

function sanitizePlatformEmployee(emp, computed) {
  const { passwordHash: _ph, ...rest } = emp;
  return {
    ...rest,
    assignedPortals: computed.assignedPortals,
    assignedPortalsJson: computed.assignedPortals,
    portalAccesses: computed.portalAccesses,
    activePortalMap: computed.activePortalMap
  };
}

router.get('/portal-super-employees', requireSaPermission('Employees', 'view'), async (req, res, next) => {
  try {
    const portalKey = normalizePortalKey(req.query.portalKey || 'PUBLIC_WEBSITE') || 'PUBLIC_WEBSITE';
    assertEmployeePortalAccess(req.superAdmin, portalKey, 'view');
    const superEmployees = await getSuperEmployeesForPortal(portalKey);
    res.json({ portalKey, superEmployees });
  } catch (err) {
    next(err);
  }
});

router.get('/employees', requireSaPermission('Employees', 'view'), async (req, res, next) => {
  try {
    const portal = req.query.portal ? String(req.query.portal).toUpperCase() : 'ALL';
    const statusFilter = req.query.status ? String(req.query.status).toUpperCase() : 'ALL';
    const search = req.query.search ? String(req.query.search).trim().toLowerCase() : '';

    if (portal !== 'ALL' && req.superAdmin.accountType === 'EMPLOYEE') {
      assertEmployeePortalAccess(req.superAdmin, portal, 'view');
    }

    const [employees, designations] = await Promise.all([
      prisma.platformEmployee.findMany({
        include: { designation: true, portalAccesses: { orderBy: { createdAt: 'asc' } } },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.platformDesignation.findMany({ orderBy: { name: 'asc' } })
    ]);

    const enriched = [];
    const portalCounts = { CA_AUDIT: 0, WAREHOUSE_ERP: 0, BILLNITI: 0, PUBLIC_WEBSITE: 0 };
    let activeCount = 0;
    let inactiveCount = 0;

    for (const emp of employees) {
      const computed = await syncAndComputeEmployeeAccess(emp, { syncDb: true });
      if (emp.status === 'ACTIVE') {
        activeCount += 1;
        for (const pk of computed.assignedPortals) {
          if (portalCounts[pk] !== undefined) portalCounts[pk] += 1;
        }
      } else {
        inactiveCount += 1;
      }
      enriched.push(sanitizePlatformEmployee(emp, computed));
    }

    const filtered = enriched.filter((e) => {
      if (portal !== 'ALL' && !e.assignedPortals.includes(portal)) return false;
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (search) {
        const hay = `${e.employeeCode} ${e.fullName} ${e.email} ${e.mobile || ''} ${e.department || ''} ${e.designation?.name || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    res.json({
      employees: filtered,
      designations,
      features: SA_FEATURES,
      portalModulesCatalog: PORTAL_MODULES_CATALOG,
      stats: {
        total: enriched.length,
        active: activeCount,
        inactive: inactiveCount,
        portalCounts
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/employees', requireSaPermission('Employees', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      employeeCode: z.string().min(3).max(24).optional(),
      fullName: z.string().min(2),
      email: z.string().email(),
      mobile: z.string().optional().nullable(),
      password: z.string().min(6),
      designationId: z.string().optional().nullable(),
      department: z.string().default('Operations'),
      assignedPortals: z.array(z.string()).optional(),
      assignedModules: z.array(z.string()).default([]),
      portalAssignments: z.array(portalAssignmentSchema).optional(),
      permissionsMatrix: z.record(z.any()).optional(),
      reportingManagerName: z.string().optional().nullable()
    }).parse(req.body);

    const normalizedEmail = body.email.trim().toLowerCase();
    const dupEmail = await prisma.platformEmployee.findUnique({ where: { email: normalizedEmail } });
    if (dupEmail) throw new AppError('A Super Employee with this email already exists', 409, 'SA_EMP_EMAIL_EXISTS');

    const assignments = Array.isArray(body.portalAssignments) && body.portalAssignments.length > 0
      ? body.portalAssignments
      : (body.assignedPortals && body.assignedPortals.length > 0 ? body.assignedPortals : FOUR_PORTAL_KEYS)
          .map((pk) => normalizePortalKey(pk))
          .filter(Boolean)
          .map((pk) => ({
            portalKey: pk,
            modules: body.assignedModules || [],
            permissions: {},
            readOnly: false,
            accessType: 'PERMANENT',
            validFrom: null,
            validUntil: null
          }));

    if (assignments.length === 0) {
      throw new AppError('Assign at least one portal to the Super Employee', 400, 'SA_PORTAL_REQUIRED');
    }

    const empCode = await generateUniqueEmpCode(body.employeeCode);
    let matrix = body.permissionsMatrix;
    if (!matrix && body.designationId) {
      const des = await prisma.platformDesignation.findUnique({ where: { id: body.designationId } });
      if (des) matrix = des.defaultPermissionsJson;
    }

    const activePortalKeys = assignments.map((a) => a.portalKey);
    const allModules = [...new Set(assignments.flatMap((a) => a.modules || []).concat(body.assignedModules || []))];
    const passwordHash = await bcrypt.hash(body.password, 10);

    const created = await prisma.$transaction(async (tx) => {
      const emp = await tx.platformEmployee.create({
        data: {
          employeeCode: empCode,
          fullName: body.fullName.trim(),
          email: normalizedEmail,
          mobile: body.mobile || null,
          passwordHash,
          designationId: body.designationId || null,
          department: body.department,
          isSuperEmployee: true,
          assignedPortalsJson: activePortalKeys,
          assignedModulesJson: allModules,
          permissionsMatrixJson: matrix || {},
          reportingManagerName: body.reportingManagerName || req.superAdmin.fullName
        }
      });

      for (const a of assignments) {
        await tx.platformEmployeePortalAccess.create({
          data: {
            employeeId: emp.id,
            portalKey: a.portalKey,
            modulesJson: a.modules || [],
            permissionsJson: a.permissions || {},
            readOnly: Boolean(a.readOnly),
            accessType: a.accessType || 'PERMANENT',
            validFrom: a.validFrom ? new Date(a.validFrom) : null,
            validUntil: a.validUntil ? new Date(a.validUntil) : null,
            status: 'ACTIVE',
            assignedByName: req.superAdmin.fullName
          }
        });
      }

      return tx.platformEmployee.findUnique({
        where: { id: emp.id },
        include: { designation: true, portalAccesses: true }
      });
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.accountType === 'SUPER_ADMIN' ? req.superAdmin.id : null,
      actorType: req.superAdmin.accountType || 'SUPER_ADMIN',
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      moduleKey: 'EMPLOYEES',
      action: 'SUPER_EMPLOYEE_CREATED',
      targetType: 'PlatformEmployee',
      targetId: created.id,
      detailsJson: {
        employeeCode: empCode,
        portals: activePortalKeys,
        actorEmployeeId: req.superAdmin.accountType === 'EMPLOYEE' ? req.superAdmin.id : undefined
      },
      ipAddress: req.ip
    });

    const computed = await syncAndComputeEmployeeAccess(created, { syncDb: false });
    res.status(201).json(sanitizePlatformEmployee(created, computed));
  } catch (err) {
    next(err);
  }
});

router.patch('/employees/:id', requireSaPermission('Employees', 'edit'), async (req, res, next) => {
  try {
    if (req.superAdmin.accountType === 'EMPLOYEE' && req.params.id === req.superAdmin.id) {
      throw new AppError(
        'Security policy violation: Employees cannot modify their own role, permissions, or portal assignments',
        403,
        'SA_SELF_ESCALATION_BLOCKED'
      );
    }

    const existing = await prisma.platformEmployee.findUnique({
      where: { id: req.params.id },
      include: { portalAccesses: true }
    });
    if (!existing) throw new AppError('Employee not found', 404, 'SA_EMP_NOT_FOUND');

    const body = z.object({
      fullName: z.string().min(2).optional(),
      mobile: z.string().optional().nullable(),
      designationId: z.string().optional().nullable(),
      department: z.string().optional(),
      assignedPortals: z.array(z.string()).optional(),
      assignedModules: z.array(z.string()).optional(),
      portalAssignments: z.array(portalAssignmentSchema).optional(),
      permissionsMatrix: z.record(z.any()).optional(),
      reportingManagerName: z.string().optional().nullable(),
      status: z.enum(['ACTIVE', 'SUSPENDED', 'INACTIVE']).optional(),
      newPassword: z.string().min(6).optional()
    }).parse(req.body);

    const data = {};
    if (body.fullName) data.fullName = body.fullName.trim();
    if (body.mobile !== undefined) data.mobile = body.mobile;
    if (body.designationId !== undefined) data.designationId = body.designationId;
    if (body.department) data.department = body.department;
    if (body.permissionsMatrix) data.permissionsMatrixJson = body.permissionsMatrix;
    if (body.reportingManagerName !== undefined) data.reportingManagerName = body.reportingManagerName;
    if (body.status) {
      data.status = body.status;
      if (body.status !== 'ACTIVE') {
        data.tokenVersion = { increment: 1 };
        await prisma.platformEmployeeSession.updateMany({
          where: { employeeId: existing.id, revokedAt: null },
          data: { revokedAt: new Date() }
        });
      }
    }
    if (body.newPassword) {
      data.passwordHash = await bcrypt.hash(body.newPassword, 10);
      data.tokenVersion = { increment: 1 };
    }

    const normalizedAssignments = Array.isArray(body.portalAssignments)
      ? body.portalAssignments
      : (Array.isArray(body.assignedPortals)
          ? body.assignedPortals
              .map((pk) => normalizePortalKey(pk))
              .filter(Boolean)
              .map((pk) => ({
                portalKey: pk,
                modules: body.assignedModules || existing.assignedModulesJson || [],
                permissions: {},
                readOnly: false,
                accessType: 'PERMANENT',
                validFrom: null,
                validUntil: null
              }))
          : null);

    if (normalizedAssignments) {
      const nextPortalKeys = normalizedAssignments.map((a) => a.portalKey);
      data.assignedPortalsJson = nextPortalKeys;
      data.assignedModulesJson = [...new Set(normalizedAssignments.flatMap((a) => a.modules || []).concat(body.assignedModules || []))];
    } else if (body.assignedModules) {
      data.assignedModulesJson = body.assignedModules;
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.platformEmployee.update({ where: { id: existing.id }, data });

      if (normalizedAssignments) {
        const nextSet = new Set(normalizedAssignments.map((a) => a.portalKey));
        // Revoke portals not included in nextSet
        await tx.platformEmployeePortalAccess.updateMany({
          where: { employeeId: existing.id, portalKey: { notIn: [...nextSet] }, status: 'ACTIVE' },
          data: { status: 'REVOKED', revokedByName: req.superAdmin.fullName, revokedAt: new Date() }
        });

        for (const a of normalizedAssignments) {
          await tx.platformEmployeePortalAccess.upsert({
            where: { employeeId_portalKey: { employeeId: existing.id, portalKey: a.portalKey } },
            create: {
              employeeId: existing.id,
              portalKey: a.portalKey,
              modulesJson: a.modules || [],
              permissionsJson: a.permissions || {},
              readOnly: Boolean(a.readOnly),
              accessType: a.accessType || 'PERMANENT',
              validFrom: a.validFrom ? new Date(a.validFrom) : null,
              validUntil: a.validUntil ? new Date(a.validUntil) : null,
              status: 'ACTIVE',
              assignedByName: req.superAdmin.fullName
            },
            update: {
              modulesJson: a.modules || [],
              permissionsJson: a.permissions || {},
              readOnly: Boolean(a.readOnly),
              accessType: a.accessType || 'PERMANENT',
              validFrom: a.validFrom ? new Date(a.validFrom) : null,
              validUntil: a.validUntil ? new Date(a.validUntil) : null,
              status: 'ACTIVE',
              revokedAt: null,
              revokedByName: null,
              assignedByName: req.superAdmin.fullName
            }
          });
        }
      }

      return tx.platformEmployee.findUnique({
        where: { id: existing.id },
        include: { designation: true, portalAccesses: { orderBy: { createdAt: 'asc' } } }
      });
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.accountType === 'SUPER_ADMIN' ? req.superAdmin.id : null,
      actorType: req.superAdmin.accountType || 'SUPER_ADMIN',
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      moduleKey: 'EMPLOYEES',
      action: 'SUPER_EMPLOYEE_UPDATED',
      targetType: 'PlatformEmployee',
      targetId: updated.id,
      detailsJson: {
        employeeCode: updated.employeeCode,
        updatedFields: Object.keys(body).filter((k) => k !== 'newPassword'),
        portals: normalizedAssignments ? normalizedAssignments.map((a) => a.portalKey) : undefined
      },
      ipAddress: req.ip
    });

    const computed = await syncAndComputeEmployeeAccess(updated, { syncDb: false });
    res.json(sanitizePlatformEmployee(updated, computed));
  } catch (err) {
    next(err);
  }
});

router.post('/employees/:id/revoke-portal', requireSaPermission('Employees', 'edit'), async (req, res, next) => {
  try {
    if (req.superAdmin.accountType === 'EMPLOYEE' && req.params.id === req.superAdmin.id) {
      throw new AppError('Security violation: cannot revoke or modify your own portal access', 403, 'SA_SELF_ESCALATION_BLOCKED');
    }
    const { portalKey: rawPortal } = z.object({
      portalKey: z.enum(['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE'])
    }).parse(req.body);

    const existing = await prisma.platformEmployee.findUnique({
      where: { id: req.params.id },
      include: { portalAccesses: true }
    });
    if (!existing) throw new AppError('Employee not found', 404, 'SA_EMP_NOT_FOUND');

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      await tx.platformEmployeePortalAccess.upsert({
        where: { employeeId_portalKey: { employeeId: existing.id, portalKey: rawPortal } },
        create: {
          employeeId: existing.id,
          portalKey: rawPortal,
          status: 'REVOKED',
          revokedByName: req.superAdmin.fullName,
          revokedAt: now
        },
        update: {
          status: 'REVOKED',
          revokedByName: req.superAdmin.fullName,
          revokedAt: now
        }
      });

      const allRows = await tx.platformEmployeePortalAccess.findMany({ where: { employeeId: existing.id } });
      const activeKeys = allRows
        .filter((r) => r.status === 'ACTIVE' && (!r.validUntil || new Date(r.validUntil) >= now))
        .map((r) => r.portalKey);

      return tx.platformEmployee.update({
        where: { id: existing.id },
        data: { assignedPortalsJson: activeKeys },
        include: { designation: true, portalAccesses: { orderBy: { createdAt: 'asc' } } }
      });
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.accountType === 'SUPER_ADMIN' ? req.superAdmin.id : null,
      actorType: req.superAdmin.accountType || 'SUPER_ADMIN',
      actorName: req.superAdmin.fullName,
      portalKey: rawPortal,
      moduleKey: 'EMPLOYEES',
      action: 'SUPER_EMPLOYEE_PORTAL_REVOKED',
      targetType: 'PlatformEmployee',
      targetId: updated.id,
      detailsJson: { employeeCode: updated.employeeCode, revokedPortal: rawPortal },
      ipAddress: req.ip
    });

    const computed = await syncAndComputeEmployeeAccess(updated, { syncDb: false });
    res.json(sanitizePlatformEmployee(updated, computed));
  } catch (err) {
    next(err);
  }
});

router.get('/employees/:id/activity', requireSaPermission('Employees', 'view'), async (req, res, next) => {
  try {
    const emp = await prisma.platformEmployee.findUnique({
      where: { id: req.params.id },
      select: { id: true, employeeCode: true, fullName: true, email: true }
    });
    if (!emp) throw new AppError('Employee not found', 404, 'SA_EMP_NOT_FOUND');

    const logs = await prisma.platformAuditLog.findMany({
      where: {
        OR: [
          { targetId: emp.id },
          { actorName: emp.fullName, actorType: 'EMPLOYEE' },
          { actorName: emp.employeeCode }
        ]
      },
      orderBy: { createdAt: 'desc' },
      take: 150
    });
    res.json({ employee: emp, logs });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 5. ACTIVITY FEED & EXPORTS
// ============================================================================

router.get('/activity', requireSaPermission('Activity', 'view'), async (req, res, next) => {
  try {
    const { portal = 'ALL', status = 'ALL', search = '', range = '30d', fromDate, toDate } = req.query;
    const upperPortal = String(portal).toUpperCase();
    if (upperPortal !== 'ALL') {
      assertEmployeePortalAccess(req.superAdmin, upperPortal, 'view');
    }
    const dateFilter = resolveDateRangeFilter(String(range), fromDate, toDate);
    const portalWhere = upperPortal !== 'ALL'
      ? { portalKey: upperPortal }
      : (req.superAdmin.accountType === 'EMPLOYEE'
          ? { portalKey: { in: [...(req.superAdmin.assignedPortals || []), 'SUPER_ADMIN'] } }
          : {});

    const where = {
      ...portalWhere,
      ...(status !== 'ALL' ? { status: String(status).toUpperCase() } : {}),
      ...(dateFilter ? { createdAt: dateFilter } : {}),
      ...(search ? {
        OR: [
          { action: { contains: String(search), mode: 'insensitive' } },
          { actorName: { contains: String(search), mode: 'insensitive' } }
        ]
      } : {})
    };
    const logs = await prisma.platformAuditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: 300 });
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

router.get('/activity/export', requireSaPermission('Activity', 'export'), async (req, res, next) => {
  try {
    const format = String(req.query.format || 'csv').toLowerCase();
    const portal = req.query.portal ? String(req.query.portal).toUpperCase() : 'ALL';
    const logs = await prisma.platformAuditLog.findMany({
      where: portal !== 'ALL' ? { portalKey: portal } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 500
    });
    const columns = [
      { header: 'Timestamp', value: (r) => r.createdAt.toISOString(), width: 22 },
      { header: 'Portal', key: 'portalKey', width: 16 },
      { header: 'Actor', key: 'actorName', width: 22 },
      { header: 'Actor Type', key: 'actorType', width: 14 },
      { header: 'Action', key: 'action', width: 28 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'IP Address', key: 'ipAddress', width: 16 }
    ];
    if (format === 'xlsx') {
      const buf = await buildExcelBuffer({ sheetName: 'Activity', title: `Activity Logs (${portal})`, columns, rows: logs });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="activity-${portal.toLowerCase()}.xlsx"`);
      return res.send(buf);
    }
    if (format === 'pdf') {
      const buf = await buildPdfBuffer({ title: `BillMaster Activity Audit (${portal})`, columns, rows: logs });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="activity-${portal.toLowerCase()}.pdf"`);
      return res.send(buf);
    }
    const buf = buildCsvBuffer({ columns, rows: logs });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="activity-${portal.toLowerCase()}.csv"`);
    return res.send(buf);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 6. STORAGE GOVERNANCE, OWNER-WISE ALLOCATIONS & EXTRA STORAGE OFFERS
// ============================================================================

router.get('/storage/governance', requireSaPermission('Storage', 'view'), async (req, res, next) => {
  try {
    const portal = req.query.portal ? String(req.query.portal).toUpperCase() : 'ALL';
    const [allocations, proDocs, qbFiles, platFiles, proWorkspaces, qbBusinesses] = await Promise.all([
      prisma.platformStorageAllocation.findMany({
        where: portal !== 'ALL' ? { portalKey: portal } : undefined,
        orderBy: { createdAt: 'desc' }
      }),
      prisma.proClientDocument.findMany({
        where: { isDeleted: false },
        select: { id: true, workspaceId: true, fileSize: true, mimeType: true }
      }),
      prisma.billingStoredFile.findMany({
        where: { status: { not: 'DELETED' } },
        select: { id: true, businessId: true, fileSize: true, fileType: true }
      }),
      prisma.platformFile.findMany({
        where: { status: { not: 'DELETED' } },
        select: { id: true, portalKey: true, fileSize: true, category: true }
      }),
      prisma.proWorkspace.findMany({ select: { id: true, firmName: true, users: { where: { isOwner: true }, select: { fullName: true, email: true }, take: 1 } } }),
      prisma.billingBusiness.findMany({ select: { id: true, businessName: true, email: true, ownerProfile: { select: { fullName: true, email: true } } } })
    ]);

    const diskStats = {
      BILLNITI: getDirStats(QB_UPLOAD_DIR),
      CA_AUDIT: getDirStats(PRO_VAULT_ROOT),
      PLATFORM: getDirStats(PLATFORM_UPLOAD_DIR)
    };

    const physicalTotalBytes = diskStats.BILLNITI.bytes + diskStats.CA_AUDIT.bytes + diskStats.PLATFORM.bytes;
    const dbProBytes = proDocs.reduce((s, d) => s + (d.fileSize || 0), 0);
    const dbQbBytes = qbFiles.reduce((s, f) => s + (f.fileSize || 0), 0);
    const dbPlatBytes = platFiles.reduce((s, f) => s + (f.fileSize || 0), 0);

    // Owner-wise usage rollup
    const allocMap = {};
    for (const a of allocations) {
      const k = a.businessId || a.ownerEmail;
      if (!allocMap[k] || a.status === 'ACTIVE') allocMap[k] = a;
    }

    const ownerUsage = [];
    for (const ws of proWorkspaces) {
      const wsOwner = ws.users?.[0];
      const usedBytes = proDocs.filter((d) => d.workspaceId === ws.id).reduce((s, d) => s + (d.fileSize || 0), 0);
      const alloc = allocMap[ws.id] || allocMap[wsOwner?.email?.toLowerCase()];
      const allocatedMb = alloc && alloc.status === 'ACTIVE' ? alloc.totalAllocatedMb : 1024;
      const usedMb = Number((usedBytes / (1024 * 1024)).toFixed(2));
      ownerUsage.push({
        portalKey: 'CA_AUDIT',
        businessId: ws.id,
        businessName: ws.firmName,
        ownerName: wsOwner?.fullName || ws.firmName,
        ownerEmail: wsOwner?.email || '',
        usedBytes,
        usedMb,
        allocatedMb,
        extraOfferMb: alloc?.extraOfferMb || 0,
        expiresAt: alloc?.expiresAt || null,
        status: usedMb >= allocatedMb ? 'OVER_QUOTA' : usedMb >= allocatedMb * 0.85 ? 'NEAR_LIMIT' : 'WITHIN_LIMIT'
      });
    }

    for (const biz of qbBusinesses) {
      const usedBytes = qbFiles.filter((f) => f.businessId === biz.id).reduce((s, f) => s + (f.fileSize || 0), 0);
      const ownerEmail = biz.ownerProfile?.email || biz.email || '';
      const alloc = allocMap[biz.id] || allocMap[ownerEmail.toLowerCase()];
      const allocatedMb = alloc && alloc.status === 'ACTIVE' ? alloc.totalAllocatedMb : 500;
      const usedMb = Number((usedBytes / (1024 * 1024)).toFixed(2));
      ownerUsage.push({
        portalKey: 'BILLNITI',
        businessId: biz.id,
        businessName: biz.businessName,
        ownerName: biz.ownerProfile?.fullName || biz.businessName,
        ownerEmail,
        usedBytes,
        usedMb,
        allocatedMb,
        extraOfferMb: alloc?.extraOfferMb || 0,
        expiresAt: alloc?.expiresAt || null,
        status: usedMb >= allocatedMb ? 'OVER_QUOTA' : usedMb >= allocatedMb * 0.85 ? 'NEAR_LIMIT' : 'WITHIN_LIMIT'
      });
    }

    const totalAllocatedMb = ownerUsage.reduce((s, o) => s + o.allocatedMb, 0);
    const totalUsedMb = Number((physicalTotalBytes / (1024 * 1024)).toFixed(2));

    res.json({
      summary: {
        physicalTotalBytes,
        physicalUsedMb: totalUsedMb,
        dbTrackedBytes: dbProBytes + dbQbBytes + dbPlatBytes,
        totalAllocatedMb,
        availableQuotaMb: Math.max(0, Number((totalAllocatedMb - totalUsedMb).toFixed(2))),
        portalBreakdown: [
          { portalKey: 'CA_AUDIT', files: proDocs.length, diskBytes: diskStats.CA_AUDIT.bytes, dbBytes: dbProBytes },
          { portalKey: 'BILLNITI', files: qbFiles.length, diskBytes: diskStats.BILLNITI.bytes, dbBytes: dbQbBytes },
          { portalKey: 'PUBLIC_WEBSITE', files: platFiles.filter((p) => p.portalKey === 'PUBLIC_WEBSITE').length, diskBytes: diskStats.PLATFORM.bytes, dbBytes: dbPlatBytes }
        ]
      },
      ownerUsage: portal === 'ALL' ? ownerUsage : ownerUsage.filter((o) => o.portalKey === portal),
      allocations
    });
  } catch (err) {
    next(err);
  }
});

router.post('/storage/allocations', requireSaPermission('Storage', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      portalKey: z.enum(['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE']),
      ownerEmail: z.string().email(),
      ownerName: z.string().min(2),
      businessId: z.string().optional().nullable(),
      businessName: z.string().optional().nullable(),
      baseAllocatedMb: z.coerce.number().int().min(50).default(500),
      extraOfferMb: z.coerce.number().int().min(0).default(0),
      allocationType: z.enum(['PERMANENT', 'TEMPORARY']).default('PERMANENT'),
      durationDays: z.coerce.number().int().min(1).optional(),
      reason: z.string().optional().nullable()
    }).parse(req.body);

    const totalAllocatedMb = body.baseAllocatedMb + body.extraOfferMb;
    const expiresAt = body.allocationType === 'TEMPORARY'
      ? new Date(Date.now() + (body.durationDays || 30) * 86400000)
      : null;

    const created = await prisma.platformStorageAllocation.create({
      data: {
        portalKey: body.portalKey,
        ownerEmail: body.ownerEmail.toLowerCase(),
        ownerName: body.ownerName.trim(),
        businessId: body.businessId || null,
        businessName: body.businessName || body.ownerName.trim(),
        baseAllocatedMb: body.baseAllocatedMb,
        extraOfferMb: body.extraOfferMb,
        totalAllocatedMb,
        allocationType: body.allocationType,
        expiresAt,
        reason: body.reason || 'Admin storage allocation',
        approvedByName: req.superAdmin.fullName
      }
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: body.portalKey,
      moduleKey: 'STORAGE',
      action: 'STORAGE_ALLOCATION_CREATED',
      targetType: 'PlatformStorageAllocation',
      targetId: created.id,
      detailsJson: { totalAllocatedMb, allocationType: body.allocationType },
      ipAddress: req.ip
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/storage/allocations/:id/revoke', requireSaPermission('Storage', 'edit'), async (req, res, next) => {
  try {
    const updated = await prisma.platformStorageAllocation.update({
      where: { id: req.params.id },
      data: { status: 'REVOKED' }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 7. SOFTWARE INFORMATION, FEATURE DIRECTORY & DOCS CMS
// ============================================================================

router.get('/software-info', requireSaPermission('SoftwareInfo', 'view'), async (_req, res, next) => {
  try {
    const [portals, features, docs, latestReleases] = await Promise.all([
      prisma.platformPortal.findMany({ orderBy: { displayOrder: 'asc' } }),
      prisma.platformFeature.findMany({ orderBy: [{ portalKey: 'asc' }, { name: 'asc' }] }),
      prisma.platformDocEntry.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.softwareRelease.findMany({ orderBy: { releaseDate: 'desc' }, take: 20 })
    ]);

    // Count real Prisma models directly from schema.prisma safely
    let prismaModelCount = 0;
    try {
      const schemaPath = path.resolve(process.cwd(), 'prisma/schema.prisma');
      const content = fs.readFileSync(schemaPath, 'utf8');
      prismaModelCount = (content.match(/^model\s+/gm) || []).length;
    } catch { /* ignore */ }

    const technical = {
      platformName: 'BillMaster Enterprise Suite',
      architecture: 'Multi-Portal Modular SaaS (React + Vite + Express + PostgreSQL + Prisma)',
      nodeVersion: process.version,
      prismaModelCount,
      databaseEngine: 'PostgreSQL + Prisma ORM',
      storageDriver: process.env.STORAGE_DRIVER || 'LOCAL_DISK_VAULT',
      environmentChecks: {
        databaseUrlConfigured: Boolean(process.env.DATABASE_URL),
        jwtConfigured: Boolean(process.env.JWT_ACCESS_SECRET),
        smtpConfigured: Boolean(process.env.SMTP_HOST),
        razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID),
        adsenseConfigured: Boolean(process.env.ADSENSE_PUBLISHER_ID)
      }
    };

    res.json({ portals, features, docs, latestReleases, technical });
  } catch (err) {
    next(err);
  }
});

router.post('/software-info/features', requireSaPermission('SoftwareInfo', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      featureKey: z.string().min(3),
      portalKey: z.enum(['PLATFORM', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE']),
      category: z.string().min(2),
      name: z.string().min(2),
      description: z.string().optional().nullable(),
      status: z.enum(['ACTIVE', 'UNDER_DEVELOPMENT', 'COMING_SOON', 'DISABLED', 'DEPRECATED']).default('ACTIVE'),
      versionAdded: z.string().default('2.0.0')
    }).parse(req.body);
    const created = await prisma.platformFeature.create({ data: body });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/software-info/features/:id', requireSaPermission('SoftwareInfo', 'edit'), async (req, res, next) => {
  try {
    const body = z.object({
      status: z.enum(['ACTIVE', 'UNDER_DEVELOPMENT', 'COMING_SOON', 'DISABLED', 'DEPRECATED']).optional(),
      name: z.string().optional(),
      description: z.string().optional().nullable()
    }).parse(req.body);
    const updated = await prisma.platformFeature.update({ where: { id: req.params.id }, data: body });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/software-info/docs', requireSaPermission('SoftwareInfo', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      slug: z.string().min(3),
      portalKey: z.string().default('PLATFORM'),
      category: z.enum(['API', 'ADMIN_GUIDE', 'RELEASE_NOTES', 'ARCHITECTURE', 'SECURITY', 'USER_GUIDE']),
      title: z.string().min(3),
      summary: z.string().optional().nullable(),
      contentMarkdown: z.string().min(5)
    }).parse(req.body);
    const created = await prisma.platformDocEntry.create({
      data: { ...body, authorName: req.superAdmin.fullName }
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.delete('/software-info/docs/:id', requireSaPermission('SoftwareInfo', 'delete'), async (req, res, next) => {
  try {
    await prisma.platformDocEntry.delete({ where: { id: req.params.id } });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 8. NOTIFICATIONS, SUPPORT DESK, SECURITY CENTER & INTEGRATIONS
// ============================================================================

router.get('/notifications', async (req, res, next) => {
  try {
    const portal = req.query.portal ? String(req.query.portal).toUpperCase() : 'ALL';
    const items = await prisma.platformNotification.findMany({
      where: portal !== 'ALL' ? { portalKey: portal } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 100
    });
    res.json({ notifications: items, unreadCount: items.filter((i) => !i.isRead).length });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:id/read', async (req, res, next) => {
  try {
    const updated = await prisma.platformNotification.update({ where: { id: req.params.id }, data: { isRead: true } });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/notifications', requireSaPermission('Control', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      portalKey: z.string().default('PLATFORM'),
      title: z.string().min(2),
      message: z.string().min(2),
      category: z.enum(['SYSTEM', 'EXPIRY', 'REVENUE', 'SECURITY', 'SUPPORT', 'UPDATE']).default('SYSTEM'),
      severity: z.enum(['INFO', 'WARNING', 'CRITICAL', 'SUCCESS']).default('INFO')
    }).parse(req.body);
    const created = await prisma.platformNotification.create({ data: body });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

// Support & Helpdesk
router.get('/support/tickets', requireSaPermission('Support', 'view'), async (req, res, next) => {
  try {
    const portal = req.query.portal ? String(req.query.portal).toUpperCase() : 'ALL';
    const status = req.query.status ? String(req.query.status).toUpperCase() : 'ALL';
    const tickets = await prisma.platformSupportTicket.findMany({
      where: {
        ...(portal !== 'ALL' ? { portalKey: portal } : {}),
        ...(status !== 'ALL' ? { status } : {})
      },
      include: {
        assignedEmployee: { select: { id: true, fullName: true, employeeCode: true } },
        replies: { orderBy: { createdAt: 'asc' } }
      },
      orderBy: { createdAt: 'desc' },
      take: 150
    });
    res.json({ tickets });
  } catch (err) {
    next(err);
  }
});

router.post('/support/tickets', requireSaPermission('Support', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      portalKey: z.enum(['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE']),
      requesterName: z.string().min(2),
      requesterEmail: z.string().email(),
      businessName: z.string().optional().nullable(),
      category: z.enum(['BILLING', 'TECHNICAL', 'ACCESS', 'STORAGE', 'BUG', 'GENERAL']).default('GENERAL'),
      subject: z.string().min(3),
      description: z.string().min(5),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM')
    }).parse(req.body);
    const ticketNo = `TKT-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
    const created = await prisma.platformSupportTicket.create({
      data: { ...body, ticketNo, requesterEmail: body.requesterEmail.toLowerCase() },
      include: { replies: true }
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/support/tickets/:id', requireSaPermission('Support', 'edit'), async (req, res, next) => {
  try {
    const body = z.object({
      status: z.enum(['OPEN', 'IN_PROGRESS', 'WAITING_USER', 'RESOLVED', 'CLOSED']).optional(),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
      assignedEmployeeId: z.string().optional().nullable()
    }).parse(req.body);

    const data = { ...body };
    if (body.assignedEmployeeId) {
      const emp = await prisma.platformEmployee.findUnique({ where: { id: body.assignedEmployeeId } });
      data.assignedToName = emp?.fullName || null;
    }
    if (body.status === 'RESOLVED' || body.status === 'CLOSED') {
      data.resolvedAt = new Date();
    }
    const updated = await prisma.platformSupportTicket.update({
      where: { id: req.params.id },
      data,
      include: { replies: true, assignedEmployee: { select: { id: true, fullName: true, employeeCode: true } } }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/support/tickets/:id/reply', requireSaPermission('Support', 'edit'), async (req, res, next) => {
  try {
    const { message } = z.object({ message: z.string().min(2) }).parse(req.body);
    const reply = await prisma.platformSupportReply.create({
      data: {
        ticketId: req.params.id,
        senderType: req.superAdmin.accountType === 'EMPLOYEE' ? 'EMPLOYEE' : 'SUPER_ADMIN',
        senderName: req.superAdmin.fullName,
        message: message.trim()
      }
    });
    await prisma.platformSupportTicket.update({
      where: { id: req.params.id },
      data: { status: 'IN_PROGRESS' }
    });
    res.status(201).json(reply);
  } catch (err) {
    next(err);
  }
});

// Security Center — Cross-portal active sessions & revocation + failed attempts
router.get('/security/overview', requireSaPermission('Security', 'view'), async (_req, res, next) => {
  try {
    const now = new Date();
    const [saSessions, empSessions, erpSessions, proSessions, qbSessions, failedLogs] = await Promise.all([
      prisma.superAdminSession.findMany({ where: { revokedAt: null, expiresAt: { gt: now } }, include: { admin: { select: { fullName: true, email: true, uid: true } } }, take: 50, orderBy: { createdAt: 'desc' } }),
      prisma.platformEmployeeSession.findMany({ where: { revokedAt: null, expiresAt: { gt: now } }, include: { employee: { select: { fullName: true, email: true, employeeCode: true } } }, take: 50, orderBy: { createdAt: 'desc' } }),
      prisma.userSession.findMany({ where: { revokedAt: null, expiresAt: { gt: now } }, include: { user: { select: { fullName: true, email: true, uid: true } } }, take: 50, orderBy: { createdAt: 'desc' } }),
      prisma.proSession.findMany({ where: { revokedAt: null, expiresAt: { gt: now } }, include: { user: { select: { fullName: true, email: true, employeeId: true } } }, take: 50, orderBy: { createdAt: 'desc' } }),
      prisma.billingSession.findMany({ where: { revokedAt: null, expiresAt: { gt: now } }, include: { profile: { select: { fullName: true, email: true } } }, take: 50, orderBy: { createdAt: 'desc' } }),
      prisma.platformAuditLog.findMany({ where: { status: 'DENIED' }, orderBy: { createdAt: 'desc' }, take: 50 })
    ]);

    const sessions = [
      ...saSessions.map((s) => ({ id: s.id, portalKey: 'SUPER_ADMIN', user: s.admin?.fullName, email: s.admin?.email, ip: s.ipAddress, userAgent: s.userAgent, createdAt: s.createdAt })),
      ...empSessions.map((s) => ({ id: s.id, portalKey: 'SA_EMPLOYEE', user: s.employee?.fullName, email: s.employee?.email, ip: s.ipAddress, userAgent: s.userAgent, createdAt: s.createdAt })),
      ...erpSessions.map((s) => ({ id: s.id, portalKey: 'WAREHOUSE_ERP', user: s.user?.fullName, email: s.user?.email, ip: s.ipAddress, userAgent: s.userAgent, createdAt: s.createdAt })),
      ...proSessions.map((s) => ({ id: s.id, portalKey: 'CA_AUDIT', user: s.user?.fullName, email: s.user?.email, ip: s.ipAddress, userAgent: s.userAgent, createdAt: s.createdAt })),
      ...qbSessions.map((s) => ({ id: s.id, portalKey: 'BILLNITI', user: s.profile?.fullName, email: s.profile?.email, ip: s.ipAddress, userAgent: s.userAgent, createdAt: s.createdAt }))
    ];

    res.json({ sessions, failedAttempts: failedLogs });
  } catch (err) {
    next(err);
  }
});

router.post('/security/sessions/:portalKey/:sessionId/revoke', requireSaPermission('Security', 'edit'), async (req, res, next) => {
  try {
    const { portalKey, sessionId } = req.params;
    const pk = String(portalKey).toUpperCase();
    const now = new Date();
    if (pk === 'SUPER_ADMIN') await prisma.superAdminSession.update({ where: { id: sessionId }, data: { revokedAt: now } });
    else if (pk === 'SA_EMPLOYEE') await prisma.platformEmployeeSession.update({ where: { id: sessionId }, data: { revokedAt: now } });
    else if (pk === 'WAREHOUSE_ERP') await prisma.userSession.update({ where: { id: sessionId }, data: { revokedAt: now } });
    else if (pk === 'CA_AUDIT') await prisma.proSession.update({ where: { id: sessionId }, data: { revokedAt: now } });
    else if (pk === 'BILLNITI') await prisma.billingSession.update({ where: { id: sessionId }, data: { revokedAt: now } });
    else throw new AppError('Invalid session portal', 400, 'SA_INVALID_PORTAL');

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: pk,
      moduleKey: 'SECURITY',
      action: 'SESSION_REVOKED_BY_ADMIN',
      targetId: sessionId,
      ipAddress: req.ip
    });
    res.json({ revoked: true });
  } catch (err) {
    next(err);
  }
});

// Integrations Config (masked secrets, safe metadata only)
router.get('/integrations', requireSaPermission('Integrations', 'view'), async (_req, res, next) => {
  try {
    const integrations = await prisma.platformIntegrationConfig.findMany({ orderBy: { name: 'asc' } });
    res.json({ integrations });
  } catch (err) {
    next(err);
  }
});

router.patch('/integrations/:key', requireSaPermission('Integrations', 'edit'), async (req, res, next) => {
  try {
    const body = z.object({
      isEnabled: z.boolean().optional(),
      status: z.enum(['CONNECTED', 'NOT_CONFIGURED', 'ERROR']).optional(),
      publicConfigJson: z.record(z.any()).optional()
    }).parse(req.body);
    const updated = await prisma.platformIntegrationConfig.update({
      where: { key: req.params.key },
      data: { ...body, lastTestedAt: new Date(), updatedByName: req.superAdmin.fullName }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

export default router;
