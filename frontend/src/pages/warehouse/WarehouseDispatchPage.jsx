import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Download, MapPin, Plus, Send, Truck, X } from 'lucide-react';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { ExternalDispatchModal, ManualReceiptModal } from '../../components/warehouse/ExternalDispatchModals.jsx';

const makeKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `dsp-${Date.now()}-${Math.random()}`;

export default function WarehouseDispatchPage({ mode = 'DISPATCH' }) {
  const { user, branches, company, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const canCreateExternal = isOwner || hasPermission?.('dispatch.external_create') || hasPermission?.('warehouse.dispatch');
  const canManualReceive = isOwner || hasPermission?.('dispatch.receive_manual');
  const canUpdateStatus = isOwner || hasPermission?.('dispatch.external_confirm');
  const warehouses = (branches || []).filter((b) => b.branchType === 'WAREHOUSE' && b.isActive !== false);

  const [readyRequests, setReadyRequests] = useState([]);
  const [dispatches, setDispatches] = useState([]);
  const [summary, setSummary] = useState(null);
  const [dispatchTypeFilter, setDispatchTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchFilter, setSearchFilter] = useState('');
  const [receipts, setReceipts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // External dispatch & manual receipt modal states
  const [extOpen, setExtOpen] = useState(false);
  const [products, setProducts] = useState([]);
  const [manualReceiptTarget, setManualReceiptTarget] = useState(null);

  // Create Dispatch Modal
  const [dispatchReq, setDispatchReq] = useState(null);
  const [dispatchItems, setDispatchItems] = useState([]);
  const [transportDetails, setTransportDetails] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [remarks, setRemarks] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(makeKey);
  const [submitting, setSubmitting] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [reqRes, dashRes, recRes, prodRes] = await Promise.all([
        api.get('/warehouse/requests'),
        api.get('/warehouse/dispatches/dashboard', {
          params: {
            dispatchType: dispatchTypeFilter,
            status: mode === 'IN_TRANSIT' ? 'ALL' : statusFilter,
            search: searchFilter
          }
        }),
        api.get('/warehouse/receipts'),
        api.get('/products').catch(() => ({ data: [] }))
      ]);
      setProducts(prodRes.data || []);
      setReadyRequests(
        reqRes.data.filter((r) => ['APPROVED', 'PARTIALLY_APPROVED', 'PENDING_DISPATCH', 'PARTIALLY_DISPATCHED'].includes(r.status))
      );
      const rows = dashRes.data?.dispatches || [];
      setSummary(dashRes.data?.summary || null);
      setDispatches(
        mode === 'IN_TRANSIT'
          ? rows.filter((d) => ['DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(d.status))
          : rows
      );
      setReceipts(recRes.data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load warehouse dispatch data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [mode, dispatchTypeFilter, statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const downloadExport = async (format) => {
    const res = await api.get(`/warehouse/dispatches/export/${format}`, {
      params: { dispatchType: dispatchTypeFilter, status: statusFilter, search: searchFilter },
      responseType: 'blob'
    });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `warehouse-dispatches.${format === 'excel' ? 'xlsx' : format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmExternalDraft = async (id) => {
    setError('');
    try {
      const { data } = await api.post(`/warehouse/external-dispatches/${id}/confirm`);
      setNotice(`External Dispatch ${data.dispatchNo} confirmed & marked In Transit!`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to confirm external draft');
    }
  };

  const handleStatusChange = async (id, nextStatus) => {
    setError('');
    try {
      const { data } = await api.patch(`/warehouse/external-dispatches/${id}/status`, { status: nextStatus });
      setNotice(`Dispatch ${data.dispatchNo} updated to ${data.status.replace(/_/g, ' ')}.`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update dispatch status');
    }
  };

  const openDispatchModal = (reqRow) => {
    setError('');
    setDispatchReq(reqRow);
    setIdempotencyKey(makeKey());
    setTransportDetails('');
    setVehicleNumber('');
    setExpectedDeliveryDate('');
    setRemarks('');
    setDispatchItems(
      (reqRow.items || [])
        .filter((it) => Number(it.approvedQty) > Number(it.dispatchedQty))
        .map((it) => {
          const remainingApproved = Number(it.approvedQty) - Number(it.dispatchedQty);
          const whAvail = Number(it.availableWarehouseQty ?? remainingApproved);
          return {
            productId: it.productId,
            name: it.product?.name,
            sku: it.product?.sku,
            unit: it.product?.unitSymbol,
            approvedRemaining: remainingApproved,
            whAvail,
            dispatchedQty: Math.min(remainingApproved, whAvail),
            batchNumber: '',
            remarks: ''
          };
        })
    );
  };

  const handleConfirmDispatch = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const toSend = dispatchItems.filter((it) => Number(it.dispatchedQty) > 0);
    if (!toSend.length) return setError('Enter dispatched quantity > 0 for at least one product.');
    setSubmitting(true);
    try {
      const { data } = await api.post('/warehouse/dispatches', {
        stockRequestId: dispatchReq.id,
        transportDetails,
        vehicleNumber,
        ...(expectedDeliveryDate ? { expectedDeliveryDate: new Date(`${expectedDeliveryDate}T00:00:00.000Z`).toISOString() } : {}),
        remarks,
        idempotencyKey,
        items: toSend.map((it) => ({
          productId: it.productId,
          dispatchedQty: Number(it.dispatchedQty),
          batchNumber: it.batchNumber,
          remarks: it.remarks
        }))
      });
      setDispatchReq(null);
      setNotice(`Dispatch ${data.dispatch.dispatchNo} confirmed! Warehouse stock deducted & marked In Transit to ${dispatchReq.requestingBranch?.name}.`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Dispatch confirmation failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Direct Dispatch Modal (warehouse -> regular branch without prior request)
  const [directOpen, setDirectOpen] = useState(false);
  const [regularBranches, setRegularBranches] = useState([]);
  const [whInventory, setWhInventory] = useState([]);
  const [directDestBranchId, setDirectDestBranchId] = useState('');
  const [directProductId, setDirectProductId] = useState('');
  const [directQty, setDirectQty] = useState('');
  const [directBatch, setDirectBatch] = useState('');
  const [directTransport, setDirectTransport] = useState('');
  const [directVehicle, setDirectVehicle] = useState('');
  const [directDeliveryDate, setDirectDeliveryDate] = useState('');
  const [directRemarks, setDirectRemarks] = useState('');

  const openDirectModal = async () => {
    setError('');
    setIdempotencyKey(makeKey());
    setDirectQty('');
    setDirectBatch('');
    setDirectTransport('');
    setDirectVehicle('');
    setDirectDeliveryDate('');
    setDirectRemarks('');
    try {
      const [brRes, invRes] = await Promise.all([api.get('/branches'), api.get('/inventory')]);
      const regs = (brRes.data || []).filter((b) => b.branchType === 'REGULAR');
      const rawInv = Array.isArray(invRes.data) ? invRes.data : (invRes.data?.items || []);
      const whRows = rawInv.filter((i) => Number(i.quantity) > 0);
      setRegularBranches(regs);
      setWhInventory(whRows);
      if (regs[0]) setDirectDestBranchId(regs[0].id);
      if (whRows[0]) setDirectProductId(whRows[0].productId);
      setDirectOpen(true);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load warehouse stock for direct dispatch');
    }
  };

  const handleConfirmDirectDispatch = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!directDestBranchId || !directProductId || Number(directQty) <= 0) {
      return setError('Select a destination regular branch, product, and dispatch quantity > 0.');
    }
    setSubmitting(true);
    try {
      const { data } = await api.post('/warehouse/dispatches', {
        destinationBranchId: directDestBranchId,
        transportDetails: directTransport,
        vehicleNumber: directVehicle,
        ...(directDeliveryDate ? { expectedDeliveryDate: new Date(`${directDeliveryDate}T00:00:00.000Z`).toISOString() } : {}),
        remarks: directRemarks,
        idempotencyKey,
        items: [{ productId: directProductId, dispatchedQty: Number(directQty), batchNumber: directBatch }]
      });
      setDirectOpen(false);
      setNotice(`Direct Dispatch ${data.dispatch.dispatchNo} confirmed! Warehouse stock deducted & marked In Transit.`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Direct dispatch failed');
    } finally {
      setSubmitting(false);
    }
  };

  const pageTitle =
    mode === 'IN_TRANSIT'
      ? 'Goods in Transit'
      : mode === 'RECEIPTS'
        ? 'Branch Delivery Receipts (GRN)'
        : 'Dispatch Management';

  return (
    <WarehouseLayout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Dispatch & Logistics"
          title={pageTitle}
          subtitle={
            mode === 'RECEIPTS'
              ? 'Confirmed Goods Receipt Notes (GRN) with verified accepted, damaged, and shortage breakdowns.'
              : 'Create partial or full dispatches from approved branch requests and monitor goods currently in transit.'
          }
          actions={
            mode === 'DISPATCH' && (
              <>
                {canCreateExternal && (
                  <button onClick={() => setExtOpen(true)} className="erp-btn-navy">
                    <MapPin className="w-4 h-4 text-[#D6B46A]" /> Manual / External Dispatch
                  </button>
                )}
                <button onClick={openDirectModal} className="erp-btn-primary">
                  <Send className="w-4 h-4" /> Direct Dispatch to Branch
                </button>
              </>
            )
          }
        />

        {mode !== 'RECEIPTS' && (
          <div className="erp-card p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap gap-2 items-center">
              {[
                { key: 'ALL', label: `All (${summary?.total || dispatches.length})` },
                { key: 'BRANCH_TRANSFER', label: `Branch Transfers (${summary?.branchTransfers || 0})` },
                { key: 'EXTERNAL_DISPATCH', label: `External Dispatches (${summary?.externalDispatches || 0})` }
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setDispatchTypeFilter(t.key)}
                  className={`px-3 py-1.5 rounded-xl font-semibold transition ${dispatchTypeFilter === t.key ? 'bg-[#101827] text-white' : 'bg-[#F7F8FA] border border-slate-200 text-[#64748B]'}`}
                >
                  {t.label}
                </button>
              ))}
              {mode !== 'IN_TRANSIT' && (
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="erp-input h-8 w-auto">
                  <option value="ALL">All Statuses</option>
                  {['DRAFT', 'DISPATCHED', 'IN_TRANSIT', 'DELIVERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'DELIVERY_FAILED', 'RETURNED', 'CANCELLED'].map((s) => (
                    <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
                  ))}
                </select>
              )}
              <input
                placeholder="Search #, destination, vehicle..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') loadAll(); }}
                className="erp-input h-8 w-auto"
              />
              <button type="button" onClick={loadAll} className="h-8 px-3 rounded-xl bg-slate-900 text-white font-semibold">Go</button>
            </div>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => downloadExport('excel')} className="px-2.5 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1">
                <Download className="w-3.5 h-3.5 text-emerald-600" /> Excel
              </button>
              <button type="button" onClick={() => downloadExport('pdf')} className="px-2.5 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1">
                <Download className="w-3.5 h-3.5 text-rose-600" /> PDF
              </button>
            </div>
          </div>
        )}

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">{notice}</div>}

        {loading ? (
          <div className="h-52 rounded-2xl bg-white border animate-pulse" />
        ) : (
          <>
            {mode === 'DISPATCH' && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-hidden">
                <div className="p-4 border-b flex items-center justify-between">
                  <h2 className="text-sm font-bold">Approved Requests Awaiting Dispatch ({readyRequests.length})</h2>
                </div>
                {readyRequests.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">All approved branch requests have been dispatched.</div>
                ) : (
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                      <tr>
                        <th className="p-3 text-left">Request ID</th>
                        <th className="p-3 text-left">Destination Branch</th>
                        <th className="p-3 text-left">Pending Items</th>
                        <th className="p-3 text-center">Status</th>
                        <th className="p-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {readyRequests.map((r) => (
                        <tr key={r.id}>
                          <td className="p-3 font-mono font-semibold text-[#12B8A6]">{r.requestNo}</td>
                          <td className="p-3 font-semibold">{r.requestingBranch?.name}</td>
                          <td className="p-3">
                            {(r.items || []).map((i) => `${i.product?.name} (${Number(i.approvedQty) - Number(i.dispatchedQty)} rem)`).join(', ')}
                          </td>
                          <td className="p-3 text-center">{r.status.replace('_', ' ')}</td>
                          <td className="p-3 text-right">
                            <button onClick={() => openDispatchModal(r)} className="px-3 py-1.5 rounded-lg bg-[#12B8A6] text-white font-semibold inline-flex items-center gap-1">
                              <Plus className="w-3.5 h-3.5" /> Create Dispatch
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {mode !== 'RECEIPTS' && (
              dispatches.length === 0 ? (
                <EmptyState icon={<Truck className="w-6 h-6" />} title="No Dispatches Found" description="Created warehouse dispatches and in-transit shipments appear here." />
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-x-auto">
                  <div className="p-4 border-b"><h2 className="text-sm font-bold">{mode === 'IN_TRANSIT' ? 'Active In-Transit Shipments' : 'All Dispatches'}</h2></div>
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                      <tr>
                        <th className="p-3.5 text-left">Dispatch ID</th>
                        <th className="p-3.5 text-left">Mode / Purpose</th>
                        <th className="p-3.5 text-left">Destination</th>
                        <th className="p-3.5 text-left">Dispatched Items</th>
                        <th className="p-3.5 text-left">Vehicle / Driver / By</th>
                        <th className="p-3.5 text-center">Status</th>
                        <th className="p-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {dispatches.map((d) => {
                        const isExternal = d.dispatchType === 'EXTERNAL_DISPATCH';
                        const destTitle = isExternal
                          ? `${d.externalDestSnapshot?.destinationName || d.externalDestination?.destinationName || 'External'} (${d.externalDestSnapshot?.city || ''})`
                          : d.destinationBranch?.name;
                        const canSelfCheck = company?.allowSelfDispatchReceive || isOwner || d.dispatchedByUserId !== user?.id;
                        return (
                        <tr key={d.id}>
                          <td className="p-3.5">
                            <p className="font-mono font-semibold text-[#12B8A6]">{d.dispatchNo}</p>
                            <p className="text-[11px] text-slate-500">{new Date(d.dispatchDate).toLocaleString('en-IN')}</p>
                          </td>
                          <td className="p-3.5">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isExternal ? 'bg-indigo-50 text-indigo-700' : 'bg-blue-50 text-blue-700'}`}>
                              {isExternal ? 'EXTERNAL' : 'BRANCH TRANSFER'}
                            </span>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              {d.stockRequest?.requestNo || d.dispatchPurpose?.replace(/_/g, ' ')}
                            </div>
                          </td>
                          <td className="p-3.5">
                            <div className="font-semibold">{destTitle}</div>
                            {isExternal && d.externalDestSnapshot?.mobile && (
                              <div className="text-[10px] text-slate-400">{d.externalDestSnapshot.destinationType} · {d.externalDestSnapshot.mobile}</div>
                            )}
                          </td>
                          <td className="p-3.5">
                            {(d.items || []).map((i) => `${i.product?.name}: ${Number(i.dispatchedQty)} (Recv: ${Number(i.receivedQty)})`).join(', ')}
                          </td>
                          <td className="p-3.5 text-slate-500">
                            {[d.vehicleNumber, d.driverName, d.lrNumber ? `LR:${d.lrNumber}` : ''].filter(Boolean).join(' · ') || d.transportDetails || '—'} · {d.dispatchedByUid}
                          </td>
                          <td className="p-3.5 text-center">
                            <span className="px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 text-[11px] font-semibold">
                              {d.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="p-3.5 text-right space-x-1">
                            {isExternal && d.status === 'DRAFT' && (
                              <button type="button" onClick={() => handleConfirmExternalDraft(d.id)} className="px-2.5 py-1 rounded-lg bg-[#12B8A6] text-white font-semibold text-[11px]">
                                Confirm Dispatch
                              </button>
                            )}
                            {isExternal && ['IN_TRANSIT', 'DISPATCHED', 'DELIVERED', 'PARTIALLY_RECEIVED', 'DELIVERY_FAILED'].includes(d.status) && canManualReceive && canSelfCheck && (
                              <button type="button" onClick={() => setManualReceiptTarget(d)} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold text-[11px] inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Mark Received
                              </button>
                            )}
                            {isExternal && ['IN_TRANSIT', 'DISPATCHED'].includes(d.status) && canUpdateStatus && (
                              <select
                                value=""
                                onChange={(e) => { if (e.target.value) handleStatusChange(d.id, e.target.value); }}
                                className="h-7 px-1.5 rounded-lg border bg-[#F7F8FA] text-[10px]"
                              >
                                <option value="">Status...</option>
                                <option value="DELIVERED">Delivered</option>
                                <option value="DELIVERY_FAILED">Delivery Failed</option>
                                <option value="RETURNED">Returned to Warehouse</option>
                              </select>
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {mode === 'RECEIPTS' && (
              receipts.length === 0 ? (
                <EmptyState icon={<ClipboardCheck className="w-6 h-6" />} title="No GRN Receipts Yet" description="Branch delivery confirmations (GRNs) appear here once received." />
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                      <tr>
                        <th className="p-3.5 text-left">GRN No</th>
                        <th className="p-3.5 text-left">Dispatch ID</th>
                        <th className="p-3.5 text-left">Destination Branch</th>
                        <th className="p-3.5 text-left">Verified Items</th>
                        <th className="p-3.5 text-left">Received By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {receipts.map((rc) => (
                        <tr key={rc.id}>
                          <td className="p-3.5">
                            <p className="font-mono font-semibold text-emerald-700">{rc.grnNo}</p>
                            <p className="text-[11px] text-slate-500">{new Date(rc.receiptDate).toLocaleString('en-IN')}</p>
                          </td>
                          <td className="p-3.5 font-mono">{rc.stockDispatch?.dispatchNo}</td>
                          <td className="p-3.5 font-semibold">{rc.destinationBranch?.name}</td>
                          <td className="p-3.5">
                            {(rc.items || []).map((i) => `${i.product?.name}: Acc ${Number(i.acceptedQty)}, Dmg ${Number(i.damagedQty)}, Short ${Number(i.shortageQty)}`).join(' | ')}
                          </td>
                          <td className="p-3.5 font-mono">{rc.receivedByUid}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </>
        )}
      </div>

      {/* Create Dispatch Modal */}
      {dispatchReq && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-xl my-8 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Confirm Dispatch for {dispatchReq.requestNo}</h2>
                <p className="text-slate-500">From {dispatchReq.warehouse?.name} → {dispatchReq.requestingBranch?.name}</p>
              </div>
              <button onClick={() => setDispatchReq(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            <form onSubmit={handleConfirmDispatch} className="space-y-4">
              <div className="border rounded-xl overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                    <tr>
                      <th className="p-2.5 text-left">Product</th>
                      <th className="p-2.5 text-right">Warehouse Stock</th>
                      <th className="p-2.5 text-right">Approved Rem.</th>
                      <th className="p-2.5 text-right">Dispatch Qty</th>
                      <th className="p-2.5 text-left">Batch No</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {dispatchItems.map((it, idx) => (
                      <tr key={it.productId}>
                        <td className="p-2.5 font-semibold">{it.name} <span className="font-mono text-slate-400">({it.sku})</span></td>
                        <td className="p-2.5 text-right font-mono">{it.whAvail}</td>
                        <td className="p-2.5 text-right font-semibold">{it.approvedRemaining}</td>
                        <td className="p-2.5 text-right">
                          <input
                            type="number"
                            min="0"
                            max={Math.min(it.approvedRemaining, it.whAvail)}
                            step="0.01"
                            value={it.dispatchedQty}
                            onChange={(e) =>
                              setDispatchItems((p) => p.map((r, i) => (i === idx ? { ...r, dispatchedQty: e.target.value } : r)))
                            }
                            className="w-24 h-8 px-2 text-right rounded-lg border bg-[#F7F8FA] font-bold"
                          />
                        </td>
                        <td className="p-2.5">
                          <input
                            value={it.batchNumber}
                            onChange={(e) =>
                              setDispatchItems((p) => p.map((r, i) => (i === idx ? { ...r, batchNumber: e.target.value } : r)))
                            }
                            placeholder="Optional"
                            className="w-28 h-8 px-2 rounded-lg border bg-[#F7F8FA]"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Transport / Courier</label>
                  <input value={transportDetails} onChange={(e) => setTransportDetails(e.target.value)} placeholder="Company Van / BlueDart" className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Vehicle Number</label>
                  <input value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} placeholder="RJ-14-XX-1234" className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA] font-mono" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Expected Delivery Date</label>
                  <input type="date" value={expectedDeliveryDate} onChange={(e) => setExpectedDeliveryDate(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Dispatch Remarks</label>
                <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Packed in sealed cartons..." className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setDispatchReq(null)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button disabled={submitting} type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold inline-flex items-center gap-1.5">
                  <Send className="w-4 h-4" /> {submitting ? 'Dispatching...' : 'Confirm Dispatch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Direct Dispatch Modal */}
      {directOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-xl my-8 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Direct Warehouse Dispatch to Branch</h2>
                <p className="text-slate-500">Internal stock transfer — carrying cost moves without creating sales revenue or profit.</p>
              </div>
              <button onClick={() => setDirectOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleConfirmDirectDispatch} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Destination Regular Branch *</label>
                <select required value={directDestBranchId} onChange={(e) => setDirectDestBranchId(e.target.value)} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]">
                  {regularBranches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.branchCode})</option>
                  ))}
                </select>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Warehouse Product *</label>
                  <select required value={directProductId} onChange={(e) => setDirectProductId(e.target.value)} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]">
                    {whInventory.map((i) => (
                      <option key={i.productId} value={i.productId}>
                        {i.product?.name} ({i.product?.sku}) — Avail: {Number(i.quantity)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Dispatch Quantity *</label>
                  <input required type="number" step="0.01" min="0.01" value={directQty} onChange={(e) => setDirectQty(e.target.value)} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA] font-bold" />
                </div>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Batch No</label>
                  <input value={directBatch} onChange={(e) => setDirectBatch(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Transport / Courier</label>
                  <input value={directTransport} onChange={(e) => setDirectTransport(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Vehicle Number</label>
                  <input value={directVehicle} onChange={(e) => setDirectVehicle(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA] font-mono" />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Expected Delivery Date</label>
                  <input type="date" value={directDeliveryDate} onChange={(e) => setDirectDeliveryDate(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Remarks</label>
                  <input value={directRemarks} onChange={(e) => setDirectRemarks(e.target.value)} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setDirectOpen(false)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button disabled={submitting} type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold inline-flex items-center gap-1.5">
                  <Send className="w-4 h-4" /> {submitting ? 'Dispatching...' : 'Confirm Direct Dispatch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ExternalDispatchModal
        open={extOpen}
        onClose={() => setExtOpen(false)}
        warehouses={warehouses}
        products={products}
        onSuccess={(dispatch, action) => {
          setNotice(
            action === 'DRAFT'
              ? `External Dispatch ${dispatch.dispatchNo} saved as Draft.`
              : `External Dispatch ${dispatch.dispatchNo} confirmed & stock deducted!`
          );
          loadAll();
        }}
      />

      <ManualReceiptModal
        dispatch={manualReceiptTarget}
        onClose={() => setManualReceiptTarget(null)}
        onSuccess={(dispatch, receipt) => {
          setNotice(
            receipt
              ? `Manual delivery receipt ${receipt.receiptNo} recorded (${dispatch.status.replace(/_/g, ' ')}).`
              : `External dispatch ${dispatch.dispatchNo} updated after receipt reversal.`
          );
          loadAll();
        }}
      />
    </WarehouseLayout>
  );
}
