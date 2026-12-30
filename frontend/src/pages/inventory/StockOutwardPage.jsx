import React, { useEffect, useState } from 'react';
import { ArrowUpFromLine, CheckCircle2 } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';

export default function StockOutwardPage() {
  const { user, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;
  const canManualAdd = isOwner || isWarehouse || hasPermission?.('inventory.manual_adjust_add');
  const [products, setProducts] = useState([]);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [form, setForm] = useState({
    productId: '',
    direction: 'SUBTRACT',
    quantity: '',
    reason: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/products').then(({ data }) => {
      setProducts(data);
      if (data[0]) setForm((p) => ({ ...p, productId: data[0].id }));
    }).catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setMsg('');
    setError('');
    try {
      const { data } = await api.post('/inventory/adjust', { ...form, idempotencyKey });
      setMsg(`Adjustment recorded! Updated balance: ${Number(data.inventory.quantity)}`);
      setForm((p) => ({ ...p, quantity: '', reason: '' }));
      setIdempotencyKey(crypto.randomUUID());
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Stock adjustment failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-2xl mx-auto space-y-5">
        <PageHeader
          badge="Inventory Audit"
          title="Stock Outward & Adjustments"
          subtitle="Record damaged, lost, returned, or audit-corrected stock with mandatory audit reason."
        />

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {msg && (
          <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#12B8A6]" /> {msg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="erp-card p-6 space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-[#64748B] mb-1.5">Product <span className="text-rose-500">*</span></label>
            <select required value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })} className="erp-input">
              {products.map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
            </select>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#64748B] mb-1.5">Adjustment Type</label>
              <select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value })} className="erp-input">
                <option value="SUBTRACT">Stock Outward / Deduct (Damaged, Lost, Correction)</option>
                {canManualAdd && <option value="ADD">Stock Recovery / Add (Found / Correction)</option>}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#64748B] mb-1.5">Quantity <span className="text-rose-500">*</span></label>
              <input required type="number" step="0.001" min="0.001" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className="erp-input" />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#64748B] mb-1.5">Audit Reason <span className="text-rose-500">*</span></label>
            <textarea required rows={3} placeholder="Explain why stock is being adjusted..." value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="erp-input h-auto py-2.5" />
          </div>

          <button disabled={submitting} type="submit" className="erp-btn-primary w-full h-11 disabled:opacity-60">
            <ArrowUpFromLine className="w-4 h-4" /> {submitting ? 'Recording...' : 'Record Authorized Adjustment'}
          </button>
        </form>
      </div>
    </Layout>
  );
}
