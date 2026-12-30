import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';
import {
  AlertTriangle, Building2, Check, CreditCard, Eye, IndianRupee, Package,
  Plus, Receipt, ShieldCheck, ShoppingCart, TrendingUp, Truck, UserCheck, Users, Warehouse, X
} from 'lucide-react';
import OwnerLayout from '../layouts/OwnerLayout.jsx';
import EmptyState from '../components/EmptyState.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import StatCard from '../components/ui/StatCard.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { api } from '../services/api.js';

const PIE_COLORS = ['#12B8A6', '#101827', '#D6B46A', '#17243A', '#64748B', '#059669'];

export default function OwnerDashboard() {
  const [branches, setBranches] = useState([]);
  const [overview, setOverview] = useState(null);
  const [warehouseOverview, setWarehouseOverview] = useState(null);
  const [hrSummary, setHrSummary] = useState(null);
  const [requests, setRequests] = useState([]);
  const [branchMap, setBranchMap] = useState({});
  const [search, setSearch] = useState('');

  // Analytics Filters
  const [dateRange, setDateRange] = useState('THIS_MONTH');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const [brRes, ovRes, reqRes, whRes, hrRes] = await Promise.all([
        api.get('/branches'),
        api.get('/analytics/owner-overview', {
          params: {
            dateRange,
            ...(dateRange === 'CUSTOM' && customStart ? { startDate: customStart } : {}),
            ...(dateRange === 'CUSTOM' && customEnd ? { endDate: customEnd } : {}),
            branchId: branchFilter,
            ...(employeeFilter ? { employeeUid: employeeFilter } : {}),
            ...(productFilter ? { productId: productFilter } : {})
          }
        }),
        api.get('/auth/pending-requests'),
        api.get('/warehouse/overview', { params: { warehouseId: branchFilter } }).catch(() => ({ data: null })),
        api.get('/hr/dashboard', { params: branchFilter !== 'ALL' ? { branchId: branchFilter } : {} }).catch(() => ({ data: null }))
      ]);
      setBranches(brRes.data);
      setOverview(ovRes.data);
      setRequests(reqRes.data);
      setWarehouseOverview(whRes.data);
      setHrSummary(hrRes.data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load dashboard analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [dateRange, customStart, customEnd, branchFilter, employeeFilter, productFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleApprove = async (reqId) => {
    setError('');
    setNotice('');
    const chosenBranchId = branchMap[reqId] || branches[0]?.id;
    if (!chosenBranchId) {
      return setError('Create at least one branch before approving an employee.');
    }
    try {
      const { data } = await api.post(`/auth/requests/${reqId}/approve`, { branchId: chosenBranchId });
      setNotice(data.activationInstructions);
      loadDashboard();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Approval failed');
    }
  };

  const handleReject = async (reqId) => {
    setError('');
    try {
      await api.post(`/auth/requests/${reqId}/reject`, { reason: 'Rejected by Company Owner' });
      loadDashboard();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Rejection failed');
    }
  };

  const filteredBranches = branches.filter((b) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return b.name.toLowerCase().includes(q) || b.branchCode.toLowerCase().includes(q) || b.city.toLowerCase().includes(q);
  });

  const kpis = overview?.kpis || {};
  const pendingList = requests.filter((r) => r.status === 'PENDING_APPROVAL');

  return (
    <OwnerLayout
      searchQuery={search}
      onSearchChange={setSearch}
      dateRange={dateRange}
      onDateRangeChange={setDateRange}
    >
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Executive Header */}
        <PageHeader
          badge="Executive Command Center"
          title="Executive Business Intelligence"
          subtitle="Real-time company-wide & branch-scoped PostgreSQL analytics across retail, wholesale, warehouse, and factory ops"
          actions={
            <Link to="/owner/branches" className="erp-btn-primary">
              <Plus className="w-4 h-4" /> Add Branch
            </Link>
          }
        />

        {/* Enterprise Slicer Bar */}
        <div className="erp-card p-3.5 flex flex-wrap items-center gap-3 text-xs">
          <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="erp-input w-auto font-medium">
            <option value="ALL">All Branches</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.branchCode} — {b.name}</option>)}
          </select>

          <select value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)} className="erp-input w-auto">
            <option value="">All Employees</option>
            {(overview?.filterOptions?.employees || []).map((emp) => (
              <option key={emp.uid} value={emp.uid}>{emp.uid} — {emp.fullName}</option>
            ))}
          </select>

          <select value={productFilter} onChange={(e) => setProductFilter(e.target.value)} className="erp-input w-auto">
            <option value="">All Products</option>
            {(overview?.filterOptions?.products || []).map((p) => (
              <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>
            ))}
          </select>

          {dateRange === 'CUSTOM' && (
            <div className="flex items-center gap-2">
              <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="erp-input w-auto" />
              <span className="text-[#64748B]">to</span>
              <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="erp-input w-auto" />
            </div>
          )}

          <span className="ml-auto text-[11px] font-bold text-[#101827] bg-[#12B8A6]/15 border border-[#12B8A6]/30 dark:text-[#12B8A6] px-3 py-1 rounded-full">
            {overview?.period?.label || 'This Month'}
          </span>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3.5 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs font-medium">{notice}</div>}

        {/* Top Power BI KPI Strip */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          <StatCard accent="teal" icon={<IndianRupee className="w-4 h-4" />} label="Customer Sales" value={`₹${(kpis.totalCompanyCustomerSales ?? kpis.totalRevenue ?? 0).toLocaleString('en-IN')}`} sub={`${kpis.invoiceCount || 0} Invoices (No Transfers)`} />
          <StatCard accent="teal" icon={<TrendingUp className="w-4 h-4" />} label="Net Profit (COGS)" value={`₹${(kpis.netProfit || 0).toLocaleString('en-IN')}`} sub={`Gross ₹${(kpis.grossProfit || 0).toLocaleString('en-IN')}`} />
          <StatCard accent="gold" icon={<ShoppingCart className="w-4 h-4" />} label="Purchases" value={`₹${(kpis.totalPurchases || 0).toLocaleString('en-IN')}`} sub={`GST ₹${(kpis.gstCollected || 0).toLocaleString('en-IN')}`} />
          <StatCard accent="navy" icon={<Package className="w-4 h-4" />} label="Total Inventory Value" value={`₹${(kpis.totalInventoryValue ?? kpis.inventoryValue ?? 0).toLocaleString('en-IN')}`} sub={`${kpis.lowStockCount || 0} Low • ${kpis.outOfStockCount || 0} Out`} />
          <StatCard accent="gold" danger={(kpis.totalReceivables || 0) > 0} icon={<CreditCard className="w-4 h-4" />} label="Pending Dues" value={`₹${(kpis.totalReceivables || 0).toLocaleString('en-IN')}`} sub={`Payable ₹${(kpis.totalPayables || 0).toLocaleString('en-IN')}`} />
          <StatCard accent="navy" icon={<Users className="w-4 h-4" />} label="Active Staff" value={`${kpis.activeStaff || 0}/${kpis.totalStaff || 0}`} sub={`${kpis.pendingApprovals || 0} Pending`} />
        </div>

        {/* Separated Channel, Stock & Internal Transfer Breakdown */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-3 text-xs">
          <div className="erp-card p-3.5">
            <p className="text-[10px] font-medium text-[#64748B]">Branch Customer Sales</p>
            <p className="font-display font-bold text-sm mt-1">₹{(kpis.branchCustomerSales || 0).toLocaleString('en-IN')}</p>
          </div>
          <div className="rounded-2xl border border-[#12B8A6]/30 bg-[#12B8A6]/8 dark:bg-[#12B8A6]/10 p-3.5">
            <p className="text-[10px] text-[#0e9384] dark:text-[#12B8A6] font-bold">Warehouse Direct Sales</p>
            <p className="font-display font-bold text-sm mt-1 text-[#101827] dark:text-white">₹{(kpis.warehouseDirectCustomerSales || 0).toLocaleString('en-IN')}</p>
          </div>
          <div className="erp-card p-3.5">
            <p className="text-[10px] font-medium text-[#64748B]">Internal Transfers (Cost)</p>
            <p className="font-display font-bold text-sm mt-1">₹{(kpis.totalInternalStockTransfers || 0).toLocaleString('en-IN')}</p>
          </div>
          <div className="erp-card p-3.5">
            <p className="text-[10px] font-medium text-[#64748B]">Warehouse Stock Qty</p>
            <p className="font-display font-bold text-sm mt-1">{(kpis.totalWarehouseStock || 0).toLocaleString('en-IN')}</p>
          </div>
          <div className="erp-card p-3.5">
            <p className="text-[10px] font-medium text-[#64748B]">Branch Stock Qty</p>
            <p className="font-display font-bold text-sm mt-1">{(kpis.totalBranchStock || 0).toLocaleString('en-IN')}</p>
          </div>
          <div className="erp-card p-3.5">
            <p className="text-[10px] font-medium text-[#64748B]">Returns &amp; Adjustments</p>
            <p className="font-display font-bold text-sm mt-1">{kpis.totalCustomerReturns || 0} Ret • {kpis.totalStockAdjustments || 0} Adj</p>
          </div>
        </div>

        {/* Interactive Recharts Row */}
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 erp-card p-5">
            <h2 className="font-display font-bold text-sm mb-4 text-[#101827] dark:text-white">Sales, Purchases &amp; Profit Trend</h2>
            {(overview?.trend || []).length === 0 ? (
              <div className="h-64 flex items-center justify-center text-xs text-[#64748B]">
                No sales or purchase transactions in the selected period yet.
              </div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={overview.trend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Area type="monotone" dataKey="sales" name="Sales (₹)" stroke="#101827" fill="#cbd5e1" strokeWidth={2} />
                    <Area type="monotone" dataKey="profit" name="Profit (₹)" stroke="#12B8A6" fill="#ccfbf1" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 erp-card p-5">
            <h2 className="font-display font-bold text-sm mb-4 text-[#101827] dark:text-white">Payment Mode Breakdown</h2>
            {(overview?.paymentBreakdown || []).length === 0 ? (
              <div className="h-64 flex items-center justify-center text-xs text-[#64748B]">
                Payment distribution will appear as invoices are confirmed.
              </div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={overview.paymentBreakdown} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3}>
                      {overview.paymentBreakdown.map((entry, idx) => (
                        <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        {/* Branch-wise Comparison BarChart */}
        {(overview?.branchComparison || []).length > 0 && (
          <div className="erp-card p-5">
            <h2 className="font-display font-bold text-sm mb-4 text-[#101827] dark:text-white">Branch-Wise Performance Comparison</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview.branchComparison}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="sales" name="Sales (₹)" fill="#12B8A6" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="purchases" name="Purchases (₹)" fill="#D6B46A" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="stockValue" name="Stock Value (₹)" fill="#101827" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Section 12: Warehouse & Stock Distribution */}
        {warehouseOverview && (
          <div className="space-y-4 erp-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#101827] text-[#12B8A6] flex items-center justify-center">
                  <Warehouse className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-[#101827] dark:text-white">Warehouse &amp; Stock Distribution</h2>
                  <p className="text-[11px] text-[#64748B]">Live warehouse inventory, branch requests, goods in transit, and unresolved discrepancy alerts.</p>
                </div>
              </div>
              <Link to="/owner/warehouses" className="erp-btn-navy">
                Open Warehouse Hub
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800"><span className="text-[10px] text-[#64748B]">Total Warehouses</span><p className="text-base font-bold">{warehouseOverview.kpis.totalWarehouses}</p></div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800"><span className="text-[10px] text-[#64748B]">Warehouse Stock</span><p className="text-base font-bold">{warehouseOverview.kpis.totalAvailableStock}</p></div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800"><span className="text-[10px] text-[#64748B]">Stock Requests</span><p className="text-base font-bold">{warehouseOverview.kpis.totalStockRequests} ({warehouseOverview.kpis.pendingBranchRequests} pend)</p></div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800"><span className="text-[10px] text-[#64748B]">Total Dispatches</span><p className="text-base font-bold">{warehouseOverview.kpis.totalDispatches}</p></div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800"><span className="text-[10px] text-[#64748B]">In Transit</span><p className="text-base font-bold text-[#12B8A6]">{warehouseOverview.kpis.productsInTransit}</p></div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800"><span className="text-[10px] text-[#64748B]">Pending Receipts</span><p className="text-base font-bold text-amber-600">{warehouseOverview.kpis.pendingReceipts}</p></div>
              <div className={`p-3 rounded-xl ${warehouseOverview.kpis.totalShortages > 0 ? 'bg-rose-50 border border-rose-200' : 'bg-[#F7F8FA] dark:bg-slate-800'}`}><span className="text-[10px] text-[#64748B]">Total Shortages</span><p className="text-base font-bold text-rose-600">{warehouseOverview.kpis.totalShortages}</p></div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800"><span className="text-[10px] text-[#64748B]">Total Excess</span><p className="text-base font-bold text-amber-600">{warehouseOverview.kpis.totalExcess}</p></div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800"><span className="text-[10px] text-[#64748B]">Damaged Stock</span><p className="text-base font-bold text-orange-600">{warehouseOverview.kpis.damagedProducts}</p></div>
              <div className={`p-3 rounded-xl ${warehouseOverview.kpis.openDiscrepanciesCount > 0 ? 'bg-rose-50 border border-rose-200' : 'bg-[#F7F8FA] dark:bg-slate-800'}`}><span className="text-[10px] text-[#64748B]">Open Discrepancies</span><p className="text-base font-bold text-rose-600">{warehouseOverview.kpis.openDiscrepanciesCount}</p></div>
            </div>

            {(warehouseOverview.warehouseComparison?.length > 0 || warehouseOverview.branchDistribution?.length > 0) && (
              <div className="grid lg:grid-cols-2 gap-5 pt-2">
                {warehouseOverview.warehouseComparison?.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold mb-2 text-[#101827] dark:text-white">Warehouse Stock vs. Dispatched</h3>
                    <div className="h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={warehouseOverview.warehouseComparison}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                          <YAxis tick={{ fontSize: 10 }} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 10 }} />
                          <Bar dataKey="availableQty" name="Available Qty" fill="#101827" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="dispatchedQty" name="Dispatched Qty" fill="#12B8A6" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
                {warehouseOverview.branchDistribution?.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold mb-2 text-[#101827] dark:text-white">Branch Stock Distribution (Sellable vs. In-Transit)</h3>
                    <div className="h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={warehouseOverview.branchDistribution}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                          <YAxis tick={{ fontSize: 10 }} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 10 }} />
                          <Bar dataKey="availableQty" name="Sellable Qty" fill="#12B8A6" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="inTransitQty" name="In Transit" fill="#D6B46A" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="damagedQty" name="Damaged" fill="#F43F5E" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>
            )}

            {(warehouseOverview.branchWiseShortages || []).length > 0 && (
              <div className="border border-rose-200 rounded-xl overflow-x-auto">
                <div className="p-3 bg-rose-50/70 border-b border-rose-200 flex items-center justify-between text-xs font-bold text-rose-800">
                  <span className="inline-flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> Unresolved Stock Discrepancies ({warehouseOverview.branchWiseShortages.length})</span>
                  <Link to="/owner/warehouses" className="underline">Review &amp; Resolve</Link>
                </div>
                <table className="w-full text-xs">
                  <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
                    <tr>
                      <th className="erp-th">Discrepancy</th>
                      <th className="erp-th">Warehouse → Branch</th>
                      <th className="erp-th">Product</th>
                      <th className="erp-th text-right">Variance</th>
                      <th className="erp-th text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {warehouseOverview.branchWiseShortages.slice(0, 5).map((d) => (
                      <tr key={d.id} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-slate-800/40">
                        <td className="p-3 font-mono font-semibold text-rose-600">{d.discrepancyNo}</td>
                        <td className="p-3">{d.warehouse?.name} → {d.destinationBranch?.name}</td>
                        <td className="p-3">{d.product?.name}</td>
                        <td className="p-3 text-right font-bold text-rose-600">{d.type}: {Number(d.shortageQty) || Number(d.excessQty) || Number(d.damagedQty)}</td>
                        <td className="p-3 text-center"><StatusBadge status={d.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Dynamic Branch-Wise Dashboard Cards */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#101827] dark:text-white">Company Branches ({filteredBranches.length})</h2>
            <Link to="/owner/branches" className="text-xs font-semibold text-[#12B8A6] hover:underline">
              Manage Branches
            </Link>
          </div>

          {loading ? (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((i) => <div key={i} className="h-56 rounded-2xl bg-white border border-slate-200 animate-pulse" />)}
            </div>
          ) : filteredBranches.length === 0 ? (
            <EmptyState
              icon={<Building2 className="w-6 h-6" />}
              title="No Active Branches Yet"
              description="Add your first branch to unlock branch-wise sales, stock valuation, and employee assignments."
              action={<Link to="/owner/branches" className="erp-btn-primary">Add Branch</Link>}
            />
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredBranches.map((b) => (
                <div key={b.id} className="erp-card p-5 hover:border-[#12B8A6]/40 hover:shadow-md transition flex flex-col justify-between space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display font-bold text-base text-[#101827] dark:text-white">{b.name}</h3>
                        <p className="text-xs text-[#64748B]">{b.city}, {b.state}</p>
                      </div>
                      <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-[#101827] text-[#12B8A6]">{b.branchCode}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                        <div className="text-[10px] text-[#64748B]">Total Sales</div>
                        <div className="font-bold">₹{(b.metrics?.totalSales || 0).toLocaleString('en-IN')}</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                        <div className="text-[10px] text-[#64748B]">Total Profit</div>
                        <div className="font-bold text-[#12B8A6]">₹{(b.metrics?.totalProfit || 0).toLocaleString('en-IN')}</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                        <div className="text-[10px] text-[#64748B]">Total Purchases</div>
                        <div className="font-bold">₹{(b.metrics?.totalPurchases || 0).toLocaleString('en-IN')}</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                        <div className="text-[10px] text-[#64748B]">Stock Value</div>
                        <div className="font-bold">₹{(b.metrics?.stockValue || 0).toLocaleString('en-IN')}</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                        <div className="text-[10px] text-[#64748B]">Total Products</div>
                        <div className="font-bold">{b.metrics?.totalProducts || 0}</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                        <div className="text-[10px] text-[#64748B]">Pending Payments</div>
                        <div className="font-bold text-amber-600">₹{(b.metrics?.pendingPayments || 0).toLocaleString('en-IN')}</div>
                      </div>
                    </div>
                  </div>

                  <Link
                    to={`/owner/branches/${b.id}`}
                    className="erp-btn-navy w-full"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#12B8A6]" /> View Details
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Module 5: Enterprise Staff, Expense & Supplier Analytics */}
        <div className="grid lg:grid-cols-3 gap-5">
          {/* Staff Analytics */}
          <div className="erp-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm flex items-center gap-2">
                <Users className="w-4 h-4 text-[#12B8A6]" /> Staff &amp; Role Analytics
              </h2>
              <div className="flex items-center gap-2 text-xs">
                <Link to="/owner/employees" className="text-[#12B8A6] font-semibold hover:underline">Staff</Link>
                <span className="text-slate-300">|</span>
                <Link to="/owner/roles" className="text-[#101827] dark:text-slate-200 font-semibold hover:underline">Roles</Link>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                <div className="text-[10px] text-[#64748B]">Total Staff</div>
                <div className="text-lg font-extrabold">{overview?.staffAnalytics?.totalStaff || 0}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30">
                <div className="text-[10px] text-emerald-700">Active / Inactive</div>
                <div className="text-lg font-extrabold text-emerald-700">
                  {overview?.staffAnalytics?.activeStaff || 0}{' '}
                  <span className="text-xs font-medium text-rose-500">/ {overview?.staffAnalytics?.inactiveStaff || 0}</span>
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                <div className="text-[10px] text-[#64748B]">Branch Managers</div>
                <div className="text-base font-bold text-[#101827] dark:text-white">{overview?.staffAnalytics?.branchManagersCount || 0}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#12B8A6]/10">
                <div className="text-[10px] text-[#0e9384] flex items-center gap-1"><ShieldCheck className="w-3 h-3" /> Custom Roles</div>
                <div className="text-base font-bold text-[#0e9384]">
                  {overview?.staffAnalytics?.customRolesCount || 0}{' '}
                  <span className="text-[10px] font-normal text-[#64748B]">({overview?.staffAnalytics?.totalRolesCount || 0} total)</span>
                </div>
              </div>
            </div>
            {(overview?.staffAnalytics?.branchWiseStaff || []).length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#64748B]">Branch-Wise Staff</div>
                <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {overview.staffAnalytics.branchWiseStaff.map((bs) => (
                    <div key={bs.branchId} className="py-1.5 flex items-center justify-between">
                      <span className="truncate font-medium">{bs.name} <span className="text-[10px] text-slate-400">({bs.branchType === 'WAREHOUSE' ? 'WH' : 'BR'})</span></span>
                      <span className="font-mono font-bold">{bs.activeStaff}/{bs.totalStaff}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Expense Analytics */}
          <div className="erp-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm flex items-center gap-2">
                <Receipt className="w-4 h-4 text-rose-600" /> Expense Analytics
              </h2>
              <Link to="/owner/expenses" className="text-xs font-semibold text-[#12B8A6] hover:underline">Manage &amp; Approve</Link>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                <div className="text-[10px] text-[#64748B]">Today&apos;s Expenses</div>
                <div className="text-lg font-extrabold">₹{(overview?.expenseAnalytics?.todayExpenses || 0).toLocaleString('en-IN')}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30">
                <div className="text-[10px] text-rose-700">Period Total</div>
                <div className="text-lg font-extrabold text-rose-700">₹{(overview?.expenseAnalytics?.periodTotalExpenses || 0).toLocaleString('en-IN')}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                <div className="text-[10px] text-[#64748B]">Branch vs Warehouse</div>
                <div className="text-xs font-bold mt-0.5">
                  BR: ₹{(overview?.expenseAnalytics?.branchTotalExpenses || 0).toLocaleString('en-IN')}<br />
                  WH: ₹{(overview?.expenseAnalytics?.warehouseTotalExpenses || 0).toLocaleString('en-IN')}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30">
                <div className="text-[10px] text-amber-700">Pending Approvals</div>
                <div className="text-lg font-extrabold text-amber-700">{overview?.expenseAnalytics?.pendingApprovalCount || 0}</div>
              </div>
            </div>
            {(overview?.expenseAnalytics?.topCategories || []).length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#64748B]">Top Expense Categories</div>
                <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {overview.expenseAnalytics.topCategories.map((c) => (
                    <div key={c.category} className="py-1.5 flex items-center justify-between">
                      <span className="truncate font-medium">{c.category} ({c.count})</span>
                      <span className="font-semibold text-rose-600">₹{(c.amount || 0).toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Supplier & Warehouse Supply Analytics */}
          <div className="erp-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#12B8A6]" /> Supplier Supply Analytics
              </h2>
              <div className="flex items-center gap-2 text-xs">
                <Link to="/owner/suppliers" className="text-[#12B8A6] font-semibold hover:underline">Directory</Link>
                <span className="text-slate-300">|</span>
                <Link to="/owner/supplier-history" className="text-[#101827] dark:text-slate-200 font-semibold hover:underline">History</Link>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                <div className="text-[10px] text-[#64748B]">Active Suppliers</div>
                <div className="text-lg font-extrabold">{overview?.supplierAnalytics?.totalSuppliers || 0}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#12B8A6]/10">
                <div className="text-[10px] text-[#0e9384]">External Purchase Value</div>
                <div className="text-lg font-extrabold text-[#0e9384]">₹{(overview?.supplierAnalytics?.totalSupplyValue || 0).toLocaleString('en-IN')}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                <div className="text-[10px] text-[#64748B]">Supply Entries</div>
                <div className="text-base font-bold">{overview?.supplierAnalytics?.totalSupplyTransactions || 0}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                <div className="text-[10px] text-[#64748B]">Qty Supplied</div>
                <div className="text-base font-bold text-[#101827] dark:text-white">{(overview?.supplierAnalytics?.totalSupplyQty || 0).toLocaleString('en-IN')}</div>
              </div>
            </div>
            {(overview?.supplierAnalytics?.topSuppliers || []).length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#64748B]">Top Suppliers (Excl. Internal Transfers)</div>
                <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {overview.supplierAnalytics.topSuppliers.slice(0, 5).map((s, idx) => (
                    <div key={`${s.supplierId || s.name}-${idx}`} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{s.name} ({s.transactionCount})</span>
                      <span className="font-semibold text-[#12B8A6] shrink-0">₹{(s.totalValue || 0).toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* HR & Payroll Snapshot */}
        {hrSummary && (
          <div className="erp-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-sm flex items-center gap-2">
                <Users className="w-4 h-4 text-[#12B8A6]" /> HR, Attendance &amp; Payroll Snapshot
              </h2>
              <div className="flex flex-wrap gap-3 text-xs font-semibold">
                <Link to="/owner/hr/dashboard" className="text-[#12B8A6] hover:underline">HR Dashboard</Link>
                <Link to="/owner/hr/attendance-approvals" className="text-amber-700 hover:underline">Approvals ({hrSummary.kpis?.pendingAttendanceApprovals || 0})</Link>
                <Link to="/owner/hr/leaves" className="text-[#101827] dark:text-slate-200 hover:underline">Leaves ({hrSummary.kpis?.pendingLeaveApprovals || 0})</Link>
                <Link to="/owner/hr/payroll" className="text-emerald-600 hover:underline">Payroll</Link>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                <div className="text-[10px] text-[#64748B]">Present Today</div>
                <div className="text-base font-extrabold text-emerald-600">{hrSummary.kpis?.presentToday || 0}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                <div className="text-[10px] text-[#64748B]">Absent Today</div>
                <div className="text-base font-extrabold text-rose-600">{hrSummary.kpis?.absentToday || 0}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                <div className="text-[10px] text-[#64748B]">On Leave Today</div>
                <div className="text-base font-extrabold text-[#101827] dark:text-white">{hrSummary.kpis?.onLeaveToday || 0}</div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30">
                <div className="text-[10px] text-amber-700">Pending Attendance</div>
                <div className="text-base font-extrabold text-amber-700">{hrSummary.kpis?.pendingAttendanceApprovals || 0}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                <div className="text-[10px] text-[#64748B]">Monthly Salary Base</div>
                <div className="text-base font-extrabold">₹{(hrSummary.kpis?.totalMonthlySalary || 0).toLocaleString('en-IN')}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#12B8A6]/10">
                <div className="text-[10px] text-[#0e9384]">Paid / Pending</div>
                <div className="text-xs font-bold text-[#101827] dark:text-white mt-0.5">
                  ₹{(hrSummary.kpis?.totalSalaryPaid || 0).toLocaleString('en-IN')} / ₹{(hrSummary.kpis?.pendingSalaryPayments || 0).toLocaleString('en-IN')}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Pending Employee Approvals */}
        <div className="erp-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-sm flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#12B8A6]" /> Pending Employee Approvals ({pendingList.length})
            </h2>
            <Link to="/owner/pending-registrations" className="text-xs font-semibold text-[#12B8A6] hover:underline">Open Queue</Link>
          </div>

          {pendingList.length === 0 ? (
            <div className="py-5 text-center text-xs text-[#64748B]">No pending employee registration requests.</div>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {pendingList.map((reqItem) => (
                <div key={reqItem.id} className="p-3.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{reqItem.fullName}</span>
                    <StatusBadge status="PENDING" />
                  </div>
                  <div className="text-[#64748B]">{reqItem.email} • {reqItem.mobile}</div>
                  <div className="flex items-center gap-2 pt-1">
                    <select
                      value={branchMap[reqItem.id] || reqItem.requestedBranchId || branches[0]?.id || ''}
                      onChange={(e) => setBranchMap({ ...branchMap, [reqItem.id]: e.target.value })}
                      className="erp-input flex-1 h-8 text-xs"
                    >
                      {branches.map((b) => <option key={b.id} value={b.id}>{b.branchCode} — {b.name}</option>)}
                    </select>
                    <button onClick={() => handleApprove(reqItem.id)} className="px-2.5 h-8 rounded-lg bg-[#12B8A6] hover:bg-[#0e9f90] text-white font-semibold inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button onClick={() => handleReject(reqItem.id)} className="px-2.5 h-8 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1">
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </OwnerLayout>
  );
}
