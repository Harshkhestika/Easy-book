import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  UploadCloud,
  XCircle
} from 'lucide-react';
import { downloadProFile, proApi } from '../../../services/proApi.js';
import { ExportMenu, ProFilterBar } from '../../../components/pro/ProToolbar.jsx';
import ClientStatementsView from './ClientStatementsView.jsx';

const ENTRY_TYPES = [
  'SALES_REVENUE', 'PURCHASE', 'DIRECT_EXPENSE', 'INDIRECT_EXPENSE',
  'FIXED_ASSET', 'LIABILITY', 'LOAN', 'CAPITAL', 'BANK_TXN',
  'CASH_TXN', 'RECEIVABLE', 'PAYABLE', 'INVENTORY', 'TAX_PAYMENT',
  'PAYROLL', 'JOURNAL_ENTRY', 'ADJUSTMENT', 'DEBIT_NOTE', 'CREDIT_NOTE', 'OPENING_BALANCE'
];

const INITIAL_LEDGER_FILTERS = {
  search: '',
  entryType: 'ALL',
  accountHead: '',
  status: 'ALL',
  dcMode: 'ALL',
  dateFrom: '',
  dateTo: '',
  amountMin: '',
  amountMax: '',
  sortBy: 'entryDate',
  sortDir: 'desc',
  page: 1,
  limit: 25
};

