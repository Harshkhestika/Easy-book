import axios from 'axios';

export const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4002/api/v1';

export const SA_TOKEN_KEY = 'bm_sa_access_token';
export const SA_REFRESH_KEY = 'bm_sa_refresh_token';
export const SA_PROFILE_KEY = 'bm_sa_profile';

export const saApi = axios.create({
  baseURL: `${API_BASE}/super-admin`
});

saApi.interceptors.request.use((config) => {
  const token = localStorage.getItem(SA_TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refreshingPromise = null;

saApi.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original?._retry && !original?.url?.includes('/auth/login') && !original?.url?.includes('/auth/refresh')) {
      const refreshToken = localStorage.getItem(SA_REFRESH_KEY);
      if (refreshToken) {
        original._retry = true;
        try {
          refreshingPromise = refreshingPromise || axios.post(`${API_BASE}/super-admin/auth/refresh`, { refreshToken });
          const { data } = await refreshingPromise;
          refreshingPromise = null;
          localStorage.setItem(SA_TOKEN_KEY, data.accessToken);
          if (data.refreshToken) localStorage.setItem(SA_REFRESH_KEY, data.refreshToken);
          if (data.admin) localStorage.setItem(SA_PROFILE_KEY, JSON.stringify(data.admin));
          original.headers.Authorization = `Bearer ${data.accessToken}`;
          return saApi(original);
        } catch {
          refreshingPromise = null;
          localStorage.removeItem(SA_TOKEN_KEY);
          localStorage.removeItem(SA_REFRESH_KEY);
          localStorage.removeItem(SA_PROFILE_KEY);
        }
      }
    }
    return Promise.reject(error);
  }
);

export async function downloadSaFile(path, filename) {
  const res = await saApi.get(path, { responseType: 'blob' });
  const url = window.URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => window.URL.revokeObjectURL(url), 2500);
}

export async function fetchSaPreviewBlobUrl(path) {
  const res = await saApi.get(path, { responseType: 'blob' });
  return window.URL.createObjectURL(res.data);
}
