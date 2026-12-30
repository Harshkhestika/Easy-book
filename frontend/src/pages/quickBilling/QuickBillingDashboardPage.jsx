import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  FileEdit,
  FilePlus2,
  FileText,
  IndianRupee,
  Settings,
  Users
} from 'lucide-react';
import QuickBillingLayout from '../../layouts/QuickBillingLayout.jsx';
import { useQuickBilling } from '../../context/QuickBillingContext.jsx';
import { downloadQbFile, qbApi } from '../../services/quickBillingApi.js';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function QuickBillingDashboardPage() {
  const { activeBusiness, activeBusinessId } = useQuickBilling();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!activeBusinessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    qbApi.get(`/businesses/${activeBusinessId}/dashboard`)
      .then((r) => setData(r.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [activeBusinessId]);

  if (!activeBusiness) {
    return (
      <QuickBillingLayout title="Quick Billing Dashboard">
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
          <Building2 className="w-10 h-10 text-[#12B8A6] mx-auto" />
          <div className="text-base font-extrabold">Create Your First Quick Billing Business</div>
          <p className="text-xs text-[#64748B] max-w-md mx-auto">Add your shop or service profile to start issuing GST invoices, 58mm/80mm receipts, and shareable bills.</p>
          <Link to="/quick-billing/setup" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold text-xs">
            Set Up Business Profile →
          </Link>
        </div>
      </QuickBillingLayout>
    );
  }

  const kpis = data?.kpis || {};
  const cards = [
    { label: 'Total Bills', value: kpis.totalBills ?? 0, icon: FileText, color: 'text-[#101827] bg-slate-100' },
    { label: "Today's Bills", value: kpis.todaysBills ?? 0, icon: Clock, color: 'text-sky-700 bg-sky-50' },
    { label: "This Month's Sales", value: `₹${fmt(kpis.thisMonthSales)}`, icon: IndianRupee, color: 'text-[#0F766E] bg-[#12B8A6]/15' },
    { label: 'Total GST Collected', value: `₹${fmt(kpis.totalGstCollected)}`, icon: BarChart3, color: 'text-indigo-700 bg-indigo-50' },
    { label: 'Paid Bills', value: kpis.paidBills ?? 0, icon: CheckCircle2, color: 'text-emerald-700 bg-emerald-50' },
    { label: 'Unpaid / Partial Bills', value: kpis.unpaidBills ?? 0, icon: Clock, color: 'text-amber-700 bg-amber-50' },
    { label: 'Draft Bills', value: kpis.draftBills ?? 0, icon: FileEdit, color: 'text-slate-700 bg-slate-100' }
  ];

  const quickActions = [
    { to: '/quick-billing/bills/new', label: 'Create New Bill', icon: FilePlus2, primary: true },
    { to: '/quick-billing/bills', label: 'All Bills', icon: FileText },
    { to: '/quick-billing/customers', label: 'Customers', icon: Users },
    { to: '/quick-billing/business', label: 'Business Profile', icon: Building2 },
    { to: '/quick-billing/reports', label: 'Reports', icon: BarChart3 },
    { to: '/quick-billing/settings', label: 'Billing Settings', icon: Settings }
  ];

  return (
    <QuickBillingLayout
      title={activeBusiness.businessName}
      subtitle={`${activeBusiness.gstStatus}${activeBusiness.gstin ? ` • GSTIN: ${activeBusiness.gstin}` : ''} • ${activeBusiness.state} (${activeBusiness.stateCode})`}
    >
      {!activeBusiness.profileCompleted && (
        <div className="mb-5 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-amber-900">
            <strong>Complete your shop address &amp; branding:</strong> Add address, PIN code, logo &amp; bank/UPI details so bills look complete.
          </div>
          <Link to="/quick-billing/setup" className="px-3.5 py-1.5 rounded-xl bg-amber-600 text-white font-bold">
            Complete Business Profile
          </Link>
        </div>
      )}

      {/* Quick Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-5">
        {quickActions.map((a) => {
          const Icon = a.icon;
          return (
            <Link
              key={a.to}
              to={a.to}
              className={`p-3.5 rounded-2xl border text-xs font-extrabold flex items-center gap-2.5 transition ${
                a.primary
                  ? 'bg-[#12B8A6] border-[#12B8A6] text-[#101827] hover:bg-[#0ea595] shadow-sm'
                  : 'bg-white border-slate-200 text-[#101827] hover:border-[#12B8A6]'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${a.primary ? 'text-[#101827]' : 'text-[#12B8A6]'}`} />
              <span>{a.label}</span>
            </Link>
          );
        })}
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-7 gap-3 mb-6">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#64748B]">{c.label}</span>
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${c.color}`}>
                  <Icon className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="text-lg font-extrabold text-[#101827] mt-2 truncate">{loading ? '...' : c.value}</div>
            </div>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        {/* Monthly Sales Chart */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-extrabold text-[#101827]">Monthly Sales Trend</h2>
              <p className="text-[11px] text-[#64748B]">Last 6 months invoice totals</p>
            </div>
            <Link to="/quick-billing/reports" className="text-xs font-bold text-[#12B8A6] hover:underline">Full Reports →</Link>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthlySeries || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val) => [`₹${fmt(val)}`, 'Sales']} />
                <Bar dataKey="sales" fill="#12B8A6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent Bills Table */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-extrabold text-[#101827]">Recent Bills</h2>
              <p className="text-[11px] text-[#64748B]">Latest generated &amp; draft bills</p>
            </div>
            <Link to="/quick-billing/bills" className="text-xs font-bold text-[#12B8A6] hover:underline">View All Bills →</Link>
          </div>

          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F7F8FA] text-[#64748B] text-left">
                <th className="p-2.5">Invoice #</th>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">Customer</th>
                <th className="p-2.5 text-right">Total</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5 text-right">PDF</th>
              </tr>
            </thead>
            <tbody>
              {(data?.recentBills || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[#64748B]">
                    No bills generated yet. <Link to="/quick-billing/bills/new" className="text-[#12B8A6] font-bold underline">Create your first bill</Link>.
                  </td>
                </tr>
              ) : (
                data.recentBills.map((b) => (
                  <tr key={b.id} className="border-t border-slate-100 hover:bg-[#F7F8FA]">
                    <td className="p-2.5 font-mono font-bold text-[#101827]">{b.invoiceNo}</td>
                    <td className="p-2.5 text-[#64748B]">{new Date(b.invoiceDate).toLocaleDateString()}</td>
                    <td className="p-2.5 font-semibold">{b.customerName}</td>
                    <td className="p-2.5 text-right font-bold">₹{fmt(b.grandTotal)}</td>
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        b.invoiceStatus === 'PAID'
                          ? 'bg-emerald-50 text-emerald-700'
                          : b.invoiceStatus === 'CANCELLED'
                            ? 'bg-rose-50 text-rose-700'
                            : b.invoiceStatus === 'DRAFT'
                              ? 'bg-slate-100 text-slate-600'
                              : 'bg-amber-50 text-amber-800'
                      }`}>
                        {b.invoiceStatus}
                      </span>
                    </td>
                    <td className="p-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/invoices/${b.id}/pdf`, `${b.invoiceNo}.pdf`)}
                        className="p-1.5 rounded-lg bg-[#101827] text-white inline-flex items-center"
                        title="Download PDF"
                      >
                        <Download className="w-3.5 h-3.5 text-[#12B8A6]" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </QuickBillingLayout>
  );
}
