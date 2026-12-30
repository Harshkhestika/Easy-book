import fs from 'fs';
import crypto from 'crypto';
import express from 'express';
import bcrypt from 'bcryptjs';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  assertProClientAccess,
  authenticateClientPortal,
  authenticatePro,
  requireProPermission,
  signClientPortalToken
} from '../../middleware/proAuth.js';
import { hashProToken } from '../../utils/proCrypto.js';
import { buildStorageKey, proUpload, resolveVaultPath } from '../../utils/proVault.js';
import { computeClientFinancialAnalytics } from './proFinanceTax.routes.js';
import { logProActivity, notifyProWorkspace } from './proPermissions.js';
import { buildProfessionalReportPdfBuffer } from './proReports.routes.js';

export const proFeesPortalRouter = express.Router();
proFeesPortalRouter.use(authenticatePro);

function buildFeeInvoicePdfBuffer(inv, workspace, client) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 45 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const primary = workspace?.brandPrimaryColor || '#101827';
    doc.rect(0, 0, doc.page.width, 84).fill(primary);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(18).text(workspace?.firmName || 'BillMaster Professional', 45, 22);
    doc.font('Helvetica').fontSize(9).fillColor('#CBD5E1').text('PROFESSIONAL FEE INVOICE', 45, 48);

    doc.fillColor(primary).font('Helvetica-Bold').fontSize(13).text(`Invoice #${inv.invoiceNo}`, 45, 105);
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155')
      .text(`Date: ${new Date(inv.invoiceDate).toISOString().slice(0, 10)}`)
      .text(`Due Date: ${inv.dueDate ? new Date(inv.dueDate).toISOString().slice(0, 10) : 'On Receipt'}`)
      .text(`Status: ${inv.status}`)
      .moveDown(0.7);

    doc.font('Helvetica-Bold').fontSize(10).fillColor(primary).text('Billed To:');
    doc.font('Helvetica').fontSize(9.5).fillColor('#1E293B')
      .text(`${client?.companyName || ''} (${client?.clientCode || ''})`)
      .text(`${client?.registeredAddress || ''}, ${client?.city || ''}, ${client?.state || ''}`)
      .text(`Email: ${client?.email || ''}`)
      .moveDown(1);

    doc.font('Helvetica-Bold').fontSize(10).fillColor(primary).text(inv.title);
    doc.moveDown(0.4);
    doc.moveTo(45, doc.y).lineTo(doc.page.width - 45, doc.y).strokeColor('#CBD5E1').stroke();
    doc.moveDown(0.4);

    const items = Array.isArray(inv.itemsJson) ? inv.itemsJson : [];
    for (const item of items) {
      const y = doc.y;
      doc.font('Helvetica').fontSize(9.5).fillColor('#1E293B').text(String(item.description || 'Professional Service'), 45, y, { width: 370 });
      doc.font('Helvetica-Bold').text(`Rs. ${Number(item.amount || 0).toFixed(2)}`, 420, y, { width: 125, align: 'right' });
      doc.moveDown(0.4);
    }

    doc.moveTo(45, doc.y + 4).lineTo(doc.page.width - 45, doc.y + 4).strokeColor('#CBD5E1').stroke();
    doc.moveDown(0.8);
    doc.font('Helvetica').fontSize(10).text(`Subtotal: Rs. ${Number(inv.subtotal).toFixed(2)}`, { align: 'right' });
    doc.text(`GST (${Number(inv.taxRate).toFixed(2)}%): Rs. ${Number(inv.taxAmount).toFixed(2)}`, { align: 'right' });
    doc.font('Helvetica-Bold').fontSize(12).fillColor(primary).text(`Total Amount: Rs. ${Number(inv.totalAmount).toFixed(2)}`, { align: 'right' });
    doc.font('Helvetica').fontSize(9.5).fillColor('#0F766E').text(`Paid: Rs. ${Number(inv.paidAmount).toFixed(2)}   |   Balance: Rs. ${(Number(inv.totalAmount) - Number(inv.paidAmount)).toFixed(2)}`, { align: 'right' });

    if (inv.notes) {
      doc.moveDown(1.2);
      doc.font('Helvetica').fontSize(9).fillColor('#475569').text(`Notes: ${inv.notes}`);
    }
    doc.end();
  });
}

