import React, { useEffect, useState } from 'react';
import { ArrowDownToLine, Upload, X } from 'lucide-react';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

const STOCK_SOURCES = [
  { value: 'SUPPLIER_PURCHASE', label: 'Supplier Purchase' },
  { value: 'OPENING_STOCK', label: 'Opening Stock' },
  { value: 'CUSTOMER_RETURN', label: 'Customer Return' },
  { value: 'BRANCH_RETURN', label: 'Return from Regular Branch' },
  { value: 'WAREHOUSE_TRANSFER', label: 'Stock Transfer from Another Warehouse' },
  { value: 'AUTHORIZED_ADJUSTMENT', label: 'Authorized Stock Adjustment' },
  { value: 'OTHER', label: 'Other' }
];

const makeKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `inw-${Date.now()}-${Math.random()}`;

export default function StockInwardModal({ isOpen, onClose, onSuccess, initialRow = null, products = [] }) {
  const { user, branches } = useAuth();
  const isOwner = user?.userType === 'OWNER';

  const [form, setForm] = useState({
    productId: '',
    branchId: '',
    quantity: '',
    purchaseRate: '',
    additionalCharges: '0',
    gstRate: 18,
    sourceType: 'SUPPLIER_PURCHASE',
    supplierId: '',
    supplierName: '',
    supplierContact: '',
    supplierInvoiceNo: '',
    supplierGstin: '',
    purchaseOrderNo: '',
    purchaseDate: new Date().toISOString().slice(0, 10),
    sourceLocation: '',
    sourceRefId: '',
    batchNumber: '',
    expiryDate: '',
    storageLocation: '',
    rackNumber: '',
    remarks: ''
  });
  const [file, setFile] = useState(null);
  const [suppliersList, setSuppliersList] = useState([]);
  const [idempotencyKey, setIdempotencyKey] = useState(makeKey);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const warehouseBranches = branches.filter((b) => b.branchType === 'WAREHOUSE');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setFile(null);
    setIdempotencyKey(makeKey());
    api.get('/purchases/suppliers').then((res) => setSuppliersList(res.data || [])).catch(() => {});
    const prod = initialRow?.product || products[0];
    setForm({
      productId: initialRow?.productId || prod?.id || '',
      branchId: initialRow?.branchId || warehouseBranches[0]?.id || user?.assignedBranchId || '',
      quantity: '',
      purchaseRate: prod ? String(Number(prod.purchasePrice || 0)) : '',
      additionalCharges: '0',
      gstRate: prod ? Number(prod.gstRate ?? 18) : 18,
      sourceType: 'SUPPLIER_PURCHASE',
      supplierId: '',
      supplierName: '',
      supplierContact: '',
      supplierInvoiceNo: '',
      supplierGstin: '',
      purchaseOrderNo: '',
      purchaseDate: new Date().toISOString().slice(0, 10),
      sourceLocation: '',
      sourceRefId: '',
      batchNumber: '',
      expiryDate: '',
      storageLocation: initialRow?.storageLocation || '',
      rackNumber: initialRow?.rackNumber || '',
      remarks: ''
    });
  }, [isOpen, initialRow]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen) return null;

  const selectedProduct =
    initialRow?.product || products.find((p) => p.id === form.productId) || null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.productId) return setError('Select a product.');
    if (!Number(form.quantity) || Number(form.quantity) <= 0) {
      return setError('Quantity received must be greater than zero.');
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (v !== null && v !== undefined && v !== '') fd.append(k, String(v));
      });
      fd.append('idempotencyKey', idempotencyKey);
      if (file) fd.append('document', file);

      const { data } = await api.post('/inventory/inward', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      onSuccess?.(data, selectedProduct);
      onClose();
    } catch (err) {
      const details = err.response?.data?.error?.details;
      setError(details?.[0]?.message || err.response?.data?.error?.message || 'Stock inward failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#101827]/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl erp-card p-6 shadow-2xl my-8 space-y-4 text-xs">
        <div className="flex items-start justify-between border-b pb-3">
          <div>
            <h2 className="font-display text-lg font-bold flex items-center gap-2 text-[#101827] dark:text-white">
              <ArrowDownToLine className="w-5 h-5 text-[#12B8A6]" /> Warehouse Stock Inward / Add Stock
            </h2>
            <p className="text-[#64748B] mt-0.5">
              Received By: <span className="font-mono font-semibold text-[#101827] dark:text-slate-200">{user?.fullName} ({user?.uid})</span>
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[#F7F8FA] dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Auto-populated Product Header */}
          <div className="grid sm:grid-cols-3 gap-3 bg-[#F7F8FA] dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
            <div>
              <span className="text-[10px] text-slate-400 uppercase block">Product</span>
              {initialRow ? (
                <span className="font-bold text-slate-900 dark:text-white">{selectedProduct?.name}</span>
              ) : (
                <select
                  required
                  value={form.productId}
                  onChange={(e) => {
                    const p = products.find((item) => item.id === e.target.value);
                    setForm((prev) => ({
                      ...prev,
                      productId: e.target.value,
                      purchaseRate: p ? String(Number(p.purchasePrice)) : prev.purchaseRate,
                      gstRate: p ? Number(p.gstRate) : prev.gstRate
                    }));
                  }}
                  className="w-full h-8 px-2 rounded-lg border bg-white mt-0.5 font-semibold"
                >
                  <option value="">Select Product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <span className="text-[10px] text-slate-400 uppercase block">SKU / Category</span>
              <span className="font-mono font-semibold text-slate-700">
                {selectedProduct?.sku || '—'} · {selectedProduct?.category?.name || 'General'}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 uppercase block">Current Stock / Master Cost</span>
              <span className="font-mono font-bold text-emerald-700">
                {initialRow ? `${Number(initialRow.quantity)} ${selectedProduct?.unitSymbol}` : selectedProduct?.unitSymbol || '—'}
                {selectedProduct ? ` · ₹${Number(selectedProduct.purchasePrice).toFixed(2)}` : ''}
              </span>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            {isOwner && (
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Target Warehouse *</label>
                <select
                  required
                  disabled={Boolean(initialRow)}
                  value={form.branchId}
                  onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] disabled:opacity-60"
                >
                  <option value="">Select Warehouse...</option>
                  {warehouseBranches.map((w) => (
                    <option key={w.id} value={w.id}>{w.warehouseCode || w.branchCode} — {w.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Stock Source *</label>
              <select
                value={form.sourceType}
                onChange={(e) => setForm({ ...form, sourceType: e.target.value })}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] font-semibold"
              >
                {STOCK_SOURCES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Quantity Received *</label>
              <input
                required
                type="number"
                step="0.001"
                min="0.001"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                placeholder="e.g. 50"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] font-bold"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Rate / Unit Cost (₹) *</label>
              <input
                required
                type="number"
                step="0.01"
                min="0"
                value={form.purchaseRate}
                onChange={(e) => setForm({ ...form, purchaseRate: e.target.value })}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Additional Charges (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.additionalCharges}
                onChange={(e) => setForm({ ...form, additionalCharges: e.target.value })}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">GST Rate (%)</label>
              <select
                value={form.gstRate}
                onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]"
              >
                {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Receipt / Purchase Date</label>
              <input
                type="date"
                value={form.purchaseDate}
                onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]"
              />
            </div>
          </div>

          {/* Dynamic Source-Specific Fields */}
          {form.sourceType === 'SUPPLIER_PURCHASE' && (
            <div className="grid sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-blue-50/50 border border-blue-200">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Select Registered Supplier</label>
                <select
                  value={form.supplierId}
                  onChange={(e) => {
                    const sup = suppliersList.find((s) => s.id === e.target.value);
                    setForm((prev) => ({
                      ...prev,
                      supplierId: e.target.value,
                      supplierName: sup ? sup.name : prev.supplierName,
                      supplierContact: sup?.mobile || prev.supplierContact,
                      supplierGstin: sup?.gstin || prev.supplierGstin
                    }));
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                >
                  <option value="">-- Type New Supplier or Pick --</option>
                  {suppliersList.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.supplierCode})</option>
                  ))}
                </select>
              </div>
              <Input label="Supplier Name *" required value={form.supplierName} onChange={(v) => setForm({ ...form, supplierId: '', supplierName: v })} />
              <Input label="Supplier Contact" value={form.supplierContact} onChange={(v) => setForm({ ...form, supplierContact: v })} />
              <Input label="Supplier Invoice No" value={form.supplierInvoiceNo} onChange={(v) => setForm({ ...form, supplierInvoiceNo: v })} />
              <Input label="Purchase Order No" value={form.purchaseOrderNo} onChange={(v) => setForm({ ...form, purchaseOrderNo: v })} />
              <Input label="Supplier GSTIN" value={form.supplierGstin} onChange={(v) => setForm({ ...form, supplierGstin: v.toUpperCase() })} />
            </div>
          )}

          {form.sourceType === 'WAREHOUSE_TRANSFER' && (
            <div className="grid sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-200">
              <Input label="Source Warehouse *" required value={form.sourceLocation} placeholder="e.g. Delhi Hub Warehouse" onChange={(v) => setForm({ ...form, sourceLocation: v })} />
              <Input label="Original Transfer / Dispatch ID" value={form.sourceRefId} placeholder="e.g. TRF-00012" onChange={(v) => setForm({ ...form, sourceRefId: v })} />
            </div>
          )}

          {form.sourceType === 'CUSTOMER_RETURN' && (
            <div className="grid sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200">
              <Input label="Original Sales Invoice No *" required value={form.sourceRefId} placeholder="e.g. BR-001/26-27/00012" onChange={(v) => setForm({ ...form, sourceRefId: v })} />
              <Input label="Customer Name / Details" value={form.sourceLocation} onChange={(v) => setForm({ ...form, sourceLocation: v })} />
            </div>
          )}

          {form.sourceType === 'BRANCH_RETURN' && (
            <div className="grid sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-amber-50/50 border border-amber-200">
              <Input label="Returning Regular Branch *" required value={form.sourceLocation} onChange={(v) => setForm({ ...form, sourceLocation: v })} />
              <Input label="Return Challan / Dispatch Ref" value={form.sourceRefId} onChange={(v) => setForm({ ...form, sourceRefId: v })} />
            </div>
          )}

          {form.sourceType === 'AUTHORIZED_ADJUSTMENT' && (
            <div className="grid sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-rose-50/50 border border-rose-200">
              <Input label="Approval Reference / Owner UID *" required value={form.sourceRefId} placeholder="e.g. OWN-0001" onChange={(v) => setForm({ ...form, sourceRefId: v })} />
              <Input label="Adjustment Source / Audit Note" value={form.sourceLocation} onChange={(v) => setForm({ ...form, sourceLocation: v })} />
            </div>
          )}

          <div className="grid sm:grid-cols-4 gap-3">
            <Input label="Batch Number" value={form.batchNumber} onChange={(v) => setForm({ ...form, batchNumber: v })} />
            <Input label="Expiry Date" type="date" value={form.expiryDate} onChange={(v) => setForm({ ...form, expiryDate: v })} />
            <Input label="Storage Location" placeholder="Zone A" value={form.storageLocation} onChange={(v) => setForm({ ...form, storageLocation: v })} />
            <Input label="Rack / Shelf No" placeholder="R-04" value={form.rackNumber} onChange={(v) => setForm({ ...form, rackNumber: v })} />
          </div>

          <Input label="Remarks / Return or Transfer Reason" value={form.remarks} onChange={(v) => setForm({ ...form, remarks: v })} />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t">
            <label className="erp-btn-secondary cursor-pointer">
              <Upload className="w-4 h-4 text-[#12B8A6]" />
              <span>{file ? file.name : 'Upload Supporting Invoice / Document (PDF/Image)'}</span>
              <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] || null)} className="hidden" />
            </label>

            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="erp-btn-secondary">Cancel</button>
              <button disabled={submitting} type="submit" className="erp-btn-primary disabled:opacity-50">
                <ArrowDownToLine className="w-4 h-4" /> {submitting ? 'Saving Stock...' : 'Confirm Stock Inward'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function Input({ label, value, onChange, type = 'text', required = false, placeholder = '' }) {
  return (
    <div>
      <label className="block font-semibold text-slate-600 mb-1">{label}</label>
      <input
        required={required}
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="erp-input h-9"
      />
    </div>
  );
}
