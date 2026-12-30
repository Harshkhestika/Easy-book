import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  QB_BUSINESS_ID_KEY,
  QB_PROFILE_KEY,
  QB_REFRESH_KEY,
  QB_TOKEN_KEY,
  qbApi
} from '../services/quickBillingApi.js';

const QuickBillingContext = createContext(null);

export function QuickBillingProvider({ children }) {
  const [qbProfile, setQbProfile] = useState(() => {
    try {
      const raw = localStorage.getItem(QB_PROFILE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [businesses, setBusinesses] = useState([]);
  const [activeBusinessId, setActiveBusinessId] = useState(() => localStorage.getItem(QB_BUSINESS_ID_KEY) || '');
  const [meta, setMeta] = useState({ states: [], units: [], gstRates: [0, 5, 12, 18, 28], businessTypes: [], gstStatuses: [] });
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(QB_TOKEN_KEY)));

  const switchBusiness = useCallback((bizId) => {
    if (bizId) {
      localStorage.setItem(QB_BUSINESS_ID_KEY, bizId);
      setActiveBusinessId(bizId);
    } else {
      localStorage.removeItem(QB_BUSINESS_ID_KEY);
      setActiveBusinessId('');
    }
  }, []);

  const persistQbSession = useCallback((payload) => {
    if (payload.accessToken) localStorage.setItem(QB_TOKEN_KEY, payload.accessToken);
    if (payload.refreshToken) localStorage.setItem(QB_REFRESH_KEY, payload.refreshToken);
    if (payload.profile) {
      localStorage.setItem(QB_PROFILE_KEY, JSON.stringify(payload.profile));
      setQbProfile(payload.profile);
    }
    if (Array.isArray(payload.businesses)) {
      setBusinesses(payload.businesses);
      const savedId = localStorage.getItem(QB_BUSINESS_ID_KEY);
      const stillValid = payload.businesses.find((b) => b.id === savedId);
      if (stillValid) {
        setActiveBusinessId(stillValid.id);
      } else if (payload.businesses[0]) {
        localStorage.setItem(QB_BUSINESS_ID_KEY, payload.businesses[0].id);
        setActiveBusinessId(payload.businesses[0].id);
      } else {
        localStorage.removeItem(QB_BUSINESS_ID_KEY);
        setActiveBusinessId('');
      }
    }
  }, []);

  const clearQbSession = useCallback(() => {
    localStorage.removeItem(QB_TOKEN_KEY);
    localStorage.removeItem(QB_REFRESH_KEY);
    localStorage.removeItem(QB_PROFILE_KEY);
    localStorage.removeItem(QB_BUSINESS_ID_KEY);
    setQbProfile(null);
    setBusinesses([]);
    setActiveBusinessId('');
  }, []);

  const refreshQbProfile = useCallback(async () => {
    const token = localStorage.getItem(QB_TOKEN_KEY);
    if (!token) {
      setLoading(false);
      return null;
    }
    try {
      const { data } = await qbApi.get('/auth/me');
      persistQbSession({ profile: data.profile, businesses: data.businesses });
      return data;
    } catch {
      clearQbSession();
      return null;
    } finally {
      setLoading(false);
    }
  }, [clearQbSession, persistQbSession]);

  useEffect(() => {
    qbApi.get('/meta').then((r) => setMeta(r.data)).catch(() => {});
    refreshQbProfile();
  }, [refreshQbProfile]);

  const ssoFromExistingPortal = useCallback(async () => {
    const portalToken = localStorage.getItem('eb_access_token') || localStorage.getItem('eb_pro_access_token');
    if (!portalToken) return null;
    const { data } = await qbApi.post('/auth/sso-exchange', { portalToken });
    persistQbSession(data);
    return data;
  }, [persistQbSession]);

  const logoutQb = useCallback(async (allDevices = false) => {
    try {
      if (allDevices) await qbApi.post('/auth/logout-all');
      else await qbApi.post('/auth/logout', { refreshToken: localStorage.getItem(QB_REFRESH_KEY) });
    } catch { /* ignore */ }
    clearQbSession();
  }, [clearQbSession]);

  const activeBusiness = businesses.find((b) => b.id === activeBusinessId) || businesses[0] || null;

  return (
    <QuickBillingContext.Provider
      value={{
        qbProfile,
        businesses,
        activeBusiness,
        activeBusinessId: activeBusiness?.id || '',
        meta,
        loading,
        switchBusiness,
        persistQbSession,
        clearQbSession,
        refreshQbProfile,
        ssoFromExistingPortal,
        logoutQb
      }}
    >
      {children}
    </QuickBillingContext.Provider>
  );
}

export function useQuickBilling() {
  return useContext(QuickBillingContext);
}
