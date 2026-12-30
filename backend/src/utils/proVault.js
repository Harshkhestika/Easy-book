import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { AppError } from '../middleware/errorHandler.js';

export const PRO_VAULT_ROOT = path.resolve(process.cwd(), process.env.PRO_VAULT_DIR || 'pro_vault');

if (!fs.existsSync(PRO_VAULT_ROOT)) {
  fs.mkdirSync(PRO_VAULT_ROOT, { recursive: true });
}

const allowedMimeTypes = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/csv',
  'text/plain',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
]);

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const wsFolder = (req.proWorkspaceId || req.portalAccess?.workspaceId || 'onboarding').replace(/[^a-zA-Z0-9_-]/g, '');
    const targetDir = path.join(PRO_VAULT_ROOT, wsFolder);
    fs.mkdirSync(targetDir, { recursive: true });
    cb(null, targetDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '');
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  }
});

export const proUpload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!allowedMimeTypes.has(file.mimetype)) {
      return cb(new AppError('Unsupported file type. Allowed: PDF, Images, CSV, XLSX, DOCX, TXT', 400, 'INVALID_FILE_TYPE'));
    }
    cb(null, true);
  }
});

export function buildStorageKey(file, workspaceId = 'onboarding') {
  const wsFolder = workspaceId.replace(/[^a-zA-Z0-9_-]/g, '');
  return path.posix.join(wsFolder, path.basename(file.filename));
}

export function resolveVaultPath(storageKey) {
  if (!storageKey) return null;
  const resolved = path.resolve(PRO_VAULT_ROOT, storageKey);
  if (!resolved.startsWith(PRO_VAULT_ROOT + path.sep)) {
    throw new AppError('Invalid storage path', 403, 'INVALID_PATH');
  }
  return resolved;
}
