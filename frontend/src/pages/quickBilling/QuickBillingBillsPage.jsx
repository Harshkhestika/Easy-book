import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Archive,
  Ban,
  CheckCircle2,
  CheckSquare,
  Copy,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FileArchive,
  FilePlus2,
  FileSpreadsheet,
  History,
  Printer,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  X
} from 'lucide-react';
import QuickBillingLayout from '../../layouts/QuickBillingLayout.jsx';
import { useQuickBilling } from '../../context/QuickBillingContext.jsx';
import { downloadQbFile, downloadQbPostFile, printQbPdf, qbApi } from '../../services/quickBillingApi.js';
import QuickBillingPreview from './QuickBillingPreview.jsx';
import QuickBillingShareModal from './QuickBillingShareModal.jsx';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const QUICK_TABS = [
  { key: 'ALL', label: 'All' },
  { key: 'DRAFT', label: 'Draft' },
  { key: 'ISSUED', label: 'Issued' },
  { key: 'PAID', label: 'Paid' },
  { key: 'PARTIAL', label: 'Partially Paid' },
  { key: 'UNPAID', label: 'Unpaid' },
  { key: 'OVERDUE', label: 'Overdue' },
  { key: 'CANCELLED', label: 'Cancelled' },
  { key: 'CANCELLED_DELETED', label: 'Cancelled & Deleted' }
];

