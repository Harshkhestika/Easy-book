import express from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  authenticateQuickBilling,
  deleteQbDiskFile,
  getQbDiskFileSize,
  logBillingActivity,
  qbAssetUpload,
  qbAttachmentUpload,
  requireQuickBusiness,
  resolveQbAssetPath
} from './quickBillingAuth.js';
import { sanitizeQbBusiness } from './quickBillingAuth.routes.js';
import { getStateCodeFromGstin, resolveStateAndCode } from './indianStates.js';
import { getSuperEmployeesForPortal } from '../super-admin/superEmployeeAccess.helper.js';

const router = express.Router();
router.get('/super-employees', authenticateQuickBilling, async (_req, res, next) => {
  try {
    const superEmployees = await getSuperEmployeesForPortal('BILLNITI');
    res.json({ portalKey: 'BILLNITI', superEmployees });
  } catch (err) {
    next(err);
  }
});
router.use('/businesses', authenticateQuickBilling);

const BUSINESS_TYPES = [
  'RETAIL_SHOP', 'WHOLESALE_BUSINESS', 'TRADER', 'MANUFACTURER',
  'SERVICE_PROVIDER', 'FREELANCER', 'DISTRIBUTOR', 'OTHER'
];
const GST_STATUSES = ['REGULAR', 'COMPOSITION', 'UNREGISTERED', 'SEZ_EXPORT', 'OTHER'];

async function syncAssetToStorageRecord(businessId, fileType, storageKey, fileName, mimeType, profileId) {
  if (!storageKey) return null;
  const existing = await prisma.billingStoredFile.findFirst({
    where: { businessId, storageKey, status: { not: 'DELETED' } }
  });
  const realSize = getQbDiskFileSize(storageKey);
  if (existing) {
    if (existing.fileSize !== realSize && realSize > 0) {
      return prisma.billingStoredFile.update({ where: { id: existing.id }, data: { fileSize: realSize } });
    }
    return existing;
  }
  return prisma.billingStoredFile.create({
    data: {
      businessId,
      fileName,
      fileType,
      mimeType,
      storageKey,
      fileSize: realSize,
      status: 'ACTIVE',
      uploadedByProfileId: profileId || null
    }
  });
}

// 1. List all Quick Billing businesses for the logged-in user
router.get('/businesses', async (req, res, next) => {
  try {
    const memberships = await prisma.billingMembership.findMany({
      where: { profileId: req.qbProfile.id, isActive: true, business: { isActive: true } },
      include: {
        business: {
          include: {
            settings: true,
            _count: { select: { invoices: true, customers: { where: { isDeleted: false } } } }
          }
        }
      },
      orderBy: { createdAt: 'asc' }
    });
    res.json(memberships.map((m) => ({
      ...sanitizeQbBusiness(m.business),
      role: m.role,
      _count: m.business._count
    })));
  } catch (err) {
    next(err);
  }
});

