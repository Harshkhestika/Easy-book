import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardList, Search, X, XCircle } from 'lucide-react';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { api } from '../../services/api.js';

export default function WarehouseRequestsPage() {
  const [requests, setRequests] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewItems, setReviewItems] = useState([]);
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [plannedDispatchDate, setPlannedDispatchDate] = useState('');
  const [assignedDispatchUid, setAssignedDispatchUid] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadRequests = async (q = search) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/warehouse/requests', {
        params: { status: statusFilter, search: q }
      });
      setRequests(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load incoming branch requests');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, [statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const openReviewModal = (reqRow) => {
    setError('');
    setReviewTarget(reqRow);
    setReviewRemarks(reqRow.reviewRemarks || '');
    setPlannedDispatchDate(reqRow.plannedDispatchDate ? String(reqRow.plannedDispatchDate).slice(0, 10) : '');
    setAssignedDispatchUid(reqRow.assignedDispatchUid || '');
    setReviewItems(
      (reqRow.items || []).map((it) => ({
        productId: it.productId,
        name: it.product?.name,
        sku: it.product?.sku,
        requestedQty: Number(it.requestedQty),
        availableQty: Number(it.availableWarehouseQty ?? 0),
        approvedQty: Math.min(Number(it.requestedQty), Number(it.availableWarehouseQty ?? 0)),
        remarks: it.remarks || ''
      }))
    );
  };

  const submitReview = async (action) => {
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      const payload =
        action === 'APPROVE'
          ? {
              action: 'APPROVE',
              reviewRemarks,
              ...(plannedDispatchDate ? { plannedDispatchDate: new Date(`${plannedDispatchDate}T00:00:00.000Z`).toISOString() } : {}),
              assignedDispatchUid,
              items: reviewItems.map((it) => ({
                productId: it.productId,
                approvedQty: Number(it.approvedQty),
                remarks: it.remarks
              }))
            }
          : { action: 'REJECT', reviewRemarks };

      const { data } = await api.post(`/warehouse/requests/${reviewTarget.id}/review`, payload);
      setReviewTarget(null);
      setNotice(`Request ${data.requestNo} marked ${data.status.replace('_', ' ')}.`);
      loadRequests();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Review submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <WarehouseLayout searchQuery={search} onSearchChange={setSearch}>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Fulfillment Queue"
          title="Incoming Branch Stock Requests"
          subtitle="Verify warehouse stock availability and approve, partially approve, or reject branch replenishment requests."
        />

        <form onSubmit={(e) => { e.preventDefault(); loadRequests(search); }} className="erp-card p-3.5 flex flex-wrap gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search Request ID, Branch, UID..." className="erp-input pl-9" />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="erp-input w-auto">
            <option value="ALL">All Statuses</option>
            <option value="PENDING_APPROVAL">Pending Approval</option>
            <option value="APPROVED">Approved</option>
            <option value="PARTIALLY_APPROVED">Partially Approved</option>
            <option value="PARTIALLY_DISPATCHED">Partially Dispatched</option>
            <option value="DISPATCHED">Dispatched</option>
            <option value="COMPLETED">Completed</option>
            <option value="REJECTED">Rejected</option>
          </select>
          <button type="submit" className="erp-btn-navy">Filter</button>
        </form>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs">{notice}</div>}

        {loading ? (
          <div className="h-52 rounded-2xl bg-white border animate-pulse" />
        ) : requests.length === 0 ? (
          <EmptyState icon={<ClipboardList className="w-6 h-6" />} title="No Branch Requests Found" description="Incoming stock requests from regular branches will appear here." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-[#64748B] border-b">
                <tr>
                  <th className="erp-th">Request ID</th>
                  <th className="erp-th">Requesting Branch</th>
                  <th className="erp-th">Requested By</th>
                  <th className="erp-th text-right">Products / Total Qty</th>
                  <th className="erp-th text-center">Priority</th>
                  <th className="erp-th text-center">Status</th>
                  <th className="erp-th text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {requests.map((r) => {
                  const totalQty = (r.items || []).reduce((s, it) => s + Number(it.requestedQty), 0);
                  return (
                    <tr key={r.id} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-slate-800/40">
                      <td className="p-3.5">
                        <p className="font-mono font-semibold text-[#12B8A6]">{r.requestNo}</p>
                        <p className="text-[11px] text-[#64748B]">{new Date(r.createdAt).toLocaleDateString('en-IN')}</p>
                      </td>
                      <td className="p-3.5 font-semibold">{r.requestingBranch?.name}</td>
                      <td className="p-3.5 font-mono">{r.requestedByUid}</td>
                      <td className="p-3.5 text-right">
                        {r.items?.length} item(s) · <strong>{totalQty}</strong>
                      </td>
                      <td className="p-3.5 text-center font-semibold">{r.priority}</td>
                      <td className="p-3.5 text-center">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="p-3.5 text-right">
                        {r.status === 'PENDING_APPROVAL' ? (
                          <button onClick={() => openReviewModal(r)} className="erp-btn-primary py-1.5 px-3">
                            Inspect &amp; Review
                          </button>
                        ) : (
                          <button onClick={() => openReviewModal(r)} className="erp-btn-secondary py-1.5 px-3">
                            View Items
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Review Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-xl my-8 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Review Stock Request {reviewTarget.requestNo}</h2>
                <p className="text-slate-500">From {reviewTarget.requestingBranch?.name} · Requested by {reviewTarget.requestedByUid}</p>
              </div>
              <button onClick={() => setReviewTarget(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            <div className="border rounded-xl overflow-x-auto">
              <table className="w-full">
                <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                  <tr>
                    <th className="p-2.5 text-left">Product / SKU</th>
                    <th className="p-2.5 text-right">Warehouse Stock</th>
                    <th className="p-2.5 text-right">Requested Qty</th>
                    <th className="p-2.5 text-right">Approved Qty</th>
                    <th className="p-2.5 text-left">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {reviewItems.map((it, idx) => (
                    <tr key={it.productId}>
                      <td className="p-2.5">
                        <p className="font-semibold">{it.name}</p>
                        <p className="text-[10px] font-mono text-slate-400">{it.sku}</p>
                      </td>
                      <td className={`p-2.5 text-right font-mono font-semibold ${it.availableQty < it.requestedQty ? 'text-amber-600' : 'text-emerald-600'}`}>
                        {it.availableQty}
                      </td>
                      <td className="p-2.5 text-right font-semibold">{it.requestedQty}</td>
                      <td className="p-2.5 text-right">
                        <input
                          type="number"
                          min="0"
                          max={Math.min(it.requestedQty, it.availableQty)}
                          step="0.01"
                          disabled={reviewTarget.status !== 'PENDING_APPROVAL'}
                          value={it.approvedQty}
                          onChange={(e) =>
                            setReviewItems((prev) => prev.map((r, i) => (i === idx ? { ...r, approvedQty: e.target.value } : r)))
                          }
                          className="w-24 h-8 px-2 text-right rounded-lg border bg-[#F7F8FA] outline-none font-bold"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          disabled={reviewTarget.status !== 'PENDING_APPROVAL'}
                          value={it.remarks}
                          onChange={(e) =>
                            setReviewItems((prev) => prev.map((r, i) => (i === idx ? { ...r, remarks: e.target.value } : r)))
                          }
                          className="w-full h-8 px-2 rounded-lg border bg-[#F7F8FA] outline-none"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Planned Dispatch Date</label>
                <input type="date" value={plannedDispatchDate} onChange={(e) => setPlannedDispatchDate(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Assign Dispatch Staff UID</label>
                <input value={assignedDispatchUid} onChange={(e) => setAssignedDispatchUid(e.target.value)} placeholder="EMP-0001" className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA] font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Review Remarks</label>
                <input value={reviewRemarks} onChange={(e) => setReviewRemarks(e.target.value)} placeholder="Approval / shortage reason..." className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
              </div>
            </div>

            {reviewTarget.status === 'PENDING_APPROVAL' && (
              <div className="flex justify-end gap-2 pt-2">
                <button disabled={submitting} type="button" onClick={() => submitReview('REJECT')} className="px-4 py-2 rounded-xl bg-rose-600 text-white font-semibold inline-flex items-center gap-1">
                  <XCircle className="w-4 h-4" /> Reject
                </button>
                <button disabled={submitting} type="button" onClick={() => submitReview('APPROVE')} className="px-5 py-2 rounded-xl bg-emerald-600 text-white font-semibold inline-flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> Approve / Partial Approve
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </WarehouseLayout>
  );
}
