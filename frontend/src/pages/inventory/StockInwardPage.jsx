import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine, CheckCircle2, Download, FileSpreadsheet, History, Layers, Plus, Trash2, Upload
} from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { formatBaseConversionPreview, getConversionFactor, getDefaultUnitForMode, getProductUnitOptions } from '../../utils/unitOptions.js';

const newKey = (prefix = 'inw') =>
  typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const makeEmptyRow = () => ({
  productId: '',
  quantity: 1,
  unitSymbol: '',
  purchaseRate: 0,
  discount: 0,
  gstRate: 18,
  batchNumber: '',
  expiryDate: ''
});

export default function StockInwardPage() {
  const { user, branches } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;

  const warehouses = useMemo(() => branches.filter((b) => b.branchType === 'WAREHOUSE' && b.isActive !== false), [branches]);
  const [tab, setTab] = useState(isWarehouse || isOwner ? 'BULK' : 'SINGLE');

  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [bulkHistory, setBulkHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Single Inward State
  const [singleFile, setSingleFile] = useState(null);
  const [singleIdemKey, setSingleIdemKey] = useState(() => newKey('single'));
  const [singleForm, setSingleForm] = useState({
    productId: '',
    branchId: '',
    quantity: '',
    unitSymbol: '',
    purchaseRate: '',
    supplierName: '',
    supplierInvoiceNo: '',
    purchaseDate: new Date().toISOString().slice(0, 10),
    gstRate: 18,
    remarks: ''
  });

  // Bulk Inward State
  const [bulkFile, setBulkFile] = useState(null);
  const [bulkIdemKey, setBulkIdemKey] = useState(() => newKey('bulk'));
  const [bulkHeader, setBulkHeader] = useState({
    warehouseId: user?.assignedBranchId || '',
    supplierId: '',
    supplierName: '',
    supplierContact: '',
    supplierGstin: '',
    supplierInvNo: '',
    inwardDate: new Date().toISOString().slice(0, 10),
    purchaseRef: '',
    paymentMethod: 'CREDIT',
    paidAmount: '0',
    otherCharges: '0',
    remarks: ''
  });
  const [bulkRows, setBulkRows] = useState([makeEmptyRow()]);
  const [histStatus, setHistStatus] = useState('ALL');
  const [histSearch, setHistSearch] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.get('/products'), api.get('/purchases/suppliers')])
      .then(([pRes, sRes]) => {
        setProducts(pRes.data || []);
        setSuppliers(sRes.data || []);
        if (pRes.data?.[0]) {
          const p0 = pRes.data[0];
          const defUnit = getDefaultUnitForMode(p0, 'PURCHASE');
          const fac = getConversionFactor(p0, defUnit);
          setSingleForm((prev) => ({
            ...prev,
            productId: p0.id,
            unitSymbol: defUnit,
            purchaseRate: Number((Number(p0.purchasePrice) * fac).toFixed(2)),
            gstRate: Number(p0.gstRate)
          }));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!bulkHeader.warehouseId && warehouses.length) {
      setBulkHeader((prev) => ({ ...prev, warehouseId: warehouses[0].id }));
    }
    if (!singleForm.branchId && warehouses.length && isOwner) {
      setSingleForm((prev) => ({ ...prev, branchId: warehouses[0].id }));
    }
  }, [warehouses, isOwner]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadBulkHistory = async () => {
    setLoadingHistory(true);
    try {
      const { data } = await api.get('/inventory/bulk-inward', {
        params: { status: histStatus, search: histSearch }
      });
      setBulkHistory(data || []);
    } catch {
      // handled on error banner if needed
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (tab === 'HISTORY') loadBulkHistory();
  }, [tab, histStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  const computedBulkRows = bulkRows.map((row) => {
    const prod = products.find((p) => p.id === row.productId);
    const qty = Number(row.quantity || 0);
    const rate = Number(row.purchaseRate || 0);
    const disc = Number(row.discount || 0);
    const gstRate = Number(row.gstRate ?? prod?.gstRate ?? 0);
    const taxable = Math.max(0, qty * rate - disc);
    const tax = taxable * (gstRate / 100);
    const total = taxable + tax;
    const factor = getConversionFactor(prod, row.unitSymbol || prod?.unitSymbol);
    const baseQty = qty * factor;
    return { ...row, prod, taxable, tax, total, baseQty };
  });

  const bulkSummary = useMemo(() => {
    const subtotal = computedBulkRows.reduce((s, r) => s + Number(r.quantity || 0) * Number(r.purchaseRate || 0), 0);
    const discountTotal = computedBulkRows.reduce((s, r) => s + Number(r.discount || 0), 0);
    const gstTotal = computedBulkRows.reduce((s, r) => s + r.tax, 0);
    const otherCharges = Number(bulkHeader.otherCharges || 0);
    const totalItems = computedBulkRows.filter((r) => r.productId).length;
    const totalBaseUnits = computedBulkRows.reduce((s, r) => s + (r.productId ? r.baseQty : 0), 0);
    const grandTotal = Math.round(subtotal - discountTotal + gstTotal + otherCharges);
    return { subtotal, discountTotal, gstTotal, otherCharges, totalItems, totalBaseUnits, grandTotal };
  }, [computedBulkRows, bulkHeader.otherCharges]);

  const handleBulkSubmit = async (action) => {
    setSubmitting(true);
    setMsg('');
    setError('');
    try {
      const validItems = bulkRows.filter((r) => r.productId && Number(r.quantity) > 0);
      if (!bulkHeader.warehouseId) throw new Error('Select target warehouse');
      if (!bulkHeader.supplierName?.trim()) throw new Error('Enter supplier name');
      if (!bulkHeader.supplierInvNo?.trim()) throw new Error('Enter supplier invoice number');
      if (!validItems.length) throw new Error('Add at least one product row with quantity > 0');

      const fd = new FormData();
      fd.append('warehouseId', bulkHeader.warehouseId);
      fd.append('action', action);
      if (bulkHeader.supplierId) fd.append('supplierId', bulkHeader.supplierId);
      fd.append('supplierName', bulkHeader.supplierName.trim());
      if (bulkHeader.supplierContact) fd.append('supplierContact', bulkHeader.supplierContact.trim());
      if (bulkHeader.supplierGstin) fd.append('supplierGstin', bulkHeader.supplierGstin.trim());
      fd.append('supplierInvNo', bulkHeader.supplierInvNo.trim());
      fd.append('inwardDate', bulkHeader.inwardDate);
      if (bulkHeader.purchaseRef) fd.append('purchaseRef', bulkHeader.purchaseRef.trim());
      fd.append('paymentMethod', bulkHeader.paymentMethod);
      fd.append('paidAmount', String(Number(bulkHeader.paidAmount || 0)));
      fd.append('otherCharges', String(Number(bulkHeader.otherCharges || 0)));
      if (bulkHeader.remarks) fd.append('remarks', bulkHeader.remarks.trim());
      fd.append('idempotencyKey', bulkIdemKey);
      fd.append('items', JSON.stringify(validItems.map((it) => ({
        productId: it.productId,
        quantity: Number(it.quantity),
        unitSymbol: it.unitSymbol || undefined,
        purchaseRate: Number(it.purchaseRate),
        discount: Number(it.discount || 0),
        gstRate: Number(it.gstRate || 0),
        batchNumber: it.batchNumber || '',
        expiryDate: it.expiryDate || ''
      }))));
      if (bulkFile) fd.append('document', bulkFile);

      const { data } = await api.post('/inventory/bulk-inward', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      setMsg(
        action === 'DRAFT'
          ? `Saved bulk inward draft ${data.inward.inwardNo} (${data.inward.items.length} products).`
          : `Bulk Stock Inward ${data.inward.inwardNo} confirmed! ${data.inward.items.length} product(s) added to warehouse stock.`
      );
      setBulkRows([makeEmptyRow()]);
      setBulkHeader((prev) => ({ ...prev, supplierInvNo: '', purchaseRef: '', remarks: '', paidAmount: '0', otherCharges: '0' }));
      setBulkFile(null);
      setBulkIdemKey(newKey('bulk'));
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Bulk stock inward failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDraft = async (inwardId) => {
    setError('');
    setMsg('');
    try {
      const { data } = await api.post(`/inventory/bulk-inward/${inwardId}/confirm`);
      setMsg(`Confirmed draft ${data.inwardNo} and added stock to warehouse!`);
      loadBulkHistory();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to confirm draft inward');
    }
  };

  const downloadExport = async (format) => {
    const res = await api.get(`/inventory/bulk-inward/export/${format}`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bulk-stock-inwards.${format === 'excel' ? 'xlsx' : format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSingleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setMsg('');
    setError('');
    try {
      const fd = new FormData();
      Object.entries(singleForm).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) fd.append(k, String(v));
      });
      fd.append('idempotencyKey', singleIdemKey);
      if (singleFile) fd.append('document', singleFile);

      const { data } = await api.post('/inventory/inward', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      setMsg(data.duplicate ? data.message : `Stock inward saved! New branch balance: ${Number(data.inventory.quantity)}`);
      setSingleForm((p) => ({ ...p, quantity: '', supplierInvoiceNo: '', remarks: '' }));
      setSingleFile(null);
      setSingleIdemKey(newKey('single'));
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Stock inward failed');
    } finally {
      setSubmitting(false);
    }
  };

  const singleProd = products.find((p) => p.id === singleForm.productId);
  const singleUnits = getProductUnitOptions(singleProd);

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-5">
        <PageHeader
          badge="Procurement & Receiving"
          title="Warehouse Stock Inward"
          subtitle="Record multi-product bulk inward, unit conversions, supplier purchase accounting, and inward drafts."
          actions={
            <>
              <button
                type="button"
                onClick={() => setTab('BULK')}
                className={tab === 'BULK' ? 'erp-btn-primary' : 'erp-btn-secondary'}
              >
                <Layers className="w-3.5 h-3.5" /> Bulk Multi-Product Inward
              </button>
              <button
                type="button"
                onClick={() => setTab('SINGLE')}
                className={tab === 'SINGLE' ? 'erp-btn-primary' : 'erp-btn-secondary'}
              >
                <ArrowDownToLine className="w-3.5 h-3.5" /> Single Product Inward
              </button>
              <button
                type="button"
                onClick={() => setTab('HISTORY')}
                className={tab === 'HISTORY' ? 'erp-btn-primary' : 'erp-btn-secondary'}
              >
                <History className="w-3.5 h-3.5" /> Bulk Inward History
              </button>
            </>
          }
        />

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {msg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> {msg}
          </div>
        )}

        {tab === 'BULK' && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5 text-xs">
            {/* Header Section */}
            <div className="grid sm:grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Target Warehouse *</label>
                <select
                  value={bulkHeader.warehouseId}
                  onChange={(e) => setBulkHeader({ ...bulkHeader, warehouseId: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] dark:bg-slate-800"
                >
                  <option value="">Select Warehouse</option>
                  {warehouses.map((w) => <option key={w.id} value={w.id}>{w.warehouseCode || w.branchCode} — {w.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Saved Supplier</label>
                <select
                  value={bulkHeader.supplierId}
                  onChange={(e) => {
                    const s = suppliers.find((x) => x.id === e.target.value);
                    setBulkHeader({
                      ...bulkHeader,
                      supplierId: e.target.value,
                      supplierName: s ? s.name : bulkHeader.supplierName,
                      supplierContact: s?.mobile || '',
                      supplierGstin: s?.gstin || ''
                    });
                  }}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] dark:bg-slate-800"
                >
                  <option value="">New / Enter Below</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.stateCode})</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Supplier Name *</label>
                <input
                  value={bulkHeader.supplierName}
                  onChange={(e) => setBulkHeader({ ...bulkHeader, supplierId: '', supplierName: e.target.value })}
                  placeholder="Supplier Name"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Supplier Invoice / Bill No *</label>
                <input
                  value={bulkHeader.supplierInvNo}
                  onChange={(e) => setBulkHeader({ ...bulkHeader, supplierInvNo: e.target.value })}
                  placeholder="e.g. SUP-INV-2026-01"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-5 gap-3">
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Inward Date</label>
                <input type="date" value={bulkHeader.inwardDate} onChange={(e) => setBulkHeader({ ...bulkHeader, inwardDate: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">PO / Ref No</label>
                <input value={bulkHeader.purchaseRef} onChange={(e) => setBulkHeader({ ...bulkHeader, purchaseRef: e.target.value })} placeholder="Optional PO #" className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Payment Mode</label>
                <select value={bulkHeader.paymentMethod} onChange={(e) => setBulkHeader({ ...bulkHeader, paymentMethod: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]">
                  {['CREDIT', 'BANK_TRANSFER', 'CASH', 'UPI', 'CARD'].map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Paid Now (₹)</label>
                <input type="number" step="0.01" min="0" value={bulkHeader.paidAmount} onChange={(e) => setBulkHeader({ ...bulkHeader, paidAmount: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Freight / Other Charges (₹)</label>
                <input type="number" step="0.01" min="0" value={bulkHeader.otherCharges} onChange={(e) => setBulkHeader({ ...bulkHeader, otherCharges: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              </div>
            </div>

            {/* Editable Multi-Row Product Table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-sm">Products to Inward</h2>
                <button
                  type="button"
                  onClick={() => setBulkRows([...bulkRows, makeEmptyRow()])}
                  className="px-3 py-1.5 rounded-xl bg-blue-50 text-[#12B8A6] font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Product Row
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-slate-500 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-2.5 text-left min-w-[210px]">Product</th>
                      <th className="p-2.5 text-left w-24">Qty</th>
                      <th className="p-2.5 text-left w-28">Unit</th>
                      <th className="p-2.5 text-left w-28">Rate / Unit (₹)</th>
                      <th className="p-2.5 text-left w-20">Disc (₹)</th>
                      <th className="p-2.5 text-left w-20">GST %</th>
                      <th className="p-2.5 text-left w-28">Batch / Expiry</th>
                      <th className="p-2.5 text-right w-24">Total (₹)</th>
                      <th className="p-2.5 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-800">
                    {computedBulkRows.map((row, idx) => {
                      const unitOpts = getProductUnitOptions(row.prod);
                      const selUnit = row.unitSymbol || row.prod?.unitSymbol || 'PCS';
                      return (
                        <tr key={idx}>
                          <td className="p-2">
                            <select
                              value={row.productId}
                              onChange={(e) => {
                                const p = products.find((x) => x.id === e.target.value);
                                const defU = p ? getDefaultUnitForMode(p, 'PURCHASE') : '';
                                const fac = p ? getConversionFactor(p, defU) : 1;
                                setBulkRows(bulkRows.map((r, i) => (i === idx ? {
                                  ...r,
                                  productId: e.target.value,
                                  unitSymbol: defU,
                                  purchaseRate: p ? Number((Number(p.purchasePrice) * fac).toFixed(2)) : 0,
                                  gstRate: p ? Number(p.gstRate) : 18
                                } : r)));
                              }}
                              className="w-full h-9 px-2 rounded-lg border border-slate-200 bg-white dark:bg-slate-900"
                            >
                              <option value="">-- Select Product --</option>
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>{p.sku} — {p.name} ({(p.productClass || '').replace(/_/g, ' ')})</option>
                              ))}
                            </select>
                            {row.prod && (
                              <div className="text-[10px] text-[#12B8A6] mt-0.5 font-mono">
                                Stock +{formatBaseConversionPreview(row.prod, row.quantity, selUnit)}
                              </div>
                            )}
                          </td>
                          <td className="p-2 align-top">
                            <input
                              type="number"
                              step="0.001"
                              min="0.001"
                              value={row.quantity}
                              onChange={(e) => setBulkRows(bulkRows.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)))}
                              className="w-full h-9 px-2 rounded-lg border border-slate-200 bg-white"
                            />
                          </td>
                          <td className="p-2 align-top">
                            <select
                              value={selUnit}
                              disabled={!row.prod}
                              onChange={(e) => {
                                const u = e.target.value;
                                const fac = getConversionFactor(row.prod, u);
                                const baseCost = Number(row.prod?.purchasePrice || 0);
                                setBulkRows(bulkRows.map((r, i) => (i === idx ? {
                                  ...r,
                                  unitSymbol: u,
                                  purchaseRate: Number((baseCost * fac).toFixed(2))
                                } : r)));
                              }}
                              className="w-full h-9 px-2 rounded-lg border border-slate-200 bg-white"
                            >
                              {unitOpts.length ? unitOpts.map((u) => <option key={u.unitSymbol} value={u.unitSymbol}>{u.unitSymbol}</option>) : <option value="PCS">PCS</option>}
                            </select>
                          </td>
                          <td className="p-2 align-top">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.purchaseRate}
                              onChange={(e) => setBulkRows(bulkRows.map((r, i) => (i === idx ? { ...r, purchaseRate: e.target.value } : r)))}
                              className="w-full h-9 px-2 rounded-lg border border-slate-200 bg-white"
                            />
                          </td>
                          <td className="p-2 align-top">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.discount}
                              onChange={(e) => setBulkRows(bulkRows.map((r, i) => (i === idx ? { ...r, discount: e.target.value } : r)))}
                              className="w-full h-9 px-2 rounded-lg border border-slate-200 bg-white"
                            />
                          </td>
                          <td className="p-2 align-top">
                            <select
                              value={row.gstRate}
                              onChange={(e) => setBulkRows(bulkRows.map((r, i) => (i === idx ? { ...r, gstRate: Number(e.target.value) } : r)))}
                              className="w-full h-9 px-1.5 rounded-lg border border-slate-200 bg-white"
                            >
                              {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}
                            </select>
                          </td>
                          <td className="p-2 align-top space-y-1">
                            <input
                              placeholder="Batch"
                              value={row.batchNumber}
                              onChange={(e) => setBulkRows(bulkRows.map((r, i) => (i === idx ? { ...r, batchNumber: e.target.value } : r)))}
                              className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white"
                            />
                            <input
                              type="date"
                              value={row.expiryDate}
                              onChange={(e) => setBulkRows(bulkRows.map((r, i) => (i === idx ? { ...r, expiryDate: e.target.value } : r)))}
                              className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white"
                            />
                          </td>
                          <td className="p-2 align-top text-right font-mono font-bold pt-4">
                            ₹{row.total.toFixed(2)}
                          </td>
                          <td className="p-2 align-top pt-3">
                            <button
                              type="button"
                              disabled={bulkRows.length === 1}
                              onClick={() => setBulkRows(bulkRows.filter((_, i) => i !== idx))}
                              className="text-rose-500 disabled:opacity-30"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bottom Summary & Actions */}
            <div className="grid sm:grid-cols-12 gap-4 items-center pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="sm:col-span-6 space-y-2">
                <input
                  placeholder="Inward Remarks / Delivery Notes"
                  value={bulkHeader.remarks}
                  onChange={(e) => setBulkHeader({ ...bulkHeader, remarks: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]"
                />
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer font-semibold">
                  <Upload className="w-4 h-4 text-[#12B8A6]" />
                  <span>{bulkFile ? bulkFile.name : 'Attach Supplier Invoice / E-Way Bill (Optional)'}</span>
                  <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setBulkFile(e.target.files?.[0] || null)} className="hidden" />
                </label>
              </div>
              <div className="sm:col-span-6 bg-[#F7F8FA] dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1.5">
                <div className="flex justify-between"><span>Items / Base Units Added</span><span className="font-mono font-semibold">{bulkSummary.totalItems} items / {bulkSummary.totalBaseUnits.toFixed(2)} units</span></div>
                <div className="flex justify-between"><span>Subtotal (Before Discount)</span><span className="font-mono">₹{bulkSummary.subtotal.toFixed(2)}</span></div>
                <div className="flex justify-between text-slate-500"><span>Discount / GST / Other Charges</span><span className="font-mono">-₹{bulkSummary.discountTotal.toFixed(2)} + ₹{bulkSummary.gstTotal.toFixed(2)} + ₹{bulkSummary.otherCharges.toFixed(2)}</span></div>
                <div className="flex justify-between text-base font-bold pt-1.5 border-t border-slate-200">
                  <span>Grand Total</span>
                  <span className="text-[#12B8A6] font-mono">₹{bulkSummary.grandTotal.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleBulkSubmit('DRAFT')}
                    className="flex-1 h-10 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 font-semibold"
                  >
                    Save as Draft
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleBulkSubmit('CONFIRM')}
                    className="flex-1 h-10 rounded-xl bg-[#12B8A6] hover:bg-[#0e9f90] text-white font-semibold"
                  >
                    {submitting ? 'Processing...' : 'Confirm Bulk Inward'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'SINGLE' && (
          <form onSubmit={handleSingleSubmit} className="max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs">
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-500 mb-1">Product *</label>
                <select
                  required
                  value={singleForm.productId}
                  onChange={(e) => {
                    const p = products.find((item) => item.id === e.target.value);
                    const defU = p ? getDefaultUnitForMode(p, 'PURCHASE') : '';
                    const fac = p ? getConversionFactor(p, defU) : 1;
                    setSingleForm({
                      ...singleForm,
                      productId: e.target.value,
                      unitSymbol: defU,
                      purchaseRate: p ? Number((Number(p.purchasePrice) * fac).toFixed(2)) : singleForm.purchaseRate,
                      gstRate: p ? Number(p.gstRate) : singleForm.gstRate
                    });
                  }}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]"
                >
                  <option value="">Select Product...</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
                </select>
              </div>
              {isOwner && (
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">Warehouse *</label>
                  <select value={singleForm.branchId} onChange={(e) => setSingleForm({ ...singleForm, branchId: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]">
                    {warehouses.map((w) => <option key={w.id} value={w.id}>{w.warehouseCode || w.branchCode} — {w.name}</option>)}
                  </select>
                </div>
              )}
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Quantity Received *</label>
                <input required type="number" step="0.001" min="0.001" value={singleForm.quantity} onChange={(e) => setSingleForm({ ...singleForm, quantity: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Unit</label>
                <select
                  value={singleForm.unitSymbol || singleProd?.unitSymbol || 'PCS'}
                  onChange={(e) => {
                    const u = e.target.value;
                    const fac = getConversionFactor(singleProd, u);
                    setSingleForm({
                      ...singleForm,
                      unitSymbol: u,
                      purchaseRate: singleProd ? Number((Number(singleProd.purchasePrice) * fac).toFixed(2)) : singleForm.purchaseRate
                    });
                  }}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]"
                >
                  {singleUnits.length ? singleUnits.map((u) => <option key={u.unitSymbol} value={u.unitSymbol}>{u.unitSymbol} (1={u.conversionFactor} {singleProd?.unitSymbol})</option>) : <option value="PCS">PCS</option>}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Purchase Rate / Unit (₹) *</label>
                <input required type="number" step="0.01" min="0" value={singleForm.purchaseRate} onChange={(e) => setSingleForm({ ...singleForm, purchaseRate: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              </div>
            </div>
            {singleProd && Number(singleForm.quantity) > 0 && (
              <div className="text-[11px] font-mono text-[#12B8A6]">
                Stock Increase Preview: +{formatBaseConversionPreview(singleProd, singleForm.quantity, singleForm.unitSymbol)}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <input placeholder="Supplier Name" value={singleForm.supplierName} onChange={(e) => setSingleForm({ ...singleForm, supplierName: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              <input placeholder="Supplier Invoice Number" value={singleForm.supplierInvoiceNo} onChange={(e) => setSingleForm({ ...singleForm, supplierInvoiceNo: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <input type="date" value={singleForm.purchaseDate} onChange={(e) => setSingleForm({ ...singleForm, purchaseDate: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              <select value={singleForm.gstRate} onChange={(e) => setSingleForm({ ...singleForm, gstRate: Number(e.target.value) })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]">
                {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>GST {r}%</option>)}
              </select>
            </div>

            <input placeholder="Remarks" value={singleForm.remarks} onChange={(e) => setSingleForm({ ...singleForm, remarks: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />

            <div>
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer font-semibold">
                <Upload className="w-4 h-4 text-[#12B8A6]" />
                <span>{singleFile ? singleFile.name : 'Upload Supporting Invoice / Challan (PDF/Image)'}</span>
                <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setSingleFile(e.target.files?.[0] || null)} className="hidden" />
              </label>
            </div>

            <button disabled={submitting} type="submit" className="w-full h-11 rounded-xl bg-[#12B8A6] hover:bg-[#0e9f90] text-white font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60">
              <ArrowDownToLine className="w-4 h-4" /> {submitting ? 'Saving Stock Inward...' : 'Confirm & Increase Stock'}
            </button>
          </form>
        )}

        {tab === 'HISTORY' && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <input
                  placeholder="Search Inward #, Supplier, Invoice..."
                  value={histSearch}
                  onChange={(e) => setHistSearch(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]"
                />
                <select value={histStatus} onChange={(e) => setHistStatus(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]">
                  <option value="ALL">All Statuses</option>
                  <option value="DRAFT">Draft</option>
                  <option value="CONFIRMED">Confirmed</option>
                </select>
                <button type="button" onClick={loadBulkHistory} className="px-3 h-9 rounded-xl bg-slate-900 text-white font-semibold">Filter</button>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => downloadExport('excel')} className="px-3 h-9 rounded-xl border border-slate-200 inline-flex items-center gap-1 font-semibold">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Excel
                </button>
                <button type="button" onClick={() => downloadExport('pdf')} className="px-3 h-9 rounded-xl border border-slate-200 inline-flex items-center gap-1 font-semibold">
                  <Download className="w-3.5 h-3.5 text-rose-600" /> PDF
                </button>
                <button type="button" onClick={() => downloadExport('csv')} className="px-3 h-9 rounded-xl border border-slate-200 inline-flex items-center gap-1 font-semibold">
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
              </div>
            </div>

            {loadingHistory ? (
              <div className="h-40 rounded-xl bg-slate-100 animate-pulse" />
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                    <tr>
                      <th className="p-3 text-left">Inward No</th>
                      <th className="p-3 text-left">Date</th>
                      <th className="p-3 text-left">Warehouse</th>
                      <th className="p-3 text-left">Supplier / Bill #</th>
                      <th className="p-3 text-right">Items</th>
                      <th className="p-3 text-right">Grand Total</th>
                      <th className="p-3 text-left">Status</th>
                      <th className="p-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {bulkHistory.length === 0 ? (
                      <tr><td colSpan={8} className="p-6 text-center text-slate-400">No bulk stock inward records yet.</td></tr>
                    ) : bulkHistory.map((b) => (
                      <tr key={b.id}>
                        <td className="p-3 font-mono font-bold text-[#12B8A6]">{b.inwardNo}</td>
                        <td className="p-3">{new Date(b.inwardDate).toLocaleDateString()}</td>
                        <td className="p-3">{b.warehouse?.name}</td>
                        <td className="p-3">{b.supplierName} <span className="text-slate-400">({b.supplierInvNo})</span></td>
                        <td className="p-3 text-right font-mono">{b.items?.length || 0}</td>
                        <td className="p-3 text-right font-mono font-bold">₹{Number(b.grandTotal).toLocaleString('en-IN')}</td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${b.status === 'CONFIRMED' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                            {b.status}
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          {b.status === 'DRAFT' && (
                            <button type="button" onClick={() => handleConfirmDraft(b.id)} className="px-2.5 py-1 rounded-lg bg-[#12B8A6] text-white font-semibold">
                              Confirm Now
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
        )}
      </div>
    </Layout>
  );
}
