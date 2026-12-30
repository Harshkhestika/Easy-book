import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, PackageCheck, Upload, X } from 'lucide-react';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

const REASONS = [
  { value: 'NONE', label: 'Select reason...' },
  { value: 'MISSING_PRODUCT', label: 'Missing Product' },
  { value: 'TRANSPORT_DAMAGE', label: 'Transport Damage' },
  { value: 'PACKAGING_DAMAGE', label: 'Packaging Damage' },
  { value: 'QUANTITY_MISMATCH', label: 'Quantity Mismatch' },
  { value: 'OTHER', label: 'Other' }
];

const makeKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `rcp-${Date.now()}-${Math.random()}`;

export default function BranchReceiveStockPage() {
  const { user, hasPermission } = useAuth();
  const canConfirm = user?.userType === 'OWNER' || hasPermission?.('stock_receipt.confirm');

  const [dispatches, setDispatches] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Verify Modal State
  const [target, setTarget] = useState(null);
  const [items, setItems] = useState([]);
  const [isPartialDelivery, setIsPartialDelivery] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(makeKey);
  const [filesMap, setFilesMap] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [dRes, rRes] = await Promise.all([
        api.get('/warehouse/dispatches'),
        api.get('/warehouse/receipts')
      ]);
      setDispatches(dRes.data);
      setReceipts(rRes.data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load incoming dispatches');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openVerifyModal = (dispatch) => {
    setError('');
    setTarget(dispatch);
    setIdempotencyKey(makeKey());
    setIsPartialDelivery(false);
    setRemarks('');
    setFilesMap({});
    setItems(
      (dispatch.items || [])
        .map((it) => {
          const remaining = Math.max(0, Number(it.dispatchedQty) - Number(it.receivedQty));
          return {
            productId: it.productId,
            name: it.product?.name,
            sku: it.product?.sku,
            unit: it.product?.unitSymbol,
            dispatchedQty: Number(it.dispatchedQty),
            expectedQty: remaining,
            receivedQty: remaining,
            damagedQty: 0,
            condition: 'GOOD',
            shortageReason: 'NONE',
            remarks: ''
          };
        })
        .filter((it) => it.expectedQty > 0)
    );
  };

  const handleConfirm = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('isPartialDelivery', String(isPartialDelivery));
      fd.append('remarks', remarks);
      fd.append('idempotencyKey', idempotencyKey);
      fd.append(
        'items',
        JSON.stringify(
          items.map((it) => ({
            productId: it.productId,
            receivedQty: Number(it.receivedQty),
            damagedQty: Number(it.damagedQty || 0),
            condition: it.condition,
            shortageReason: it.shortageReason,
            remarks: it.remarks
          }))
        )
      );
      Object.entries(filesMap).forEach(([productId, file]) => {
        if (file) fd.append(`evidence_${productId}`, file);
      });

      const { data } = await api.post(`/warehouse/dispatches/${target.id}/receipt`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setTarget(null);
      const discCount = data.discrepancies?.length || 0;
      setNotice(
        `GRN ${data.receipt.grnNo} confirmed! ${discCount ? `${discCount} discrepancy report(s) raised for warehouse & owner review.` : 'All stock added to branch inventory.'}`
      );
      loadData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to confirm receipt');
    } finally {
      setSubmitting(false);
    }
  };

  const pendingDispatches = dispatches.filter((d) => ['DISPATCHED', 'PARTIALLY_RECEIVED'].includes(d.status));

  return (
    <EmployeeLayout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Branch Verification"
          title="Receive Stock (Branch Verification & GRN)"
          subtitle={`Inspect incoming warehouse dispatches for ${user?.assignedBranch?.name || 'your branch'} and verify received, damaged, and short quantities product by product.`}
        />

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs">{notice}</div>}

        {loading ? (
          <div className="h-52 rounded-2xl bg-white border animate-pulse" />
        ) : (
          <div className="space-y-6">
            <div className="erp-card overflow-hidden">
              <div className="p-4 border-b flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-[#101827] dark:text-white">Pending Incoming Dispatches ({pendingDispatches.length})</h2>
              </div>
              {pendingDispatches.length === 0 ? (
                <EmptyState icon={<PackageCheck className="w-6 h-6" />} title="No Pending Dispatches" description="Dispatches sent from warehouses to your branch will appear here." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-[#64748B] border-b">
                      <tr>
                        <th className="erp-th">Dispatch ID</th>
                        <th className="erp-th">Source Warehouse</th>
                        <th className="erp-th">Products &amp; Dispatched Qty</th>
                        <th className="erp-th text-center">Status</th>
                        <th className="erp-th text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {pendingDispatches.map((d) => (
                        <tr key={d.id} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-slate-800/40">
                          <td className="p-3.5">
                            <p className="font-mono font-semibold text-[#12B8A6]">{d.dispatchNo}</p>
                            <p className="text-[11px] text-[#64748B]">{new Date(d.dispatchDate).toLocaleString('en-IN')}</p>
                          </td>
                          <td className="p-3.5 font-semibold">{d.warehouse?.name}</td>
                          <td className="p-3.5">
                            {(d.items || []).map((i) => `${i.product?.name} (${Number(i.dispatchedQty)} disp / ${Number(i.receivedQty)} recv)`).join(', ')}
                          </td>
                          <td className="p-3.5 text-center">
                            <StatusBadge status={d.status} />
                          </td>
                          <td className="p-3.5 text-right">
                            {canConfirm && (
                              <button onClick={() => openVerifyModal(d)} className="erp-btn-primary py-1.5 px-3">
                                <ClipboardCheck className="w-3.5 h-3.5" /> Verify &amp; Receive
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

            {receipts.length > 0 && (
              <div className="erp-card overflow-x-auto">
                <div className="p-4 border-b"><h2 className="font-display text-sm font-bold text-[#101827] dark:text-white">Confirmed GRN History</h2></div>
                <table className="w-full text-xs">
                  <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-[#64748B] border-b">
                    <tr>
                      <th className="erp-th">GRN No</th>
                      <th className="erp-th">Dispatch ID</th>
                      <th className="erp-th">Warehouse</th>
                      <th className="erp-th">Verified Quantities</th>
                      <th className="erp-th">Confirmed By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {receipts.map((rc) => (
                      <tr key={rc.id}>
                        <td className="p-3 font-mono font-semibold text-emerald-700">{rc.grnNo}</td>
                        <td className="p-3 font-mono">{rc.stockDispatch?.dispatchNo}</td>
                        <td className="p-3">{rc.warehouse?.name}</td>
                        <td className="p-3">
                          {(rc.items || []).map((i) => `${i.product?.name}: Accepted ${Number(i.acceptedQty)}, Dmg ${Number(i.damagedQty)}, Short ${Number(i.shortageQty)}`).join(' | ')}
                        </td>
                        <td className="p-3 font-mono">{rc.receivedByUid}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Product-by-product Verification Modal */}
      {target && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-5xl bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-xl my-8 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Verify Physical Delivery — {target.dispatchNo}</h2>
                <p className="text-slate-500">From {target.warehouse?.name} · Request {target.stockRequest?.requestNo || '—'}</p>
              </div>
              <button onClick={() => setTarget(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            <form onSubmit={handleConfirm} className="space-y-4">
              <div className="border rounded-xl overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                    <tr>
                      <th className="p-2.5 text-left">Product</th>
                      <th className="p-2.5 text-right">Expected</th>
                      <th className="p-2.5 text-right">Received Qty</th>
                      <th className="p-2.5 text-right">Damaged Qty</th>
                      <th className="p-2.5 text-right">Diff / Sellable</th>
                      <th className="p-2.5 text-left">Condition &amp; Reason</th>
                      <th className="p-2.5 text-left">Remarks &amp; Photo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {items.map((it, idx) => {
                      const recv = Number(it.receivedQty || 0);
                      const dmg = Number(it.damagedQty || 0);
                      const exp = Number(it.expectedQty || 0);
                      const shortage = !isPartialDelivery && recv < exp ? exp - recv : 0;
                      const excess = recv > exp ? recv - exp : 0;
                      const sellable = Math.max(0, Math.min(recv, exp) - dmg);
                      return (
                        <tr key={it.productId} className="align-top">
                          <td className="p-2.5">
                            <p className="font-semibold">{it.name}</p>
                            <p className="text-[10px] font-mono text-slate-400">{it.sku}</p>
                          </td>
                          <td className="p-2.5 text-right font-mono font-semibold">{exp} {it.unit}</td>
                          <td className="p-2.5 text-right">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={it.receivedQty}
                              onChange={(e) =>
                                setItems((p) => p.map((r, i) => (i === idx ? { ...r, receivedQty: e.target.value } : r)))
                              }
                              className="w-20 h-8 px-2 text-right rounded-lg border bg-[#F7F8FA] font-bold"
                            />
                          </td>
                          <td className="p-2.5 text-right">
                            <input
                              type="number"
                              min="0"
                              max={recv}
                              step="0.01"
                              value={it.damagedQty}
                              onChange={(e) =>
                                setItems((p) =>
                                  p.map((r, i) =>
                                    i === idx
                                      ? {
                                          ...r,
                                          damagedQty: e.target.value,
                                          condition: Number(e.target.value) > 0 ? 'PARTIAL_DAMAGE' : r.condition
                                        }
                                      : r
                                  )
                                )
                              }
                              className="w-20 h-8 px-2 text-right rounded-lg border bg-[#F7F8FA]"
                            />
                          </td>
                          <td className="p-2.5 text-right">
                            <p className="font-bold text-emerald-700">Sell: {sellable}</p>
                            {shortage > 0 && <p className="text-[10px] text-rose-600 font-bold">Short: -{shortage}</p>}
                            {excess > 0 && <p className="text-[10px] text-amber-600 font-bold">Excess: +{excess}</p>}
                          </td>
                          <td className="p-2.5 space-y-1.5">
                            <select
                              value={it.condition}
                              onChange={(e) => setItems((p) => p.map((r, i) => (i === idx ? { ...r, condition: e.target.value } : r)))}
                              className="w-full h-8 px-2 rounded-lg border bg-white"
                            >
                              <option value="GOOD">Good Condition</option>
                              <option value="PARTIAL_DAMAGE">Partial Damage</option>
                              <option value="DAMAGED">Damaged</option>
                            </select>
                            {(shortage > 0 || dmg > 0) && (
                              <select
                                required={shortage > 0}
                                value={it.shortageReason}
                                onChange={(e) => setItems((p) => p.map((r, i) => (i === idx ? { ...r, shortageReason: e.target.value } : r)))}
                                className="w-full h-8 px-2 rounded-lg border border-rose-300 bg-rose-50/40"
                              >
                                {REASONS.map((rs) => <option key={rs.value} value={rs.value}>{rs.label}</option>)}
                              </select>
                            )}
                          </td>
                          <td className="p-2.5 space-y-1.5">
                            <input
                              value={it.remarks}
                              onChange={(e) => setItems((p) => p.map((r, i) => (i === idx ? { ...r, remarks: e.target.value } : r)))}
                              placeholder="Notes..."
                              className="w-full h-8 px-2 rounded-lg border bg-[#F7F8FA]"
                            />
                            <label className="inline-flex items-center gap-1 text-[10px] text-[#12B8A6] cursor-pointer font-semibold">
                              <Upload className="w-3 h-3" />
                              <span>{filesMap[it.productId]?.name || 'Attach photo/doc'}</span>
                              <input
                                type="file"
                                accept="image/*,application/pdf"
                                className="hidden"
                                onChange={(e) => setFilesMap((p) => ({ ...p, [it.productId]: e.target.files?.[0] || null }))}
                              />
                            </label>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 bg-[#F7F8FA] p-3.5 rounded-xl border">
                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={isPartialDelivery}
                    onChange={(e) => setIsPartialDelivery(e.target.checked)}
                    className="rounded border-slate-300 text-[#12B8A6]"
                  />
                  <span>Partial Delivery (remaining dispatched quantity is still on the way; do not mark missing yet)</span>
                </label>
                <input
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Overall GRN / delivery note..."
                  className="h-9 px-3 rounded-xl border bg-white w-72"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setTarget(null)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button disabled={submitting} type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> {submitting ? 'Confirming GRN...' : 'Confirm Physical Receipt (GRN)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </EmployeeLayout>
  );
}
