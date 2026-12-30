import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Coins, Layers, PackageCheck, Play, Plus, Wrench, X } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

const newKey = (p = 'prd') =>
  typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const STATUS_BADGE = {
  DRAFT: 'bg-slate-100 text-slate-600',
  PENDING_APPROVAL: 'bg-amber-50 text-amber-700',
  APPROVED: 'bg-sky-50 text-sky-700',
  MATERIALS_RESERVED: 'bg-indigo-50 text-indigo-700',
  IN_PRODUCTION: 'bg-blue-100 text-blue-800',
  PARTIALLY_COMPLETED: 'bg-teal-50 text-teal-700',
  COMPLETED: 'bg-emerald-50 text-emerald-700',
  CANCELLED: 'bg-rose-50 text-rose-700'
};

export default function ProductionOrdersPage() {
  const { user, branches, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;
  const warehouses = useMemo(() => (branches || []).filter((b) => b.branchType === 'WAREHOUSE' && b.isActive !== false), [branches]);

  const canApprove = isOwner || hasPermission?.('manufacturing.order_approve');

  const [orders, setOrders] = useState([]);
  const [boms, setBoms] = useState([]);
  const [products, setProducts] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create order modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    finishedProductId: '',
    bomId: '',
    warehouseId: '',
    plannedQty: 10,
    action: 'APPROVE',
    allowPartialMaterialIssue: false,
    remarks: ''
  });
  const [submitting, setSubmitting] = useState(false);

  // Consume / Return / Wastage Modal
  const [consumeTarget, setConsumeTarget] = useState(null);
  const [consumeRows, setConsumeRows] = useState([]);

  // Add Expense Modal
  const [expenseTarget, setExpenseTarget] = useState(null);
  const [expenseForm, setExpenseForm] = useState({
    costCategory: 'LABOUR',
    description: '',
    allocationMethod: 'PER_BATCH',
    allocationRate: '',
    hoursOrUnits: '',
    amount: '',
    alreadyInExpenses: false
  });

  // Complete & QC Modal
  const [completeTarget, setCompleteTarget] = useState(null);
  const [completeForm, setCompleteForm] = useState({
    acceptedQty: 0,
    rejectedQty: 0,
    reworkQty: 0,
    wastageQty: 0,
    rejectedScrapValue: 0,
    inspectionStatus: 'PASSED',
    inspectionNotes: '',
    markCompleted: true
  });

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [ordRes, bomRes, prodRes] = await Promise.all([
        api.get('/manufacturing/orders', { params: { status: statusFilter } }),
        api.get('/manufacturing/boms', { params: { activeOnly: 'true' } }),
        api.get('/products')
      ]);
      setOrders(ordRes.data || []);
      setBoms(bomRes.data || []);
      setProducts(prodRes.data || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load production orders');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const openCreateModal = () => {
    setError('');
    const firstBom = boms[0];
    setCreateForm({
      finishedProductId: firstBom?.finishedProductId || '',
      bomId: firstBom?.id || '',
      warehouseId: user?.assignedBranchId || warehouses[0]?.id || '',
      plannedQty: Number(firstBom?.outputQty || 10),
      action: canApprove ? 'APPROVE' : 'SUBMIT',
      allowPartialMaterialIssue: false,
      remarks: ''
    });
    setCreateOpen(true);
  };

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.post('/manufacturing/orders', {
        ...createForm,
        plannedQty: Number(createForm.plannedQty),
        idempotencyKey: newKey('ord')
      });
      setCreateOpen(false);
      setNotice(`Production Order ${data.order.orderNo} created (${data.order.status.replace(/_/g, ' ')}).`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to create production order');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransition = async (id, action) => {
    setError('');
    setNotice('');
    try {
      const { data } = await api.post(`/manufacturing/orders/${id}/transition`, { action });
      setNotice(`Production Order ${data.orderNo} -> ${data.status.replace(/_/g, ' ')}.`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || `Action ${action} failed`);
    }
  };

  const openConsumeModal = (ord) => {
    setError('');
    setConsumeTarget(ord);
    setConsumeRows(
      (ord.items || []).map((it) => ({
        rawMaterialId: it.rawMaterialId,
        name: it.rawMaterial?.name,
        unit: it.unitSymbol,
        requiredQty: Number(it.requiredQty),
        consumedQty: Number(it.consumedQty),
        avail: Number(it.availableWarehouseQty || 0),
        movementType: 'CONSUME',
        quantity: Math.max(0, Number(it.requiredQty) - Number(it.consumedQty)),
        wastageQty: 0,
        remarks: ''
      }))
    );
  };

  const submitConsume = async (e) => {
    e.preventDefault();
    setError('');
    const active = consumeRows.filter((r) => Number(r.quantity) > 0);
    if (!active.length) return setError('Specify quantity > 0 for at least one raw material.');
    setSubmitting(true);
    try {
      const { data } = await api.post(`/manufacturing/orders/${consumeTarget.id}/consume`, {
        idempotencyKey: newKey('con'),
        items: active.map((r) => ({
          rawMaterialId: r.rawMaterialId,
          movementType: r.movementType,
          quantity: Number(r.quantity),
          wastageQty: Number(r.wastageQty || 0),
          remarks: r.remarks
        }))
      });
      setConsumeTarget(null);
      setNotice(`Recorded material movements on ${data.order.orderNo}. Actual Material Cost: ₹${Number(data.order.actualMaterialCost).toFixed(2)}`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Material issue failed');
    } finally {
      setSubmitting(false);
    }
  };

  const submitExpense = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { data } = await api.post('/manufacturing/expenses', {
        productionOrderId: expenseTarget.id,
        costCategory: expenseForm.costCategory,
        description: expenseForm.description,
        allocationMethod: expenseForm.allocationMethod,
        ...(expenseForm.allocationRate !== '' ? { allocationRate: Number(expenseForm.allocationRate) } : {}),
        ...(expenseForm.hoursOrUnits !== '' ? { hoursOrUnits: Number(expenseForm.hoursOrUnits) } : {}),
        ...(expenseForm.amount !== '' ? { amount: Number(expenseForm.amount) } : {}),
        alreadyInExpenses: expenseForm.alreadyInExpenses
      });
      setExpenseTarget(null);
      setNotice(`Added ${data.expense.costCategory} overhead ₹${Number(data.expense.amount).toFixed(2)} to ${data.order.orderNo}.`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to add production expense');
    } finally {
      setSubmitting(false);
    }
  };

  const openCompleteModal = (ord) => {
    setError('');
    const rem = Math.max(0, Number(ord.plannedQty) - Number(ord.acceptedQty));
    setCompleteTarget(ord);
    setCompleteForm({
      acceptedQty: rem,
      rejectedQty: 0,
      reworkQty: 0,
      wastageQty: 0,
      rejectedScrapValue: 0,
      inspectionStatus: 'PASSED',
      inspectionNotes: '',
      markCompleted: true
    });
  };

  const submitComplete = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { data } = await api.post(`/manufacturing/orders/${completeTarget.id}/complete`, {
        ...completeForm,
        acceptedQty: Number(completeForm.acceptedQty),
        rejectedQty: Number(completeForm.rejectedQty),
        reworkQty: Number(completeForm.reworkQty),
        wastageQty: Number(completeForm.wastageQty),
        rejectedScrapValue: Number(completeForm.rejectedScrapValue || 0),
        idempotencyKey: newKey('cmp')
      });
      setCompleteTarget(null);
      setNotice(
        `Batch ${data.output.outputNo} completed! Added ${Number(data.output.acceptedQty)} accepted units into Finished Goods stock @ ₹${Number(data.output.unitCost).toFixed(2)}/unit.`
      );
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to complete production');
    } finally {
      setSubmitting(false);
    }
  };

  const bomsForProduct = boms.filter((b) => !createForm.finishedProductId || b.finishedProductId === createForm.finishedProductId);

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-5">
        <PageHeader
          badge="Batch Execution"
          title="Production Planning & Orders"
          subtitle="Plan batches from BOM, reserve & consume raw materials, allocate labour/utility overhead, and receive QC-accepted finished goods."
          actions={
            <button type="button" onClick={openCreateModal} disabled={!boms.length} className="erp-btn-primary disabled:opacity-50">
              <Plus className="w-4 h-4" /> New Production Order
            </button>
          }
        />

        <div className="flex flex-wrap gap-2 text-xs">
          {['ALL', 'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'IN_PRODUCTION', 'PARTIALLY_COMPLETED', 'COMPLETED'].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-xl font-semibold transition ${statusFilter === s ? 'bg-[#101827] text-white' : 'bg-white dark:bg-slate-900 border text-[#64748B]'}`}
            >
              {s.replace(/_/g, ' ')}
            </button>
          ))}
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && (
          <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#12B8A6]" /> {notice}
          </div>
        )}

        {loading ? (
          <div className="h-48 rounded-2xl bg-white border animate-pulse" />
        ) : orders.length === 0 ? (
          <div className="erp-card p-8 text-center text-xs text-[#64748B]">
            No production orders found. {!boms.length ? 'Create an active BOM recipe first.' : 'Create your first production order above.'}
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            {orders.map((ord) => (
              <div key={ord.id} className="erp-card p-5 space-y-3 hover:border-[#12B8A6]/40 transition">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-sm text-[#12B8A6]">{ord.orderNo}</span>
                      <span className="font-mono text-[11px] text-[#64748B]">Batch: {ord.batchCode}</span>
                      <StatusBadge status={ord.status} />
                      {ord.hasShortage && !['COMPLETED', 'CANCELLED'].includes(ord.status) && (
                        <StatusBadge status="FAILED" label="MATERIAL SHORTAGE" />
                      )}
                    </div>
                    <h3 className="font-display text-sm font-bold mt-1">
                      {ord.finishedProduct?.name} · Planned: {Number(ord.plannedQty)} {ord.finishedProduct?.unitSymbol} · Warehouse: {ord.warehouse?.name}
                    </h3>
                    <p className="text-[#64748B] mt-0.5">
                      BOM: {ord.bom?.bomCode} (v{ord.bom?.version}) · Accepted: <strong className="text-emerald-700">{Number(ord.acceptedQty)}</strong> · Rejected: <strong className="text-rose-600">{Number(ord.rejectedQty)}</strong> · Wastage: {Number(ord.wastageQty)}
                    </p>
                  </div>
                  <div className="text-right font-mono">
                    <div className="text-[11px] text-[#64748B]">Mat: ₹{Number(ord.actualMaterialCost).toFixed(2)} + Ovhd: ₹{Number(ord.totalOverheadCost).toFixed(2)}</div>
                    <div className="text-sm font-bold text-[#101827] dark:text-[#12B8A6]">Total: ₹{Number(ord.totalProductionCost).toFixed(2)} (₹{Number(ord.unitProductionCost).toFixed(2)}/unit)</div>
                  </div>
                </div>

                {/* Material Breakdown */}
                <div className="border rounded-xl overflow-x-auto">
                  <table className="w-full text-[11px]">
                    <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
                      <tr>
                        <th className="p-2 text-left">Raw Material</th>
                        <th className="p-2 text-right">Required</th>
                        <th className="p-2 text-right">Consumed</th>
                        <th className="p-2 text-right">Returned</th>
                        <th className="p-2 text-right">Warehouse Avail</th>
                        <th className="p-2 text-right">Shortage</th>
                        <th className="p-2 text-right">Mat Cost (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(ord.items || []).map((it) => (
                        <tr key={it.id}>
                          <td className="p-2 font-medium">{it.rawMaterial?.name}</td>
                          <td className="p-2 text-right font-mono">{Number(it.requiredQty)} {it.unitSymbol}</td>
                          <td className="p-2 text-right font-mono text-[#12B8A6]">{Number(it.consumedQty)}</td>
                          <td className="p-2 text-right font-mono">{Number(it.returnedQty)}</td>
                          <td className="p-2 text-right font-mono">{it.availableWarehouseQty}</td>
                          <td className={`p-2 text-right font-mono font-bold ${it.shortageQty > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                            {it.shortageQty > 0 ? it.shortageQty : 'OK'}
                          </td>
                          <td className="p-2 text-right font-mono">₹{Number(it.totalMaterialCost).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Workflow Buttons */}
                {!['COMPLETED', 'CANCELLED'].includes(ord.status) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {ord.status === 'DRAFT' && (
                      <button type="button" onClick={() => handleTransition(ord.id, 'SUBMIT')} className="px-3 py-1.5 rounded-xl border font-semibold">
                        Submit for Approval
                      </button>
                    )}
                    {['DRAFT', 'PENDING_APPROVAL'].includes(ord.status) && canApprove && (
                      <button type="button" onClick={() => handleTransition(ord.id, 'APPROVE')} className="px-3 py-1.5 rounded-xl bg-sky-600 text-white font-semibold inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve Order
                      </button>
                    )}
                    {['APPROVED', 'MATERIALS_RESERVED'].includes(ord.status) && (
                      <button type="button" onClick={() => handleTransition(ord.id, 'START')} className="px-3 py-1.5 rounded-xl bg-[#12B8A6] text-white font-semibold inline-flex items-center gap-1">
                        <Play className="w-3.5 h-3.5" /> Start Production
                      </button>
                    )}
                    {['APPROVED', 'MATERIALS_RESERVED', 'IN_PRODUCTION', 'PARTIALLY_COMPLETED'].includes(ord.status) && (
                      <>
                        <button type="button" onClick={() => openConsumeModal(ord)} className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-semibold inline-flex items-center gap-1">
                          <Layers className="w-3.5 h-3.5" /> Consume / Return Materials
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setExpenseTarget(ord);
                            setExpenseForm({ costCategory: 'LABOUR', description: '', allocationMethod: 'PER_BATCH', allocationRate: '', hoursOrUnits: '', amount: '', alreadyInExpenses: false });
                          }}
                          className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-semibold inline-flex items-center gap-1"
                        >
                          <Coins className="w-3.5 h-3.5 text-amber-600" /> Add Overhead Cost
                        </button>
                        <button type="button" onClick={() => openCompleteModal(ord)} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-semibold inline-flex items-center gap-1">
                          <PackageCheck className="w-3.5 h-3.5" /> Complete &amp; QC Output
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Order Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl border p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">New Production Order</h2>
              <button type="button" onClick={() => setCreateOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleCreateOrder} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Finished Product *</label>
                <select
                  required
                  value={createForm.finishedProductId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    const matchBom = boms.find((b) => b.finishedProductId === pid);
                    setCreateForm({ ...createForm, finishedProductId: pid, bomId: matchBom?.id || '' });
                  }}
                  className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]"
                >
                  {[...new Set(boms.map((b) => b.finishedProductId))].map((pid) => {
                    const p = products.find((x) => x.id === pid);
                    return <option key={pid} value={pid}>{p ? `${p.sku} — ${p.name}` : pid}</option>;
                  })}
                </select>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">BOM Recipe Version *</label>
                  <select required value={createForm.bomId} onChange={(e) => setCreateForm({ ...createForm, bomId: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]">
                    {bomsForProduct.map((b) => <option key={b.id} value={b.id}>{b.bomCode} (v{b.version}) — {b.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Production Warehouse *</label>
                  <select required value={createForm.warehouseId} onChange={(e) => setCreateForm({ ...createForm, warehouseId: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]">
                    {warehouses.map((w) => <option key={w.id} value={w.id}>{w.warehouseCode || w.branchCode} — {w.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Planned Output Quantity *</label>
                  <input required type="number" step="0.001" min="0.001" value={createForm.plannedQty} onChange={(e) => setCreateForm({ ...createForm, plannedQty: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Initial Action</label>
                  <select value={createForm.action} onChange={(e) => setCreateForm({ ...createForm, action: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]">
                    <option value="DRAFT">Save as Draft</option>
                    <option value="SUBMIT">Submit for Approval</option>
                    {canApprove && <option value="APPROVE">Approve Immediately</option>}
                  </select>
                </div>
              </div>
              <input placeholder="Batch Remarks" value={createForm.remarks} onChange={(e) => setCreateForm({ ...createForm, remarks: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">{submitting ? 'Creating...' : 'Create Order'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Consume / Return Material Modal */}
      {consumeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border p-6 space-y-4 text-xs my-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Issue / Return Raw Materials — {consumeTarget.orderNo}</h2>
              <button type="button" onClick={() => setConsumeTarget(null)}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={submitConsume} className="space-y-3">
              <div className="border rounded-xl overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                    <tr>
                      <th className="p-2.5 text-left">Material</th>
                      <th className="p-2.5 text-right">Wh Stock</th>
                      <th className="p-2.5 text-left">Type</th>
                      <th className="p-2.5 text-right">Qty</th>
                      <th className="p-2.5 text-right">Wastage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {consumeRows.map((r, idx) => (
                      <tr key={r.rawMaterialId}>
                        <td className="p-2.5 font-semibold">{r.name} <span className="font-mono text-slate-400">({r.unit})</span></td>
                        <td className="p-2.5 text-right font-mono">{r.avail}</td>
                        <td className="p-2.5">
                          <select value={r.movementType} onChange={(e) => setConsumeRows(consumeRows.map((x, i) => (i === idx ? { ...x, movementType: e.target.value } : x)))} className="h-8 px-2 rounded border bg-[#F7F8FA]">
                            <option value="CONSUME">Consume</option>
                            <option value="RETURN">Return Unused</option>
                            <option value="WASTAGE">Wastage</option>
                          </select>
                        </td>
                        <td className="p-2.5 text-right">
                          <input type="number" step="0.001" min="0" value={r.quantity} onChange={(e) => setConsumeRows(consumeRows.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))} className="w-24 h-8 px-2 text-right rounded border bg-[#F7F8FA]" />
                        </td>
                        <td className="p-2.5 text-right">
                          <input type="number" step="0.001" min="0" value={r.wastageQty} onChange={(e) => setConsumeRows(consumeRows.map((x, i) => (i === idx ? { ...x, wastageQty: e.target.value } : x)))} className="w-20 h-8 px-2 text-right rounded border bg-[#F7F8FA]" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setConsumeTarget(null)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-indigo-600 text-white font-semibold">{submitting ? 'Updating...' : 'Record Material Entry'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Production Expense Modal */}
      {expenseTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Add Production Overhead — {expenseTarget.orderNo}</h2>
              <button type="button" onClick={() => setExpenseTarget(null)}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={submitExpense} className="space-y-3">
              <select value={expenseForm.costCategory} onChange={(e) => setExpenseForm({ ...expenseForm, costCategory: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
                {['LABOUR', 'WAGES', 'MACHINE', 'ELECTRICITY', 'FUEL', 'RENT', 'MAINTENANCE', 'PACKAGING', 'TRANSPORT', 'JOB_WORK', 'QC', 'OTHER'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input required placeholder="Description (e.g. Shift Labour Wages)" value={expenseForm.description} onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
              <select value={expenseForm.allocationMethod} onChange={(e) => setExpenseForm({ ...expenseForm, allocationMethod: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
                <option value="PER_BATCH">Per Batch (Direct Amount)</option>
                <option value="PER_UNIT">Per Unit Rate × Units</option>
                <option value="PER_HOUR">Per Hour Rate × Hours</option>
                <option value="PERCENT_MATERIAL">% of Material Cost</option>
                <option value="CUSTOM">Custom Fixed</option>
              </select>
              {['PER_BATCH', 'CUSTOM'].includes(expenseForm.allocationMethod) ? (
                <input required type="number" step="0.01" min="0.01" placeholder="Total Amount (₹)" value={expenseForm.amount} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <input required type="number" step="0.01" placeholder="Rate / %" value={expenseForm.allocationRate} onChange={(e) => setExpenseForm({ ...expenseForm, allocationRate: e.target.value })} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                  <input type="number" step="0.01" placeholder="Hours / Units" value={expenseForm.hoursOrUnits} onChange={(e) => setExpenseForm({ ...expenseForm, hoursOrUnits: e.target.value })} className="h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                </div>
              )}
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={expenseForm.alreadyInExpenses} onChange={(e) => setExpenseForm({ ...expenseForm, alreadyInExpenses: e.target.checked })} />
                <span>Already recorded in Company Expenses (avoid double-counting in P&amp;L)</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setExpenseTarget(null)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-amber-600 text-white font-semibold">Save Overhead</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Complete Production & QC Modal */}
      {completeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Complete Production &amp; QC — {completeTarget.orderNo}</h2>
                <p className="text-slate-500">Only Accepted Units enter Finished Goods sellable stock.</p>
              </div>
              <button type="button" onClick={() => setCompleteTarget(null)}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={submitComplete} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-emerald-700">Accepted Qty (Adds Stock) *</label>
                  <input required type="number" step="0.001" min="0" value={completeForm.acceptedQty} onChange={(e) => setCompleteForm({ ...completeForm, acceptedQty: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA] font-bold" />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-rose-600">Rejected Qty (Excluded)</label>
                  <input type="number" step="0.001" min="0" value={completeForm.rejectedQty} onChange={(e) => setCompleteForm({ ...completeForm, rejectedQty: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Rework Qty</label>
                  <input type="number" step="0.001" min="0" value={completeForm.reworkQty} onChange={(e) => setCompleteForm({ ...completeForm, reworkQty: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Wastage Qty</label>
                  <input type="number" step="0.001" min="0" value={completeForm.wastageQty} onChange={(e) => setCompleteForm({ ...completeForm, wastageQty: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">QC Inspection Status</label>
                  <select value={completeForm.inspectionStatus} onChange={(e) => setCompleteForm({ ...completeForm, inspectionStatus: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]">
                    <option value="PASSED">Passed</option>
                    <option value="PARTIAL_PASS">Partial Pass</option>
                    <option value="PENDING_REWORK">Pending Rework</option>
                    <option value="FAILED">Failed</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Scrap Recovery Value (₹)</label>
                  <input type="number" step="0.01" min="0" value={completeForm.rejectedScrapValue} onChange={(e) => setCompleteForm({ ...completeForm, rejectedScrapValue: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
                </div>
              </div>
              <input placeholder="QC Inspection Notes" value={completeForm.inspectionNotes} onChange={(e) => setCompleteForm({ ...completeForm, inspectionNotes: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border bg-[#F7F8FA]" />
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={completeForm.markCompleted} onChange={(e) => setCompleteForm({ ...completeForm, markCompleted: e.target.checked })} />
                <span>Mark Production Order fully Completed</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCompleteTarget(null)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-emerald-600 text-white font-semibold">Complete &amp; Receive Finished Goods</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
