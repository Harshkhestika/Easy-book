import axios from 'axios';

export const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4002/api/v1';

export const QB_TOKEN_KEY = 'eb_qb_access_token';
export const QB_REFRESH_KEY = 'eb_qb_refresh_token';
export const QB_PROFILE_KEY = 'eb_qb_profile';
export const QB_BUSINESS_ID_KEY = 'eb_qb_active_business_id';

export const qbApi = axios.create({
  baseURL: `${API_BASE}/quick-billing`
});

qbApi.interceptors.request.use((config) => {
  const token = localStorage.getItem(QB_TOKEN_KEY);
  const bizId = localStorage.getItem(QB_BUSINESS_ID_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (bizId) config.headers['x-qb-business-id'] = bizId;
  return config;
});

let refreshingPromise = null;

qbApi.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original?._retry && !original?.url?.includes('/auth/login') && !original?.url?.includes('/auth/refresh')) {
      const refreshToken = localStorage.getItem(QB_REFRESH_KEY);
      if (refreshToken) {
        original._retry = true;
        try {
          refreshingPromise = refreshingPromise || axios.post(`${API_BASE}/quick-billing/auth/refresh`, { refreshToken });
          const { data } = await refreshingPromise;
          refreshingPromise = null;
          localStorage.setItem(QB_TOKEN_KEY, data.accessToken);
          if (data.refreshToken) localStorage.setItem(QB_REFRESH_KEY, data.refreshToken);
          original.headers.Authorization = `Bearer ${data.accessToken}`;
          return qbApi(original);
        } catch {
          refreshingPromise = null;
          localStorage.removeItem(QB_TOKEN_KEY);
          localStorage.removeItem(QB_REFRESH_KEY);
          localStorage.removeItem(QB_PROFILE_KEY);
        }
      }
    }
    return Promise.reject(error);
  }
);

export function getQbAssetUrl(businessId, kind = 'logo', cacheBust = '') {
  const token = localStorage.getItem(QB_TOKEN_KEY);
  if (!businessId || !token) return null;
  // Note: browser <img> tags don't send Authorization header; we fetch via blob or attach token cleanly below
  return { businessId, kind, cacheBust };
}

export async function fetchQbAssetBlobUrl(businessId, kind = 'logo') {
  const res = await qbApi.get(`/businesses/${businessId}/assets/${kind}`, { responseType: 'blob' });
  return window.URL.createObjectURL(res.data);
}

export async function downloadQbFile(path, filename) {
  try {
    const res = await qbApi.get(path, { responseType: 'blob' });
    const ct = res.headers?.['content-type'] || res.data?.type || '';
    if (ct.includes('application/json') && res.data instanceof Blob) {
      const txt = await res.data.text();
      const parsed = JSON.parse(txt);
      throw new Error(parsed?.error?.message || 'Download failed');
    }
    const url = window.URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => window.URL.revokeObjectURL(url), 2500);
  } catch (err) {
    if (err.response?.data instanceof Blob) {
      try {
        const parsed = JSON.parse(await err.response.data.text());
        if (parsed?.error?.message) throw new Error(parsed.error.message);
      } catch (e) {
        if (e.message && !e.message.includes('JSON')) throw e;
      }
    }
    throw new Error(err.response?.data?.error?.message || err.message || 'Download failed');
  }
}

export async function downloadQbPostFile(path, payload, filename) {
  try {
    const res = await qbApi.post(path, payload, { responseType: 'blob' });
    const ct = res.headers?.['content-type'] || res.data?.type || '';
    if (ct.includes('application/json') && res.data instanceof Blob) {
      const parsed = JSON.parse(await res.data.text());
      throw new Error(parsed?.error?.message || 'Download failed');
    }
    const url = window.URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => window.URL.revokeObjectURL(url), 2500);
  } catch (err) {
    if (err.response?.data instanceof Blob) {
      try {
        const parsed = JSON.parse(await err.response.data.text());
        if (parsed?.error?.message) throw new Error(parsed.error.message);
      } catch (e) {
        if (e.message && !e.message.includes('JSON')) throw e;
      }
    }
    throw new Error(err.response?.data?.error?.message || err.message || 'Download failed');
  }
}

export async function printQbPdf(path) {
  const res = await qbApi.get(path, { responseType: 'blob' });
  const blobUrl = window.URL.createObjectURL(res.data);
  const win = window.open(blobUrl, '_blank');
  if (win) {
    setTimeout(() => {
      try { win.print(); } catch { /* user can click print in browser viewer */ }
    }, 600);
  }
  setTimeout(() => window.URL.revokeObjectURL(blobUrl), 30000);
}
