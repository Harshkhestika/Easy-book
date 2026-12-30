import React, { useEffect, useMemo, useState } from 'react';
import { Building2, Plus, RotateCcw, Search, ShoppingBag, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatBaseConversionPreview, getConversionFactor, getDefaultUnitForMode, getProductUnitOptions } from '../../utils/unitOptions.js';

const STATES = [
  { code: '08', name: 'Rajasthan' },
  { code: '07', name: 'Delhi' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '24', name: 'Gujarat' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '06', name: 'Haryana' },
  { code: '19', name: 'West Bengal' }
];

const PAYMENT_METHODS = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'CREDIT'];

const STATUS_BADGES = {
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PARTIALLY_PAID: 'bg-amber-50 text-amber-700 border-amber-200',
  CONFIRMED: 'bg-rose-50 text-rose-700 border-rose-200',
  RETURNED: 'bg-slate-100 text-slate-600 border-slate-300',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-300'
};

const makeIdempotencyKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `pur-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function PurchasesPage() {
  const { user, branches, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;
  const canCreate = isOwner || ((isWarehouse || hasPermission?.('inventory.manual_adjust_add')) && hasPermission?.('purchase.create'));
  const canReturn = isOwner || hasPermission?.('purchase.return');

  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [branchId, setBranchId] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Record purchase modal state
  const [openCreate, setOpenCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(makeIdempotencyKey);
  const [formBranchId, setFormBranchId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [supplierContact, setSupplierContact] = useState('');
  const [supplierGstin, setSupplierGstin] = useState('');
  const [supplierStateCode, setSupplierStateCode] = useState('08');
  const [supplierInvNo, setSupplierInvNo] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('BANK_TRANSFER');
  const [paidAmount, setPaidAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [items, setItems] = useState([]);

  // Debit note / purchase return modal state
  const [debitTarget, setDebitTarget] = useState(null);
  const [debitReason, setDebitReason] = useState('');
  const [debitItems, setDebitItems] = useState([]);
  const [debitSubmitting, setDebitSubmitting] = useState(false);

  const loadMeta = async () => {
    try {
      const [sRes, pRes] = await Promise.all([
        api.get('/purchases/suppliers'),
        api.get('/products')
      ]);
      setSuppliers(sRes.data);
      setProducts(pRes.data);
    } catch {
      // handled on action if needed
    }
  };

  const loadPurchases = async (query = search) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/purchases', {
        params: {
          search: query,
          status: statusFilter,
          ...(isOwner && branchId !== 'ALL' ? { branchId } : {})
        }
      });
      setPurchases(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load purchases');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMeta();
  }, []);

  useEffect(() => {
    loadPurchases();
  }, [statusFilter, branchId]); // eslint-disable-line react-hooks/exhaustive-deps

  const defaultBranchId = user?.assignedBranchId || branches[0]?.id || '';

  const openCreateModal = () => {
    setError('');
    setIdempotencyKey(makeIdempotencyKey());
    setFormBranchId(defaultBranchId);
    setSupplierId('');
    setSupplierName('');
    setSupplierContact('');
    setSupplierGstin('');
    const branchObj = branches.find((b) => b.id === defaultBranchId) || user?.assignedBranch;
    setSupplierStateCode(branchObj?.stateCode || '08');
    setSupplierInvNo('');
    setPurchaseDate(todayIso());
    setDueDate('');
    setPaymentMethod('BANK_TRANSFER');
    setPaidAmount('');
    setRemarks('');
    if (products[0]) {
      setItems([
        {
          productId: products[0].id,
          quantity: 1,
          unitSymbol: getDefaultUnitForMode(products[0], 'PURCHASE'),
          rate: Number((Number(products[0].purchasePrice || products[0].sellingPrice || 0) * getConversionFactor(products[0], getDefaultUnitForMode(products[0], 'PURCHASE'))).toFixed(2)),
          discount: 0,
          gstRate: Number(products[0].gstRate || 0)
        }
      ]);
    } else {
      setItems([]);
    }
    setOpenCreate(true);
  };

  const handleSelectSupplier = (id) => {
    setSupplierId(id);
    const s = suppliers.find((item) => item.id === id);
    if (s) {
      setSupplierName(s.name);
      setSupplierContact(s.mobile || '');
      setSupplierGstin(s.gstin || '');
      setSupplierStateCode(s.stateCode || '08');
    } else {
      setSupplierName('');
      setSupplierContact('');
      setSupplierGstin('');
    }
  };

  const updateItem = (idx, patch) => {
    setItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.productId) {
          const prod = products.find((p) => p.id === patch.productId);
          if (prod) {
            const defU = getDefaultUnitForMode(prod, 'PURCHASE');
            const fac = getConversionFactor(prod, defU);
            next.unitSymbol = defU;
            next.rate = Number((Number(prod.purchasePrice || prod.sellingPrice || 0) * fac).toFixed(2));
            next.gstRate = Number(prod.gstRate || 0);
          }
        }
        if (patch.unitSymbol !== undefined && !patch.productId) {
          const prod = products.find((p) => p.id === next.productId);
          if (prod) {
            const fac = getConversionFactor(prod, patch.unitSymbol);
            next.rate = Number((Number(prod.purchasePrice || prod.sellingPrice || 0) * fac).toFixed(2));
          }
        }
        return next;
      })
    );
  };

  const addItemRow = () => {
    if (!products[0]) return;
    setItems((prev) => [
      ...prev,
      {
        productId: products[0].id,
        quantity: 1,
        rate: Number(products[0].purchasePrice || products[0].sellingPrice || 0),
        discount: 0,
        gstRate: Number(products[0].gstRate || 0)
      }
    ]);
  };

  const activeFormBranch = branches.find((b) => b.id === formBranchId) || user?.assignedBranch || branches[0];
  const isIntraState = (activeFormBranch?.stateCode || '08') === supplierStateCode;

  const computedSummary = useMemo(() => {
    let taxableTotal = 0;
    let taxTotal = 0;
    items.forEach((row) => {
      const qty = Number(row.quantity || 0);
      const rate = Number(row.rate || 0);
      const disc = Number(row.discount || 0);
      const gstRate = Number(row.gstRate || 0);
      const taxable = Math.max(0, qty * rate - disc);
      const tax = taxable * (gstRate / 100);
      taxableTotal += taxable;
      taxTotal += tax;
    });
    const rawTotal = taxableTotal + taxTotal;
    const grandTotal = Math.round(rawTotal);
    const roundOff = grandTotal - rawTotal;
    const cgst = isIntraState ? taxTotal / 2 : 0;
    const sgst = isIntraState ? taxTotal / 2 : 0;
    const igst = isIntraState ? 0 : taxTotal;
    return { taxableTotal, cgst, sgst, igst, roundOff, grandTotal };
  }, [items, isIntraState]);

  const handleCreatePurchase = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!items.length) {
      setError('Add at least one product line item.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        ...(isOwner && formBranchId ? { branchId: formBranchId } : {}),
        ...(supplierId ? { supplierId } : { supplierName, supplierContact, supplierGstin, supplierStateCode }),
        supplierInvNo,
        purchaseDate: new Date(`${purchaseDate}T00:00:00.000Z`).toISOString(),
        ...(dueDate ? { dueDate: new Date(`${dueDate}T00:00:00.000Z`).toISOString() } : {}),
        paymentMethod,
        ...(paidAmount !== '' ? { paidAmount: Number(paidAmount) } : {}),
        remarks,
        idempotencyKey,
        items: items.map((row) => ({
          productId: row.productId,
          quantity: Number(row.quantity),
          unitSymbol: row.unitSymbol || undefined,
          rate: Number(row.rate),
          discount: Number(row.discount || 0),
          gstRate: Number(row.gstRate || 0)
        }))
      };

      const { data } = await api.post('/purchases', payload);
      setOpenCreate(false);
      setNotice(
        `Purchase ${data.purchase.supplierInvNo} recorded (₹${Number(data.purchase.grandTotal).toLocaleString('en-IN')}). Stock & Input GST voucher posted.`
      );
      loadPurchases();
      loadMeta();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to record purchase');
    } finally {
      setSubmitting(false);
    }
  };

  const openDebitNoteModal = (purchase) => {
    setError('');
    setDebitTarget(purchase);
    setDebitReason('');
    setDebitItems(
      (purchase.items || []).map((it) => ({
        productId: it.productId,
        name: it.product?.name || it.productId,
        sku: it.product?.sku || '',
        maxQty: Number(it.quantity),
        quantity: Number(it.quantity)
      }))
    );
  };

  const handleIssueDebitNote = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setDebitSubmitting(true);
    try {
      const selectedItems = debitItems
        .filter((it) => Number(it.quantity) > 0)
        .map((it) => ({ productId: it.productId, quantity: Number(it.quantity) }));
      const { data } = await api.post(`/purchases/${debitTarget.id}/debit-note`, {
        reason: debitReason,
        ...(selectedItems.length ? { items: selectedItems } : {})
      });
      setDebitTarget(null);
      setNotice(`Debit Note ${data.debitNoteNo} (${data.voucherNo}) issued for ₹${Number(data.returnAmount).toLocaleString('en-IN')}. Stock deducted.`);
      loadPurchases();
      loadMeta();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to issue Debit Note');
    } finally {
      setDebitSubmitting(false);
    }
  };

  const totals = useMemo(() => {
    return purchases.reduce(
      (acc, p) => {
        if (p.paymentStatus !== 'RETURNED') {
          acc.totalPurchased += Number(p.grandTotal || 0);
          acc.inputGst += Number(p.cgstTotal || 0) + Number(p.sgstTotal || 0) + Number(p.igstTotal || 0);
          acc.paid += Number(p.paidAmount || 0);
          acc.due += Number(p.balanceDue || 0);
        }
        return acc;
      },
      { totalPurchased: 0, inputGst: 0, paid: 0, due: 0 }
    );
  }, [purchases]);

  return (
    <Layout searchQuery={search} onSearchChange={setSearch}>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Procurement"
          title="Purchase Bills & Input GST"
          subtitle="Record supplier bills, auto-increase weighted-average branch stock, claim Input GST, and issue Debit Notes."
          actions={
            <>
              <Link
                to={isOwner ? '/owner/suppliers' : '/employee/suppliers'}
                className="erp-btn-secondary"
              >
                <Building2 className="w-4 h-4" /> Suppliers
              </Link>
              {canCreate && (
                <button
                  onClick={openCreateModal}
                  className="erp-btn-primary"
                >
                  <Plus className="w-4 h-4" /> Record Purchase
                </button>
              )}
            </>
          }
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard accent="navy" label="Total Purchases" value={`₹${totals.totalPurchased.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`} />
          <StatCard accent="teal" label="Input GST Credit" value={`₹${totals.inputGst.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`} />
          <StatCard accent="teal" label="Paid to Suppliers" value={`₹${totals.paid.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`} />
          <StatCard accent="gold" danger={totals.due > 0} label="Payables Due" value={`₹${totals.due.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`} />
        </div>

        <form onSubmit={(e) => { e.preventDefault(); loadPurchases(search); }} className="erp-card p-3.5 flex flex-wrap gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search supplier invoice no or supplier name..."
              className="erp-input pl-9"
            />
          </div>
          {isOwner && (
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
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="erp-input w-auto"
          >
            <option value="ALL">All Statuses</option>
            <option value="PAID">Paid</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="CONFIRMED">Credit / Unpaid</option>
            <option value="RETURNED">Returned</option>
          </select>
          <button type="submit" className="erp-btn-navy">Search</button>
        </form>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs">{notice}</div>}

        {loading ? (
          <div className="h-52 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : purchases.length === 0 ? (
          <EmptyState icon={<ShoppingBag className="w-6 h-6" />} title="No Purchases Recorded" description="Record supplier bills to update branch stock and post Input GST accounting vouchers." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] dark:bg-slate-800/60 text-[#64748B] border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="erp-th">Supplier Bill</th>
                  <th className="p-3.5 text-left">Branch</th>
                  <th className="p-3.5 text-left">Supplier</th>
                  <th className="p-3.5 text-left">Items</th>
                  <th className="p-3.5 text-right">Input GST</th>
                  <th className="p-3.5 text-right">Grand Total</th>
                  <th className="p-3.5 text-right">Balance Due</th>
                  <th className="p-3.5 text-center">Status</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {purchases.map((p) => {
                  const gstAmt = Number(p.cgstTotal || 0) + Number(p.sgstTotal || 0) + Number(p.igstTotal || 0);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="p-3.5">
                        <p className="font-mono font-semibold text-[#12B8A6]">{p.supplierInvNo}</p>
                        <p className="text-[11px] text-slate-500">{new Date(p.purchaseDate).toLocaleDateString('en-IN')}</p>
                      </td>
                      <td className="p-3.5">
                        <p className="font-medium">{p.branch?.name || '—'}</p>
                        <p className="text-[11px] text-slate-400 font-mono">{p.branch?.branchCode}</p>
                      </td>
                      <td className="p-3.5">
                        <p className="font-semibold">{p.supplier?.name || p.supplierName || '—'}</p>
                        <p className="text-[11px] text-slate-500 font-mono">{p.supplier?.gstin || 'No GSTIN'}</p>
                      </td>
                      <td className="p-3.5 text-slate-600 dark:text-slate-300">
                        {p.items?.length || 0} line{p.items?.length === 1 ? '' : 's'}
                        <p className="text-[11px] text-slate-400 truncate max-w-[160px]">
                          {(p.items || []).map((it) => `${it.product?.name || 'Item'} ×${Number(it.quantity)}`).join(', ')}
                        </p>
                      </td>
                      <td className="p-3.5 text-right">
                        <p className="font-medium">₹{gstAmt.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
                        <p className="text-[10px] text-slate-400">
                          {Number(p.igstTotal || 0) > 0 ? 'IGST' : 'CGST+SGST'}
                        </p>
                      </td>
                      <td className="p-3.5 text-right font-semibold">₹{Number(p.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                      <td className="p-3.5 text-right font-semibold text-amber-600">₹{Number(p.balanceDue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                      <td className="p-3.5 text-center">
                        <span className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold ${STATUS_BADGES[p.paymentStatus] || 'bg-slate-100 text-slate-600'}`}>
                          {p.paymentStatus.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="p-3.5 text-right">
                        {canReturn && p.paymentStatus !== 'RETURNED' && (
                          <button
                            onClick={() => openDebitNoteModal(p)}
                            className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Debit Note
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

      {/* Record Purchase Modal */}
      {openCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xl my-8">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold">Record Supplier Purchase</h2>
                <p className="text-xs text-slate-500">Updates branch inventory weighted-average cost and posts double-entry Input GST voucher.</p>
              </div>
              <button onClick={() => setOpenCreate(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePurchase} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {isOwner && (
                  <div>
                    <label className="block font-semibold mb-1">Receiving Branch *</label>
                    <select
                      required
                      value={formBranchId}
                      onChange={(e) => setFormBranchId(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>{b.name} ({b.branchCode})</option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block font-semibold mb-1">Supplier Invoice No *</label>
                  <input
                    required
                    value={supplierInvNo}
                    onChange={(e) => setSupplierInvNo(e.target.value)}
                    placeholder="e.g. SUP-2026-0142"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Purchase Date *</label>
                  <input
                    type="date"
                    required
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-[#F7F8FA] dark:bg-slate-800/40 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="md:col-span-2">
                  <label className="block font-semibold mb-1">Select Existing Supplier</label>
                  <select
                    value={supplierId}
                    onChange={(e) => handleSelectSupplier(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none"
                  >
                    <option value="">-- Or Enter New / One-time Supplier --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.supplierCode})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Supplier Origin State</label>
                  <select
                    disabled={Boolean(supplierId)}
                    value={supplierStateCode}
                    onChange={(e) => setSupplierStateCode(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none disabled:opacity-60"
                  >
                    {STATES.map((s) => (
                      <option key={s.code} value={s.code}>{s.name} ({s.code})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Due Date</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none"
                  />
                </div>
                {!supplierId && (
                  <>
                    <div className="md:col-span-2">
                      <label className="block font-semibold mb-1">Supplier Name *</label>
                      <input
                        required={!supplierId}
                        value={supplierName}
                        onChange={(e) => setSupplierName(e.target.value)}
                        placeholder="Vendor Firm Name"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Mobile</label>
                      <input
                        value={supplierContact}
                        onChange={(e) => setSupplierContact(e.target.value)}
                        placeholder="9876543210"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Supplier GSTIN</label>
                      <input
                        value={supplierGstin}
                        onChange={(e) => setSupplierGstin(e.target.value.toUpperCase())}
                        placeholder="08ABCDE1234F1Z5"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono outline-none"
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold">Purchase Line Items</h3>
                  <button
                    type="button"
                    onClick={addItemRow}
                    disabled={!products.length}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Item
                  </button>
                </div>

                {products.length === 0 ? (
                  <p className="text-rose-600">No active products found. Add products first before recording a purchase.</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                    <table className="w-full text-xs">
                      <thead className="bg-[#F7F8FA] dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="p-2.5 text-left">Product</th>
                          <th className="p-2.5 text-right w-20">Qty</th>
                          <th className="p-2.5 text-left w-24">Unit</th>
                          <th className="p-2.5 text-right w-28">Rate (₹)</th>
                          <th className="p-2.5 text-right w-24">Disc (₹)</th>
                          <th className="p-2.5 text-right w-20">GST %</th>
                          <th className="p-2.5 text-right w-28">Line Total</th>
                          <th className="p-2.5 w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {items.map((row, idx) => {
                          const prod = products.find((p) => p.id === row.productId);
                          const unitOpts = getProductUnitOptions(prod);
                          const selUnit = row.unitSymbol || prod?.unitSymbol || 'PCS';
                          const taxable = Math.max(0, Number(row.quantity || 0) * Number(row.rate || 0) - Number(row.discount || 0));
                          const lineTotal = taxable + taxable * (Number(row.gstRate || 0) / 100);
                          return (
                            <tr key={idx}>
                              <td className="p-2">
                                <select
                                  value={row.productId}
                                  onChange={(e) => updateItem(idx, { productId: e.target.value })}
                                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none"
                                >
                                  {products.map((p) => (
                                    <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
                                  ))}
                                </select>
                                {prod && (
                                  <div className="text-[10px] text-[#12B8A6] mt-0.5 font-mono">
                                    Stock +{formatBaseConversionPreview(prod, row.quantity, selUnit)}
                                  </div>
                                )}
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  value={row.quantity}
                                  onChange={(e) => updateItem(idx, { quantity: e.target.value })}
                                  className="w-full h-9 px-2 text-right rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none"
                                />
                              </td>
                              <td className="p-2">
                                <select
                                  value={selUnit}
                                  onChange={(e) => updateItem(idx, { unitSymbol: e.target.value })}
                                  className="w-full h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none"
                                >
                                  {unitOpts.length ? unitOpts.map((u) => <option key={u.unitSymbol} value={u.unitSymbol}>{u.unitSymbol}</option>) : <option value="PCS">PCS</option>}
                                </select>
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={row.rate}
                                  onChange={(e) => updateItem(idx, { rate: e.target.value })}
                                  className="w-full h-9 px-2 text-right rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={row.discount}
                                  onChange={(e) => updateItem(idx, { discount: e.target.value })}
                                  className="w-full h-9 px-2 text-right rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min="0"
                                  max="28"
                                  step="0.5"
                                  value={row.gstRate}
                                  onChange={(e) => updateItem(idx, { gstRate: e.target.value })}
                                  className="w-full h-9 px-2 text-right rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 outline-none"
                                />
                              </td>
                              <td className="p-2 text-right font-semibold">₹{lineTotal.toFixed(2)}</td>
                              <td className="p-2 text-center">
                                {items.length > 1 && (
                                  <button type="button" onClick={() => setItems((p) => p.filter((_, i) => i !== idx))} className="text-rose-500 hover:text-rose-700">
                                    <Trash2 className="w-4 h-4" />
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

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start pt-1">
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Payment Method</label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>{m.replace('_', ' ')}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Amount Paid Now (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={paidAmount}
                        onChange={(e) => setPaidAmount(e.target.value)}
                        placeholder={paymentMethod === 'CREDIT' ? '0' : String(computedSummary.grandTotal)}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Remarks</label>
                    <input
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Transport LR no / batch note..."
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                    />
                  </div>
                </div>

                <div className="bg-[#F7F8FA] dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Taxable Subtotal</span>
                    <span>₹{computedSummary.taxableTotal.toFixed(2)}</span>
                  </div>
                  {isIntraState ? (
                    <>
                      <div className="flex justify-between text-slate-600 dark:text-slate-300">
                        <span>Input CGST</span>
                        <span>₹{computedSummary.cgst.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600 dark:text-slate-300">
                        <span>Input SGST</span>
                        <span>₹{computedSummary.sgst.toFixed(2)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between text-slate-600 dark:text-slate-300">
                      <span>Input IGST (Inter-state)</span>
                      <span>₹{computedSummary.igst.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-500">
                    <span>Round Off</span>
                    <span>₹{computedSummary.roundOff.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold pt-2 border-t border-slate-200 dark:border-slate-700">
                    <span>Grand Total</span>
                    <span className="text-[#12B8A6]">₹{computedSummary.grandTotal.toLocaleString('en-IN')}</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setOpenCreate(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">Cancel</button>
                <button type="submit" disabled={submitting || !products.length} className="px-5 py-2 rounded-xl bg-[#12B8A6] hover:bg-[#0e9f90] text-white font-semibold disabled:opacity-60">
                  {submitting ? 'Posting Purchase...' : 'Record Purchase & Post Voucher'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issue Debit Note Modal */}
      {debitTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-lg font-bold">Issue Purchase Return / Debit Note</h2>
                <p className="text-xs text-slate-500">Bill {debitTarget.supplierInvNo} · {debitTarget.supplier?.name || debitTarget.supplierName}</p>
              </div>
              <button onClick={() => setDebitTarget(null)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleIssueDebitNote} className="space-y-4 text-xs">
              <div className="space-y-2 max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                {debitItems.map((it, idx) => (
                  <div key={it.productId} className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{it.name}</p>
                      <p className="text-[11px] text-slate-400">Purchased qty: {it.maxQty}</p>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={it.maxQty}
                      step="0.01"
                      value={it.quantity}
                      onChange={(e) =>
                        setDebitItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, quantity: e.target.value } : row))
                        )
                      }
                      className="w-24 h-9 px-2 text-right rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                    />
                  </div>
                ))}
              </div>
              <div>
                <label className="block font-semibold mb-1">Return Reason *</label>
                <textarea
                  required
                  minLength={3}
                  rows={2}
                  value={debitReason}
                  onChange={(e) => setDebitReason(e.target.value)}
                  placeholder="Damaged stock / rate discrepancy / rejected batch..."
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-950 outline-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setDebitTarget(null)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">Cancel</button>
                <button type="submit" disabled={debitSubmitting} className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-60">
                  {debitSubmitting ? 'Issuing...' : 'Confirm Debit Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
