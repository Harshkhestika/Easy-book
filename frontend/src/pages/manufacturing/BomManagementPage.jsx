import React, { useEffect, useState } from 'react';
import { CheckCircle2, Layers, Plus, Trash2, X } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatBaseConversionPreview, getProductUnitOptions } from '../../utils/unitOptions.js';

export default function BomManagementPage() {
  const { user } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;

  const [boms, setBoms] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [openModal, setOpenModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    finishedProductId: '',
    name: '',
    outputQty: 1,
    instructions: '',
    isDefault: true,
    items: [{ rawMaterialId: '', requiredQty: 1, unitSymbol: '', wastagePercent: 0, isOptional: false, itemRole: 'RAW_MATERIAL' }]
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [bomRes, prodRes] = await Promise.all([api.get('/manufacturing/boms'), api.get('/products')]);
      setBoms(bomRes.data || []);
      setProducts(prodRes.data || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load BOMs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const finishedProducts = products.filter((p) => ['FINISHED_PRODUCT', 'SEMI_FINISHED', 'TRADING_GOOD'].includes(p.productClass));
  const rawMaterialPool = products.filter((p) => ['RAW_MATERIAL', 'PACKAGING_MATERIAL', 'CONSUMABLE', 'SEMI_FINISHED'].includes(p.productClass));
  const selectableRaw = rawMaterialPool.length ? rawMaterialPool : products;

  const handleSaveBom = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const validItems = form.items.filter((i) => i.rawMaterialId && Number(i.requiredQty) > 0);
      if (!validItems.length) throw new Error('Add at least one raw material item.');
      const { data } = await api.post('/manufacturing/boms', {
        ...form,
        outputQty: Number(form.outputQty),
        items: validItems.map((i) => ({
          rawMaterialId: i.rawMaterialId,
          requiredQty: Number(i.requiredQty),
          unitSymbol: i.unitSymbol || undefined,
          wastagePercent: Number(i.wastagePercent || 0),
          isOptional: Boolean(i.isOptional),
          itemRole: i.itemRole
        }))
      });
      setOpenModal(false);
      setNotice(`BOM ${data.bomCode} (v${data.version}) saved for ${data.finishedProduct?.name}.`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to save BOM');
    } finally {
      setSaving(false);
    }
  };

  const setDefaultBom = async (id) => {
    try {
      await api.patch(`/manufacturing/boms/${id}`, { isDefault: true });
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to set default BOM');
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-5">
        <PageHeader
          badge="Engineering & Costing"
          title="Bill of Materials (BOM)"
          subtitle="Versioned production recipes with raw materials, wastage %, unit conversions, and live material costing."
          actions={
            <button
              type="button"
              onClick={() => {
                setError('');
                setForm({
                  finishedProductId: finishedProducts[0]?.id || products[0]?.id || '',
                  name: '',
                  outputQty: 1,
                  instructions: '',
                  isDefault: true,
                  items: [{ rawMaterialId: selectableRaw[0]?.id || '', requiredQty: 1, unitSymbol: '', wastagePercent: 0, isOptional: false, itemRole: 'RAW_MATERIAL' }]
                });
                setOpenModal(true);
              }}
              className="erp-btn-primary"
            >
              <Plus className="w-4 h-4" /> Create BOM Recipe
            </button>
          }
        />

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && (
          <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#12B8A6]" /> {notice}
          </div>
        )}

        {loading ? (
          <div className="h-48 rounded-2xl bg-white border animate-pulse" />
        ) : boms.length === 0 ? (
          <div className="erp-card p-8 text-center text-xs text-[#64748B]">
            No Bills of Materials created yet. Create a BOM linking Finished Goods with Raw Materials to start manufacturing.
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4 text-xs">
            {boms.map((b) => (
              <div key={b.id} className="erp-card p-5 space-y-3 hover:border-[#12B8A6]/40 transition">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#12B8A6]">{b.bomCode}</span>
                      <span className="px-2 py-0.5 rounded bg-[#F7F8FA] font-semibold">v{b.version}</span>
                      {b.isDefault && <span className="px-2 py-0.5 rounded bg-[#101827] text-[#D6B46A] font-bold">DEFAULT</span>}
                    </div>
                    <h3 className="font-display text-sm font-bold mt-1">{b.name}</h3>
                    <p className="text-[#64748B]">
                      Finished Good: <strong className="text-[#101827] dark:text-slate-200">{b.finishedProduct?.name}</strong> (Batch Output: {Number(b.outputQty)} {b.finishedProduct?.unitSymbol})
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-[#64748B]">Est. Material Cost / Unit</p>
                    <p className="text-base font-bold font-mono text-[#12B8A6]">₹{b.estimatedUnitMaterialCost.toFixed(2)}</p>
                    {!b.isDefault && (
                      <button type="button" onClick={() => setDefaultBom(b.id)} className="mt-1 text-[11px] text-[#12B8A6] font-semibold hover:underline">
                        Set as Default
                      </button>
                    )}
                  </div>
                </div>

                <div className="border rounded-xl overflow-hidden">
                  <table className="w-full text-[11px]">
                    <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
                      <tr>
                        <th className="p-2 text-left">Material</th>
                        <th className="p-2 text-left">Role</th>
                        <th className="p-2 text-right">Req Qty</th>
                        <th className="p-2 text-right">Wastage %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(b.items || []).map((it) => (
                        <tr key={it.id}>
                          <td className="p-2 font-medium">{it.rawMaterial?.name}</td>
                          <td className="p-2 text-slate-400">{it.itemRole}</td>
                          <td className="p-2 text-right font-mono">{Number(it.requiredQty)} {it.unitSymbol}</td>
                          <td className="p-2 text-right font-mono">{Number(it.wastagePercent)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {openModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border p-6 shadow-2xl my-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Create Bill of Materials (BOM)</h2>
              <button type="button" onClick={() => setOpenModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveBom} className="space-y-4">
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Finished Product *</label>
                  <select required value={form.finishedProductId} onChange={(e) => setForm({ ...form, finishedProductId: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
                    {(finishedProducts.length ? finishedProducts : products).map((p) => (
                      <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">BOM Recipe Name *</label>
                  <input required placeholder="e.g. Standard Batch Formula" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Batch Output Qty *</label>
                  <input required type="number" step="0.001" min="0.001" value={form.outputQty} onChange={(e) => setForm({ ...form, outputQty: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Raw Materials / Ingredients</span>
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, items: [...p.items, { rawMaterialId: '', requiredQty: 1, unitSymbol: '', wastagePercent: 0, isOptional: false, itemRole: 'RAW_MATERIAL' }] }))}
                    className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#12B8A6] font-semibold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Material
                  </button>
                </div>

                <div className="border rounded-xl divide-y">
                  {form.items.map((row, idx) => {
                    const rm = products.find((p) => p.id === row.rawMaterialId);
                    const uOpts = getProductUnitOptions(rm);
                    const selU = row.unitSymbol || rm?.unitSymbol || 'PCS';
                    return (
                      <div key={idx} className="p-2.5 space-y-1">
                        <div className="grid grid-cols-12 gap-2 items-center">
                          <select
                            required
                            value={row.rawMaterialId}
                            onChange={(e) => {
                              const np = products.find((x) => x.id === e.target.value);
                              setForm((prev) => ({
                                ...prev,
                                items: prev.items.map((r, i) => (i === idx ? { ...r, rawMaterialId: e.target.value, unitSymbol: np?.unitSymbol || '' } : r))
                              }));
                            }}
                            className="col-span-4 h-9 px-2 rounded-lg border bg-white"
                          >
                            <option value="">-- Raw Material --</option>
                            {selectableRaw.map((m) => <option key={m.id} value={m.id}>{m.sku} — {m.name}</option>)}
                          </select>
                          <input
                            type="number"
                            step="0.0001"
                            min="0.0001"
                            placeholder="Qty"
                            value={row.requiredQty}
                            onChange={(e) => setForm((prev) => ({ ...prev, items: prev.items.map((r, i) => (i === idx ? { ...r, requiredQty: e.target.value } : r)) }))}
                            className="col-span-2 h-9 px-2 rounded-lg border bg-white"
                          />
                          <select
                            value={selU}
                            onChange={(e) => setForm((prev) => ({ ...prev, items: prev.items.map((r, i) => (i === idx ? { ...r, unitSymbol: e.target.value } : r)) }))}
                            className="col-span-2 h-9 px-1.5 rounded-lg border bg-white"
                          >
                            {uOpts.length ? uOpts.map((u) => <option key={u.unitSymbol} value={u.unitSymbol}>{u.unitSymbol}</option>) : <option value="PCS">PCS</option>}
                          </select>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="90"
                            title="Expected Wastage %"
                            placeholder="Waste %"
                            value={row.wastagePercent}
                            onChange={(e) => setForm((prev) => ({ ...prev, items: prev.items.map((r, i) => (i === idx ? { ...r, wastagePercent: e.target.value } : r)) }))}
                            className="col-span-1 h-9 px-1.5 rounded-lg border bg-white"
                          />
                          <select
                            value={row.itemRole}
                            onChange={(e) => setForm((prev) => ({ ...prev, items: prev.items.map((r, i) => (i === idx ? { ...r, itemRole: e.target.value } : r)) }))}
                            className="col-span-2 h-9 px-1.5 rounded-lg border bg-white text-[11px]"
                          >
                            <option value="RAW_MATERIAL">Raw Material</option>
                            <option value="PACKAGING">Packaging</option>
                            <option value="CONSUMABLE">Consumable</option>
                            <option value="SEMI_FINISHED">Semi-Finished</option>
                          </select>
                          <button type="button" disabled={form.items.length === 1} onClick={() => setForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))} className="col-span-1 flex justify-center text-rose-500 disabled:opacity-30">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        {rm && <div className="text-[10px] font-mono text-slate-400">Base Qty: {formatBaseConversionPreview(rm, row.requiredQty, selU)}</div>}
                      </div>
                    );
                  })}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />
                <span>Set as Default active BOM for this Finished Product</span>
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => setOpenModal(false)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">{saving ? 'Saving...' : 'Save BOM Recipe'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
