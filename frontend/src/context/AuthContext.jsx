import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, clearTokens, getTokens, setTokens } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [company, setCompany] = useState(null);
  const [branches, setBranches] = useState([]);
  const [allPermissions, setAllPermissions] = useState([]);
  const [authReady, setAuthReady] = useState(() => !getTokens().accessToken);

  const hydrateMe = useCallback(async () => {
    const { accessToken } = getTokens();
    if (!accessToken) {
      setAuthReady(true);
      return null;
    }
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
      setCompany(data.company);
      setBranches(data.branches || []);
      setAllPermissions(data.allPermissions || []);
      return data;
    } catch {
      clearTokens();
      setUser(null);
      setCompany(null);
      setBranches([]);
      return null;
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    hydrateMe();
  }, [hydrateMe]);

  const loginEmployee = async ({ uid, password, rememberMe = true }) => {
    const { data } = await api.post('/auth/employee-login', { uid, password });
    setTokens(data.accessToken, data.refreshToken, rememberMe);
    if (rememberMe) {
      localStorage.setItem('eb_remember_uid', uid.toUpperCase());
    } else {
      localStorage.removeItem('eb_remember_uid');
    }
    setUser(data.user);
    setCompany(data.company);
    setBranches(data.assignedBranch ? [data.assignedBranch] : []);
    return data;
  };

  const loginOwner = async ({ identifier, password, rememberMe = true }) => {
    const { data } = await api.post('/auth/owner-login', { identifier, password });
    setTokens(data.accessToken, data.refreshToken, rememberMe);
    setUser(data.user);
    setCompany(data.company);
    setBranches(data.branches || []);
    await hydrateMe();
    return data;
  };

  const registerOwner = async (payload) => {
    const { data } = await api.post('/auth/owner-register', payload);
    setTokens(data.accessToken, data.refreshToken, true);
    setUser(data.user);
    setCompany(data.company);
    setBranches(data.branches || []);
    return data;
  };

  const createFirstBranch = async (payload) => {
    const { data } = await api.post('/auth/owner-first-branch', payload);
    await hydrateMe();
    return data;
  };

  const registerEmployee = async (payload) => {
    const { data } = await api.post('/auth/employee-register', payload);
    return data;
  };

  const logout = async () => {
    const { refreshToken } = getTokens();
    try {
      if (getTokens().accessToken) {
        await api.post('/auth/logout', { refreshToken });
      }
    } catch {
      // ignore logout network errors
    }
    clearTokens();
    setUser(null);
    setCompany(null);
    setBranches([]);
    setAllPermissions([]);
  };

  const hasPermission = useCallback(
    (key) => {
      if (!user) return false;
      if (user.userType === 'OWNER') return true;
      return Array.isArray(user.permissions) && user.permissions.includes(key);
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        company,
        branches,
        allPermissions,
        authReady,
        hasPermission,
        hydrateMe,
        loginEmployee,
        loginOwner,
        registerOwner,
        createFirstBranch,
        registerEmployee,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