// 2. Create a new Quick Billing business profile (supports multi-shop owners)
router.post('/businesses', async (req, res, next) => {
  try {
    const body = z.object({
      businessName: z.string().min(2),
      ownerName: z.string().optional(),
      businessType: z.enum(BUSINESS_TYPES).default('RETAIL_SHOP'),
      address: z.string().optional().default(''),
      city: z.string().optional().default(''),
      state: z.string().optional().default('Delhi'),
      stateCode: z.string().optional(),
      pinCode: z.string().optional().default(''),
      mobile: z.string().optional(),
      email: z.string().optional(),
      website: z.string().optional().nullable(),
      gstStatus: z.enum(GST_STATUSES).default('UNREGISTERED'),
      gstin: z.string().optional().nullable(),
      pan: z.string().optional().nullable(),
      invoicePrefix: z.string().min(1).max(12).default('EB'),
      financialYear: z.string().default('2026-27'),
      defaultCurrency: z.string().default('INR'),
      defaultTerms: z.string().optional().nullable(),
      headOfficeAddress: z.string().optional().nullable(),
      cinNo: z.string().optional().nullable(),
      profileCompleted: z.boolean().optional(),
      bankName: z.string().optional().nullable(),
      bankAccountNo: z.string().optional().nullable(),
      bankIfsc: z.string().optional().nullable(),
      bankBranch: z.string().optional().nullable(),
      upiId: z.string().optional().nullable(),
      termsAndConditions: z.string().optional().nullable()
    }).parse(req.body);

    const cleanGstin = body.gstStatus === 'UNREGISTERED' ? null : (body.gstin?.trim().toUpperCase() || null);
    if (cleanGstin && cleanGstin.length < 15) {
      throw new AppError('GSTIN must be 15 characters when provided', 400, 'QB_INVALID_GSTIN');
    }

    const fromGstin = cleanGstin ? getStateCodeFromGstin(cleanGstin) : null;
    const stateResolved = resolveStateAndCode(body.stateCode || fromGstin?.code || body.state || 'Delhi', fromGstin?.name || 'Delhi', fromGstin?.code || '07');

    const created = await prisma.$transaction(async (tx) => {
      const count = await tx.billingBusiness.count();
      const businessCode = `QB-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

      const business = await tx.billingBusiness.create({
        data: {
          ownerProfileId: req.qbProfile.id,
          businessCode,
          businessName: body.businessName.trim(),
          ownerName: (body.ownerName || req.qbProfile.fullName).trim(),
          businessType: body.businessType,
          address: body.address.trim(),
          city: body.city.trim(),
          state: stateResolved.name,
          stateCode: stateResolved.code,
          pinCode: body.pinCode.trim(),
          mobile: (body.mobile || req.qbProfile.mobile || '').trim(),
          email: (body.email || req.qbProfile.email).trim().toLowerCase(),
          website: body.website?.trim() || null,
          gstStatus: body.gstStatus,
          gstin: cleanGstin,
          pan: body.pan?.trim().toUpperCase() || null,
          invoicePrefix: body.invoicePrefix.trim().toUpperCase(),
          financialYear: body.financialYear.trim(),
          defaultCurrency: body.defaultCurrency || 'INR',
          defaultTerms: body.defaultTerms || null,
          headOfficeAddress: body.headOfficeAddress?.trim() || null,
          cinNo: body.cinNo?.trim().toUpperCase() || null,
          profileCompleted: body.profileCompleted ?? Boolean(body.address && body.city)
        }
      });

      await tx.billingMembership.create({
        data: { businessId: business.id, profileId: req.qbProfile.id, role: 'OWNER', permissions: ['*'] }
      });

      const settings = await tx.billingSettings.create({
        data: {
          businessId: business.id,
          defaultGstRate: body.gstStatus === 'REGULAR' || body.gstStatus === 'SEZ_EXPORT' ? 18 : 0,
          defaultUnit: 'PCS',
          defaultDiscountType: 'FIXED',
          defaultPaymentMethod: 'CASH',
          pdfOrientation: 'LANDSCAPE',
          defaultCopyType: 'ORIGINAL',
          storageQuotaMb: 1024,
          financialYear: body.financialYear.trim(),
          currency: body.defaultCurrency || 'INR',
          termsAndConditions: body.defaultTerms || 'Goods once sold will not be taken back. Subject to local jurisdiction.'
        }
      });

      await logBillingActivity(tx, {
        businessId: business.id,
        profileId: req.qbProfile.id,
        actorName: req.qbProfile.fullName,
        action: 'BUSINESS_CREATED',
        entityType: 'BillingBusiness',
        entityId: business.id,
        summary: `Created Quick Billing shop "${business.businessName}" (${businessCode})`
      });

      return { ...business, settings };
    });

    res.status(201).json(sanitizeQbBusiness(created));
  } catch (err) {
    next(err);
  }
});

// 3. Get & Update business profile
router.get('/businesses/:businessId', requireQuickBusiness, (req, res) => {
  res.json(sanitizeQbBusiness(req.qbBusiness));
});

router.patch('/businesses/:businessId', requireQuickBusiness, async (req, res, next) => {
  try {
    const body = z.object({
      businessName: z.string().min(2).optional(),
      ownerName: z.string().min(2).optional(),
      businessType: z.enum(BUSINESS_TYPES).optional(),
      address: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      stateCode: z.string().optional(),
      pinCode: z.string().optional(),
      mobile: z.string().optional(),
      email: z.string().optional(),
      website: z.string().optional().nullable(),
      gstStatus: z.enum(GST_STATUSES).optional(),
      gstin: z.string().optional().nullable(),
      pan: z.string().optional().nullable(),
      invoicePrefix: z.string().min(1).max(12).optional(),
      financialYear: z.string().optional(),
      defaultCurrency: z.string().optional(),
      defaultTerms: z.string().optional().nullable(),
      headOfficeAddress: z.string().optional().nullable(),
      cinNo: z.string().optional().nullable(),
      profileCompleted: z.boolean().optional(),
      bankName: z.string().optional().nullable(),
      bankAccountNo: z.string().optional().nullable(),
      bankIfsc: z.string().optional().nullable(),
      bankBranch: z.string().optional().nullable(),
      upiId: z.string().optional().nullable(),
      termsAndConditions: z.string().optional().nullable()
    }).parse(req.body);

    const nextGstStatus = body.gstStatus || req.qbBusiness.gstStatus;
    const cleanGstin = nextGstStatus === 'UNREGISTERED'
      ? null
      : (body.gstin !== undefined ? (body.gstin?.trim().toUpperCase() || null) : req.qbBusiness.gstin);

    if (cleanGstin && cleanGstin.length < 15) {
      throw new AppError('GSTIN must be 15 characters when provided', 400, 'QB_INVALID_GSTIN');
    }

    const fromGstin = cleanGstin ? getStateCodeFromGstin(cleanGstin) : null;
    const stateResolved = (body.state || body.stateCode || fromGstin)
      ? resolveStateAndCode(body.stateCode || body.state || fromGstin?.code, req.qbBusiness.state, req.qbBusiness.stateCode)
      : { name: req.qbBusiness.state, code: req.qbBusiness.stateCode };

    const hasSettingsUpdate =
      body.bankName !== undefined ||
      body.bankAccountNo !== undefined ||
      body.bankIfsc !== undefined ||
      body.bankBranch !== undefined ||
      body.upiId !== undefined ||
      body.termsAndConditions !== undefined ||
      body.defaultTerms !== undefined;

    if (hasSettingsUpdate) {
      await prisma.billingSettings.upsert({
        where: { businessId: req.qbBusinessId },
        update: {
          ...(body.bankName !== undefined ? { bankName: body.bankName?.trim() || null } : {}),
          ...(body.bankAccountNo !== undefined ? { bankAccountNo: body.bankAccountNo?.trim() || null } : {}),
          ...(body.bankIfsc !== undefined ? { bankIfsc: body.bankIfsc?.trim().toUpperCase() || null } : {}),
          ...(body.bankBranch !== undefined ? { bankBranch: body.bankBranch?.trim() || null } : {}),
          ...(body.upiId !== undefined ? { upiId: body.upiId?.trim() || null } : {}),
          ...(body.termsAndConditions !== undefined
            ? { termsAndConditions: body.termsAndConditions?.trim() || null }
            : body.defaultTerms !== undefined
              ? { termsAndConditions: body.defaultTerms?.trim() || null }
              : {})
        },
        create: {
          businessId: req.qbBusinessId,
          bankName: body.bankName?.trim() || null,
          bankAccountNo: body.bankAccountNo?.trim() || null,
          bankIfsc: body.bankIfsc?.trim().toUpperCase() || null,
          bankBranch: body.bankBranch?.trim() || null,
          upiId: body.upiId?.trim() || null,
          termsAndConditions: body.termsAndConditions?.trim() || body.defaultTerms?.trim() || null
        }
      });
    }

    const updated = await prisma.billingBusiness.update({
      where: { id: req.qbBusinessId },
      data: {
        ...(body.businessName ? { businessName: body.businessName.trim() } : {}),
        ...(body.ownerName ? { ownerName: body.ownerName.trim() } : {}),
        ...(body.businessType ? { businessType: body.businessType } : {}),
        ...(body.address !== undefined ? { address: body.address.trim() } : {}),
        ...(body.city !== undefined ? { city: body.city.trim() } : {}),
        state: stateResolved.name,
        stateCode: stateResolved.code,
        ...(body.pinCode !== undefined ? { pinCode: body.pinCode.trim() } : {}),
        ...(body.mobile !== undefined ? { mobile: body.mobile.trim() } : {}),
        ...(body.email !== undefined ? { email: body.email.trim().toLowerCase() } : {}),
        ...(body.website !== undefined ? { website: body.website?.trim() || null } : {}),
        gstStatus: nextGstStatus,
        gstin: cleanGstin,
        ...(body.pan !== undefined ? { pan: body.pan?.trim().toUpperCase() || null } : {}),
        ...(body.invoicePrefix ? { invoicePrefix: body.invoicePrefix.trim().toUpperCase() } : {}),
        ...(body.financialYear ? { financialYear: body.financialYear.trim() } : {}),
        ...(body.defaultCurrency ? { defaultCurrency: body.defaultCurrency } : {}),
        ...(body.defaultTerms !== undefined ? { defaultTerms: body.defaultTerms || null } : {}),
        ...(body.headOfficeAddress !== undefined ? { headOfficeAddress: body.headOfficeAddress?.trim() || null } : {}),
        ...(body.cinNo !== undefined ? { cinNo: body.cinNo?.trim().toUpperCase() || null } : {}),
        profileCompleted: body.profileCompleted ?? true
      },
      include: { settings: true }
    });

    await logBillingActivity(prisma, {
      businessId: req.qbBusinessId,
      profileId: req.qbProfile.id,
      actorName: req.qbProfile.fullName,
      action: 'BUSINESS_PROFILE_UPDATED',
      entityType: 'BillingBusiness',
      entityId: req.qbBusinessId,
      summary: `Updated business profile for "${updated.businessName}" (historical invoices unchanged)`
    });

    res.json(sanitizeQbBusiness(updated));
  } catch (err) {
    next(err);
  }
});

// 4. Upload Logo or Signature Image (tracked with real disk size in BillingStoredFile)
router.post('/businesses/:businessId/logo', requireQuickBusiness, qbAssetUpload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw new AppError('Logo image file is required', 400, 'QB_FILE_REQUIRED');
    const key = `${req.qbBusinessId}/${req.file.filename}`;
    const size = getQbDiskFileSize(key);
    const updated = await prisma.$transaction(async (tx) => {
      await tx.billingStoredFile.updateMany({
        where: { businessId: req.qbBusinessId, fileType: 'BUSINESS_LOGO', status: 'ACTIVE' },
        data: { status: 'ARCHIVED', archivedAt: new Date() }
      });
      await tx.billingStoredFile.create({
        data: {
          businessId: req.qbBusinessId,
          fileName: req.file.originalname || req.file.filename,
          fileType: 'BUSINESS_LOGO',
          mimeType: req.file.mimetype || 'image/png',
          storageKey: key,
          fileSize: size,
          status: 'ACTIVE',
          uploadedByProfileId: req.qbProfile.id
        }
      });
      return tx.billingBusiness.update({
        where: { id: req.qbBusinessId },
        data: { logoKey: key },
        include: { settings: true }
      });
    });
    res.json(sanitizeQbBusiness(updated));
  } catch (err) {
    next(err);
  }
});

router.post('/businesses/:businessId/signature', requireQuickBusiness, qbAssetUpload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw new AppError('Signature image file is required', 400, 'QB_FILE_REQUIRED');
    const key = `${req.qbBusinessId}/${req.file.filename}`;
    const size = getQbDiskFileSize(key);
    const updated = await prisma.$transaction(async (tx) => {
      await tx.billingStoredFile.updateMany({
        where: { businessId: req.qbBusinessId, fileType: 'SIGNATURE', status: 'ACTIVE' },
        data: { status: 'ARCHIVED', archivedAt: new Date() }
      });
      await tx.billingStoredFile.create({
        data: {
          businessId: req.qbBusinessId,
          fileName: req.file.originalname || req.file.filename,
          fileType: 'SIGNATURE',
          mimeType: req.file.mimetype || 'image/png',
          storageKey: key,
          fileSize: size,
          status: 'ACTIVE',
          uploadedByProfileId: req.qbProfile.id
        }
      });
      return tx.billingBusiness.update({
        where: { id: req.qbBusinessId },
        data: { signatureKey: key },
        include: { settings: true }
      });
    });
    res.json(sanitizeQbBusiness(updated));
  } catch (err) {
    next(err);
  }
});

router.get('/businesses/:businessId/assets/:kind', requireQuickBusiness, (req, res, next) => {
  try {
    const key = req.params.kind === 'signature' ? req.qbBusiness.signatureKey : req.qbBusiness.logoKey;
    const absPath = resolveQbAssetPath(key);
    if (!absPath) throw new AppError('Asset not uploaded', 404, 'QB_ASSET_NOT_FOUND');
    res.sendFile(absPath);
  } catch (err) {
    next(err);
  }
});

// 5. Get & Update Billing Settings
router.get('/businesses/:businessId/settings', requireQuickBusiness, async (req, res, next) => {
  try {
    let settings = await prisma.billingSettings.findUnique({ where: { businessId: req.qbBusinessId } });
    if (!settings) settings = await prisma.billingSettings.create({ data: { businessId: req.qbBusinessId } });
    res.json({ business: sanitizeQbBusiness(req.qbBusiness), settings });
  } catch (err) {
    next(err);
  }
});

router.patch('/businesses/:businessId/settings', requireQuickBusiness, async (req, res, next) => {
  try {
    const body = z.object({
      defaultGstRate: z.coerce.number().min(0).max(28).optional(),
      allowCustomGstRate: z.boolean().optional(),
      defaultUnit: z.string().min(1).max(20).optional(),
      defaultDiscountType: z.enum(['FIXED', 'PERCENT']).optional(),
      defaultPaymentMethod: z.string().optional(),
      defaultPaymentTerms: z.string().optional().nullable(),
      defaultNotes: z.string().optional().nullable(),
      termsAndConditions: z.string().optional().nullable(),
      bankName: z.string().optional().nullable(),
      bankAccountNo: z.string().optional().nullable(),
      bankIfsc: z.string().optional().nullable(),
      bankBranch: z.string().optional().nullable(),
      upiId: z.string().optional().nullable(),
      invoiceTheme: z.string().optional(),
      defaultLayout: z.enum(['A4', 'COMPACT', 'THERMAL_80', 'THERMAL_58']).optional(),
      pdfOrientation: z.enum(['LANDSCAPE', 'PORTRAIT']).optional(),
      defaultCopyType: z.enum(['ORIGINAL', 'DUPLICATE', 'TRIPLICATE', 'EXTRA']).optional(),
      storageQuotaMb: z.coerce.number().int().min(10).max(102400).optional(),
      currency: z.string().optional(),
      financialYear: z.string().optional(),
      publicSharingEnabled: z.boolean().optional(),
      defaultShareExpiryDays: z.coerce.number().int().min(1).max(365).optional(),
      roundOffEnabled: z.boolean().optional(),
      isTaxInclusiveDefault: z.boolean().optional(),
      invoicePrefix: z.string().min(1).max(12).optional()
    }).parse(req.body);

    const { invoicePrefix, ...settingsData } = body;
    const result = await prisma.$transaction(async (tx) => {
      if (invoicePrefix || body.financialYear || body.currency) {
        await tx.billingBusiness.update({
          where: { id: req.qbBusinessId },
          data: {
            ...(invoicePrefix ? { invoicePrefix: invoicePrefix.trim().toUpperCase() } : {}),
            ...(body.financialYear ? { financialYear: body.financialYear.trim() } : {}),
            ...(body.currency ? { defaultCurrency: body.currency.trim() } : {})
          }
        });
      }
      const settings = await tx.billingSettings.upsert({
        where: { businessId: req.qbBusinessId },
        update: settingsData,
        create: { businessId: req.qbBusinessId, ...settingsData }
      });
      await logBillingActivity(tx, {
        businessId: req.qbBusinessId,
        profileId: req.qbProfile.id,
        actorName: req.qbProfile.fullName,
        action: 'SETTINGS_UPDATED',
        entityType: 'BillingSettings',
        entityId: settings.id,
        summary: 'Updated billing & invoice settings (historical invoices preserved)'
      });
      return settings;
    });

    const business = await prisma.billingBusiness.findUnique({ where: { id: req.qbBusinessId }, include: { settings: true } });
    res.json({ business: sanitizeQbBusiness(business), settings: result });
  } catch (err) {
    next(err);
  }
});

// 6. REAL STORAGE USAGE & DOCUMENT MANAGEMENT APIS
router.get('/businesses/:businessId/storage', requireQuickBusiness, async (req, res, next) => {
  try {
    // Ensure existing uploaded logo/signature on active business are synced in BillingStoredFile
    if (req.qbBusiness.logoKey) {
      await syncAssetToStorageRecord(req.qbBusinessId, 'BUSINESS_LOGO', req.qbBusiness.logoKey, 'business-logo.png', 'image/png', req.qbProfile.id);
    }
    if (req.qbBusiness.signatureKey) {
      await syncAssetToStorageRecord(req.qbBusinessId, 'SIGNATURE', req.qbBusiness.signatureKey, 'signature.png', 'image/png', req.qbProfile.id);
    }

    const { scope = 'BUSINESS', targetBusinessId, fileType = 'ALL', status = 'ALL', fromDate, toDate } = req.query;

    const myBizIds = req.qbBusinesses.map((b) => b.id);
    const bizFilter = scope === 'ALL_MY_BUSINESSES'
      ? (targetBusinessId && targetBusinessId !== 'ALL' && myBizIds.includes(String(targetBusinessId)) ? [String(targetBusinessId)] : myBizIds)
      : [req.qbBusinessId];

    // Overall account/business summary (unfiltered by fileType so progress bar reflects true storage used)
    const [allNonDeletedFiles, totalBillsCount] = await Promise.all([
      prisma.billingStoredFile.findMany({
        where: { businessId: { in: bizFilter }, status: { not: 'DELETED' } },
        include: {
          business: { select: { id: true, businessName: true, businessCode: true } },
          invoice: { select: { id: true, invoiceNo: true, invoiceStatus: true } }
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.billingInvoice.count({ where: { businessId: { in: bizFilter } } })
    ]);

    // Always verify physical filesystem bytes when file exists
    const normalizedAll = allNonDeletedFiles.map((f) => {
      const diskBytes = getQbDiskFileSize(f.storageKey);
      const actualBytes = diskBytes > 0 ? diskBytes : Number(f.fileSize || 0);
      const lockedByLegalRetention = f.fileType === 'INVOICE_PDF' && f.invoice && f.invoice.invoiceStatus !== 'DRAFT';
      return {
        id: f.id,
        businessId: f.businessId,
        businessName: f.business?.businessName || '',
        invoiceId: f.invoiceId,
        invoiceNo: f.invoice?.invoiceNo || null,
        invoiceStatus: f.invoice?.invoiceStatus || null,
        fileName: f.fileName,
        fileType: f.fileType,
        mimeType: f.mimeType,
        storageKey: f.storageKey,
        fileSize: actualBytes,
        status: f.status,
        canDelete: !lockedByLegalRetention,
        retentionReason: lockedByLegalRetention ? 'Issued/Cancelled Tax Invoice PDF retained for compliance' : null,
        archivedAt: f.archivedAt,
        createdAt: f.createdAt
      };
    });

    const filteredFiles = normalizedAll.filter((f) => {
      if (fileType !== 'ALL' && f.fileType !== String(fileType)) return false;
      if (status !== 'ALL' && f.status !== String(status)) return false;
      if (fromDate && new Date(f.createdAt) < new Date(String(fromDate))) return false;
      if (toDate && new Date(f.createdAt) > new Date(`${String(toDate)}T23:59:59.999Z`)) return false;
      return true;
    });

    const usedBytes = normalizedAll.reduce((s, f) => s + f.fileSize, 0);
    const activeBytes = normalizedAll.filter((f) => f.status === 'ACTIVE').reduce((s, f) => s + f.fileSize, 0);
    const archivedBytes = normalizedAll.filter((f) => f.status === 'ARCHIVED').reduce((s, f) => s + f.fileSize, 0);

    const quotaMb = Number(req.qbBusiness.settings?.storageQuotaMb || 1024);
    const quotaBytes = quotaMb * 1024 * 1024;
    const availableBytes = Math.max(0, quotaBytes - usedBytes);
    const percentUsed = quotaBytes > 0 ? Number(((usedBytes / quotaBytes) * 100).toFixed(2)) : 0;

    const sumByType = (t) => normalizedAll.filter((f) => f.fileType === t && f.status === 'ACTIVE').reduce((s, f) => s + f.fileSize, 0);

    res.json({
      quotaMb,
      quotaBytes,
      usedBytes,
      activeBytes,
      archivedBytes,
      availableBytes,
      percentUsed,
      nearQuotaWarning: percentUsed >= 80,
      counts: {
        totalBills: totalBillsCount,
        totalPdfFiles: normalizedAll.filter((f) => f.fileType === 'INVOICE_PDF').length,
        totalUploadedDocs: normalizedAll.filter((f) => f.fileType !== 'INVOICE_PDF').length,
        totalFiles: normalizedAll.length,
        filteredCount: filteredFiles.length
      },
      breakdownBytes: {
        invoicePdfs: sumByType('INVOICE_PDF'),
        businessLogos: sumByType('BUSINESS_LOGO'),
        signatures: sumByType('SIGNATURE'),
        attachments: sumByType('ATTACHMENT') + sumByType('REPORT_EXPORT'),
        archived: archivedBytes
      },
      largestFiles: [...filteredFiles].sort((a, b) => b.fileSize - a.fileSize).slice(0, 8),
      files: filteredFiles
    });
  } catch (err) {
    next(err);
  }
});

router.post('/businesses/:businessId/attachments', requireQuickBusiness, qbAttachmentUpload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw new AppError('Attachment file is required', 400, 'QB_FILE_REQUIRED');
    const key = `${req.qbBusinessId}/${req.file.filename}`;
    const size = getQbDiskFileSize(key);
    const invoiceId = req.body?.invoiceId ? String(req.body.invoiceId) : null;
    if (invoiceId) {
      const inv = await prisma.billingInvoice.findFirst({ where: { id: invoiceId, businessId: req.qbBusinessId } });
      if (!inv) throw new AppError('Linked invoice not found in this business', 404, 'QB_INVOICE_NOT_FOUND');
    }

    const record = await prisma.billingStoredFile.create({
      data: {
        businessId: req.qbBusinessId,
        invoiceId,
        fileName: req.file.originalname || req.file.filename,
        fileType: 'ATTACHMENT',
        mimeType: req.file.mimetype || 'application/octet-stream',
        storageKey: key,
        fileSize: size,
        status: 'ACTIVE',
        uploadedByProfileId: req.qbProfile.id
      }
    });

    await logBillingActivity(prisma, {
      businessId: req.qbBusinessId,
      profileId: req.qbProfile.id,
      actorName: req.qbProfile.fullName,
      action: 'ATTACHMENT_UPLOADED',
      entityType: 'BillingStoredFile',
      entityId: record.id,
      summary: `Uploaded attachment "${record.fileName}" (${size} bytes)`
    });

    res.status(201).json(record);
  } catch (err) {
    next(err);
  }
});

router.get('/businesses/:businessId/storage/:fileId/download', requireQuickBusiness, async (req, res, next) => {
  try {
    const file = await prisma.billingStoredFile.findFirst({
      where: { id: req.params.fileId, businessId: { in: req.qbBusinesses.map((b) => b.id) }, status: { not: 'DELETED' } }
    });
    if (!file) throw new AppError('Stored file not found', 404, 'QB_FILE_NOT_FOUND');
    const absPath = resolveQbAssetPath(file.storageKey);
    if (!absPath) throw new AppError('File missing on disk', 404, 'QB_DISK_MISSING');
    res.download(absPath, file.fileName);
  } catch (err) {
    next(err);
  }
});

router.post('/businesses/:businessId/storage/:fileId/archive', requireQuickBusiness, async (req, res, next) => {
  try {
    const file = await prisma.billingStoredFile.findFirst({
      where: { id: req.params.fileId, businessId: req.qbBusinessId, status: { not: 'DELETED' } }
    });
    if (!file) throw new AppError('Stored file not found', 404, 'QB_FILE_NOT_FOUND');
    const updated = await prisma.billingStoredFile.update({
      where: { id: file.id },
      data: { status: 'ARCHIVED', archivedAt: new Date() }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/businesses/:businessId/storage/:fileId/restore', requireQuickBusiness, async (req, res, next) => {
  try {
    const file = await prisma.billingStoredFile.findFirst({
      where: { id: req.params.fileId, businessId: req.qbBusinessId, status: 'ARCHIVED' }
    });
    if (!file) throw new AppError('Archived file not found', 404, 'QB_FILE_NOT_FOUND');
    const updated = await prisma.billingStoredFile.update({
      where: { id: file.id },
      data: { status: 'ACTIVE', archivedAt: null }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/businesses/:businessId/storage/:fileId', requireQuickBusiness, async (req, res, next) => {
  try {
    const file = await prisma.billingStoredFile.findFirst({
      where: { id: req.params.fileId, businessId: req.qbBusinessId, status: { not: 'DELETED' } },
      include: { invoice: { select: { id: true, invoiceNo: true, invoiceStatus: true } } }
    });
    if (!file) throw new AppError('Stored file not found', 404, 'QB_FILE_NOT_FOUND');

    if (file.fileType === 'INVOICE_PDF' && file.invoice && file.invoice.invoiceStatus !== 'DRAFT') {
      throw new AppError(
        `Cannot permanently delete legal Tax Invoice PDF for ${file.invoice.invoiceNo} (${file.invoice.invoiceStatus}). You may archive eligible attachments instead.`,
        403,
        'QB_LEGAL_RETENTION'
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.billingStoredFile.update({
        where: { id: file.id },
        data: { status: 'DELETED', deletedAt: new Date() }
      });
      if (file.fileType === 'BUSINESS_LOGO' && req.qbBusiness.logoKey === file.storageKey) {
        await tx.billingBusiness.update({ where: { id: req.qbBusinessId }, data: { logoKey: null } });
      }
      if (file.fileType === 'SIGNATURE' && req.qbBusiness.signatureKey === file.storageKey) {
        await tx.billingBusiness.update({ where: { id: req.qbBusinessId }, data: { signatureKey: null } });
      }
      await logBillingActivity(tx, {
        businessId: req.qbBusinessId,
        profileId: req.qbProfile.id,
        actorName: req.qbProfile.fullName,
        action: 'STORED_FILE_DELETED',
        entityType: 'BillingStoredFile',
        entityId: file.id,
        summary: `Deleted stored file "${file.fileName}" (freed ${file.fileSize} bytes)`
      });
    });

    deleteQbDiskFile(file.storageKey);
    res.json({ message: 'File deleted cleanly and storage freed', freedBytes: file.fileSize });
  } catch (err) {
    next(err);
  }
});

// 7. Business Activity Logs
router.get('/businesses/:businessId/activity', requireQuickBusiness, async (req, res, next) => {
  try {
    const logs = await prisma.billingActivityLog.findMany({
      where: { businessId: req.qbBusinessId },
      orderBy: { createdAt: 'desc' },
      take: 60
    });
    res.json(logs);
  } catch (err) {
    next(err);
  }
});

export default router;
