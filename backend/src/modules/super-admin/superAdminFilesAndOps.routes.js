import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { PRO_VAULT_ROOT, resolveVaultPath } from '../../utils/proVault.js';
import { QB_UPLOAD_DIR, resolveQbAssetPath } from '../quickBilling/quickBillingAuth.js';
import {
  authenticateSuperAdmin,
  getDirStats,
  PLATFORM_BACKUP_DIR,
  PLATFORM_UPLOAD_DIR,
  platformFileUpload,
  recordPlatformAudit,
  resolvePlatformFilePath
} from './superAdmin.middleware.js';

const router = express.Router();
router.use(authenticateSuperAdmin);

const PROJECT_ROOT = path.resolve(process.cwd(), '..');

function buildSafeSourceTree(dirPath, relBase = '', depth = 0) {
  if (depth > 3 || !fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true })
    .filter((e) => !['node_modules', '.git', 'dist', '.env', 'pro_vault', 'qb_uploads', 'platform_uploads', 'platform_backups'].includes(e.name))
    .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));

  return entries.slice(0, 60).map((e) => {
    const rel = relBase ? `${relBase}/${e.name}` : e.name;
    const full = path.join(dirPath, e.name);
    if (e.isDirectory()) {
      return { name: e.name, path: rel, type: 'folder', children: buildSafeSourceTree(full, rel, depth + 1) };
    }
    let size = 0;
    try { size = fs.statSync(full).size; } catch { /* ignore */ }
    return { name: e.name, path: rel, type: 'file', size };
  });
}

// 1. READ-ONLY PROJECT SOURCE ARCHITECTURE TREE (Strictly separated from database-stored files)
router.get('/files/source-tree', (_req, res) => {
  const sections = [
    { name: 'frontend', path: 'frontend', type: 'folder', children: buildSafeSourceTree(path.join(PROJECT_ROOT, 'frontend'), 'frontend', 0) },
    { name: 'backend', path: 'backend', type: 'folder', children: buildSafeSourceTree(path.join(PROJECT_ROOT, 'backend'), 'backend', 0) },
    { name: 'shared', path: 'shared', type: 'folder', children: buildSafeSourceTree(path.join(PROJECT_ROOT, 'shared'), 'shared', 0) },
    { name: 'docs', path: 'docs', type: 'folder', children: buildSafeSourceTree(path.join(PROJECT_ROOT, 'docs'), 'docs', 0) }
  ];
  res.json({ rootName: 'BillMaster Source Structure (Read-Only)', sections });
});

