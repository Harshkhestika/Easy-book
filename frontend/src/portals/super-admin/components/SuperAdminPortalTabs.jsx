import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Briefcase, Globe, Layers, Receipt, Warehouse } from 'lucide-react';
import { useSuperAdminAuth } from '../context/SuperAdminAuthContext.jsx';

export const PORTAL_META = {
  ALL: { key: 'ALL', label: 'All Portals', short: 'All', icon: Layers, color: 'bg-slate-900 text-white' },
  CA_AUDIT: { key: 'CA_AUDIT', label: 'CA Audit Portal', short: 'CA Audit', icon: Briefcase, color: 'bg-indigo-600 text-white' },
  WAREHOUSE_ERP: { key: 'WAREHOUSE_ERP', label: 'Warehouse ERP', short: 'Warehouse ERP', icon: Warehouse, color: 'bg-amber-600 text-white' },
  BILLNITI: { key: 'BILLNITI', label: 'BillNiti Quick Billing', short: 'BillNiti', icon: Receipt, color: 'bg-emerald-600 text-white' },
  PUBLIC_WEBSITE: { key: 'PUBLIC_WEBSITE', label: 'Public Website & Marketing', short: 'Public Website', icon: Globe, color: 'bg-cyan-600 text-white' }
};

export const FOUR_PORTALS = ['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE'];

export function fmtInr(val) {
  return `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtStorageMb(mb) {
  const n = Number(mb || 0);
  if (n >= 1024) return `${(n / 1024).toFixed(2)} GB`;
  return `${n.toFixed(2)} MB`;
}

export function hasSaUiPerm(saAdmin, feature, action = 'view') {
  if (!saAdmin) return false;
  if (saAdmin.accountType !== 'EMPLOYEE' || saAdmin.role === 'SUPER_ADMIN') return true;
  if (Array.isArray(saAdmin.permissions) && saAdmin.permissions.includes('*')) return true;
  const featObj = saAdmin.permissionsMatrix?.[feature] || (feature === 'Reports' ? saAdmin.permissionsMatrix?.Activity : null);
  return Boolean(featObj?.[action]);
}

export function hasPortalUiAccess(saAdmin, portalKey) {
  if (!saAdmin) return false;
  if (saAdmin.accountType !== 'EMPLOYEE' || saAdmin.role === 'SUPER_ADMIN') return true;
  if (!portalKey || portalKey === 'ALL') return (saAdmin.assignedPortals?.length || 0) > 0;
  return Array.isArray(saAdmin.assignedPortals) && saAdmin.assignedPortals.includes(portalKey);
}

export function isPortalUiReadOnly(saAdmin, portalKey) {
  if (!saAdmin || saAdmin.accountType !== 'EMPLOYEE') return false;
  return Boolean(saAdmin.activePortalMap?.[portalKey]?.readOnly);
}

export function PortalSwitcherBar({ basePath, activePortal = 'CA_AUDIT', includeAll = false, onSelect }) {
  const navigate = useNavigate();
  const { saAdmin } = useSuperAdminAuth();
  const isEmployee = saAdmin?.accountType === 'EMPLOYEE';
  const permittedPortals = isEmployee
    ? FOUR_PORTALS.filter((pk) => hasPortalUiAccess(saAdmin, pk))
    : FOUR_PORTALS;
  const showAll = includeAll && (!isEmployee || permittedPortals.length > 1);
  const keys = showAll ? ['ALL', ...permittedPortals] : permittedPortals;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm">
      {keys.map((pk) => {
        const meta = PORTAL_META[pk];
        const Icon = meta.icon;
        const active = activePortal === pk;
        return (
          <button
            key={pk}
            type="button"
            onClick={() => {
              if (onSelect) onSelect(pk);
              else if (basePath) navigate(pk === 'ALL' ? basePath : `${basePath}/${pk}`);
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              active
                ? 'bg-[#101827] text-white shadow-sm'
                : 'text-[#475569] hover:bg-slate-100'
            }`}
          >
            <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#12B8A6]' : 'text-slate-500'}`} />
            <span>{meta.label}</span>
          </button>
        );
      })}
    </div>
  );
}
