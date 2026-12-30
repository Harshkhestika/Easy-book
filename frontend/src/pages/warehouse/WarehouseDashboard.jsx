import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, ClipboardCheck, ClipboardList, Layers,
  Package, Send, ShieldAlert, TrendingUp, Truck, Warehouse
} from 'lucide-react';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmployeeAttendanceWidget from '../../components/hr/EmployeeAttendanceWidget.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';
import { getSocket } from '../../services/socket.js';

export default function WarehouseDashboard() {
  const { user } = useAuth();
  const perms = user?.permissions || [];
  const isWhManager = user?.userType === 'OWNER' || perms.includes('warehouse.manage') || perms.includes('stock_request.approve') || perms.includes('dispatch.create');
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/warehouse/overview');
      setOverview(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load warehouse dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const socket = getSocket();
    if (!socket) return undefined;
    const onRefresh = () => loadData();
    socket.on('warehouse:request_updated', onRefresh);
    socket.on('warehouse:dispatch_created', onRefresh);
    socket.on('warehouse:receipt_confirmed', onRefresh);
    socket.on('warehouse:discrepancy_updated', onRefresh);
    return () => {
      socket.off('warehouse:request_updated', onRefresh);
      socket.off('warehouse:dispatch_created', onRefresh);
      socket.off('warehouse:receipt_confirmed', onRefresh);
      socket.off('warehouse:discrepancy_updated', onRefresh);
    };
  }, []);

  const k = overview?.kpis || {};

  return (
    <WarehouseLayout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge={isWhManager ? 'Warehouse Manager Hub' : 'Warehouse Operations Staff'}
          title="Warehouse Operations Dashboard"
          subtitle="Live warehouse inventory, incoming branch stock requests, dispatches, goods in transit, and shortage alerts."
          actions={
            <>
              <Link to="/warehouse/requests" className="erp-btn-primary">
                <ClipboardList className="w-4 h-4" /> Review Requests ({k.pendingBranchRequests || 0})
              </Link>
              <Link to="/warehouse/dispatches" className="erp-btn-secondary">
                <Send className="w-4 h-4 text-[#12B8A6]" /> Dispatch Queue ({k.pendingDispatches || 0})
              </Link>
              <Link to="/warehouse/sales" className="erp-btn-navy">
                <Package className="w-4 h-4 text-[#D6B46A]" /> Warehouse Direct Sale
              </Link>
            </>
          }
        />

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}

        <EmployeeAttendanceWidget />

        {/* All 11 Required Warehouse KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3.5">
          <StatCard accent="navy" icon={<Package className="w-4 h-4" />} label="Total Products" value={k.totalProducts || 0} />
          <StatCard accent="teal" icon={<Layers className="w-4 h-4" />} label="Available Stock" value={k.totalAvailableStock || 0} />
          <StatCard accent="gold" icon={<TrendingUp className="w-4 h-4" />} label="Total Stock Value" value={`₹${Number(k.totalStockValue || 0).toLocaleString('en-IN')}`} />
          <StatCard accent="teal" icon={<Send className="w-4 h-4" />} label="Products Dispatched" value={k.totalProductsDispatched || 0} />
          <StatCard accent="gold" icon={<Warehouse className="w-4 h-4" />} label="Pending Dispatches" value={k.pendingDispatches || 0} />
          <StatCard accent="navy" icon={<Truck className="w-4 h-4" />} label="Products in Transit" value={k.productsInTransit || 0} />
          <StatCard accent="teal" icon={<ClipboardList className="w-4 h-4" />} label="Pending Requests" value={k.pendingBranchRequests || 0} />
          <StatCard accent="navy" icon={<ClipboardCheck className="w-4 h-4" />} label="Pending Receipts" value={k.pendingReceipts || 0} />
          <StatCard danger={k.shortageReportsCount > 0} icon={<ShieldAlert className="w-4 h-4" />} label="Shortage Reports" value={k.shortageReportsCount || 0} />
          <StatCard danger={k.damagedProducts > 0} icon={<AlertTriangle className="w-4 h-4" />} label="Damaged Products" value={k.damagedProducts || 0} />
          <StatCard danger={k.lowStockCount > 0} icon={<AlertTriangle className="w-4 h-4" />} label="Low Stock Alerts" value={k.lowStockCount || 0} />
        </div>

        {loading ? (
          <div className="h-64 rounded-2xl bg-white border animate-pulse" />
        ) : (
          <div className="space-y-6">
            {/* Section 8A: Branch-Wise Shortage & Discrepancy Reports */}
            <div className="erp-card overflow-hidden border-rose-200/80 dark:border-slate-800">
              <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600" />
                  <h2 className="font-display text-sm font-bold text-[#101827] dark:text-white">Branch-Wise Shortage &amp; Discrepancy Reports</h2>
                </div>
                <Link to="/warehouse/discrepancies" className="text-xs font-semibold text-[#12B8A6] hover:underline inline-flex items-center gap-1">
                  Investigate All <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              {(overview?.branchWiseShortages || []).length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">No open shortages, excess, or damaged stock discrepancies.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
                      <tr>
                        <th className="erp-th">Discrepancy ID</th>
                        <th className="erp-th">Dispatch ID</th>
                        <th className="erp-th">Destination Branch</th>
                        <th className="erp-th">Product</th>
                        <th className="erp-th text-right">Dispatched</th>
                        <th className="erp-th text-right">Received</th>
                        <th className="erp-th text-right">Shortage / Issue</th>
                        <th className="erp-th text-center">Status</th>
                        <th className="erp-th text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {overview.branchWiseShortages.map((d) => (
                        <tr key={d.id} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-slate-800/40">
                          <td className="p-3 font-mono font-semibold text-rose-600">{d.discrepancyNo}</td>
                          <td className="p-3 font-mono">{d.stockDispatch?.dispatchNo}</td>
                          <td className="p-3">{d.destinationBranch?.name}</td>
                          <td className="p-3 font-semibold">{d.product?.name}</td>
                          <td className="p-3 text-right">{Number(d.dispatchedQty)}</td>
                          <td className="p-3 text-right">{Number(d.receivedQty)}</td>
                          <td className="p-3 text-right font-bold text-rose-600">
                            {d.type}: {Number(d.shortageQty) || Number(d.excessQty) || Number(d.damagedQty)}
                          </td>
                          <td className="p-3 text-center">
                            <StatusBadge status={d.status} />
                          </td>
                          <td className="p-3 text-right">
                            <Link to="/warehouse/discrepancies" className="px-2.5 py-1 rounded-lg bg-[#101827] hover:bg-[#17243A] text-white text-[11px] font-semibold">
                              Investigate
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="grid lg:grid-cols-2 gap-6">
              {/* Pending Branch Requests */}
              <div className="erp-card overflow-hidden">
                <div className="p-4 border-b flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold text-[#101827] dark:text-white">Pending Branch Stock Requests</h2>
                  <Link to="/warehouse/requests" className="text-xs font-semibold text-[#12B8A6] hover:underline">View All</Link>
                </div>
                {(overview?.pendingRequests || []).length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#64748B]">No pending branch stock requests.</div>
                ) : (
                  <div className="divide-y text-xs">
                    {overview.pendingRequests.map((r) => (
                      <div key={r.id} className="p-3.5 flex items-center justify-between">
                        <div>
                          <p className="font-mono font-semibold text-[#12B8A6]">{r.requestNo} · {r.priority}</p>
                          <p className="font-semibold">{r.requestingBranch?.name} ({r.items?.length} item(s))</p>
                        </div>
                        <Link to="/warehouse/requests" className="erp-btn-primary py-1.5 px-3">
                          Review
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Low Stock Alerts */}
              <div className="erp-card overflow-hidden">
                <div className="p-4 border-b flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold text-[#101827] dark:text-white">Warehouse Low-Stock Alerts</h2>
                  <Link to="/warehouse/inventory" className="text-xs font-semibold text-[#12B8A6] hover:underline">Inventory</Link>
                </div>
                {(overview?.lowStockAlerts || []).length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#64748B]">All warehouse stock levels are healthy.</div>
                ) : (
                  <div className="divide-y text-xs">
                    {overview.lowStockAlerts.map((a) => (
                      <div key={`${a.warehouseId}-${a.productId}`} className="p-3.5 flex items-center justify-between">
                        <div>
                          <p className="font-semibold">{a.name} <span className="font-mono text-[#64748B]">({a.sku})</span></p>
                          <p className="text-[11px] text-[#64748B]">{a.warehouseName}</p>
                        </div>
                        <span className="font-bold text-rose-600">{a.quantity} / {a.minStockLevel} {a.unitSymbol}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </WarehouseLayout>
  );
}