// 2. FILE MANAGER & FOLDER HIERARCHY (Uploaded Files across all Portals + Platform Files)
router.get('/files/overview', async (req, res, next) => {
  try {
    const { portal = 'ALL', category = 'ALL', status = 'ACTIVE', search = '', folderId = 'ALL', minSize = '', maxSize = '', fromDate = '', toDate = '' } = req.query;

    const [folders, platformFiles, qbFiles, proDocs] = await Promise.all([
      prisma.platformFolder.findMany({ where: { isArchived: false }, orderBy: [{ isSystem: 'desc' }, { name: 'asc' }] }),
      prisma.platformFile.findMany({ include: { folder: { select: { id: true, name: true } } }, orderBy: { createdAt: 'desc' } }),
      prisma.billingStoredFile.findMany({ include: { business: { select: { id: true, businessName: true } } }, orderBy: { createdAt: 'desc' }, take: 200 }),
      prisma.proClientDocument.findMany({ include: { client: { select: { id: true, companyName: true } } }, orderBy: { createdAt: 'desc' }, take: 200 })
    ]);

    const unified = [];

    for (const pf of platformFiles) {
      let diskSize = pf.fileSize;
      const abs = resolvePlatformFilePath(PLATFORM_UPLOAD_DIR, pf.storageKey);
      if (abs && fs.existsSync(abs)) {
        try { diskSize = fs.statSync(abs).size; } catch { /* ignore */ }
      }
      unified.push({
        id: pf.id,
        source: 'PLATFORM',
        folderId: pf.folderId,
        folderName: pf.folder?.name || 'Root',
        portalKey: pf.portalKey,
        businessId: pf.businessId,
        businessName: pf.businessName || 'Platform System',
        fileName: pf.fileName,
        mimeType: pf.mimeType,
        fileSize: diskSize,
        category: pf.category,
        status: pf.status,
        uploadedBy: pf.uploadedByName || 'Super Admin',
        createdAt: pf.createdAt,
        canDeleteOrMove: true
      });
    }

    for (const qf of qbFiles) {
      const catMap = { INVOICE_PDF: 'INVOICE_PDF', BUSINESS_LOGO: 'LOGO', SIGNATURE: 'SIGNATURE', REPORT_EXPORT: 'REPORT' };
      unified.push({
        id: qf.id,
        source: 'BILLNITI',
        folderId: null,
        folderName: qf.fileType === 'INVOICE_PDF' ? 'Invoice PDFs' : qf.fileType === 'BUSINESS_LOGO' ? 'Business Logos' : qf.fileType === 'SIGNATURE' ? 'Signatures' : 'Other Attachments',
        portalKey: 'BILLNITI',
        businessId: qf.businessId,
        businessName: qf.business?.businessName || 'BillNiti Shop',
        fileName: qf.fileName,
        mimeType: qf.mimeType,
        fileSize: qf.fileSize,
        category: catMap[qf.fileType] || 'OTHER',
        status: qf.status,
        uploadedBy: 'BillNiti Owner',
        createdAt: qf.createdAt,
        canDeleteOrMove: false
      });
    }

    for (const pd of proDocs) {
      unified.push({
        id: pd.id,
        source: 'CA_AUDIT',
        folderId: pd.folderId,
        folderName: 'Audit Documents',
        portalKey: 'CA_AUDIT',
        businessId: pd.clientId,
        businessName: pd.client?.companyName || 'CA Client',
        fileName: pd.originalName,
        mimeType: pd.mimeType,
        fileSize: Number(pd.fileSize || 0),
        category: 'AUDIT_DOC',
        status: pd.isDeleted ? 'DELETED' : 'ACTIVE',
        uploadedBy: pd.uploadedByName || 'CA Workspace Team',
        createdAt: pd.createdAt,
        canDeleteOrMove: false
      });
    }

    const q = String(search || '').trim().toLowerCase();
    const filtered = unified.filter((f) => {
      if (status !== 'ALL' && f.status !== status) return false;
      if (portal !== 'ALL' && f.portalKey !== portal) return false;
      if (category !== 'ALL' && f.category !== category) return false;
      if (folderId !== 'ALL' && f.folderId !== folderId && f.folderName !== folderId) return false;
      if (minSize && f.fileSize < Number(minSize) * 1024) return false;
      if (maxSize && f.fileSize > Number(maxSize) * 1024) return false;
      if (fromDate && new Date(f.createdAt) < new Date(String(fromDate))) return false;
      if (toDate && new Date(f.createdAt) > new Date(`${String(toDate)}T23:59:59.999Z`)) return false;
      if (q) {
        return f.fileName.toLowerCase().includes(q) || String(f.businessName || '').toLowerCase().includes(q) || String(f.uploadedBy || '').toLowerCase().includes(q);
      }
      return true;
    });

    res.json({ folders, total: filtered.length, files: filtered });
  } catch (err) {
    next(err);
  }
});

