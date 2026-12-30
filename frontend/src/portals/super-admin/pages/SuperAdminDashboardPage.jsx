import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';
import {
  AlertTriangle, Award, Briefcase, Building2, Calendar, CheckCircle2, CreditCard,
  FileCheck2, Globe, HardDrive, IndianRupee, Layers, Receipt, Store,
  UserCheck, Users, Warehouse, XCircle
} from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { fmtInr, hasPortalUiAccess, hasSaUiPerm, PORTAL_META } from '../components/SuperAdminPortalTabs.jsx';
import { useSuperAdminAuth } from '../context/SuperAdminAuthContext.jsx';
import { saApi } from '../services/superAdminApi.js';

const COLORS = ['#101827', '#12B8A6', '#D6B46A', '#64748B'];

function fmtBytes(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

const DATE_PRESETS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: 'Last 7 Days' },
  { key: '30d', label: 'Last 30 Days' },
  { key: 'month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'fy', label: 'This FY' },
  { key: 'custom', label: 'Custom Range' }
];

export default function SuperAdminDashboardPage() {
  const { saAdmin } = useSuperAdminAuth();
  const isEmployee = saAdmin?.accountType === 'EMPLOYEE';
  const assignedPortals = saAdmin?.assignedPortals || [];
  const [range, setRange] = useState('30d');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    saApi.get('/dashboard', { params: { range, fromDate, toDate } })
      .then((r) => setData(r.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (range !== 'custom' || (fromDate && toDate)) load();
  }, [range, fromDate, toDate]);

  const k = data?.kpis || {};
  const pc = data?.portalCards || {};
  const charts = data?.charts || {};

  const allKpiCards = [
    { label: 'Total Registered Users', value: k.totalRegisteredUsers ?? 0, icon: Users, to: '/super-admin/users', feature: 'Users' },
    { label: 'Total Active Users', value: k.totalActiveUsers ?? 0, icon: UserCheck, to: '/super-admin/users', accent: 'text-emerald-700', feature: 'Users' },
    { label: 'Total Businesses', value: k.totalBusinesses ?? 0, icon: Building2, to: '/super-admin/businesses', feature: 'Users' },
    { label: 'Super Employees', value: k.totalEmployees ?? 0, icon: Briefcase, to: '/super-admin/sa-employees/ALL', feature: 'Employees' },
    { label: 'Assigned Portals', value: isEmployee ? `${assignedPortals.length} / ${k.totalPortals ?? 4}` : `${k.activePortals ?? 0} / ${k.totalPortals ?? 4}`, icon: Layers, to: '/super-admin/control/CA_AUDIT', feature: 'Control' },
    { label: 'Verified Revenue', value: fmtInr(k.totalRevenue), icon: IndianRupee, to: '/super-admin/revenue/BILLNITI', accent: 'text-emerald-700', feature: 'Revenue', portalKey: 'BILLNITI' },
    { label: 'Monthly Revenue', value: fmtInr(k.monthlyRevenue), icon: CreditCard, to: '/super-admin/revenue/CA_AUDIT', accent: 'text-[#0F766E]', feature: 'Revenue', portalKey: 'CA_AUDIT' },
    { label: 'Total Subscriptions', value: k.totalSubscriptions ?? 0, icon: Award, to: '/super-admin/subscriptions', feature: 'Offers' },
    { label: 'Active Premium', value: k.activePremiumAccounts ?? 0, icon: CheckCircle2, to: '/super-admin/subscriptions', accent: 'text-emerald-700', feature: 'Offers' },
    { label: 'Free Accounts', value: k.freeAccounts ?? 0, icon: Store, to: '/super-admin/subscriptions', feature: 'Offers' },
    { label: 'Trial Accounts', value: k.trialAccounts ?? 0, icon: Calendar, to: '/super-admin/subscriptions', accent: 'text-amber-700', feature: 'Offers' },
    { label: 'Expired Accounts', value: k.expiredAccounts ?? 0, icon: XCircle, to: '/super-admin/subscriptions', accent: 'text-rose-700', feature: 'Offers' },
    { label: 'Physical Storage Used', value: fmtBytes(k.totalStorageBytes), icon: HardDrive, to: '/super-admin/storage-governance/ALL', feature: 'Storage' },
    { label: 'Available Storage Quota', value: `${k.totalAvailableStorageMb ?? 0} MB`, icon: HardDrive, to: '/super-admin/storage-governance/ALL', feature: 'Storage' },
    { label: 'Generated Invoices', value: k.totalGeneratedBills ?? 0, icon: Receipt, to: '/super-admin/database-portal/BILLNITI', feature: 'Database', portalKey: 'BILLNITI' },
    { label: 'CA Audit Clients', value: k.totalCaClients ?? 0, icon: FileCheck2, to: '/super-admin/database-portal/CA_AUDIT', feature: 'Database', portalKey: 'CA_AUDIT' },
    { label: 'Warehouse Branches', value: k.totalWarehouseBranches ?? 0, icon: Warehouse, to: '/super-admin/database-portal/WAREHOUSE_ERP', feature: 'Database', portalKey: 'WAREHOUSE_ERP' },
    { label: 'Suspended / Pending', value: `${k.suspendedAccounts ?? 0} / ${k.pendingApprovals ?? 0}`, icon: AlertTriangle, to: '/super-admin/users', accent: 'text-amber-700', feature: 'Users' }
  ];

  const kpiCards = allKpiCards.filter((c) => {
    if (!isEmployee) return true;
    if (c.feature && !hasSaUiPerm(saAdmin, c.feature, 'view')) return false;
    if (c.portalKey && !hasPortalUiAccess(saAdmin, c.portalKey)) return false;
    return true;
  });

  return (
    <SuperAdminLayout
      title="Platform Executive Command Center"
      subtitle="Live PostgreSQL telemetry across CA Audit, Warehouse ERP, BillNiti & Public Website"
      breadcrumb={['Dashboard']}
      actions={
        <div className="flex flex-wrap items-center gap-1 text-[11px]">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setRange(p.key)}
              className={`px-2 py-1.5 rounded-xl font-bold border transition ${
                range === p.key ? 'bg-[#101827] text-white border-[#101827]' : 'bg-white text-[#475569] border-slate-200 hover:bg-slate-50'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      }
    >
      {range === 'custom' && (
        <div className="mb-4 bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold">Custom Period:</span>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-8 px-2.5 rounded-lg border border-slate-300" />
          <span>to</span>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-8 px-2.5 rounded-lg border border-slate-300" />
          <button type="button" onClick={load} className="px-3 h-8 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Apply</button>
        </div>
      )}

      {/* Super Employee Scope Banner */}
      {isEmployee && (
        <div className="mb-5 bg-[#101827] text-white rounded-2xl p-4 border border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#12B8A6]">
              {assignedPortals.length > 1 ? 'Unified Multi-Portal Super Employee Workspace' : 'Focused Single-Portal Super Employee Workspace'}
            </div>
            <div className="text-slate-300 mt-0.5">
              Logged in as <b>{saAdmin.fullName}</b> ({saAdmin.uid}) • Role: <b>{saAdmin.role}</b>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {assignedPortals.length === 0 ? (
              <span className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-200 font-bold">No Active Portal Access</span>
            ) : (
              assignedPortals.map((pk) => {
                const grant = saAdmin?.activePortalMap?.[pk];
                return (
                  <span key={pk} className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 font-bold inline-flex items-center gap-1.5">
                    <span>{PORTAL_META[pk]?.label || pk}</span>
                    {grant?.readOnly && <span className="px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-200 text-[10px]">READ-ONLY</span>}
                    {grant?.accessType === 'TEMPORARY' && grant?.validUntil && (
                      <span className="px-1.5 py-0.2 rounded bg-cyan-400/20 text-cyan-200 text-[10px]">
                        EXP {new Date(grant.validUntil).toLocaleDateString()}
                      </span>
                    )}
                  </span>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 1. Main Overview KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        {kpiCards.map((c) => {
          const Icon = c.icon;
          return (
            <Link
              key={c.label}
              to={c.to}
              className="bg-white rounded-2xl border border-slate-200/90 p-3.5 hover:border-[#12B8A6] hover:shadow-md transition flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">{c.label}</span>
                <Icon className="w-3.5 h-3.5 text-[#12B8A6] shrink-0" />
              </div>
              <div className={`text-lg font-extrabold mt-2 ${c.accent || 'text-[#101827]'}`}>
                {loading ? '—' : c.value}
              </div>
            </Link>
          );
        })}
      </div>

      {/* 2. Portal-Wise Overview Cards (filtered for Super Employees to assigned portals only) */}
      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        {hasPortalUiAccess(saAdmin, 'CA_AUDIT') && (
        <Link to="/super-admin/database-portal/CA_AUDIT" className="bg-[#101827] text-white rounded-2xl p-5 border border-white/10 hover:border-[#12B8A6] transition">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#12B8A6]">CA Audit Portal</span>
            <Briefcase className="w-4 h-4 text-[#D6B46A]" />
          </div>
          <div className="grid grid-cols-2 gap-y-2 text-xs">
            <div><span className="text-slate-400">Workspaces:</span> <b>{pc.CA_AUDIT?.workspaces ?? 0}</b></div>
            <div><span className="text-slate-400">Employees:</span> <b>{pc.CA_AUDIT?.employees ?? 0}</b></div>
            <div><span className="text-slate-400">Clients:</span> <b>{pc.CA_AUDIT?.clients ?? 0}</b></div>
            <div><span className="text-slate-400">Active Audits:</span> <b>{pc.CA_AUDIT?.activeAudits ?? 0}</b></div>
            <div><span className="text-slate-400">Reports:</span> <b>{pc.CA_AUDIT?.completedReports ?? 0}</b></div>
            <div><span className="text-slate-400">Storage:</span> <b>{fmtBytes(pc.CA_AUDIT?.storageBytes)}</b></div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-white/10 flex justify-between text-xs">
            <span className="text-slate-400">Monthly Revenue</span>
            <span className="font-extrabold text-[#12B8A6]">{fmtInr(pc.CA_AUDIT?.monthlyRevenue)}</span>
          </div>
        </Link>
        )}

        {hasPortalUiAccess(saAdmin, 'WAREHOUSE_ERP') && (
        <Link to="/super-admin/database-portal/WAREHOUSE_ERP" className="bg-white rounded-2xl p-5 border border-slate-200 hover:border-[#12B8A6] transition">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#101827]">Warehouse ERP</span>
            <Warehouse className="w-4 h-4 text-amber-600" />
          </div>
          <div className="grid grid-cols-2 gap-y-2 text-xs">
            <div><span className="text-[#64748B]">Businesses:</span> <b>{pc.WAREHOUSE_ERP?.businesses ?? 0}</b></div>
            <div><span className="text-[#64748B]">Branches:</span> <b>{pc.WAREHOUSE_ERP?.branches ?? 0}</b></div>
            <div><span className="text-[#64748B]">Warehouses:</span> <b>{pc.WAREHOUSE_ERP?.warehouses ?? 0}</b></div>
            <div><span className="text-[#64748B]">Employees:</span> <b>{pc.WAREHOUSE_ERP?.employees ?? 0}</b></div>
            <div><span className="text-[#64748B]">Active Subs:</span> <b>{pc.WAREHOUSE_ERP?.activeSubscriptions ?? 0}</b></div>
            <div><span className="text-[#64748B]">Storage:</span> <b>{fmtBytes(pc.WAREHOUSE_ERP?.storageBytes)}</b></div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex justify-between text-xs">
            <span className="text-[#64748B]">Monthly Revenue</span>
            <span className="font-extrabold text-emerald-700">{fmtInr(pc.WAREHOUSE_ERP?.monthlyRevenue)}</span>
          </div>
        </Link>
        )}

        {hasPortalUiAccess(saAdmin, 'BILLNITI') && (
        <Link to="/super-admin/database-portal/BILLNITI" className="bg-white rounded-2xl p-5 border border-slate-200 hover:border-[#12B8A6] transition">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#101827]">BillNiti Quick Billing</span>
            <Receipt className="w-4 h-4 text-[#12B8A6]" />
          </div>
          <div className="grid grid-cols-2 gap-y-2 text-xs">
            <div><span className="text-[#64748B]">Businesses:</span> <b>{pc.BILLNITI?.businesses ?? 0}</b></div>
            <div><span className="text-[#64748B]">Bills:</span> <b>{pc.BILLNITI?.billsGenerated ?? 0}</b></div>
            <div><span className="text-[#64748B]">Customers:</span> <b>{pc.BILLNITI?.customers ?? 0}</b></div>
            <div><span className="text-[#64748B]">Active Users:</span> <b>{pc.BILLNITI?.activeUsers ?? 0}</b></div>
            <div><span className="text-[#64748B]">Premium:</span> <b>{pc.BILLNITI?.premiumUsers ?? 0}</b></div>
            <div><span className="text-[#64748B]">Storage:</span> <b>{fmtBytes(pc.BILLNITI?.storageBytes)}</b></div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex justify-between text-xs">
            <span className="text-[#64748B]">Monthly Revenue</span>
            <span className="font-extrabold text-emerald-700">{fmtInr(pc.BILLNITI?.monthlyRevenue)}</span>
          </div>
        </Link>
        )}

        {hasPortalUiAccess(saAdmin, 'PUBLIC_WEBSITE') && (
        <Link to="/super-admin/database-portal/PUBLIC_WEBSITE" className="bg-white rounded-2xl p-5 border border-slate-200 hover:border-[#12B8A6] transition">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#101827]">Public Website & Marketing</span>
            <Globe className="w-4 h-4 text-cyan-600" />
          </div>
          <div className="grid grid-cols-2 gap-y-2 text-xs">
            <div><span className="text-[#64748B]">Visitors:</span> <b>{pc.PUBLIC_WEBSITE?.visitors ?? 0}</b></div>
            <div><span className="text-[#64748B]">Unique:</span> <b>{pc.PUBLIC_WEBSITE?.uniqueVisitors ?? 0}</b></div>
            <div><span className="text-[#64748B]">Leads:</span> <b>{pc.PUBLIC_WEBSITE?.leadsGenerated ?? 0}</b></div>
            <div><span className="text-[#64748B]">Demos:</span> <b>{pc.PUBLIC_WEBSITE?.demoRequests ?? 0}</b></div>
            <div><span className="text-[#64748B]">Contacts:</span> <b>{pc.PUBLIC_WEBSITE?.contactSubmissions ?? 0}</b></div>
            <div><span className="text-[#64748B]">Campaigns:</span> <b>{pc.PUBLIC_WEBSITE?.activeCampaigns ?? 0}</b></div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex justify-between text-xs">
            <span className="text-[#64748B]">Website Assets</span>
            <span className="font-extrabold text-[#101827]">{fmtBytes(pc.PUBLIC_WEBSITE?.storageBytes)}</span>
          </div>
        </Link>
        )}
      </div>

      {/* 3. Eight Interactive Real-DB Charts */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-extrabold text-[#101827]">1. Portal-wise User Growth</h2>
            <Link to="/super-admin/users" className="text-[11px] font-bold text-[#0F766E] hover:underline">Open Users →</Link>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.userRegistrationGrowth || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="CAAudit" stroke="#101827" strokeWidth={2} />
                <Line type="monotone" dataKey="WarehouseERP" stroke="#D6B46A" strokeWidth={2} />
                <Line type="monotone" dataKey="BillNiti" stroke="#12B8A6" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-extrabold text-[#101827]">2. Verified Monthly Revenue by Portal</h2>
            <Link to="/super-admin/revenue/BILLNITI" className="text-[11px] font-bold text-[#0F766E] hover:underline">Revenue Report →</Link>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.revenueTimeline || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="CAAudit" stackId="r" fill="#101827" />
                <Bar dataKey="WarehouseERP" stackId="r" fill="#D6B46A" />
                <Bar dataKey="BillNiti" stackId="r" fill="#12B8A6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-extrabold text-[#101827]">3. Subscription Growth</h2>
            <Link to="/super-admin/subscriptions" className="text-[11px] font-bold text-[#0F766E] hover:underline">Manage Plans →</Link>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.subscriptionGrowth || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area type="monotone" dataKey="TotalSubscriptions" stroke="#101827" fill="#101827" fillOpacity={0.12} />
                <Area type="monotone" dataKey="Premium" stroke="#12B8A6" fill="#12B8A6" fillOpacity={0.25} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-extrabold text-[#101827]">4. Portal-wise Physical Storage (MB)</h2>
            <Link to="/super-admin/storage-governance/ALL" className="text-[11px] font-bold text-[#0F766E] hover:underline">Storage Details →</Link>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.storageUsageByPortal || []} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis dataKey="portal" type="category" width={130} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="mb" fill="#12B8A6" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-extrabold text-[#101827]">5. Free vs Premium vs Trial Accounts</h2>
            <Link to="/super-admin/subscriptions" className="text-[11px] font-bold text-[#0F766E] hover:underline">View Accounts →</Link>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={charts.freeVsPremiumUsers || []} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={80} label>
                  {(charts.freeVsPremiumUsers || []).map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-extrabold text-[#101827]">6. Offer Usage & Allocations</h2>
            <Link to="/super-admin/offers/BILLNITI" className="text-[11px] font-bold text-[#0F766E] hover:underline">Manage Offers →</Link>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.offerUsage || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="allocated" fill="#101827" radius={[4, 4, 0, 0]} />
                <Bar dataKey="used" fill="#D6B46A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-extrabold text-[#101827]">7. Public Website Traffic & Leads</h2>
            <Link to="/super-admin/database-portal/PUBLIC_WEBSITE" className="text-[11px] font-bold text-[#0F766E] hover:underline">View Traffic →</Link>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.websiteTraffic || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="PageViews" stroke="#101827" strokeWidth={2} />
                <Line type="monotone" dataKey="UniqueVisitors" stroke="#12B8A6" strokeWidth={2} />
                <Line type="monotone" dataKey="Leads" stroke="#D6B46A" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-extrabold text-[#101827]">8. Advertisement Performance</h2>
            <Link to="/super-admin/ads/PUBLIC_WEBSITE" className="text-[11px] font-bold text-[#0F766E] hover:underline">Ad Manager →</Link>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.adPerformance || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Impressions" fill="#101827" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Clicks" fill="#12B8A6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </SuperAdminLayout>
  );
}
