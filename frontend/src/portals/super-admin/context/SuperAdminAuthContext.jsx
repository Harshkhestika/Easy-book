import React, { createContext, useContext, useEffect, useState } from 'react';
import { SA_PROFILE_KEY, SA_REFRESH_KEY, SA_TOKEN_KEY, saApi } from '../services/superAdminApi.js';

const SuperAdminAuthContext = createContext(null);

export function SuperAdminAuthProvider({ children }) {
  const [saAdmin, setSaAdmin] = useState(() => {
    try {
      const raw = localStorage.getItem(SA_PROFILE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem(SA_TOKEN_KEY)));

  const refreshMe = async () => {
    const token = localStorage.getItem(SA_TOKEN_KEY);
    if (!token) {
      setLoading(false);
      return null;
    }
    try {
      const { data } = await saApi.get('/auth/me');
      setSaAdmin(data.admin);
      localStorage.setItem(SA_PROFILE_KEY, JSON.stringify(data.admin));
      return data.admin;
    } catch {
      localStorage.removeItem(SA_TOKEN_KEY);
      localStorage.removeItem(SA_REFRESH_KEY);
      localStorage.removeItem(SA_PROFILE_KEY);
      setSaAdmin(null);
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { refreshMe(); }, []);

  const loginSa = async (identifier, password) => {
    const { data } = await saApi.post('/auth/login', { identifier, password });
    localStorage.setItem(SA_TOKEN_KEY, data.accessToken);
    localStorage.setItem(SA_REFRESH_KEY, data.refreshToken);
    localStorage.setItem(SA_PROFILE_KEY, JSON.stringify(data.admin));
    setSaAdmin(data.admin);
    return data.admin;
  };

  const logoutSa = async (allDevices = false) => {
    try {
      const refreshToken = localStorage.getItem(SA_REFRESH_KEY);
      await saApi.post('/auth/logout', { refreshToken, allDevices });
    } catch {
      // clear locally regardless
    } finally {
      localStorage.removeItem(SA_TOKEN_KEY);
      localStorage.removeItem(SA_REFRESH_KEY);
      localStorage.removeItem(SA_PROFILE_KEY);
      setSaAdmin(null);
    }
  };

  return (
    <SuperAdminAuthContext.Provider value={{ saAdmin, loading, loginSa, logoutSa, refreshMe }}>
      {children}
    </SuperAdminAuthContext.Provider>
  );
}

export function useSuperAdminAuth() {
  return useContext(SuperAdminAuthContext);
}