router.post('/files/folders', async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(1).max(80),
      parentId: z.string().optional().nullable(),
      portalKey: z.string().default('PLATFORM')
    }).parse(req.body);
    const created = await prisma.platformFolder.create({
      data: {
        name: body.name.trim(),
        parentId: body.parentId || null,
        portalKey: body.portalKey,
        createdByAdminId: req.superAdmin.id
      }
    });
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      action: 'FOLDER_CREATED',
      targetType: 'PlatformFolder',
      targetId: created.id,
      ipAddress: req.ip
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/files/folders/:id', async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(1).max(80).optional(),
      parentId: z.string().optional().nullable(),
      isArchived: z.boolean().optional()
    }).parse(req.body);
    const existing = await prisma.platformFolder.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new AppError('Folder not found', 404, 'SA_FOLDER_NOT_FOUND');
    if (body.parentId === existing.id) throw new AppError('Cannot move folder inside itself', 400, 'SA_INVALID_FOLDER_MOVE');
    const updated = await prisma.platformFolder.update({ where: { id: existing.id }, data: body });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/files/upload', platformFileUpload.array('files', 10), async (req, res, next) => {
  try {
    const files = req.files || [];
    if (!files.length) throw new AppError('No files provided', 400, 'SA_NO_FILES');
    const { folderId = null, portalKey = 'PLATFORM', category = 'OTHER', businessName = 'BillMaster Platform' } = req.body || {};

    const createdRows = [];
    for (const f of files) {
      const row = await prisma.platformFile.create({
        data: {
          folderId: folderId && folderId !== 'ALL' ? String(folderId) : null,
          portalKey: String(portalKey || 'PLATFORM'),
          businessName: String(businessName || 'BillMaster Platform'),
          fileName: f.originalname,
          mimeType: f.mimetype,
          fileSize: f.size,
          storageKey: path.basename(f.path),
          category: String(category || 'OTHER'),
          status: 'ACTIVE',
          uploadedByName: req.superAdmin.fullName,
          uploadedByAdminId: req.superAdmin.id
        }
      });
      createdRows.push(row);
    }

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: String(portalKey || 'PLATFORM'),
      action: 'FILES_UPLOADED',
      targetType: 'PlatformFile',
      detailsJson: { count: createdRows.length, files: createdRows.map((x) => x.fileName) },
      ipAddress: req.ip
    });

    res.status(201).json({ uploadedCount: createdRows.length, files: createdRows });
  } catch (err) {
    next(err);
  }
});

