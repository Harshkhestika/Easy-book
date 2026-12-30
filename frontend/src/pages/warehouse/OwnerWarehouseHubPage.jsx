import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeftRight, CheckCircle2, ClipboardCheck,
  ClipboardList, Eye, Package, Send, Truck, Warehouse
} from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { api } from '../../services/api.js';
import WarehouseDiscrepanciesPage from './WarehouseDiscrepanciesPage.jsx';

const TABS = [
  { id: 'WAREHOUSES', label: 'All Warehouses', icon: Warehouse },
  { id: 'INVENTORY', label: 'Warehouse Inventory', icon: Package },
  { id: 'REQUESTS', label: 'Stock Requests', icon: ClipboardList },
  { id: 'DISPATCHES', label: 'Dispatch Management', icon: Send },
  { id: 'IN_TRANSIT', label: 'In-Transit Stock', icon: Truck },
  { id: 'RECEIPTS', label: 'Pending Receipts', icon: ClipboardCheck },
  { id: 'SHORTAGES', label: 'Shortage Reports', icon: AlertTriangle },
  { id: 'EXCESS', label: 'Excess Reports', icon: AlertTriangle },
  { id: 'DAMAGE', label: 'Damage Reports', icon: AlertTriangle },
  { id: 'HISTORY', label: 'Stock Transfer History', icon: ArrowLeftRight }
];

