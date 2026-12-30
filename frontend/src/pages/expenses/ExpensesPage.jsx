import React, { useEffect, useState } from 'react';
import {
  Building2, Check, CheckCircle2, Download, Edit3, FileSpreadsheet, FileText,
  Plus, Receipt, Search, Settings, Trash2, Upload, Warehouse, X, XCircle
} from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api, API_BASE_URL } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

const makeKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `exp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'CARD', label: 'Card' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'OTHER', label: 'Other' }
];

const STATUS_BADGE = {
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PENDING_APPROVAL: 'bg-amber-50 text-amber-700 border-amber-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-300'
};

export default function ExpensesPage() {
  const { user, company, branches, hasPermission, hydrateMe } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;

  const canCreate = isOwner || hasPermission?.('expenses.create');
  const canEdit = isOwner || hasPermission?.('expenses.edit') || hasPermission?.('expenses.approve');
  const canApprove = isOwner || hasPermission?.('expenses.approve');
  const canCancel = isOwner || hasPermission?.('expenses.cancel');
  const canExport = isOwner || hasPermission?.('expenses.export') || hasPermission?.('reports.export');

  const [data, setData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filters
  const [dateRange, setDateRange] = useState('THIS_MONTH');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [branchId, setBranchId] = useState('ALL');
  const [locationType, setLocationType] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [addedByFilter, setAddedByFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Add / Edit Modals
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm] = useState({
    branchId: '',
    title: '',
    category: 'Snacks & Refreshments',
    amount: '',
    method: 'CASH',
    expenseDate: new Date().toISOString().slice(0, 10),
    vendorName: '',
    description: '',
    remarks: ''
  });
  const [attachmentFile, setAttachmentFile] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState(makeKey);
  const [saving, setSaving] = useState(false);

  // Cancel modal
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  // Owner Category & Threshold Settings modal
  const [catOpen, setCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [thresholdVal, setThresholdVal] = useState(
    company?.expenseApprovalThreshold != null ? String(Number(company.expenseApprovalThreshold)) : ''
  );

  const activeParams = () => ({
    dateRange,
    ...(dateRange === 'CUSTOM' && startDate && endDate ? { startDate, endDate } : {}),
    ...(isOwner && branchId !== 'ALL' ? { branchId } : {}),
    ...(isOwner && locationType !== 'ALL' ? { locationType } : {}),
    ...(categoryFilter !== 'ALL' ? { category: categoryFilter } : {}),
    ...(methodFilter !== 'ALL' ? { method: methodFilter } : {}),
    ...(addedByFilter !== 'ALL' ? { createdByUid: addedByFilter } : {}),
    ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
    ...(search.trim() ? { search: search.trim() } : {})
  });

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [expRes, catRes] = await Promise.all([
        api.get('/expenses', { params: activeParams() }),
        api.get('/expenses/categories')
      ]);
      setData(expRes.data);
      setCategories(catRes.data || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load expenses');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [dateRange, branchId, locationType, categoryFilter, methodFilter, addedByFilter, statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const openCreateModal = () => {
    setError('');
    setEditTarget(null);
    setAttachmentFile(null);
    setIdempotencyKey(makeKey());
    const activeCats = categories.filter((c) => c.isActive);
    setForm({
      branchId: isOwner ? (branches[0]?.id || '') : (user?.assignedBranchId || ''),
      title: '',
      category: activeCats[0]?.name || 'Snacks & Refreshments',
      amount: '',
      method: 'CASH',
      expenseDate: new Date().toISOString().slice(0, 10),
      vendorName: '',
      description: '',
      remarks: ''
    });
    setModalOpen(true);
  };

  const openEditModal = (exp) => {
    setError('');
    setEditTarget(exp);
    setForm({
      branchId: exp.branchId,
      title: exp.title || exp.category,
      category: exp.category,
      amount: String(Number(exp.amount)),
      method: exp.method,
      expenseDate: new Date(exp.expenseDate).toISOString().slice(0, 10),
      vendorName: exp.vendorName || '',
      description: exp.description || '',
      remarks: exp.remarks || ''
    });
    setModalOpen(true);
  };

  const handleSaveExpense = async (e) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      if (editTarget) {
        await api.patch(`/expenses/${editTarget.id}`, {
          title: form.title,
          category: form.category,
          amount: Number(form.amount),
          method: form.method,
          expenseDate: form.expenseDate,
          vendorName: form.vendorName,
          description: form.description,
          remarks: form.remarks
        });
        setNotice(`Expense ${editTarget.expenseNo || ''} updated with audit log.`);
      } else {
        const fd = new FormData();
        if (isOwner && form.branchId) fd.append('branchId', form.branchId);
        fd.append('title', form.title);
        fd.append('category', form.category);
        fd.append('amount', String(Number(form.amount)));
        fd.append('method', form.method);
        if (form.expenseDate) fd.append('expenseDate', form.expenseDate);
        if (form.vendorName) fd.append('vendorName', form.vendorName);
        if (form.description) fd.append('description', form.description);
        if (form.remarks) fd.append('remarks', form.remarks);
        fd.append('idempotencyKey', idempotencyKey);
        if (attachmentFile) fd.append('attachment', attachmentFile);

        const res = await api.post('/expenses', fd, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        setNotice(
          res.data?.expense?.status === 'PENDING_APPROVAL'
            ? `Expense ${res.data.expense.expenseNo} submitted for approval (exceeds threshold).`
            : `Expense ${res.data?.expense?.expenseNo} recorded & posted to accounting ledger.`
        );
      }
      setModalOpen(false);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to save expense');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (exp, action) => {
    setError('');
    setNotice('');
    try {
      await api.post(`/expenses/${exp.id}/approve`, { action });
      setNotice(`Expense ${exp.expenseNo || ''} ${action === 'APPROVE' ? 'approved & posted' : 'rejected'}.`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Approval action failed');
    }
  };

  const handleCancelExpense = async (e) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await api.post(`/expenses/${cancelTarget.id}/cancel`, { reason: cancelReason });
      setNotice(`Expense ${cancelTarget.expenseNo || ''} cancelled & ledger reversed.`);
      setCancelTarget(null);
      setCancelReason('');
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Cancellation failed');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async (fmtType) => {
    try {
      const res = await api.get(`/expenses/export/${fmtType}`, {
        params: activeParams(),
        responseType: 'blob'
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `billmaster-expenses.${fmtType === 'excel' ? 'xlsx' : fmtType}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Export failed');
    }
  };

  const handleAddCategory = async (e) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await api.post('/expenses/categories', { name: newCatName.trim() });
      setNewCatName('');
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to add category');
    }
  };

  const handleToggleCategory = async (cat) => {
    try {
      await api.patch(`/expenses/categories/${cat.id}`, { isActive: !cat.isActive });
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to toggle category');
    }
  };

  const handleSaveThreshold = async () => {
    try {
      await api.patch('/company', {
        expenseApprovalThreshold: thresholdVal === '' ? null : Number(thresholdVal)
      });
      await hydrateMe();
      setNotice('Expense approval threshold updated.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to save threshold');
    }
  };

  const summary = data?.summary || {};
  const expenses = data?.expenses || [];
  const baseOrigin = API_BASE_URL.replace('/api/v1', '');

  return (
    <Layout searchQuery={search} onSearchChange={setSearch}>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Operating Expenses"
          title={isOwner ? 'Company, Branch & Warehouse Expenses' : `${user?.assignedBranch?.name || 'Branch'} Daily Expenses`}
          subtitle="Track daily operational expenses, receipts, approval thresholds, and double-entry ledger postings cleanly by location."
          actions={
            <>
              {isOwner && (
                <button onClick={() => setCatOpen(true)} className="erp-btn-secondary">
                  <Settings className="w-4 h-4 text-[#12B8A6]" /> Categories &amp; Approval Limit
                </button>
              )}
              {canExport && (
                <>
                  <button onClick={() => handleExport('excel')} className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4" /> Excel
                  </button>
                  <button onClick={() => handleExport('pdf')} className="erp-btn-navy">
                    <FileText className="w-4 h-4" /> PDF
                  </button>
                  <button onClick={() => handleExport('csv')} className="erp-btn-secondary">
                    <Download className="w-4 h-4" /> CSV
                  </button>
                </>
              )}
              {canCreate && (
                <button onClick={openCreateModal} className="erp-btn-primary">
                  <Plus className="w-4 h-4" /> Add Expense
                </button>
              )}
            </>
          }
        />

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 text-xs">
          <StatCard accent="navy" label="Today's Total" value={`₹${Number(summary.todayTotal || 0).toLocaleString('en-IN')}`} />
          <StatCard accent="navy" label="This Week" value={`₹${Number(summary.weekTotal || 0).toLocaleString('en-IN')}`} />
          <StatCard accent="gold" label="This Month" value={`₹${Number(summary.monthTotal || 0).toLocaleString('en-IN')}`} />
          <StatCard accent="teal" label="Filtered Approved" value={`₹${Number(summary.totalExpenses || 0).toLocaleString('en-IN')}`} />
          {isOwner ? (
            <>
              <StatCard accent="navy" label="Regular Branches" value={`₹${Number(summary.regularBranchesTotal || 0).toLocaleString('en-IN')}`} />
              <StatCard accent="teal" label="Warehouses Total" value={`₹${Number(summary.warehousesTotal || 0).toLocaleString('en-IN')}`} />
            </>
          ) : (
            <>
              <StatCard accent="gold" danger={(summary.pendingApprovalCount || 0) > 0} label="Pending Approval" value={summary.pendingApprovalCount || 0} />
              <StatCard accent="navy" label="Entries Matched" value={summary.recordCount || 0} />
            </>
          )}
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" />{notice}</div>}

        {/* Breakdown Row: Categories, Methods & Owner Branch/Warehouse Comparison */}
        {!loading && data && (
          <div className={`grid gap-4 text-xs ${isOwner ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
            <div className="erp-card p-4 space-y-2.5">
              <h2 className="font-display font-bold text-sm">Category-wise Expenses</h2>
              {(data.categoryBreakdown || []).length === 0 ? (
                <p className="text-[#64748B]">No approved expenses in selected range.</p>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {data.categoryBreakdown.map((c) => (
                    <div key={c.category} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                      <span>{c.category} <span className="text-[#64748B]">({c.count})</span></span>
                      <span className="font-mono font-semibold">₹{c.amount.toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="erp-card p-4 space-y-2.5">
              <h2 className="font-display font-bold text-sm">Payment-Method-wise Expenses</h2>
              {(data.methodBreakdown || []).length === 0 ? (
                <p className="text-[#64748B]">No approved expenses in selected range.</p>
              ) : (
                <div className="space-y-1.5">
                  {data.methodBreakdown.map((m) => (
                    <div key={m.method} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                      <span>{m.method} <span className="text-[#64748B]">({m.count})</span></span>
                      <span className="font-mono font-semibold">₹{m.amount.toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {isOwner && (
              <div className="erp-card p-4 space-y-2.5">
                <h2 className="font-display font-bold text-sm">Branch &amp; Warehouse Comparison</h2>
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {(data.branchComparison || []).map((b) => (
                    <div key={b.branchId} className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {b.branchType === 'WAREHOUSE' ? <Warehouse className="w-3.5 h-3.5 text-[#12B8A6] shrink-0" /> : <Building2 className="w-3.5 h-3.5 text-[#D6B46A] shrink-0" />}
                        <span className="truncate">{b.name}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${b.branchType === 'WAREHOUSE' ? 'bg-indigo-50 text-indigo-700' : 'bg-blue-50 text-[#12B8A6]'}`}>
                          {b.branchType}
                        </span>
                      </div>
                      <span className="font-mono font-semibold shrink-0">₹{b.totalAmount.toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Filter Bar */}
        <form onSubmit={(e) => { e.preventDefault(); loadAll(); }} className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-wrap gap-2 items-center text-xs">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ID, title, vendor, staff UID..." className="w-full h-9 pl-8 pr-3 rounded-xl border bg-[#F7F8FA] outline-none" />
          </div>
          <select value={dateRange} onChange={(e) => setDateRange(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
            <option value="TODAY">Today</option>
            <option value="YESTERDAY">Yesterday</option>
            <option value="THIS_WEEK">This Week</option>
            <option value="THIS_MONTH">This Month</option>
            <option value="ALL">All Time</option>
            <option value="CUSTOM">Custom Range</option>
          </select>
          {dateRange === 'CUSTOM' && (
            <>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-9 px-2 rounded-xl border bg-[#F7F8FA]" />
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-9 px-2 rounded-xl border bg-[#F7F8FA]" />
            </>
          )}
          {isOwner && (
            <>
              <select value={locationType} onChange={(e) => setLocationType(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
                <option value="ALL">All Locations</option>
                <option value="REGULAR">Regular Branches Only</option>
                <option value="WAREHOUSE">Warehouses Only</option>
              </select>
              <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
                <option value="ALL">All Branches/WH</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.branchType})</option>)}
              </select>
            </>
          )}
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
            <option value="ALL">All Categories</option>
            {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>
          <select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
            <option value="ALL">All Methods</option>
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
          <select value={addedByFilter} onChange={(e) => setAddedByFilter(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
            <option value="ALL">All Staff</option>
            {(data?.addedByUids || []).map((uid) => <option key={uid} value={uid}>{uid}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
            <option value="ALL">All Status</option>
            <option value="APPROVED">Approved</option>
            <option value="PENDING_APPROVAL">Pending Approval</option>
            <option value="REJECTED">Rejected</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          <button type="submit" className="px-3.5 h-9 rounded-xl bg-slate-900 text-white font-semibold">Apply</button>
        </form>

        {/* Expense Ledger Table */}
        {loading ? (
          <div className="h-56 rounded-2xl bg-white border animate-pulse" />
        ) : expenses.length === 0 ? (
          <EmptyState icon={<Receipt className="w-6 h-6" />} title="No Expenses Recorded" description="Add a daily operational expense to post it cleanly to the branch ledger." />
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                <tr>
                  <th className="p-3 text-left">Expense ID</th>
                  <th className="p-3 text-left">Date</th>
                  <th className="p-3 text-left">Location</th>
                  <th className="p-3 text-left">Title &amp; Notes</th>
                  <th className="p-3 text-left">Category</th>
                  <th className="p-3 text-right">Amount</th>
                  <th className="p-3 text-left">Method</th>
                  <th className="p-3 text-left">Added By</th>
                  <th className="p-3 text-center">Receipt</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {expenses.map((exp) => {
                  const isWh = (exp.branch?.branchType || exp.locationType) === 'WAREHOUSE';
                  return (
                    <tr key={exp.id} className="hover:bg-slate-50/50">
                      <td className="p-3 font-mono font-bold text-[#12B8A6]">{exp.expenseNo || exp.id.slice(0, 8)}</td>
                      <td className="p-3">{new Date(exp.expenseDate).toLocaleDateString()}</td>
                      <td className="p-3">
                        <div className="font-semibold">{exp.branch?.name}</div>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${isWh ? 'bg-indigo-50 text-indigo-700' : 'bg-blue-50 text-[#12B8A6]'}`}>
                          {isWh ? 'WAREHOUSE' : 'BRANCH'}
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold">{exp.title || exp.category}</div>
                        <div className="text-[11px] text-slate-500">
                          {[exp.vendorName ? `Vendor: ${exp.vendorName}` : '', exp.description || exp.remarks].filter(Boolean).join(' • ') || '—'}
                        </div>
                      </td>
                      <td className="p-3">{exp.category}</td>
                      <td className="p-3 text-right font-mono font-bold">₹{Number(exp.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                      <td className="p-3">{exp.method}</td>
                      <td className="p-3 font-mono">{exp.createdByUid}</td>
                      <td className="p-3 text-center">
                        {exp.attachmentUrl ? (
                          <a href={`${baseOrigin}${exp.attachmentUrl}`} target="_blank" rel="noreferrer" className="text-[#12B8A6] font-semibold underline">
                            View
                          </a>
                        ) : '—'}
                      </td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${STATUS_BADGE[exp.status] || 'bg-slate-100'}`}>
                          {exp.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="flex justify-end gap-1">
                          {exp.status === 'PENDING_APPROVAL' && canApprove && (
                            <>
                              <button onClick={() => handleApprove(exp, 'APPROVE')} title="Approve Expense" className="p-1.5 rounded-lg bg-emerald-600 text-white">
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => handleApprove(exp, 'REJECT')} title="Reject Expense" className="p-1.5 rounded-lg bg-rose-600 text-white">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {exp.status !== 'CANCELLED' && canEdit && (
                            <button onClick={() => openEditModal(exp)} title="Edit Expense" className="p-1.5 rounded-lg border hover:bg-slate-50">
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {exp.status !== 'CANCELLED' && canCancel && (
                            <button onClick={() => { setCancelReason(''); setCancelTarget(exp); }} title="Cancel Expense" className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600">
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Expense Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border p-6 space-y-4 my-8 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">{editTarget ? `Edit Expense ${editTarget.expenseNo || ''}` : 'Record Daily Expense'}</h2>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveExpense} className="space-y-3">
              {!editTarget && isOwner && (
                <div>
                  <label className="block font-semibold mb-1">Branch / Warehouse *</label>
                  <select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]">
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.branchType})</option>)}
                  </select>
                </div>
              )}
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Expense Title *</label>
                  <input required placeholder="e.g. Tea & Snacks for staff" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Category *</label>
                  <select required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]">
                    {categories.filter((c) => c.isActive).map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Amount (₹) *</label>
                  <input required type="number" step="0.01" min="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA] font-bold" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Payment Method *</label>
                  <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]">
                    {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Expense Date *</label>
                  <input required type="date" value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]" />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Paid To / Vendor Name</label>
                  <input value={form.vendorName} onChange={(e) => setForm({ ...form, vendorName: e.target.value })} placeholder="Optional" className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]" />
                </div>
                {!editTarget && (
                  <div>
                    <label className="block font-semibold mb-1">Bill / Receipt Attachment</label>
                    <label className="h-10 px-3 rounded-xl border bg-[#F7F8FA] flex items-center gap-2 cursor-pointer truncate">
                      <Upload className="w-3.5 h-3.5 text-[#12B8A6] shrink-0" />
                      <span className="truncate">{attachmentFile ? attachmentFile.name : 'Upload Receipt (Opt.)'}</span>
                      <input type="file" accept="image/*,.pdf" onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)} className="hidden" />
                    </label>
                  </div>
                )}
              </div>
              <div>
                <label className="block font-semibold mb-1">Description / Remarks</label>
                <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Additional notes..." className="w-full p-2.5 rounded-xl border bg-[#F7F8FA]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button disabled={saving} type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold disabled:opacity-60">
                  {saving ? 'Saving...' : editTarget ? 'Save Changes' : 'Submit Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Expense Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleCancelExpense} className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border p-6 space-y-4 text-xs">
            <h2 className="text-base font-bold text-rose-700">Cancel Expense {cancelTarget.expenseNo}?</h2>
            <p className="text-slate-500">This preserves audit history and automatically posts an accounting reversal voucher.</p>
            <textarea required rows={3} placeholder="Reason for cancelling this expense..." value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className="w-full p-3 rounded-xl border bg-[#F7F8FA]" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCancelTarget(null)} className="px-4 py-2 rounded-xl border">Keep</button>
              <button disabled={saving} type="submit" className="px-4 py-2 rounded-xl bg-rose-600 text-white font-semibold inline-flex items-center gap-1">
                <Trash2 className="w-3.5 h-3.5" /> Confirm Cancellation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Owner Categories & Approval Threshold Modal */}
      {catOpen && isOwner && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border p-6 space-y-4 my-8 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Expense Categories &amp; Approval Threshold</h2>
              <button onClick={() => setCatOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-3 rounded-xl bg-[#F7F8FA] border space-y-2">
              <label className="font-semibold block">Default Auto-Approval Limit for Staff (₹, blank = unlimited)</label>
              <div className="flex gap-2">
                <input type="number" min="0" placeholder="e.g. 2000" value={thresholdVal} onChange={(e) => setThresholdVal(e.target.value)} className="flex-1 h-9 px-3 rounded-lg border bg-white" />
                <button type="button" onClick={handleSaveThreshold} className="px-4 h-9 rounded-lg bg-[#12B8A6] text-white font-semibold">Save Limit</button>
              </div>
              <p className="text-[11px] text-slate-500">Expenses above this amount submitted by staff without approve permission enter Pending Approval.</p>
            </div>
            <form onSubmit={handleAddCategory} className="flex gap-2">
              <input required placeholder="New custom category name..." value={newCatName} onChange={(e) => setNewCatName(e.target.value)} className="flex-1 h-9 px-3 rounded-lg border bg-[#F7F8FA]" />
              <button type="submit" className="px-4 h-9 rounded-lg bg-slate-900 text-white font-semibold">Add Category</button>
            </form>
            <div className="max-h-56 overflow-y-auto divide-y border rounded-xl">
              {categories.map((c) => (
                <div key={c.id} className="p-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-semibold">{c.name}</span>
                    {c.isDefault && <span className="ml-2 text-[10px] text-slate-400">(Default)</span>}
                  </div>
                  <button onClick={() => handleToggleCategory(c)} className={`px-2.5 py-1 rounded-lg font-semibold ${c.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {c.isActive ? 'Active' : 'Inactive'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}

function Kpi({ label, value, accent = 'text-slate-900 dark:text-white' }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
      <p className="text-[11px] text-slate-500 font-medium">{label}</p>
      <p className={`text-lg font-bold mt-1 ${accent}`}>{value}</p>
    </div>
  );
}