router.get('/files/:source/:id/download', async (req, res, next) => {
  try {
    const source = String(req.params.source).toUpperCase();
    const id = req.params.id;
    const inline = req.query.inline === 'true';

    let absPath = null;
    let fileName = 'document';
    let mimeType = 'application/octet-stream';

    if (source === 'PLATFORM') {
      const pf = await prisma.platformFile.findUnique({ where: { id } });
      if (!pf) throw new AppError('File not found', 404, 'SA_FILE_NOT_FOUND');
      absPath = resolvePlatformFilePath(PLATFORM_UPLOAD_DIR, pf.storageKey);
      fileName = pf.fileName;
      mimeType = pf.mimeType;
    } else if (source === 'BILLNITI') {
      const qf = await prisma.billingStoredFile.findUnique({ where: { id } });
      if (!qf) throw new AppError('File not found', 404, 'SA_FILE_NOT_FOUND');
      absPath = resolveQbAssetPath(qf.storageKey);
      fileName = qf.fileName;
      mimeType = qf.mimeType;
    } else if (source === 'CA_AUDIT') {
      const pd = await prisma.proClientDocument.findUnique({ where: { id } });
      if (!pd) throw new AppError('File not found', 404, 'SA_FILE_NOT_FOUND');
      absPath = resolveVaultPath(pd.storageKey);
      fileName = pd.originalName;
      mimeType = pd.mimeType;
    } else {
      throw new AppError('Unsupported file source', 400, 'SA_INVALID_SOURCE');
    }

    if (!absPath || !fs.existsSync(absPath)) {
      throw new AppError('File binary missing from storage vault', 404, 'SA_FILE_MISSING_DISK');
    }

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: source,
      action: inline ? 'FILE_PREVIEWED' : 'FILE_DOWNLOADED',
      targetType: 'File',
      targetId: id,
      detailsJson: { fileName },
      ipAddress: req.ip
    });

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${fileName.replace(/"/g, '')}"`);
    res.sendFile(absPath);
  } catch (err) {
    next(err);
  }
});

router.patch('/files/:id/move', async (req, res, next) => {
  try {
    const { folderId } = z.object({ folderId: z.string().nullable() }).parse(req.body);
    const updated = await prisma.platformFile.update({ where: { id: req.params.id }, data: { folderId } });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/files/:id/archive', async (req, res, next) => {
  try {
    const updated = await prisma.platformFile.update({ where: { id: req.params.id }, data: { status: 'ARCHIVED', archivedAt: new Date() } });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/files/:id/restore', async (req, res, next) => {
  try {
    const updated = await prisma.platformFile.update({ where: { id: req.params.id }, data: { status: 'ACTIVE', archivedAt: null } });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/files/:id', async (req, res, next) => {
  try {
    const pf = await prisma.platformFile.findUnique({ where: { id: req.params.id } });
    if (!pf) throw new AppError('Only platform-managed uploaded files can be deleted here; portal legal files remain protected.', 404, 'SA_FILE_NOT_FOUND');
    const abs = resolvePlatformFilePath(PLATFORM_UPLOAD_DIR, pf.storageKey);
    if (abs && fs.existsSync(abs)) {
      try { fs.unlinkSync(abs); } catch { /* ignore */ }
    }
    await prisma.platformFile.update({ where: { id: pf.id }, data: { status: 'DELETED', deletedAt: new Date() } });
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: pf.portalKey,
      action: 'FILE_DELETED',
      targetType: 'PlatformFile',
      targetId: pf.id,
      detailsJson: { fileName: pf.fileName },
      ipAddress: req.ip
    });
    res.json({ message: 'File deleted and storage freed cleanly' });
  } catch (err) {
    next(err);
  }
});

// 3. REAL STORAGE ANALYTICS ACROSS PORTALS & CATEGORIES
router.get('/storage', async (_req, res, next) => {
  try {
    const [qbDisk, proDisk, platDisk, backupDisk, qbByType, qbArchivedBytes, platArchivedBytes] = await Promise.all([
      Promise.resolve(getDirStats(QB_UPLOAD_DIR)),
      Promise.resolve(getDirStats(PRO_VAULT_ROOT)),
      Promise.resolve(getDirStats(PLATFORM_UPLOAD_DIR)),
      Promise.resolve(getDirStats(PLATFORM_BACKUP_DIR)),
      prisma.billingStoredFile.groupBy({ by: ['fileType'], where: { status: { not: 'DELETED' } }, _sum: { fileSize: true }, _count: true }),
      prisma.billingStoredFile.aggregate({ where: { status: 'ARCHIVED' }, _sum: { fileSize: true } }),
      prisma.platformFile.aggregate({ where: { status: 'ARCHIVED' }, _sum: { fileSize: true } })
    ]);

    const totalUsedBytes = qbDisk.bytes + proDisk.bytes + platDisk.bytes + backupDisk.bytes;
    const pdfBytes = qbByType.find((x) => x.fileType === 'INVOICE_PDF')?._sum?.fileSize || 0;
    const imageBytes = (qbByType.find((x) => x.fileType === 'BUSINESS_LOGO')?._sum?.fileSize || 0)
      + (qbByType.find((x) => x.fileType === 'SIGNATURE')?._sum?.fileSize || 0);

    res.json({
      totalUsedBytes,
      byPortal: [
        { portal: 'BillNiti Quick Billing', bytes: qbDisk.bytes, files: qbDisk.files },
        { portal: 'CA Audit Vault', bytes: proDisk.bytes, files: proDisk.files },
        { portal: 'Platform Uploads', bytes: platDisk.bytes, files: platDisk.files },
        { portal: 'Database Backups', bytes: backupDisk.bytes, files: backupDisk.files }
      ],
      byCategory: {
        pdfBytes,
        documentBytes: proDisk.bytes + platDisk.bytes,
        imageBytes,
        archivedBytes: Number(qbArchivedBytes._sum?.fileSize || 0) + Number(platArchivedBytes._sum?.fileSize || 0),
        backupBytes: backupDisk.bytes
      }
    });
  } catch (err) {
    next(err);
  }
});

// 4. REAL DATABASE LOGICAL BACKUPS & PROTECTED RESTORE
router.get('/backups', async (_req, res, next) => {
  try {
    const backups = await prisma.platformBackup.findMany({ orderBy: { createdAt: 'desc' } });
    res.json({ backups });
  } catch (err) {
    next(err);
  }
});

router.post('/backups/create', async (req, res, next) => {
  try {
    const { backupType = 'FULL_LOGICAL_JSON' } = req.body || {};
    const snapshot = {
      meta: {
        exportedAt: new Date().toISOString(),
        backupType,
        createdBy: req.superAdmin.email
      },
      data: {
        platformPortals: await prisma.platformPortal.findMany(),
        platformCategories: await prisma.platformCategory.findMany(),
        platformModules: await prisma.platformModule.findMany(),
        platformSettings: await prisma.platformSetting.findMany(),
        companiesCount: await prisma.company.count(),
        usersCount: await prisma.user.count(),
        proWorkspacesCount: await prisma.proWorkspace.count(),
        proClientsCount: await prisma.proClient.count(),
        qbBusinesses: await prisma.billingBusiness.findMany({ select: { id: true, businessCode: true, businessName: true, gstStatus: true, state: true } }),
        qbInvoicesCount: await prisma.billingInvoice.count()
      }
    };

    const jsonBuf = Buffer.from(JSON.stringify(snapshot, null, 2), 'utf8');
    const checksum = crypto.createHash('sha256').update(jsonBuf).digest('hex');
    const fileName = `billmaster-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    const absPath = path.join(PLATFORM_BACKUP_DIR, fileName);
    fs.writeFileSync(absPath, jsonBuf);

    const record = await prisma.platformBackup.create({
      data: {
        fileName,
        backupType: String(backupType),
        status: 'COMPLETED',
        fileSize: jsonBuf.length,
        storageKey: fileName,
        recordCountsJson: {
          portals: snapshot.data.platformPortals.length,
          modules: snapshot.data.platformModules.length,
          settings: snapshot.data.platformSettings.length,
          qbBusinesses: snapshot.data.qbBusinesses.length,
          qbInvoices: snapshot.data.qbInvoicesCount
        },
        checksumSha256: checksum,
        createdByAdminId: req.superAdmin.id,
        createdByName: req.superAdmin.fullName
      }
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      action: 'BACKUP_CREATED',
      targetType: 'PlatformBackup',
      targetId: record.id,
      detailsJson: { fileName, fileSize: jsonBuf.length, checksumSha256: checksum },
      ipAddress: req.ip
    });

    res.status(201).json(record);
  } catch (err) {
    next(err);
  }
});

