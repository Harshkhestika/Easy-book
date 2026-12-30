import fs from 'fs';
import express from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { assertProClientAccess, authenticatePro, requireProPermission } from '../../middleware/proAuth.js';
import { buildStorageKey, proUpload, resolveVaultPath } from '../../utils/proVault.js';
import { buildZipBuffer } from '../../utils/zipBuffer.js';
import { sendTableExport } from './proExportHelper.js';
import { logProActivity, notifyProWorkspace } from './proPermissions.js';

const router = express.Router();
router.use(authenticatePro);

// 1. Folders Tree, Create, Rename, Move, Archive
router.get('/clients/:clientId/folders', requireProPermission('pro.doc.view', 'pro.client.view'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const includeArchived = req.query.includeArchived === 'true';
    const folders = await prisma.proClientFolder.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        clientId: req.params.clientId,
        ...(includeArchived ? {} : { isArchived: false })
      },
      include: { _count: { select: { documents: { where: { isDeleted: false } } } } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
    });
    res.json(folders);
  } catch (err) {
    next(err);
  }
});

router.post('/clients/:clientId/folders', requireProPermission('pro.doc.upload'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId, 'canManageDocs');
    const body = z.object({
      name: z.string().min(1),
      parentId: z.string().optional().nullable(),
      financialYearId: z.string().optional().nullable()
    }).parse(req.body);

    const folder = await prisma.proClientFolder.create({
      data: {
        workspaceId: req.proWorkspaceId,
        clientId: req.params.clientId,
        parentId: body.parentId || null,
        financialYearId: body.financialYearId || null,
        name: body.name.trim(),
        createdById: req.proUser.id
      }
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: req.params.clientId,
      action: 'FOLDER_CREATED',
      entityType: 'ProClientFolder',
      entityId: folder.id,
      summary: `Created folder "${folder.name}"`,
      req
    });

    res.status(201).json(folder);
  } catch (err) {
    next(err);
  }
});

