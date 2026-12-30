import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Plus, Search, Send, Trash2, Truck, X, XCircle } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatBaseConversionPreview, getDefaultUnitForMode, getProductUnitOptions } from '../../utils/unitOptions.js';

const STATUS_BADGES = {
  REQUESTED: 'bg-amber-50 text-amber-700 border-amber-200',
  IN_TRANSIT: 'bg-sky-50 text-sky-700 border-sky-200',
  RECEIVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200'
};

const makeIdempotencyKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `trf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export default function TransfersPage() {
  const { user, branches } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const Layout = isOwner ? OwnerLayout : EmployeeLayout;

  const activeBranches = useMemo(() => branches.filter((b) => b.isActive !== false), [branches]);

  const [transfers, setTransfers] = useState([]);
  const [products, setProducts] = useState([]);
  const [inventoryRows, setInventoryRows] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create modal state
  const [openCreate, setOpenCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(makeIdempotencyKey);
  const [sourceBranchId, setSourceBranchId] = useState('');
  const [destinationBranchId, setDestinationBranchId] = useState('');
  const [mode, setMode] = useState('IN_TRANSIT');
  const [reason, setReason] = useState('');
  const [items, setItems] = useState([]);

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  const loadMeta = async () => {
    try {
      const [pRes, iRes] = await Promise.all([api.get('/products'), api.get('/inventory')]);
      setProducts(pRes.data);
      setInventoryRows(iRes.data);
    } catch {
      // handled on submit if missing
    }
  };

  const loadTransfers = async (query = search) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/transfers', {
        params: {
          search: query,
          status: statusFilter,
          ...(isOwner && branchFilter !== 'ALL' ? { branchId: branchFilter } : {})
        }
      });
      setTransfers(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load stock transfers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMeta();
  }, []);

  useEffect(() => {
    loadTransfers();
  }, [statusFilter, branchFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const sourceStockMap = useMemo(() => {
    const map = new Map();
    inventoryRows.forEach((row) => {
      if (row.branchId === sourceBranchId) {
        map.set(row.productId, Number(row.quantity || 0));
      }
    });
    return map;
  }, [inventoryRows, sourceBranchId]);

  const openCreateModal = () => {
    setError('');
    const src = activeBranches[0]?.id || '';
    const dst = activeBranches.find((b) => b.id !== src)?.id || '';
    setIdempotencyKey(makeIdempotencyKey());
    setSourceBranchId(src);
    setDestinationBranchId(dst);
    setMode('IN_TRANSIT');
    setReason('');
    setItems(products[0] ? [{ productId: products[0].id, quantity: 1 }] : []);
    setOpenCreate(true);
  };

  const handleSourceChange = (nextSrc) => {
    setSourceBranchId(nextSrc);
    if (nextSrc === destinationBranchId) {
      const alt = activeBranches.find((b) => b.id !== nextSrc)?.id || '';
      setDestinationBranchId(alt);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (sourceBranchId === destinationBranchId) {
      setError('Source and destination branches must be different.');
      return;
    }
    if (!items.length) {
      setError('Add at least one product to transfer.');
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await api.post('/transfers', {
        sourceBranchId,
        destinationBranchId,
        mode,
        reason,
        idempotencyKey,
        items: items.map((row) => ({ productId: row.productId, quantity: Number(row.quantity), unitSymbol: row.unitSymbol || undefined }))
      });
      setOpenCreate(false);
      setNotice(`Transfer ${data.transfer.transferNo} created (${data.transfer.status.replace('_', ' ')}).`);
      loadTransfers();
      loadMeta();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to initiate stock transfer');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransition = async (id, action) => {
    setError('');
    setNotice('');
    try {
      const { data } = await api.post(`/transfers/${id}/${action}`);
      setNotice(`Transfer ${data.transferNo} updated to ${data.status.replace('_', ' ')}.`);
      loadTransfers();
      loadMeta();
    } catch (err) {
      setError(err.response?.data?.error?.message || `Failed to ${action} transfer`);
    }
  };

  const handleCancel = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const { data } = await api.post(`/transfers/${cancelTarget.id}/cancel`, {
        ...(cancelReason.trim() ? { reason: cancelReason.trim() } : {})
      });
      setCancelTarget(null);
      setCancelReason('');
      setNotice(`Transfer ${data.transferNo} cancelled.`);
      loadTransfers();
      loadMeta();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to cancel transfer');
    }
  };

  const counts = useMemo(() => {
    return transfers.reduce(
      (acc, t) => {
        acc.total += 1;
        if (t.status === 'REQUESTED') acc.requested += 1;
        if (t.status === 'IN_TRANSIT') acc.inTransit += 1;
        if (t.status === 'RECEIVED') acc.received += 1;
        return acc;
      },
      { total: 0, requested: 0, inTransit: 0, received: 0 }
    );
  }, [transfers]);

  return (
    <Layout searchQuery={search} onSearchChange={setSearch}>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Branch Logistics"
          title="Inter-Branch Stock Transfers"
          subtitle="Move stock across company branches with full dispatch, in-transit tracking, destination receipt, and audit trail."
          actions={
            isOwner && (
              <button
                onClick={openCreateModal}
                disabled={activeBranches.length < 2}
                title={activeBranches.length < 2 ? 'Create at least 2 active branches to transfer stock' : ''}
                className="erp-btn-primary disabled:opacity-50"
              >
                <Plus className="w-4 h-4" /> New Stock Transfer
              </button>
            )
          }
        />

        {activeBranches.length < 2 && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
            You currently have {activeBranches.length} active branch. Add a second branch in Branch Management to enable inter-branch stock transfers.
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard accent="navy" label="Total Transfers" value={counts.total} />
          <StatCard accent="gold" label="Pending Dispatch" value={counts.requested} />
          <StatCard accent="teal" label="In Transit" value={counts.inTransit} />
          <StatCard accent="teal" label="Completed & Received" value={counts.received} />
        </div>

        <form onSubmit={(e) => { e.preventDefault(); loadTransfers(search); }} className="erp-card p-3.5 flex flex-wrap gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search transfer no, branch, or reason..."
              className="erp-input pl-9"
            />
          </div>
          {isOwner && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="erp-input w-auto"
            >
              <option value="ALL">All Branches</option>
              {activeBranches.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.branchCode})</option>
              ))}
            </select>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="erp-input w-auto"
          >
            <option value="ALL">All Statuses</option>
            <option value="REQUESTED">Requested</option>
            <option value="IN_TRANSIT">In Transit</option>
            <option value="RECEIVED">Received</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          <button type="submit" className="erp-btn-navy">Search</button>
        </form>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs">{notice}</div>}

        {loading ? (
          <div className="h-52 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : transfers.length === 0 ? (
          <EmptyState icon={<ArrowLeftRight className="w-6 h-6" />} title="No Stock Transfers Yet" description="Initiate an inter-branch stock transfer to rebalance inventory across branches." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] dark:bg-slate-800/60 text-[#64748B] border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="erp-th">Transfer No</th>
                  <th className="erp-th">Route (From → To)</th>
                  <th className="erp-th">Items</th>
                  <th className="erp-th">Reason / Audit</th>
                  <th className="erp-th text-center">Status</th>
                  <th className="erp-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {transfers.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="p-3.5">
                      <p className="font-mono font-semibold text-[#12B8A6]">{t.transferNo}</p>
                      <p className="text-[11px] text-slate-500">{new Date(t.transferDate).toLocaleDateString('en-IN')}</p>
                    </td>
                    <td className="p-3.5">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <span>{t.sourceBranch?.name}</span>
                        <ArrowLeftRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{t.destinationBranch?.name}</span>
                      </div>
                      <p className="text-[11px] font-mono text-slate-400">
                        {t.sourceBranch?.branchCode} → {t.destinationBranch?.branchCode}
                      </p>
                    </td>
                    <td className="p-3.5">
                      <p className="font-semibold">{t.items?.length || 0} item{t.items?.length === 1 ? '' : 's'}</p>
                      <p className="text-[11px] text-slate-500 truncate max-w-[210px]">
                        {(t.items || []).map((it) => `${it.product?.name || 'Item'} ×${Number(it.quantity)}`).join(', ')}
                      </p>
                    </td>
                    <td className="p-3.5 text-slate-600 dark:text-slate-300">
                      <p className="truncate max-w-[200px]">{t.reason || 'Branch replenishment'}</p>
                      <p className="text-[11px] text-slate-400 font-mono">
                        Auth: {t.authorizedByUid}{t.receivedByUid ? ` · Recv: ${t.receivedByUid}` : ''}
                      </p>
                    </td>
                    <td className="p-3.5 text-center">
                      <span className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold ${STATUS_BADGES[t.status] || 'bg-slate-100'}`}>
                        {t.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {t.status === 'REQUESTED' && (
                          <button
                            onClick={() => handleTransition(t.id, 'dispatch')}
                            className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Send className="w-3 h-3" /> Dispatch
                          </button>
                        )}
                        {t.status === 'IN_TRANSIT' && (
                          <button
                            onClick={() => handleTransition(t.id, 'receive')}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Receive
                          </button>
                        )}
                        {isOwner && (t.status === 'REQUESTED' || t.status === 'IN_TRANSIT') && (
                          <button
                            onClick={() => { setCancelTarget(t); setCancelReason(''); }}
                            className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3 h-3" /> Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Transfer Modal */}
      {openCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xl my-8">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold">New Inter-Branch Stock Transfer</h2>
                <p className="text-xs text-slate-500">Transfers move real stock between branch ledgers with negative-stock validation.</p>
              </div>
              <button onClick={() => setOpenCreate(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Source Branch (From) *</label>
                  <select
                    required
                    value={sourceBranchId}
                    onChange={(e) => handleSourceChange(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                  >
                    {activeBranches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name} ({b.branchCode})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Destination Branch (To) *</label>
                  <select
                    required
                    value={destinationBranchId}
                    onChange={(e) => setDestinationBranchId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                  >
                    {activeBranches
                      .filter((b) => b.id !== sourceBranchId)
                      .map((b) => (
                        <option key={b.id} value={b.id}>{b.name} ({b.branchCode})</option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Execution Mode</label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                  >
                    <option value="IN_TRANSIT">Dispatch Now (In Transit)</option>
                    <option value="REQUESTED">Create Request Only (Pending Dispatch)</option>
                    <option value="RECEIVED">Instant Complete (Dispatch &amp; Receive Now)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Transfer Reason / Note</label>
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Rebalancing branch inventory..."
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold">Items to Transfer</h3>
                  <button
                    type="button"
                    disabled={!products.length}
                    onClick={() => setItems((p) => [...p, { productId: products[0].id, quantity: 1 }])}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Item
                  </button>
                </div>

                {products.length === 0 ? (
                  <p className="text-rose-600">No active products found.</p>
                ) : (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                    {items.map((row, idx) => {
                      const avail = sourceStockMap.get(row.productId) ?? 0;
                      const prod = products.find((p) => p.id === row.productId);
                      const unitOpts = getProductUnitOptions(prod);
                      const selUnit = row.unitSymbol || prod?.unitSymbol || 'PCS';
                      return (
                        <div key={idx} className="p-2.5 space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <select
                              value={row.productId}
                              onChange={(e) => {
                                const np = products.find((p) => p.id === e.target.value);
                                setItems((prev) =>
                                  prev.map((it, i) => (i === idx ? { ...it, productId: e.target.value, unitSymbol: np ? getDefaultUnitForMode(np, 'DISPATCH') : '' } : it))
                                );
                              }}
                              className="flex-1 min-w-[200px] h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none"
                            >
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.sku}) — Avail: {sourceStockMap.get(p.id) ?? 0} {p.unitSymbol}
                                </option>
                              ))}
                            </select>
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] text-slate-400">Avail: {avail}</span>
                              <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={row.quantity}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it))
                                  )
                                }
                                className="w-20 h-9 px-2 text-right rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none"
                              />
                              <select
                                value={selUnit}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((it, i) => (i === idx ? { ...it, unitSymbol: e.target.value } : it))
                                  )
                                }
                                className="h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none"
                              >
                                {unitOpts.length ? unitOpts.map((u) => <option key={u.unitSymbol} value={u.unitSymbol}>{u.unitSymbol}</option>) : <option value="PCS">PCS</option>}
                              </select>
                              {items.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => setItems((p) => p.filter((_, i) => i !== idx))}
                                  className="text-rose-500 hover:text-rose-700 p-1"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                          {prod && (
                            <div className="text-[10px] font-mono text-[#12B8A6]">
                              Transfer Base Qty: {formatBaseConversionPreview(prod, row.quantity, selUnit)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setOpenCreate(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">Cancel</button>
                <button type="submit" disabled={submitting || !products.length} className="px-5 py-2 rounded-xl bg-[#12B8A6] hover:bg-[#0e9f90] text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-60">
                  <Truck className="w-4 h-4" />
                  {submitting ? 'Processing...' : 'Create Stock Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Transfer Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-bold">Cancel Transfer {cancelTarget.transferNo}</h2>
              <button onClick={() => setCancelTarget(null)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-3">
              {cancelTarget.status === 'IN_TRANSIT'
                ? 'Cancelling an in-transit transfer will automatically restore the dispatched quantities back to the source branch.'
                : 'This requested transfer will be marked as cancelled.'}
            </p>
            <form onSubmit={handleCancel} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold mb-1">Cancellation Reason</label>
                <input
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Vehicle unavailable / order changed..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCancelTarget(null)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">Keep Transfer</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold">Confirm Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