// ============================================================================
// 1. PROFESSIONAL FEE BILLING (SEPARATE FROM BUSINESS ERP SALES INVOICES)
// ============================================================================
proFeesPortalRouter.get('/fee-invoices', requireProPermission('pro.fees.manage', 'pro.client.view'), async (req, res, next) => {
  try {
    const { clientId, status } = req.query;
    const list = await prisma.proFeeInvoice.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        ...(req.proUser.isOwner ? {} : { clientId: { in: req.assignedClientIds } }),
        ...(clientId ? { clientId: String(clientId) } : {}),
        ...(status ? { status: String(status) } : {})
      },
      include: {
        client: { select: { id: true, companyName: true, clientCode: true } },
        payments: { orderBy: { paymentDate: 'desc' } }
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(list);
  } catch (err) {
    next(err);
  }
});

proFeesPortalRouter.post('/fee-invoices', requireProPermission('pro.fees.manage'), async (req, res, next) => {
  try {
    const body = z.object({
      clientId: z.string().min(1),
      title: z.string().min(2),
      dueDate: z.string().optional().nullable(),
      taxRate: z.coerce.number().min(0).max(50).default(18),
      notes: z.string().optional().nullable(),
      items: z.array(z.object({
        description: z.string().min(1),
        amount: z.coerce.number().min(0)
      })).min(1)
    }).parse(req.body);

    await assertProClientAccess(req, body.clientId);
    const subtotal = body.items.reduce((s, x) => s + Number(x.amount || 0), 0);
    const taxAmount = (subtotal * Number(body.taxRate)) / 100;
    const totalAmount = subtotal + taxAmount;

    const count = await prisma.proFeeInvoice.count({ where: { workspaceId: req.proWorkspaceId } });
    const invoiceNo = `PROF-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

    const invoice = await prisma.proFeeInvoice.create({
      data: {
        workspaceId: req.proWorkspaceId,
        clientId: body.clientId,
        invoiceNo,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        title: body.title.trim(),
        itemsJson: body.items,
        subtotal,
        taxRate: body.taxRate,
        taxAmount,
        totalAmount,
        notes: body.notes || null,
        createdById: req.proUser.id
      },
      include: { client: { select: { id: true, companyName: true, clientCode: true } }, payments: true }
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: body.clientId,
      action: 'FEE_INVOICE_CREATED',
      entityType: 'ProFeeInvoice',
      entityId: invoice.id,
      summary: `Created fee invoice ${invoiceNo} (Rs. ${totalAmount.toFixed(2)})`,
      req
    });

    res.status(201).json(invoice);
  } catch (err) {
    next(err);
  }
});

proFeesPortalRouter.post('/fee-invoices/:id/payments', requireProPermission('pro.fees.manage'), async (req, res, next) => {
  try {
    const inv = await prisma.proFeeInvoice.findFirst({ where: { id: req.params.id, workspaceId: req.proWorkspaceId } });
    if (!inv) throw new AppError('Fee invoice not found', 404, 'NOT_FOUND');
    await assertProClientAccess(req, inv.clientId);

    const body = z.object({
      amount: z.coerce.number().positive(),
      paymentDate: z.string().optional(),
      method: z.string().default('BANK_TRANSFER'),
      referenceNo: z.string().optional().nullable(),
      notes: z.string().optional().nullable()
    }).parse(req.body);

    const nextPaid = Number(inv.paidAmount) + body.amount;
    const total = Number(inv.totalAmount);
    const nextStatus = nextPaid >= total - 0.01 ? 'PAID' : 'PARTIALLY_PAID';

    const result = await prisma.$transaction(async (tx) => {
      await tx.proFeePayment.create({
        data: {
          feeInvoiceId: inv.id,
          paymentDate: body.paymentDate ? new Date(body.paymentDate) : new Date(),
          amount: body.amount,
          method: body.method,
          referenceNo: body.referenceNo || null,
          notes: body.notes || null,
          recordedById: req.proUser.id
        }
      });
      return tx.proFeeInvoice.update({
        where: { id: inv.id },
        data: { paidAmount: nextPaid, status: nextStatus },
        include: { client: { select: { id: true, companyName: true, clientCode: true } }, payments: true }
      });
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: inv.clientId,
      action: 'FEE_PAYMENT_RECORDED',
      entityType: 'ProFeeInvoice',
      entityId: inv.id,
      summary: `Recorded Rs. ${body.amount.toFixed(2)} against ${inv.invoiceNo}`,
      req
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

proFeesPortalRouter.get('/fee-invoices/:id/pdf', requireProPermission('pro.fees.manage', 'pro.client.view'), async (req, res, next) => {
  try {
    const inv = await prisma.proFeeInvoice.findFirst({
      where: { id: req.params.id, workspaceId: req.proWorkspaceId },
      include: { client: true, workspace: true }
    });
    if (!inv) throw new AppError('Fee invoice not found', 404, 'NOT_FOUND');
    await assertProClientAccess(req, inv.clientId);

    const buf = await buildFeeInvoicePdfBuffer(inv, inv.workspace, inv.client);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${inv.invoiceNo}.pdf"`);
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 2. CLIENT PORTAL ACCESS MANAGEMENT (BY CA / WORKSPACE ADMIN)
// ============================================================================
proFeesPortalRouter.get('/clients/:clientId/portal-access', requireProPermission('pro.portal.manage', 'pro.client.view'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const list = await prisma.proClientPortalAccess.findMany({
      where: { workspaceId: req.proWorkspaceId, clientId: req.params.clientId },
      select: {
        id: true,
        loginId: true,
        email: true,
        contactName: true,
        isEnabled: true,
        allowClientUpload: true,
        expiresAt: true,
        visibleFolderIds: true,
        visibleReportIds: true,
        visibleFyIds: true,
        lastLoginAt: true,
        inviteExpiresAt: true,
        createdAt: true,
        passwordHash: true
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(list.map(({ passwordHash, ...rest }) => ({ ...rest, hasPassword: Boolean(passwordHash) })));
  } catch (err) {
    next(err);
  }
});

proFeesPortalRouter.post('/clients/:clientId/portal-access', requireProPermission('pro.portal.manage'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId);
    const body = z.object({
      email: z.string().email(),
      contactName: z.string().min(2),
      password: z.string().min(8).optional(),
      allowClientUpload: z.boolean().default(false),
      expiresAt: z.string().optional().nullable(),
      visibleFolderIds: z.array(z.string()).default([]),
      visibleReportIds: z.array(z.string()).default([]),
      visibleFyIds: z.array(z.string()).default([])
    }).parse(req.body);

    const rawInviteToken = crypto.randomBytes(24).toString('hex');
    const inviteTokenHash = hashProToken(rawInviteToken);
    const loginId = `${client.clientCode}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const passwordHash = body.password ? await bcrypt.hash(body.password, 12) : null;

    const access = await prisma.proClientPortalAccess.create({
      data: {
        workspaceId: req.proWorkspaceId,
        clientId: client.id,
        loginId,
        email: body.email.trim().toLowerCase(),
        contactName: body.contactName.trim(),
        passwordHash,
        inviteTokenHash,
        inviteExpiresAt: new Date(Date.now() + 14 * 24 * 3600 * 1000),
        isEnabled: true,
        allowClientUpload: body.allowClientUpload,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        visibleFolderIds: body.visibleFolderIds,
        visibleReportIds: body.visibleReportIds,
        visibleFyIds: body.visibleFyIds,
        createdById: req.proUser.id
      }
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: client.id,
      action: 'CLIENT_PORTAL_GRANTED',
      entityType: 'ProClientPortalAccess',
      entityId: access.id,
      summary: `Created Client Portal access (${loginId}) for ${access.email}`,
      req
    });

    res.status(201).json({
      id: access.id,
      loginId: access.loginId,
      email: access.email,
      contactName: access.contactName,
      isEnabled: access.isEnabled,
      allowClientUpload: access.allowClientUpload,
      expiresAt: access.expiresAt,
      visibleFolderIds: access.visibleFolderIds,
      visibleReportIds: access.visibleReportIds,
      visibleFyIds: access.visibleFyIds,
      inviteToken: rawInviteToken,
      activationUrl: `/client-portal/activate?token=${rawInviteToken}`
    });
  } catch (err) {
    next(err);
  }
});

proFeesPortalRouter.patch('/portal-access/:accessId', requireProPermission('pro.portal.manage'), async (req, res, next) => {
  try {
    const existing = await prisma.proClientPortalAccess.findFirst({
      where: { id: req.params.accessId, workspaceId: req.proWorkspaceId }
    });
    if (!existing) throw new AppError('Portal access record not found', 404, 'NOT_FOUND');
    await assertProClientAccess(req, existing.clientId);

    const data = {};
    if (typeof req.body.isEnabled === 'boolean') {
      data.isEnabled = req.body.isEnabled;
      if (!req.body.isEnabled) data.tokenVersion = { increment: 1 };
    }
    if (typeof req.body.allowClientUpload === 'boolean') data.allowClientUpload = req.body.allowClientUpload;
    if (req.body.expiresAt !== undefined) data.expiresAt = req.body.expiresAt ? new Date(req.body.expiresAt) : null;
    if (Array.isArray(req.body.visibleFolderIds)) data.visibleFolderIds = req.body.visibleFolderIds;
    if (Array.isArray(req.body.visibleReportIds)) data.visibleReportIds = req.body.visibleReportIds;
    if (Array.isArray(req.body.visibleFyIds)) data.visibleFyIds = req.body.visibleFyIds;
    if (req.body.newPassword && String(req.body.newPassword).length >= 8) {
      data.passwordHash = await bcrypt.hash(String(req.body.newPassword), 12);
      data.tokenVersion = { increment: 1 };
    }
    if (req.body.revokeSessions) {
      data.tokenVersion = { increment: 1 };
    }

    let rawInviteToken = null;
    if (req.body.regenerateInvite) {
      rawInviteToken = crypto.randomBytes(24).toString('hex');
      data.inviteTokenHash = hashProToken(rawInviteToken);
      data.inviteExpiresAt = new Date(Date.now() + 14 * 24 * 3600 * 1000);
    }

    const updated = await prisma.proClientPortalAccess.update({
      where: { id: existing.id },
      data,
      select: {
        id: true,
        loginId: true,
        email: true,
        contactName: true,
        isEnabled: true,
        allowClientUpload: true,
        expiresAt: true,
        visibleFolderIds: true,
        visibleReportIds: true,
        visibleFyIds: true,
        lastLoginAt: true
      }
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: existing.clientId,
      action: 'CLIENT_PORTAL_UPDATED',
      entityType: 'ProClientPortalAccess',
      entityId: existing.id,
      summary: `Updated Client Portal access for ${existing.loginId} (enabled=${updated.isEnabled})`,
      req
    });

    res.json({
      ...updated,
      ...(rawInviteToken ? { inviteToken: rawInviteToken, activationUrl: `/client-portal/activate?token=${rawInviteToken}` } : {})
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 3. INDEPENDENT READ-ONLY CLIENT PORTAL API (/api/v1/client-portal/*)
// ============================================================================
export const clientPortalRouter = express.Router();

clientPortalRouter.get('/invite/:token', async (req, res, next) => {
  try {
    const hash = hashProToken(req.params.token);
    const access = await prisma.proClientPortalAccess.findFirst({
      where: { inviteTokenHash: hash },
      include: {
        workspace: { select: { firmName: true, city: true, state: true } },
        client: { select: { companyName: true, clientCode: true } }
      }
    });
    if (!access || !access.isEnabled) throw new AppError('Invitation invalid or disabled', 404, 'INVITE_INVALID');
    if (access.inviteExpiresAt && access.inviteExpiresAt < new Date()) throw new AppError('Invitation expired', 410, 'INVITE_EXPIRED');

    res.json({
      loginId: access.loginId,
      email: access.email,
      contactName: access.contactName,
      firmName: access.workspace.firmName,
      companyName: access.client.companyName,
      clientCode: access.client.clientCode,
      alreadyActivated: Boolean(access.passwordHash)
    });
  } catch (err) {
    next(err);
  }
});

clientPortalRouter.post('/activate', async (req, res, next) => {
  try {
    const body = z.object({
      token: z.string().min(10),
      password: z.string().min(8)
    }).parse(req.body);

    const hash = hashProToken(body.token);
    const access = await prisma.proClientPortalAccess.findFirst({
      where: { inviteTokenHash: hash },
      include: {
        workspace: { select: { id: true, firmName: true, brandPrimaryColor: true, brandAccentColor: true } },
        client: { select: { id: true, companyName: true, clientCode: true, isActive: true } }
      }
    });
    if (!access || !access.isEnabled || !access.client.isActive) {
      throw new AppError('Portal access invalid or disabled', 403, 'PORTAL_DISABLED');
    }
    if (access.inviteExpiresAt && access.inviteExpiresAt < new Date()) {
      throw new AppError('Activation token expired', 410, 'INVITE_EXPIRED');
    }

    const passwordHash = await bcrypt.hash(body.password, 12);
    const updated = await prisma.proClientPortalAccess.update({
      where: { id: access.id },
      data: {
        passwordHash,
        inviteTokenHash: null,
        inviteExpiresAt: null,
        lastLoginAt: new Date()
      }
    });

    const token = signClientPortalToken({
      id: updated.id,
      workspaceId: access.workspaceId,
      clientId: access.clientId,
      tokenVersion: updated.tokenVersion
    });

    res.json({
      accessToken: token,
      portalUser: {
        id: updated.id,
        loginId: updated.loginId,
        email: updated.email,
        contactName: updated.contactName,
        allowClientUpload: updated.allowClientUpload,
        client: access.client,
        workspace: access.workspace
      }
    });
  } catch (err) {
    next(err);
  }
});

clientPortalRouter.post('/login', async (req, res, next) => {
  try {
    const body = z.object({
      identifier: z.string().min(2), // loginId or email
      password: z.string().min(1)
    }).parse(req.body);

    const ident = body.identifier.trim();
    const candidates = await prisma.proClientPortalAccess.findMany({
      where: {
        OR: [
          { loginId: ident.toUpperCase() },
          { loginId: ident },
          { email: ident.toLowerCase() }
        ]
      },
      include: {
        workspace: { select: { id: true, firmName: true, brandPrimaryColor: true, brandAccentColor: true } },
        client: { select: { id: true, companyName: true, clientCode: true, isActive: true } }
      }
    });

    const access = candidates.find((c) => c.passwordHash) || candidates[0];
    if (!access || !access.passwordHash) {
      throw new AppError('Invalid credentials or portal account not activated yet', 401, 'INVALID_CREDENTIALS');
    }
    if (!access.isEnabled || !access.client.isActive) {
      throw new AppError('Client portal access has been disabled by your firm', 403, 'PORTAL_DISABLED');
    }
    if (access.expiresAt && access.expiresAt < new Date()) {
      throw new AppError('Client portal access link has expired', 403, 'PORTAL_EXPIRED');
    }

    const ok = await bcrypt.compare(body.password, access.passwordHash);
    if (!ok) throw new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS');

    await prisma.proClientPortalAccess.update({
      where: { id: access.id },
      data: { lastLoginAt: new Date() }
    });

    const token = signClientPortalToken({
      id: access.id,
      workspaceId: access.workspaceId,
      clientId: access.clientId,
      tokenVersion: access.tokenVersion
    });

    res.json({
      accessToken: token,
      portalUser: {
        id: access.id,
        loginId: access.loginId,
        email: access.email,
        contactName: access.contactName,
        allowClientUpload: access.allowClientUpload,
        client: access.client,
        workspace: access.workspace
      }
    });
  } catch (err) {
    next(err);
  }
});

// Authenticated Read-Only Client Portal Endpoints
clientPortalRouter.use(authenticateClientPortal);

clientPortalRouter.get('/me', (req, res) => {
  res.json({
    id: req.portalAccess.id,
    loginId: req.portalAccess.loginId,
    email: req.portalAccess.email,
    contactName: req.portalAccess.contactName,
    allowClientUpload: req.portalAccess.allowClientUpload,
    client: req.portalAccess.client,
    workspace: req.portalAccess.workspace,
    readOnly: true
  });
});

clientPortalRouter.get('/dashboard', async (req, res, next) => {
  try {
    const clientId = req.portalClientId;
    const workspaceId = req.portalWorkspaceId;
    const access = req.portalAccess;
    const selectedFyId = req.query.financialYearId ? String(req.query.financialYearId) : undefined;

    const client = await prisma.proClient.findFirst({
      where: { id: clientId, workspaceId },
      select: {
        id: true,
        clientCode: true,
        companyName: true,
        tradeName: true,
        businessType: true,
        industry: true,
        city: true,
        state: true,
        currency: true,
        financialYears: { orderBy: { startDate: 'desc' } }
      }
    });

    const allowedFys = access.visibleFyIds?.length
      ? client.financialYears.filter((f) => access.visibleFyIds.includes(f.id))
      : client.financialYears;

    const activeFy = allowedFys.find((f) => f.id === selectedFyId) || allowedFys.find((f) => f.isCurrent) || allowedFys[0];

    const [records, bankTxns, publishedReports, sharedFolders, sharedDocs, sharedQueries, docRequests, feeInvoices] = await Promise.all([
      activeFy
        ? prisma.proFinancialRecord.findMany({ where: { clientId, workspaceId, financialYearId: activeFy.id } })
        : Promise.resolve([]),
      activeFy
        ? prisma.proBankTransaction.findMany({ where: { clientId, workspaceId, financialYearId: activeFy.id } })
        : Promise.resolve([]),
      prisma.proFinancialReport.findMany({
        where: {
          clientId,
          workspaceId,
          status: 'PUBLISHED',
          sharedWithClient: true,
          ...(access.visibleReportIds?.length ? { id: { in: access.visibleReportIds } } : {})
        },
        select: {
          id: true,
          reportNo: true,
          reportType: true,
          title: true,
          status: true,
          version: true,
          confidentialLabel: true,
          preparedByName: true,
          reviewedByName: true,
          publishedAt: true,
          financialYear: { select: { id: true, label: true } },
          payloadJson: true
        },
        orderBy: { publishedAt: 'desc' }
      }),
      prisma.proClientFolder.findMany({
        where: {
          clientId,
          workspaceId,
          ...(access.visibleFolderIds?.length ? { id: { in: access.visibleFolderIds } } : {})
        },
        orderBy: { name: 'asc' }
      }),
      prisma.proClientDocument.findMany({
        where: {
          clientId,
          workspaceId,
          isDeleted: false,
          isRestricted: false,
          sharedWithClient: true,
          ...(access.visibleFolderIds?.length ? { folderId: { in: access.visibleFolderIds } } : {})
        },
        select: {
          id: true,
          title: true,
          originalName: true,
          mimeType: true,
          fileSize: true,
          category: true,
          versionNumber: true,
          folderId: true,
          uploadedByName: true,
          createdAt: true
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.proAuditQuery.findMany({
        where: { clientId, workspaceId, sharedWithClient: true },
        select: {
          id: true,
          queryNo: true,
          subject: true,
          description: true,
          priority: true,
          status: true,
          dueDate: true,
          commentsJson: true,
          createdAt: true
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.proDocumentRequest.findMany({
        where: { clientId, workspaceId },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.proFeeInvoice.findMany({
        where: { clientId, workspaceId },
        select: {
          id: true,
          invoiceNo: true,
          invoiceDate: true,
          dueDate: true,
          title: true,
          totalAmount: true,
          paidAmount: true,
          status: true
        },
        orderBy: { createdAt: 'desc' }
      })
    ]);

    const financialSummary = computeClientFinancialAnalytics(records, bankTxns);

    res.json({
      readOnly: true,
      client: { ...client, financialYears: allowedFys },
      activeFinancialYear: activeFy || null,
      financialSummary,
      publishedReports,
      sharedFolders,
      sharedDocuments: sharedDocs,
      sharedQueries,
      documentRequests: docRequests,
      feeInvoices
    });
  } catch (err) {
    next(err);
  }
});

clientPortalRouter.post('/queries/:queryId/respond', async (req, res, next) => {
  try {
    const query = await prisma.proAuditQuery.findFirst({
      where: { id: req.params.queryId, clientId: req.portalClientId, workspaceId: req.portalWorkspaceId, sharedWithClient: true }
    });
    if (!query) throw new AppError('Shared query not found or unauthorized', 403, 'IDOR_OR_NOT_SHARED');

    const body = z.object({ response: z.string().min(1) }).parse(req.body);
    const comments = Array.isArray(query.commentsJson) ? [...query.commentsJson] : [];
    comments.push({
      id: Date.now().toString(36),
      authorName: req.portalAccess.contactName,
      authorRole: 'Client Viewer',
      text: body.response.trim(),
      createdAt: new Date().toISOString()
    });

    const updated = await prisma.proAuditQuery.update({
      where: { id: query.id },
      data: { commentsJson: comments, status: 'RESPONSE_RECEIVED' }
    });

    await notifyProWorkspace(prisma, {
      workspaceId: req.portalWorkspaceId,
      clientId: req.portalClientId,
      type: 'CLIENT_QUERY_REPLY',
      title: `Client Responded: ${query.queryNo}`,
      message: `${req.portalAccess.contactName} replied on "${query.subject}"`,
      linkRoute: `/professional/clients/${req.portalClientId}`
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

clientPortalRouter.post(
  '/documents/upload',
  (req, _res, next) => {
    if (!req.portalAccess?.allowClientUpload) {
      return next(new AppError('Client uploads are not enabled for this portal account', 403, 'UPLOAD_DISABLED'));
    }
    next();
  },
  proUpload.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) throw new AppError('File is required', 400, 'FILE_REQUIRED');

      const folderId = req.body.folderId || null;
      if (folderId) {
        const folder = await prisma.proClientFolder.findFirst({
          where: { id: folderId, clientId: req.portalClientId, workspaceId: req.portalWorkspaceId }
        });
        if (!folder) throw new AppError('Target folder not found', 404, 'FOLDER_NOT_FOUND');
        if (req.portalAccess.visibleFolderIds?.length && !req.portalAccess.visibleFolderIds.includes(folderId)) {
          throw new AppError('Folder access denied', 403, 'FOLDER_FORBIDDEN');
        }
      }

      const storageKey = buildStorageKey(req.file, req.portalWorkspaceId);

      const created = await prisma.$transaction(async (tx) => {
        const doc = await tx.proClientDocument.create({
          data: {
            workspaceId: req.portalWorkspaceId,
            clientId: req.portalClientId,
            folderId,
            financialYearId: req.body.financialYearId || null,
            title: (req.body.title || req.file.originalname).trim(),
            fileName: req.file.filename,
            originalName: req.file.originalname,
            mimeType: req.file.mimetype,
            fileSize: req.file.size,
            storageKey,
            category: 'OTHER',
            sharedWithClient: true,
            uploadedByPortalId: req.portalAccess.id,
            uploadedByName: `${req.portalAccess.contactName} (Client)`
          }
        });
      await tx.proDocumentVersion.create({
        data: {
          documentId: doc.id,
          versionNumber: 1,
          fileName: doc.originalName,
          mimeType: doc.mimeType,
          fileSize: doc.fileSize,
          storageKey: doc.storageKey,
          uploadedByName: doc.uploadedByName,
          changeNote: 'Uploaded via Client Portal'
        }
      });
      if (req.body.requestId) {
        await tx.proDocumentRequest.updateMany({
          where: { id: String(req.body.requestId), clientId: req.portalClientId },
          data: { status: 'SUBMITTED', fulfilledDocId: doc.id }
        });
      }
      return doc;
    });

    await notifyProWorkspace(prisma, {
      workspaceId: req.portalWorkspaceId,
      clientId: req.portalClientId,
      type: 'CLIENT_DOC_UPLOAD',
      title: 'Client Uploaded Document',
      message: `${req.portalAccess.contactName} uploaded "${created.originalName}"`,
      linkRoute: `/professional/clients/${req.portalClientId}`
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

clientPortalRouter.get('/reports/:reportId/pdf', async (req, res, next) => {
  try {
    const report = await prisma.proFinancialReport.findFirst({
      where: {
        id: req.params.reportId,
        workspaceId: req.portalWorkspaceId,
        clientId: req.portalClientId,
        status: 'PUBLISHED',
        sharedWithClient: true
      },
      include: { workspace: true, client: true }
    });
    if (!report) throw new AppError('Report not found or not published to your portal', 403, 'IDOR_OR_NOT_PUBLISHED');
    if (req.portalAccess.visibleReportIds?.length && !req.portalAccess.visibleReportIds.includes(report.id)) {
      throw new AppError('Report visibility restricted', 403, 'REPORT_FORBIDDEN');
    }

    const pdf = await buildProfessionalReportPdfBuffer(report, report.workspace, report.client);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${report.reportNo}-v${report.version}.pdf"`);
    res.send(pdf);
  } catch (err) {
    next(err);
  }
});

clientPortalRouter.get('/documents/:docId/download', async (req, res, next) => {
  try {
    const doc = await prisma.proClientDocument.findFirst({
      where: {
        id: req.params.docId,
        workspaceId: req.portalWorkspaceId,
        clientId: req.portalClientId,
        sharedWithClient: true,
        isDeleted: false,
        isRestricted: false
      }
    });
    if (!doc) throw new AppError('Document not shared or access denied', 403, 'IDOR_OR_NOT_SHARED');
    if (req.portalAccess.visibleFolderIds?.length && doc.folderId && !req.portalAccess.visibleFolderIds.includes(doc.folderId)) {
      throw new AppError('Document folder visibility restricted', 403, 'FOLDER_FORBIDDEN');
    }

    const fullPath = resolveVaultPath(doc.storageKey);
    if (!fs.existsSync(fullPath)) throw new AppError('File missing from vault', 404, 'FILE_MISSING');

    await logProActivity(prisma, {
      workspaceId: req.portalWorkspaceId,
      actorName: `${req.portalAccess.contactName} (Client Portal)`,
      actorRole: 'Client Viewer',
      clientId: req.portalClientId,
      action: 'CLIENT_PORTAL_DOC_DOWNLOAD',
      entityType: 'ProClientDocument',
      entityId: doc.id,
      summary: `Client downloaded shared document "${doc.originalName}"`,
      req
    });

    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(doc.originalName)}"`);
    fs.createReadStream(fullPath).pipe(res);
  } catch (err) {
    next(err);
  }
});