router.patch('/folders/:folderId', requireProPermission('pro.doc.upload'), async (req, res, next) => {
  try {
    const folder = await prisma.proClientFolder.findFirst({
      where: { id: req.params.folderId, workspaceId: req.proWorkspaceId }
    });
    if (!folder) throw new AppError('Folder not found', 404, 'FOLDER_NOT_FOUND');
    await assertProClientAccess(req, folder.clientId, 'canManageDocs');

    const updated = await prisma.proClientFolder.update({
      where: { id: folder.id },
      data: {
        ...(req.body.name ? { name: req.body.name.trim() } : {}),
        ...(req.body.parentId !== undefined ? { parentId: req.body.parentId || null } : {}),
        ...(typeof req.body.isArchived === 'boolean' ? { isArchived: req.body.isArchived } : {})
      }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// 2. Documents List & Search
router.get('/clients/:clientId/documents', requireProPermission('pro.doc.view'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const { folderId, financialYearId, category, search, fileType, sharedWithClient, dateFrom, dateTo, uploadedBy } = req.query;
    const docs = await prisma.proClientDocument.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        clientId: req.params.clientId,
        isDeleted: false,
        ...(folderId && folderId !== 'ALL' ? { folderId: String(folderId) } : {}),
        ...(financialYearId && financialYearId !== 'ALL' ? { financialYearId: String(financialYearId) } : {}),
        ...(category && category !== 'ALL' ? { category: String(category) } : {}),
        ...(fileType && fileType !== 'ALL' ? { mimeType: { contains: String(fileType), mode: 'insensitive' } } : {}),
        ...(sharedWithClient === 'true' ? { sharedWithClient: true } : sharedWithClient === 'false' ? { sharedWithClient: false } : {}),
        ...(uploadedBy ? { uploadedByName: { contains: String(uploadedBy), mode: 'insensitive' } } : {}),
        ...(dateFrom || dateTo ? {
          createdAt: {
            ...(dateFrom ? { gte: new Date(String(dateFrom)) } : {}),
            ...(dateTo ? { lte: new Date(String(dateTo)) } : {})
          }
        } : {}),
        ...(search ? {
          OR: [
            { title: { contains: String(search), mode: 'insensitive' } },
            { originalName: { contains: String(search), mode: 'insensitive' } }
          ]
        } : {})
      },
      include: {
        folder: { select: { id: true, name: true } },
        versions: { orderBy: { versionNumber: 'desc' } }
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(docs);
  } catch (err) {
    next(err);
  }
});

// 3. Upload Multiple Files (Secure Private Vault)
router.post('/clients/:clientId/documents', requireProPermission('pro.doc.upload'), proUpload.array('files', 15), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId, 'canManageDocs');
    const files = req.files || [];
    if (!files.length) throw new AppError('At least one file is required', 400, 'FILES_REQUIRED');

    const { folderId, financialYearId, category = 'OTHER', tags = '', expiryDate, sharedWithClient, isRestricted } = req.body;
    const tagList = String(tags || '').split(',').map((t) => t.trim()).filter(Boolean);

    const createdDocs = await prisma.$transaction(async (tx) => {
      const out = [];
      for (const file of files) {
        const storageKey = buildStorageKey(file, req.proWorkspaceId);
        const doc = await tx.proClientDocument.create({
          data: {
            workspaceId: req.proWorkspaceId,
            clientId: req.params.clientId,
            folderId: folderId || null,
            financialYearId: financialYearId || null,
            title: req.body.title || file.originalname,
            fileName: file.filename,
            originalName: file.originalname,
            mimeType: file.mimetype,
            fileSize: file.size,
            storageKey,
            category: category || 'OTHER',
            tags: tagList,
            expiryDate: expiryDate ? new Date(expiryDate) : null,
            sharedWithClient: sharedWithClient === 'true' || sharedWithClient === true,
            isRestricted: isRestricted === 'true' || isRestricted === true,
            uploadedById: req.proUser.id,
            uploadedByName: req.proUser.fullName
          }
        });
        await tx.proDocumentVersion.create({
          data: {
            documentId: doc.id,
            versionNumber: 1,
            fileName: file.originalname,
            mimeType: file.mimetype,
            fileSize: file.size,
            storageKey,
            uploadedByName: req.proUser.fullName,
            changeNote: 'Initial upload'
          }
        });
        out.push(doc);
      }

      await logProActivity(tx, {
        workspaceId: req.proWorkspaceId,
        actorUserId: req.proUser.id,
        actorName: req.proUser.fullName,
        actorRole: req.proUser.role?.name || req.proUser.roleKey,
        clientId: req.params.clientId,
        action: 'DOCUMENT_UPLOADED',
        entityType: 'ProClientDocument',
        entityId: out[0]?.id,
        summary: `Uploaded ${out.length} document(s): ${out.map((d) => d.originalName).join(', ')}`,
        req
      });
      return out;
    });

    res.status(201).json(createdDocs);
  } catch (err) {
    next(err);
  }
});

// 4. Upload New Version + Comments + Update Metadata
router.post('/documents/:docId/version', requireProPermission('pro.doc.upload'), proUpload.single('file'), async (req, res, next) => {
  try {
    const existing = await prisma.proClientDocument.findFirst({
      where: { id: req.params.docId, workspaceId: req.proWorkspaceId, isDeleted: false }
    });
    if (!existing) throw new AppError('Document not found', 404, 'DOC_NOT_FOUND');
    await assertProClientAccess(req, existing.clientId, 'canManageDocs');
    if (!req.file) throw new AppError('Replacement file is required', 400, 'FILE_REQUIRED');

    const storageKey = buildStorageKey(req.file, req.proWorkspaceId);
    const nextVer = existing.versionNumber + 1;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.proDocumentVersion.create({
        data: {
          documentId: existing.id,
          versionNumber: nextVer,
          fileName: req.file.originalname,
          mimeType: req.file.mimetype,
          fileSize: req.file.size,
          storageKey,
          uploadedByName: req.proUser.fullName,
          changeNote: req.body.changeNote || `Version ${nextVer}`
        }
      });
      return tx.proClientDocument.update({
        where: { id: existing.id },
        data: {
          fileName: req.file.filename,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          fileSize: req.file.size,
          storageKey,
          versionNumber: nextVer
        },
        include: { versions: { orderBy: { versionNumber: 'desc' } } }
      });
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.patch('/documents/:docId', requireProPermission('pro.doc.upload'), async (req, res, next) => {
  try {
    const existing = await prisma.proClientDocument.findFirst({
      where: { id: req.params.docId, workspaceId: req.proWorkspaceId, isDeleted: false }
    });
    if (!existing) throw new AppError('Document not found', 404, 'DOC_NOT_FOUND');
    await assertProClientAccess(req, existing.clientId, 'canManageDocs');

    const comments = Array.isArray(existing.commentsJson) ? [...existing.commentsJson] : [];
    if (req.body.comment) {
      comments.push({
        id: Date.now().toString(36),
        authorName: req.proUser.fullName,
        text: String(req.body.comment).trim(),
        createdAt: new Date().toISOString()
      });
    }

    const updated = await prisma.proClientDocument.update({
      where: { id: existing.id },
      data: {
        ...(req.body.title ? { title: req.body.title.trim() } : {}),
        ...(req.body.category ? { category: req.body.category } : {}),
        ...(typeof req.body.sharedWithClient === 'boolean' ? { sharedWithClient: req.body.sharedWithClient } : {}),
        ...(typeof req.body.isRestricted === 'boolean' ? { isRestricted: req.body.isRestricted } : {}),
        ...(req.body.folderId !== undefined ? { folderId: req.body.folderId || null } : {}),
        ...(req.body.comment ? { commentsJson: comments } : {})
      }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// 5. Secure Authorized Download / Preview + Audit Log
router.get('/documents/:docId/download', requireProPermission('pro.doc.download', 'pro.doc.view'), async (req, res, next) => {
  try {
    const doc = await prisma.proClientDocument.findFirst({
      where: { id: req.params.docId, workspaceId: req.proWorkspaceId, isDeleted: false }
    });
    if (!doc) throw new AppError('Document not found', 404, 'DOC_NOT_FOUND');
    await assertProClientAccess(req, doc.clientId);

    if (doc.isRestricted && !req.proUser.isOwner && !req.proPermissions.includes('pro.audit.review')) {
      throw new AppError('Restricted audit document access denied', 403, 'DOC_RESTRICTED');
    }

    const fullPath = resolveVaultPath(doc.storageKey);
    if (!fs.existsSync(fullPath)) throw new AppError('Stored file missing from vault', 404, 'FILE_MISSING');

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: doc.clientId,
      action: 'DOCUMENT_DOWNLOADED',
      entityType: 'ProClientDocument',
      entityId: doc.id,
      summary: `Downloaded/viewed document "${doc.originalName}" (v${doc.versionNumber})`,
      req
    });

    const disposition = req.query.preview === '1' ? 'inline' : 'attachment';
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `${disposition}; filename="${encodeURIComponent(doc.originalName)}"`);
    fs.createReadStream(fullPath).pipe(res);
  } catch (err) {
    next(err);
  }
});

// 6. Soft Delete Document (Protected by pro.doc.delete permission & audit logged)
router.delete('/documents/:docId', requireProPermission('pro.doc.delete'), async (req, res, next) => {
  try {
    const doc = await prisma.proClientDocument.findFirst({
      where: { id: req.params.docId, workspaceId: req.proWorkspaceId, isDeleted: false }
    });
    if (!doc) throw new AppError('Document not found', 404, 'DOC_NOT_FOUND');
    await assertProClientAccess(req, doc.clientId, 'canManageDocs');

    await prisma.proClientDocument.update({
      where: { id: doc.id },
      data: { isDeleted: true, deletedAt: new Date(), deletedById: req.proUser.id }
    });

    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: doc.clientId,
      action: 'DOCUMENT_DELETED',
      entityType: 'ProClientDocument',
      entityId: doc.id,
      summary: `Archived/soft-deleted document "${doc.originalName}"`,
      req
    });

    res.json({ message: 'Document archived cleanly' });
  } catch (err) {
    next(err);
  }
});

// 7. Bulk Export Folder, Selected Docs, or Full Client Archive as ZIP + Register Export
router.get('/clients/:clientId/documents/export/:format', requireProPermission('pro.doc.view'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId);
    const docs = await prisma.proClientDocument.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        clientId: client.id,
        isDeleted: false,
        ...(req.query.folderId && req.query.folderId !== 'ALL' ? { folderId: String(req.query.folderId) } : {}),
        ...(req.query.category && req.query.category !== 'ALL' ? { category: String(req.query.category) } : {})
      },
      include: { folder: { select: { name: true } } },
      orderBy: { createdAt: 'desc' }
    });
    return sendTableExport({
      res,
      format: req.params.format,
      title: `Document Register — ${client.companyName}`,
      subtitle: `${docs.length} document(s)`,
      filename: `${client.clientCode}-documents-register`,
      firmName: req.proWorkspace?.firmName,
      columns: [
        { key: 'title', label: 'Title', width: 28 },
        { key: 'originalName', label: 'Filename', width: 28 },
        { key: 'folder', label: 'Folder', width: 18 },
        { key: 'category', label: 'Category', width: 16 },
        { key: 'versionNumber', label: 'Ver', width: 8 },
        { key: 'uploadedByName', label: 'Uploaded By', width: 18 },
        { key: 'createdAt', label: 'Date', width: 13 }
      ],
      rows: docs.map((d) => ({
        title: d.title,
        originalName: d.originalName,
        folder: d.folder?.name || 'Root',
        category: d.category,
        versionNumber: `v${d.versionNumber}`,
        uploadedByName: d.uploadedByName,
        createdAt: new Date(d.createdAt).toISOString().slice(0, 10)
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.get('/clients/:clientId/export-zip', requireProPermission('pro.doc.download'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId);
    const { folderId, ids } = req.query;
    const selectedIds = ids ? String(ids).split(',').filter(Boolean) : null;

    const docs = await prisma.proClientDocument.findMany({
      where: {
        workspaceId: req.proWorkspaceId,
        clientId: client.id,
        isDeleted: false,
        ...(selectedIds?.length ? { id: { in: selectedIds } } : {}),
        ...(folderId && folderId !== 'ALL' ? { folderId: String(folderId) } : {})
      },
      include: { folder: { select: { name: true } } }
    });

    const entries = [];
    for (const d of docs) {
      const fullPath = resolveVaultPath(d.storageKey);
      if (fs.existsSync(fullPath)) {
        const folderPrefix = d.folder?.name ? `${d.folder.name.replace(/[/\\]/g, '_')}/` : '';
        entries.push({ name: `${folderPrefix}${d.originalName}`, data: fs.readFileSync(fullPath) });
      }
    }

    if (entries.length === 0) {
      entries.push({ name: 'README.txt', data: `No uploaded files found in archive for ${client.companyName}.` });
    }

    const zipBuf = buildZipBuffer(entries);
    await logProActivity(prisma, {
      workspaceId: req.proWorkspaceId,
      actorUserId: req.proUser.id,
      actorName: req.proUser.fullName,
      actorRole: req.proUser.role?.name || req.proUser.roleKey,
      clientId: client.id,
      action: 'CLIENT_ARCHIVE_ZIP_EXPORTED',
      entityType: 'ProClient',
      entityId: client.id,
      summary: `Exported ZIP archive (${entries.length} entries) for ${client.companyName}`,
      req
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${client.clientCode}-documents.zip"`);
    res.send(zipBuf);
  } catch (err) {
    next(err);
  }
});

// 8. Client Document Requests
router.get('/clients/:clientId/doc-requests', requireProPermission('pro.doc.view', 'pro.doc_request.manage'), async (req, res, next) => {
  try {
    await assertProClientAccess(req, req.params.clientId);
    const items = await prisma.proDocumentRequest.findMany({
      where: { workspaceId: req.proWorkspaceId, clientId: req.params.clientId },
      orderBy: { createdAt: 'desc' }
    });
    res.json(items);
  } catch (err) {
    next(err);
  }
});

router.post('/clients/:clientId/doc-requests', requireProPermission('pro.doc_request.manage'), async (req, res, next) => {
  try {
    const { client } = await assertProClientAccess(req, req.params.clientId);
    const body = z.object({
      title: z.string().min(2),
      description: z.string().optional(),
      financialYearId: z.string().optional().nullable(),
      dueDate: z.string().optional().nullable(),
      assignedUserId: z.string().optional().nullable(),
      allowClientUpload: z.boolean().default(false),
      items: z.array(z.object({
        label: z.string().min(2),
        category: z.string().default('OTHER'),
        notes: z.string().optional()
      })).min(1)
    }).parse(req.body);

    const request = await prisma.proDocumentRequest.create({
      data: {
        workspaceId: req.proWorkspaceId,
        clientId: client.id,
        financialYearId: body.financialYearId || null,
        title: body.title.trim(),
        description: body.description || null,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        assignedUserId: body.assignedUserId || null,
        allowClientUpload: body.allowClientUpload,
        itemsJson: body.items.map((it, idx) => ({
          id: `item-${idx + 1}`,
          label: it.label,
          category: it.category,
          notes: it.notes || '',
          status: 'PENDING',
          docId: null
        })),
        createdById: req.proUser.id
      }
    });

    await notifyProWorkspace(prisma, {
      workspaceId: req.proWorkspaceId,
      userId: body.assignedUserId || null,
      clientId: client.id,
      type: 'DOC_REQUEST_CREATED',
      title: 'Document Request Created',
      message: `${request.title} for ${client.companyName} (${body.items.length} items).`,
      linkRoute: `/professional/clients/${client.id}`
    });

    res.status(201).json(request);
  } catch (err) {
    next(err);
  }
});

router.patch('/doc-requests/:reqId', requireProPermission('pro.doc_request.manage', 'pro.doc.upload'), async (req, res, next) => {
  try {
    const existing = await prisma.proDocumentRequest.findFirst({
      where: { id: req.params.reqId, workspaceId: req.proWorkspaceId }
    });
    if (!existing) throw new AppError('Document request not found', 404, 'NOT_FOUND');
    await assertProClientAccess(req, existing.clientId);

    const updates = {};
    if (Array.isArray(req.body.itemsJson)) updates.itemsJson = req.body.itemsJson;
    if (req.body.status) updates.status = req.body.status;
    if (typeof req.body.allowClientUpload === 'boolean') updates.allowClientUpload = req.body.allowClientUpload;
    if (req.body.sendReminder) updates.lastReminderAt = new Date();

    const updated = await prisma.proDocumentRequest.update({ where: { id: existing.id }, data: updates });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

export default router;
