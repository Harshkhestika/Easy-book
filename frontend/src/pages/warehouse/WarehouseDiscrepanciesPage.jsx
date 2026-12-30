import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Search, ShieldAlert, X } from 'lucide-react';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { api, API_BASE_URL } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function WarehouseDiscrepanciesPage({ embedded = false, fixedType = 'ALL' }) {
  const { user } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const Layout = isOwner ? OwnerLayout : WarehouseLayout;

  const [rows, setRows] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState(fixedType);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selected, setSelected] = useState(null);
  const [invStatus, setInvStatus] = useState('UNDER_INVESTIGATION');
  const [invNotes, setInvNotes] = useState('');
  const [resAction, setResAction] = useState('NONE');
  const [resNotes, setResNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadRows = async (q = search) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/warehouse/discrepancies', {
        params: { status: statusFilter, type: fixedType !== 'ALL' ? fixedType : typeFilter, search: q }
      });
      setRows(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load stock discrepancies');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setTypeFilter(fixedType);
  }, [fixedType]);

  useEffect(() => {
    loadRows();
  }, [statusFilter, typeFilter, fixedType]); // eslint-disable-line react-hooks/exhaustive-deps

  const openCase = (row) => {
    setError('');
    setSelected(row);
    setInvStatus('UNDER_INVESTIGATION');
    setInvNotes('');
    setResAction(
      row.type === 'EXCESS'
        ? 'ACCEPT_EXCESS'
        : row.type === 'DAMAGE'
          ? 'WRITE_OFF_DAMAGE'
          : 'REPLACEMENT_DISPATCH'
    );
    setResNotes('');
  };

  const handleInvestigate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { data } = await api.post(`/warehouse/discrepancies/${selected.id}/investigate`, {
        status: invStatus,
        notes: invNotes
      });
      setSelected(data);
      setInvNotes('');
      setNotice(`Investigation logged on ${data.discrepancyNo}.`);
      loadRows();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Investigation update failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolve = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { data } = await api.post(`/warehouse/discrepancies/${selected.id}/resolve`, {
        resolutionAction: resAction,
        finalStatus: 'RESOLVED',
        notes: resNotes
      });
      setSelected(data);
      setResNotes('');
      setNotice(`Discrepancy ${data.discrepancyNo} resolved (${resAction}).`);
      loadRows();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Resolution failed');
    } finally {
      setSubmitting(false);
    }
  };

  const origin = API_BASE_URL.replace('/api/v1', '');

  const content = (
    <div className="max-w-7xl mx-auto space-y-6">
      {!embedded && (
        <PageHeader
          badge="Quality & Reconciliation"
          title="Stock Discrepancies, Shortages & Damage Investigation"
          subtitle="Investigate dispatch-vs-receipt mismatches, attach review notes, accept/return excess, write off damage, or issue replacement dispatches."
        />
      )}

      <form onSubmit={(e) => { e.preventDefault(); loadRows(search); }} className="erp-card p-3.5 flex flex-wrap gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search DIS ID, Dispatch ID, Product, UID..." className="erp-input pl-9" />
        </div>
        {fixedType === 'ALL' && (
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="erp-input w-auto">
            <option value="ALL">All Types</option>
            <option value="SHORTAGE">Shortages</option>
            <option value="EXCESS">Excess</option>
            <option value="DAMAGE">Damaged</option>
          </select>
        )}
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="erp-input w-auto">
          <option value="ALL">All Statuses</option>
          <option value="REPORTED">Reported</option>
          <option value="UNDER_INVESTIGATION">Under Investigation</option>
          <option value="ACCEPTED">Accepted</option>
          <option value="REJECTED">Rejected</option>
          <option value="RESOLVED">Resolved</option>
          <option value="CLOSED">Closed</option>
        </select>
        <button type="submit" className="erp-btn-navy">Filter</button>
      </form>

      {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
      {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs">{notice}</div>}

      {loading ? (
        <div className="h-52 rounded-2xl bg-white border animate-pulse" />
      ) : rows.length === 0 ? (
        <EmptyState icon={<ShieldAlert className="w-6 h-6" />} title="No Discrepancies Found" description="Shortages, excess quantities, and damaged stock alerts appear here automatically." />
      ) : (
        <div className="erp-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F7F8FA] text-slate-500 border-b">
              <tr>
                <th className="p-3.5 text-left">Discrepancy ID</th>
                <th className="p-3.5 text-left">Type &amp; Product</th>
                <th className="p-3.5 text-left">Route</th>
                <th className="p-3.5 text-right">Disp / Recv</th>
                <th className="p-3.5 text-right">Variance Qty &amp; Value</th>
                <th className="p-3.5 text-center">Status</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((d) => {
                const varQty = Number(d.shortageQty) || Number(d.excessQty) || Number(d.damagedQty);
                return (
                  <tr key={d.id}>
                    <td className="p-3.5">
                      <p className="font-mono font-semibold text-rose-600">{d.discrepancyNo}</p>
                      <p className="text-[11px] font-mono text-slate-400">{d.stockDispatch?.dispatchNo}</p>
                    </td>
                    <td className="p-3.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold mr-1.5 ${d.type === 'EXCESS' ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'}`}>
                        {d.type}
                      </span>
                      <span className="font-semibold">{d.product?.name}</span>
                    </td>
                    <td className="p-3.5">
                      <p>{d.warehouse?.name} → {d.destinationBranch?.name}</p>
                      <p className="text-[11px] text-slate-400">By {d.reportedByUid}</p>
                    </td>
                    <td className="p-3.5 text-right font-mono">{Number(d.dispatchedQty)} / {Number(d.receivedQty)}</td>
                    <td className="p-3.5 text-right">
                      <p className="font-bold text-rose-600">{varQty} {d.product?.unitSymbol}</p>
                      <p className="text-[11px] text-slate-500">₹{Number(d.discrepancyValue).toLocaleString('en-IN')}</p>
                    </td>
                    <td className="p-3.5 text-center">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-semibold ${['RESOLVED', 'CLOSED'].includes(d.status) ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                        {d.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="p-3.5 text-right">
                      <button onClick={() => openCase(d)} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold">
                        {['RESOLVED', 'CLOSED'].includes(d.status) ? 'View Case' : 'Investigate'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Case Investigation & Resolution Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-xl my-8 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-rose-600" />
                  {selected.discrepancyNo} — {selected.type} Investigation
                </h2>
                <p className="text-slate-500">
                  {selected.product?.name} · Dispatch {selected.stockDispatch?.dispatchNo} · GRN {selected.stockReceipt?.grnNo}
                </p>
              </div>
              <button onClick={() => setSelected(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F7F8FA] p-3.5 rounded-xl border">
              <div><p className="text-slate-400">Dispatched</p><p className="font-bold">{Number(selected.dispatchedQty)}</p></div>
              <div><p className="text-slate-400">Received</p><p className="font-bold">{Number(selected.receivedQty)}</p></div>
              <div><p className="text-slate-400">Variance Value</p><p className="font-bold text-rose-600">₹{Number(selected.discrepancyValue).toLocaleString('en-IN')}</p></div>
              <div><p className="text-slate-400">Reason</p><p className="font-bold">{selected.reason}</p></div>
            </div>

            {selected.evidenceUrl && (
              <div>
                <a href={`${origin}${selected.evidenceUrl}`} target="_blank" rel="noreferrer" className="text-[#12B8A6] font-semibold underline">
                  View Attached Evidence Photo / Document
                </a>
              </div>
            )}

            <div className="border rounded-xl p-3 space-y-2 max-h-40 overflow-y-auto">
              <p className="font-bold">Audit &amp; Investigation Trail</p>
              {(selected.investigations || []).map((inv) => (
                <div key={inv.id} className="text-[11px] border-b last:border-b-0 pb-1.5">
                  <span className="font-mono font-semibold text-[#12B8A6]">{inv.actorUid}</span> ({inv.action}) — {inv.notes}
                  <span className="text-slate-400 ml-2">{new Date(inv.createdAt).toLocaleString('en-IN')}</span>
                </div>
              ))}
            </div>

            {!['RESOLVED', 'CLOSED'].includes(selected.status) && (
              <div className="grid md:grid-cols-2 gap-4 pt-1">
                <form onSubmit={handleInvestigate} className="border rounded-xl p-3.5 space-y-2.5">
                  <h3 className="font-bold">1. Log Investigation Note</h3>
                  <select value={invStatus} onChange={(e) => setInvStatus(e.target.value)} className="w-full h-9 px-2 rounded-lg border bg-[#F7F8FA]">
                    <option value="UNDER_INVESTIGATION">Under Investigation</option>
                    <option value="ACCEPTED">Accept Claim</option>
                    <option value="REJECTED">Reject Claim</option>
                  </select>
                  <textarea required minLength={3} rows={2} value={invNotes} onChange={(e) => setInvNotes(e.target.value)} placeholder="Driver check / CCTV / carton weight check..." className="w-full p-2 rounded-lg border bg-[#F7F8FA]" />
                  <button disabled={submitting} type="submit" className="w-full py-2 rounded-lg bg-slate-900 text-white font-semibold">
                    Save Investigation Update
                  </button>
                </form>

                <form onSubmit={handleResolve} className="border rounded-xl p-3.5 space-y-2.5">
                  <h3 className="font-bold">2. Authorize Resolution</h3>
                  <select value={resAction} onChange={(e) => setResAction(e.target.value)} className="w-full h-9 px-2 rounded-lg border bg-[#F7F8FA]">
                    {selected.type === 'EXCESS' && <option value="ACCEPT_EXCESS">Accept Excess into Sellable Stock</option>}
                    {selected.type === 'EXCESS' && <option value="RETURN_EXCESS">Return Excess to Warehouse</option>}
                    {selected.type === 'DAMAGE' && <option value="WRITE_OFF_DAMAGE">Write Off Damaged Stock</option>}
                    {(selected.type === 'SHORTAGE' || selected.type === 'DAMAGE') && (
                      <option value="REPLACEMENT_DISPATCH">Create Replacement Dispatch Request</option>
                    )}
                    <option value="ADJUST_STOCK">Adjust Stock Externally</option>
                    <option value="NONE">Close Without Stock Change</option>
                  </select>
                  <textarea required minLength={3} rows={2} value={resNotes} onChange={(e) => setResNotes(e.target.value)} placeholder="Final owner/manager authorization notes..." className="w-full p-2 rounded-lg border bg-[#F7F8FA]" />
                  <button disabled={submitting} type="submit" className="w-full py-2 rounded-lg bg-emerald-600 text-white font-semibold inline-flex items-center justify-center gap-1">
                    <CheckCircle2 className="w-4 h-4" /> Resolve &amp; Close
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) return content;
  return <Layout>{content}</Layout>;
}