router.get('/backups/:id/download', async (req, res, next) => {
  try {
    const bkp = await prisma.platformBackup.findUnique({ where: { id: req.params.id } });
    if (!bkp) throw new AppError('Backup record not found', 404, 'SA_BACKUP_NOT_FOUND');
    const abs = resolvePlatformFilePath(PLATFORM_BACKUP_DIR, bkp.storageKey);
    if (!abs || !fs.existsSync(abs)) throw new AppError('Backup file missing from storage', 404, 'SA_BACKUP_MISSING');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${bkp.fileName}"`);
    res.sendFile(abs);
  } catch (err) {
    next(err);
  }
});

router.post('/backups/:id/restore', async (req, res, next) => {
  try {
    const { confirmPhrase } = z.object({ confirmPhrase: z.string() }).parse(req.body);
    if (confirmPhrase !== 'RESTORE_PLATFORM_BACKUP') {
      throw new AppError('Exact confirmation phrase RESTORE_PLATFORM_BACKUP is required', 400, 'SA_CONFIRM_REQUIRED');
    }

    const bkp = await prisma.platformBackup.findUnique({ where: { id: req.params.id } });
    if (!bkp) throw new AppError('Backup not found', 404, 'SA_BACKUP_NOT_FOUND');
    const abs = resolvePlatformFilePath(PLATFORM_BACKUP_DIR, bkp.storageKey);
    if (!abs || !fs.existsSync(abs)) throw new AppError('Backup file missing on disk', 404, 'SA_BACKUP_MISSING');

    const parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
    const data = parsed.data || {};

    await prisma.$transaction(async (tx) => {
      for (const p of data.platformPortals || []) {
        await tx.platformPortal.upsert({ where: { key: p.key }, update: { name: p.name, tagline: p.tagline, description: p.description, isEnabled: p.isEnabled, showOnHomepage: p.showOnHomepage, allowRegistration: p.allowRegistration, displayOrder: p.displayOrder }, create: p });
      }
      for (const s of data.platformSettings || []) {
        await tx.platformSetting.upsert({ where: { key: s.key }, update: { valueJson: s.valueJson }, create: s });
      }
      await tx.platformBackup.update({ where: { id: bkp.id }, data: { status: 'RESTORED', restoredAt: new Date() } });
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      action: 'BACKUP_RESTORED',
      targetType: 'PlatformBackup',
      targetId: bkp.id,
      detailsJson: { fileName: bkp.fileName },
      ipAddress: req.ip
    });

    res.json({ message: 'Platform configuration snapshot restored safely (existing business & financial records preserved).' });
  } catch (err) {
    next(err);
  }
});

