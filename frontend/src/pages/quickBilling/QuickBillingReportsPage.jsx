import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Download } from 'lucide-react';
import QuickBillingLayout from '../../layouts/QuickBillingLayout.jsx';
import { useQuickBilling } from '../../context/QuickBillingContext.jsx';
import { downloadQbFile, qbApi } from '../../services/quickBillingApi.js';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function QuickBillingReportsPage() {
  const { activeBusiness, activeBusinessId } = useQuickBilling();
  const [customers, setCustomers] = useState([]);
  const [filters, setFilters] = useState({ fromDate: '', toDate: '', financialYear: 'ALL', customerId: 'ALL', invoiceStatus: 'ALL' });
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!activeBusinessId) return;
    qbApi.get(`/businesses/${activeBusinessId}/customers`).then((r) => setCustomers(r.data || [])).catch(() => {});
  }, [activeBusinessId]);

  useEffect(() => {
    if (!activeBusinessId) return;
    setLoading(true);
    qbApi.get(`/businesses/${activeBusinessId}/reports`, { params: filters })
      .then((r) => setReport(r.data))
      .finally(() => setLoading(false));
  }, [activeBusinessId, filters]);

  const s = report?.summary || {};
  const qs = new URLSearchParams(
    Object.entries(filters).filter(([, v]) => v && v !== 'ALL')
  ).toString();

  const gstPieData = [
    { name: 'CGST', value: s.cgstSummary || 0, color: '#12B8A6' },
    { name: 'SGST', value: s.sgstSummary || 0, color: '#101827' },
    { name: 'IGST', value: s.igstSummary || 0, color: '#D6B46A' }
  ].filter((x) => x.value > 0);

  return (
    <QuickBillingLayout
      title="Billing & GST Reports"
      subtitle={`Sales, GST, Payment Collection & Customer Analytics for ${activeBusiness?.businessName || ''}`}
      actions={
        <div className="flex gap-1.5">
          <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/reports/export/pdf${qs ? `?${qs}` : ''}`, 'billing-report.pdf')} className="px-3 py-2 rounded-xl bg-[#101827] text-white text-xs font-bold inline-flex items-center gap-1">
            <Download className="w-3.5 h-3.5 text-[#12B8A6]" /> PDF
          </button>
          <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/reports/export/xlsx${qs ? `?${qs}` : ''}`, 'billing-report.xlsx')} className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold">
            Excel
          </button>
          <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/reports/export/csv${qs ? `?${qs}` : ''}`, 'billing-report.csv')} className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold">
            CSV
          </button>
        </div>
      }
    >
      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-5 grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
        <input type="date" value={filters.fromDate} onChange={(e) => setFilters({ ...filters, fromDate: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300" />
        <input type="date" value={filters.toDate} onChange={(e) => setFilters({ ...filters, toDate: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300" />
        <select value={filters.financialYear} onChange={(e) => setFilters({ ...filters, financialYear: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
          <option value="ALL">All Financial Years</option>
          {['2024-25', '2025-26', '2026-27'].map((fy) => <option key={fy} value={fy}>FY {fy}</option>)}
        </select>
        <select value={filters.customerId} onChange={(e) => setFilters({ ...filters, customerId: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
          <option value="ALL">All Customers</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={filters.invoiceStatus} onChange={(e) => setFilters({ ...filters, invoiceStatus: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
          <option value="ALL">Issued / Active Bills</option>
          {['ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'CANCELLED', 'DRAFT'].map((st) => <option key={st} value={st}>{st}</option>)}
        </select>
      </div>

      {/* Period & Tax Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-5 text-xs">
        {[
          { label: 'Daily Sales (Today)', val: `₹${fmt(s.dailySales)}` },
          { label: 'Weekly Sales (7d)', val: `₹${fmt(s.weeklySales)}` },
          { label: 'Monthly Sales', val: `₹${fmt(s.monthlySales)}` },
          { label: 'Total Period Sales', val: `₹${fmt(s.annualSales)}` },
          { label: 'Payments Collected', val: `₹${fmt(s.paidAmount)}`, cls: 'text-emerald-700' },
          { label: 'Outstanding Balance', val: `₹${fmt(s.outstandingAmount)}`, cls: 'text-amber-700' }
        ].map((k) => (
          <div key={k.label} className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-[11px] font-semibold text-[#64748B]">{k.label}</div>
            <div className={`text-base font-extrabold mt-1 ${k.cls || 'text-[#101827]'}`}>{loading ? '...' : k.val}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6 text-xs">
        {[
          { label: 'Total GST Collected', val: `₹${fmt(s.gstCollected)}` },
          { label: 'CGST Summary', val: `₹${fmt(s.cgstSummary)}` },
          { label: 'SGST Summary', val: `₹${fmt(s.sgstSummary)}` },
          { label: 'IGST Summary', val: `₹${fmt(s.igstSummary)}` },
          { label: 'Total Discounts Given', val: `₹${fmt(s.discountSummary)}` }
        ].map((k) => (
          <div key={k.label} className="bg-[#101827] text-white rounded-2xl p-4">
            <div className="text-[11px] text-slate-300">{k.label}</div>
            <div className="text-base font-extrabold text-[#12B8A6] mt-1">{loading ? '...' : k.val}</div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-12 gap-5 mb-6">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5">
          <h3 className="text-sm font-extrabold mb-3">Monthly Sales &amp; GST Chart</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report?.monthlySeries || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val) => `₹${fmt(val)}`} />
                <Bar dataKey="sales" name="Invoice Value" fill="#101827" radius={[4, 4, 0, 0]} />
                <Bar dataKey="gst" name="GST Collected" fill="#12B8A6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-extrabold">GST Breakdown &amp; Collection</h3>
            <p className="text-[11px] text-[#64748B]">Paid ({s.paidBillsCount || 0}) vs Unpaid ({s.unpaidBillsCount || 0}) Bills</p>
          </div>
          <div className="h-48">
            {gstPieData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={gstPieData} dataKey="value" nameKey="name" innerRadius={42} outerRadius={68}>
                    {gstPieData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                  </Pie>
                  <Tooltip formatter={(val) => `₹${fmt(val)}`} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#64748B]">No GST tax data for selected period</div>
            )}
          </div>
          <div className="flex justify-around text-[11px] font-bold border-t pt-2">
            <span>CGST: ₹{fmt(s.cgstSummary)}</span>
            <span>SGST: ₹{fmt(s.sgstSummary)}</span>
            <span>IGST: ₹{fmt(s.igstSummary)}</span>
          </div>
        </div>
      </div>

      {/* Customer-Wise Sales */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto text-xs">
        <h3 className="text-sm font-extrabold mb-3">Customer-Wise Sales Summary</h3>
        <table className="w-full">
          <thead>
            <tr className="bg-[#F7F8FA] text-[#64748B] text-left">
              <th className="p-2.5">Customer Name</th>
              <th className="p-2.5 text-right">Bills</th>
              <th className="p-2.5 text-right">Total Billed</th>
              <th className="p-2.5 text-right">Paid Amount</th>
              <th className="p-2.5 text-right">Outstanding</th>
            </tr>
          </thead>
          <tbody>
            {(report?.customerWiseSales || []).length === 0 ? (
              <tr><td colSpan={5} className="p-6 text-center text-[#64748B]">No customer sales records in selected filter.</td></tr>
            ) : (
              report.customerWiseSales.map((c) => (
                <tr key={c.customerName} className="border-t border-slate-100">
                  <td className="p-2.5 font-bold">{c.customerName}</td>
                  <td className="p-2.5 text-right">{c.invoiceCount}</td>
                  <td className="p-2.5 text-right font-bold">₹{fmt(c.totalSales)}</td>
                  <td className="p-2.5 text-right text-emerald-700">₹{fmt(c.paidAmount)}</td>
                  <td className="p-2.5 text-right text-amber-700 font-bold">₹{fmt(c.outstanding)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </QuickBillingLayout>
  );
}
