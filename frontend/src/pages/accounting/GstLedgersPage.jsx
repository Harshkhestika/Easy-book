import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, FileSpreadsheet, Plus, Receipt, Trash2, Wallet, X } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

const TABS = [
  { id: 'GST', label: 'GST Summary & Slabs', icon: FileSpreadsheet },
  { id: 'LEDGERS', label: 'Ledgers & Trial Balance', icon: BookOpen },
  { id: 'VOUCHERS', label: 'Voucher Daybook', icon: Receipt },
  { id: 'CASHBOOK', label: 'Expenses & Income', icon: Wallet }
];

const PAYMENT_METHODS = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE'];
const VOUCHER_TYPES = ['JOURNAL', 'CONTRA', 'PAYMENT', 'RECEIPT'];

const fmt = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function GstLedgersPage() {
  const { branches } = useAuth();
  const [tab, setTab] = useState('GST');
  const [branchId, setBranchId] = useState('ALL');
  const [dateRange, setDateRange] = useState('THIS_MONTH');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [gstData, setGstData] = useState(null);
  const [ledgerData, setLedgerData] = useState({ groups: [], ledgers: [], trialBalance: { totalDebit: 0, totalCredit: 0, isBalanced: true } });
  const [vouchers, setVouchers] = useState([]);
  const [cashbook, setCashbook] = useState({ expenses: [], incomes: [] });

  // Modals
  const [openLedger, setOpenLedger] = useState(false);
  const [ledgerForm, setLedgerForm] = useState({ name: '', ledgerGroupId: '', branchId: '', openingBalance: '0' });

  const [openVoucher, setOpenVoucher] = useState(false);
  const [voucherForm, setVoucherForm] = useState({
    branchId: '',
    type: 'JOURNAL',
    narration: '',
    entries: [
      { ledgerId: '', debit: '', credit: '' },
      { ledgerId: '', debit: '', credit: '' }
    ]
  });

  const [cashModal, setCashModal] = useState(null); // 'EXPENSE' | 'INCOME' | null
  const [cashForm, setCashForm] = useState({ branchId: '', category: '', amount: '', method: 'CASH', description: '' });

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [gstRes, ledRes, vchRes, cbRes] = await Promise.all([
        api.get('/accounting/gst-overview', { params: { branchId, dateRange } }),
        api.get('/accounting/ledgers', { params: { branchId, search } }),
        api.get('/accounting/vouchers', { params: { branchId, search } }),
        api.get('/accounting/cashbook', { params: { branchId } })
      ]);
      setGstData(gstRes.data);
      setLedgerData(ledRes.data);
      setVouchers(vchRes.data);
      setCashbook(cbRes.data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load GST & accounting records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [branchId, dateRange]); // eslint-disable-line react-hooks/exhaustive-deps

  const openNewLedger = () => {
    setLedgerForm({
      name: '',
      ledgerGroupId: ledgerData.groups[0]?.id || '',
      branchId: '',
      openingBalance: '0'
    });
    setOpenLedger(true);
  };

  const handleCreateLedger = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const payload = {
        name: ledgerForm.name,
        ledgerGroupId: ledgerForm.ledgerGroupId,
        ...(ledgerForm.branchId ? { branchId: ledgerForm.branchId } : {}),
        openingBalance: Number(ledgerForm.openingBalance || 0)
      };
      const { data } = await api.post('/accounting/ledgers', payload);
      setOpenLedger(false);
      setNotice(`Ledger "${data.name}" created.`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to create ledger');
    }
  };

  const openNewVoucher = () => {
    const defaultBr = branchId !== 'ALL' ? branchId : branches[0]?.id || '';
    const l1 = ledgerData.ledgers[0]?.id || '';
    const l2 = ledgerData.ledgers[1]?.id || l1;
    setVoucherForm({
      branchId: defaultBr,
      type: 'JOURNAL',
      narration: '',
      entries: [
        { ledgerId: l1, debit: '', credit: '' },
        { ledgerId: l2, debit: '', credit: '' }
      ]
    });
    setOpenVoucher(true);
  };

  const voucherTotals = useMemo(() => {
    return voucherForm.entries.reduce(
      (acc, row) => {
        acc.debit += Number(row.debit || 0);
        acc.credit += Number(row.credit || 0);
        return acc;
      },
      { debit: 0, credit: 0 }
    );
  }, [voucherForm.entries]);

  const handleCreateVoucher = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const { data } = await api.post('/accounting/vouchers', {
        branchId: voucherForm.branchId,
        type: voucherForm.type,
        narration: voucherForm.narration,
        entries: voucherForm.entries.map((row) => ({
          ledgerId: row.ledgerId,
          debit: Number(row.debit || 0),
          credit: Number(row.credit || 0)
        }))
      });
      setOpenVoucher(false);
      setNotice(`Voucher ${data.voucherNo} (${data.type}) posted cleanly.`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to post voucher');
    }
  };

  const openCashModal = (kind) => {
    setCashForm({
      branchId: branchId !== 'ALL' ? branchId : branches[0]?.id || '',
      category: '',
      amount: '',
      method: kind === 'EXPENSE' ? 'CASH' : 'BANK_TRANSFER',
      description: ''
    });
    setCashModal(kind);
  };

  const handleSaveCashEntry = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const endpoint = cashModal === 'EXPENSE' ? '/accounting/expenses' : '/accounting/incomes';
      const { data } = await api.post(endpoint, {
        ...cashForm,
        amount: Number(cashForm.amount)
      });
      setCashModal(null);
      setNotice(`${cashModal === 'EXPENSE' ? 'Expense' : 'Income'} recorded & voucher ${data.voucherNo} posted.`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to record entry');
    }
  };

  return (
    <OwnerLayout
      searchQuery={search}
      onSearchChange={setSearch}
      dateRange={dateRange}
      onDateRangeChange={setDateRange}
    >
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Statutory & Books"
          title="GST, Tax Ledgers & Accounting Books"
          subtitle="Live Output/Input GST reconciliation, double-entry Trial Balance, Voucher Daybook, and Branch Cashbook."
          actions={
            <>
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
              {tab === 'LEDGERS' && (
                <button onClick={openNewLedger} className="erp-btn-primary">
                  <Plus className="w-4 h-4" /> New Ledger
                </button>
              )}
              {tab === 'VOUCHERS' && (
                <button onClick={openNewVoucher} className="erp-btn-primary">
                  <Plus className="w-4 h-4" /> Post Voucher
                </button>
              )}
              {tab === 'CASHBOOK' && (
                <>
                  <button onClick={() => openCashModal('EXPENSE')} className="px-3.5 h-10 rounded-xl bg-rose-600 text-white text-xs font-semibold inline-flex items-center gap-1">
                    <Plus className="w-4 h-4" /> Record Expense
                  </button>
                  <button onClick={() => openCashModal('INCOME')} className="erp-btn-primary">
                    <Plus className="w-4 h-4" /> Record Income
                  </button>
                </>
              )}
            </>
          }
        />

        {/* Sub-navigation Tabs */}
        <div className="erp-card flex flex-wrap gap-2 p-1.5">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition ${
                  active
                    ? 'bg-[#101827] text-white shadow-sm'
                    : 'text-[#64748B] dark:text-slate-300 hover:bg-[#F7F8FA] dark:hover:bg-slate-800'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-[#12B8A6]' : ''}`} />
                {item.label}
              </button>
            );
          })}
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs">{notice}</div>}

        {loading ? (
          <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : (
          <>
            {/* TAB 1: GST SUMMARY */}
            {tab === 'GST' && gstData && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="erp-card p-5 space-y-2">
                    <p className="text-xs font-semibold text-[#64748B]">Output GST Liability (Sales)</p>
                    <p className="font-display text-2xl font-extrabold text-[#101827] dark:text-white">{fmt(gstData.output.total)}</p>
                    <div className="flex justify-between text-[11px] text-[#64748B] pt-1 border-t border-slate-100 dark:border-slate-800">
                      <span>CGST: {fmt(gstData.output.cgst)}</span>
                      <span>SGST: {fmt(gstData.output.sgst)}</span>
                      <span>IGST: {fmt(gstData.output.igst)}</span>
                    </div>
                  </div>
                  <div className="erp-card p-5 space-y-2">
                    <p className="text-xs font-semibold text-[#64748B]">Input Tax Credit (Purchases)</p>
                    <p className="font-display text-2xl font-extrabold text-[#12B8A6]">{fmt(gstData.input.total)}</p>
                    <div className="flex justify-between text-[11px] text-[#64748B] pt-1 border-t border-slate-100 dark:border-slate-800">
                      <span>CGST: {fmt(gstData.input.cgst)}</span>
                      <span>SGST: {fmt(gstData.input.sgst)}</span>
                      <span>IGST: {fmt(gstData.input.igst)}</span>
                    </div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-2">
                    <p className="text-xs font-semibold text-slate-500">
                      {gstData.netPayable.total >= 0 ? 'Net GST Payable' : 'Excess Input Credit Carryforward'}
                    </p>
                    <p className={`text-2xl font-bold ${gstData.netPayable.total >= 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {fmt(Math.abs(gstData.netPayable.total))}
                    </p>
                    <div className="flex justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
                      <span>CGST: {fmt(gstData.netPayable.cgst)}</span>
                      <span>SGST: {fmt(gstData.netPayable.sgst)}</span>
                      <span>IGST: {fmt(gstData.netPayable.igst)}</span>
                    </div>
                  </div>
                </div>

                {/* Slab Breakdown */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <div className="p-4 border-b border-slate-200 dark:border-slate-800">
                    <h2 className="text-sm font-bold">GST Slab Summary ({gstData.period.label})</h2>
                  </div>
                  {gstData.slabs.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">No taxable sales or purchase items in this period.</div>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-[#F7F8FA] dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="p-3.5 text-left">GST Rate</th>
                          <th className="p-3.5 text-right">Outward Taxable</th>
                          <th className="p-3.5 text-right">Outward Tax</th>
                          <th className="p-3.5 text-right">Inward Taxable</th>
                          <th className="p-3.5 text-right">Inward ITC</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {gstData.slabs.map((s) => (
                          <tr key={s.gstRate}>
                            <td className="p-3.5 font-bold">{s.gstRate}% GST</td>
                            <td className="p-3.5 text-right">{fmt(s.outwardTaxable)}</td>
                            <td className="p-3.5 text-right font-semibold">{fmt(s.outwardTax)}</td>
                            <td className="p-3.5 text-right">{fmt(s.inwardTaxable)}</td>
                            <td className="p-3.5 text-right font-semibold text-[#12B8A6]">{fmt(s.inwardTax)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                {/* GST Tax Register */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <div className="p-4 border-b border-slate-200 dark:border-slate-800">
                    <h2 className="text-sm font-bold">Taxable Invoices &amp; Purchase Bills Register</h2>
                  </div>
                  {gstData.transactions.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">No GST documents recorded in this period.</div>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-[#F7F8FA] dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="p-3 text-left">Type</th>
                          <th className="p-3 text-left">Doc No</th>
                          <th className="p-3 text-left">Party &amp; GSTIN</th>
                          <th className="p-3 text-right">Taxable</th>
                          <th className="p-3 text-right">CGST</th>
                          <th className="p-3 text-right">SGST</th>
                          <th className="p-3 text-right">IGST</th>
                          <th className="p-3 text-right">Grand Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {gstData.transactions.map((t) => (
                          <tr key={`${t.kind}-${t.id}`}>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${t.kind === 'OUTWARD_SALE' ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-700'}`}>
                                {t.kind === 'OUTWARD_SALE' ? 'SALE' : 'PURCHASE'}
                              </span>
                            </td>
                            <td className="p-3 font-mono font-semibold">{t.docNo}</td>
                            <td className="p-3">
                              <p className="font-semibold">{t.partyName}</p>
                              <p className="text-[11px] font-mono text-slate-400">{t.partyGstin}</p>
                            </td>
                            <td className="p-3 text-right">{fmt(t.taxable)}</td>
                            <td className="p-3 text-right">{fmt(t.cgst)}</td>
                            <td className="p-3 text-right">{fmt(t.sgst)}</td>
                            <td className="p-3 text-right">{fmt(t.igst)}</td>
                            <td className="p-3 text-right font-bold">{fmt(t.grandTotal)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: LEDGERS & TRIAL BALANCE */}
            {tab === 'LEDGERS' && (
              <div className="space-y-4">
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <CheckCircle2 className={`w-4 h-4 ${ledgerData.trialBalance.isBalanced ? 'text-emerald-600' : 'text-rose-600'}`} />
                    <span>
                      Trial Balance {ledgerData.trialBalance.isBalanced ? 'Balanced (Dr = Cr)' : 'Out of Balance'}
                    </span>
                  </div>
                  <div className="flex gap-6 text-xs">
                    <span>Total Debit: <strong>{fmt(ledgerData.trialBalance.totalDebit)}</strong></span>
                    <span>Total Credit: <strong>{fmt(ledgerData.trialBalance.totalCredit)}</strong></span>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="p-3.5 text-left">Ledger Account</th>
                        <th className="p-3.5 text-left">Group</th>
                        <th className="p-3.5 text-left">Nature</th>
                        <th className="p-3.5 text-right">Total Debit</th>
                        <th className="p-3.5 text-right">Total Credit</th>
                        <th className="p-3.5 text-right">Closing Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {ledgerData.ledgers.map((l) => (
                        <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="p-3.5 font-semibold">{l.name}</td>
                          <td className="p-3.5 text-slate-500">{l.ledgerGroup?.name}</td>
                          <td className="p-3.5 font-mono text-[11px]">{l.nature}</td>
                          <td className="p-3.5 text-right">{fmt(l.totalDebit)}</td>
                          <td className="p-3.5 text-right">{fmt(l.totalCredit)}</td>
                          <td className="p-3.5 text-right font-bold">
                            {fmt(l.closingBalance)} <span className="text-[10px] text-slate-500">{l.closingSide}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 3: VOUCHER DAYBOOK */}
            {tab === 'VOUCHERS' && (
              vouchers.length === 0 ? (
                <EmptyState icon={<Receipt className="w-6 h-6" />} title="No Vouchers Yet" description="Sales, purchases, settlements, and manual journal vouchers appear here." />
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="p-3.5 text-left">Voucher No</th>
                        <th className="p-3.5 text-left">Type</th>
                        <th className="p-3.5 text-left">Branch</th>
                        <th className="p-3.5 text-left">Narration &amp; Entries</th>
                        <th className="p-3.5 text-center">Status</th>
                        <th className="p-3.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {vouchers.map((v) => {
                        const total = (v.entries || []).reduce((s, e) => s + Number(e.debit || 0), 0);
                        return (
                          <tr key={v.id} className="align-top">
                            <td className="p-3.5">
                              <p className="font-mono font-semibold text-[#12B8A6]">{v.voucherNo}</p>
                              <p className="text-[11px] text-slate-500">{new Date(v.date).toLocaleDateString('en-IN')}</p>
                            </td>
                            <td className="p-3.5 font-semibold">{v.type.replace('_', ' ')}</td>
                            <td className="p-3.5">{v.branch?.name}</td>
                            <td className="p-3.5">
                              <p className="font-medium">{v.narration || '—'}</p>
                              <div className="mt-1 space-y-0.5 text-[11px] text-slate-500">
                                {(v.entries || []).map((e) => (
                                  <div key={e.id} className="flex justify-between gap-4 max-w-md">
                                    <span>{e.ledger?.name}</span>
                                    <span className="font-mono">
                                      {Number(e.debit) > 0 ? `Dr ${fmt(e.debit)}` : `Cr ${fmt(e.credit)}`}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </td>
                            <td className="p-3.5 text-center">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${v.status === 'POSTED' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                                {v.status}
                              </span>
                            </td>
                            <td className="p-3.5 text-right font-bold">{fmt(total)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* TAB 4: EXPENSES & INCOME */}
            {tab === 'CASHBOOK' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h2 className="text-sm font-bold">Operating Expenses</h2>
                  </div>
                  {cashbook.expenses.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">No operating expenses recorded yet.</div>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                        <tr>
                          <th className="p-3 text-left">Category</th>
                          <th className="p-3 text-left">Branch</th>
                          <th className="p-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {cashbook.expenses.map((ex) => (
                          <tr key={ex.id}>
                            <td className="p-3">
                              <p className="font-semibold">{ex.category}</p>
                              <p className="text-[11px] text-slate-400">{ex.description || ex.method} · {new Date(ex.expenseDate).toLocaleDateString('en-IN')}</p>
                            </td>
                            <td className="p-3">{ex.branch?.name}</td>
                            <td className="p-3 text-right font-bold text-rose-600">{fmt(ex.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h2 className="text-sm font-bold">Other Income</h2>
                  </div>
                  {cashbook.incomes.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">No non-sales income recorded yet.</div>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                        <tr>
                          <th className="p-3 text-left">Category</th>
                          <th className="p-3 text-left">Branch</th>
                          <th className="p-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {cashbook.incomes.map((inc) => (
                          <tr key={inc.id}>
                            <td className="p-3">
                              <p className="font-semibold">{inc.category}</p>
                              <p className="text-[11px] text-slate-400">{inc.description || inc.method} · {new Date(inc.incomeDate).toLocaleDateString('en-IN')}</p>
                            </td>
                            <td className="p-3">{inc.branch?.name}</td>
                            <td className="p-3 text-right font-bold text-emerald-600">{fmt(inc.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Create Ledger Modal */}
      {openLedger && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold">Create Ledger Account</h2>
              <button onClick={() => setOpenLedger(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleCreateLedger} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1">Ledger Name *</label>
                <input required value={ledgerForm.name} onChange={(e) => setLedgerForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Office Rent / HDFC Current A/c" className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Ledger Group *</label>
                <select required value={ledgerForm.ledgerGroupId} onChange={(e) => setLedgerForm((p) => ({ ...p, ledgerGroupId: e.target.value }))} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none">
                  {ledgerData.groups.map((g) => (
                    <option key={g.id} value={g.id}>{g.name} ({g.nature})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Branch (Optional)</label>
                  <select value={ledgerForm.branchId} onChange={(e) => setLedgerForm((p) => ({ ...p, branchId: e.target.value }))} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none">
                    <option value="">Company-wide</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Opening Balance (₹)</label>
                  <input type="number" step="0.01" value={ledgerForm.openingBalance} onChange={(e) => setLedgerForm((p) => ({ ...p, openingBalance: e.target.value }))} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setOpenLedger(false)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">Create Ledger</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Double-Entry Voucher Modal */}
      {openVoucher && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xl my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold">Post Double-Entry Voucher</h2>
              <button onClick={() => setOpenVoucher(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleCreateVoucher} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Branch *</label>
                  <select required value={voucherForm.branchId} onChange={(e) => setVoucherForm((p) => ({ ...p, branchId: e.target.value }))} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none">
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Voucher Type *</label>
                  <select value={voucherForm.type} onChange={(e) => setVoucherForm((p) => ({ ...p, type: e.target.value }))} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none">
                    {VOUCHER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Narration *</label>
                <input required minLength={3} value={voucherForm.narration} onChange={(e) => setVoucherForm((p) => ({ ...p, narration: e.target.value }))} placeholder="Contra cash deposit to bank / adjustment entry..." className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none" />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Voucher Lines (Debit must equal Credit)</span>
                  <button
                    type="button"
                    onClick={() =>
                      setVoucherForm((p) => ({
                        ...p,
                        entries: [...p.entries, { ledgerId: ledgerData.ledgers[0]?.id || '', debit: '', credit: '' }]
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-semibold"
                  >
                    + Add Line
                  </button>
                </div>
                <div className="border rounded-xl divide-y">
                  {voucherForm.entries.map((row, idx) => (
                    <div key={idx} className="p-2 flex items-center gap-2">
                      <select
                        value={row.ledgerId}
                        onChange={(e) =>
                          setVoucherForm((p) => ({
                            ...p,
                            entries: p.entries.map((r, i) => (i === idx ? { ...r, ledgerId: e.target.value } : r))
                          }))
                        }
                        className="flex-1 h-9 px-2 rounded-lg border border-slate-200 bg-white outline-none"
                      >
                        {ledgerData.ledgers.map((l) => (
                          <option key={l.id} value={l.id}>{l.name}</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Debit"
                        value={row.debit}
                        onChange={(e) =>
                          setVoucherForm((p) => ({
                            ...p,
                            entries: p.entries.map((r, i) => (i === idx ? { ...r, debit: e.target.value, credit: e.target.value ? '' : r.credit } : r))
                          }))
                        }
                        className="w-28 h-9 px-2 text-right rounded-lg border border-slate-200 bg-white outline-none"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Credit"
                        value={row.credit}
                        onChange={(e) =>
                          setVoucherForm((p) => ({
                            ...p,
                            entries: p.entries.map((r, i) => (i === idx ? { ...r, credit: e.target.value, debit: e.target.value ? '' : r.debit } : r))
                          }))
                        }
                        className="w-28 h-9 px-2 text-right rounded-lg border border-slate-200 bg-white outline-none"
                      />
                      {voucherForm.entries.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setVoucherForm((p) => ({ ...p, entries: p.entries.filter((_, i) => i !== idx) }))}
                          className="text-rose-500 p-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex justify-end gap-4 font-semibold pt-1">
                  <span>Dr: {fmt(voucherTotals.debit)}</span>
                  <span>Cr: {fmt(voucherTotals.credit)}</span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setOpenVoucher(false)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button
                  type="submit"
                  disabled={voucherTotals.debit <= 0 || Math.abs(voucherTotals.debit - voucherTotals.credit) > 0.01}
                  className="px-5 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold disabled:opacity-50"
                >
                  Post Voucher
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Expense / Income Modal */}
      {cashModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold">{cashModal === 'EXPENSE' ? 'Record Branch Expense' : 'Record Other Income'}</h2>
              <button onClick={() => setCashModal(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveCashEntry} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1">Branch *</label>
                <select required value={cashForm.branchId} onChange={(e) => setCashForm((p) => ({ ...p, branchId: e.target.value }))} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none">
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Category *</label>
                <input required value={cashForm.category} onChange={(e) => setCashForm((p) => ({ ...p, category: e.target.value }))} placeholder={cashModal === 'EXPENSE' ? 'Rent / Electricity / Staff Tea' : 'Scrap Sale / Interest / Commission'} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Amount (₹) *</label>
                  <input required type="number" min="0.01" step="0.01" value={cashForm.amount} onChange={(e) => setCashForm((p) => ({ ...p, amount: e.target.value }))} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Method</label>
                  <select value={cashForm.method} onChange={(e) => setCashForm((p) => ({ ...p, method: e.target.value }))} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none">
                    {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Description</label>
                <input value={cashForm.description} onChange={(e) => setCashForm((p) => ({ ...p, description: e.target.value }))} placeholder="Receipt ref / monthly note..." className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] outline-none" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCashModal(null)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" className={`px-5 py-2 rounded-xl text-white font-semibold ${cashModal === 'EXPENSE' ? 'bg-rose-600' : 'bg-emerald-600'}`}>
                  Save &amp; Post Voucher
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </OwnerLayout>
  );
}
