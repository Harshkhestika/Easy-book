import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  PRO_REFRESH_KEY,
  PRO_TOKEN_KEY,
  PRO_USER_KEY,
  PRO_WORKSPACE_KEY,
  proApi
} from '../services/proApi.js';

const ProAuthContext = createContext(null);

export function ProAuthProvider({ children }) {
  const [proUser, setProUser] = useState(() => {
    try {
      const raw = localStorage.getItem(PRO_USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [workspace, setWorkspace] = useState(() => {
    try {
      const raw = localStorage.getItem(PRO_WORKSPACE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(PRO_TOKEN_KEY)));

  const persistSession = useCallback((payload) => {
    if (payload.accessToken) localStorage.setItem(PRO_TOKEN_KEY, payload.accessToken);
    if (payload.refreshToken) localStorage.setItem(PRO_REFRESH_KEY, payload.refreshToken);
    if (payload.user) {
      localStorage.setItem(PRO_USER_KEY, JSON.stringify(payload.user));
      setProUser(payload.user);
    }
    if (payload.workspace) {
      localStorage.setItem(PRO_WORKSPACE_KEY, JSON.stringify(payload.workspace));
      setWorkspace(payload.workspace);
    }
  }, []);

  const clearProSession = useCallback(() => {
    localStorage.removeItem(PRO_TOKEN_KEY);
    localStorage.removeItem(PRO_REFRESH_KEY);
    localStorage.removeItem(PRO_USER_KEY);
    localStorage.removeItem(PRO_WORKSPACE_KEY);
    setProUser(null);
    setWorkspace(null);
  }, []);

  const refreshMe = useCallback(async () => {
    const token = localStorage.getItem(PRO_TOKEN_KEY);
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const { data } = await proApi.get('/auth/me');
      persistSession({ user: data.user, workspace: data.workspace });
    } catch {
      clearProSession();
    } finally {
      setLoading(false);
    }
  }, [clearProSession, persistSession]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const logoutPro = useCallback(async (allDevices = false) => {
    try {
      if (allDevices) {
        await proApi.post('/auth/logout-all');
      } else {
        await proApi.post('/auth/logout', { refreshToken: localStorage.getItem(PRO_REFRESH_KEY) });
      }
    } catch {
      // Ignore network errors during logout cleanup
    }
    clearProSession();
  }, [clearProSession]);

  const hasProPerm = useCallback(
    (...keys) => {
      if (!proUser) return false;
      if (proUser.isOwner) return true;
      const perms = proUser.permissions || [];
      return keys.some((k) => perms.includes(k));
    },
    [proUser]
  );

  return (
    <ProAuthContext.Provider
      value={{
        proUser,
        workspace,
        loading,
        persistSession,
        clearProSession,
        refreshMe,
        logoutPro,
        hasProPerm
      }}
    >
      {children}
    </ProAuthContext.Provider>
  );
}

export function useProAuth() {
  return useContext(ProAuthContext);
}