export default function ClientFinanceTab({ clientId, activeFyId, financialYears = [], canEditFinance, canReconcile, canManageTax, canReview }) {
  const [subTab, setSubTab] = useState('ledger'); // ledger | statements | bank | tax
  const [drillBanner, setDrillBanner] = useState(null);

  // Ledger state (server-side paginated & filtered)
  const [filters, setFilters] = useState(INITIAL_LEDGER_FILTERS);
  const [ledgerData, setLedgerData] = useState({ items: [], total: 0, page: 1, totalPages: 1, totals: { debit: 0, credit: 0, tax: 0 } });
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  // Modals: Add/Edit, Details, Reverse/Void/Delete, CSV Bulk Import
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [doubleEntryMode, setDoubleEntryMode] = useState(false);
  const [editingRec, setEditingRec] = useState(null);
  const [detailRec, setDetailRec] = useState(null);
  const [actionModal, setActionModal] = useState(null); // { mode: 'REVERSE' | 'DELETE_OR_VOID', rec }
  const [actionReason, setActionReason] = useState('');
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvText, setCsvText] = useState('');

  const [entryForm, setEntryForm] = useState({
    financialYearId: activeFyId || '',
    entryDate: new Date().toISOString().slice(0, 10),
    entryType: 'SALES_REVENUE',
    accountHead: '',
    counterparty: '',
    invoiceRef: '',
    debitAmount: '',
    creditAmount: '',
    taxAmount: '',
    description: '',
    status: 'VALIDATED',
    editReason: ''
  });
  const [journalLines, setJournalLines] = useState([
    { entryType: 'DIRECT_EXPENSE', accountHead: '', counterparty: '', debitAmount: '', creditAmount: '0' },
    { entryType: 'BANK_TXN', accountHead: 'HDFC Corporate Bank A/c', counterparty: '', debitAmount: '0', creditAmount: '' }
  ]);

  // Bank & Tax state
  const [bankFilters, setBankFilters] = useState({ search: '', matchStatus: 'ALL', dateFrom: '', dateTo: '' });
  const [bankTxns, setBankTxns] = useState([]);
  const [bankForm, setBankForm] = useState({ bankName: 'HDFC Corporate', txnDate: new Date().toISOString().slice(0, 10), description: '', referenceNo: '', debitAmount: '', creditAmount: '' });

  const [taxFilters, setTaxFilters] = useState({ search: '', taxCategory: 'ALL', status: 'ALL' });
  const [taxRecords, setTaxRecords] = useState([]);
  const [taxForm, setTaxForm] = useState({ taxCategory: 'GST', periodLabel: 'Jan 2026', sectionOrReturn: 'GSTR-3B', taxableAmount: '', taxAmount: '', itcClaimed: '', status: 'PENDING' });

  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    setEntryForm((p) => ({ ...p, financialYearId: activeFyId || financialYears[0]?.id || '' }));
  }, [activeFyId, financialYears]);

  const loadLedger = async () => {
    setLedgerLoading(true);
    setErrMsg('');
    try {
      const fyToUse = drillBanner?.financialYearId || activeFyId || 'ALL';
      const { data } = await proApi.get(`/clients/${clientId}/financial-records`, {
        params: {
          paginated: '1',
          financialYearId: fyToUse,
          ...filters
        }
      });
      setLedgerData(data);
    } catch (e) {
      setErrMsg(e.response?.data?.error?.message || 'Failed to load financial entries');
    } finally {
      setLedgerLoading(false);
    }
  };

  const loadBankAndTax = async () => {
    const [bR, tR] = await Promise.all([
      proApi.get(`/clients/${clientId}/bank-transactions`, { params: { financialYearId: activeFyId || 'ALL', ...bankFilters } }),
      proApi.get(`/clients/${clientId}/tax-records`, { params: { financialYearId: activeFyId || 'ALL', ...taxFilters } })
    ]);
    setBankTxns(bR.data || []);
    setTaxRecords(tR.data || []);
  };

  useEffect(() => {
    if (subTab === 'ledger') loadLedger();
  }, [clientId, activeFyId, subTab, filters, drillBanner]);

  useEffect(() => {
    if (subTab === 'bank' || subTab === 'tax') loadBankAndTax();
  }, [clientId, activeFyId, subTab, bankFilters, taxFilters]);

  const handleOpenAdd = () => {
    setEditingRec(null);
    setDoubleEntryMode(false);
    setEntryForm({
      financialYearId: activeFyId || financialYears[0]?.id || '',
      entryDate: new Date().toISOString().slice(0, 10),
      entryType: 'SALES_REVENUE',
      accountHead: '',
      counterparty: '',
      invoiceRef: '',
      debitAmount: '',
      creditAmount: '',
      taxAmount: '',
      description: '',
      status: 'VALIDATED',
      editReason: ''
    });
    setShowEntryModal(true);
  };

  const handleOpenEdit = (rec) => {
    setEditingRec(rec);
    setDoubleEntryMode(false);
    setEntryForm({
      financialYearId: rec.financialYearId,
      entryDate: new Date(rec.entryDate).toISOString().slice(0, 10),
      entryType: rec.entryType,
      accountHead: rec.accountHead,
      counterparty: rec.counterparty || '',
      invoiceRef: rec.invoiceRef || '',
      debitAmount: String(Number(rec.debitAmount || 0)),
      creditAmount: String(Number(rec.creditAmount || 0)),
      taxAmount: String(Number(rec.taxAmount || 0)),
      description: rec.description || '',
      status: rec.status,
      editReason: ''
    });
    setShowEntryModal(true);
  };

  const handleSaveEntry = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrMsg('');
    try {
      if (editingRec) {
        await proApi.patch(`/financial-records/${editingRec.id}`, {
          entryDate: entryForm.entryDate,
          entryType: entryForm.entryType,
          accountHead: entryForm.accountHead,
          counterparty: entryForm.counterparty,
          invoiceRef: entryForm.invoiceRef,
          debitAmount: Number(entryForm.debitAmount || 0),
          creditAmount: Number(entryForm.creditAmount || 0),
          taxAmount: Number(entryForm.taxAmount || 0),
          description: entryForm.description,
          status: entryForm.status,
          editReason: entryForm.editReason || 'Updated via Financial Entry form'
        });
        setMsg(`Updated entry ${editingRec.entryNo} and logged version history.`);
      } else if (doubleEntryMode) {
        await proApi.post(`/clients/${clientId}/financial-records`, {
          financialYearId: entryForm.financialYearId || activeFyId || financialYears[0]?.id,
          entryDate: entryForm.entryDate,
          invoiceRef: entryForm.invoiceRef,
          description: entryForm.description,
          status: entryForm.status,
          lines: journalLines.map((l) => ({
            entryType: l.entryType,
            accountHead: l.accountHead,
            counterparty: l.counterparty || null,
            debitAmount: Number(l.debitAmount || 0),
            creditAmount: Number(l.creditAmount || 0)
          }))
        });
        setMsg('Balanced double-entry voucher posted.');
      } else {
        await proApi.post(`/clients/${clientId}/financial-records`, {
          ...entryForm,
          financialYearId: entryForm.financialYearId || activeFyId || financialYears[0]?.id,
          debitAmount: Number(entryForm.debitAmount || 0),
          creditAmount: Number(entryForm.creditAmount || 0),
          taxAmount: Number(entryForm.taxAmount || 0)
        });
        setMsg('Financial entry validated & saved.');
      }
      setShowEntryModal(false);
      loadLedger();
    } catch (e2) {
      setErrMsg(e2.response?.data?.error?.message || 'Failed to save financial entry');
    }
  };

  const handleConfirmReverseOrVoid = async (e) => {
    e.preventDefault();
    if (!actionModal) return;
    setMsg('');
    setErrMsg('');
    try {
      const { mode, rec } = actionModal;
      if (mode === 'REVERSE') {
        await proApi.post(`/financial-records/${rec.id}/reverse`, { reason: actionReason.trim() });
        setMsg(`Reversed ${rec.entryNo} with audit reversal entry.`);
      } else {
        const res = await proApi.delete(`/financial-records/${rec.id}`, { data: { reason: actionReason.trim() } });
        setMsg(res.data?.mode === 'DELETED_DRAFT' ? `Deleted draft ${rec.entryNo}.` : `Voided entry ${rec.entryNo} cleanly.`);
      }
      setActionModal(null);
      setActionReason('');
      loadLedger();
    } catch (e2) {
      setErrMsg(e2.response?.data?.error?.message || 'Operation blocked');
    }
  };

  const handleBulkAction = async (action) => {
    if (!selectedIds.length) return;
    setMsg('');
    setErrMsg('');
    try {
      if (action === 'EXPORT_XLSX') {
        await downloadProFile(`/clients/${clientId}/financial-records/export/xlsx?ids=${selectedIds.join(',')}`, `selected-ledger-${selectedIds.length}.xlsx`);
        return;
      }
      const { data } = await proApi.post(`/clients/${clientId}/financial-records/bulk-action`, { ids: selectedIds, action });
      setMsg(`Bulk action ${action}: ${data.affected} of ${data.requested} record(s) updated.`);
      setSelectedIds([]);
      loadLedger();
    } catch (e2) {
      setErrMsg(e2.response?.data?.error?.message || 'Bulk action failed');
    }
  };

  const handleBulkImport = async () => {
    const lines = csvText.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return;
    const entries = lines
      .filter((l) => !l.toLowerCase().startsWith('date,'))
      .map((line) => {
        const [entryDate, entryType, accountHead, debitAmount, creditAmount, counterparty, invoiceRef] = line.split(',').map((s) => (s || '').trim());
        return {
          entryDate,
          entryType: ENTRY_TYPES.includes(entryType) ? entryType : 'SALES_REVENUE',
          accountHead: accountHead || 'General Ledger',
          debitAmount: Number(debitAmount || 0),
          creditAmount: Number(creditAmount || 0),
          counterparty: counterparty || '',
          invoiceRef: invoiceRef || ''
        };
      });
    try {
      const { data } = await proApi.post(`/clients/${clientId}/financial-records/bulk`, {
        financialYearId: activeFyId || null,
        entries
      });
      setCsvText('');
      setShowCsvModal(false);
      setMsg(`Bulk imported ${data.importedCount} validated entries.`);
      loadLedger();
    } catch (err) {
      setErrMsg(err.response?.data?.error?.message || 'Bulk CSV import failed');
    }
  };

  const handleDrillDown = (criteria) => {
    setDrillBanner(criteria);
    setFilters({
      ...INITIAL_LEDGER_FILTERS,
      ...(criteria.entryType ? { entryType: criteria.entryType } : {}),
      ...(criteria.accountHead ? { accountHead: criteria.accountHead } : {})
    });
    setSubTab('ledger');
  };

  const toggleSelectAll = () => {
    const ids = ledgerData.items.map((r) => r.id);
    if (ids.every((id) => selectedIds.includes(id))) {
      setSelectedIds([]);
    } else {
      setSelectedIds(ids);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Sub-Tabs Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'ledger', label: `Ledger Entries (${ledgerData.total || 0})` },
            { id: 'statements', label: 'Statements, Ratios & Multi-FY' },
            { id: 'bank', label: `Bank Reconciliation (${bankTxns.length})` },
            { id: 'tax', label: `GST & TDS Records (${taxRecords.length})` }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-2 rounded-xl font-bold transition ${subTab === t.id ? 'bg-[#101827] text-white shadow-sm' : 'bg-white border border-slate-200 text-[#64748B] hover:text-[#101827]'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {subTab === 'ledger' && canEditFinance && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setShowCsvModal(true)} className="h-9 px-3.5 rounded-xl border border-slate-300 bg-white font-bold inline-flex items-center gap-1.5">
              <UploadCloud className="w-4 h-4 text-[#12B8A6]" /> Bulk CSV Import
            </button>
            <button type="button" onClick={handleOpenAdd} className="h-9 px-4 rounded-xl bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Add Financial Entry
            </button>
          </div>
        )}
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-medium">{msg}</div>}
      {errMsg && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-medium">{errMsg}</div>}

      {/* ================================================================= */}
      {/* TAB 1: COMPLETE LEDGER ENTRIES MANAGEMENT                         */}
      {/* ================================================================= */}
      {subTab === 'ledger' && (
        <div className="space-y-4">
          {drillBanner && (
            <div className="p-3 rounded-2xl bg-[#17243A] text-white flex flex-wrap items-center justify-between gap-2">
              <span>
                Drilled down from Financial Statements →{' '}
                <strong>{drillBanner.accountHead || drillBanner.entryType}</strong>
              </span>
              <button
                type="button"
                onClick={() => { setDrillBanner(null); setFilters(INITIAL_LEDGER_FILTERS); setSubTab('statements'); }}
                className="px-3 py-1 rounded-lg bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Return to Statements
              </button>
            </div>
          )}

          {/* Global Filter Bar + Export */}
          <ProFilterBar
            moduleKey="financial_records"
            filters={filters}
            onChange={setFilters}
            onReset={() => { setDrillBanner(null); setFilters(INITIAL_LEDGER_FILTERS); }}
            searchPlaceholder="Search entry #, ledger, party, voucher ref, narration..."
            rightActions={
              <ExportMenu
                basePath={`/clients/${clientId}/financial-records/export`}
                params={{ financialYearId: activeFyId || 'ALL', ...filters }}
                filenamePrefix="ledger-entries"
              />
            }
          >
            <select value={filters.entryType} onChange={(e) => setFilters({ ...filters, entryType: e.target.value, page: 1 })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="ALL">All Entry Types</option>
              {ENTRY_TYPES.map((et) => <option key={et} value={et}>{et}</option>)}
            </select>
            <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="ALL">All Statuses</option>
              {['DRAFT', 'VALIDATED', 'REVIEWED', 'LOCKED', 'REVERSED', 'VOID'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={filters.dcMode} onChange={(e) => setFilters({ ...filters, dcMode: e.target.value, page: 1 })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="ALL">Both Debit &amp; Credit</option>
              <option value="DEBIT">Debit Lines Only</option>
              <option value="CREDIT">Credit Lines Only</option>
            </select>
            <input value={filters.accountHead} onChange={(e) => setFilters({ ...filters, accountHead: e.target.value, page: 1 })} placeholder="Filter Account Head" className="h-9 px-2.5 rounded-lg border border-slate-300" />
            <input type="date" value={filters.dateFrom} onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value, page: 1 })} className="h-9 px-2.5 rounded-lg border border-slate-300" title="Date From" />
            <input type="date" value={filters.dateTo} onChange={(e) => setFilters({ ...filters, dateTo: e.target.value, page: 1 })} className="h-9 px-2.5 rounded-lg border border-slate-300" title="Date To" />
            <input type="number" value={filters.amountMin} onChange={(e) => setFilters({ ...filters, amountMin: e.target.value, page: 1 })} placeholder="Min Amount" className="h-9 px-2.5 rounded-lg border border-slate-300" />
            <input type="number" value={filters.amountMax} onChange={(e) => setFilters({ ...filters, amountMax: e.target.value, page: 1 })} placeholder="Max Amount" className="h-9 px-2.5 rounded-lg border border-slate-300" />
          </ProFilterBar>

          {/* Filtered Summary & Bulk Selection Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 px-4 py-2.5">
            <div className="flex flex-wrap gap-4">
              <span>Matching Entries: <strong>{ledgerData.total}</strong></span>
              <span>Filtered Debit: <strong className="font-mono text-[#101827]">₹{Number(ledgerData.totals?.debit || 0).toLocaleString('en-IN')}</strong></span>
              <span>Filtered Credit: <strong className="font-mono text-emerald-700">₹{Number(ledgerData.totals?.credit || 0).toLocaleString('en-IN')}</strong></span>
            </div>
            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-[#12B8A6]">{selectedIds.length} selected:</span>
                <button type="button" onClick={() => handleBulkAction('EXPORT_XLSX')} className="px-2.5 py-1 rounded-lg bg-[#101827] text-white font-bold">Export Selected</button>
                {canReview && <button type="button" onClick={() => handleBulkAction('MARK_REVIEWED')} className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-bold">Mark Reviewed</button>}
                {canEditFinance && <button type="button" onClick={() => handleBulkAction('DELETE_DRAFTS')} className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 font-bold">Delete Drafts</button>}
              </div>
            )}
          </div>

          {/* Entries Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
                  <th className="p-3 w-8"><input type="checkbox" checked={ledgerData.items.length > 0 && ledgerData.items.every((i) => selectedIds.includes(i.id))} onChange={toggleSelectAll} /></th>
                  <th className="p-3">Entry #</th>
                  <th className="p-3">Date</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Account Head</th>
                  <th className="p-3">Party / Ref</th>
                  <th className="p-3 text-right">Debit</th>
                  <th className="p-3 text-right">Credit</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {ledgerLoading ? (
                  <tr><td colSpan={10} className="p-8 text-center text-[#64748B]">Loading entries...</td></tr>
                ) : ledgerData.items.length === 0 ? (
                  <tr><td colSpan={10} className="p-10 text-center text-[#64748B]">No financial entries match current filters.</td></tr>
                ) : (
                  ledgerData.items.map((r) => (
                    <tr key={r.id} className={`border-b border-slate-100 hover:bg-slate-50 ${r.status === 'VOID' || r.isReversed ? 'opacity-65' : ''}`}>
                      <td className="p-3"><input type="checkbox" checked={selectedIds.includes(r.id)} onChange={() => setSelectedIds((p) => p.includes(r.id) ? p.filter((x) => x !== r.id) : [...p, r.id])} /></td>
                      <td className="p-3 font-mono font-bold text-[#101827]">{r.entryNo}</td>
                      <td className="p-3">{new Date(r.entryDate).toISOString().slice(0, 10)}</td>
                      <td className="p-3">{r.entryType}</td>
                      <td className="p-3 font-semibold text-[#101827]">{r.accountHead}</td>
                      <td className="p-3 text-[#64748B]">{r.counterparty || '—'} {r.invoiceRef ? `(${r.invoiceRef})` : ''}</td>
                      <td className="p-3 text-right font-mono">{Number(r.debitAmount || 0).toFixed(2)}</td>
                      <td className="p-3 text-right font-mono text-emerald-700 font-bold">{Number(r.creditAmount || 0).toFixed(2)}</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          r.status === 'LOCKED' ? 'bg-slate-800 text-white'
                            : r.status === 'REVIEWED' ? 'bg-emerald-50 text-emerald-700'
                              : r.status === 'REVERSED' || r.status === 'VOID' ? 'bg-rose-50 text-rose-700'
                                : r.status === 'DRAFT' ? 'bg-amber-50 text-amber-800'
                                  : 'bg-teal-50 text-teal-800'
                        }`}>
                          {r.status} (v{r.version})
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" onClick={() => setDetailRec(r)} title="View Details & History" className="p-1.5 rounded-lg border border-slate-200 hover:bg-white">
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => downloadProFile(`/financial-records/${r.id}/voucher-pdf`, `${r.entryNo}-voucher.pdf`)} title="Download Voucher PDF" className="p-1.5 rounded-lg border border-slate-200 hover:bg-white">
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          {canEditFinance && r.status !== 'LOCKED' && r.status !== 'VOID' && !r.isReversed && (
                            <>
                              <button type="button" onClick={() => handleOpenEdit(r)} title="Edit Entry" className="p-1.5 rounded-lg border border-slate-200 hover:bg-white text-[#101827]">
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button type="button" onClick={() => { setActionModal({ mode: 'REVERSE', rec: r }); setActionReason(''); }} title="Reverse Posted Entry" className="p-1.5 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50">
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                              <button type="button" onClick={() => { setActionModal({ mode: 'DELETE_OR_VOID', rec: r }); setActionReason(''); }} title={r.status === 'DRAFT' ? 'Delete Draft' : 'Void Entry'} className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {ledgerData.totalPages > 1 && (
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Page {ledgerData.page} of {ledgerData.totalPages} ({ledgerData.total} entries)</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={ledgerData.page <= 1} onClick={() => setFilters({ ...filters, page: ledgerData.page - 1 })} className="px-3 py-1 rounded-lg border bg-white disabled:opacity-40">Previous</button>
                <button type="button" disabled={ledgerData.page >= ledgerData.totalPages} onClick={() => setFilters({ ...filters, page: ledgerData.page + 1 })} className="px-3 py-1 rounded-lg border bg-white disabled:opacity-40">Next</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: COMPLETE STATEMENTS, RATIOS & MULTI-FY WORKSPACE           */}
      {/* ================================================================= */}
      {subTab === 'statements' && (
        <ClientStatementsView
          clientId={clientId}
          financialYears={financialYears}
          activeFyId={activeFyId}
          onDrillDown={handleDrillDown}
        />
      )}

      {/* ================================================================= */}
      {/* TAB 3: BANK RECONCILIATION                                        */}
      {/* ================================================================= */}
      {subTab === 'bank' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5"><div className="text-[#64748B]">Statement Lines</div><div className="text-lg font-extrabold mt-0.5">{bankTxns.length}</div></div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5"><div className="text-[#64748B]">Reconciled</div><div className="text-lg font-extrabold text-emerald-700 mt-0.5">{bankTxns.filter((b) => b.matchStatus === 'RECONCILED').length}</div></div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5"><div className="text-[#64748B]">Unmatched / Suggested</div><div className="text-lg font-extrabold text-amber-700 mt-0.5">{bankTxns.filter((b) => ['UNMATCHED', 'SUGGESTED'].includes(b.matchStatus)).length}</div></div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5"><div className="text-[#64748B]">Duplicate Flags</div><div className="text-lg font-extrabold text-rose-700 mt-0.5">{bankTxns.filter((b) => b.matchStatus === 'DUPLICATE_FLAG').length}</div></div>
          </div>

          <ProFilterBar
            moduleKey="bank_reconciliation"
            filters={bankFilters}
            onChange={setBankFilters}
            onReset={() => setBankFilters({ search: '', matchStatus: 'ALL', dateFrom: '', dateTo: '' })}
            searchPlaceholder="Search narration or UTR/reference..."
            rightActions={
              <div className="flex gap-2">
                {canReconcile && (
                  <button type="button" onClick={async () => { const r = await proApi.post(`/clients/${clientId}/bank-transactions/suggest-matches`); setMsg(r.data.message); loadBankAndTax(); }} className="h-9 px-3.5 rounded-xl bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" /> Suggest Matches
                  </button>
                )}
                <ExportMenu basePath={`/clients/${clientId}/bank-transactions/export`} params={{ financialYearId: activeFyId || 'ALL', ...bankFilters }} filenamePrefix="bank-reconciliation" />
              </div>
            }
          >
            <select value={bankFilters.matchStatus} onChange={(e) => setBankFilters({ ...bankFilters, matchStatus: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="ALL">All Statuses</option>
              <option value="RECONCILED">Reconciled</option>
              <option value="SUGGESTED">Suggested</option>
              <option value="UNMATCHED">Unmatched</option>
              <option value="DUPLICATE_FLAG">Duplicate Flagged</option>
            </select>
            <input type="date" value={bankFilters.dateFrom} onChange={(e) => setBankFilters({ ...bankFilters, dateFrom: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300" />
            <input type="date" value={bankFilters.dateTo} onChange={(e) => setBankFilters({ ...bankFilters, dateTo: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300" />
          </ProFilterBar>

          {canReconcile && (
            <form onSubmit={async (e) => { e.preventDefault(); await proApi.post(`/clients/${clientId}/bank-transactions`, { ...bankForm, financialYearId: activeFyId || financialYears[0]?.id }); setBankForm({ ...bankForm, description: '', referenceNo: '', debitAmount: '', creditAmount: '' }); loadBankAndTax(); }} className="bg-white rounded-2xl border border-slate-200 p-4 grid sm:grid-cols-6 gap-2.5">
              <input value={bankForm.bankName} onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })} placeholder="Bank Name" className="h-9 px-2.5 rounded-lg border border-slate-300" />
              <input type="date" value={bankForm.txnDate} onChange={(e) => setBankForm({ ...bankForm, txnDate: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300" />
              <input required value={bankForm.description} onChange={(e) => setBankForm({ ...bankForm, description: e.target.value })} placeholder="Narration *" className="h-9 px-2.5 rounded-lg border border-slate-300 sm:col-span-2" />
              <input type="number" step="0.01" value={bankForm.creditAmount} onChange={(e) => setBankForm({ ...bankForm, creditAmount: e.target.value })} placeholder="Credit (Deposit)" className="h-9 px-2.5 rounded-lg border border-slate-300" />
              <button type="submit" className="h-9 rounded-lg bg-[#101827] text-white font-bold">Add Bank Line</button>
            </form>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
                  <th className="p-3">Date</th>
                  <th className="p-3">Bank &amp; Ref</th>
                  <th className="p-3">Narration</th>
                  <th className="p-3 text-right">Debit</th>
                  <th className="p-3 text-right">Credit</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {bankTxns.map((b) => (
                  <tr key={b.id} className="border-b border-slate-100">
                    <td className="p-3">{new Date(b.txnDate).toISOString().slice(0, 10)}</td>
                    <td className="p-3">{b.bankName} <span className="text-[10px] text-[#64748B]">{b.referenceNo || ''}</span></td>
                    <td className="p-3 font-medium">{b.description}</td>
                    <td className="p-3 text-right font-mono">{Number(b.debitAmount || 0).toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">{Number(b.creditAmount || 0).toFixed(2)}</td>
                    <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${b.matchStatus === 'RECONCILED' ? 'bg-emerald-50 text-emerald-700' : b.matchStatus === 'DUPLICATE_FLAG' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>{b.matchStatus}</span></td>
                    <td className="p-3 flex gap-1.5">
                      {canReconcile && b.matchStatus !== 'RECONCILED' && (
                        <button type="button" onClick={() => proApi.patch(`/bank-transactions/${b.id}/reconcile`, { matchStatus: 'RECONCILED' }).then(loadBankAndTax)} className="px-2.5 py-1 rounded-lg bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Confirm
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: GST & TDS RECORDS                                          */}
      {/* ================================================================= */}
      {subTab === 'tax' && (
        <div className="space-y-4">
          <ProFilterBar
            moduleKey="tax_records"
            filters={taxFilters}
            onChange={setTaxFilters}
            onReset={() => setTaxFilters({ search: '', taxCategory: 'ALL', status: 'ALL' })}
            searchPlaceholder="Search GST/TDS period or return section..."
            rightActions={
              <ExportMenu basePath={`/clients/${clientId}/tax-records/export`} params={{ ...taxFilters }} filenamePrefix="gst-tds-register" />
            }
          >
            <select value={taxFilters.taxCategory} onChange={(e) => setTaxFilters({ ...taxFilters, taxCategory: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="ALL">All Tax Categories</option>
              <option value="GST">GST Only</option>
              <option value="TDS">TDS Only</option>
            </select>
            <select value={taxFilters.status} onChange={(e) => setTaxFilters({ ...taxFilters, status: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="RECONCILED">Reconciled</option>
              <option value="COMPLETED">Completed</option>
            </select>
          </ProFilterBar>

          {canManageTax && (
            <form onSubmit={async (e) => { e.preventDefault(); await proApi.post(`/clients/${clientId}/tax-records`, { ...taxForm, financialYearId: activeFyId || null }); setTaxForm({ ...taxForm, taxableAmount: '', taxAmount: '', itcClaimed: '' }); loadBankAndTax(); }} className="bg-white rounded-2xl border border-slate-200 p-4 grid sm:grid-cols-6 gap-2.5">
              <select value={taxForm.taxCategory} onChange={(e) => setTaxForm({ ...taxForm, taxCategory: e.target.value })} className="h-9 px-2 rounded-lg border border-slate-300 bg-white">
                <option value="GST">GST</option>
                <option value="TDS">TDS</option>
              </select>
              <input required value={taxForm.periodLabel} onChange={(e) => setTaxForm({ ...taxForm, periodLabel: e.target.value })} placeholder="Period (Jan 2026)" className="h-9 px-2.5 rounded-lg border border-slate-300" />
              <input required value={taxForm.sectionOrReturn} onChange={(e) => setTaxForm({ ...taxForm, sectionOrReturn: e.target.value })} placeholder="Return / Sec (GSTR-3B / 194J)" className="h-9 px-2.5 rounded-lg border border-slate-300" />
              <input type="number" value={taxForm.taxableAmount} onChange={(e) => setTaxForm({ ...taxForm, taxableAmount: e.target.value })} placeholder="Taxable Amt" className="h-9 px-2.5 rounded-lg border border-slate-300" />
              <input type="number" value={taxForm.taxAmount} onChange={(e) => setTaxForm({ ...taxForm, taxAmount: e.target.value })} placeholder="Tax Amt" className="h-9 px-2.5 rounded-lg border border-slate-300" />
              <button type="submit" className="h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Save Tax Record</button>
            </form>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
                  <th className="p-3">Category</th>
                  <th className="p-3">Period</th>
                  <th className="p-3">Return / Section</th>
                  <th className="p-3 text-right">Taxable</th>
                  <th className="p-3 text-right">Tax Output/TDS</th>
                  <th className="p-3 text-right">ITC Claimed</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {taxRecords.map((t) => (
                  <tr key={t.id} className="border-b border-slate-100">
                    <td className="p-3 font-bold">{t.taxCategory}</td>
                    <td className="p-3">{t.periodLabel}</td>
                    <td className="p-3">{t.sectionOrReturn}</td>
                    <td className="p-3 text-right font-mono">₹{Number(t.taxableAmount).toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right font-mono font-bold">₹{Number(t.taxAmount).toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right font-mono text-[#12B8A6]">₹{Number(t.itcClaimed || 0).toLocaleString('en-IN')}</td>
                    <td className="p-3"><span className="px-2 py-0.5 rounded bg-slate-100 font-semibold">{t.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODALS: ADD / EDIT FINANCIAL ENTRY                                */}
      {/* ================================================================= */}
      {showEntryModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEntry} className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-extrabold text-[#101827]">
                {editingRec ? `Edit Entry ${editingRec.entryNo}` : 'Add Financial Entry'}
              </h3>
              {!editingRec && (
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#12B8A6] cursor-pointer">
                  <input type="checkbox" checked={doubleEntryMode} onChange={(e) => setDoubleEntryMode(e.target.checked)} />
                  Balanced Double-Entry Pair
                </label>
              )}
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="font-semibold block mb-1">Financial Year *</label>
                <select disabled={Boolean(editingRec)} value={entryForm.financialYearId} onChange={(e) => setEntryForm({ ...entryForm, financialYearId: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
                  {financialYears.map((f) => <option key={f.id} value={f.id}>FY {f.label}</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Entry Date *</label>
                <input type="date" required value={entryForm.entryDate} onChange={(e) => setEntryForm({ ...entryForm, entryDate: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="font-semibold block mb-1">Status</label>
                <select value={entryForm.status} onChange={(e) => setEntryForm({ ...entryForm, status: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
                  <option value="VALIDATED">Validated (Posted)</option>
                  <option value="DRAFT">Draft</option>
                </select>
              </div>
            </div>

            {!doubleEntryMode ? (
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Entry Type *</label>
                  <select value={entryForm.entryType} onChange={(e) => setEntryForm({ ...entryForm, entryType: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
                    {ENTRY_TYPES.map((et) => <option key={et} value={et}>{et}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Account / Ledger Head *</label>
                  <input required value={entryForm.accountHead} onChange={(e) => setEntryForm({ ...entryForm, accountHead: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Party / Counterparty</label>
                  <input value={entryForm.counterparty} onChange={(e) => setEntryForm({ ...entryForm, counterparty: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Invoice / Voucher Reference</label>
                  <input value={entryForm.invoiceRef} onChange={(e) => setEntryForm({ ...entryForm, invoiceRef: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Debit Amount (₹)</label>
                  <input type="number" step="0.01" min="0" value={entryForm.debitAmount} onChange={(e) => setEntryForm({ ...entryForm, debitAmount: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Credit Amount (₹)</label>
                  <input type="number" step="0.01" min="0" value={entryForm.creditAmount} onChange={(e) => setEntryForm({ ...entryForm, creditAmount: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Tax Amount (₹)</label>
                  <input type="number" step="0.01" min="0" value={entryForm.taxAmount} onChange={(e) => setEntryForm({ ...entryForm, taxAmount: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Narration / Description</label>
                  <input value={entryForm.description} onChange={(e) => setEntryForm({ ...entryForm, description: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
                </div>
                {editingRec && (
                  <div className="sm:col-span-2">
                    <label className="font-semibold block mb-1">Edit Reason (Recorded in Audit History)</label>
                    <input value={entryForm.editReason} onChange={(e) => setEntryForm({ ...entryForm, editReason: e.target.value })} placeholder="Reason for modification" className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 bg-[#F7F8FA] p-3.5 rounded-xl">
                <div className="font-bold text-[#101827]">Balanced Double-Entry Journal Lines (Debit must equal Credit)</div>
                {journalLines.map((line, i) => (
                  <div key={i} className="grid sm:grid-cols-4 gap-2">
                    <select value={line.entryType} onChange={(e) => setJournalLines((p) => p.map((x, idx) => idx === i ? { ...x, entryType: e.target.value } : x))} className="h-8 px-2 rounded border bg-white">
                      {ENTRY_TYPES.map((et) => <option key={et} value={et}>{et}</option>)}
                    </select>
                    <input required placeholder="Account Head *" value={line.accountHead} onChange={(e) => setJournalLines((p) => p.map((x, idx) => idx === i ? { ...x, accountHead: e.target.value } : x))} className="h-8 px-2 rounded border bg-white" />
                    <input type="number" step="0.01" placeholder="Debit" value={line.debitAmount} onChange={(e) => setJournalLines((p) => p.map((x, idx) => idx === i ? { ...x, debitAmount: e.target.value } : x))} className="h-8 px-2 rounded border bg-white" />
                    <input type="number" step="0.01" placeholder="Credit" value={line.creditAmount} onChange={(e) => setJournalLines((p) => p.map((x, idx) => idx === i ? { ...x, creditAmount: e.target.value } : x))} className="h-8 px-2 rounded border bg-white" />
                  </div>
                ))}
                <input value={entryForm.description} onChange={(e) => setEntryForm({ ...entryForm, description: e.target.value })} placeholder="Voucher Narration" className="w-full h-8 px-2 rounded border bg-white" />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setShowEntryModal(false)} className="px-4 h-9 rounded-xl border border-slate-300 font-bold">Cancel</button>
              <button type="submit" className="px-5 h-9 rounded-xl bg-[#12B8A6] text-[#101827] font-bold">
                {editingRec ? 'Save Changes' : 'Post Financial Entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ENTRY DETAILS & VERSION HISTORY MODAL */}
      {detailRec && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#101827]">{detailRec.entryNo} — {detailRec.accountHead}</h3>
                <span className="text-[11px] text-[#64748B]">{detailRec.entryType} • {new Date(detailRec.entryDate).toISOString().slice(0, 10)} • Status: {detailRec.status}</span>
              </div>
              <button type="button" onClick={() => setDetailRec(null)}><XCircle className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 bg-[#F7F8FA] p-3.5 rounded-xl">
              <div>Debit: <strong className="font-mono">₹{Number(detailRec.debitAmount || 0).toFixed(2)}</strong></div>
              <div>Credit: <strong className="font-mono text-emerald-700">₹{Number(detailRec.creditAmount || 0).toFixed(2)}</strong></div>
              <div>Tax: <strong className="font-mono">₹{Number(detailRec.taxAmount || 0).toFixed(2)}</strong></div>
              <div>Party: <strong>{detailRec.counterparty || '—'}</strong></div>
              <div className="col-span-2">Voucher Ref: <strong>{detailRec.invoiceRef || '—'}</strong></div>
              <div className="col-span-2">Narration: <strong>{detailRec.description || '—'}</strong></div>
              {detailRec.reversalReason && <div className="col-span-2 text-rose-700">Reversal Reason: <strong>{detailRec.reversalReason}</strong></div>}
              {detailRec.voidReason && <div className="col-span-2 text-rose-700">Void Reason: <strong>{detailRec.voidReason}</strong></div>}
            </div>
            <div>
              <h4 className="font-bold text-[#101827] mb-2">Version &amp; Change History</h4>
              <div className="space-y-1.5">
                {(Array.isArray(detailRec.changeHistoryJson) ? detailRec.changeHistoryJson : []).map((h, i) => (
                  <div key={i} className="p-2.5 rounded-lg border border-slate-200 text-[11px]">
                    <div className="font-bold">v{h.version} • {h.changedBy} <span className="font-normal text-[#64748B]">({new Date(h.changedAt).toLocaleString()})</span></div>
                    <div className="text-slate-600">{h.summary || h.reason}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => downloadProFile(`/financial-records/${detailRec.id}/voucher-pdf`, `${detailRec.entryNo}-voucher.pdf`)} className="px-4 py-2 rounded-xl bg-[#101827] text-white font-bold inline-flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" /> Download Voucher PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REVERSE / VOID / DELETE CONFIRMATION MODAL */}
      {actionModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleConfirmReverseOrVoid} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-extrabold text-rose-800">
              {actionModal.mode === 'REVERSE'
                ? 'Confirm Audit Reversal Entry'
                : actionModal.rec.status === 'DRAFT' ? 'Confirm Draft Deletion' : 'Confirm Void Posted Entry'}
            </h3>
            <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200 space-y-1">
              <div>Entry #: <strong className="font-mono">{actionModal.rec.entryNo}</strong></div>
              <div>Account: <strong>{actionModal.rec.accountHead}</strong></div>
              <div>Amount: <strong className="font-mono">₹{Math.max(Number(actionModal.rec.debitAmount), Number(actionModal.rec.creditAmount)).toFixed(2)}</strong></div>
            </div>
            <textarea
              required={actionModal.rec.status !== 'DRAFT' || actionModal.mode === 'REVERSE'}
              rows={3}
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="Enter mandatory audit reason..."
              className="w-full p-2.5 rounded-xl border border-slate-300"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setActionModal(null)} className="px-4 h-9 rounded-xl border border-slate-300 font-bold">Cancel</button>
              <button type="submit" className="px-4 h-9 rounded-xl bg-rose-600 text-white font-bold">
                {actionModal.mode === 'REVERSE' ? 'Create Reversing Entry' : actionModal.rec.status === 'DRAFT' ? 'Delete Draft' : 'Void Entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CSV BULK IMPORT MODAL */}
      {showCsvModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold">Bulk CSV Financial Entry Import</h3>
              <button type="button" onClick={() => setCsvText('2026-01-20,SALES_REVENUE,Domestic Sales,0,150000,Acme Corp,INV-901\n2026-01-21,INDIRECT_EXPENSE,Audit Fees,25000,0,Consultant,BILL-12')} className="text-xs font-bold text-[#12B8A6] hover:underline">Fill Sample</button>
            </div>
            <textarea rows={7} value={csvText} onChange={(e) => setCsvText(e.target.value)} placeholder="YYYY-MM-DD,ENTRY_TYPE,Account Head,Debit,Credit,Counterparty,InvoiceRef" className="w-full p-3 rounded-xl border border-slate-300 font-mono text-xs" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCsvModal(false)} className="px-4 h-9 rounded-xl border border-slate-300 font-bold">Cancel</button>
              <button type="button" onClick={handleBulkImport} className="px-4 h-9 rounded-xl bg-[#12B8A6] text-[#101827] font-bold">Validate &amp; Import Rows</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
