import axios from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4002/api/v1';

export function getTokens() {
  const accessToken = localStorage.getItem('eb_access') || sessionStorage.getItem('eb_access');
  const refreshToken = localStorage.getItem('eb_refresh') || sessionStorage.getItem('eb_refresh');
  const remember = Boolean(localStorage.getItem('eb_access'));
  return { accessToken, refreshToken, remember };
}

export function setTokens(accessToken, refreshToken, remember = true) {
  localStorage.removeItem('eb_access');
  localStorage.removeItem('eb_refresh');
  sessionStorage.removeItem('eb_access');
  sessionStorage.removeItem('eb_refresh');
  const storage = remember ? localStorage : sessionStorage;
  if (accessToken) storage.setItem('eb_access', accessToken);
  if (refreshToken) storage.setItem('eb_refresh', refreshToken);
}

export function clearTokens() {
  localStorage.removeItem('eb_access');
  localStorage.removeItem('eb_refresh');
  sessionStorage.removeItem('eb_access');
  sessionStorage.removeItem('eb_refresh');
}

export const api = axios.create({
  baseURL: API_BASE_URL
});

api.interceptors.request.use((config) => {
  const { accessToken } = getTokens();
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

let refreshPromise = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original?._retry && !original?.url?.includes('/auth/refresh')) {
      const { refreshToken, remember } = getTokens();
      if (!refreshToken) return Promise.reject(error);

      original._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = axios
            .post(`${API_BASE_URL}/auth/refresh`, { refreshToken })
            .finally(() => {
              refreshPromise = null;
            });
        }
        const { data } = await refreshPromise;
        setTokens(data.accessToken, data.refreshToken, remember);
        original.headers.Authorization = `Bearer ${data.accessToken}`;
        return api(original);
      } catch (refreshErr) {
        clearTokens();
        return Promise.reject(refreshErr);
      }
    }
    return Promise.reject(error);
  }
);

export async function fetchSystemHealth() {
  const { data } = await api.get('/health');
  return data;
}
