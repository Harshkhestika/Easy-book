import crypto from 'crypto';
import express from 'express';
import Decimal from 'decimal.js';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { decryptSensitive, encryptSensitive, hashProToken } from '../../utils/proCrypto.js';
import { buildZipBuffer } from '../../utils/zipBuffer.js';
import { sendTableExport } from '../pro/proExportHelper.js';
import {
  authenticateQuickBilling,
  deleteQbDiskFile,
  logBillingActivity,
  requireQuickBusiness,
  resolveQbAssetPath,
  saveQbBufferToDisk
} from './quickBillingAuth.js';
import {
  computePaymentAndInvoiceStatus,
  computeQuickBillingInvoice,
  resolveFinancialYear
} from './quickBillingEngine.js';
import { buildQuickBillingPdfBuffer } from './quickBillingPdf.js';
import { resolveStateAndCode } from './indianStates.js';

const router = express.Router();

// ============================================================================
// PUBLIC SHARE VIEWING & DOWNLOAD (NO LOGIN REQUIRED, STRICT TOKEN SECURITY)
// ============================================================================
async function resolveValidShareLink(rawToken) {
  const token = String(rawToken || '').trim();
  if (token.length < 16) throw new AppError('Invalid share link token', 404, 'QB_SHARE_NOT_FOUND');
  const tokenHash = hashProToken(token);
  const link = await prisma.billingShareLink.findUnique({
    where: { tokenHash },
    include: {
      invoice: {
        include: {
          items: { orderBy: { sortOrder: 'asc' } },
          payments: { orderBy: { paymentDate: 'desc' } },
          business: { select: { settings: true } }
        }
      }
    }
  });
  if (!link || link.isRevoked) {
    throw new AppError('This invoice link has been revoked or does not exist', 403, 'QB_SHARE_REVOKED');
  }
  if (link.expiresAt && link.expiresAt < new Date()) {
    throw new AppError('This invoice link has expired', 410, 'QB_SHARE_EXPIRED');
  }
  if (link.invoice?.business?.settings?.publicSharingEnabled === false) {
    throw new AppError('Public invoice sharing is disabled by this business', 403, 'QB_SHARE_DISABLED');
  }
  return link;
}

function sanitizePublicInvoice(inv, token) {
  const sup = inv.supplierSnapshotJson || {};
  // Strip internal notes & internal DB IDs as much as possible cleanly
  return {
    invoiceNo: inv.invoiceNo,
    invoiceType: inv.invoiceType,
    invoiceStatus: inv.invoiceStatus,
    paymentStatus: inv.paymentStatus,
    invoiceDate: inv.invoiceDate,
    dueDate: inv.dueDate,
    supplyDate: inv.supplyDate,
    financialYear: inv.financialYear,
    placeOfSupply: inv.placeOfSupply,
    placeOfSupplyCode: inv.placeOfSupplyCode,
    isIntraState: inv.isIntraState,
    reverseCharge: inv.reverseCharge,
    challanType: inv.challanType,
    referenceNo: inv.referenceNo,
    adjustmentAmount: inv.adjustmentAmount,
    transportMode: inv.transportMode,
    vehicleNumber: inv.vehicleNumber,
    templateSnapshot: inv.templateSnapshot,
    pdfOrientation: inv.pdfOrientation,
    copyType: inv.copyType,
    currency: inv.currency,
    supplier: {
      ...sup,
      hasLogo: Boolean(sup.logoKey),
      hasSignature: Boolean(sup.signatureKey),
      logoUrl: sup.logoKey ? `/api/v1/quick-billing/public/share/${encodeURIComponent(token)}/assets/logo` : null,
      signatureUrl: sup.signatureKey ? `/api/v1/quick-billing/public/share/${encodeURIComponent(token)}/assets/signature` : null
    },
    customer: inv.customerSnapshotJson,
    consignee: inv.consigneeSnapshotJson || inv.customerSnapshotJson,
    items: (inv.items || []).map((it) => ({
      productName: it.productName,
      hsnSac: it.hsnSac,
      quantity: it.quantity,
      unit: it.unit,
      unitPrice: it.unitPrice,
      grossAmount: it.grossAmount,
      discountAmount: it.discountAmount,
      taxableAmount: it.taxableAmount,
      gstRate: it.gstRate,
      taxTreatment: it.taxTreatment,
      cgstRate: it.cgstRate,
      cgstAmount: it.cgstAmount,
      sgstRate: it.sgstRate,
      sgstAmount: it.sgstAmount,
      igstRate: it.igstRate,
      igstAmount: it.igstAmount,
      taxAmount: it.taxAmount,
      lineTotal: it.lineTotal
    })),
    subtotalGross: inv.subtotalGross,
    itemDiscountTotal: inv.itemDiscountTotal,
    invoiceDiscountAmount: inv.invoiceDiscountAmount,
    totalDiscount: inv.totalDiscount,
    taxableTotal: inv.taxableTotal,
    cgstTotal: inv.cgstTotal,
    sgstTotal: inv.sgstTotal,
    igstTotal: inv.igstTotal,
    taxTotal: inv.taxTotal,
    freightCharge: inv.freightCharge,
    insuranceCharge: inv.insuranceCharge,
    packingForwardingCharge: inv.packingForwardingCharge,
    deliveryCharge: inv.deliveryCharge,
    packagingCharge: inv.packagingCharge,
    transportCharge: inv.transportCharge,
    otherCharge: inv.otherCharge,
    otherChargesTotal: inv.otherChargesTotal,
    additionalChargesTaxRate: inv.additionalChargesTaxRate,
    additionalChargesTaxTotal: inv.additionalChargesTaxTotal,
    roundOff: inv.roundOff,
    grandTotal: inv.grandTotal,
    paidAmount: inv.paidAmount,
    balanceDue: inv.balanceDue,
    paymentMethod: inv.paymentMethod,
    paymentTerms: inv.paymentTerms,
    termsAndConditions: inv.termsAndConditions,
    customerNotes: inv.customerNotes,
    cancelReason: inv.cancelReason
  };
}

router.get('/public/share/:token', async (req, res, next) => {
  try {
    const link = await resolveValidShareLink(req.params.token);
    await prisma.billingShareLink.update({
      where: { id: link.id },
      data: { viewCount: { increment: 1 }, lastViewedAt: new Date() }
    });
    res.json(sanitizePublicInvoice(link.invoice, req.params.token));
  } catch (err) {
    next(err);
  }
});

