import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';
import {
  Award, Building2, Calendar, CreditCard, Download, Globe, HardDrive,
  IndianRupee, Layers, Lock, Plus, RefreshCw, TrendingUp, Wrench
} from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { fmtInr, PORTAL_META, PortalSwitcherBar } from '../components/SuperAdminPortalTabs.jsx';
import { downloadSaFile, saApi } from '../services/superAdminApi.js';

const COLORS = ['#101827', '#12B8A6', '#D6B46A', '#64748B', '#0F766E'];

const DATE_PRESETS = [
  { key: 'all', label: 'All Time' },
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: 'Last 7 Days' },
  { key: '30d', label: 'Last 30 Days' },
  { key: 'month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'quarter', label: 'This Quarter' },
  { key: 'fy', label: 'This FY' },
  { key: 'prev_fy', label: 'Previous FY' },
  { key: 'custom', label: 'Custom Range' }
];

const REPORT_SCOPES = [
  { key: 'summary', label: 'Complete Revenue Summary' },
  { key: 'daily', label: 'Daily Revenue Report' },
  { key: 'monthly', label: 'Monthly Revenue Report' },
  { key: 'annual', label: 'Annual Revenue Report' },
  { key: 'adsense', label: 'AdSense Report' },
  { key: 'subscriptions', label: 'Subscription Revenue Report' },
  { key: 'services', label: 'Other Services Revenue Report' }
];