// 5. ACTIVITY LOGS & SYSTEM HEALTH MONITORING
router.get('/logs', async (req, res, next) => {
  try {
    const { portal = 'ALL', status = 'ALL', search = '' } = req.query;
    const logs = await prisma.platformAuditLog.findMany({
      where: {
        ...(portal !== 'ALL' ? { portalKey: String(portal) } : {}),
        ...(status !== 'ALL' ? { status: String(status) } : {}),
        ...(search ? { OR: [{ actorName: { contains: String(search), mode: 'insensitive' } }, { action: { contains: String(search), mode: 'insensitive' } }] } : {})
      },
      orderBy: { createdAt: 'desc' },
      take: 150
    });
    res.json({ total: logs.length, logs });
  } catch (err) {
    next(err);
  }
});

router.get('/health', async (_req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const mem = process.memoryUsage();
    const errors = await prisma.platformAuditLog.findMany({
      where: { status: { in: ['FAILED', 'DENIED'] } },
      orderBy: { createdAt: 'desc' },
      take: 30
    });
    res.json({
      apiStatus: 'ONLINE',
      databaseStatus: 'CONNECTED',
      storageStatus: fs.existsSync(PLATFORM_UPLOAD_DIR) && fs.existsSync(QB_UPLOAD_DIR) ? 'READY' : 'DEGRADED',
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      memoryMb: {
        rss: Math.round(mem.rss / (1024 * 1024)),
        heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
        totalSystemMb: Math.round(os.totalmem() / (1024 * 1024))
      },
      recentErrors: errors
    });
  } catch (err) {
    next(err);
  }
});

// 6. SYSTEM SETTINGS & DEPLOYMENT INFO
router.get('/settings', async (_req, res, next) => {
  try {
    const rows = await prisma.platformSetting.findMany();
    res.json({ settings: Object.fromEntries(rows.map((r) => [r.key, r.valueJson])) });
  } catch (err) {
    next(err);
  }
});

router.patch('/settings', async (req, res, next) => {
  try {
    const updates = z.record(z.record(z.any())).parse(req.body);
    for (const [key, valueJson] of Object.entries(updates)) {
      await prisma.platformSetting.upsert({
        where: { key },
        update: { valueJson, updatedByAdminId: req.superAdmin.id },
        create: { key, category: key.toUpperCase(), valueJson, updatedByAdminId: req.superAdmin.id }
      });
    }
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      action: 'PLATFORM_SETTINGS_UPDATED',
      targetType: 'PlatformSetting',
      detailsJson: { keys: Object.keys(updates) },
      ipAddress: req.ip
    });
    const rows = await prisma.platformSetting.findMany();
    res.json({ settings: Object.fromEntries(rows.map((r) => [r.key, r.valueJson])) });
  } catch (err) {
    next(err);
  }
});

router.get('/deployment-info', (_req, res) => {
  res.json({
    architecture: {
      frontendEntry: 'frontend/index.html',
      frontendFramework: 'React + Vite + Tailwind CSS',
      backendRuntime: 'Node.js + Express + Prisma + Socket.IO',
      database: 'PostgreSQL'
    },
    netlifyFrontend: {
      baseDirectory: 'frontend',
      buildCommand: 'npm run build',
      publishDirectory: 'dist',
      spaRedirectFile: 'frontend/public/_redirects (/* /index.html 200)',
      requiredEnvVars: ['VITE_API_URL', 'VITE_SOCKET_URL']
    },
    renderBackend: {
      rootDirectory: 'backend',
      buildCommand: 'npm install && npx prisma generate && npx prisma db push',
      startCommand: 'npm start',
      healthCheckPath: '/api/v1/health',
      requiredEnvVars: [
        'NODE_ENV', 'PORT', 'CLIENT_URL', 'DATABASE_URL',
        'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'SUPER_ADMIN_EMAIL', 'SUPER_ADMIN_PASSWORD'
      ]
    }
  });
});

export default router;