router.get('/public/share/:token/pdf', async (req, res, next) => {
  try {
    const link = await resolveValidShareLink(req.params.token);
    const layout = req.query.layout ? String(req.query.layout).toUpperCase() : link.invoice.templateSnapshot;
    const orientation = req.query.orientation ? String(req.query.orientation).toUpperCase() : link.invoice.pdfOrientation;
    const copyType = req.query.copyType ? String(req.query.copyType).toUpperCase() : link.invoice.copyType;
    const buf = await buildQuickBillingPdfBuffer(link.invoice, layout, { orientation, copyType });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${link.invoice.invoiceNo.replace(/\//g, '-')}.pdf"`);
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

router.get('/public/share/:token/assets/:kind', async (req, res, next) => {
  try {
    const link = await resolveValidShareLink(req.params.token);
    const sup = link.invoice.supplierSnapshotJson || {};
    const key = req.params.kind === 'signature' ? sup.signatureKey : sup.logoKey;
    const absPath = resolveQbAssetPath(key);
    if (!absPath) throw new AppError('Asset not found', 404, 'QB_ASSET_NOT_FOUND');
    res.sendFile(absPath);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// AUTHENTICATED BUSINESS ROUTES
// ============================================================================
router.use('/businesses', authenticateQuickBilling);

function buildSupplierSnapshot(business, settings) {
  return {
    businessName: business.businessName,
    ownerName: business.ownerName,
    address: business.address,
    city: business.city,
    state: business.state,
    stateCode: business.stateCode,
    pinCode: business.pinCode,
    mobile: business.mobile,
    email: business.email,
    website: business.website,
    headOfficeAddress: business.headOfficeAddress,
    cinNo: business.cinNo,
    gstStatus: business.gstStatus,
    gstin: business.gstin,
    pan: business.pan,
    logoKey: business.logoKey,
    signatureKey: business.signatureKey,
    bankDetails: {
      bankName: settings?.bankName || null,
      bankAccountNo: settings?.bankAccountNo || null,
      bankIfsc: settings?.bankIfsc || null,
      bankBranch: settings?.bankBranch || null,
      upiId: settings?.upiId || null
    }
  };
}

function buildConsigneeSnapshot(consObj, custSnap) {
  if (!consObj || consObj.sameAsBilling) {
    return {
      name: custSnap.name,
      shippingAddress: custSnap.shippingAddress || custSnap.billingAddress,
      gstin: custSnap.gstin || '',
      city: custSnap.city || '',
      state: custSnap.state || '',
      stateCode: custSnap.stateCode || '',
      pinCode: custSnap.pinCode || ''
    };
  }
  const st = consObj.state || consObj.stateCode
    ? resolveStateAndCode(consObj.stateCode || consObj.state, custSnap.state || '', custSnap.stateCode || '')
    : { name: custSnap.state || '', code: custSnap.stateCode || '' };
  return {
    name: String(consObj.name || custSnap.name || '').trim(),
    shippingAddress: consObj.shippingAddress?.trim() || custSnap.shippingAddress || '',
    gstin: consObj.gstin?.trim().toUpperCase() || custSnap.gstin || '',
    city: consObj.city?.trim() || '',
    state: st.name,
    stateCode: st.code,
    pinCode: consObj.pinCode?.trim() || ''
  };
}

async function persistInvoicePdfRecord(business, inv, profileId) {
  const buf = await buildQuickBillingPdfBuffer(inv, inv.templateSnapshot || 'A4', {
    orientation: inv.pdfOrientation || 'LANDSCAPE',
    copyType: inv.copyType || 'ORIGINAL'
  });
  const fileName = `${inv.invoiceNo.replace(/[^a-zA-Z0-9._-]/g, '-')}.pdf`;
  const saved = saveQbBufferToDisk(business.id, 'pdfs', fileName, buf);

  const existing = await prisma.billingStoredFile.findFirst({
    where: { businessId: business.id, invoiceId: inv.id, fileType: 'INVOICE_PDF', status: { not: 'DELETED' } }
  });
  if (existing) {
    await prisma.billingStoredFile.update({
      where: { id: existing.id },
      data: { fileName, storageKey: saved.storageKey, fileSize: saved.fileSize }
    });
  } else {
    await prisma.billingStoredFile.create({
      data: {
        businessId: business.id,
        invoiceId: inv.id,
        fileName,
        fileType: 'INVOICE_PDF',
        mimeType: 'application/pdf',
        storageKey: saved.storageKey,
        fileSize: saved.fileSize,
        status: 'ACTIVE',
        uploadedByProfileId: profileId || null
      }
    });
  }
  return saved;
}

function buildCustomerSnapshot(custObj) {
  const sameShip = Boolean(custObj.shippingSameAsBilling);
  const resolvedCustState = custObj.state || custObj.stateCode
    ? resolveStateAndCode(custObj.stateCode || custObj.state, custObj.state || '', '')
    : { name: custObj.state || '', code: custObj.stateCode || '' };
  return {
    name: String(custObj.name || 'Walk-in Customer').trim(),
    mobile: custObj.mobile?.trim() || '',
    email: custObj.email?.trim() || '',
    gstStatus: custObj.gstStatus || 'UNREGISTERED',
    gstin: custObj.gstin?.trim().toUpperCase() || '',
    billingAddress: custObj.billingAddress?.trim() || '',
    shippingAddress: sameShip ? (custObj.billingAddress?.trim() || '') : (custObj.shippingAddress?.trim() || ''),
    city: custObj.city?.trim() || '',
    state: resolvedCustState.name,
    stateCode: resolvedCustState.code,
    pinCode: custObj.pinCode?.trim() || ''
  };
}

async function allocateInvoiceNumber(tx, business, financialYear, requestedInvoiceNo = null, invoiceType = 'TAX_INVOICE') {
  const seqRow = await tx.billingNumberSequence.upsert({
    where: { businessId_financialYear: { businessId: business.id, financialYear } },
    update: { lastSeq: { increment: 1 } },
    create: { businessId: business.id, financialYear, lastSeq: 1 }
  });
  const seqNo = seqRow.lastSeq;
  const basePrefix = (business.invoicePrefix || 'EB').trim().toUpperCase();
  const prefix = invoiceType === 'DELIVERY_CHALLAN' ? 'DC' : invoiceType === 'CREDIT_NOTE' ? 'CN' : basePrefix;
  const fyYear = financialYear.slice(0, 4);
  let invoiceNo = requestedInvoiceNo ? String(requestedInvoiceNo).trim().toUpperCase() : `${prefix}-${fyYear}-${String(seqNo).padStart(4, '0')}`;

  // Guarantee uniqueness even if custom number collided
  const dup = await tx.billingInvoice.findFirst({
    where: { businessId: business.id, financialYear, invoiceNo }
  });
  if (dup) {
    invoiceNo = `${prefix}-${fyYear}-${String(seqNo).padStart(4, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  }
  return { invoiceNo, sequenceNo: seqNo };
}

// ----------------------------------------------------------------------------
// CUSTOMERS CRUD + STATEMENT
// ----------------------------------------------------------------------------
router.get('/businesses/:businessId/customers', requireQuickBusiness, async (req, res, next) => {
  try {
    const search = req.query.search ? String(req.query.search).trim() : '';
    const customers = await prisma.billingCustomer.findMany({
      where: {
        businessId: req.qbBusinessId,
        isDeleted: false,
        ...(search ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { mobile: { contains: search, mode: 'insensitive' } },
            { gstin: { contains: search, mode: 'insensitive' } }
          ]
        } : {})
      },
      include: {
        invoices: {
          where: { invoiceStatus: { notIn: ['DRAFT', 'CANCELLED'] } },
          select: { id: true, invoiceNo: true, invoiceDate: true, grandTotal: true, paidAmount: true, balanceDue: true }
        }
      },
      orderBy: { updatedAt: 'desc' }
    });

    const formatted = customers.map((c) => {
      const totalPurchases = c.invoices.reduce((s, inv) => s + Number(inv.grandTotal || 0), 0);
      const totalOutstanding = c.invoices.reduce((s, inv) => s + Number(inv.balanceDue || 0), 0);
      const sortedDates = c.invoices.map((inv) => new Date(inv.invoiceDate)).sort((a, b) => b - a);
      return {
        id: c.id,
        businessId: c.businessId,
        name: c.name,
        mobile: c.mobile,
        email: c.email,
        gstStatus: c.gstStatus,
        gstin: c.gstin,
        billingAddress: c.billingAddress,
        shippingAddress: c.shippingAddress,
        city: c.city,
        state: c.state,
        stateCode: c.stateCode,
        pinCode: c.pinCode,
        notes: c.notes,
        invoiceCount: c.invoices.length,
        totalPurchases: Number(totalPurchases.toFixed(2)),
        totalOutstanding: Number(totalOutstanding.toFixed(2)),
        lastInvoiceDate: sortedDates[0] || null
      };
    });
    res.json(formatted);
  } catch (err) {
    next(err);
  }
});

router.post('/businesses/:businessId/customers', requireQuickBusiness, async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(1),
      mobile: z.string().optional().nullable(),
      email: z.string().optional().nullable(),
      gstStatus: z.enum(['REGULAR', 'COMPOSITION', 'UNREGISTERED', 'SEZ_EXPORT', 'OTHER']).default('UNREGISTERED'),
      gstin: z.string().optional().nullable(),
      billingAddress: z.string().optional().nullable(),
      shippingAddress: z.string().optional().nullable(),
      city: z.string().optional().nullable(),
      state: z.string().optional().nullable(),
      stateCode: z.string().optional().nullable(),
      pinCode: z.string().optional().nullable(),
      notes: z.string().optional().nullable()
    }).parse(req.body);

    const st = body.state || body.stateCode ? resolveStateAndCode(body.stateCode || body.state, body.state || '', '') : { name: null, code: null };
    const created = await prisma.billingCustomer.create({
      data: {
        businessId: req.qbBusinessId,
        name: body.name.trim(),
        mobile: body.mobile?.trim() || null,
        email: body.email?.trim() || null,
        gstStatus: body.gstStatus,
        gstin: body.gstin?.trim().toUpperCase() || null,
        billingAddress: body.billingAddress?.trim() || null,
        shippingAddress: body.shippingAddress?.trim() || body.billingAddress?.trim() || null,
        city: body.city?.trim() || null,
        state: st.name,
        stateCode: st.code,
        pinCode: body.pinCode?.trim() || null,
        notes: body.notes?.trim() || null
      }
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/businesses/:businessId/customers/:customerId', requireQuickBusiness, async (req, res, next) => {
  try {
    const existing = await prisma.billingCustomer.findFirst({
      where: { id: req.params.customerId, businessId: req.qbBusinessId, isDeleted: false }
    });
    if (!existing) throw new AppError('Customer not found', 404, 'QB_CUSTOMER_NOT_FOUND');

    const body = z.object({
      name: z.string().min(1).optional(),
      mobile: z.string().optional().nullable(),
      email: z.string().optional().nullable(),
      gstStatus: z.enum(['REGULAR', 'COMPOSITION', 'UNREGISTERED', 'SEZ_EXPORT', 'OTHER']).optional(),
      gstin: z.string().optional().nullable(),
      billingAddress: z.string().optional().nullable(),
      shippingAddress: z.string().optional().nullable(),
      city: z.string().optional().nullable(),
      state: z.string().optional().nullable(),
      stateCode: z.string().optional().nullable(),
      pinCode: z.string().optional().nullable(),
      notes: z.string().optional().nullable()
    }).parse(req.body);

    const st = body.state || body.stateCode ? resolveStateAndCode(body.stateCode || body.state, existing.state || '', existing.stateCode || '') : null;

    const updated = await prisma.billingCustomer.update({
      where: { id: existing.id },
      data: {
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.mobile !== undefined ? { mobile: body.mobile?.trim() || null } : {}),
        ...(body.email !== undefined ? { email: body.email?.trim() || null } : {}),
        ...(body.gstStatus ? { gstStatus: body.gstStatus } : {}),
        ...(body.gstin !== undefined ? { gstin: body.gstin?.trim().toUpperCase() || null } : {}),
        ...(body.billingAddress !== undefined ? { billingAddress: body.billingAddress?.trim() || null } : {}),
        ...(body.shippingAddress !== undefined ? { shippingAddress: body.shippingAddress?.trim() || null } : {}),
        ...(body.city !== undefined ? { city: body.city?.trim() || null } : {}),
        ...(st ? { state: st.name, stateCode: st.code } : {}),
        ...(body.pinCode !== undefined ? { pinCode: body.pinCode?.trim() || null } : {}),
        ...(body.notes !== undefined ? { notes: body.notes?.trim() || null } : {})
      }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/businesses/:businessId/customers/:customerId', requireQuickBusiness, async (req, res, next) => {
  try {
    const existing = await prisma.billingCustomer.findFirst({
      where: { id: req.params.customerId, businessId: req.qbBusinessId, isDeleted: false }
    });
    if (!existing) throw new AppError('Customer not found', 404, 'QB_CUSTOMER_NOT_FOUND');
    await prisma.billingCustomer.update({ where: { id: existing.id }, data: { isDeleted: true } });
    res.json({ message: 'Customer removed cleanly (historical invoices preserved)' });
  } catch (err) {
    next(err);
  }
});

router.get('/businesses/:businessId/customers/:customerId/statement', requireQuickBusiness, async (req, res, next) => {
  try {
    const customer = await prisma.billingCustomer.findFirst({
      where: { id: req.params.customerId, businessId: req.qbBusinessId, isDeleted: false }
    });
    if (!customer) throw new AppError('Customer not found', 404, 'QB_CUSTOMER_NOT_FOUND');

    const invoices = await prisma.billingInvoice.findMany({
      where: { businessId: req.qbBusinessId, customerId: customer.id },
      include: { payments: { orderBy: { paymentDate: 'asc' } } },
      orderBy: { invoiceDate: 'desc' }
    });

    const active = invoices.filter((i) => !['DRAFT', 'CANCELLED'].includes(i.invoiceStatus));
    const totalPurchases = active.reduce((s, i) => s + Number(i.grandTotal || 0), 0);
    const totalPaid = active.reduce((s, i) => s + Number(i.paidAmount || 0), 0);
    const totalOutstanding = active.reduce((s, i) => s + Number(i.balanceDue || 0), 0);

    if (req.query.export === 'pdf' || req.query.export === 'csv' || req.query.export === 'xlsx') {
      return sendTableExport({
        res,
        format: String(req.query.export),
        title: `Customer Statement — ${customer.name}`,
        subtitle: `Total Billed: Rs ${totalPurchases.toFixed(2)} | Outstanding: Rs ${totalOutstanding.toFixed(2)}`,
        filename: `statement-${customer.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        firmName: req.qbBusiness.businessName,
        columns: [
          { key: 'invoiceNo', label: 'Invoice #', width: 18 },
          { key: 'date', label: 'Date', width: 12 },
          { key: 'status', label: 'Status', width: 14 },
          { key: 'grandTotal', label: 'Total', width: 14, align: 'right', numeric: true },
          { key: 'paidAmount', label: 'Paid', width: 14, align: 'right', numeric: true },
          { key: 'balanceDue', label: 'Balance', width: 14, align: 'right', numeric: true }
        ],
        rows: invoices.map((i) => ({
          invoiceNo: i.invoiceNo,
          date: i.invoiceDate.toISOString().slice(0, 10),
          status: i.invoiceStatus,
          grandTotal: Number(i.grandTotal),
          paidAmount: Number(i.paidAmount),
          balanceDue: Number(i.balanceDue)
        }))
      });
    }

    res.json({
      customer,
      summary: {
        invoiceCount: active.length,
        totalPurchases: Number(totalPurchases.toFixed(2)),
        totalPaid: Number(totalPaid.toFixed(2)),
        totalOutstanding: Number(totalOutstanding.toFixed(2)),
        lastInvoiceDate: active[0]?.invoiceDate || null
      },
      invoices
    });
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------------------------
// DASHBOARD & REPORTS
// ----------------------------------------------------------------------------
router.get('/businesses/:businessId/dashboard', requireQuickBusiness, async (req, res, next) => {
  try {
    const now = new Date();
    const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const invoices = await prisma.billingInvoice.findMany({
      where: { businessId: req.qbBusinessId },
      orderBy: { invoiceDate: 'desc' },
      include: { items: { select: { id: true } } }
    });

    const active = invoices.filter((i) => !['DRAFT', 'CANCELLED'].includes(i.invoiceStatus) && !['DELIVERY_CHALLAN', 'CREDIT_NOTE'].includes(i.invoiceType));
    const todays = active.filter((i) => new Date(i.invoiceDate) >= startOfToday);
    const thisMonth = active.filter((i) => new Date(i.invoiceDate) >= startOfMonth);

    const monthMap = new Map();
    for (let m = 5; m >= 0; m -= 1) {
      const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 1));
      const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      monthMap.set(key, {
        month: key,
        label: dt.toLocaleString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' }),
        sales: 0,
        gst: 0,
        count: 0
      });
    }
    for (const inv of active) {
      const dt = new Date(inv.invoiceDate);
      const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      if (monthMap.has(key)) {
        const entry = monthMap.get(key);
        entry.sales += Number(inv.grandTotal || 0);
        entry.gst += Number(inv.taxTotal || 0);
        entry.count += 1;
      }
    }

    res.json({
      kpis: {
        totalBills: active.length,
        todaysBills: todays.length,
        thisMonthSales: Number(thisMonth.reduce((s, i) => s + Number(i.grandTotal || 0), 0).toFixed(2)),
        totalGstCollected: Number(active.reduce((s, i) => s + Number(i.taxTotal || 0), 0).toFixed(2)),
        paidBills: active.filter((i) => i.paymentStatus === 'PAID').length,
        unpaidBills: active.filter((i) => ['UNPAID', 'PARTIAL'].includes(i.paymentStatus)).length,
        draftBills: invoices.filter((i) => i.invoiceStatus === 'DRAFT').length
      },
      monthlySeries: Array.from(monthMap.values()),
      recentBills: invoices.slice(0, 10).map((i) => ({
        id: i.id,
        invoiceNo: i.invoiceNo,
        invoiceDate: i.invoiceDate,
        invoiceType: i.invoiceType,
        invoiceStatus: i.invoiceStatus,
        paymentStatus: i.paymentStatus,
        customerName: i.customerSnapshotJson?.name || 'Customer',
        grandTotal: Number(i.grandTotal),
        balanceDue: Number(i.balanceDue)
      }))
    });
  } catch (err) {
    next(err);
  }
});

async function buildReportsPayload(businessId, query) {
  const { fromDate, toDate, financialYear, customerId, invoiceStatus } = query;
  const where = {
    businessId,
    invoiceType: { notIn: ['DELIVERY_CHALLAN', 'CREDIT_NOTE'] },
    ...(financialYear && financialYear !== 'ALL' ? { financialYear: String(financialYear) } : {}),
    ...(customerId && customerId !== 'ALL' ? { customerId: String(customerId) } : {}),
    ...(invoiceStatus && invoiceStatus !== 'ALL'
      ? { invoiceStatus: String(invoiceStatus) }
      : { invoiceStatus: { notIn: ['CANCELLED', 'DRAFT'] } })
  };
  if (fromDate || toDate) {
    where.invoiceDate = {
      ...(fromDate ? { gte: new Date(String(fromDate)) } : {}),
      ...(toDate ? { lte: new Date(`${String(toDate)}T23:59:59.999Z`) } : {})
    };
  }

  const invoices = await prisma.billingInvoice.findMany({ where, orderBy: { invoiceDate: 'desc' } });

  const now = new Date();
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const weekStart = new Date(todayStart);
  weekStart.setUTCDate(weekStart.getUTCDate() - 6);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  let dailySales = 0; let weeklySales = 0; let monthlySales = 0; let annualSales = 0;
  let taxableSum = 0; let cgstSum = 0; let sgstSum = 0; let igstSum = 0;
  let discountSum = 0; let paidSum = 0; let outstandingSum = 0;

  const dailyMap = new Map();
  const monthlyMap = new Map();
  const customerMap = new Map();

  for (const inv of invoices) {
    const dt = new Date(inv.invoiceDate);
    const total = Number(inv.grandTotal || 0);
    const paid = Number(inv.paidAmount || 0);
    const bal = Number(inv.balanceDue || 0);

    annualSales += total;
    if (dt >= todayStart) dailySales += total;
    if (dt >= weekStart) weeklySales += total;
    if (dt >= monthStart) monthlySales += total;

    taxableSum += Number(inv.taxableTotal || 0);
    cgstSum += Number(inv.cgstTotal || 0);
    sgstSum += Number(inv.sgstTotal || 0);
    igstSum += Number(inv.igstTotal || 0);
    discountSum += Number(inv.totalDiscount || 0);
    paidSum += paid;
    outstandingSum += bal;

    const dayKey = dt.toISOString().slice(0, 10);
    dailyMap.set(dayKey, (dailyMap.get(dayKey) || 0) + total);

    const moKey = dayKey.slice(0, 7);
    if (!monthlyMap.has(moKey)) monthlyMap.set(moKey, { month: moKey, sales: 0, gst: 0, paid: 0 });
    const mr = monthlyMap.get(moKey);
    mr.sales += total;
    mr.gst += Number(inv.taxTotal || 0);
    mr.paid += paid;

    const cName = inv.customerSnapshotJson?.name || 'Walk-in Customer';
    if (!customerMap.has(cName)) customerMap.set(cName, { customerName: cName, invoiceCount: 0, totalSales: 0, paidAmount: 0, outstanding: 0 });
    const cr = customerMap.get(cName);
    cr.invoiceCount += 1;
    cr.totalSales += total;
    cr.paidAmount += paid;
    cr.outstanding += bal;
  }

  return {
    summary: {
      invoiceCount: invoices.length,
      dailySales: Number(dailySales.toFixed(2)),
      weeklySales: Number(weeklySales.toFixed(2)),
      monthlySales: Number(monthlySales.toFixed(2)),
      annualSales: Number(annualSales.toFixed(2)),
      taxableValue: Number(taxableSum.toFixed(2)),
      gstCollected: Number((cgstSum + sgstSum + igstSum).toFixed(2)),
      cgstSummary: Number(cgstSum.toFixed(2)),
      sgstSummary: Number(sgstSum.toFixed(2)),
      igstSummary: Number(igstSum.toFixed(2)),
      discountSummary: Number(discountSum.toFixed(2)),
      paidAmount: Number(paidSum.toFixed(2)),
      outstandingAmount: Number(outstandingSum.toFixed(2)),
      paidBillsCount: invoices.filter((i) => i.paymentStatus === 'PAID').length,
      unpaidBillsCount: invoices.filter((i) => ['UNPAID', 'PARTIAL'].includes(i.paymentStatus)).length
    },
    dailySeries: Array.from(dailyMap.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-14).map(([date, sales]) => ({ date, sales: Number(sales.toFixed(2)) })),
    monthlySeries: Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
    customerWiseSales: Array.from(customerMap.values()).sort((a, b) => b.totalSales - a.totalSales),
    invoices: invoices.map((i) => ({
      invoiceNo: i.invoiceNo,
      date: i.invoiceDate.toISOString().slice(0, 10),
      customerName: i.customerSnapshotJson?.name || 'Customer',
      taxableTotal: Number(i.taxableTotal),
      cgstTotal: Number(i.cgstTotal),
      sgstTotal: Number(i.sgstTotal),
      igstTotal: Number(i.igstTotal),
      taxTotal: Number(i.taxTotal),
      totalDiscount: Number(i.totalDiscount),
      grandTotal: Number(i.grandTotal),
      paidAmount: Number(i.paidAmount),
      balanceDue: Number(i.balanceDue),
      paymentStatus: i.paymentStatus,
      invoiceStatus: i.invoiceStatus
    }))
  };
}

router.get('/businesses/:businessId/reports', requireQuickBusiness, async (req, res, next) => {
  try {
    const data = await buildReportsPayload(req.qbBusinessId, req.query);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/businesses/:businessId/reports/export/:format', requireQuickBusiness, async (req, res, next) => {
  try {
    const data = await buildReportsPayload(req.qbBusinessId, req.query);
    return sendTableExport({
      res,
      format: req.params.format,
      title: 'Quick Billing GST & Sales Report',
      subtitle: `${data.summary.invoiceCount} bill(s) | Sales: Rs ${data.summary.annualSales.toFixed(2)} | GST: Rs ${data.summary.gstCollected.toFixed(2)}`,
      filename: `quick-billing-report-${req.qbBusiness.businessCode.toLowerCase()}`,
      firmName: req.qbBusiness.businessName,
      columns: [
        { key: 'invoiceNo', label: 'Invoice #', width: 16 },
        { key: 'date', label: 'Date', width: 11 },
        { key: 'customerName', label: 'Customer', width: 22 },
        { key: 'taxableTotal', label: 'Taxable', width: 12, align: 'right', numeric: true },
        { key: 'cgstTotal', label: 'CGST', width: 10, align: 'right', numeric: true },
        { key: 'sgstTotal', label: 'SGST', width: 10, align: 'right', numeric: true },
        { key: 'igstTotal', label: 'IGST', width: 10, align: 'right', numeric: true },
        { key: 'grandTotal', label: 'Total', width: 12, align: 'right', numeric: true },
        { key: 'paidAmount', label: 'Paid', width: 11, align: 'right', numeric: true },
        { key: 'balanceDue', label: 'Due', width: 11, align: 'right', numeric: true }
      ],
      rows: data.invoices
    });
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------------------------
// INVOICES CRUD, ISSUE, DUPLICATE, CORRECT, CANCEL, PAYMENTS, PDF & SHARE
// ----------------------------------------------------------------------------
const itemSchema = z.object({
  productName: z.string().min(1),
  hsnSac: z.string().optional().nullable(),
  quantity: z.coerce.number().positive(),
  unit: z.string().min(1).default('PCS'),
  unitPrice: z.coerce.number().min(0),
  discountType: z.enum(['FIXED', 'PERCENT']).default('FIXED'),
  discountValue: z.coerce.number().min(0).default(0),
  gstRate: z.coerce.number().min(0).max(100).default(0),
  taxTreatment: z.enum(['CGST_SGST', 'IGST', 'EXEMPT', 'NIL_RATED', 'NON_GST']).optional().nullable()
});

const invoicePayloadSchema = z.object({
  mode: z.enum(['DRAFT', 'ISSUE']).default('ISSUE'),
  idempotencyKey: z.string().max(120).optional().nullable(),
  invoiceNo: z.string().optional().nullable(),
  invoiceDate: z.string().optional(),
  dueDate: z.string().optional().nullable(),
  supplyDate: z.string().optional().nullable(),
  invoiceType: z.enum(['TAX_INVOICE', 'BILL_OF_SUPPLY', 'ESTIMATE', 'PROFORMA', 'DELIVERY_CHALLAN', 'CREDIT_NOTE']).optional(),
  challanType: z.string().max(100).optional().nullable(),
  referenceNo: z.string().max(80).optional().nullable(),
  adjustmentAmount: z.coerce.number().optional().default(0),
  placeOfSupply: z.string().optional(),
  placeOfSupplyCode: z.string().optional(),
  reverseCharge: z.boolean().default(false),
  templateSnapshot: z.enum(['A4', 'COMPACT', 'THERMAL_80', 'THERMAL_58']).optional(),
  pdfOrientation: z.enum(['LANDSCAPE', 'PORTRAIT']).optional(),
  copyType: z.enum(['ORIGINAL', 'DUPLICATE', 'TRIPLICATE', 'EXTRA']).optional(),
  transportMode: z.string().optional().nullable(),
  customerId: z.string().optional().nullable(),
  saveCustomer: z.boolean().default(false),
  customer: z.object({
    name: z.string().min(1),
    mobile: z.string().optional().nullable(),
    email: z.string().optional().nullable(),
    gstStatus: z.enum(['REGULAR', 'COMPOSITION', 'UNREGISTERED', 'SEZ_EXPORT', 'OTHER']).default('UNREGISTERED'),
    gstin: z.string().optional().nullable(),
    billingAddress: z.string().optional().nullable(),
    shippingAddress: z.string().optional().nullable(),
    shippingSameAsBilling: z.boolean().optional(),
    city: z.string().optional().nullable(),
    state: z.string().optional().nullable(),
    stateCode: z.string().optional().nullable(),
    pinCode: z.string().optional().nullable()
  }),
  consignee: z.object({
    sameAsBilling: z.boolean().optional(),
    name: z.string().optional().nullable(),
    shippingAddress: z.string().optional().nullable(),
    gstin: z.string().optional().nullable(),
    city: z.string().optional().nullable(),
    state: z.string().optional().nullable(),
    stateCode: z.string().optional().nullable(),
    pinCode: z.string().optional().nullable()
  }).optional(),
  items: z.array(itemSchema).min(1),
  invoiceDiscountType: z.enum(['FIXED', 'PERCENT']).default('FIXED'),
  invoiceDiscountValue: z.coerce.number().min(0).default(0),
  freightCharge: z.coerce.number().min(0).default(0),
  insuranceCharge: z.coerce.number().min(0).default(0),
  packingForwardingCharge: z.coerce.number().min(0).default(0),
  deliveryCharge: z.coerce.number().min(0).default(0),
  packagingCharge: z.coerce.number().min(0).default(0),
  transportCharge: z.coerce.number().min(0).default(0),
  otherCharge: z.coerce.number().min(0).default(0),
  additionalChargesTaxRate: z.coerce.number().min(0).max(100).default(0),
  paymentMethod: z.string().optional().nullable(),
  initialPaidAmount: z.coerce.number().min(0).optional(),
  paymentReferenceNo: z.string().optional().nullable(),
  vehicleNumber: z.string().optional().nullable(),
  shippingInfo: z.string().optional().nullable(),
  paymentTerms: z.string().optional().nullable(),
  termsAndConditions: z.string().optional().nullable(),
  customerNotes: z.string().optional().nullable(),
  internalNotes: z.string().optional().nullable()
});

router.get('/businesses/:businessId/next-invoice-no', requireQuickBusiness, async (req, res, next) => {
  try {
    const docType = String(req.query.invoiceType || 'TAX_INVOICE').toUpperCase();
    const fy = resolveFinancialYear(new Date(), req.qbBusiness.financialYear);
    const seqRow = await prisma.billingNumberSequence.findUnique({
      where: { businessId_financialYear: { businessId: req.qbBusinessId, financialYear: fy } }
    });
    const nextSeq = (seqRow?.lastSeq || 0) + 1;
    const basePrefix = (req.qbBusiness.invoicePrefix || 'EB').trim().toUpperCase();
    const prefix = docType === 'DELIVERY_CHALLAN' ? 'DC' : docType === 'CREDIT_NOTE' ? 'CN' : basePrefix;
    res.json({
      financialYear: fy,
      nextSeq,
      nextInvoiceNo: `${prefix}-${fy.slice(0, 4)}-${String(nextSeq).padStart(4, '0')}`
    });
  } catch (err) {
    next(err);
  }
});

router.get('/businesses/:businessId/payments', requireQuickBusiness, async (req, res, next) => {
  try {
    const { search = '', method = 'ALL', fromDate = '', toDate = '' } = req.query;
    const where = {
      businessId: req.qbBusinessId,
      ...(method && method !== 'ALL' ? { method: String(method) } : {}),
      ...(fromDate || toDate ? {
        paymentDate: {
          ...(fromDate ? { gte: new Date(String(fromDate)) } : {}),
          ...(toDate ? { lte: new Date(`${String(toDate)}T23:59:59.999Z`) } : {})
        }
      } : {})
    };
    const [payments, unpaidInvoices] = await Promise.all([
      prisma.billingPayment.findMany({
        where,
        include: {
          invoice: {
            select: {
              id: true, invoiceNo: true, invoiceType: true, invoiceDate: true,
              grandTotal: true, paidAmount: true, balanceDue: true, paymentStatus: true,
              customerSnapshotJson: true
            }
          }
        },
        orderBy: { paymentDate: 'desc' }
      }),
      prisma.billingInvoice.findMany({
        where: {
          businessId: req.qbBusinessId,
          isArchived: false,
          invoiceType: { notIn: ['DELIVERY_CHALLAN', 'CREDIT_NOTE'] },
          invoiceStatus: { notIn: ['DRAFT', 'CANCELLED', 'PAID'] },
          balanceDue: { gt: 0 }
        },
        orderBy: { invoiceDate: 'desc' },
        select: { id: true, invoiceNo: true, invoiceDate: true, grandTotal: true, paidAmount: true, balanceDue: true, customerSnapshotJson: true }
      })
    ]);

    const q = String(search || '').trim().toLowerCase();
    const filtered = q
      ? payments.filter((p) => {
          const invNo = String(p.invoice?.invoiceNo || '').toLowerCase();
          const cName = String(p.invoice?.customerSnapshotJson?.name || '').toLowerCase();
          const refNo = String(p.referenceNo || '').toLowerCase();
          return invNo.includes(q) || cName.includes(q) || refNo.includes(q);
        })
      : payments;

    const totalReceived = filtered.reduce((s, p) => s + Number(p.amount || 0), 0);
    res.json({ totalReceived: Number(totalReceived.toFixed(2)), count: filtered.length, payments: filtered, unpaidInvoices });
  } catch (err) {
    next(err);
  }
});

router.get('/businesses/:businessId/invoices', requireQuickBusiness, async (req, res, next) => {
  try {
    const {
      search, invoiceDate, fromDate, toDate, financialYear, month,
      paymentStatus, invoiceStatus, invoiceType, taxType, minAmount, maxAmount,
      isArchived = 'false',
      sortBy = 'invoiceDate', sortDir = 'desc', page = '1', limit = '25'
    } = req.query;

    const statusParam = String(invoiceStatus || 'ALL');
    const typeParam = String(invoiceType || 'ALL').toUpperCase();
    const where = {
      businessId: req.qbBusinessId,
      ...(financialYear && financialYear !== 'ALL' ? { financialYear: String(financialYear) } : {}),
      ...(paymentStatus && paymentStatus !== 'ALL' ? { paymentStatus: String(paymentStatus) } : {}),
      ...(taxType === 'INTRA' ? { isIntraState: true } : taxType === 'INTER' ? { isIntraState: false } : {})
    };
    if (typeParam === 'SALES_INVOICES') {
      where.invoiceType = { notIn: ['DELIVERY_CHALLAN', 'CREDIT_NOTE'] };
    } else if (typeParam !== 'ALL') {
      where.invoiceType = typeParam;
    }

    if (statusParam === 'ARCHIVED') {
      where.isArchived = true;
    } else if (statusParam === 'UNPAID') {
      where.paymentStatus = { in: ['UNPAID', 'PARTIAL'] };
      where.invoiceStatus = { notIn: ['DRAFT', 'CANCELLED'] };
      where.isArchived = false;
    } else if (statusParam !== 'ALL') {
      where.invoiceStatus = statusParam;
      if (isArchived === 'false') where.isArchived = false;
      else if (isArchived === 'true') where.isArchived = true;
    } else if (isArchived === 'false') {
      where.isArchived = false;
    } else if (isArchived === 'true') {
      where.isArchived = true;
    }

    if (invoiceDate) {
      const day = String(invoiceDate);
      where.invoiceDate = { gte: new Date(`${day}T00:00:00.000Z`), lte: new Date(`${day}T23:59:59.999Z`) };
    } else if (fromDate || toDate) {
      where.invoiceDate = {
        ...(fromDate ? { gte: new Date(String(fromDate)) } : {}),
        ...(toDate ? { lte: new Date(`${String(toDate)}T23:59:59.999Z`) } : {})
      };
    } else if (month && month !== 'ALL' && /^\d{4}-\d{2}$/.test(String(month))) {
      const [y, m] = String(month).split('-').map(Number);
      where.invoiceDate = {
        gte: new Date(Date.UTC(y, m - 1, 1)),
        lt: new Date(Date.UTC(y, m, 1))
      };
    }

    if (minAmount || maxAmount) {
      where.grandTotal = {
        ...(minAmount ? { gte: Number(minAmount) } : {}),
        ...(maxAmount ? { lte: Number(maxAmount) } : {})
      };
    }

    const allRows = await prisma.billingInvoice.findMany({
      where,
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
        payments: { orderBy: { paymentDate: 'desc' } },
        shareLinks: { where: { isRevoked: false }, orderBy: { createdAt: 'desc' }, take: 1 }
      },
      orderBy: {
        [sortBy === 'grandTotal' ? 'grandTotal' : sortBy === 'invoiceNo' ? 'invoiceNo' : 'invoiceDate']: sortDir === 'asc' ? 'asc' : 'desc'
      }
    });

    const q = search ? String(search).trim().toLowerCase() : '';
    const filtered = q
      ? allRows.filter((inv) => {
          const cName = String(inv.customerSnapshotJson?.name || '').toLowerCase();
          const cMob = String(inv.customerSnapshotJson?.mobile || '').toLowerCase();
          return inv.invoiceNo.toLowerCase().includes(q) || cName.includes(q) || cMob.includes(q);
        })
      : allRows;

    const p = Math.max(1, Number(page) || 1);
    const l = Math.min(100, Math.max(1, Number(limit) || 25));
    const slice = filtered.slice((p - 1) * l, p * l);

    res.json({
      total: filtered.length,
      page: p,
      limit: l,
      invoices: slice
    });
  } catch (err) {
    next(err);
  }
});

router.get('/businesses/:businessId/invoices/export/:format', requireQuickBusiness, async (req, res, next) => {
  try {
    const invoices = await prisma.billingInvoice.findMany({
      where: { businessId: req.qbBusinessId },
      orderBy: { invoiceDate: 'desc' }
    });
    return sendTableExport({
      res,
      format: req.params.format,
      title: 'Quick Billing Invoices Register',
      subtitle: `${invoices.length} invoice(s)`,
      filename: `quick-bills-${req.qbBusiness.businessCode.toLowerCase()}`,
      firmName: req.qbBusiness.businessName,
      columns: [
        { key: 'invoiceNo', label: 'Invoice #', width: 16 },
        { key: 'date', label: 'Date', width: 11 },
        { key: 'customer', label: 'Customer', width: 22 },
        { key: 'taxableTotal', label: 'Taxable', width: 12, align: 'right', numeric: true },
        { key: 'taxTotal', label: 'GST', width: 10, align: 'right', numeric: true },
        { key: 'grandTotal', label: 'Total', width: 12, align: 'right', numeric: true },
        { key: 'paidAmount', label: 'Paid', width: 11, align: 'right', numeric: true },
        { key: 'balanceDue', label: 'Balance', width: 11, align: 'right', numeric: true },
        { key: 'status', label: 'Status', width: 13 }
      ],
      rows: invoices.map((i) => ({
        invoiceNo: i.invoiceNo,
        date: i.invoiceDate.toISOString().slice(0, 10),
        customer: i.customerSnapshotJson?.name || 'Customer',
        taxableTotal: Number(i.taxableTotal),
        taxTotal: Number(i.taxTotal),
        grandTotal: Number(i.grandTotal),
        paidAmount: Number(i.paidAmount),
        balanceDue: Number(i.balanceDue),
        status: `${i.invoiceStatus} (${i.paymentStatus})`
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.get('/businesses/:businessId/invoices/cancelled-deleted', requireQuickBusiness, async (req, res, next) => {
  try {
    const [bills, deletedLogs] = await Promise.all([
      prisma.billingInvoice.findMany({
        where: {
          businessId: req.qbBusinessId,
          OR: [{ invoiceStatus: 'CANCELLED' }, { isArchived: true }]
        },
        include: { items: { orderBy: { sortOrder: 'asc' } }, storedFiles: { where: { status: { not: 'DELETED' } } } },
        orderBy: { updatedAt: 'desc' }
      }),
      prisma.billingActivityLog.findMany({
        where: { businessId: req.qbBusinessId, action: { in: ['DRAFT_DELETED', 'INVOICE_CANCELLED', 'INVOICE_ARCHIVED', 'INVOICE_RESTORED'] } },
        orderBy: { createdAt: 'desc' },
        take: 40
      })
    ]);
    res.json({ bills, deletedLogs });
  } catch (err) {
    next(err);
  }
});

// Bulk Actions
router.post('/businesses/:businessId/invoices/bulk-pdf-zip', requireQuickBusiness, async (req, res, next) => {
  try {
    const { invoiceIds = [], layout, orientation, copyType } = z.object({
      invoiceIds: z.array(z.string()).min(1).max(50),
      layout: z.string().optional(),
      orientation: z.string().optional(),
      copyType: z.string().optional()
    }).parse(req.body);

    const invoices = await prisma.billingInvoice.findMany({
      where: { id: { in: invoiceIds }, businessId: req.qbBusinessId },
      include: { items: { orderBy: { sortOrder: 'asc' } }, payments: true }
    });
    if (!invoices.length) throw new AppError('No matching invoices found', 404, 'QB_INVOICE_NOT_FOUND');

    const entries = [];
    for (const inv of invoices) {
      const buf = await buildQuickBillingPdfBuffer(inv, layout || inv.templateSnapshot, { orientation, copyType });
      entries.push({ name: `${inv.invoiceNo.replace(/[^a-zA-Z0-9._-]/g, '-')}.pdf`, data: buf });
    }
    const zipBuf = buildZipBuffer(entries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="invoices-${req.qbBusiness.businessCode.toLowerCase()}.zip"`);
    res.send(zipBuf);
  } catch (err) {
    next(err);
  }
});

router.post('/businesses/:businessId/invoices/bulk-export/:format', requireQuickBusiness, async (req, res, next) => {
  try {
    const { invoiceIds = [] } = z.object({ invoiceIds: z.array(z.string()).min(1) }).parse(req.body);
    const invoices = await prisma.billingInvoice.findMany({
      where: { id: { in: invoiceIds }, businessId: req.qbBusinessId },
      orderBy: { invoiceDate: 'desc' }
    });
    return sendTableExport({
      res,
      format: req.params.format,
      title: 'Selected Quick Billing Invoices Export',
      subtitle: `${invoices.length} selected invoice(s)`,
      filename: `selected-bills-${req.qbBusiness.businessCode.toLowerCase()}`,
      firmName: req.qbBusiness.businessName,
      columns: [
        { key: 'invoiceNo', label: 'Invoice #', width: 16 },
        { key: 'date', label: 'Date', width: 11 },
        { key: 'customer', label: 'Customer', width: 22 },
        { key: 'taxableTotal', label: 'Taxable', width: 12, align: 'right', numeric: true },
        { key: 'taxTotal', label: 'GST', width: 10, align: 'right', numeric: true },
        { key: 'grandTotal', label: 'Total', width: 12, align: 'right', numeric: true },
        { key: 'paidAmount', label: 'Paid', width: 11, align: 'right', numeric: true },
        { key: 'balanceDue', label: 'Balance', width: 11, align: 'right', numeric: true },
        { key: 'status', label: 'Status', width: 14 }
      ],
      rows: invoices.map((i) => ({
        invoiceNo: i.invoiceNo,
        date: i.invoiceDate.toISOString().slice(0, 10),
        customer: i.customerSnapshotJson?.name || 'Customer',
        taxableTotal: Number(i.taxableTotal),
        taxTotal: Number(i.taxTotal),
        grandTotal: Number(i.grandTotal),
        paidAmount: Number(i.paidAmount),
        balanceDue: Number(i.balanceDue),
        status: `${i.invoiceStatus} (${i.paymentStatus})`
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.post('/businesses/:businessId/invoices/bulk-archive-drafts', requireQuickBusiness, async (req, res, next) => {
  try {
    const { invoiceIds = [], reason = 'Bulk archived drafts' } = z.object({
      invoiceIds: z.array(z.string()).min(1),
      reason: z.string().optional()
    }).parse(req.body);

    const drafts = await prisma.billingInvoice.findMany({
      where: { id: { in: invoiceIds }, businessId: req.qbBusinessId, invoiceStatus: 'DRAFT', isArchived: false }
    });
    if (!drafts.length) {
      throw new AppError('Only DRAFT bills can be bulk-archived. Issued or cancelled sales cannot be bulk-deleted/archived here.', 400, 'QB_BULK_DRAFT_ONLY');
    }

    await prisma.$transaction(async (tx) => {
      await tx.billingInvoice.updateMany({
        where: { id: { in: drafts.map((d) => d.id) } },
        data: {
          isArchived: true,
          archivedAt: new Date(),
          archivedByProfileId: req.qbProfile.id,
          archivedByName: req.qbProfile.fullName,
          archiveReason: reason
        }
      });
      await logBillingActivity(tx, {
        businessId: req.qbBusinessId,
        profileId: req.qbProfile.id,
        actorName: req.qbProfile.fullName,
        action: 'BULK_DRAFTS_ARCHIVED',
        entityType: 'BillingInvoice',
        summary: `Bulk archived ${drafts.length} draft bill(s)`
      });
    });

    res.json({ archivedCount: drafts.length });
  } catch (err) {
    next(err);
  }
});

router.get('/businesses/:businessId/invoices/:invoiceId', requireQuickBusiness, async (req, res, next) => {
  try {
    const inv = await prisma.billingInvoice.findFirst({
      where: { id: req.params.invoiceId, businessId: req.qbBusinessId },
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
        payments: { orderBy: { paymentDate: 'desc' } },
        shareLinks: { orderBy: { createdAt: 'desc' } },
        storedFiles: { where: { status: { not: 'DELETED' } } }
      }
    });
    if (!inv) throw new AppError('Invoice not found', 404, 'QB_INVOICE_NOT_FOUND');
    res.json(inv);
  } catch (err) {
    next(err);
  }
});

router.get('/businesses/:businessId/invoices/:invoiceId/history', requireQuickBusiness, async (req, res, next) => {
  try {
    const inv = await prisma.billingInvoice.findFirst({
      where: { id: req.params.invoiceId, businessId: req.qbBusinessId },
      select: { id: true, invoiceNo: true, invoiceStatus: true, cancelledAt: true, cancelledByName: true, cancelReason: true, isArchived: true, archivedAt: true, archivedByName: true, archiveReason: true }
    });
    if (!inv) throw new AppError('Invoice not found', 404, 'QB_INVOICE_NOT_FOUND');
    const logs = await prisma.billingActivityLog.findMany({
      where: { businessId: req.qbBusinessId, entityId: inv.id },
      orderBy: { createdAt: 'desc' }
    });
    res.json({ invoice: inv, logs });
  } catch (err) {
    next(err);
  }
});

// Create Draft OR Final Issued Invoice (idempotent + atomic transaction + backend recalculation + stored PDF)
router.post('/businesses/:businessId/invoices', requireQuickBusiness, async (req, res, next) => {
  try {
    const body = invoicePayloadSchema.parse(req.body);
    const business = req.qbBusiness;
    const settings = business.settings;

    // Duplicate submission protection
    if (body.idempotencyKey) {
      const existingIdemp = await prisma.billingInvoice.findFirst({
        where: { businessId: business.id, idempotencyKey: body.idempotencyKey },
        include: { items: { orderBy: { sortOrder: 'asc' } }, payments: true, shareLinks: true, storedFiles: true }
      });
      if (existingIdemp) {
        return res.status(200).json(existingIdemp);
      }
    }

    const invDate = body.invoiceDate ? new Date(body.invoiceDate) : new Date();
    const fy = resolveFinancialYear(invDate, business.financialYear);

    const calc = computeQuickBillingInvoice({
      business,
      settings,
      invoiceType: body.invoiceType,
      placeOfSupply: body.placeOfSupply || body.customer.state,
      placeOfSupplyCode: body.placeOfSupplyCode || body.customer.stateCode,
      items: body.items,
      invoiceDiscountType: body.invoiceDiscountType,
      invoiceDiscountValue: body.invoiceDiscountValue,
      freightCharge: body.freightCharge,
      insuranceCharge: body.insuranceCharge,
      packingForwardingCharge: body.packingForwardingCharge,
      deliveryCharge: body.deliveryCharge,
      packagingCharge: body.packagingCharge,
      transportCharge: body.transportCharge,
      otherCharge: body.otherCharge,
      additionalChargesTaxRate: body.additionalChargesTaxRate,
      adjustmentAmount: body.adjustmentAmount,
      roundOffEnabled: settings?.roundOffEnabled ?? true
    });

    const isDraft = body.mode === 'DRAFT';
    const isChallan = calc.invoiceType === 'DELIVERY_CHALLAN';
    const grandDec = new Decimal(calc.grandTotal);
    const initialPaid = isChallan || isDraft
      ? new Decimal(0)
      : (body.initialPaidAmount !== undefined
        ? Decimal.min(grandDec, Decimal.max(0, new Decimal(body.initialPaidAmount)))
        : new Decimal(0));

    const statuses = isChallan
      ? { paymentStatus: 'NA', invoiceStatus: isDraft ? 'DRAFT' : 'ISSUED', balanceDue: '0.00' }
      : computePaymentAndInvoiceStatus({
          currentStatus: isDraft ? 'DRAFT' : 'ISSUED',
          grandTotal: calc.grandTotal,
          paidAmount: initialPaid.toFixed(2),
          dueDate: body.dueDate
        });

    const created = await prisma.$transaction(async (tx) => {
      let customerId = body.customerId || null;
      const custSnap = buildCustomerSnapshot(body.customer);
      const consSnap = buildConsigneeSnapshot(body.consignee, custSnap);

      if (customerId) {
        const foundCust = await tx.billingCustomer.findFirst({ where: { id: customerId, businessId: business.id, isDeleted: false } });
        if (!foundCust) customerId = null;
      }

      if (!customerId && body.saveCustomer) {
        const newCust = await tx.billingCustomer.create({
          data: {
            businessId: business.id,
            name: custSnap.name,
            mobile: custSnap.mobile || null,
            email: custSnap.email || null,
            gstStatus: custSnap.gstStatus,
            gstin: custSnap.gstin || null,
            billingAddress: custSnap.billingAddress || null,
            shippingAddress: consSnap.shippingAddress || custSnap.shippingAddress || null,
            city: custSnap.city || null,
            state: custSnap.state || null,
            stateCode: custSnap.stateCode || null,
            pinCode: custSnap.pinCode || null
          }
        });
        customerId = newCust.id;
      }

      let invoiceNo;
      let sequenceNo;
      if (isDraft) {
        sequenceNo = 0;
        const draftPrefix = calc.invoiceType === 'DELIVERY_CHALLAN' ? 'DRAFT-DC' : calc.invoiceType === 'CREDIT_NOTE' ? 'DRAFT-CN' : 'DRAFT';
        invoiceNo = body.invoiceNo?.trim()
          ? body.invoiceNo.trim().toUpperCase()
          : `${draftPrefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      } else {
        const alloc = await allocateInvoiceNumber(tx, business, fy, body.invoiceNo, calc.invoiceType);
        invoiceNo = alloc.invoiceNo;
        sequenceNo = alloc.sequenceNo;
      }

      const inv = await tx.billingInvoice.create({
        data: {
          businessId: business.id,
          customerId,
          financialYear: fy,
          invoiceNo,
          sequenceNo,
          idempotencyKey: body.idempotencyKey || null,
          invoiceType: calc.invoiceType,
          challanType: body.challanType?.trim() || null,
          referenceNo: body.referenceNo?.trim() || null,
          adjustmentAmount: calc.adjustmentAmount,
          invoiceStatus: statuses.invoiceStatus,
          paymentStatus: statuses.paymentStatus,
          invoiceDate: invDate,
          dueDate: body.dueDate ? new Date(body.dueDate) : null,
          supplyDate: body.supplyDate ? new Date(body.supplyDate) : null,
          placeOfSupply: calc.placeOfSupply,
          placeOfSupplyCode: calc.placeOfSupplyCode,
          isIntraState: calc.isIntraState,
          reverseCharge: body.reverseCharge,
          supplierSnapshotJson: buildSupplierSnapshot(business, settings),
          customerSnapshotJson: custSnap,
          consigneeSnapshotJson: consSnap,
          templateSnapshot: body.templateSnapshot || settings?.defaultLayout || 'A4',
          pdfOrientation: body.pdfOrientation || settings?.pdfOrientation || 'LANDSCAPE',
          copyType: body.copyType || settings?.defaultCopyType || 'ORIGINAL',
          currency: business.defaultCurrency || 'INR',
          subtotalGross: calc.subtotalGross,
          itemDiscountTotal: calc.itemDiscountTotal,
          invoiceDiscountType: calc.invoiceDiscountType,
          invoiceDiscountValue: calc.invoiceDiscountValue,
          invoiceDiscountAmount: calc.invoiceDiscountAmount,
          totalDiscount: calc.totalDiscount,
          taxableTotal: calc.taxableTotal,
          cgstTotal: calc.cgstTotal,
          sgstTotal: calc.sgstTotal,
          igstTotal: calc.igstTotal,
          taxTotal: calc.taxTotal,
          freightCharge: calc.freightCharge,
          insuranceCharge: calc.insuranceCharge,
          packingForwardingCharge: calc.packingForwardingCharge,
          deliveryCharge: calc.deliveryCharge,
          packagingCharge: calc.packagingCharge,
          transportCharge: calc.transportCharge,
          otherCharge: calc.otherCharge,
          otherChargesTotal: calc.otherChargesTotal,
          additionalChargesTaxRate: calc.additionalChargesTaxRate,
          additionalChargesTaxTotal: calc.additionalChargesTaxTotal,
          roundOff: calc.roundOff,
          grandTotal: calc.grandTotal,
          paidAmount: isDraft ? '0.00' : initialPaid.toFixed(2),
          balanceDue: statuses.balanceDue,
          paymentMethod: body.paymentMethod || settings?.defaultPaymentMethod || 'CASH',
          transportMode: body.transportMode?.trim() || null,
          vehicleNumber: body.vehicleNumber?.trim() || null,
          shippingInfo: body.shippingInfo?.trim() || null,
          paymentTerms: body.paymentTerms?.trim() || settings?.defaultPaymentTerms || null,
          termsAndConditions: body.termsAndConditions?.trim() || settings?.termsAndConditions || business.defaultTerms || null,
          customerNotes: body.customerNotes?.trim() || settings?.defaultNotes || null,
          internalNotes: body.internalNotes?.trim() || null,
          issuedAt: isDraft ? null : new Date(),
          createdByProfileId: req.qbProfile.id,
          items: { create: calc.items }
        },
        include: { items: { orderBy: { sortOrder: 'asc' } }, payments: true }
      });

      if (!isDraft && initialPaid.gt(0)) {
        await tx.billingPayment.create({
          data: {
            invoiceId: inv.id,
            businessId: business.id,
            paymentDate: invDate,
            amount: initialPaid.toFixed(2),
            method: body.paymentMethod || 'CASH',
            referenceNo: body.paymentReferenceNo?.trim() || null,
            notes: 'Initial payment recorded at billing',
            recordedByProfileId: req.qbProfile.id
          }
        });
      }

      await logBillingActivity(tx, {
        businessId: business.id,
        profileId: req.qbProfile.id,
        actorName: req.qbProfile.fullName,
        action: isDraft ? 'INVOICE_DRAFT_CREATED' : 'INVOICE_ISSUED',
        entityType: 'BillingInvoice',
        entityId: inv.id,
        summary: `${isDraft ? 'Saved draft' : 'Issued invoice'} ${inv.invoiceNo} for ${custSnap.name} (Total: Rs ${calc.grandTotal})`
      });

      return tx.billingInvoice.findUnique({
        where: { id: inv.id },
        include: { items: { orderBy: { sortOrder: 'asc' } }, payments: true, shareLinks: true }
      });
    });

    // Generate & store real PDF file on disk + BillingStoredFile (both Issued & Draft PDFs tracked accurately)
    await persistInvoicePdfRecord(business, created, req.qbProfile.id);

    const freshWithFiles = await prisma.billingInvoice.findUnique({
      where: { id: created.id },
      include: { items: { orderBy: { sortOrder: 'asc' } }, payments: true, shareLinks: true, storedFiles: { where: { status: { not: 'DELETED' } } } }
    });

    res.status(201).json(freshWithFiles);
  } catch (err) {
    next(err);
  }
});

// Edit Draft Invoice (Issued invoices cannot be silently overwritten)
router.patch('/businesses/:businessId/invoices/:invoiceId', requireQuickBusiness, async (req, res, next) => {
  try {
    const existing = await prisma.billingInvoice.findFirst({
      where: { id: req.params.invoiceId, businessId: req.qbBusinessId }
    });
    if (!existing) throw new AppError('Invoice not found', 404, 'QB_INVOICE_NOT_FOUND');
    if (existing.invoiceStatus !== 'DRAFT') {
      throw new AppError(
        'Issued invoices are immutable to protect tax/audit integrity. Use "Correct Invoice" to create a linked revision or cancel this bill.',
        409,
        'QB_ISSUED_INVOICE_LOCKED'
      );
    }

    const body = invoicePayloadSchema.parse(req.body);
    const business = req.qbBusiness;
    const settings = business.settings;
    const invDate = body.invoiceDate ? new Date(body.invoiceDate) : existing.invoiceDate;
    const fy = resolveFinancialYear(invDate, business.financialYear);

    const calc = computeQuickBillingInvoice({
      business,
      settings,
      invoiceType: body.invoiceType,
      placeOfSupply: body.placeOfSupply || body.customer.state,
      placeOfSupplyCode: body.placeOfSupplyCode || body.customer.stateCode,
      items: body.items,
      invoiceDiscountType: body.invoiceDiscountType,
      invoiceDiscountValue: body.invoiceDiscountValue,
      freightCharge: body.freightCharge,
      insuranceCharge: body.insuranceCharge,
      packingForwardingCharge: body.packingForwardingCharge,
      deliveryCharge: body.deliveryCharge,
      packagingCharge: body.packagingCharge,
      transportCharge: body.transportCharge,
      otherCharge: body.otherCharge,
      additionalChargesTaxRate: body.additionalChargesTaxRate,
      adjustmentAmount: body.adjustmentAmount,
      roundOffEnabled: settings?.roundOffEnabled ?? true
    });

    const isIssueNow = body.mode === 'ISSUE';
    const isChallanPatch = calc.invoiceType === 'DELIVERY_CHALLAN';
    const grandDec = new Decimal(calc.grandTotal);
    const initialPaid = isIssueNow && !isChallanPatch && body.initialPaidAmount !== undefined
      ? Decimal.min(grandDec, Decimal.max(0, new Decimal(body.initialPaidAmount)))
      : new Decimal(0);

    const statuses = isChallanPatch
      ? { paymentStatus: 'NA', invoiceStatus: isIssueNow ? 'ISSUED' : 'DRAFT', balanceDue: '0.00' }
      : computePaymentAndInvoiceStatus({
          currentStatus: isIssueNow ? 'ISSUED' : 'DRAFT',
          grandTotal: calc.grandTotal,
          paidAmount: initialPaid.toFixed(2),
          dueDate: body.dueDate
        });

    const updated = await prisma.$transaction(async (tx) => {
      await tx.billingInvoiceItem.deleteMany({ where: { invoiceId: existing.id } });
      const custSnap = buildCustomerSnapshot(body.customer);
      const consSnap = buildConsigneeSnapshot(body.consignee, custSnap);

      let invoiceNo = existing.invoiceNo;
      let sequenceNo = existing.sequenceNo;
      if (isIssueNow) {
        const alloc = await allocateInvoiceNumber(tx, business, fy, body.invoiceNo, calc.invoiceType);
        invoiceNo = alloc.invoiceNo;
        sequenceNo = alloc.sequenceNo;
      }

      const inv = await tx.billingInvoice.update({
        where: { id: existing.id },
        data: {
          customerId: body.customerId || existing.customerId,
          financialYear: fy,
          invoiceNo,
          sequenceNo,
          invoiceType: calc.invoiceType,
          challanType: body.challanType?.trim() || null,
          referenceNo: body.referenceNo?.trim() || null,
          adjustmentAmount: calc.adjustmentAmount,
          invoiceStatus: statuses.invoiceStatus,
          paymentStatus: statuses.paymentStatus,
          invoiceDate: invDate,
          dueDate: body.dueDate ? new Date(body.dueDate) : null,
          supplyDate: body.supplyDate ? new Date(body.supplyDate) : null,
          placeOfSupply: calc.placeOfSupply,
          placeOfSupplyCode: calc.placeOfSupplyCode,
          isIntraState: calc.isIntraState,
          reverseCharge: body.reverseCharge,
          supplierSnapshotJson: buildSupplierSnapshot(business, settings),
          customerSnapshotJson: custSnap,
          consigneeSnapshotJson: consSnap,
          templateSnapshot: body.templateSnapshot || existing.templateSnapshot,
          pdfOrientation: body.pdfOrientation || existing.pdfOrientation,
          copyType: body.copyType || existing.copyType,
          subtotalGross: calc.subtotalGross,
          itemDiscountTotal: calc.itemDiscountTotal,
          invoiceDiscountType: calc.invoiceDiscountType,
          invoiceDiscountValue: calc.invoiceDiscountValue,
          invoiceDiscountAmount: calc.invoiceDiscountAmount,
          totalDiscount: calc.totalDiscount,
          taxableTotal: calc.taxableTotal,
          cgstTotal: calc.cgstTotal,
          sgstTotal: calc.sgstTotal,
          igstTotal: calc.igstTotal,
          taxTotal: calc.taxTotal,
          freightCharge: calc.freightCharge,
          insuranceCharge: calc.insuranceCharge,
          packingForwardingCharge: calc.packingForwardingCharge,
          deliveryCharge: calc.deliveryCharge,
          packagingCharge: calc.packagingCharge,
          transportCharge: calc.transportCharge,
          otherCharge: calc.otherCharge,
          otherChargesTotal: calc.otherChargesTotal,
          additionalChargesTaxRate: calc.additionalChargesTaxRate,
          additionalChargesTaxTotal: calc.additionalChargesTaxTotal,
          roundOff: calc.roundOff,
          grandTotal: calc.grandTotal,
          paidAmount: initialPaid.toFixed(2),
          balanceDue: statuses.balanceDue,
          paymentMethod: body.paymentMethod || existing.paymentMethod,
          transportMode: body.transportMode?.trim() || null,
          vehicleNumber: body.vehicleNumber?.trim() || null,
          shippingInfo: body.shippingInfo?.trim() || null,
          paymentTerms: body.paymentTerms?.trim() || null,
          termsAndConditions: body.termsAndConditions?.trim() || null,
          customerNotes: body.customerNotes?.trim() || null,
          internalNotes: body.internalNotes?.trim() || null,
          issuedAt: isIssueNow ? new Date() : null,
          items: { create: calc.items }
        },
        include: { items: { orderBy: { sortOrder: 'asc' } }, payments: true, shareLinks: true }
      });

      if (isIssueNow && initialPaid.gt(0)) {
        await tx.billingPayment.create({
          data: {
            invoiceId: inv.id,
            businessId: business.id,
            paymentDate: invDate,
            amount: initialPaid.toFixed(2),
            method: body.paymentMethod || 'CASH',
            referenceNo: body.paymentReferenceNo?.trim() || null,
            recordedByProfileId: req.qbProfile.id
          }
        });
      }

      return tx.billingInvoice.findUnique({
        where: { id: inv.id },
        include: { items: { orderBy: { sortOrder: 'asc' } }, payments: true, shareLinks: true }
      });
    });

    await persistInvoicePdfRecord(business, updated, req.qbProfile.id);
    const fresh = await prisma.billingInvoice.findUnique({
      where: { id: updated.id },
      include: { items: { orderBy: { sortOrder: 'asc' } }, payments: true, shareLinks: true, storedFiles: { where: { status: { not: 'DELETED' } } } }
    });
    res.json(fresh);
  } catch (err) {
    next(err);
  }
});

// Duplicate any Invoice as a New Draft
router.post('/businesses/:businessId/invoices/:invoiceId/duplicate', requireQuickBusiness, async (req, res, next) => {
  try {
    const src = await prisma.billingInvoice.findFirst({
      where: { id: req.params.invoiceId, businessId: req.qbBusinessId },
      include: { items: { orderBy: { sortOrder: 'asc' } } }
    });
    if (!src) throw new AppError('Invoice not found', 404, 'QB_INVOICE_NOT_FOUND');

    const draft = await prisma.billingInvoice.create({
      data: {
        businessId: req.qbBusinessId,
        customerId: src.customerId,
        financialYear: req.qbBusiness.financialYear,
        invoiceNo: `DRAFT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        sequenceNo: 0,
        invoiceType: src.invoiceType,
        invoiceStatus: 'DRAFT',
        paymentStatus: 'UNPAID',
        invoiceDate: new Date(),
        placeOfSupply: src.placeOfSupply,
        placeOfSupplyCode: src.placeOfSupplyCode,
        isIntraState: src.isIntraState,
        reverseCharge: src.reverseCharge,
        supplierSnapshotJson: buildSupplierSnapshot(req.qbBusiness, req.qbBusiness.settings),
        customerSnapshotJson: src.customerSnapshotJson,
        templateSnapshot: req.qbBusiness.settings?.defaultLayout || src.templateSnapshot,
        currency: req.qbBusiness.defaultCurrency || 'INR',
        subtotalGross: src.subtotalGross,
        itemDiscountTotal: src.itemDiscountTotal,
        invoiceDiscountType: src.invoiceDiscountType,
        invoiceDiscountValue: src.invoiceDiscountValue,
        invoiceDiscountAmount: src.invoiceDiscountAmount,
        totalDiscount: src.totalDiscount,
        taxableTotal: src.taxableTotal,
        cgstTotal: src.cgstTotal,
        sgstTotal: src.sgstTotal,
        igstTotal: src.igstTotal,
        taxTotal: src.taxTotal,
        deliveryCharge: src.deliveryCharge,
        packagingCharge: src.packagingCharge,
        transportCharge: src.transportCharge,
        otherCharge: src.otherCharge,
        otherChargesTotal: src.otherChargesTotal,
        roundOff: src.roundOff,
        grandTotal: src.grandTotal,
        paidAmount: '0.00',
        balanceDue: src.grandTotal,
        paymentMethod: src.paymentMethod,
        paymentTerms: src.paymentTerms,
        termsAndConditions: src.termsAndConditions,
        customerNotes: src.customerNotes,
        createdByProfileId: req.qbProfile.id,
        items: {
          create: src.items.map((it) => ({
            sortOrder: it.sortOrder,
            productName: it.productName,
            hsnSac: it.hsnSac,
            quantity: it.quantity,
            unit: it.unit,
            unitPrice: it.unitPrice,
            grossAmount: it.grossAmount,
            discountType: it.discountType,
            discountValue: it.discountValue,
            discountAmount: it.discountAmount,
            allocatedInvDiscount: it.allocatedInvDiscount,
            taxableAmount: it.taxableAmount,
            gstRate: it.gstRate,
            isCustomRate: it.isCustomRate,
            taxTreatment: it.taxTreatment,
            cgstRate: it.cgstRate,
            cgstAmount: it.cgstAmount,
            sgstRate: it.sgstRate,
            sgstAmount: it.sgstAmount,
            igstRate: it.igstRate,
            igstAmount: it.igstAmount,
            taxAmount: it.taxAmount,
            lineTotal: it.lineTotal
          }))
        }
      },
      include: { items: { orderBy: { sortOrder: 'asc' } } }
    });
    res.status(201).json(draft);
  } catch (err) {
    next(err);
  }
});

// Controlled Correction of Issued Invoice -> creates a linked revised draft while preserving original
router.post('/businesses/:businessId/invoices/:invoiceId/correct', requireQuickBusiness, async (req, res, next) => {
  try {
    const src = await prisma.billingInvoice.findFirst({
      where: { id: req.params.invoiceId, businessId: req.qbBusinessId },
      include: { items: { orderBy: { sortOrder: 'asc' } } }
    });
    if (!src) throw new AppError('Invoice not found', 404, 'QB_INVOICE_NOT_FOUND');
    if (src.invoiceStatus === 'DRAFT') {
      throw new AppError('Drafts can be edited directly', 400, 'QB_ALREADY_DRAFT');
    }

    const revised = await prisma.$transaction(async (tx) => {
      const created = await tx.billingInvoice.create({
        data: {
          businessId: req.qbBusinessId,
          customerId: src.customerId,
          financialYear: req.qbBusiness.financialYear,
          invoiceNo: `REV-${src.invoiceNo}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
          sequenceNo: 0,
          invoiceType: src.invoiceType,
          invoiceStatus: 'DRAFT',
          paymentStatus: 'UNPAID',
          invoiceDate: new Date(),
          placeOfSupply: src.placeOfSupply,
          placeOfSupplyCode: src.placeOfSupplyCode,
          isIntraState: src.isIntraState,
          reverseCharge: src.reverseCharge,
          supplierSnapshotJson: src.supplierSnapshotJson,
          customerSnapshotJson: src.customerSnapshotJson,
          templateSnapshot: src.templateSnapshot,
          currency: src.currency,
          subtotalGross: src.subtotalGross,
          itemDiscountTotal: src.itemDiscountTotal,
          invoiceDiscountType: src.invoiceDiscountType,
          invoiceDiscountValue: src.invoiceDiscountValue,
          invoiceDiscountAmount: src.invoiceDiscountAmount,
          totalDiscount: src.totalDiscount,
          taxableTotal: src.taxableTotal,
          cgstTotal: src.cgstTotal,
          sgstTotal: src.sgstTotal,
          igstTotal: src.igstTotal,
          taxTotal: src.taxTotal,
          deliveryCharge: src.deliveryCharge,
          packagingCharge: src.packagingCharge,
          transportCharge: src.transportCharge,
          otherCharge: src.otherCharge,
          otherChargesTotal: src.otherChargesTotal,
          roundOff: src.roundOff,
          grandTotal: src.grandTotal,
          paidAmount: '0.00',
          balanceDue: src.grandTotal,
          paymentMethod: src.paymentMethod,
          paymentTerms: src.paymentTerms,
          termsAndConditions: src.termsAndConditions,
          customerNotes: src.customerNotes,
          internalNotes: `Correction draft for original ${src.invoiceNo}`,
          correctedFromId: src.id,
          createdByProfileId: req.qbProfile.id,
          items: {
            create: src.items.map((it) => ({
              sortOrder: it.sortOrder,
              productName: it.productName,
              hsnSac: it.hsnSac,
              quantity: it.quantity,
              unit: it.unit,
              unitPrice: it.unitPrice,
              grossAmount: it.grossAmount,
              discountType: it.discountType,
              discountValue: it.discountValue,
              discountAmount: it.discountAmount,
              allocatedInvDiscount: it.allocatedInvDiscount,
              taxableAmount: it.taxableAmount,
              gstRate: it.gstRate,
              isCustomRate: it.isCustomRate,
              taxTreatment: it.taxTreatment,
              cgstRate: it.cgstRate,
              cgstAmount: it.cgstAmount,
              sgstRate: it.sgstRate,
              sgstAmount: it.sgstAmount,
              igstRate: it.igstRate,
              igstAmount: it.igstAmount,
              taxAmount: it.taxAmount,
              lineTotal: it.lineTotal
            }))
          }
        },
        include: { items: { orderBy: { sortOrder: 'asc' } } }
      });

      await logBillingActivity(tx, {
        businessId: req.qbBusinessId,
        profileId: req.qbProfile.id,
        actorName: req.qbProfile.fullName,
        action: 'INVOICE_CORRECTION_DRAFTED',
        entityType: 'BillingInvoice',
        entityId: created.id,
        summary: `Created controlled revision draft ${created.invoiceNo} from immutable ${src.invoiceNo}`
      });

      return created;
    });

    res.status(201).json(revised);
  } catch (err) {
    next(err);
  }
});

// Record Payment on Issued Invoice (actual payment record + recalculates balance & status)
router.post('/businesses/:businessId/invoices/:invoiceId/payments', requireQuickBusiness, async (req, res, next) => {
  try {
    const inv = await prisma.billingInvoice.findFirst({
      where: { id: req.params.invoiceId, businessId: req.qbBusinessId }
    });
    if (!inv) throw new AppError('Invoice not found', 404, 'QB_INVOICE_NOT_FOUND');
    if (inv.invoiceStatus === 'DRAFT' || inv.invoiceStatus === 'CANCELLED') {
      throw new AppError(`Cannot record payment for ${inv.invoiceStatus} invoice`, 400, 'QB_INVALID_STATUS_PAYMENT');
    }

    const body = z.object({
      amount: z.coerce.number().positive(),
      method: z.string().default('UPI'),
      paymentDate: z.string().optional(),
      referenceNo: z.string().optional().nullable(),
      notes: z.string().optional().nullable()
    }).parse(req.body);

    const remaining = new Decimal(inv.balanceDue);
    const payAmt = new Decimal(body.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    if (payAmt.gt(remaining.plus(0.01))) {
      throw new AppError(`Payment exceeds remaining balance due (Rs ${remaining.toFixed(2)})`, 400, 'QB_OVERPAYMENT');
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.billingPayment.create({
        data: {
          invoiceId: inv.id,
          businessId: req.qbBusinessId,
          paymentDate: body.paymentDate ? new Date(body.paymentDate) : new Date(),
          amount: payAmt.toFixed(2),
          method: body.method,
          referenceNo: body.referenceNo?.trim() || null,
          notes: body.notes?.trim() || null,
          recordedByProfileId: req.qbProfile.id
        }
      });

      const agg = await tx.billingPayment.aggregate({
        where: { invoiceId: inv.id },
        _sum: { amount: true }
      });
      const paidTotal = new Decimal(agg._sum.amount || 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const statuses = computePaymentAndInvoiceStatus({
        currentStatus: inv.invoiceStatus,
        grandTotal: inv.grandTotal,
        paidAmount: paidTotal.toFixed(2),
        dueDate: inv.dueDate
      });

      const saved = await tx.billingInvoice.update({
        where: { id: inv.id },
        data: {
          paidAmount: paidTotal.toFixed(2),
          balanceDue: statuses.balanceDue,
          paymentStatus: statuses.paymentStatus,
          invoiceStatus: statuses.invoiceStatus
        },
        include: { items: { orderBy: { sortOrder: 'asc' } }, payments: { orderBy: { paymentDate: 'desc' } }, shareLinks: true }
      });

      await logBillingActivity(tx, {
        businessId: req.qbBusinessId,
        profileId: req.qbProfile.id,
        actorName: req.qbProfile.fullName,
        action: 'PAYMENT_RECORDED',
        entityType: 'BillingInvoice',
        entityId: inv.id,
        summary: `Recorded Rs ${payAmt.toFixed(2)} (${body.method}) against ${inv.invoiceNo}`
      });

      return saved;
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Cancel Issued Invoice (retains invoice number & sequence + original PDF & history; adds CANCELLED watermark)
router.post('/businesses/:businessId/invoices/:invoiceId/cancel', requireQuickBusiness, async (req, res, next) => {
  try {
    const inv = await prisma.billingInvoice.findFirst({
      where: { id: req.params.invoiceId, businessId: req.qbBusinessId }
    });
    if (!inv) throw new AppError('Invoice not found', 404, 'QB_INVOICE_NOT_FOUND');
    if (inv.invoiceStatus === 'DRAFT') {
      throw new AppError('Draft bills can be deleted or archived directly', 400, 'QB_DRAFT_USE_DELETE');
    }
    if (inv.invoiceStatus === 'CANCELLED') {
      throw new AppError('Invoice is already cancelled', 400, 'QB_ALREADY_CANCELLED');
    }

    const { reason } = z.object({ reason: z.string().min(3) }).parse(req.body);
    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.billingInvoice.update({
        where: { id: inv.id },
        data: {
          invoiceStatus: 'CANCELLED',
          paymentStatus: 'NA',
          balanceDue: '0.00',
          cancelledAt: new Date(),
          cancelledByProfileId: req.qbProfile.id,
          cancelledByName: req.qbProfile.fullName,
          cancelReason: reason.trim()
        },
        include: { items: { orderBy: { sortOrder: 'asc' } }, payments: true }
      });
      await tx.billingShareLink.updateMany({
        where: { invoiceId: inv.id, isRevoked: false },
        data: { isRevoked: true, revokedAt: new Date() }
      });
      await logBillingActivity(tx, {
        businessId: req.qbBusinessId,
        profileId: req.qbProfile.id,
        actorName: req.qbProfile.fullName,
        action: 'INVOICE_CANCELLED',
        entityType: 'BillingInvoice',
        entityId: inv.id,
        summary: `Cancelled ${inv.invoiceNo} (original PDF & number preserved): ${reason.trim()}`
      });
      return saved;
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Archive eligible Draft or Cancelled Invoice
router.post('/businesses/:businessId/invoices/:invoiceId/archive', requireQuickBusiness, async (req, res, next) => {
  try {
    const inv = await prisma.billingInvoice.findFirst({
      where: { id: req.params.invoiceId, businessId: req.qbBusinessId }
    });
    if (!inv) throw new AppError('Invoice not found', 404, 'QB_INVOICE_NOT_FOUND');
    if (!['DRAFT', 'CANCELLED'].includes(inv.invoiceStatus)) {
      throw new AppError('Active issued invoices cannot be archived. Cancel the invoice with a reason first.', 400, 'QB_ARCHIVE_REQUIRES_DRAFT_OR_CANCELLED');
    }

    const { reason = 'Archived by user' } = z.object({ reason: z.string().optional() }).parse(req.body || {});
    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.billingInvoice.update({
        where: { id: inv.id },
        data: {
          isArchived: true,
          archivedAt: new Date(),
          archivedByProfileId: req.qbProfile.id,
          archivedByName: req.qbProfile.fullName,
          archiveReason: reason.trim()
        }
      });
      await tx.billingStoredFile.updateMany({
        where: { invoiceId: inv.id, status: 'ACTIVE' },
        data: { status: 'ARCHIVED', archivedAt: new Date() }
      });
      await logBillingActivity(tx, {
        businessId: req.qbBusinessId,
        profileId: req.qbProfile.id,
        actorName: req.qbProfile.fullName,
        action: 'INVOICE_ARCHIVED',
        entityType: 'BillingInvoice',
        entityId: inv.id,
        summary: `Archived ${inv.invoiceNo}: ${reason.trim()}`
      });
      return saved;
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Restore ONLY Archived DRAFT bills (never un-cancel an issued invoice as active!)
router.post('/businesses/:businessId/invoices/:invoiceId/restore', requireQuickBusiness, async (req, res, next) => {
  try {
    const inv = await prisma.billingInvoice.findFirst({
      where: { id: req.params.invoiceId, businessId: req.qbBusinessId }
    });
    if (!inv) throw new AppError('Invoice not found', 404, 'QB_INVOICE_NOT_FOUND');
    if (inv.invoiceStatus === 'CANCELLED') {
      throw new AppError(
        'Cancelled issued invoices cannot be restored as active valid sales. Use Controlled Correction or Duplicate instead.',
        403,
        'QB_CANNOT_RESTORE_CANCELLED'
      );
    }
    if (!inv.isArchived) {
      throw new AppError('Invoice is not archived', 400, 'QB_NOT_ARCHIVED');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.billingInvoice.update({
        where: { id: inv.id },
        data: {
          isArchived: false,
          archivedAt: null,
          archivedByProfileId: null,
          archivedByName: null,
          archiveReason: null
        }
      });
      await tx.billingStoredFile.updateMany({
        where: { invoiceId: inv.id, status: 'ARCHIVED' },
        data: { status: 'ACTIVE', archivedAt: null }
      });
      await logBillingActivity(tx, {
        businessId: req.qbBusinessId,
        profileId: req.qbProfile.id,
        actorName: req.qbProfile.fullName,
        action: 'INVOICE_RESTORED',
        entityType: 'BillingInvoice',
        entityId: inv.id,
        summary: `Restored draft bill ${inv.invoiceNo} from archive`
      });
      return saved;
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Delete Draft ONLY (Issued invoices cannot be deleted; frees draft PDF storage cleanly)
router.delete('/businesses/:businessId/invoices/:invoiceId', requireQuickBusiness, async (req, res, next) => {
  try {
    const inv = await prisma.billingInvoice.findFirst({
      where: { id: req.params.invoiceId, businessId: req.qbBusinessId },
      include: { storedFiles: true }
    });
    if (!inv) throw new AppError('Invoice not found', 404, 'QB_INVOICE_NOT_FOUND');
    if (inv.invoiceStatus !== 'DRAFT') {
      throw new AppError('Only DRAFT invoices can be deleted. Cancel issued invoices instead so invoice numbering remains unbroken.', 403, 'QB_DELETE_DRAFT_ONLY');
    }

    for (const f of inv.storedFiles || []) {
      deleteQbDiskFile(f.storageKey);
    }

    await prisma.$transaction(async (tx) => {
      await tx.billingStoredFile.updateMany({
        where: { invoiceId: inv.id },
        data: { status: 'DELETED', deletedAt: new Date() }
      });
      await logBillingActivity(tx, {
        businessId: req.qbBusinessId,
        profileId: req.qbProfile.id,
        actorName: req.qbProfile.fullName,
        action: 'DRAFT_DELETED',
        entityType: 'BillingInvoice',
        entityId: inv.id,
        summary: `Permanently deleted draft ${inv.invoiceNo} (${inv.customerSnapshotJson?.name || 'Customer'} - Rs ${Number(inv.grandTotal).toFixed(2)})`,
        detailsJson: {
          invoiceNo: inv.invoiceNo,
          customer: inv.customerSnapshotJson?.name || 'Customer',
          grandTotal: Number(inv.grandTotal),
          invoiceDate: inv.invoiceDate
        }
      });
      await tx.billingInvoice.delete({ where: { id: inv.id } });
    });

    res.json({ message: 'Draft deleted cleanly' });
  } catch (err) {
    next(err);
  }
});

// Download / View Invoice PDF (A4 / COMPACT / THERMAL_80 / THERMAL_58 + orientation + copyType)
router.get('/businesses/:businessId/invoices/:invoiceId/pdf', requireQuickBusiness, async (req, res, next) => {
  try {
    const inv = await prisma.billingInvoice.findFirst({
      where: { id: req.params.invoiceId, businessId: req.qbBusinessId },
      include: { items: { orderBy: { sortOrder: 'asc' } }, payments: true }
    });
    if (!inv) throw new AppError('Invoice not found', 404, 'QB_INVOICE_NOT_FOUND');
    const layout = req.query.layout ? String(req.query.layout).toUpperCase() : inv.templateSnapshot;
    const orientation = req.query.orientation ? String(req.query.orientation).toUpperCase() : inv.pdfOrientation;
    const copyType = req.query.copyType ? String(req.query.copyType).toUpperCase() : inv.copyType;
    const buf = await buildQuickBillingPdfBuffer(inv, layout, { orientation, copyType });
    const disp = req.query.inline === 'true' ? 'inline' : 'attachment';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disp}; filename="${inv.invoiceNo.replace(/\//g, '-')}-${layout.toLowerCase()}.pdf"`);
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

// Share Links (Create, List, Revoke)
router.get('/businesses/:businessId/invoices/:invoiceId/share-links', requireQuickBusiness, async (req, res, next) => {
  try {
    const links = await prisma.billingShareLink.findMany({
      where: { invoiceId: req.params.invoiceId, businessId: req.qbBusinessId },
      orderBy: { createdAt: 'desc' }
    });
    res.json(links.map((l) => ({
      id: l.id,
      token: l.isRevoked ? null : decryptSensitive(l.encryptedToken),
      expiresAt: l.expiresAt,
      isRevoked: l.isRevoked,
      revokedAt: l.revokedAt,
      viewCount: l.viewCount,
      lastViewedAt: l.lastViewedAt,
      createdAt: l.createdAt
    })));
  } catch (err) {
    next(err);
  }
});

router.post('/businesses/:businessId/invoices/:invoiceId/share-links', requireQuickBusiness, async (req, res, next) => {
  try {
    const inv = await prisma.billingInvoice.findFirst({
      where: { id: req.params.invoiceId, businessId: req.qbBusinessId }
    });
    if (!inv) throw new AppError('Invoice not found', 404, 'QB_INVOICE_NOT_FOUND');
    if (inv.invoiceStatus === 'DRAFT') {
      throw new AppError('Issue the final bill before sharing with customer', 400, 'QB_SHARE_DRAFT_BLOCKED');
    }
    if (req.qbBusiness.settings?.publicSharingEnabled === false) {
      throw new AppError('Public invoice sharing is disabled in Billing Settings', 403, 'QB_SHARE_DISABLED');
    }

    const { expiryDays } = z.object({
      expiryDays: z.coerce.number().int().min(1).max(365).optional()
    }).parse(req.body || {});

    const days = expiryDays || req.qbBusiness.settings?.defaultShareExpiryDays || 30;
    const rawToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    const created = await prisma.billingShareLink.create({
      data: {
        invoiceId: inv.id,
        businessId: req.qbBusinessId,
        tokenHash: hashProToken(rawToken),
        encryptedToken: encryptSensitive(rawToken),
        expiresAt,
        createdByProfileId: req.qbProfile.id
      }
    });

    await logBillingActivity(prisma, {
      businessId: req.qbBusinessId,
      profileId: req.qbProfile.id,
      actorName: req.qbProfile.fullName,
      action: 'SHARE_LINK_CREATED',
      entityType: 'BillingShareLink',
      entityId: created.id,
      summary: `Created customer share link for ${inv.invoiceNo} (expires in ${days}d)`
    });

    res.status(201).json({
      id: created.id,
      token: rawToken,
      sharePath: `/billing/invoice/share/${rawToken}`,
      expiresAt: created.expiresAt
    });
  } catch (err) {
    next(err);
  }
});

router.post('/businesses/:businessId/share-links/:linkId/revoke', requireQuickBusiness, async (req, res, next) => {
  try {
    const link = await prisma.billingShareLink.findFirst({
      where: { id: req.params.linkId, businessId: req.qbBusinessId }
    });
    if (!link) throw new AppError('Share link not found', 404, 'QB_SHARE_NOT_FOUND');
    const updated = await prisma.billingShareLink.update({
      where: { id: link.id },
      data: { isRevoked: true, revokedAt: new Date() }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

export default router;
