import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4002/api/v1';

// Completely separate storage keys from Business ERP (eb_access_token)
export const PRO_TOKEN_KEY = 'eb_pro_access_token';
export const PRO_REFRESH_KEY = 'eb_pro_refresh_token';
export const PRO_USER_KEY = 'eb_pro_user';
export const PRO_WORKSPACE_KEY = 'eb_pro_workspace';

export const PORTAL_TOKEN_KEY = 'eb_client_portal_token';
export const PORTAL_USER_KEY = 'eb_client_portal_user';

export const proApi = axios.create({
  baseURL: `${API_BASE}/pro`
});

proApi.interceptors.request.use((config) => {
  const token = localStorage.getItem(PRO_TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshingPromise = null;

proApi.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original?._retry && !original?.url?.includes('/auth/login') && !original?.url?.includes('/auth/refresh')) {
      const refreshToken = localStorage.getItem(PRO_REFRESH_KEY);
      if (refreshToken) {
        original._retry = true;
        try {
          refreshingPromise = refreshingPromise || axios.post(`${API_BASE}/pro/auth/refresh`, { refreshToken });
          const { data } = await refreshingPromise;
          refreshingPromise = null;
          localStorage.setItem(PRO_TOKEN_KEY, data.accessToken);
          if (data.refreshToken) localStorage.setItem(PRO_REFRESH_KEY, data.refreshToken);
          original.headers.Authorization = `Bearer ${data.accessToken}`;
          return proApi(original);
        } catch {
          refreshingPromise = null;
          localStorage.removeItem(PRO_TOKEN_KEY);
          localStorage.removeItem(PRO_REFRESH_KEY);
          localStorage.removeItem(PRO_USER_KEY);
          localStorage.removeItem(PRO_WORKSPACE_KEY);
        }
      }
    }
    return Promise.reject(error);
  }
);

export const portalApi = axios.create({
  baseURL: `${API_BASE}/client-portal`
});

portalApi.interceptors.request.use((config) => {
  const token = localStorage.getItem(PORTAL_TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getProLogoUrl(workspaceId) {
  const token = localStorage.getItem(PRO_TOKEN_KEY);
  if (!workspaceId || !token) return null;
  return `${API_BASE}/pro/workspace/logo?t=${encodeURIComponent(token)}&w=${encodeURIComponent(workspaceId)}`;
}

export async function downloadProFile(path, filename) {
  try {
    const res = await proApi.get(path, { responseType: 'blob' });
    const contentType = res.headers?.['content-type'] || res.data?.type || '';
    if (contentType.includes('application/json') && res.data instanceof Blob) {
      const text = await res.data.text();
      let msg = 'Download failed';
      try {
        const parsed = JSON.parse(text);
        msg = parsed?.error?.message || parsed?.message || msg;
      } catch { /* ignore */ }
      throw new Error(msg);
    }
    const blobUrl = window.URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => window.URL.revokeObjectURL(blobUrl), 2500);
  } catch (err) {
    if (err.response?.data instanceof Blob) {
      try {
        const text = await err.response.data.text();
        const parsed = JSON.parse(text);
        const msg = parsed?.error?.message || parsed?.message;
        if (msg) throw new Error(msg);
      } catch (e) {
        if (e.message && !e.message.includes('JSON')) throw e;
      }
    }
    throw new Error(err.response?.data?.error?.message || err.message || 'Download failed');
  }
}

export async function fetchProBlobUrl(path) {
  const res = await proApi.get(path, { responseType: 'blob' });
  return { url: window.URL.createObjectURL(res.data), mime: res.data.type };
}

export async function downloadPortalFile(path, filename) {
  const res = await portalApi.get(path, { responseType: 'blob' });
  const blobUrl = window.URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1500);
}