export default function QuickBillingBillsPage() {
  const { activeBusiness, activeBusinessId } = useQuickBilling();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [quickTab, setQuickTab] = useState(() => (searchParams.get('tab') || 'ALL'));
  const [filters, setFilters] = useState({
    search: '',
    invoiceDate: '',
    fromDate: '',
    toDate: '',
    financialYear: 'ALL',
    month: '',
    paymentStatus: searchParams.get('tab') === 'UNPAID' ? 'UNPAID' : 'ALL',
    invoiceStatus: 'ALL',
    invoiceType: 'SALES_INVOICES',
    taxType: 'ALL',
    minAmount: '',
    maxAmount: '',
    sortBy: 'invoiceDate',
    sortDir: 'desc',
    page: 1,
    limit: 20
  });

  const [res, setRes] = useState({ total: 0, page: 1, limit: 20, invoices: [] });
  const [deletedArchiveData, setDeletedArchiveData] = useState({ bills: [], deletedLogs: [] });
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Multi-row bulk selection
  const [selectedIds, setSelectedIds] = useState([]);

  // Modals
  const [viewInv, setViewInv] = useState(null);
  const [viewLayout, setViewLayout] = useState('A4');
  const [viewOrientation, setViewOrientation] = useState('LANDSCAPE');
  const [viewCopyType, setViewCopyType] = useState('ORIGINAL');
  const [shareInv, setShareInv] = useState(null);
  const [payInv, setPayInv] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', method: 'UPI', referenceNo: '', notes: '' });
  const [cancelInv, setCancelInv] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [historyData, setHistoryData] = useState(null);

  const load = () => {
    if (!activeBusinessId) return;
    setLoading(true);

    if (quickTab === 'CANCELLED_DELETED') {
      qbApi.get(`/businesses/${activeBusinessId}/invoices/cancelled-deleted`)
        .then((r) => {
          setDeletedArchiveData({ bills: r.data.bills || [], deletedLogs: r.data.deletedLogs || [] });
          setSelectedIds([]);
        })
        .catch((e) => setErr(e.response?.data?.error?.message || 'Could not load cancelled & deleted bills'))
        .finally(() => setLoading(false));
      return;
    }

    const params = { ...filters, isArchived: 'false' };
    if (['DRAFT', 'ISSUED', 'PAID', 'OVERDUE', 'CANCELLED'].includes(quickTab)) {
      params.invoiceStatus = quickTab;
    } else if (quickTab === 'PARTIAL' || quickTab === 'UNPAID') {
      params.paymentStatus = quickTab;
    }

    qbApi.get(`/businesses/${activeBusinessId}/invoices`, { params })
      .then((r) => {
        setRes(r.data);
        setSelectedIds([]);
      })
      .catch((e) => setErr(e.response?.data?.error?.message || 'Could not load bills'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [activeBusinessId, filters, quickTab]);

  const switchQuickTab = (tabKey) => {
    setQuickTab(tabKey);
    setFilters((prev) => ({
      ...prev,
      invoiceStatus: ['DRAFT', 'ISSUED', 'PAID', 'OVERDUE', 'CANCELLED'].includes(tabKey) ? tabKey : 'ALL',
      paymentStatus: tabKey === 'PARTIAL' || tabKey === 'UNPAID' ? tabKey : 'ALL',
      page: 1
    }));
  };

  const toggleRow = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const allOnPageSelected = res.invoices.length > 0 && res.invoices.every((inv) => selectedIds.includes(inv.id));
  const toggleAllOnPage = () => {
    if (allOnPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !res.invoices.some((i) => i.id === id)));
    } else {
      setSelectedIds(res.invoices.map((i) => i.id));
    }
  };

  const handleBulkPdfZip = async () => {
    if (!selectedIds.length) return;
    setErr('');
    try {
      await downloadQbPostFile(
        `/businesses/${activeBusinessId}/invoices/bulk-pdf-zip`,
        { invoiceIds: selectedIds, layout: 'A4', orientation: activeBusiness?.settings?.pdfOrientation || 'LANDSCAPE' },
        `quick-bills-${selectedIds.length}.zip`
      );
      setMsg(`Downloaded ZIP of ${selectedIds.length} bill PDF(s).`);
    } catch (e) {
      setErr(e.message || 'Bulk PDF ZIP failed');
    }
  };

  const handleBulkExport = async (format) => {
    if (!selectedIds.length) return;
    setErr('');
    try {
      await downloadQbPostFile(
        `/businesses/${activeBusinessId}/invoices/bulk-export/${format}`,
        { invoiceIds: selectedIds },
        `selected-bills.${format}`
      );
      setMsg(`Exported ${selectedIds.length} selected bill(s) to ${format.toUpperCase()}.`);
    } catch (e) {
      setErr(e.message || `Bulk ${format.toUpperCase()} export failed`);
    }
  };

  const handleBulkPrint = async () => {
    if (!selectedIds.length) return;
    for (const id of selectedIds.slice(0, 5)) {
      await printQbPdf(`/businesses/${activeBusinessId}/invoices/${id}/pdf?inline=true`);
    }
    if (selectedIds.length > 5) {
      setMsg(`Opened print tabs for first 5 bills; use ZIP download for ${selectedIds.length} bills.`);
    }
  };

  const handleBulkArchiveDrafts = async () => {
    if (!selectedIds.length) return;
    if (!window.confirm(`Archive selected Draft bill(s)? Issued/Cancelled bills will be untouched.`)) return;
    setErr('');
    try {
      const { data } = await qbApi.post(`/businesses/${activeBusinessId}/invoices/bulk-archive-drafts`, {
        invoiceIds: selectedIds,
        reason: 'Archived via bulk selection'
      });
      setMsg(`Archived ${data.archivedCount} draft bill(s).`);
      load();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Bulk archive drafts failed');
    }
  };

  const handleDuplicate = async (inv) => {
    setErr('');
    try {
      const { data } = await qbApi.post(`/businesses/${activeBusinessId}/invoices/${inv.id}/duplicate`);
      setMsg(`Duplicated as new draft ${data.invoiceNo}. Opening editor...`);
      navigate(`/quick-billing/bills/${data.id}/edit`);
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Duplicate failed');
    }
  };

  const handleCorrect = async (inv) => {
    setErr('');
    try {
      const { data } = await qbApi.post(`/businesses/${activeBusinessId}/invoices/${inv.id}/correct`);
      setMsg(`Controlled revision draft ${data.invoiceNo} created (original ${inv.invoiceNo} preserved).`);
      navigate(`/quick-billing/bills/${data.id}/edit`);
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Could not create correction draft');
    }
  };

  const handleArchiveDraft = async (inv) => {
    if (!window.confirm(`Archive draft ${inv.invoiceNo}? You can restore it later from Cancelled & Deleted Bills.`)) return;
    setErr('');
    try {
      await qbApi.post(`/businesses/${activeBusinessId}/invoices/${inv.id}/archive`, { reason: 'Moved to archive by user' });
      setMsg(`Draft ${inv.invoiceNo} moved to Archive.`);
      load();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Archive failed');
    }
  };

  const handleRestoreDraft = async (inv) => {
    setErr('');
    try {
      await qbApi.post(`/businesses/${activeBusinessId}/invoices/${inv.id}/restore`);
      setMsg(`Draft ${inv.invoiceNo} restored to active Drafts.`);
      load();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Restore failed');
    }
  };

  const handleDeleteDraft = async (inv) => {
    if (!window.confirm(`Permanently delete draft ${inv.invoiceNo}? (Frees draft storage and cannot be undone.)`)) return;
    setErr('');
    try {
      await qbApi.delete(`/businesses/${activeBusinessId}/invoices/${inv.id}`);
      setMsg(`Draft ${inv.invoiceNo} permanently deleted.`);
      load();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Delete failed');
    }
  };

  const openHistory = async (inv) => {
    setErr('');
    try {
      const { data } = await qbApi.get(`/businesses/${activeBusinessId}/invoices/${inv.id}/history`);
      setHistoryData(data);
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Could not load invoice history');
    }
  };

  const submitPayment = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await qbApi.post(`/businesses/${activeBusinessId}/invoices/${payInv.id}/payments`, payForm);
      setMsg(`Payment recorded against ${payInv.invoiceNo}`);
      setPayInv(null);
      load();
    } catch (error) {
      setErr(error.response?.data?.error?.message || 'Payment failed');
    }
  };

  const submitCancel = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await qbApi.post(`/businesses/${activeBusinessId}/invoices/${cancelInv.id}/cancel`, { reason: cancelReason });
      setMsg(`Invoice ${cancelInv.invoiceNo} cancelled (number preserved, PDF watermarked CANCELLED).`);
      setCancelInv(null);
      setCancelReason('');
      load();
    } catch (error) {
      setErr(error.response?.data?.error?.message || 'Cancellation failed');
    }
  };

  const totalPages = Math.max(1, Math.ceil((res.total || 0) / (filters.limit || 20)));

  return (
    <QuickBillingLayout
      title="All Bills & Invoices"
      subtitle={`${quickTab === 'CANCELLED_DELETED' ? deletedArchiveData.bills.length : res.total} bill(s) • ${activeBusiness?.businessName || 'Business'}`}
      actions={
        <div className="flex flex-wrap gap-1.5">
          <Link to="/quick-billing/bills/new" className="px-4 py-2 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm">
            <FilePlus2 className="w-3.5 h-3.5" /> Create Bill
          </Link>
          <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/invoices/export/pdf`, 'quick-bills.pdf')} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold">
            Export PDF
          </button>
          <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/invoices/export/xlsx`, 'quick-bills.xlsx')} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold">
            Excel
          </button>
          <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/invoices/export/csv`, 'quick-bills.csv')} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold">
            CSV
          </button>
        </div>
      }
    >
      {msg && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg('')} className="underline font-bold">Dismiss</button>
        </div>
      )}
      {err && (
        <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex justify-between">
          <span>{err}</span>
          <button type="button" onClick={() => setErr('')} className="underline font-bold">Dismiss</button>
        </div>
      )}

      {/* Quick Status Filter Bar */}
      <div className="mb-4 flex flex-wrap gap-1.5 text-xs">
        {QUICK_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => switchQuickTab(t.key)}
            className={`px-3 py-1.5 rounded-xl font-bold border transition ${
              quickTab === t.key
                ? t.key === 'CANCELLED_DELETED'
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-[#101827] text-white border-[#101827]'
                : 'bg-white text-[#475569] border-slate-200 hover:bg-[#F7F8FA]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      {quickTab !== 'CANCELLED_DELETED' && !(quickTab === 'ALL' && !loading && res.total === 0 && !filters.search && !filters.invoiceDate && !filters.fromDate && !filters.toDate && filters.taxType === 'ALL') && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-4 space-y-3 text-xs">
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-2.5" />
              <input
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
                placeholder="Search Invoice #, Customer Name, Mobile or GSTIN..."
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300"
              />
            </div>
            <select value={filters.invoiceStatus} onChange={(e) => setFilters({ ...filters, invoiceStatus: e.target.value, page: 1 })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
              <option value="ALL">All Invoice Statuses</option>
              {['DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'CANCELLED'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={filters.paymentStatus} onChange={(e) => setFilters({ ...filters, paymentStatus: e.target.value, page: 1 })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
              <option value="ALL">All Payment Statuses</option>
              {['PAID', 'PARTIAL', 'UNPAID', 'NA'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={filters.taxType} onChange={(e) => setFilters({ ...filters, taxType: e.target.value, page: 1 })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
              <option value="ALL">All Tax Regimes</option>
              <option value="INTRA">Intra-State (CGST+SGST)</option>
              <option value="INTER">Inter-State (IGST)</option>
            </select>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
            <div>
              <input type="date" value={filters.invoiceDate} onChange={(e) => setFilters({ ...filters, invoiceDate: e.target.value, fromDate: '', toDate: '', page: 1 })} title="Exact Invoice Date" className="w-full h-9 px-2.5 rounded-xl border border-slate-300" />
            </div>
            <input type="date" value={filters.fromDate} onChange={(e) => setFilters({ ...filters, fromDate: e.target.value, invoiceDate: '', page: 1 })} title="Date From" className="h-9 px-2.5 rounded-xl border border-slate-300" />
            <input type="date" value={filters.toDate} onChange={(e) => setFilters({ ...filters, toDate: e.target.value, invoiceDate: '', page: 1 })} title="Date To" className="h-9 px-2.5 rounded-xl border border-slate-300" />
            <select value={filters.financialYear} onChange={(e) => setFilters({ ...filters, financialYear: e.target.value, page: 1 })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
              <option value="ALL">All FYs</option>
              {['2024-25', '2025-26', '2026-27'].map((fy) => <option key={fy} value={fy}>FY {fy}</option>)}
            </select>
            <input type="number" placeholder="Min ₹" value={filters.minAmount} onChange={(e) => setFilters({ ...filters, minAmount: e.target.value, page: 1 })} className="h-9 px-2.5 rounded-xl border border-slate-300" />
            <input type="number" placeholder="Max ₹" value={filters.maxAmount} onChange={(e) => setFilters({ ...filters, maxAmount: e.target.value, page: 1 })} className="h-9 px-2.5 rounded-xl border border-slate-300" />
            <button
              type="button"
              onClick={() => {
                setQuickTab('ALL');
                setFilters({ search: '', invoiceDate: '', fromDate: '', toDate: '', financialYear: 'ALL', month: '', paymentStatus: 'ALL', invoiceStatus: 'ALL', taxType: 'ALL', minAmount: '', maxAmount: '', sortBy: 'invoiceDate', sortDir: 'desc', page: 1, limit: 20 });
              }}
              className="h-9 px-3 rounded-xl border border-slate-300 font-bold inline-flex items-center justify-center gap-1 hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>
        </div>
      )}

      {/* Zoho-style Empty State + Invoice Lifecycle Diagram when 0 Invoices exist */}
      {quickTab === 'ALL' && !loading && res.total === 0 && !filters.search && !filters.invoiceDate && !filters.fromDate && !filters.toDate && filters.taxType === 'ALL' ? (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-4">
            <h2 className="text-2xl font-extrabold text-[#101827]">It&apos;s time to get paid!</h2>
            <p className="text-xs text-[#64748B] max-w-md mx-auto">
              Sending GST Tax Invoices, tracking payments, and downloading thermal or A4 PDFs is easier than ever. Go ahead and create your first invoice!
            </p>
            <div className="pt-1">
              <Link
                to="/quick-billing/bills/new"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] text-xs font-extrabold uppercase tracking-wide shadow-sm"
              >
                <FilePlus2 className="w-4 h-4" /> Create Bill
              </Link>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 text-center">
            <div className="text-sm font-bold text-[#101827] mb-5">Life cycle of an Invoice</div>
            <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] font-extrabold text-[#334155]">
              <span className="px-4 py-2 rounded-xl border border-sky-200 bg-sky-50 text-sky-800">DRAFT</span>
              <span className="text-[#94A3B8]">---&gt;</span>
              <span className="px-4 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-800">SENT / ISSUED</span>
              <span className="text-[#94A3B8]">---&gt;</span>
              <span className="px-4 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-800">UNPAID</span>
              <span className="text-[#94A3B8]">---&gt;</span>
              <div className="flex flex-col gap-2">
                <span className="px-4 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700">OVERDUE</span>
                <span className="px-4 py-1.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-800">PARTIALLY PAID</span>
              </div>
              <span className="text-[#94A3B8]">---&gt;</span>
              <span className="px-4 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800">PAID</span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Bulk Action Bar */}
      {quickTab !== 'CANCELLED_DELETED' && selectedIds.length > 0 && (
        <div className="mb-4 p-3 rounded-2xl bg-[#101827] text-white flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-bold">
            <CheckSquare className="w-4 h-4 text-[#12B8A6]" />
            <span>{selectedIds.length} bill(s) selected</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={handleBulkPdfZip} className="px-3 py-1.5 rounded-lg bg-[#12B8A6] text-[#101827] font-extrabold inline-flex items-center gap-1">
              <FileArchive className="w-3.5 h-3.5" /> Download Selected PDFs (ZIP)
            </button>
            <button type="button" onClick={() => handleBulkExport('xlsx')} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 font-bold inline-flex items-center gap-1">
              <FileSpreadsheet className="w-3.5 h-3.5" /> Selected Excel
            </button>
            <button type="button" onClick={() => handleBulkExport('csv')} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 font-bold">
              Selected CSV
            </button>
            <button type="button" onClick={handleBulkPrint} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 font-bold inline-flex items-center gap-1">
              <Printer className="w-3.5 h-3.5" /> Print Selected
            </button>
            <button type="button" onClick={handleBulkArchiveDrafts} className="px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-200 hover:bg-amber-500/30 font-bold inline-flex items-center gap-1">
              <Archive className="w-3.5 h-3.5" /> Archive Selected Drafts
            </button>
            <button type="button" onClick={() => setSelectedIds([])} className="px-2.5 py-1.5 rounded-lg bg-white/10 font-bold">
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Main Active/Filtered Table OR Cancelled & Deleted Section */}
      {(quickTab === 'ALL' && !loading && res.total === 0 && !filters.search && !filters.invoiceDate && !filters.fromDate && !filters.toDate && filters.taxType === 'ALL') ? null : quickTab === 'CANCELLED_DELETED' ? (
        <div className="space-y-6 text-xs">
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <div className="font-extrabold text-sm text-[#101827]">Cancelled Issued Bills &amp; Archived Drafts</div>
                <div className="text-[11px] text-[#64748B]">Issued cancelled bills keep their legal invoice number and watermarked PDF forever (cannot be restored as active). Archived drafts can be restored anytime.</div>
              </div>
            </div>
            <table className="w-full">
              <thead>
                <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b border-slate-200">
                  <th className="p-3">Invoice #</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Invoice Date</th>
                  <th className="p-3 text-right">Total</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Reason</th>
                  <th className="p-3">Action By &amp; Date</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="p-8 text-center text-[#64748B]">Loading...</td></tr>
                ) : deletedArchiveData.bills.length === 0 ? (
                  <tr><td colSpan={8} className="p-8 text-center text-[#64748B]">No cancelled or archived bills yet.</td></tr>
                ) : (
                  deletedArchiveData.bills.map((inv) => {
                    const isCancelledIssued = inv.invoiceStatus === 'CANCELLED';
                    const canRestore = inv.isArchived && inv.invoiceStatus === 'DRAFT';
                    return (
                      <tr key={inv.id} className="border-b border-slate-100 hover:bg-[#F7F8FA]">
                        <td className="p-3 font-mono font-bold text-[#101827]">{inv.invoiceNo}</td>
                        <td className="p-3 font-semibold">{inv.customerSnapshotJson?.name || '—'}</td>
                        <td className="p-3">{new Date(inv.invoiceDate).toLocaleDateString()}</td>
                        <td className="p-3 text-right font-bold">₹{fmt(inv.grandTotal)}</td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isCancelledIssued ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>
                            {isCancelledIssued ? 'CANCELLED (LEGAL PRESERVED)' : 'ARCHIVED DRAFT'}
                          </span>
                        </td>
                        <td className="p-3 max-w-[200px] truncate" title={inv.cancelReason || inv.archiveReason || '—'}>
                          {inv.cancelReason || inv.archiveReason || '—'}
                        </td>
                        <td className="p-3 text-[11px] text-[#475569]">
                          <div>{inv.cancelledByName || inv.archivedByName || '—'}</div>
                          <div className="text-[10px] text-[#64748B]">
                            {inv.cancelledAt ? new Date(inv.cancelledAt).toLocaleString() : inv.archivedAt ? new Date(inv.archivedAt).toLocaleString() : '—'}
                          </div>
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex justify-end gap-1">
                            <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/invoices/${inv.id}/pdf`, `${inv.invoiceNo}.pdf`)} title="Download Preserved PDF" className="p-1.5 rounded-lg bg-[#101827] text-white"><Download className="w-3.5 h-3.5 text-[#12B8A6]" /></button>
                            <button type="button" onClick={() => openHistory(inv)} title="View Audit History" className="p-1.5 rounded-lg border border-slate-200"><History className="w-3.5 h-3.5" /></button>
                            {canRestore ? (
                              <button type="button" onClick={() => handleRestoreDraft(inv)} className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                                Restore Draft
                              </button>
                            ) : (
                              <span className="px-2 py-1 text-[10px] text-rose-700 font-bold">Cannot Un-Cancel</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {deletedArchiveData.deletedLogs.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
              <div className="p-4 border-b border-slate-100 font-extrabold text-sm text-[#101827]">Permanently Deleted Draft Log</div>
              <table className="w-full">
                <thead>
                  <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b border-slate-200">
                    <th className="p-3">Draft Ref #</th>
                    <th className="p-3">Action</th>
                    <th className="p-3">Deleted By</th>
                    <th className="p-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {deletedArchiveData.deletedLogs.map((log) => (
                    <tr key={log.id} className="border-b border-slate-100">
                      <td className="p-3 font-mono font-bold">{log.detailsJson?.invoiceNo || 'DRAFT'}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 font-bold">{log.action}</span>
                        {log.summary && <div className="text-[11px] text-[#475569] mt-0.5">{log.summary}</div>}
                      </td>
                      <td className="p-3">{log.actorName || 'User'}</td>
                      <td className="p-3 text-[#64748B]">{new Date(log.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
          <table className="w-full">
            <thead>
              <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b border-slate-200">
                <th className="p-3 w-8"><input type="checkbox" checked={allOnPageSelected} onChange={toggleAllOnPage} /></th>
                <th className="p-3 cursor-pointer" onClick={() => setFilters({ ...filters, sortBy: 'invoiceNo', sortDir: filters.sortDir === 'asc' ? 'desc' : 'asc' })}>Invoice #</th>
                <th className="p-3 cursor-pointer" onClick={() => setFilters({ ...filters, sortBy: 'invoiceDate', sortDir: filters.sortDir === 'asc' ? 'desc' : 'asc' })}>Date</th>
                <th className="p-3">Customer &amp; Mobile</th>
                <th className="p-3 text-right">Taxable</th>
                <th className="p-3 text-right">GST</th>
                <th className="p-3 text-right cursor-pointer" onClick={() => setFilters({ ...filters, sortBy: 'grandTotal', sortDir: filters.sortDir === 'asc' ? 'desc' : 'asc' })}>Grand Total</th>
                <th className="p-3 text-right">Paid / Due</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={10} className="p-10 text-center text-[#64748B]">Loading bills...</td></tr>
              ) : res.invoices.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-10 text-center text-[#64748B]">
                    No bills found matching your filters. <Link to="/quick-billing/bills/new" className="text-[#12B8A6] font-bold underline">Create a new bill</Link>
                  </td>
                </tr>
              ) : (
                res.invoices.map((inv) => (
                  <tr key={inv.id} className="border-b border-slate-100 hover:bg-[#F7F8FA]">
                    <td className="p-3"><input type="checkbox" checked={selectedIds.includes(inv.id)} onChange={() => toggleRow(inv.id)} /></td>
                    <td className="p-3">
                      <div className="font-mono font-bold text-[#101827]">{inv.invoiceNo}</div>
                      <div className="text-[10px] text-[#64748B]">{inv.invoiceType.replace(/_/g, ' ')}</div>
                    </td>
                    <td className="p-3 text-[#475569]">{new Date(inv.invoiceDate).toLocaleDateString()}</td>
                    <td className="p-3">
                      <div className="font-bold text-[#101827]">{inv.customerSnapshotJson?.name}</div>
                      <div className="text-[10px] text-[#64748B]">{inv.customerSnapshotJson?.mobile || '—'}</div>
                    </td>
                    <td className="p-3 text-right">₹{fmt(inv.taxableTotal)}</td>
                    <td className="p-3 text-right">₹{fmt(inv.taxTotal)}</td>
                    <td className="p-3 text-right font-extrabold text-[#101827]">₹{fmt(inv.grandTotal)}</td>
                    <td className="p-3 text-right">
                      <div className="text-emerald-700 font-semibold">₹{fmt(inv.paidAmount)}</div>
                      {Number(inv.balanceDue) > 0 && <div className="text-[10px] text-amber-700 font-bold">Due ₹{fmt(inv.balanceDue)}</div>}
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        inv.invoiceStatus === 'PAID'
                          ? 'bg-emerald-50 text-emerald-700'
                          : inv.invoiceStatus === 'CANCELLED'
                            ? 'bg-rose-50 text-rose-700'
                            : inv.invoiceStatus === 'DRAFT'
                              ? 'bg-slate-100 text-slate-600'
                              : 'bg-amber-50 text-amber-800'
                      }`}>
                        {inv.invoiceStatus}
                      </span>
                      <div className="text-[10px] text-[#64748B] mt-0.5">{inv.paymentStatus}</div>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap justify-end gap-1">
                        <button type="button" onClick={() => {
                          setViewInv(inv);
                          setViewLayout(inv.templateSnapshot || 'A4');
                          setViewOrientation(inv.pdfOrientation || 'LANDSCAPE');
                          setViewCopyType(inv.copyType || 'ORIGINAL');
                        }} title="View Invoice" className="p-1.5 rounded-lg border border-slate-200 hover:bg-white"><Eye className="w-3.5 h-3.5" /></button>
                        {inv.invoiceStatus === 'DRAFT' && (
                          <button type="button" onClick={() => navigate(`/quick-billing/bills/${inv.id}/edit`)} title="Edit Draft" className="p-1.5 rounded-lg border border-slate-200 hover:bg-white text-sky-700"><Edit3 className="w-3.5 h-3.5" /></button>
                        )}
                        <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/invoices/${inv.id}/pdf`, `${inv.invoiceNo}.pdf`)} title="Download PDF" className="p-1.5 rounded-lg bg-[#101827] text-white"><Download className="w-3.5 h-3.5 text-[#12B8A6]" /></button>
                        <button type="button" onClick={() => printQbPdf(`/businesses/${activeBusinessId}/invoices/${inv.id}/pdf?inline=true`)} title="Print" className="p-1.5 rounded-lg border border-slate-200 hover:bg-white"><Printer className="w-3.5 h-3.5" /></button>
                        {inv.invoiceStatus !== 'DRAFT' && (
                          <button type="button" onClick={() => setShareInv(inv)} title="Share" className="p-1.5 rounded-lg border border-slate-200 hover:bg-white text-[#0F766E]"><Share2 className="w-3.5 h-3.5" /></button>
                        )}
                        <button type="button" onClick={() => handleDuplicate(inv)} title="Duplicate as New Draft" className="p-1.5 rounded-lg border border-slate-200 hover:bg-white"><Copy className="w-3.5 h-3.5" /></button>
                        {!['DRAFT', 'CANCELLED', 'PAID'].includes(inv.invoiceStatus) && (
                          <button type="button" onClick={() => { setPayInv(inv); setPayForm({ amount: String(inv.balanceDue), method: 'UPI', referenceNo: '', notes: '' }); }} title="Record Payment" className="p-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700"><CreditCard className="w-3.5 h-3.5" /></button>
                        )}
                        {!['DRAFT', 'CANCELLED'].includes(inv.invoiceStatus) && (
                          <button type="button" onClick={() => handleCorrect(inv)} title="Create Controlled Correction" className="p-1.5 rounded-lg border border-slate-200 hover:bg-white text-indigo-700"><FilePlus2 className="w-3.5 h-3.5" /></button>
                        )}
                        <button type="button" onClick={() => openHistory(inv)} title="Audit History" className="p-1.5 rounded-lg border border-slate-200 hover:bg-white"><History className="w-3.5 h-3.5" /></button>
                        {!['DRAFT', 'CANCELLED'].includes(inv.invoiceStatus) && (
                          <button type="button" onClick={() => setCancelInv(inv)} title="Cancel Invoice" className="p-1.5 rounded-lg border border-rose-200 text-rose-600"><Ban className="w-3.5 h-3.5" /></button>
                        )}
                        {inv.invoiceStatus === 'DRAFT' && (
                          <>
                            <button type="button" onClick={() => handleArchiveDraft(inv)} title="Archive Draft" className="p-1.5 rounded-lg border border-amber-200 text-amber-700"><Archive className="w-3.5 h-3.5" /></button>
                            <button type="button" onClick={() => handleDeleteDraft(inv)} title="Delete Draft Permanently" className="p-1.5 rounded-lg border border-rose-200 text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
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
      )}

      {/* Pagination */}
      {quickTab !== 'CANCELLED_DELETED' && totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between text-xs">
          <span className="text-[#64748B]">Page {filters.page} of {totalPages} ({res.total} total)</span>
          <div className="flex gap-2">
            <button type="button" disabled={filters.page <= 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })} className="px-3 py-1.5 rounded-lg border bg-white disabled:opacity-50 font-bold">Prev</button>
            <button type="button" disabled={filters.page >= totalPages} onClick={() => setFilters({ ...filters, page: filters.page + 1 })} className="px-3 py-1.5 rounded-lg border bg-white disabled:opacity-50 font-bold">Next</button>
          </div>
        </div>
      )}

      {/* View Invoice Modal */}
      {viewInv && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-5xl w-full p-5 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div className="font-extrabold text-sm">{viewInv.invoiceNo} ({viewInv.invoiceStatus})</div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {['A4', 'COMPACT', 'THERMAL_80', 'THERMAL_58'].map((l) => (
                  <button key={l} type="button" onClick={() => setViewLayout(l)} className={`px-2.5 py-1 rounded-lg font-bold ${viewLayout === l ? 'bg-[#101827] text-white' : 'bg-[#F7F8FA]'}`}>
                    {l.replace('THERMAL_', '')}
                  </button>
                ))}
                {viewLayout === 'A4' && (
                  <>
                    <select value={viewOrientation} onChange={(e) => setViewOrientation(e.target.value)} className="h-7 px-2 rounded-lg border border-slate-300 bg-white font-bold">
                      <option value="LANDSCAPE">Landscape</option>
                      <option value="PORTRAIT">Portrait</option>
                    </select>
                    <select value={viewCopyType} onChange={(e) => setViewCopyType(e.target.value)} className="h-7 px-2 rounded-lg border border-slate-300 bg-white font-bold">
                      <option value="ORIGINAL">Original</option>
                      <option value="DUPLICATE">Duplicate</option>
                      <option value="TRIPLICATE">Triplicate</option>
                      <option value="EXTRA">Extra Copy</option>
                    </select>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/invoices/${viewInv.id}/pdf?layout=${viewLayout}&orientation=${viewOrientation}&copyType=${viewCopyType}`, `${viewInv.invoiceNo}-${viewLayout.toLowerCase()}.pdf`)}
                  className="px-3 py-1.5 rounded-lg bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF
                </button>
                <button type="button" onClick={() => setViewInv(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
              </div>
            </div>
            <QuickBillingPreview
              business={viewInv.supplierSnapshotJson}
              settings={viewInv.supplierSnapshotJson?.bankDetails}
              layout={viewLayout}
              orientation={viewOrientation}
              copyType={viewCopyType}
              invoiceNo={viewInv.invoiceNo}
              invoiceDate={viewInv.invoiceDate?.slice(0, 10)}
              dueDate={viewInv.dueDate?.slice(0, 10)}
              invoiceType={viewInv.invoiceType}
              invoiceStatus={viewInv.invoiceStatus}
              placeOfSupply={viewInv.placeOfSupply}
              placeOfSupplyCode={viewInv.placeOfSupplyCode}
              reverseCharge={viewInv.reverseCharge}
              transportMode={viewInv.transportMode}
              vehicleNo={viewInv.vehicleNo}
              supplyDate={viewInv.supplyDate?.slice(0, 10)}
              customer={viewInv.customerSnapshotJson}
              consignee={viewInv.consigneeSnapshotJson}
              calc={{
                isIntraState: viewInv.isIntraState,
                zeroTaxDoc: viewInv.invoiceType === 'BILL_OF_SUPPLY',
                items: (viewInv.items || []).map((it) => ({ ...it, itemDisc: Number(it.discountAmount || 0) })),
                totalQuantity: (viewInv.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0),
                subtotalGross: Number(viewInv.subtotalGross),
                itemDiscountTotal: Number(viewInv.itemDiscountTotal),
                invoiceDiscountAmount: Number(viewInv.invoiceDiscountAmount),
                totalDiscount: Number(viewInv.totalDiscount),
                taxableTotal: Number(viewInv.taxableTotal),
                cgstTotal: Number(viewInv.cgstTotal),
                sgstTotal: Number(viewInv.sgstTotal),
                igstTotal: Number(viewInv.igstTotal),
                taxTotal: Number(viewInv.taxTotal),
                freightCharge: Number(viewInv.freightCharge || 0),
                insuranceCharge: Number(viewInv.insuranceCharge || 0),
                packingForwardingCharge: Number(viewInv.packingForwardingCharge || 0),
                otherCharges: Number(viewInv.otherCharges || 0),
                additionalChargesTaxRate: Number(viewInv.additionalChargesTaxRate || 0),
                additionalChargesTaxTotal: Number(viewInv.additionalChargesTaxTotal || 0),
                otherChargesTotal: Number(viewInv.otherChargesTotal),
                roundOff: Number(viewInv.roundOff),
                grandTotal: Number(viewInv.grandTotal),
                paidAmount: Number(viewInv.paidAmount),
                balanceDue: Number(viewInv.balanceDue)
              }}
              paymentMethod={viewInv.paymentMethod}
              paymentTerms={viewInv.paymentTerms}
              termsAndConditions={viewInv.termsAndConditions}
              customerNotes={viewInv.customerNotes}
            />
          </div>
        </div>
      )}

      {/* Invoice Audit History Modal */}
      {historyData && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-3 text-xs max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-extrabold text-sm">Audit History — {historyData.invoice?.invoiceNo}</h3>
              <button type="button" onClick={() => setHistoryData(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-2">
              {(historyData.logs || []).length === 0 ? (
                <div className="text-[#64748B] py-4 text-center">No activity logs recorded.</div>
              ) : (
                historyData.logs.map((l) => (
                  <div key={l.id} className="p-2.5 rounded-xl bg-[#F7F8FA] border border-slate-200 flex justify-between gap-3">
                    <div>
                      <div className="font-bold text-[#101827]">{l.action}</div>
                      <div className="text-[11px] text-[#475569]">By {l.actorName || 'User'}</div>
                      {(l.summary || l.detailsJson?.reason) && <div className="text-[11px] text-[#101827] mt-0.5">{l.summary || `Reason: ${l.detailsJson?.reason}`}</div>}
                    </div>
                    <div className="text-[10px] text-[#64748B] whitespace-nowrap">{new Date(l.createdAt).toLocaleString()}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {payInv && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitPayment} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs">
            <div className="flex justify-between items-center">
              <h3 className="font-extrabold text-sm">Record Payment — {payInv.invoiceNo}</h3>
              <button type="button" onClick={() => setPayInv(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="text-[#64748B]">Balance Due: <strong>₹{fmt(payInv.balanceDue)}</strong></div>
            <input type="number" step="0.01" required max={Number(payInv.balanceDue)} min="0.01" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} placeholder="Amount Received" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
              {['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'OTHER'].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <input value={payForm.referenceNo} onChange={(e) => setPayForm({ ...payForm, referenceNo: e.target.value })} placeholder="UTR / Ref No (optional)" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            <button type="submit" className="w-full h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold inline-flex items-center justify-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> Save Payment
            </button>
          </form>
        </div>
      )}

      {/* Cancel Invoice Modal */}
      {cancelInv && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitCancel} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs">
            <div className="flex justify-between items-center">
              <h3 className="font-extrabold text-sm text-rose-700">Cancel Invoice {cancelInv.invoiceNo}</h3>
              <button type="button" onClick={() => setCancelInv(null)}><X className="w-4 h-4" /></button>
            </div>
            <p className="text-[#64748B]">The invoice record, stored PDF, and sequential number <strong>{cancelInv.invoiceNo}</strong> will be preserved for audit compliance with a visible CANCELLED watermark.</p>
            <textarea required minLength={3} rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Mandatory cancellation reason..." className="w-full p-2.5 rounded-xl border border-slate-300" />
            <button type="submit" className="w-full h-10 rounded-xl bg-rose-600 text-white font-extrabold">Confirm Cancellation</button>
          </form>
        </div>
      )}

      {shareInv && (
        <QuickBillingShareModal businessId={activeBusinessId} invoice={shareInv} onClose={() => setShareInv(null)} />
      )}
    </QuickBillingLayout>
  );
}
