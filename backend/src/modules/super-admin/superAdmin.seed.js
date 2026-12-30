import bcrypt from 'bcryptjs';
import { prisma } from '../../config/prisma.js';

let seededOnce = false;

export async function ensurePlatformSeeded() {
  if (seededOnce) return;

  // 1. Ensure default Super Admin exists
  const saEmail = (process.env.SUPER_ADMIN_EMAIL || 'admin@billmaster.in').trim().toLowerCase();
  const saPass = process.env.SUPER_ADMIN_PASSWORD || 'Super@12345';
  const existingAdmin = await prisma.superAdmin.findUnique({ where: { email: saEmail } });
  if (!existingAdmin) {
    const hash = await bcrypt.hash(saPass, 10);
    await prisma.superAdmin.create({
      data: {
        uid: 'SA-0001',
        fullName: 'BillMaster Platform Owner',
        email: saEmail,
        mobile: '9800000001',
        passwordHash: hash,
        role: 'SUPER_ADMIN',
        permissionsJson: ['*'],
        isActive: true
      }
    });
  }

  // 2. Ensure Core Platform Portals exist
  const portalDefs = [
    {
      key: 'PUBLIC_WEBSITE',
      name: 'Public Website & Marketing',
      tagline: 'Enterprise Landing & Feature Showcase',
      description: 'Public landing page, navigation mega-menus, demo modal, FAQs, and portal entry cards.',
      icon: 'Globe',
      routePath: '/',
      loginRoute: '/',
      isEnabled: true,
      showOnHomepage: false,
      allowRegistration: false,
      displayOrder: 0
    },
    {
      key: 'WAREHOUSE_ERP',
      name: 'BillMaster Warehouse & Multi-Branch ERP',
      tagline: 'Inventory, Warehouse Dispatch, Manufacturing & HR',
      description: 'Full multi-branch retail/wholesale/factory ERP with stock transfers, bulk inward, POS billing, accounting, and payroll.',
      icon: 'Warehouse',
      routePath: '/owner/dashboard',
      loginRoute: '/login',
      isEnabled: true,
      showOnHomepage: true,
      allowRegistration: true,
      displayOrder: 1
    },
    {
      key: 'CA_AUDIT',
      name: 'BillMaster Professional (CA & Audit Workspace)',
      tagline: 'Multi-Client Audit, Financials, Statements & Client Portal',
      description: 'Independent CA firm workspace for multi-client financial statements, ratios, bank recon, audit engagements, and client sharing.',
      icon: 'Briefcase',
      routePath: '/professional/dashboard',
      loginRoute: '/professional/login',
      isEnabled: true,
      showOnHomepage: true,
      allowRegistration: true,
      displayOrder: 2
    },
    {
      key: 'BILLNITI',
      name: 'BillNiti Quick Billing',
      tagline: 'Fast GST Tax Invoices, Thermal Bills, Delivery Challans & Credit Notes',
      description: 'Lightweight multi-shop GST billing generator with A4 16-col & thermal PDFs, challans, credit notes, and storage management.',
      icon: 'Receipt',
      routePath: '/quick-billing/dashboard',
      loginRoute: '/quick-billing/auth',
      isEnabled: true,
      showOnHomepage: true,
      allowRegistration: true,
      displayOrder: 3
    }
  ];

  for (const p of portalDefs) {
    await prisma.platformPortal.upsert({
      where: { key: p.key },
      update: {},
      create: p
    });
  }

  // 3. Ensure Default Categories & Modules exist if empty
  const catCount = await prisma.platformCategory.count();
  if (catCount === 0) {
    const categories = [
      { key: 'CAT_PUBLIC', name: 'Public Website', description: 'Marketing pages and portal entrypoints', icon: 'Globe', displayOrder: 1 },
      { key: 'CAT_CA_AUDIT', name: 'CA Audit Portal', description: 'Chartered Accountant and client audit workspace', icon: 'Briefcase', displayOrder: 2 },
      { key: 'CAT_WAREHOUSE_ERP', name: 'Warehouse ERP', description: 'Multi-branch ERP, stock, manufacturing & payroll', icon: 'Warehouse', displayOrder: 3 },
      { key: 'CAT_BILLNITI', name: 'BillNiti Quick Billing', description: 'Simple GST billing, challans & credit notes', icon: 'Receipt', displayOrder: 4 }
    ];
    for (const c of categories) {
      await prisma.platformCategory.create({ data: c });
    }
  }

  const modCount = await prisma.platformModule.count();
  if (modCount === 0) {
    const cats = await prisma.platformCategory.findMany();
    const catByKey = Object.fromEntries(cats.map((c) => [c.key, c.id]));

    const moduleSeeds = [
      // Public Website
      { portalKey: 'PUBLIC_WEBSITE', categoryId: catByKey.CAT_PUBLIC, key: 'pub.homepage', name: 'Homepage', icon: 'Home', routePath: '/', displayOrder: 1, allowedRolesJson: ['PUBLIC'] },
      { portalKey: 'PUBLIC_WEBSITE', categoryId: catByKey.CAT_PUBLIC, key: 'pub.products', name: 'Products Showcase', icon: 'Layers', routePath: '/#features-showcase', displayOrder: 2, allowedRolesJson: ['PUBLIC'] },
      { portalKey: 'PUBLIC_WEBSITE', categoryId: catByKey.CAT_PUBLIC, key: 'pub.pro_overview', name: 'CA Professional Overview', icon: 'Briefcase', routePath: '/professional', displayOrder: 3, allowedRolesJson: ['PUBLIC'] },

      // CA Audit Portal
      { portalKey: 'CA_AUDIT', categoryId: catByKey.CAT_CA_AUDIT, key: 'ca.dashboard', name: 'Dashboard', icon: 'LayoutDashboard', routePath: '/professional/dashboard', displayOrder: 1, allowedRolesJson: ['WORKSPACE_OWNER', 'SENIOR_CA', 'AUDIT_EMPLOYEE', 'REVIEWER'] },
      { portalKey: 'CA_AUDIT', categoryId: catByKey.CAT_CA_AUDIT, key: 'ca.clients', name: 'Clients', icon: 'Building2', routePath: '/professional/clients', displayOrder: 2, allowedRolesJson: ['WORKSPACE_OWNER', 'SENIOR_CA', 'AUDIT_EMPLOYEE', 'REVIEWER'] },
      { portalKey: 'CA_AUDIT', categoryId: catByKey.CAT_CA_AUDIT, key: 'ca.folders', name: 'Folders & Documents', icon: 'FolderLock', routePath: '/professional/documents', displayOrder: 3, allowedRolesJson: ['WORKSPACE_OWNER', 'SENIOR_CA', 'AUDIT_EMPLOYEE'] },
      { portalKey: 'CA_AUDIT', categoryId: catByKey.CAT_CA_AUDIT, key: 'ca.financials', name: 'Financial Entries & Statements', icon: 'Calculator', routePath: '/professional/finance', displayOrder: 4, allowedRolesJson: ['WORKSPACE_OWNER', 'SENIOR_CA', 'AUDIT_EMPLOYEE'] },
      { portalKey: 'CA_AUDIT', categoryId: catByKey.CAT_CA_AUDIT, key: 'ca.audits', name: 'Audit Workspace', icon: 'ClipboardCheck', routePath: '/professional/audits', displayOrder: 5, allowedRolesJson: ['WORKSPACE_OWNER', 'SENIOR_CA', 'AUDIT_EMPLOYEE', 'REVIEWER'] },
      { portalKey: 'CA_AUDIT', categoryId: catByKey.CAT_CA_AUDIT, key: 'ca.reports', name: 'Reports & Client Sharing', icon: 'FileBarChart', routePath: '/professional/reports', displayOrder: 6, allowedRolesJson: ['WORKSPACE_OWNER', 'SENIOR_CA', 'CLIENT_VIEWER'] },

      // Warehouse ERP
      { portalKey: 'WAREHOUSE_ERP', categoryId: catByKey.CAT_WAREHOUSE_ERP, key: 'erp.dashboard', name: 'Dashboard', icon: 'LayoutDashboard', routePath: '/owner/dashboard', displayOrder: 1, allowedRolesJson: ['OWNER', 'MANAGER', 'EMPLOYEE'] },
      { portalKey: 'WAREHOUSE_ERP', categoryId: catByKey.CAT_WAREHOUSE_ERP, key: 'erp.inventory', name: 'Products & Inventory', icon: 'Package', routePath: '/inventory', displayOrder: 2, allowedRolesJson: ['OWNER', 'MANAGER', 'WAREHOUSE_STAFF'] },
      { portalKey: 'WAREHOUSE_ERP', categoryId: catByKey.CAT_WAREHOUSE_ERP, key: 'erp.warehouse', name: 'Warehouse & Dispatch', icon: 'Warehouse', routePath: '/warehouse/dispatch', displayOrder: 3, allowedRolesJson: ['OWNER', 'WAREHOUSE_MANAGER', 'WAREHOUSE_STAFF'] },
      { portalKey: 'WAREHOUSE_ERP', categoryId: catByKey.CAT_WAREHOUSE_ERP, key: 'erp.branches', name: 'Branches & Staff', icon: 'GitBranch', routePath: '/branches', displayOrder: 4, allowedRolesJson: ['OWNER', 'MANAGER'] },
      { portalKey: 'WAREHOUSE_ERP', categoryId: catByKey.CAT_WAREHOUSE_ERP, key: 'erp.suppliers', name: 'Suppliers & Purchases', icon: 'Truck', routePath: '/purchases', displayOrder: 5, allowedRolesJson: ['OWNER', 'PURCHASE_MANAGER'] },
      { portalKey: 'WAREHOUSE_ERP', categoryId: catByKey.CAT_WAREHOUSE_ERP, key: 'erp.sales', name: 'Sales & Billing', icon: 'Receipt', routePath: '/billing/new', displayOrder: 6, allowedRolesJson: ['OWNER', 'CASHIER', 'SALES_EXEC'] },
      { portalKey: 'WAREHOUSE_ERP', categoryId: catByKey.CAT_WAREHOUSE_ERP, key: 'erp.manufacturing', name: 'Manufacturing (BOM)', icon: 'Factory', routePath: '/manufacturing', displayOrder: 7, allowedRolesJson: ['OWNER', 'WAREHOUSE_MANAGER'] },
      { portalKey: 'WAREHOUSE_ERP', categoryId: catByKey.CAT_WAREHOUSE_ERP, key: 'erp.hr', name: 'HR & Payroll', icon: 'Users', routePath: '/hr', displayOrder: 8, allowedRolesJson: ['OWNER', 'MANAGER', 'EMPLOYEE'] },
      { portalKey: 'WAREHOUSE_ERP', categoryId: catByKey.CAT_WAREHOUSE_ERP, key: 'erp.accounting', name: 'Expenses & Accounting', icon: 'BookOpen', routePath: '/accounting/gst', displayOrder: 9, allowedRolesJson: ['OWNER', 'ACCOUNTANT'] },

      // BillNiti Quick Billing
      { portalKey: 'BILLNITI', categoryId: catByKey.CAT_BILLNITI, key: 'qb.dashboard', name: 'Dashboard', icon: 'LayoutDashboard', routePath: '/quick-billing/dashboard', displayOrder: 1, allowedRolesJson: ['OWNER'] },
      { portalKey: 'BILLNITI', categoryId: catByKey.CAT_BILLNITI, key: 'qb.invoices', name: 'Sales & Invoices', icon: 'FileText', routePath: '/quick-billing/bills', displayOrder: 2, allowedRolesJson: ['OWNER'] },
      { portalKey: 'BILLNITI', categoryId: catByKey.CAT_BILLNITI, key: 'qb.challans', name: 'Delivery Challans', icon: 'Truck', routePath: '/quick-billing/challans', displayOrder: 3, allowedRolesJson: ['OWNER'] },
      { portalKey: 'BILLNITI', categoryId: catByKey.CAT_BILLNITI, key: 'qb.credit_notes', name: 'Credit Notes', icon: 'RotateCcw', routePath: '/quick-billing/credit-notes', displayOrder: 4, allowedRolesJson: ['OWNER'] },
      { portalKey: 'BILLNITI', categoryId: catByKey.CAT_BILLNITI, key: 'qb.payments', name: 'Payments Received', icon: 'CreditCard', routePath: '/quick-billing/payments', displayOrder: 5, allowedRolesJson: ['OWNER'] },
      { portalKey: 'BILLNITI', categoryId: catByKey.CAT_BILLNITI, key: 'qb.customers', name: 'Customers', icon: 'Users', routePath: '/quick-billing/customers', displayOrder: 6, allowedRolesJson: ['OWNER'] },
      { portalKey: 'BILLNITI', categoryId: catByKey.CAT_BILLNITI, key: 'qb.reports', name: 'Reports', icon: 'BarChart3', routePath: '/quick-billing/reports', displayOrder: 7, allowedRolesJson: ['OWNER'] },
      { portalKey: 'BILLNITI', categoryId: catByKey.CAT_BILLNITI, key: 'qb.settings', name: 'Business Profile & Settings', icon: 'Settings', routePath: '/quick-billing/settings', displayOrder: 8, allowedRolesJson: ['OWNER'] }
    ];

    for (const m of moduleSeeds) {
      await prisma.platformModule.create({ data: m });
    }
  }

  // 4. Ensure System Folder Tree exists
  const folderCount = await prisma.platformFolder.count();
  if (folderCount === 0) {
    const rootUploads = await prisma.platformFolder.create({
      data: { name: 'Uploaded Files', portalKey: 'PLATFORM', isSystem: true }
    });
    for (const subName of [
      'Business Logos', 'Signatures', 'Invoice PDFs',
      'Audit Documents', 'Customer Documents', 'Other Attachments'
    ]) {
      await prisma.platformFolder.create({
        data: { name: subName, portalKey: 'PLATFORM', parentId: rootUploads.id, isSystem: true }
      });
    }
    await prisma.platformFolder.create({ data: { name: 'Reports', portalKey: 'PLATFORM', isSystem: true } });
    await prisma.platformFolder.create({ data: { name: 'Backups', portalKey: 'PLATFORM', isSystem: true } });
  }

  // 5. Ensure System Settings defaults exist
  const defaultSettings = [
    {
      key: 'general',
      category: 'GENERAL',
      valueJson: {
        platformName: 'BillMaster',
        tagline: 'Connected ERP, CA Audit Workspace & BillNiti GST Billing',
        supportEmail: 'support@billmaster.in',
        supportPhone: '+91-141-4000000',
        defaultCurrency: 'INR',
        timezone: 'Asia/Kolkata'
      }
    },
    {
      key: 'branding',
      category: 'BRANDING',
      valueJson: {
        primaryColor: '#12B8A6',
        navyColor: '#101827',
        accentGold: '#D6B46A',
        brandWordmark: 'BillMaster',
        logoUrl: ''
      }
    },
    {
      key: 'homepage',
      category: 'HOMEPAGE',
      valueJson: {
        heroTitle: 'Run Your Entire Business. From One Intelligent Platform.',
        heroSubtitle: 'Manage inventory, purchases, warehouses, sales, manufacturing, CA audits, and GST billing in one connected ecosystem.',
        showErpCard: true,
        showCaCard: true,
        showBillNitiCard: true
      }
    },
    {
      key: 'registration',
      category: 'REGISTRATION',
      valueJson: {
        allowOwnerSignup: true,
        allowCaWorkspaceSignup: true,
        allowBillNitiSignup: true,
        requireEmailVerificationNotice: false
      }
    },
    {
      key: 'email',
      category: 'EMAIL',
      valueJson: { smtpConfigured: Boolean(process.env.SMTP_HOST), fromAddress: process.env.SMTP_FROM || 'no-reply@billmaster.in' }
    },
    {
      key: 'notifications',
      category: 'NOTIFICATION',
      valueJson: { enableSecurityAlerts: true, enableBackupAlerts: true, enablePortalStatusAlerts: true }
    },
    {
      key: 'storage',
      category: 'STORAGE',
      valueJson: { defaultBusinessQuotaMb: 1024, maxUploadMb: 15, storageDriver: process.env.STORAGE_DRIVER || 'LOCAL_DISK_VAULT' }
    },
    {
      key: 'security',
      category: 'SECURITY',
      valueJson: { accessTokenTtl: '15m', refreshTokenTtl: '7d', enforcePortalSuspension: true, allowCrossPortalBridge: true }
    },
    {
      key: 'maintenance',
      category: 'MAINTENANCE',
      valueJson: { maintenanceMode: false, bannerMessage: '' }
    },
    {
      key: 'backups',
      category: 'BACKUP',
      valueJson: { autoBackupFrequency: 'MANUAL_OR_DAILY', retainBackupCount: 14 }
    }
  ];

  for (const s of defaultSettings) {
    await prisma.platformSetting.upsert({
      where: { key: s.key },
      update: {},
      create: s
    });
  }

  // 6. Default Designations for Platform Employees
  const desigCount = await prisma.platformDesignation.count();
  if (desigCount === 0) {
    const mkPerm = (overrides = {}) => {
      const base = {
        Dashboard: { view: true, create: false, edit: false, delete: false, export: true, approve: false },
        Database: { view: true, create: false, edit: false, delete: false, export: true, approve: false },
        Updates: { view: true, create: false, edit: false, delete: false, export: false, approve: false },
        Users: { view: true, create: false, edit: true, delete: false, export: true, approve: true },
        Revenue: { view: false, create: false, edit: false, delete: false, export: false, approve: false },
        Control: { view: true, create: false, edit: false, delete: false, export: false, approve: false },
        Ads: { view: true, create: false, edit: false, delete: false, export: false, approve: false },
        Employees: { view: false, create: false, edit: false, delete: false, export: false, approve: false },
        Activity: { view: true, create: false, edit: false, delete: false, export: true, approve: false },
        Storage: { view: true, create: false, edit: false, delete: false, export: true, approve: false },
        Offers: { view: true, create: false, edit: false, delete: false, export: false, approve: false },
        Support: { view: true, create: true, edit: true, delete: false, export: false, approve: false },
        Security: { view: true, create: false, edit: false, delete: false, export: false, approve: false },
        Integrations: { view: false, create: false, edit: false, delete: false, export: false, approve: false },
        Backup: { view: false, create: false, edit: false, delete: false, export: false, approve: false },
        SoftwareInfo: { view: true, create: false, edit: false, delete: false, export: true, approve: false }
      };
      return { ...base, ...overrides };
    };

    const desigs = [
      {
        code: 'DESIG-PM',
        name: 'Platform Manager',
        description: 'Cross-portal operations manager with full operational visibility.',
        isSystem: true,
        defaultPermissionsJson: mkPerm({
          Updates: { view: true, create: true, edit: true, delete: false, export: true, approve: true },
          Revenue: { view: true, create: true, edit: false, delete: false, export: true, approve: false },
          Control: { view: true, create: true, edit: true, delete: false, export: false, approve: true },
          Ads: { view: true, create: true, edit: true, delete: true, export: true, approve: true },
          Storage: { view: true, create: true, edit: true, delete: false, export: true, approve: true },
          Offers: { view: true, create: true, edit: true, delete: false, export: true, approve: true }
        })
      },
      {
        code: 'DESIG-CA',
        name: 'CA Audit Manager',
        description: 'Oversees CA Audit Portal workspaces, clients, storage and support.',
        isSystem: true,
        defaultPermissionsJson: mkPerm({
          Support: { view: true, create: true, edit: true, delete: false, export: true, approve: true }
        })
      },
      {
        code: 'DESIG-ERP',
        name: 'Warehouse Operations Lead',
        description: 'Oversees Warehouse ERP businesses, branches and dispatch support.',
        isSystem: true,
        defaultPermissionsJson: mkPerm()
      },
      {
        code: 'DESIG-BILL',
        name: 'Billing & Revenue Manager',
        description: 'Manages BillNiti Quick Billing, payment transactions, offers and subscriptions.',
        isSystem: true,
        defaultPermissionsJson: mkPerm({
          Revenue: { view: true, create: true, edit: true, delete: false, export: true, approve: true },
          Offers: { view: true, create: true, edit: true, delete: false, export: true, approve: true }
        })
      },
      {
        code: 'DESIG-SUP',
        name: 'Support Executive',
        description: 'Handles user tickets, password resets, and read-only user assistance.',
        isSystem: true,
        defaultPermissionsJson: mkPerm({
          Database: { view: true, create: false, edit: false, delete: false, export: false, approve: false },
          Users: { view: true, create: false, edit: false, delete: false, export: false, approve: false },
          Control: { view: false, create: false, edit: false, delete: false, export: false, approve: false },
          Storage: { view: true, create: false, edit: false, delete: false, export: false, approve: false },
          Support: { view: true, create: true, edit: true, delete: false, export: true, approve: true }
        })
      }
    ];
    for (const d of desigs) {
      await prisma.platformDesignation.create({ data: d });
    }
  }

  // 7. Default AdSense Configuration Slots (4 Portals)
  const adSenseCount = await prisma.platformAdSenseConfig.count();
  if (adSenseCount === 0) {
    for (const portalKey of ['PUBLIC_WEBSITE', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI']) {
      await prisma.platformAdSenseConfig.create({
        data: {
          portalKey,
          publisherId: process.env.ADSENSE_PUBLISHER_ID || '',
          isEnabled: false,
          verificationStatus: 'NOT_CONFIGURED',
          complianceStatus: 'COMPLIANT',
          adUnitsJson: [],
          adsTxtContent: '# Configure Google AdSense Publisher ID to generate ads.txt',
          notes: 'Configure AdSense Publisher ID & Ad Units before enabling on live pages.'
        }
      });
    }
  }

  // 8. Default Integrations Config (Secret-safe metadata)
  const intCount = await prisma.platformIntegrationConfig.count();
  if (intCount === 0) {
    const ints = [
      { key: 'razorpay', name: 'Razorpay Payment Gateway', category: 'PAYMENT', portalKey: 'ALL', provider: 'Razorpay', isEnabled: Boolean(process.env.RAZORPAY_KEY_ID), status: process.env.RAZORPAY_KEY_ID ? 'CONNECTED' : 'NOT_CONFIGURED', hasSecretConfigured: Boolean(process.env.RAZORPAY_KEY_SECRET), publicConfigJson: { mode: process.env.RAZORPAY_MODE || 'TEST', currency: 'INR' } },
      { key: 'stripe', name: 'Stripe Billing', category: 'PAYMENT', portalKey: 'ALL', provider: 'Stripe', isEnabled: Boolean(process.env.STRIPE_PUBLIC_KEY), status: process.env.STRIPE_PUBLIC_KEY ? 'CONNECTED' : 'NOT_CONFIGURED', hasSecretConfigured: Boolean(process.env.STRIPE_SECRET_KEY), publicConfigJson: { currency: 'INR' } },
      { key: 'smtp_email', name: 'SMTP Transactional Email', category: 'EMAIL', portalKey: 'ALL', provider: 'SMTP / Nodemailer', isEnabled: Boolean(process.env.SMTP_HOST), status: process.env.SMTP_HOST ? 'CONNECTED' : 'NOT_CONFIGURED', hasSecretConfigured: Boolean(process.env.SMTP_PASS), publicConfigJson: { host: process.env.SMTP_HOST || '', from: process.env.SMTP_FROM || 'no-reply@billmaster.in' } },
      { key: 'sms_gateway', name: 'SMS OTP & Alerts (MSG91)', category: 'SMS', portalKey: 'ALL', provider: 'MSG91', isEnabled: Boolean(process.env.SMS_API_KEY), status: process.env.SMS_API_KEY ? 'CONNECTED' : 'NOT_CONFIGURED', hasSecretConfigured: Boolean(process.env.SMS_API_KEY), publicConfigJson: { senderId: 'BLLMAS' } },
      { key: 'whatsapp_cloud', name: 'WhatsApp Invoice Delivery', category: 'WHATSAPP', portalKey: 'BILLNITI', provider: 'Meta WhatsApp Cloud API', isEnabled: Boolean(process.env.WA_TOKEN), status: process.env.WA_TOKEN ? 'CONNECTED' : 'NOT_CONFIGURED', hasSecretConfigured: Boolean(process.env.WA_TOKEN), publicConfigJson: { templateSupport: true } },
      { key: 'cloud_storage', name: 'File Vault Storage Driver', category: 'CLOUD_STORAGE', portalKey: 'ALL', provider: process.env.STORAGE_DRIVER || 'Local Disk Vault', isEnabled: true, status: 'CONNECTED', hasSecretConfigured: true, publicConfigJson: { driver: process.env.STORAGE_DRIVER || 'LOCAL_DISK_VAULT', maxUploadMb: 15 } },
      { key: 'ga4', name: 'Google Analytics 4', category: 'ANALYTICS', portalKey: 'PUBLIC_WEBSITE', provider: 'Google', isEnabled: Boolean(process.env.GA_MEASUREMENT_ID), status: process.env.GA_MEASUREMENT_ID ? 'CONNECTED' : 'NOT_CONFIGURED', hasSecretConfigured: Boolean(process.env.GA_MEASUREMENT_ID), publicConfigJson: { measurementId: process.env.GA_MEASUREMENT_ID || '' } },
      { key: 'adsense', name: 'Google AdSense', category: 'ADSENSE', portalKey: 'ALL', provider: 'Google', isEnabled: Boolean(process.env.ADSENSE_PUBLISHER_ID), status: process.env.ADSENSE_PUBLISHER_ID ? 'CONNECTED' : 'NOT_CONFIGURED', hasSecretConfigured: false, publicConfigJson: { publisherId: process.env.ADSENSE_PUBLISHER_ID || '' } }
    ];
    for (const item of ints) {
      await prisma.platformIntegrationConfig.create({ data: item });
    }
  }

  // 9. Software Information — Feature Directory & Release Baseline & Docs
  const featCount = await prisma.platformFeature.count();
  if (featCount === 0) {
    const features = [
      { featureKey: 'ca.statements', portalKey: 'CA_AUDIT', category: 'Financials', name: 'Trial Balance, P&L, Balance Sheet & Cash Flow', description: 'Live ledger-driven multi-FY statements & ratios with PDF/Excel/CSV export.', status: 'ACTIVE', versionAdded: '1.5.0' },
      { featureKey: 'ca.audit_workspace', portalKey: 'CA_AUDIT', category: 'Audit', name: 'Audit Engagements & Risk Matrix', description: 'Checklists, working papers, anomaly scans and client publication workflow.', status: 'ACTIVE', versionAdded: '1.5.0' },
      { featureKey: 'ca.client_portal', portalKey: 'CA_AUDIT', category: 'Client Collaboration', name: 'Isolated Client Document & Report Portal', description: 'Separate client login for downloading published audit reports and uploading docs.', status: 'ACTIVE', versionAdded: '1.4.0' },
      { featureKey: 'erp.warehouse_dispatch', portalKey: 'WAREHOUSE_ERP', category: 'Warehouse', name: 'Branch Transfer & Manual External Dispatch', description: 'Full dispatch workflow with vehicle details, PODs, discrepancies & unit conversions.', status: 'ACTIVE', versionAdded: '1.3.0' },
      { featureKey: 'erp.manufacturing', portalKey: 'WAREHOUSE_ERP', category: 'Manufacturing', name: 'BOM Recipes & Production Batches', description: 'Raw material consumption, batch costing, finished goods tracking and profit margin.', status: 'ACTIVE', versionAdded: '1.3.0' },
      { featureKey: 'erp.hr_payroll', portalKey: 'WAREHOUSE_ERP', category: 'HR & Payroll', name: 'Attendance, Leaves, Holidays & Salary Slips', description: 'Check-in/out approvals, holiday calendars, payroll runs and downloadable payslips.', status: 'ACTIVE', versionAdded: '1.2.0' },
      { featureKey: 'qb.gst_invoice', portalKey: 'BILLNITI', category: 'GST Billing', name: '16-Column Indian GST Tax Invoice & Challans', description: 'CGST/SGST/IGST calculations, original/duplicate/triplicate copies, challans & credit notes.', status: 'ACTIVE', versionAdded: '1.7.0' },
      { featureKey: 'qb.thermal_pdf', portalKey: 'BILLNITI', category: 'Thermal Print', name: '58mm & 80mm Thermal Receipt PDFs', description: 'Content-height dynamic thermal receipt PDF generation and live print preview.', status: 'ACTIVE', versionAdded: '1.6.0' },
      { featureKey: 'pub.landing_cms', portalKey: 'PUBLIC_WEBSITE', category: 'Marketing', name: 'Enterprise Homepage, Portal Switcher & Demo Leads', description: 'Interactive ERP/CA/BillNiti showcases, demo request capture & ad placements.', status: 'ACTIVE', versionAdded: '2.0.0' },
      { featureKey: 'sa.control_center', portalKey: 'PLATFORM', category: 'Governance', name: 'Super Admin 4-Portal Command Center', description: 'Portal controls, RBAC staff permissions, verified revenue, storage quotas, offers & ads.', status: 'ACTIVE', versionAdded: '2.0.0' }
    ];
    for (const f of features) {
      await prisma.platformFeature.create({ data: f });
    }
  }

  const relCount = await prisma.softwareRelease.count();
  if (relCount === 0) {
    const releases = [
      { portalKey: 'PLATFORM', version: '2.0.0', title: 'Super Admin Control Center V2 Launch', description: 'Portal-wise command center across CA Audit, Warehouse ERP, BillNiti & Public Website with RBAC staff matrix, verified SaaS revenue tracking, storage allocations, offers/referrals, and live rotatable portal ads.', changeType: 'NEW_FEATURE', category: 'CORE', visibility: 'PUBLIC', deploymentStatus: 'DEPLOYED', updatedByName: 'BillMaster Platform Owner' },
      { portalKey: 'CA_AUDIT', version: '2.0.0', title: 'Client Storage Metrics, Clean Report PDFs & Login Modes', description: 'Added per-client storage usage meters, multi-column individual PDF reports, and 7-digit/6-digit CA owner/employee ID authentication.', changeType: 'UI_IMPROVEMENT', category: 'CA_WORKSPACE', visibility: 'PUBLIC', deploymentStatus: 'DEPLOYED', updatedByName: 'BillMaster Engineering' },
      { portalKey: 'BILLNITI', version: '2.0.0', title: 'BillNiti 16-Column GST Tax Invoice, Challans & Credit Notes', description: 'Added Bank Details & Terms & Conditions blocks, automatic invoice reset, 58mm/80mm thermal receipts, and BillNiti rebranding.', changeType: 'NEW_FEATURE', category: 'BILLING', visibility: 'PUBLIC', deploymentStatus: 'DEPLOYED', updatedByName: 'BillMaster Engineering' },
      { portalKey: 'WAREHOUSE_ERP', version: '1.9.0', title: 'Manual External Dispatch, Unit Conversion & BOM Manufacturing', description: 'Unified retail, wholesale, warehouse dispatch, manufacturing batches, and HR payroll modules.', changeType: 'NEW_FEATURE', category: 'ERP', visibility: 'PUBLIC', deploymentStatus: 'DEPLOYED', updatedByName: 'BillMaster Engineering' },
      { portalKey: 'PUBLIC_WEBSITE', version: '2.0.0', title: 'Connected Public Website Analytics, Leads & Ad Slots', description: 'Integrated real PostgreSQL visitor tracking, Demo/Contact lead pipeline, and Super Admin dynamic ad slots.', changeType: 'API_UPDATE', category: 'WEBSITE', visibility: 'PUBLIC', deploymentStatus: 'DEPLOYED', updatedByName: 'BillMaster Engineering' }
    ];
    for (const r of releases) {
      await prisma.softwareRelease.create({ data: r });
    }
  }

  const docCount = await prisma.platformDocEntry.count();
  if (docCount === 0) {
    const docs = [
      {
        slug: 'super-admin-rbac-guide',
        portalKey: 'PLATFORM',
        category: 'ADMIN_GUIDE',
        title: 'Super Admin Employee & Permission Matrix Guide',
        summary: 'How to create Designations, onboard Platform Employees, assign portals, and enforce View/Create/Edit/Delete/Export/Approve permissions.',
        contentMarkdown: '# Super Admin RBAC\n\nAll Platform Employees authenticate through `/api/v1/super-admin/auth/login` using Email or EMP-XXXX ID. Backend routes enforce `requireSaPermission(feature, action)` independently of UI visibility.'
      },
      {
        slug: 'storage-quota-and-offers-policy',
        portalKey: 'PLATFORM',
        category: 'USER_GUIDE',
        title: 'Storage Quota & Extra Storage Offer Policy',
        summary: 'How physical file sizes, base quotas, and temporary extra storage offers are calculated across portals.',
        contentMarkdown: '# Storage Governance\n\nPhysical usage is computed strictly from stored file bytes on disk/DB. Additional storage offers (`PERMANENT` or `TEMPORARY` with `expiresAt`) increase an owner\'s available quota safely without deleting existing files on expiry.'
      }
    ];
    for (const doc of docs) {
      await prisma.platformDocEntry.create({ data: doc });
    }
  }

  seededOnce = true;
}