export default function OwnerWarehouseHubPage() {
  const [tab, setTab] = useState('WAREHOUSES');
  const [overview, setOverview] = useState(null);
  const [requests, setRequests] = useState([]);
  const [dispatches, setDispatches] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [whInventory, setWhInventory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [ovRes, reqRes, dispRes, trfRes, invRes] = await Promise.all([
        api.get('/warehouse/overview'),
        api.get('/warehouse/requests'),
        api.get('/warehouse/dispatches'),
        api.get('/transfers'),
        api.get('/inventory')
      ]);
      setOverview(ovRes.data);
      setRequests(reqRes.data);
      setDispatches(dispRes.data);
      setTransfers(trfRes.data);
      const whIds = new Set((ovRes.data.warehouses || []).map((w) => w.id));
      setWhInventory((invRes.data || []).filter((r) => whIds.has(r.branchId)));
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load warehouse management workspace');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleOwnerApprove = async (reqId) => {
    setError('');
    setNotice('');
    try {
      const { data } = await api.post(`/warehouse/requests/${reqId}/review`, { action: 'APPROVE', reviewRemarks: 'Approved by Owner' });
      setNotice(`Request ${data.requestNo} approved by Owner.`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Owner approval failed');
    }
  };

  return (
    <OwnerLayout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Distribution Control"
          title="Warehouse Management & Distribution Hub"
          subtitle="Full visibility across all warehouses, warehouse stock, branch requests, dispatches, goods in transit, and discrepancies."
          actions={
            <>
              <Link to="/owner/branches" className="erp-btn-secondary">
                Manage Branches / Add Warehouse
              </Link>
              <Link to="/warehouse/dashboard" className="erp-btn-primary">
                Open Warehouse Console
              </Link>
            </>
          }
        />

        <div className="erp-card flex flex-wrap gap-1.5 p-1.5">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1.5 transition ${
                  tab === t.id ? 'bg-[#101827] text-white' : 'text-[#64748B] hover:bg-[#F7F8FA] dark:hover:bg-slate-800'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${tab === t.id ? 'text-[#12B8A6]' : ''}`} /> {t.label}
              </button>
            );
          })}
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs">{notice}</div>}

        {loading ? (
          <div className="h-56 rounded-2xl bg-white border animate-pulse" />
        ) : (
          <>
            {tab === 'WAREHOUSES' && (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {(overview?.warehouses || []).map((w) => {
                  const comp = (overview?.warehouseComparison || []).find((c) => c.warehouseId === w.id) || {};
                  return (
                    <div key={w.id} className="erp-card p-5 space-y-3 text-xs hover:border-[#12B8A6]/40 transition">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold px-2.5 py-1 rounded-lg bg-[#101827] text-[#12B8A6]">
                          {w.warehouseCode || w.branchCode}
                        </span>
                        <StatusBadge status={w.isActive ? 'ACTIVE' : 'CANCELLED'} label={w.isActive ? 'ACTIVE' : 'INACTIVE'} />
                      </div>
                      <div>
                        <h3 className="font-display text-base font-bold text-[#101827] dark:text-white">{w.name}</h3>
                        <p className="text-[#64748B]">{w.city}, {w.state}</p>
                        {w.storageCapacity && <p className="text-[#12B8A6] font-medium text-[11px]">Capacity: {w.storageCapacity}</p>}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                          <p className="text-[10px] text-[#64748B]">Stock Qty</p>
                          <p className="font-bold">{comp.availableQty || 0}</p>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                          <p className="text-[10px] text-[#64748B]">Stock Value</p>
                          <p className="font-bold">₹{Number(comp.stockValue || 0).toLocaleString('en-IN')}</p>
                        </div>
                      </div>
                      <div className="flex justify-between items-center pt-2 border-t">
                        <span className="text-rose-600 font-semibold">{comp.openDiscrepancies || 0} open discrepancy(s)</span>
                        <Link to={`/owner/branches/${w.id}`} className="text-[#12B8A6] font-semibold inline-flex items-center gap-1 hover:underline">
                          <Eye className="w-3.5 h-3.5" /> Details
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'INVENTORY' && (
              <div className="erp-card overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-[#64748B] border-b">
                    <tr>
                      <th className="erp-th">Warehouse</th>
                      <th className="erp-th">SKU</th>
                      <th className="erp-th">Product</th>
                      <th className="erp-th text-right">Sellable Qty</th>
                      <th className="erp-th text-right">Damaged Qty</th>
                      <th className="erp-th text-right">Avg Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {whInventory.map((r) => (
                      <tr key={r.id}>
                        <td className="p-3 font-semibold">{r.branch?.name}</td>
                        <td className="p-3 font-mono">{r.product?.sku}</td>
                        <td className="p-3">{r.product?.name}</td>
                        <td className="p-3 text-right font-bold">{Number(r.quantity)}</td>
                        <td className="p-3 text-right text-rose-600">{Number(r.damagedQty || 0)}</td>
                        <td className="p-3 text-right">₹{Number(r.avgCost).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'REQUESTS' && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                    <tr>
                      <th className="p-3 text-left">Request ID</th>
                      <th className="p-3 text-left">Warehouse → Branch</th>
                      <th className="p-3 text-left">Items</th>
                      <th className="p-3 text-center">Status</th>
                      <th className="p-3 text-right">Owner Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {requests.map((r) => (
                      <tr key={r.id}>
                        <td className="p-3 font-mono font-semibold text-[#12B8A6]">{r.requestNo}</td>
                        <td className="p-3">{r.warehouse?.name} → {r.requestingBranch?.name}</td>
                        <td className="p-3">{(r.items || []).map((i) => `${i.product?.name} (${Number(i.requestedQty)})`).join(', ')}</td>
                        <td className="p-3 text-center font-semibold">{r.status.replace('_', ' ')}</td>
                        <td className="p-3 text-right">
                          {r.status === 'PENDING_APPROVAL' && (
                            <button onClick={() => handleOwnerApprove(r.id)} className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-semibold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {(tab === 'DISPATCHES' || tab === 'IN_TRANSIT' || tab === 'RECEIPTS') && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                    <tr>
                      <th className="p-3 text-left">Dispatch ID</th>
                      <th className="p-3 text-left">Warehouse → Destination</th>
                      <th className="p-3 text-left">Products</th>
                      <th className="p-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {dispatches
                      .filter((d) =>
                        tab === 'IN_TRANSIT' || tab === 'RECEIPTS'
                          ? ['DISPATCHED', 'PARTIALLY_RECEIVED'].includes(d.status)
                          : true
                      )
                      .map((d) => (
                        <tr key={d.id}>
                          <td className="p-3 font-mono font-semibold text-[#12B8A6]">{d.dispatchNo}</td>
                          <td className="p-3">{d.warehouse?.name} → {d.destinationBranch?.name}</td>
                          <td className="p-3">{(d.items || []).map((i) => `${i.product?.name} (${Number(i.dispatchedQty)})`).join(', ')}</td>
                          <td className="p-3 text-center font-semibold">{d.status.replace('_', ' ')}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'SHORTAGES' && <WarehouseDiscrepanciesPage embedded fixedType="SHORTAGE" />}
            {tab === 'EXCESS' && <WarehouseDiscrepanciesPage embedded fixedType="EXCESS" />}
            {tab === 'DAMAGE' && <WarehouseDiscrepanciesPage embedded fixedType="DAMAGE" />}

            {tab === 'HISTORY' && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                    <tr>
                      <th className="p-3 text-left">Transfer No</th>
                      <th className="p-3 text-left">Route</th>
                      <th className="p-3 text-left">Items</th>
                      <th className="p-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {transfers.map((t) => (
                      <tr key={t.id}>
                        <td className="p-3 font-mono font-semibold">{t.transferNo}</td>
                        <td className="p-3">{t.sourceBranch?.name} → {t.destinationBranch?.name}</td>
                        <td className="p-3">{(t.items || []).map((i) => `${i.product?.name} ×${Number(i.quantity)}`).join(', ')}</td>
                        <td className="p-3 text-center font-semibold">{t.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </OwnerLayout>
  );
}
