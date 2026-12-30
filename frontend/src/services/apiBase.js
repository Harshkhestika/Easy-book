/**
 * Normalizes VITE_API_URL so requests always target `/api/v1` even when an
 * environment variable omits `/api/v1` or includes a trailing slash.
 */
export function normalizeApiBase(rawUrl) {
  const fallback = 'http://localhost:4002/api/v1';
  const cleaned = String(rawUrl || fallback).trim().replace(/\/+$/, '');
  if (!cleaned) return fallback;
  if (/\/api\/v1$/i.test(cleaned)) return cleaned;
  if (/\/api$/i.test(cleaned)) return `${cleaned}/v1`;
  return `${cleaned}/api/v1`;
}

export const API_BASE = normalizeApiBase(import.meta.env.VITE_API_URL);
