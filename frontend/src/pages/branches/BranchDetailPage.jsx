import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowLeft, Building2, Package, Receipt, ShoppingCart, UserPlus, Users } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { api } from '../../services/api.js';

export default function BranchDetailPage() {
  const { id } = useParams();
  const [detail, setDetail] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadDetail = async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/branches/${id}`);
      setDetail(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load branch details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAssignEmployee = async (e) => {
    e.preventDefault();
    if (!selectedEmpId) return;
    setError('');
    setNotice('');
    try {
      await api.post(`/branches/${id}/assign-employee`, { userId: selectedEmpId });
      setNotice('Employee assigned to this branch successfully.');
      setSelectedEmpId('');
      loadDetail();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Assignment failed');
    }
  };

  const tabs = [
    { key: 'overview', label: 'Overview & P&L' },
    { key: 'sales', label: 'Sales, GST & Reports' },
    { key: 'inventory', label: 'Inventory & Movements' },
    { key: 'staff', label: 'Employees & Performance' },
    { key: 'parties', label: 'Customers, Suppliers & Dues' },
    { key: 'activity', label: 'Activity History' }
  ];

  return (
    <OwnerLayout>
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link to="/owner/dashboard" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#12B8A6] hover:underline">
            <ArrowLeft className="w-4 h-4" /> Back to All Branches
          </Link>
          <Link to="/owner/branches" className="text-xs font-semibold text-slate-500 hover:text-slate-900">
            Manage All Branches
          </Link>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">{notice}</div>}

        {loading || !detail ? (
          <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 animate-pulse" />
        ) : (
          <>
            {/* Branch Header */}
            <div className="erp-card p-6 flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-[#101827] text-[#12B8A6] flex items-center justify-center shrink-0">
                  <Building2 className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="font-display text-2xl font-extrabold text-[#101827] dark:text-white">{detail.branch.name}</h1>
                    <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-lg bg-[#101827] text-[#12B8A6]">{detail.branch.branchCode}</span>
                  </div>
                  <p className="text-xs text-[#64748B] mt-1">
                    {detail.branch.address}, {detail.branch.city}, {detail.branch.state} ({detail.branch.stateCode}) - {detail.branch.pinCode}
                  </p>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Contact: {detail.branch.contactNumber} {detail.branch.gstin ? `• GSTIN: ${detail.branch.gstin}` : ''} {detail.branch.managerName ? `• Manager: ${detail.branch.managerName}` : ''}
                  </p>
                </div>
              </div>
              <StatusBadge status={detail.branch.isActive ? 'ACTIVE' : 'CANCELLED'} label={detail.branch.isActive ? 'Active Branch' : 'Deactivated'} />
            </div>

            {/* KPI Grid */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricBox icon={<Receipt className="w-4 h-4 text-[#12B8A6]" />} label="Branch Sales" value={`₹${detail.metrics.totalSales.toLocaleString('en-IN')}`} sub={`Net Profit ₹${detail.metrics.netProfit.toLocaleString('en-IN')}`} />
              <MetricBox icon={<ShoppingCart className="w-4 h-4 text-[#D6B46A]" />} label="Branch Purchases" value={`₹${detail.metrics.totalPurchases.toLocaleString('en-IN')}`} sub={`COGS ₹${detail.metrics.cogs.toLocaleString('en-IN')}`} />
              <MetricBox icon={<Package className="w-4 h-4 text-[#12B8A6]" />} label="Stock Value" value={`₹${detail.metrics.stockValue.toLocaleString('en-IN')}`} sub={`${detail.metrics.totalProducts} Products • ${detail.metrics.lowStockCount} Low`} />
              <MetricBox icon={<Users className="w-4 h-4 text-[#101827] dark:text-[#12B8A6]" />} label="Staff & Dues" value={`${detail.metrics.employeeCount} Staff`} sub={`Recv ₹${detail.metrics.pendingReceivables} • Pay ₹${detail.metrics.pendingPayables}`} />
            </div>

            {/* Tabs */}
            <div className="flex flex-wrap gap-2">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setActiveTab(t.key)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                    activeTab === t.key ? 'bg-[#101827] text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[#64748B]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {activeTab === 'overview' && (
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="erp-card p-5 space-y-3 text-xs">
                  <h2 className="font-display font-bold text-sm">Branch Profit &amp; Loss Statement</h2>
                  <Row label="Total Branch Sales" value={`₹${detail.metrics.totalSales.toLocaleString('en-IN')}`} />
                  <Row label="Cost of Goods Sold (COGS)" value={`₹${detail.metrics.cogs.toLocaleString('en-IN')}`} />
                  <Row label="Gross Profit" value={`₹${detail.metrics.grossProfit.toLocaleString('en-IN')}`} bold />
                  <Row label="Operating Expenses" value={`₹${detail.metrics.operatingExpenses.toLocaleString('en-IN')}`} />
                  <Row label="Net Profit" value={`₹${detail.metrics.netProfit.toLocaleString('en-IN')}`} bold highlight />
                </div>

                <div className="erp-card p-5 space-y-3 text-xs">
                  <h2 className="font-display font-bold text-sm">Branch GST Sales Summary</h2>
                  <Row label="Taxable Value" value={`₹${detail.gstSummary.taxable.toLocaleString('en-IN')}`} />
                  <Row label="CGST" value={`₹${detail.gstSummary.cgst.toLocaleString('en-IN')}`} />
                  <Row label="SGST" value={`₹${detail.gstSummary.sgst.toLocaleString('en-IN')}`} />
                  <Row label="IGST" value={`₹${detail.gstSummary.igst.toLocaleString('en-IN')}`} />
                </div>
              </div>
            )}

            {activeTab === 'sales' && (
              <div className="space-y-6">
                <div className="erp-card p-5">
                  <h2 className="font-display font-bold text-sm mb-4">Daily Sales Report (Last 15 Active Days)</h2>
                  {(detail.reports?.dailySales || []).length === 0 ? (
                    <div className="py-8 text-center text-xs text-[#64748B]">No sales invoices recorded in this branch yet.</div>
                  ) : (
                    <div className="h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={detail.reports.dailySales}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Bar dataKey="sales" name="Sales (₹)" fill="#12B8A6" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="grid lg:grid-cols-2 gap-6">
                  <SimpleTable title="Recent Invoices" headers={['Invoice #', 'Customer', 'Status', 'Total']} rows={detail.recentInvoices.map((i) => [i.invoiceNo, i.customer?.name || '-', i.status, `₹${Number(i.grandTotal).toLocaleString('en-IN')}`])} />
                  <SimpleTable title="Recent Purchases" headers={['Supplier Inv #', 'Supplier', 'Status', 'Total']} rows={detail.recentPurchases.map((p) => [p.supplierInvNo, p.supplier?.name || '-', p.paymentStatus, `₹${Number(p.grandTotal).toLocaleString('en-IN')}`])} />
                </div>
              </div>
            )}

            {activeTab === 'inventory' && (
              <div className="grid lg:grid-cols-2 gap-6">
                <SimpleTable
                  title={`Branch Inventory (${detail.inventories.length})`}
                  headers={['SKU', 'Product', 'Qty', 'Avg Cost']}
                  rows={detail.inventories.map((inv) => [inv.product.sku, inv.product.name, Number(inv.quantity), `₹${Number(inv.avgCost)}`])}
                />
                <SimpleTable
                  title={`Low-Stock Alerts (${detail.lowStockProducts.length})`}
                  headers={['SKU', 'Product', 'Current', 'Min Level']}
                  rows={detail.lowStockProducts.map((inv) => [inv.product.sku, inv.product.name, Number(inv.quantity), Number(inv.product.minStockLevel)])}
                />
                <SimpleTable
                  title="Product Performance"
                  headers={['SKU', 'Product', 'Qty Sold', 'Revenue']}
                  rows={detail.productPerformance.map((p) => [p.sku, p.name, p.qtySold, `₹${p.revenue.toLocaleString('en-IN')}`])}
                />
                <SimpleTable
                  title="Recent Stock Movements"
                  headers={['Product', 'Type', 'Qty', 'Balance']}
                  rows={detail.recentMovements.map((m) => [m.product?.name || '-', m.type, Number(m.quantity), Number(m.balanceAfter)])}
                />
              </div>
            )}

            {activeTab === 'staff' && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-bold text-sm">Branch Employees &amp; Sales Attribution</h2>
                  {detail.availableCompanyEmployees?.length > 0 && (
                    <form onSubmit={handleAssignEmployee} className="flex gap-2">
                      <select value={selectedEmpId} onChange={(e) => setSelectedEmpId(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] text-xs">
                        <option value="">Assign Employee...</option>
                        {detail.availableCompanyEmployees.map((emp) => <option key={emp.id} value={emp.id}>{emp.uid} — {emp.fullName}</option>)}
                      </select>
                      <button type="submit" className="px-3 h-9 rounded-xl bg-[#12B8A6] text-white text-xs font-semibold inline-flex items-center gap-1">
                        <UserPlus className="w-3.5 h-3.5" /> Assign
                      </button>
                    </form>
                  )}
                </div>
                <SimpleTable
                  title=""
                  headers={['UID', 'Name', 'Email', 'Sales Generated']}
                  rows={detail.employees.map((e) => [e.uid, e.fullName, e.email, `₹${(e.salesTotal || 0).toLocaleString('en-IN')}`])}
                />
              </div>
            )}

            {activeTab === 'parties' && (
              <div className="grid lg:grid-cols-2 gap-6">
                <SimpleTable title="Branch Customers" headers={['Code', 'Customer', 'Billed', 'Due']} rows={detail.customers.map((c) => [c.customerCode, c.name, `₹${c.totalBilled}`, `₹${c.balanceDue}`])} />
                <SimpleTable title="Branch Suppliers" headers={['Code', 'Supplier', 'Purchased', 'Payable']} rows={detail.suppliers.map((s) => [s.supplierCode, s.name, `₹${s.totalPurchased}`, `₹${s.balanceDue}`])} />
                <SimpleTable title="Pending Customer Invoices" headers={['Invoice #', 'Customer', 'Due']} rows={detail.pendingCustomerInvoices.map((i) => [i.invoiceNo, i.customer?.name || '-', `₹${Number(i.balanceDue)}`])} />
                <SimpleTable title="Pending Supplier Bills" headers={['Bill #', 'Supplier', 'Due']} rows={detail.pendingSupplierPurchases.map((p) => [p.supplierInvNo, p.supplier?.name || '-', `₹${Number(p.balanceDue)}`])} />
              </div>
            )}

            {activeTab === 'activity' && (
              <SimpleTable
                title="Branch Activity History"
                headers={['Action', 'User UID', 'Module', 'Timestamp']}
                rows={detail.activityHistory.map((a) => [a.action, a.userUid, a.module, new Date(a.createdAt).toLocaleString()])}
              />
            )}
          </>
        )}
      </div>
    </OwnerLayout>
  );
}

function MetricBox({ icon, label, value, sub }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
      <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">{icon}<span>{label}</span></div>
      <div className="text-xl font-bold">{value}</div>
      {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}

function Row({ label, value, bold = false, highlight = false }) {
  return (
    <div className={`flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 ${bold ? 'font-bold' : ''} ${highlight ? 'text-emerald-600 text-sm' : ''}`}>
      <span>{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}

function SimpleTable({ title, headers, rows }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 overflow-x-auto">
      {title && <h3 className="font-bold text-sm">{title}</h3>}
      {rows.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400">No records yet.</div>
      ) : (
        <table className="w-full text-xs">
          <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-slate-500">
            <tr>
              {headers.map((h) => <th key={h} className="p-2.5 text-left">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-slate-800">
            {rows.map((r, idx) => (
              <tr key={idx}>
                {r.map((cell, cIdx) => <td key={cIdx} className="p-2.5">{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
