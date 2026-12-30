import React, { useEffect, useState } from 'react';
import { Building2, Download, Edit3, Plus, Search, ShoppingBag, Trash2, Truck, X } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

const PRODUCT_CLASSES = [
  { value: 'FINISHED_PRODUCT', label: 'Finished Product' },
  { value: 'RAW_MATERIAL', label: 'Raw Material' },
  { value: 'SEMI_FINISHED', label: 'Semi-Finished Good' },
  { value: 'CONSUMABLE', label: 'Consumable' },
  { value: 'PACKAGING_MATERIAL', label: 'Packaging Material' },
  { value: 'TRADING_GOOD', label: 'Trading Good' }
];

const initialProductForm = () => ({
  name: '',
  sku: '',
  barcode: '',
  categoryName: '',
  brand: '',
  hsnCode: '',
  productClass: 'FINISHED_PRODUCT',
  unitSymbol: 'PCS',
  defaultPurchaseUnit: '',
  defaultSalesUnit: '',
  defaultDispatchUnit: '',
  allowFractionalBase: false,
  purchasePrice: '',
  sellingPrice: '',
  gstRate: 18,
  openingStock: 0,
  minStockLevel: 5,
  description: '',
  availableBranchIds: [],
  unitConversions: []
});

export default function ProductsPage() {
  const { user, branches } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;
  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState({ categories: [], units: [], taxRates: [] });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalMode, setModalMode] = useState(null); // null | 'create' | 'edit'
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(initialProductForm);
  const [availTarget, setAvailTarget] = useState(null);
  const [availBranchIds, setAvailBranchIds] = useState([]);
  const [supplierTrace, setSupplierTrace] = useState(null);
  const [traceTab, setTraceTab] = useState('SUPPLIERS');
  const [saving, setSaving] = useState(false);

  const openSupplierTrace = async (productId) => {
    setError('');
    setTraceTab('SUPPLIERS');
    try {
      const { data } = await api.get(`/purchases/products/${productId}/suppliers`);
      setSupplierTrace(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load supplier & purchase history');
    }
  };
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadProducts = async () => {
    setLoading(true);
    try {
      const [prodRes, metaRes] = await Promise.all([
        api.get('/products', { params: { search } }),
        api.get('/products/meta')
      ]);
      setProducts(prodRes.data);
      setMeta(metaRes.data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load products');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openCreate = () => {
    setError('');
    setEditingId(null);
    setForm({
      ...initialProductForm(),
      availableBranchIds: branches.map((b) => b.id)
    });
    setModalMode('create');
  };

  const openEdit = (p) => {
    setError('');
    setEditingId(p.id);
    setForm({
      name: p.name,
      sku: p.sku,
      barcode: p.barcode || '',
      categoryName: p.category?.name || '',
      brand: p.brand || '',
      hsnCode: p.hsnCode,
      productClass: p.productClass || 'FINISHED_PRODUCT',
      unitSymbol: p.unitSymbol,
      defaultPurchaseUnit: p.defaultPurchaseUnit || '',
      defaultSalesUnit: p.defaultSalesUnit || '',
      defaultDispatchUnit: p.defaultDispatchUnit || '',
      allowFractionalBase: Boolean(p.allowFractionalBase),
      purchasePrice: Number(p.purchasePrice),
      sellingPrice: Number(p.sellingPrice),
      gstRate: Number(p.gstRate),
      openingStock: Number(p.openingStock),
      minStockLevel: Number(p.minStockLevel),
      description: p.description || '',
      availableBranchIds: [],
      unitConversions: (p.unitConversions || []).map((c) => ({
        unitName: c.unitName,
        unitSymbol: c.unitSymbol,
        conversionFactor: Number(c.conversionFactor),
        isDefaultPurchase: Boolean(c.isDefaultPurchase),
        isDefaultSales: Boolean(c.isDefaultSales),
        isDefaultDispatch: Boolean(c.isDefaultDispatch)
      }))
    });
    setModalMode('edit');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        ...form,
        unitConversions: (form.unitConversions || [])
          .filter((c) => c.unitSymbol?.trim() && Number(c.conversionFactor) > 0)
          .map((c) => ({
            unitName: c.unitName?.trim() || c.unitSymbol.trim().toUpperCase(),
            unitSymbol: c.unitSymbol.trim().toUpperCase(),
            conversionFactor: Number(c.conversionFactor),
            isDefaultPurchase: Boolean(c.isDefaultPurchase),
            isDefaultSales: Boolean(c.isDefaultSales),
            isDefaultDispatch: Boolean(c.isDefaultDispatch)
          }))
      };
      if (modalMode === 'create') {
        await api.post('/products', payload);
        setNotice('Product created in master catalogue.');
      } else {
        await api.patch(`/products/${editingId}`, payload);
        setNotice('Product details updated.');
      }
      setModalMode(null);
      loadProducts();
    } catch (err) {
      const details = err.response?.data?.error?.details;
      setError(details?.[0]?.message || err.response?.data?.error?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const openAvailability = (p) => {
    setAvailTarget(p);
    const activeIds = (p.branchInventories || []).filter((bi) => bi.isAvailable).map((bi) => bi.branchId);
    setAvailBranchIds(activeIds);
  };

  const saveAvailability = async () => {
    setSaving(true);
    setError('');
    try {
      await api.put(`/products/${availTarget.id}/branch-availability`, { branchIds: availBranchIds });
      setAvailTarget(null);
      setNotice('Branch availability updated.');
      loadProducts();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update branch availability');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Layout searchQuery={search} onSearchChange={setSearch}>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Master Data"
          title="Master Product Catalogue"
          subtitle="Manage SKUs, product classifications, multi-unit conversions, HSN/GST slabs, and pricing."
          actions={
            <>
              <button
                type="button"
                onClick={async () => {
                  const res = await api.get('/inventory/units/export/excel', { responseType: 'blob' });
                  const url = URL.createObjectURL(res.data);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'unit-conversions.xlsx';
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="erp-btn-secondary"
              >
                <Download className="w-3.5 h-3.5" /> Export Units Excel
              </button>
              <button onClick={openCreate} className="erp-btn-primary">
                <Plus className="w-4 h-4" /> Add Product
              </button>
            </>
          }
        />

        <form onSubmit={(e) => { e.preventDefault(); loadProducts(); }} className="erp-card p-3.5 flex gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by product name, SKU, barcode, or HSN..." className="erp-input pl-9" />
          </div>
          <button type="submit" className="erp-btn-navy">Search</button>
        </form>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs">{notice}</div>}

        {loading ? (
          <div className="h-56 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : products.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag className="w-6 h-6" />}
            title="No Products in Catalogue"
            description="Create your first product with HSN, GST slab, purchase cost, and selling price."
            action={<button onClick={openCreate} className="erp-btn-primary">+ Add Product</button>}
          />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-[#64748B] border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="erp-th">SKU</th>
                  <th className="erp-th">Product</th>
                  <th className="erp-th">HSN / GST</th>
                  <th className="erp-th text-right">Purchase</th>
                  <th className="erp-th text-right">Selling</th>
                  <th className="erp-th">Branch Availability</th>
                  <th className="erp-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-slate-800">
                {products.map((p) => {
                  const activeBranches = (p.branchInventories || []).filter((b) => b.isAvailable);
                  return (
                    <tr key={p.id}>
                      <td className="p-3.5 font-mono font-bold text-[#12B8A6]">{p.sku}</td>
                      <td className="p-3.5">
                        <div className="font-semibold flex items-center gap-1.5">
                          <span>{p.name}</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                            {(p.productClass || 'FINISHED_PRODUCT').replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div className="text-slate-500">
                          {p.category?.name || 'Uncategorized'} {p.brand ? `• ${p.brand}` : ''} • Base: {p.unitSymbol}
                          {(p.unitConversions || []).length > 0 && (
                            <span className="text-[#12B8A6] ml-1">
                              ({p.unitConversions.map((c) => `1 ${c.unitSymbol}=${Number(c.conversionFactor)} ${p.unitSymbol}`).join(', ')})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3.5 font-mono">{p.hsnCode} ({Number(p.gstRate)}%)</td>
                      <td className="p-3.5 text-right font-mono">₹{Number(p.purchasePrice).toFixed(2)}</td>
                      <td className="p-3.5 text-right font-mono font-bold">₹{Number(p.sellingPrice).toFixed(2)}</td>
                      <td className="p-3.5">
                        <button onClick={() => openAvailability(p)} className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-blue-50 text-[#12B8A6] font-semibold inline-flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5" /> {activeBranches.length} / {branches.length} Branches
                        </button>
                      </td>
                      <td className="p-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button onClick={() => openSupplierTrace(p.id)} title="Supplier & Purchase History" className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-blue-50 text-[#12B8A6] font-semibold inline-flex items-center gap-1">
                            <Truck className="w-3.5 h-3.5" /> Suppliers
                          </button>
                          <button onClick={() => openEdit(p)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50">
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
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

      {/* Create/Edit Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">{modalMode === 'create' ? 'Add New Product' : 'Edit Product'}</h2>
              <button onClick={() => setModalMode(null)}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="grid sm:grid-cols-3 gap-3">
                <input required placeholder="Product Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="sm:col-span-2 h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
                <input placeholder="SKU (Auto if blank)" value={form.sku} disabled={modalMode === 'edit'} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] disabled:opacity-60" />
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <input placeholder="Barcode (Optional)" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
                <input placeholder="Category (e.g. Electronics)" value={form.categoryName} onChange={(e) => setForm({ ...form, categoryName: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
                <input placeholder="Brand" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              </div>
              <div className="grid sm:grid-cols-4 gap-3">
                <input required placeholder="HSN Code *" value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
                <select value={form.unitSymbol} onChange={(e) => setForm({ ...form, unitSymbol: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]">
                  {(meta.units.length ? meta.units : [{ symbol: 'PCS', name: 'Pieces' }]).map((u) => <option key={u.symbol} value={u.symbol}>{u.symbol}</option>)}
                </select>
                <select value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]">
                  {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>GST {r}%</option>)}
                </select>
                <input type="number" step="0.001" placeholder="Min Stock Level" value={form.minStockLevel} onChange={(e) => setForm({ ...form, minStockLevel: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <input required type="number" step="0.01" placeholder="Purchase Price (₹) *" value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
                <input required type="number" step="0.01" placeholder="Selling Price (₹) *" value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
                {modalMode === 'create' && (
                  <input type="number" step="0.001" placeholder="Opening Stock" value={form.openingStock} onChange={(e) => setForm({ ...form, openingStock: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
                )}
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Product Classification</label>
                  <select value={form.productClass} onChange={(e) => setForm({ ...form, productClass: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]">
                    {PRODUCT_CLASSES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
                <label className="flex items-center gap-2 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.allowFractionalBase}
                    onChange={(e) => setForm({ ...form, allowFractionalBase: e.target.checked })}
                  />
                  <span>Allow fractional base quantities (e.g. KG/LTR decimals)</span>
                </label>
              </div>
              <input placeholder="Product Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />

              {/* Unit Conversions Builder */}
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-700 dark:text-slate-200">Alternate Unit Conversions (Base Unit: {form.unitSymbol})</div>
                    <div className="text-[11px] text-slate-500">Inventory always stays in {form.unitSymbol}; transactions convert automatically.</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        unitConversions: [
                          ...(prev.unitConversions || []),
                          { unitName: 'Box', unitSymbol: 'BOX', conversionFactor: 10, isDefaultPurchase: false, isDefaultSales: false, isDefaultDispatch: false }
                        ]
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#12B8A6] font-semibold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Unit
                  </button>
                </div>
                {(form.unitConversions || []).map((conv, cIdx) => (
                  <div key={cIdx} className="grid grid-cols-12 gap-2 items-center bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-700">
                    <input
                      placeholder="Unit Name"
                      value={conv.unitName}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          unitConversions: prev.unitConversions.map((row, idx) => (idx === cIdx ? { ...row, unitName: e.target.value } : row))
                        }))
                      }
                      className="col-span-3 h-8 px-2 rounded border border-slate-200"
                    />
                    <input
                      placeholder="Symbol (BOX)"
                      value={conv.unitSymbol}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          unitConversions: prev.unitConversions.map((row, idx) => (idx === cIdx ? { ...row, unitSymbol: e.target.value.toUpperCase() } : row))
                        }))
                      }
                      className="col-span-2 h-8 px-2 rounded border border-slate-200 uppercase"
                    />
                    <div className="col-span-3 flex items-center gap-1">
                      <span className="text-[10px] text-slate-400">1=</span>
                      <input
                        type="number"
                        step="0.0001"
                        min="0.0001"
                        value={conv.conversionFactor}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            unitConversions: prev.unitConversions.map((row, idx) => (idx === cIdx ? { ...row, conversionFactor: e.target.value } : row))
                          }))
                        }
                        className="w-full h-8 px-2 rounded border border-slate-200"
                      />
                      <span className="text-[10px] font-mono">{form.unitSymbol}</span>
                    </div>
                    <div className="col-span-3 flex flex-wrap gap-1.5 text-[10px]">
                      <label className="inline-flex items-center gap-0.5"><input type="checkbox" checked={conv.isDefaultPurchase} onChange={(e) => setForm((prev) => ({ ...prev, unitConversions: prev.unitConversions.map((r, i) => (i === cIdx ? { ...r, isDefaultPurchase: e.target.checked } : r)) }))} />Pur</label>
                      <label className="inline-flex items-center gap-0.5"><input type="checkbox" checked={conv.isDefaultSales} onChange={(e) => setForm((prev) => ({ ...prev, unitConversions: prev.unitConversions.map((r, i) => (i === cIdx ? { ...r, isDefaultSales: e.target.checked } : r)) }))} />Sale</label>
                      <label className="inline-flex items-center gap-0.5"><input type="checkbox" checked={conv.isDefaultDispatch} onChange={(e) => setForm((prev) => ({ ...prev, unitConversions: prev.unitConversions.map((r, i) => (i === cIdx ? { ...r, isDefaultDispatch: e.target.checked } : r)) }))} />Dsp</label>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          unitConversions: prev.unitConversions.filter((_, idx) => idx !== cIdx)
                        }))
                      }
                      className="col-span-1 text-rose-500 flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {modalMode === 'create' && branches.length > 0 && (
                <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200 space-y-2">
                  <div className="font-semibold text-slate-600">Enable in Branches</div>
                  <div className="flex flex-wrap gap-3">
                    {branches.map((b) => (
                      <label key={b.id} className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.availableBranchIds.includes(b.id)}
                          onChange={() =>
                            setForm((prev) => ({
                              ...prev,
                              availableBranchIds: prev.availableBranchIds.includes(b.id)
                                ? prev.availableBranchIds.filter((id) => id !== b.id)
                                : [...prev.availableBranchIds, b.id]
                            }))
                          }
                        />
                        <span>{b.branchCode} — {b.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalMode(null)} className="px-4 py-2 rounded-xl border border-slate-200">Cancel</button>
                <button disabled={saving} type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">{saving ? 'Saving...' : 'Save Product'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Branch Availability Modal */}
      {availTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">Branch Availability — {availTarget.sku}</h2>
              <button onClick={() => setAvailTarget(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-2">
              {branches.map((b) => (
                <label key={b.id} className="flex items-center justify-between p-2.5 rounded-xl bg-[#F7F8FA] border border-slate-200 cursor-pointer">
                  <span>{b.branchCode} — {b.name}</span>
                  <input
                    type="checkbox"
                    checked={availBranchIds.includes(b.id)}
                    onChange={() =>
                      setAvailBranchIds((prev) => prev.includes(b.id) ? prev.filter((id) => id !== b.id) : [...prev, b.id])
                    }
                  />
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setAvailTarget(null)} className="px-4 py-2 rounded-xl border border-slate-200">Cancel</button>
              <button disabled={saving} onClick={saveAvailability} className="px-4 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">Save Availability</button>
            </div>
          </div>
        </div>
      )}

      {/* Supplier & Purchase History Modal */}
      {supplierTrace && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-2xl my-8 space-y-4 text-xs">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold">Supplier &amp; Purchase History — {supplierTrace.product.name} ({supplierTrace.product.sku})</h2>
                <p className="text-slate-500 mt-0.5">
                  Current Total Stock: <strong>{supplierTrace.currentStockTotal}</strong> • Supplier-Attributed Qty: <strong>{supplierTrace.attributedSuppliedTotal}</strong>
                </p>
              </div>
              <button onClick={() => setSupplierTrace(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            <div className="flex gap-2 border-b pb-2">
              <button type="button" onClick={() => setTraceTab('SUPPLIERS')} className={`px-3 py-1.5 rounded-lg font-semibold ${traceTab === 'SUPPLIERS' ? 'bg-[#12B8A6] text-white' : 'bg-slate-100 text-slate-600'}`}>
                Suppliers &amp; Purchase Batches ({supplierTrace.suppliers.length})
              </button>
              <button type="button" onClick={() => setTraceTab('MOVEMENTS')} className={`px-3 py-1.5 rounded-lg font-semibold ${traceTab === 'MOVEMENTS' ? 'bg-[#12B8A6] text-white' : 'bg-slate-100 text-slate-600'}`}>
                Stock Movements &amp; Transfers ({supplierTrace.movements.length})
              </button>
            </div>

            {supplierTrace.unattributedMessage && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
                {supplierTrace.unattributedMessage} ({supplierTrace.unattributedStockQty} legacy/opening units without supplier metadata).
              </div>
            )}

            {traceTab === 'SUPPLIERS' ? (
              <div className="space-y-2.5 max-h-80 overflow-y-auto">
                {supplierTrace.suppliers.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 border rounded-xl">Supplier information unavailable for this product.</div>
                ) : (
                  supplierTrace.suppliers.map((s, idx) => (
                    <div key={idx} className="p-3 rounded-xl border bg-[#F7F8FA] space-y-1.5">
                      <div className="flex justify-between font-bold">
                        <span>{s.supplierName} <span className="font-mono text-slate-400">({s.supplierCode})</span></span>
                        <span className="font-mono text-[#12B8A6]">{s.totalSuppliedQty} units · ₹{s.totalValue.toLocaleString('en-IN')}</span>
                      </div>
                      {s.records.map((rec, rIdx) => (
                        <div key={rIdx} className="flex justify-between text-[11px] text-slate-600">
                          <span>{new Date(rec.date).toLocaleDateString()} • Inv: {rec.supplierInvoiceNo} • {rec.branchName}{rec.batchNumber ? ` • Batch ${rec.batchNumber}` : ''}</span>
                          <span className="font-mono">{rec.quantity} @ ₹{rec.rate.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="border rounded-xl overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-[11px]">
                  <thead className="bg-[#F7F8FA] border-b text-slate-500">
                    <tr>
                      <th className="p-2 text-left">Date</th>
                      <th className="p-2 text-left">Type</th>
                      <th className="p-2 text-left">Location</th>
                      <th className="p-2 text-left">Supplier / Source</th>
                      <th className="p-2 text-right">Qty</th>
                      <th className="p-2 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {supplierTrace.movements.map((mv) => (
                      <tr key={mv.id}>
                        <td className="p-2">{new Date(mv.createdAt).toLocaleString()}</td>
                        <td className="p-2 font-mono">{mv.type}</td>
                        <td className="p-2">{mv.branch?.name}</td>
                        <td className="p-2">{mv.supplier?.name || mv.supplierName || mv.sourceLocation || 'Supplier information unavailable'}</td>
                        <td className="p-2 text-right font-mono">{Number(mv.quantity)}</td>
                        <td className="p-2 text-right font-mono font-semibold">{Number(mv.balanceAfter)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </Layout>
  );
}
