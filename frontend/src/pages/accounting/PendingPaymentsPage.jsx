import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, CreditCard, Search, X } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

const METHODS = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE'];
const fmt = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function PendingPaymentsPage() {
  const { branches } = useAuth();
  const [tab, setTab] = useState('RECEIVABLES');
  const [branchId, setBranchId] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [data, setData] = useState({
    summary: { totalReceivable: 0, totalPayable: 0, netPosition: 0, overdueReceivables: 0, overduePayables: 0 },
    receivables: [],
    payables: [],
    recentPayments: []
  });

  // Settle modal state: { kind: 'RECEIVABLE' | 'PAYABLE', record }
  const [settleTarget, setSettleTarget] = useState(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('BANK_TRANSFER');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadPayments = async (q = search) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/accounting/pending-payments', {
        params: { branchId, search: q }
      });
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load pending payments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayments();
  }, [branchId]); // eslint-disable-line react-hooks/exhaustive-deps

  const openSettle = (kind, record) => {
    setError('');
    setSettleTarget({ kind, record });
    setAmount(String(Number(record.balanceDue)));
    setMethod('BANK_TRANSFER');
    setNotes('');
  };

  const handleSettle = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      const isRec = settleTarget.kind === 'RECEIVABLE';
      const endpoint = isRec ? '/accounting/receivables/settle' : '/accounting/payables/settle';
      const payload = isRec
        ? { salesInvoiceId: settleTarget.record.id, amount: Number(amount), method, notes }
        : { purchaseId: settleTarget.record.id, amount: Number(amount), method, notes };
      const res = await api.post(endpoint, payload);
      setSettleTarget(null);
      setNotice(
        `${isRec ? 'Receipt' : 'Payment'} of ${fmt(amount)} recorded${res.data.voucherNo ? ` (Voucher ${res.data.voucherNo})` : ''}.`
      );
      loadPayments();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to settle payment');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <OwnerLayout searchQuery={search} onSearchChange={setSearch}>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Collections & Payables"
          title="Pending Payments & Settlements"
          subtitle="Track outstanding customer receivables & supplier payables and post partial or full payment vouchers."
          actions={
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="erp-input w-auto"
            >
              <option value="ALL">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.branchCode})</option>
              ))}
            </select>
          }
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard accent="teal" label="Receivables Due (Customers)" value={fmt(data.summary.totalReceivable)} sub={`${data.receivables.length} pending invoice(s)`} />
          <StatCard accent="gold" danger={data.summary.totalPayable > 0} label="Payables Due (Suppliers)" value={fmt(data.summary.totalPayable)} sub={`${data.payables.length} pending bill(s)`} />
          <StatCard accent="navy" label="Net Cashflow Position" value={fmt(data.summary.netPosition)} sub="Receivables minus Payables" />
          <StatCard accent="gold" danger={(data.summary.overdueReceivables + data.summary.overduePayables) > 0} label="Overdue Items" value={data.summary.overdueReceivables + data.summary.overduePayables} sub={`${data.summary.overdueReceivables} rec · ${data.summary.overduePayables} pay`} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="erp-card flex gap-2 p-1.5">
            <button
              onClick={() => setTab('RECEIVABLES')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${tab === 'RECEIVABLES' ? 'bg-[#101827] text-white' : 'text-[#64748B]'}`}
            >
              <ArrowDownLeft className={`w-4 h-4 ${tab === 'RECEIVABLES' ? 'text-[#12B8A6]' : ''}`} /> Receivables ({data.receivables.length})
            </button>
            <button
              onClick={() => setTab('PAYABLES')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${tab === 'PAYABLES' ? 'bg-[#101827] text-white' : 'text-[#64748B]'}`}
            >
              <ArrowUpRight className={`w-4 h-4 ${tab === 'PAYABLES' ? 'text-[#12B8A6]' : ''}`} /> Payables ({data.payables.length})
            </button>
            <button
              onClick={() => setTab('HISTORY')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${tab === 'HISTORY' ? 'bg-[#101827] text-white' : 'text-[#64748B]'}`}
            >
              <CheckCircle2 className={`w-4 h-4 ${tab === 'HISTORY' ? 'text-[#12B8A6]' : ''}`} /> Settlement History ({data.recentPayments.length})
            </button>
          </div>

          <form onSubmit={(e) => { e.preventDefault(); loadPayments(search); }} className="flex gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search party or invoice..."
                className="erp-input pl-9 w-56"
              />
            </div>
            <button type="submit" className="erp-btn-navy">Search</button>
          </form>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs">{notice}</div>}

        {loading ? (
          <div className="h-52 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : (
          <>
            {tab === 'RECEIVABLES' && (
              data.receivables.length === 0 ? (
                <EmptyState icon={<CreditCard className="w-6 h-6" />} title="All Receivables Cleared" description="No pending customer invoice balances right now." />
              ) : (
                <div className="erp-card overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                      <tr>
                        <th className="p-3.5 text-left">Invoice No</th>
                        <th className="p-3.5 text-left">Customer</th>
                        <th className="p-3.5 text-left">Branch</th>
                        <th className="p-3.5 text-right">Total</th>
                        <th className="p-3.5 text-right">Paid</th>
                        <th className="p-3.5 text-right">Balance Due</th>
                        <th className="p-3.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.receivables.map((r) => (
                        <tr key={r.id}>
                          <td className="p-3.5">
                            <p className="font-mono font-semibold text-[#12B8A6]">{r.invoiceNo}</p>
                            <p className="text-[11px] text-slate-500">{new Date(r.invoiceDate).toLocaleDateString('en-IN')}</p>
                          </td>
                          <td className="p-3.5">
                            <p className="font-semibold">{r.customer?.name}</p>
                            <p className="text-[11px] text-slate-400">{r.customer?.mobile || r.customer?.customerCode}</p>
                          </td>
                          <td className="p-3.5">{r.branch?.name}</td>
                          <td className="p-3.5 text-right">{fmt(r.grandTotal)}</td>
                          <td className="p-3.5 text-right text-emerald-600">{fmt(r.amountPaid)}</td>
                          <td className="p-3.5 text-right font-bold text-amber-600">{fmt(r.balanceDue)}</td>
                          <td className="p-3.5 text-right">
                            <button onClick={() => openSettle('RECEIVABLE', r)} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">
                              Collect Payment
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {tab === 'PAYABLES' && (
              data.payables.length === 0 ? (
                <EmptyState icon={<CreditCard className="w-6 h-6" />} title="All Payables Cleared" description="No pending supplier purchase balances right now." />
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                      <tr>
                        <th className="p-3.5 text-left">Supplier Bill</th>
                        <th className="p-3.5 text-left">Supplier</th>
                        <th className="p-3.5 text-left">Branch</th>
                        <th className="p-3.5 text-right">Total</th>
                        <th className="p-3.5 text-right">Paid</th>
                        <th className="p-3.5 text-right">Balance Due</th>
                        <th className="p-3.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.payables.map((p) => (
                        <tr key={p.id}>
                          <td className="p-3.5">
                            <p className="font-mono font-semibold text-[#12B8A6]">{p.supplierInvNo}</p>
                            <p className="text-[11px] text-slate-500">{new Date(p.purchaseDate).toLocaleDateString('en-IN')}</p>
                          </td>
                          <td className="p-3.5">
                            <p className="font-semibold">{p.supplier?.name || 'Supplier'}</p>
                            <p className="text-[11px] text-slate-400">{p.supplier?.mobile || p.supplier?.supplierCode}</p>
                          </td>
                          <td className="p-3.5">{p.branch?.name}</td>
                          <td className="p-3.5 text-right">{fmt(p.grandTotal)}</td>
                          <td className="p-3.5 text-right text-emerald-600">{fmt(p.paidAmount)}</td>
                          <td className="p-3.5 text-right font-bold text-rose-600">{fmt(p.balanceDue)}</td>
                          <td className="p-3.5 text-right">
                            <button onClick={() => openSettle('PAYABLE', p)} className="px-3 py-1.5 rounded-lg bg-[#12B8A6] hover:bg-[#0e9f90] text-white font-semibold">
                              Pay Supplier
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {tab === 'HISTORY' && (
              data.recentPayments.length === 0 ? (
                <EmptyState icon={<CheckCircle2 className="w-6 h-6" />} title="No Settlements Recorded" description="Customer receipts and supplier payments will appear here." />
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                      <tr>
                        <th className="p-3.5 text-left">Date</th>
                        <th className="p-3.5 text-left">Direction</th>
                        <th className="p-3.5 text-left">Ledger / Party</th>
                        <th className="p-3.5 text-left">Branch</th>
                        <th className="p-3.5 text-left">Method &amp; Notes</th>
                        <th className="p-3.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.recentPayments.map((pm) => (
                        <tr key={pm.id}>
                          <td className="p-3.5">{new Date(pm.paymentDate).toLocaleDateString('en-IN')}</td>
                          <td className="p-3.5">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${pm.direction === 'RECEIPT' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                              {pm.direction}
                            </span>
                          </td>
                          <td className="p-3.5 font-semibold">{pm.ledger?.name}</td>
                          <td className="p-3.5">{pm.branch?.name}</td>
                          <td className="p-3.5 text-slate-500">{pm.method.replace('_', ' ')} {pm.notes ? `· ${pm.notes}` : ''}</td>
                          <td className="p-3.5 text-right font-bold">{fmt(pm.amount)}</td>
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

      {/* Settlement Modal */}
      {settleTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold">
                  {settleTarget.kind === 'RECEIVABLE' ? 'Collect Customer Payment' : 'Pay Supplier Bill'}
                </h2>
                <p className="text-xs text-slate-500">
                  {settleTarget.kind === 'RECEIVABLE'
                    ? `Invoice ${settleTarget.record.invoiceNo} · Due ${fmt(settleTarget.record.balanceDue)}`
                    : `Bill ${settleTarget.record.supplierInvNo} · Due ${fmt(settleTarget.record.balanceDue)}`}
                </p>
              </div>
              <button onClick={() => setSettleTarget(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSettle} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1">Settlement Amount (₹) *</label>
                <input
                  required
                  type="number"
                  min="0.01"
                  max={Number(settleTarget.record.balanceDue)}
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none font-semibold"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Payment Method</label>
                <select value={method} onChange={(e) => setMethod(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none">
                  {METHODS.map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Reference / Notes</label>
                <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="NEFT UTR / UPI ref / cheque no..." className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSettleTarget(null)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold disabled:opacity-60">
                  {submitting ? 'Posting Voucher...' : 'Confirm & Post Voucher'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </OwnerLayout>
  );
}
