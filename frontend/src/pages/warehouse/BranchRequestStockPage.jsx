import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Eye, PackagePlus, Plus, Search, Trash2, Warehouse, X } from 'lucide-react';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatBaseConversionPreview, getDefaultUnitForMode, getProductUnitOptions } from '../../utils/unitOptions.js';

const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const STATUS_BADGES = {
  DRAFT: 'bg-slate-100 text-slate-600',
  PENDING_APPROVAL: 'bg-amber-50 text-amber-700',
  APPROVED: 'bg-emerald-50 text-emerald-700',
  PARTIALLY_APPROVED: 'bg-sky-50 text-sky-700',
  REJECTED: 'bg-rose-50 text-rose-700',
  PARTIALLY_DISPATCHED: 'bg-indigo-50 text-indigo-700',
  DISPATCHED: 'bg-blue-50 text-blue-700',
  COMPLETED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-slate-100 text-slate-500'
};

const makeKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `req-${Date.now()}-${Math.random()}`;

export default function BranchRequestStockPage() {
  const { user, hasPermission } = useAuth();
  const canCreate = user?.userType === 'OWNER' || hasPermission?.('stock_request.create');

  const [warehouses, setWarehouses] = useState([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState('');
  const [catalog, setCatalog] = useState([]);
  const [productSearch, setProductSearch] = useState('');
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Form state
  const [openForm, setOpenForm] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(makeKey);
  const [requiredDate, setRequiredDate] = useState('');
  const [priority, setPriority] = useState('NORMAL');
  const [reason, setReason] = useState('');
  const [cart, setCart] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  // Tracking detail modal
  const [trackDetail, setTrackDetail] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [whRes, reqRes] = await Promise.all([
        api.get('/warehouse/directory'),
        api.get('/warehouse/requests')
      ]);
      setWarehouses(whRes.data);
      setRequests(reqRes.data);
      if (whRes.data[0] && !selectedWarehouseId) {
        setSelectedWarehouseId(whRes.data[0].id);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load warehouse requests');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selectedWarehouseId) {
      setCatalog([]);
      return;
    }
    api.get(`/warehouse/catalog/${selectedWarehouseId}`)
      .then((res) => setCatalog(res.data))
      .catch(() => setCatalog([]));
  }, [selectedWarehouseId]);

  const filteredCatalog = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter((c) => c.name.toLowerCase().includes(q) || c.sku.toLowerCase().includes(q));
  }, [catalog, productSearch]);

  const addToCart = (item) => {
    setCart((prev) => {
      if (prev.some((row) => row.productId === item.productId)) return prev;
      return [...prev, { ...item, quantity: 1, unitSymbol: getDefaultUnitForMode(item, 'DISPATCH'), remarks: '' }];
    });
  };

  const openNewRequest = () => {
    setError('');
    setIdempotencyKey(makeKey());
    setRequiredDate('');
    setPriority('NORMAL');
    setReason('');
    setCart([]);
    setOpenForm(true);
  };

  const submitRequest = async (isDraft = false) => {
    setError('');
    setNotice('');
    if (!selectedWarehouseId) return setError('Select a source warehouse first.');
    if (!cart.length) return setError('Add at least one product to request.');
    setSubmitting(true);
    try {
      const { data } = await api.post('/warehouse/requests', {
        warehouseId: selectedWarehouseId,
        requiredDate: requiredDate ? new Date(`${requiredDate}T00:00:00.000Z`).toISOString() : null,
        priority,
        reason,
        isDraft,
        idempotencyKey,
        items: cart.map((row) => ({
          productId: row.productId,
          quantity: Number(row.quantity),
          unitSymbol: row.unitSymbol || undefined,
          remarks: row.remarks
        }))
      });
      setOpenForm(false);
      setNotice(`Stock Request ${data.request.requestNo} ${isDraft ? 'saved as Draft' : 'submitted to Warehouse & Owner'}.`);
      loadData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to submit stock request');
    } finally {
      setSubmitting(false);
    }
  };

  const openTracking = async (id) => {
    try {
      const { data } = await api.get(`/warehouse/requests/${id}`);
      setTrackDetail(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load request journey');
    }
  };

  const handleAction = async (id, action) => {
    setError('');
    try {
      await api.post(`/warehouse/requests/${id}/review`, { action });
      loadData();
      if (trackDetail?.id === id) openTracking(id);
    } catch (err) {
      setError(err.response?.data?.error?.message || `Action ${action} failed`);
    }
  };

  return (
    <EmployeeLayout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Branch Replenishment"
          title="Request Stock from Warehouse"
          subtitle={`Submit multi-product stock replenishment requests for ${user?.assignedBranch?.name || 'your branch'} and track fulfillment timelines.`}
          actions={
            canCreate && (
              <button
                onClick={openNewRequest}
                disabled={!warehouses.length}
                className="erp-btn-primary disabled:opacity-50"
              >
                <Plus className="w-4 h-4" /> New Stock Request
              </button>
            )
          }
        />

        {!warehouses.length && !loading && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
            No active Warehouses exist in your company yet. Ask the Company Owner to create a Warehouse branch first.
          </div>
        )}

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs">{notice}</div>}

        {loading ? (
          <div className="h-52 rounded-2xl bg-white border animate-pulse" />
        ) : requests.length === 0 ? (
          <EmptyState
            icon={<PackagePlus className="w-6 h-6" />}
            title="No Stock Requests Yet"
            description="Request stock from a company Warehouse whenever branch stock runs low."
          />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-[#64748B] border-b">
                <tr>
                  <th className="erp-th">Request ID</th>
                  <th className="erp-th">Warehouse</th>
                  <th className="erp-th">Products</th>
                  <th className="erp-th text-center">Priority</th>
                  <th className="erp-th text-center">Status</th>
                  <th className="erp-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {requests.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-slate-800/40">
                    <td className="p-3.5">
                      <p className="font-mono font-semibold text-[#12B8A6]">{r.requestNo}</p>
                      <p className="text-[11px] text-[#64748B]">{new Date(r.createdAt).toLocaleDateString('en-IN')}</p>
                    </td>
                    <td className="p-3.5">
                      <p className="font-semibold">{r.warehouse?.name}</p>
                      <p className="text-[11px] font-mono text-[#101827] dark:text-[#12B8A6]">{r.warehouse?.warehouseCode || r.warehouse?.branchCode}</p>
                    </td>
                    <td className="p-3.5">
                      <p className="font-semibold">{r.items?.length} item(s)</p>
                      <p className="text-[11px] text-[#64748B] truncate max-w-xs">
                        {(r.items || []).map((i) => `${i.product?.name} (${Number(i.requestedQty)})`).join(', ')}
                      </p>
                    </td>
                    <td className="p-3.5 text-center font-semibold">{r.priority}</td>
                    <td className="p-3.5 text-center">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="p-3.5 text-right space-x-1.5">
                      <button onClick={() => openTracking(r.id)} className="erp-btn-secondary py-1.5 px-2.5 text-[11px]">
                        <Eye className="w-3.5 h-3.5" /> Track Journey
                      </button>
                      {r.status === 'DRAFT' && (
                        <button onClick={() => handleAction(r.id, 'SUBMIT_DRAFT')} className="erp-btn-primary py-1.5 px-2.5 text-[11px]">
                          Submit
                        </button>
                      )}
                      {['DRAFT', 'PENDING_APPROVAL'].includes(r.status) && (
                        <button onClick={() => handleAction(r.id, 'CANCEL')} className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 text-[11px] font-semibold">
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* New Request Modal */}
      {openForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-xl my-8 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">New Warehouse Stock Request</h2>
                <p className="text-slate-500">Requesting Branch: <strong>{user?.assignedBranch?.name}</strong></p>
              </div>
              <button onClick={() => setOpenForm(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Select Warehouse *</label>
                <select
                  value={selectedWarehouseId}
                  onChange={(e) => { setSelectedWarehouseId(e.target.value); setCart([]); }}
                  className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA] outline-none font-semibold"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>{w.name} ({w.warehouseCode || w.branchCode})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Required Date</label>
                <input type="date" value={requiredDate} onChange={(e) => setRequiredDate(e.target.value)} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA] outline-none" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Priority</label>
                <select value={priority} onChange={(e) => setPriority(e.target.value)} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA] outline-none">
                  {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              {/* Warehouse Product Picker */}
              <div className="border rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold inline-flex items-center gap-1"><Warehouse className="w-3.5 h-3.5 text-indigo-600" /> Warehouse Stock</span>
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input value={productSearch} onChange={(e) => setProductSearch(e.target.value)} placeholder="Search SKU or product..." className="w-full h-8 pl-8 pr-2 rounded-lg border bg-[#F7F8FA] outline-none" />
                  </div>
                </div>
                <div className="max-h-56 overflow-y-auto divide-y">
                  {filteredCatalog.length === 0 ? (
                    <p className="p-4 text-center text-slate-400">No products stocked in this warehouse.</p>
                  ) : filteredCatalog.map((item) => (
                    <div key={item.productId} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">{item.name}</p>
                        <p className="text-[11px] text-slate-500 font-mono">{item.sku} · Avail: {item.availableQty} {item.unitSymbol}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => addToCart(item)}
                        disabled={cart.some((c) => c.productId === item.productId)}
                        className="px-2.5 py-1 rounded-lg bg-[#12B8A6] text-white font-semibold disabled:opacity-40"
                      >
                        {cart.some((c) => c.productId === item.productId) ? 'Added' : '+ Add'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Request Cart */}
              <div className="border rounded-xl p-3 space-y-2.5">
                <h3 className="font-bold">Requested Items ({cart.length})</h3>
                <div className="max-h-56 overflow-y-auto divide-y">
                  {cart.length === 0 ? (
                    <p className="p-4 text-center text-slate-400">Select products from the warehouse list.</p>
                  ) : cart.map((row, idx) => {
                    const unitOpts = getProductUnitOptions(row);
                    const selUnit = row.unitSymbol || row.unitSymbol || 'PCS';
                    return (
                    <div key={row.productId} className="py-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold">{row.name}</p>
                          <p className="text-[10px] text-slate-400">Warehouse Avail: {row.availableQty} {row.unitSymbol}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={row.quantity}
                            onChange={(e) => setCart((p) => p.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)))}
                            className="w-16 h-8 px-2 text-right rounded-lg border bg-[#F7F8FA] outline-none font-semibold"
                          />
                          <select
                            value={selUnit}
                            onChange={(e) => setCart((p) => p.map((r, i) => (i === idx ? { ...r, unitSymbol: e.target.value } : r)))}
                            className="h-8 px-1.5 rounded-lg border bg-[#F7F8FA] outline-none text-[11px]"
                          >
                            {unitOpts.length ? unitOpts.map((u) => <option key={u.unitSymbol} value={u.unitSymbol}>{u.unitSymbol}</option>) : <option value={row.unitSymbol || 'PCS'}>{row.unitSymbol || 'PCS'}</option>}
                          </select>
                          <button type="button" onClick={() => setCart((p) => p.filter((_, i) => i !== idx))} className="text-rose-500">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <div className="text-[10px] font-mono text-[#12B8A6]">
                        Base Qty: {formatBaseConversionPreview(row, row.quantity, selUnit)}
                      </div>
                      <input
                        value={row.remarks}
                        onChange={(e) => setCart((p) => p.map((r, i) => (i === idx ? { ...r, remarks: e.target.value } : r)))}
                        placeholder="Item note (optional)..."
                        className="w-full h-7 px-2 rounded-lg border bg-[#F7F8FA] outline-none text-[11px]"
                      />
                    </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1">Reason / Remarks</label>
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Weekend demand / low branch shelf..." className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA] outline-none" />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpenForm(false)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
              <button type="button" disabled={submitting} onClick={() => submitRequest(true)} className="px-4 py-2 rounded-xl border border-slate-300 font-semibold">
                Save Draft
              </button>
              <button type="button" disabled={submitting} onClick={() => submitRequest(false)} className="px-5 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">
                {submitting ? 'Submitting...' : 'Submit Stock Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tracking Journey Modal */}
      {trackDetail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-xl my-8 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Tracking Journey — {trackDetail.requestNo}</h2>
                <p className="text-slate-500">{trackDetail.warehouse?.name} → {trackDetail.requestingBranch?.name}</p>
              </div>
              <button onClick={() => setTrackDetail(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            <div className="space-y-2 border rounded-xl p-3 bg-[#F7F8FA]">
              {(trackDetail.timeline || []).map((step, i) => (
                <div key={i} className="flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-[#12B8A6] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{step.stage} <span className="font-mono font-normal text-slate-500">({step.actorUid})</span></p>
                    <p className="text-slate-600">{step.detail} · {new Date(step.timestamp).toLocaleString('en-IN')}</p>
                  </div>
                </div>
              ))}
            </div>

            <table className="w-full border rounded-xl overflow-hidden">
              <thead className="bg-[#F7F8FA] border-b">
                <tr>
                  <th className="p-2.5 text-left">Product</th>
                  <th className="p-2.5 text-right">Requested</th>
                  <th className="p-2.5 text-right">Approved</th>
                  <th className="p-2.5 text-right">Dispatched</th>
                  <th className="p-2.5 text-right">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(trackDetail.items || []).map((it) => (
                  <tr key={it.id}>
                    <td className="p-2.5 font-semibold">{it.product?.name}</td>
                    <td className="p-2.5 text-right">{Number(it.requestedQty)}</td>
                    <td className="p-2.5 text-right">{Number(it.approvedQty)}</td>
                    <td className="p-2.5 text-right">{Number(it.dispatchedQty)}</td>
                    <td className="p-2.5 text-right font-bold text-emerald-600">{Number(it.receivedQty)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </EmployeeLayout>
  );
}
