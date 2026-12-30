import crypto from 'crypto';
import { env } from '../config/env.js';

const KEY = crypto
  .createHash('sha256')
  .update(process.env.PRO_ENCRYPTION_KEY || `${env.jwtAccessSecret}:easybooks-pro-vault`)
  .digest();

export function hashProToken(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

export function encryptSensitive(plainText) {
  if (plainText === null || plainText === undefined || String(plainText).trim() === '') return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText).trim(), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSensitive(cipherText) {
  if (!cipherText || typeof cipherText !== 'string' || !cipherText.includes(':')) return cipherText || null;
  try {
    const [ivHex, tagHex, dataHex] = cipherText.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final()
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function maskIdentifier(value) {
  if (!value) return null;
  const clean = String(value).trim();
  if (clean.length <= 4) return '****';
  return `${clean.slice(0, 2)}${'*'.repeat(Math.max(2, clean.length - 4))}${clean.slice(-2)}`;
}
