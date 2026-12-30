import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowDownToLine, ArrowUpFromLine, CheckSquare, ClipboardCheck,
  IndianRupee, Package, PackagePlus, Receipt, ShoppingBag
} from 'lucide-react';
import EmployeeLayout from '../layouts/EmployeeLayout.jsx';
import EmployeeAttendanceWidget from '../components/hr/EmployeeAttendanceWidget.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import StatCard from '../components/ui/StatCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';

export default function EmployeeDashboard() {
  const { user } = useAuth();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/analytics/employee-overview')
      .then(({ data }) => setOverview(data))
      .catch((err) => setError(err.response?.data?.error?.message || 'Failed to load branch workspace'))
      .finally(() => setLoading(false));
  }, []);

  const cards = overview?.cards || {};
  const perms = user?.permissions || [];
  const isAccountant = (perms.includes('gst.view') || perms.includes('expense.manage')) && !perms.includes('billing.create');
  const isBranchManager = perms.includes('branch.manage') || perms.includes('staff.manage') || perms.includes('stock.inward');
  const roleBadge = isAccountant ? 'Accountant Workspace' : isBranchManager ? 'Branch Manager Control' : 'POS & Branch Operations';

  return (
    <EmployeeLayout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge={roleBadge}
          title={`${overview?.branch?.name || user?.assignedBranch?.name || 'Branch'} Dashboard`}
          subtitle={`Locked to assigned branch ${user?.assignedBranch?.branchCode || ''} • Staff UID ${user?.uid || ''}`}
          actions={
            <>
              {perms.includes('billing.create') && (
                <Link to="/employee/billing" className="erp-btn-primary">
                  <Receipt className="w-4 h-4" /> New GST Bill
                </Link>
              )}
              {perms.includes('stock.inward') && (
                <Link to="/employee/stock-inward" className="erp-btn-secondary">
                  <ArrowDownToLine className="w-4 h-4 text-[#12B8A6]" /> Stock Inward
                </Link>
              )}
              {(perms.includes('stock_request.create') || perms.includes('stock_request.view')) && (
                <Link to="/employee/request-stock" className="erp-btn-secondary">
                  <PackagePlus className="w-4 h-4 text-[#101827] dark:text-[#12B8A6]" /> Request Stock
                </Link>
              )}
              {perms.includes('stock_receipt.confirm') && (
                <Link to="/employee/receive-stock" className="erp-btn-navy">
                  <ClipboardCheck className="w-4 h-4 text-[#12B8A6]" /> Receive Stock
                </Link>
              )}
              {perms.includes('gst.view') && (
                <Link to="/employee/gst-ledgers" className="erp-btn-secondary">
                  <IndianRupee className="w-4 h-4 text-[#D6B46A]" /> GST Ledgers
                </Link>
              )}
            </>
          }
        />

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}

        <EmployeeAttendanceWidget />

        {/* Top 5 KPI Cards */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <StatCard accent="teal" icon={<IndianRupee className="w-4 h-4" />} label="Today's Sales" value={`₹${(cards.todaysSales || 0).toLocaleString('en-IN')}`} />
          <StatCard accent="navy" icon={<Receipt className="w-4 h-4" />} label="Total Bills Generated" value={cards.totalBillsGenerated || 0} sub={`${cards.myBillsCount || 0} by you`} />
          <StatCard accent="gold" icon={<ShoppingBag className="w-4 h-4" />} label="Total Products" value={cards.totalProducts || 0} />
          <StatCard accent="teal" icon={<Package className="w-4 h-4" />} label="Total Stock" value={cards.totalStockQty || 0} />
          <StatCard accent="gold" danger={(cards.lowStockCount || 0) > 0} icon={<AlertTriangle className="w-4 h-4" />} label="Low-Stock Products" value={cards.lowStockCount || 0} />
        </div>

        {loading ? (
          <div className="h-56 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : (
          <div className="grid lg:grid-cols-2 gap-6">
            {/* Low Stock Products */}
            <Panel title="Low-Stock Products" icon={<AlertTriangle className="w-4 h-4 text-amber-600" />}>
              {(overview?.lowStockProducts || []).length === 0 ? (
                <EmptyMsg text="All products in your branch are adequately stocked." />
              ) : (
                <div className="space-y-2 text-xs">
                  {overview.lowStockProducts.map((p) => (
                    <div key={p.productId} className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/60 flex justify-between">
                      <div>
                        <span className="font-semibold">{p.name}</span> <span className="font-mono text-slate-500">({p.sku})</span>
                      </div>
                      <span className="font-bold text-amber-800">{p.quantity} / {p.minStockLevel} {p.unitSymbol}</span>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            {/* Pending Tasks */}
            <Panel title={`Pending Tasks (${cards.pendingTasksCount || 0})`} icon={<CheckSquare className="w-4 h-4 text-[#12B8A6]" />}>
              {(overview?.pendingTasks || []).length === 0 ? (
                <EmptyMsg text="No pending draft invoices or unread tasks." />
              ) : (
                <div className="space-y-2 text-xs">
                  {overview.pendingTasks.map((t) => (
                    <div key={t.id} className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex justify-between gap-3">
                      <div>
                        <div className="font-semibold">{t.title}</div>
                        <div className="text-[#64748B]">{t.subtitle}</div>
                      </div>
                      <span className="text-[10px] font-mono text-[#64748B]">{new Date(t.createdAt).toLocaleDateString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            {/* Recently Sold Products */}
            <Panel title="Recently Sold Products" icon={<Receipt className="w-4 h-4 text-[#12B8A6]" />}>
              {(overview?.recentlySoldProducts || []).length === 0 ? (
                <EmptyMsg text="No recent sales recorded in this branch." />
              ) : (
                <div className="divide-y dark:divide-slate-800 text-xs">
                  {overview.recentlySoldProducts.map((s, idx) => (
                    <div key={idx} className="py-2 flex justify-between">
                      <span><span className="font-mono font-semibold text-[#12B8A6]">{s.invoiceNo}</span> • {s.name} (x{s.quantity})</span>
                      <span className="font-semibold">₹{s.lineTotal.toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            {/* Recent Stock Inward & Outward */}
            <Panel title="Recent Stock Inward & Outward" icon={<ArrowUpFromLine className="w-4 h-4 text-[#D6B46A]" />}>
              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="font-semibold text-emerald-700 mb-2">Stock Inward</div>
                  {(overview?.recentStockInward || []).length === 0 ? (
                    <div className="text-slate-400">No inward records yet.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {overview.recentStockInward.map((m) => (
                        <div key={m.id} className="p-2 rounded-lg bg-[#F7F8FA] dark:bg-slate-800 flex justify-between">
                          <span className="truncate">{m.product?.name}</span>
                          <span className="font-mono font-bold text-emerald-700">+{Number(m.quantity)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <div className="font-semibold text-rose-700 mb-2">Stock Outward</div>
                  {(overview?.recentStockOutward || []).length === 0 ? (
                    <div className="text-slate-400">No outward records yet.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {overview.recentStockOutward.map((m) => (
                        <div key={m.id} className="p-2 rounded-lg bg-[#F7F8FA] dark:bg-slate-800 flex justify-between">
                          <span className="truncate">{m.product?.name}</span>
                          <span className="font-mono font-bold text-rose-700">-{Number(m.quantity)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Panel>
          </div>
        )}
      </div>
    </EmployeeLayout>
  );
}

function Panel({ title, icon, children }) {
  return (
    <div className="erp-card p-5 space-y-3">
      <div className="flex items-center gap-2 font-display font-bold text-sm text-[#101827] dark:text-white">{icon}<span>{title}</span></div>
      {children}
    </div>
  );
}

function EmptyMsg({ text }) {
  return <div className="py-6 text-center text-xs text-[#64748B]">{text}</div>;
}