export default function SuperAdminRevenuePage() {
  const { portalKey: paramPortal } = useParams();
  const portalKey = (paramPortal || 'ALL').toUpperCase();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview'); // overview | adsense | subscriptions | services | other
  const [range, setRange] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [fyFilter, setFyFilter] = useState('ALL');
  const [reportType, setReportType] = useState('summary');

  const [showOtherModal, setShowOtherModal] = useState(false);
  const [showAdSenseModal, setShowAdSenseModal] = useState(false);

  const [otherForm, setOtherForm] = useState({
    portalKey: 'PLATFORM',
    incomeCategory: 'Custom Implementation',
    description: '',
    amount: '',
    incomeDate: new Date().toISOString().slice(0, 10),
    paymentStatus: 'RECEIVED',
    referenceNumber: '',
    notes: ''
  });

  const [adsForm, setAdsForm] = useState({
    portalKey: 'PUBLIC_WEBSITE',
    periodDate: new Date().toISOString().slice(0, 10),
    estimatedEarnings: 0,
    finalisedEarnings: 0,
    payoutReceived: 0,
    pendingPayout: 0,
    status: 'ESTIMATED',
    payoutRef: '',
    notes: ''
  });

  const load = () => {
    setLoading(true);
    saApi.get('/revenue', {
      params: {
        portal: portalKey,
        range,
        fromDate,
        toDate,
        source: sourceFilter,
        status: statusFilter,
        fy: fyFilter
      }
    })
      .then((r) => setData(r.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (range !== 'custom' || (fromDate && toDate)) load();
  }, [portalKey, range, sourceFilter, statusFilter, fyFilter, fromDate, toDate]);

  const handleSaveOtherIncome = async (e) => {
    e.preventDefault();
    await saApi.post('/revenue/other-income', otherForm);
    setShowOtherModal(false);
    setOtherForm({
      portalKey: 'PLATFORM',
      incomeCategory: 'Custom Implementation',
      description: '',
      amount: '',
      incomeDate: new Date().toISOString().slice(0, 10),
      paymentStatus: 'RECEIVED',
      referenceNumber: '',
      notes: ''
    });
    load();
  };

  const handleSaveAdSense = async (e) => {
    e.preventDefault();
    await saApi.post('/revenue/adsense', adsForm);
    setShowAdSenseModal(false);
    load();
  };

  const s = data?.summary || {};
  const ads = data?.adsense || {};
  const sub = data?.subscriptionsBreakdown || {};
  const svc = data?.servicesBreakdown || {};
  const oth = data?.otherIncome || {};
  const matrix = data?.matrixTable || [];
  const charts = data?.charts || {};
  const portalLabel = PORTAL_META[portalKey]?.label || 'All Portals';

  const summaryCards = [
    { label: 'Total Revenue', value: fmtInr(s.totalRevenue), icon: IndianRupee, dark: true },
    { label: "Today's Revenue", value: fmtInr(s.todaysRevenue), icon: Calendar },
    { label: "This Month's Revenue", value: fmtInr(s.thisMonthRevenue), icon: TrendingUp },
    { label: "Last Month's Revenue", value: fmtInr(s.lastMonthRevenue), icon: Calendar },
    { label: 'Financial Year Revenue', value: fmtInr(s.fyRevenue), icon: Layers },
    { label: 'AdSense Revenue', value: fmtInr(s.adsenseRevenue), icon: Globe },
    { label: 'Subscription Revenue', value: fmtInr(s.subscriptionRevenue), icon: Award },
    { label: 'Service Fees Revenue', value: fmtInr(s.serviceFeesRevenue), icon: Wrench },
    { label: 'Other Revenue', value: fmtInr(s.otherRevenue), icon: CreditCard },
    { label: 'Refunds', value: fmtInr(s.refundsTotal), icon: RefreshCw, accent: 'text-rose-700' },
    { label: 'Net Revenue (Received)', value: fmtInr(s.netRevenue), icon: IndianRupee, accent: 'text-emerald-700' }
  ];

  const exportUrl = (fmt) =>
    `/revenue/export?reportType=${reportType}&format=${fmt}&portal=${portalKey}&range=${range}&source=${sourceFilter}&status=${statusFilter}&fy=${fyFilter}&fromDate=${fromDate}&toDate=${toDate}`;

  return (
    <SuperAdminLayout
      title={`${portalLabel} — Revenue (Income Only)`}
      subtitle="Aggregated platform earnings across AdSense, Subscriptions, Storage & Services (Customer PII strictly hidden)"
      breadcrumb={['Revenue', portalLabel]}
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            className="h-8 px-2.5 rounded-xl border border-slate-200 bg-white text-[11px] font-bold"
          >
            {REPORT_SCOPES.map((rs) => <option key={rs.key} value={rs.key}>{rs.label}</option>)}
          </select>
          {['pdf', 'xlsx', 'csv'].map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => downloadSaFile(exportUrl(fmt), `billmaster-${reportType}-revenue.${fmt}`)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-bold hover:bg-slate-50 inline-flex items-center gap-1 uppercase"
            >
              <Download className="w-3 h-3 text-[#12B8A6]" /> {fmt}
            </button>
          ))}
        </div>
      }
    >
      <PortalSwitcherBar basePath="/super-admin/revenue" activePortal={portalKey} includeAll />

      {/* Strict Privacy Notice */}
      <div className="mb-4 px-4 py-2.5 rounded-xl bg-[#101827] text-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-[#12B8A6] shrink-0" />
          <span>
            <b>Income-Only Owner View:</b> Displays only aggregated revenue and source totals. Customer names, emails, phones &amp; personal billing records are excluded.
          </span>
        </div>
        <span className="text-[11px] text-[#D6B46A] font-bold">
          Top Portal: {PORTAL_META[s.topPortalKey]?.label || s.topPortalKey} ({fmtInr(s.topPortalAmount)})
        </span>
      </div>

      {/* Filters Row */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 mb-5 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setRange(p.key)}
              className={`px-2.5 py-1 rounded-lg font-bold border text-[11px] transition ${
                range === p.key ? 'bg-[#101827] text-white border-[#101827]' : 'bg-slate-50 text-[#475569] hover:bg-slate-100'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-slate-100">
          {range === 'custom' && (
            <>
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-8 px-2 rounded-lg border" />
              <span>to</span>
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-8 px-2 rounded-lg border" />
            </>
          )}
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="h-8 px-2.5 rounded-lg border font-semibold">
            <option value="ALL">All Revenue Sources</option>
            <option value="ADSENSE">Google AdSense</option>
            <option value="SUBSCRIPTION">Subscriptions</option>
            <option value="STORAGE_FEES">Additional Storage</option>
            <option value="OTHER_SERVICES">Other Services</option>
            <option value="OTHER_INCOME">Other Business Income</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 px-2.5 rounded-lg border font-semibold">
            <option value="ALL">All Payment Statuses</option>
            <option value="SUCCESS">Received / Verified Paid</option>
            <option value="PENDING">Pending (Excluded from Received)</option>
            <option value="FAILED">Failed</option>
            <option value="REFUNDED">Refunded</option>
          </select>
          <select value={fyFilter} onChange={(e) => setFyFilter(e.target.value)} className="h-8 px-2.5 rounded-lg border font-semibold">
            <option value="ALL">All Financial Years</option>
            <option value="2024-25">FY 2024-25</option>
            <option value="2025-26">FY 2025-26</option>
            <option value="2026-27">FY 2026-27</option>
          </select>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={() => setShowAdSenseModal(true)} className="px-3 h-8 rounded-lg border border-slate-300 font-bold hover:bg-slate-50 inline-flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /> Record AdSense Statement
            </button>
            <button type="button" onClick={() => setShowOtherModal(true)} className="px-3 h-8 rounded-lg bg-[#12B8A6] text-[#101827] font-extrabold inline-flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /> Record Other Income
            </button>
          </div>
        </div>
      </div>

      {/* 11 Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-5">
        {summaryCards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className={`rounded-2xl p-3.5 border ${c.dark ? 'bg-[#101827] text-white border-[#101827]' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[10px] font-bold uppercase ${c.dark ? 'text-slate-300' : 'text-[#64748B]'}`}>{c.label}</span>
                <Icon className="w-3.5 h-3.5 text-[#12B8A6] shrink-0" />
              </div>
              <div className={`text-base font-extrabold mt-2 ${c.dark ? 'text-[#12B8A6]' : c.accent || 'text-[#101827]'}`}>
                {loading ? '—' : c.value}
              </div>
            </div>
          );
        })}
        <div className="rounded-2xl p-3.5 border bg-white border-slate-200">
          <div className="text-[10px] font-bold uppercase text-[#64748B]">Pending (Not Received)</div>
          <div className="text-base font-extrabold text-amber-700 mt-2">{loading ? '—' : fmtInr(s.pendingAmount)}</div>
        </div>
      </div>

      {/* Source Breakdown Sub-Tabs */}
      <div className="flex flex-wrap gap-2 mb-5">
        {[
          { key: 'overview', label: 'Aggregated Matrix & Financial Calculation' },
          { key: 'adsense', label: '1. Google AdSense Revenue' },
          { key: 'subscriptions', label: '2. Subscription Revenue' },
          { key: 'services', label: '3. Storage & Other Services' },
          { key: 'other', label: `4. Other Business Income (${(oth.entries || []).length})` }
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              activeTab === t.key ? 'bg-[#12B8A6] text-[#101827] border-[#12B8A6]' : 'bg-white text-[#475569] border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="grid lg:grid-cols-12 gap-5 mb-6">
          {/* Matrix Table */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <div className="px-4 py-3 border-b text-xs font-extrabold">Revenue Breakdown Matrix (Aggregated Totals Only)</div>
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 text-[10px] uppercase text-[#64748B] border-b">
                <tr>
                  <th className="px-4 py-2.5 text-left">Revenue Source</th>
                  <th className="px-4 py-2.5">CA Audit</th>
                  <th className="px-4 py-2.5">Warehouse</th>
                  <th className="px-4 py-2.5">BillNiti</th>
                  <th className="px-4 py-2.5">Website</th>
                  <th className="px-4 py-2.5 font-extrabold text-[#101827]">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {matrix.map((row) => (
                  <tr key={row.source} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 text-left font-bold text-[#101827]">{row.source}</td>
                    <td className="px-4 py-2.5">{fmtInr(row.CA_AUDIT)}</td>
                    <td className="px-4 py-2.5">{fmtInr(row.WAREHOUSE_ERP)}</td>
                    <td className="px-4 py-2.5">{fmtInr(row.BILLNITI)}</td>
                    <td className="px-4 py-2.5">{fmtInr(row.PUBLIC_WEBSITE)}</td>
                    <td className="px-4 py-2.5 font-extrabold text-[#0F766E]">{fmtInr(row.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Revenue Calculation Reconciliation */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 text-xs">
            <div className="font-extrabold text-sm text-[#101827]">Revenue Calculation Ledger</div>
            {[
              { label: 'Gross Revenue', val: fmtInr(s.grossRevenue) },
              { label: '(-) Discounts', val: fmtInr(s.discountTotal) },
              { label: '(-) Refunds', val: fmtInr(s.refundsTotal), cls: 'text-rose-700' },
              { label: 'Taxes Collected (GST)', val: fmtInr(s.taxTotal) },
              { label: '(-) Payment Gateway Fees', val: fmtInr(s.gatewayFeesTotal) },
              { label: 'Net Revenue', val: fmtInr(s.netRevenue), bold: true },
              { label: 'Actual Amount Received', val: fmtInr(s.actualReceivedAmount), bold: true, accent: true }
            ].map((item) => (
              <div key={item.label} className={`flex justify-between py-1.5 ${item.bold ? 'border-t font-extrabold text-sm' : 'border-b border-slate-100'}`}>
                <span>{item.label}</span>
                <span className={item.accent ? 'text-emerald-700' : item.cls || ''}>{item.val}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'adsense' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-6 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-[#101827]">Google AdSense Earnings Breakdown</h3>
              <p className="text-[#64748B]">
                Connection status: <b>{ads.connected ? 'AdSense Enabled' : 'Awaiting AdSense Publisher Connection'}</b> • Estimated, Finalised &amp; Paid separated strictly.
              </p>
            </div>
            <button type="button" onClick={() => setShowAdSenseModal(true)} className="px-3 py-1.5 rounded-xl bg-[#101827] text-white font-bold">+ Add Statement Entry</button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 border"><div className="text-[10px] font-bold text-[#64748B]">Estimated Earnings</div><div className="text-base font-extrabold">{fmtInr(ads.estimatedEarnings)}</div></div>
            <div className="p-3 rounded-xl bg-slate-50 border"><div className="text-[10px] font-bold text-[#64748B]">Finalised Earnings</div><div className="text-base font-extrabold">{fmtInr(ads.finalisedEarnings)}</div></div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200"><div className="text-[10px] font-bold text-emerald-700">Payment Received</div><div className="text-base font-extrabold text-emerald-800">{fmtInr(ads.payoutReceived)}</div></div>
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200"><div className="text-[10px] font-bold text-amber-800">Pending AdSense Payout</div><div className="text-base font-extrabold text-amber-900">{fmtInr(ads.pendingPayout)}</div></div>
          </div>

          <div className="grid sm:grid-cols-4 gap-3">
            {(ads.byPortal || []).map((p) => (
              <div key={p.portalKey} className="p-3 rounded-xl border">
                <div className="font-bold">{p.portalKey}</div>
                <div className="mt-1 flex justify-between text-[11px]"><span>Estimated:</span><b>{fmtInr(p.estimated)}</b></div>
                <div className="flex justify-between text-[11px]"><span>Finalised:</span><b>{fmtInr(p.finalised)}</b></div>
                <div className="flex justify-between text-[11px] text-emerald-700"><span>Received:</span><b>{fmtInr(p.received)}</b></div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'subscriptions' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-6 space-y-4 text-xs">
          <div>
            <h3 className="text-sm font-extrabold text-[#101827]">Subscription Revenue Breakdown</h3>
            <p className="text-[#64748B]">Free trials and complimentary premium grants (₹0) are automatically excluded from paid revenue.</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 border"><div className="text-[10px] font-bold text-[#64748B]">Monthly Plans</div><div className="text-base font-extrabold">{fmtInr(sub.monthlyIncome)}</div></div>
            <div className="p-3 rounded-xl bg-slate-50 border"><div className="text-[10px] font-bold text-[#64748B]">Annual Plans</div><div className="text-base font-extrabold">{fmtInr(sub.annualIncome)}</div></div>
            <div className="p-3 rounded-xl bg-slate-50 border"><div className="text-[10px] font-bold text-[#64748B]">Lifetime Plans</div><div className="text-base font-extrabold">{fmtInr(sub.lifetimeIncome)}</div></div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200"><div className="text-[10px] font-bold text-emerald-700">New Subscriptions</div><div className="text-base font-extrabold text-emerald-800">{fmtInr(sub.newIncome)}</div></div>
            <div className="p-3 rounded-xl bg-slate-50 border"><div className="text-[10px] font-bold text-[#64748B]">Renewals</div><div className="text-base font-extrabold">{fmtInr(sub.renewalIncome)}</div></div>
            <div className="p-3 rounded-xl bg-slate-50 border"><div className="text-[10px] font-bold text-[#64748B]">Upgrades</div><div className="text-base font-extrabold">{fmtInr(sub.upgradeIncome)}</div></div>
          </div>
          <div className="grid sm:grid-cols-4 gap-3">
            {(sub.byPortal || []).map((p) => (
              <div key={p.portalKey} className="p-3 rounded-xl border flex justify-between items-center">
                <span className="font-bold flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5 text-[#12B8A6]" /> {p.portalKey}</span>
                <span className="font-extrabold">{fmtInr(p.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'services' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-6 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-extrabold text-[#101827]">Storage &amp; Other Paid Services Revenue</h3>
              <p className="text-[#64748B]">Includes Additional Storage Purchases, Paid Add-ons, Setup, Implementation &amp; Custom Software Fees.</p>
            </div>
            <span className="text-base font-extrabold text-[#0F766E]">{fmtInr(svc.total)}</span>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border"><div className="text-[10px] font-bold text-[#64748B] flex items-center gap-1"><HardDrive className="w-3.5 h-3.5" /> Storage Plans &amp; Add-ons</div><div className="text-base font-extrabold mt-1">{fmtInr(svc.storageTotal)}</div></div>
            <div className="p-3.5 rounded-xl bg-slate-50 border"><div className="text-[10px] font-bold text-[#64748B]">Implementation / Setup / Custom</div><div className="text-base font-extrabold mt-1">{fmtInr(svc.otherServicesTotal)}</div></div>
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200"><div className="text-[10px] font-bold text-emerald-700">Total Service Fees</div><div className="text-base font-extrabold text-emerald-800 mt-1">{fmtInr(svc.total)}</div></div>
          </div>
        </div>
      )}

      {activeTab === 'other' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden mb-6 text-xs">
          <div className="px-4 py-3 border-b flex items-center justify-between">
            <span className="font-extrabold">Manual Other Business Income (No Customer Personal Info)</span>
            <button type="button" onClick={() => setShowOtherModal(true)} className="px-3 py-1 rounded-lg bg-[#12B8A6] text-[#101827] font-extrabold">+ Add Income</button>
          </div>
          <table className="w-full text-left">
            <thead className="bg-slate-50 text-[10px] uppercase text-[#64748B] border-b">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Portal</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Description</th>
                <th className="px-4 py-2.5">Reference #</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(oth.entries || []).map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-2.5">{new Date(e.incomeDate).toLocaleDateString()}</td>
                  <td className="px-4 py-2.5 font-bold">{e.portalKey}</td>
                  <td className="px-4 py-2.5">{e.incomeCategory}</td>
                  <td className="px-4 py-2.5">{e.description}</td>
                  <td className="px-4 py-2.5 font-mono">{e.referenceNumber || '—'}</td>
                  <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${e.paymentStatus === 'RECEIVED' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{e.paymentStatus}</span></td>
                  <td className="px-4 py-2.5 text-right font-extrabold">{fmtInr(e.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 7 Executive Financial Charts */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-sm font-extrabold mb-3">1. Monthly Revenue Trend (All Sources)</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.monthlyTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area type="monotone" dataKey="Subscriptions" stackId="1" stroke="#101827" fill="#101827" fillOpacity={0.2} />
                <Area type="monotone" dataKey="AdSense" stackId="1" stroke="#12B8A6" fill="#12B8A6" fillOpacity={0.25} />
                <Area type="monotone" dataKey="StorageFees" stackId="1" stroke="#D6B46A" fill="#D6B46A" fillOpacity={0.3} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-sm font-extrabold mb-3">2. Yearly Revenue Trend (Financial Years)</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.yearlyTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="fy" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="SubscriptionsAndServices" fill="#101827" />
                <Bar dataKey="AdSense" fill="#12B8A6" />
                <Bar dataKey="OtherIncome" fill="#D6B46A" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-sm font-extrabold mb-3">3. Revenue Source Comparison</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={charts.sourceComparison || []} dataKey="amount" nameKey="source" cx="50%" cy="50%" innerRadius={48} outerRadius={80} label>
                  {(charts.sourceComparison || []).map((_, idx) => <Cell key={idx} fill={COLORS[idx % COLORS.length]} />)}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-sm font-extrabold mb-3">4. AdSense vs Subscription Revenue</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.adsenseVsSubscription || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="Subscriptions" stroke="#101827" strokeWidth={2.5} />
                <Line type="monotone" dataKey="AdSense" stroke="#12B8A6" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-sm font-extrabold mb-3">5. Portal-wise Revenue</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.portalWiseRevenue || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="portalKey" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="amount" fill="#12B8A6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-sm font-extrabold mb-3">6. Storage &amp; Other Services Revenue</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.otherServicesRevenue || []} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis dataKey="category" type="category" width={130} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="amount" fill="#D6B46A" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-sm font-extrabold mb-3">7. Gross vs Deductions vs Net Revenue Trend</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.netRevenueTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="Gross" stroke="#64748B" strokeWidth={2} />
                <Line type="monotone" dataKey="Deductions" stroke="#E11D48" strokeWidth={2} />
                <Line type="monotone" dataKey="NetRevenue" stroke="#12B8A6" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Add Manual Other Income Modal (Strict No-PII) */}
      {showOtherModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveOtherIncome} className="w-full max-w-lg bg-white rounded-2xl p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold">Record Other Business Income</h3>
            <p className="text-[11px] text-[#64748B]">Enter legitimate platform income details only (do not include personal customer details).</p>
            <div className="grid grid-cols-2 gap-3">
              <select value={otherForm.portalKey} onChange={(e) => setOtherForm({ ...otherForm, portalKey: e.target.value })} className="h-10 px-3 rounded-xl border">
                <option value="PLATFORM">Platform-Wide</option>
                <option value="CA_AUDIT">CA Audit Portal</option>
                <option value="WAREHOUSE_ERP">Warehouse ERP</option>
                <option value="BILLNITI">BillNiti Quick Billing</option>
                <option value="PUBLIC_WEBSITE">Public Website</option>
              </select>
              <input required placeholder="Income Category (e.g. Setup Fee) *" value={otherForm.incomeCategory} onChange={(e) => setOtherForm({ ...otherForm, incomeCategory: e.target.value })} className="h-10 px-3 rounded-xl border" />
            </div>
            <input required placeholder="Description *" value={otherForm.description} onChange={(e) => setOtherForm({ ...otherForm, description: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <div className="grid grid-cols-3 gap-3">
              <input required type="number" step="0.01" placeholder="Amount (INR) *" value={otherForm.amount} onChange={(e) => setOtherForm({ ...otherForm, amount: e.target.value })} className="h-10 px-3 rounded-xl border" />
              <input type="date" value={otherForm.incomeDate} onChange={(e) => setOtherForm({ ...otherForm, incomeDate: e.target.value })} className="h-10 px-3 rounded-xl border" />
              <select value={otherForm.paymentStatus} onChange={(e) => setOtherForm({ ...otherForm, paymentStatus: e.target.value })} className="h-10 px-3 rounded-xl border">
                <option value="RECEIVED">RECEIVED</option>
                <option value="PENDING">PENDING</option>
                <option value="PARTIAL">PARTIAL</option>
              </select>
            </div>
            <input placeholder="Reference Number" value={otherForm.referenceNumber} onChange={(e) => setOtherForm({ ...otherForm, referenceNumber: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <textarea rows={2} placeholder="Internal Accounting Notes" value={otherForm.notes} onChange={(e) => setOtherForm({ ...otherForm, notes: e.target.value })} className="w-full p-3 rounded-xl border" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowOtherModal(false)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Save Income</button>
            </div>
          </form>
        </div>
      )}

      {/* Add AdSense Statement Entry Modal */}
      {showAdSenseModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveAdSense} className="w-full max-w-lg bg-white rounded-2xl p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold">Record AdSense Earnings / Payout</h3>
            <div className="grid grid-cols-3 gap-3">
              <select value={adsForm.portalKey} onChange={(e) => setAdsForm({ ...adsForm, portalKey: e.target.value })} className="h-10 px-3 rounded-xl border">
                <option value="PUBLIC_WEBSITE">Public Website</option>
                <option value="BILLNITI">BillNiti</option>
                <option value="CA_AUDIT">CA Audit</option>
                <option value="WAREHOUSE_ERP">Warehouse ERP</option>
              </select>
              <input type="date" value={adsForm.periodDate} onChange={(e) => setAdsForm({ ...adsForm, periodDate: e.target.value })} className="h-10 px-3 rounded-xl border" />
              <select value={adsForm.status} onChange={(e) => setAdsForm({ ...adsForm, status: e.target.value })} className="h-10 px-3 rounded-xl border">
                <option value="ESTIMATED">ESTIMATED</option>
                <option value="FINALISED">FINALISED</option>
                <option value="PAID">PAID</option>
                <option value="PENDING">PENDING</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-[10px] font-bold">Estimated Earnings</label><input type="number" step="0.01" value={adsForm.estimatedEarnings} onChange={(e) => setAdsForm({ ...adsForm, estimatedEarnings: e.target.value })} className="w-full h-10 px-3 rounded-xl border" /></div>
              <div><label className="text-[10px] font-bold">Finalised Earnings</label><input type="number" step="0.01" value={adsForm.finalisedEarnings} onChange={(e) => setAdsForm({ ...adsForm, finalisedEarnings: e.target.value })} className="w-full h-10 px-3 rounded-xl border" /></div>
              <div><label className="text-[10px] font-bold">Actual Payout Received</label><input type="number" step="0.01" value={adsForm.payoutReceived} onChange={(e) => setAdsForm({ ...adsForm, payoutReceived: e.target.value })} className="w-full h-10 px-3 rounded-xl border" /></div>
              <div><label className="text-[10px] font-bold">Pending Payout</label><input type="number" step="0.01" value={adsForm.pendingPayout} onChange={(e) => setAdsForm({ ...adsForm, pendingPayout: e.target.value })} className="w-full h-10 px-3 rounded-xl border" /></div>
            </div>
            <input placeholder="AdSense Payout Reference" value={adsForm.payoutRef} onChange={(e) => setAdsForm({ ...adsForm, payoutRef: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdSenseModal(false)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#101827] text-white font-extrabold">Save Statement</button>
            </div>
          </form>
        </div>
      )}
    </SuperAdminLayout>
  );
}
