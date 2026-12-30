import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, Building2, Edit3, Eye, Plus, Power, PowerOff, Users, Warehouse, X } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

const INDIAN_STATES = [
  { code: '08', name: 'Rajasthan' },
  { code: '07', name: 'Delhi' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '24', name: 'Gujarat' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '06', name: 'Haryana' }
];

const emptyBranchForm = (company) => ({
  branchType: 'REGULAR',
  name: '',
  address: '',
  contactNumber: company?.mobile || '',
  email: '',
  managerName: '',
  gstin: company?.gstin || '',
  state: company?.state || 'Rajasthan',
  stateCode: company?.stateCode || '08',
  city: company?.city || '',
  pinCode: company?.pinCode || '',
  storageCapacity: '',
  openingDate: new Date().toISOString().slice(0, 10)
});

export default function BranchesPage() {
  const { company, hydrateMe } = useAuth();
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(true);
  const [modalMode, setModalMode] = useState(null); // null | 'create' | 'edit'
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(() => emptyBranchForm(company));
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [convertTarget, setConvertTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadBranches = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/branches', { params: { includeInactive: showInactive } });
      setBranches(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load branches');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBranches();
  }, [showInactive]); // eslint-disable-line react-hooks/exhaustive-deps

  const openCreate = () => {
    setError('');
    setEditingId(null);
    setForm(emptyBranchForm(company));
    setModalMode('create');
  };

  const openEdit = (branch) => {
    setError('');
    setEditingId(branch.id);
    setForm({
      branchType: branch.branchType || 'REGULAR',
      name: branch.name || '',
      address: branch.address || '',
      contactNumber: branch.contactNumber || '',
      email: branch.email || '',
      managerName: branch.managerName || '',
      gstin: branch.gstin || '',
      state: branch.state || 'Rajasthan',
      stateCode: branch.stateCode || '08',
      city: branch.city || '',
      pinCode: branch.pinCode || '',
      storageCapacity: branch.storageCapacity || '',
      openingDate: branch.openingDate ? String(branch.openingDate).slice(0, 10) : ''
    });
    setModalMode('edit');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (modalMode === 'create') {
        await api.post('/branches', form);
      } else {
        await api.patch(`/branches/${editingId}`, form);
      }
      setModalMode(null);
      await Promise.all([loadBranches(), hydrateMe()]);
    } catch (err) {
      const details = err.response?.data?.error?.details;
      setError(details?.[0]?.message || err.response?.data?.error?.message || 'Failed to save branch');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async () => {
    if (!confirmTarget) return;
    setSaving(true);
    setError('');
    try {
      const endpoint = confirmTarget.isActive
        ? `/branches/${confirmTarget.id}/deactivate`
        : `/branches/${confirmTarget.id}/activate`;
      await api.patch(endpoint);
      setConfirmTarget(null);
      await Promise.all([loadBranches(), hydrateMe()]);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Status update failed');
      setConfirmTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const handleConvertType = async () => {
    if (!convertTarget) return;
    setSaving(true);
    setError('');
    try {
      const targetType = convertTarget.branchType === 'WAREHOUSE' ? 'REGULAR' : 'WAREHOUSE';
      await api.post(`/branches/${convertTarget.id}/convert-type`, { targetType, confirm: true });
      setConvertTarget(null);
      await Promise.all([loadBranches(), hydrateMe()]);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Branch conversion failed');
      setConvertTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const filtered = branches.filter((b) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      b.name.toLowerCase().includes(q) ||
      b.branchCode.toLowerCase().includes(q) ||
      b.city.toLowerCase().includes(q)
    );
  });

  return (
    <OwnerLayout searchQuery={search} onSearchChange={setSearch}>
      <div className="space-y-6 max-w-7xl mx-auto">
        <PageHeader
          badge="Network Topology"
          title="Branch Management"
          subtitle="Create, edit, monitor, and soft-deactivate company branches and warehouses with preserved audit history."
          actions={
            <>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#64748B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showInactive}
                  onChange={(e) => setShowInactive(e.target.checked)}
                  className="rounded border-slate-300 accent-[#12B8A6]"
                />
                Show deactivated
              </label>
              <button
                type="button"
                onClick={openCreate}
                className="erp-btn-primary"
              >
                <Plus className="w-4 h-4" /> Add Branch
              </button>
            </>
          }
        />

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>
        )}

        {loading ? (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-52 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Building2 className="w-6 h-6" />}
            title="No Branches Found"
            description="Add your first branch to start managing isolated branch inventory, billing, and employees."
            action={
              <button onClick={openCreate} className="erp-btn-primary">
                + Add Branch
              </button>
            }
          />
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((b) => (
              <div
                key={b.id}
                className={`erp-card p-5 flex flex-col justify-between space-y-4 hover:border-[#12B8A6]/40 transition ${
                  b.isActive ? '' : 'opacity-75'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`font-mono text-xs font-bold px-2.5 py-1 rounded-lg ${b.branchType === 'WAREHOUSE' ? 'bg-[#101827] text-[#D6B46A]' : 'bg-[#101827] text-[#12B8A6]'}`}>
                        {b.branchType === 'WAREHOUSE' ? (b.warehouseCode || b.branchCode) : b.branchCode}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${b.branchType === 'WAREHOUSE' ? 'bg-[#D6B46A]/15 text-[#9a7830]' : 'bg-slate-100 text-[#64748B]'}`}>
                        {b.branchType === 'WAREHOUSE' ? <><Warehouse className="w-3 h-3" /> Warehouse</> : 'Regular Branch'}
                      </span>
                    </div>
                    <StatusBadge status={b.isActive ? 'ACTIVE' : 'CANCELLED'} label={b.isActive ? 'Active' : 'Deactivated'} />
                  </div>

                  <div>
                    <h3 className="font-display font-bold text-base text-[#101827] dark:text-white">{b.name}</h3>
                    <p className="text-xs text-[#64748B] mt-0.5">{b.city}, {b.state} ({b.stateCode}) • {b.pinCode}</p>
                    {b.managerName && <p className="text-xs text-[#64748B] mt-0.5">Manager: {b.managerName}</p>}
                    {b.branchType === 'WAREHOUSE' && b.storageCapacity && (
                      <p className="text-[11px] text-[#12B8A6] font-medium mt-0.5">Capacity: {b.storageCapacity}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                      <div className="text-[10px] text-[#64748B]">Sales</div>
                      <div className="font-bold">₹{(b.metrics?.totalSales || 0).toLocaleString('en-IN')}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
                      <div className="text-[10px] text-[#64748B]">Stock Value</div>
                      <div className="font-bold">₹{(b.metrics?.stockValue || 0).toLocaleString('en-IN')}</div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <Users className="w-3.5 h-3.5" /> {b.metrics?.employeeCount || 0} Staff
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConvertTarget(b)}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-indigo-600"
                      title={b.branchType === 'WAREHOUSE' ? 'Convert to Regular Branch' : 'Convert to Warehouse'}
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(b)}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600"
                      title="Edit branch"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmTarget(b)}
                      className={`p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 ${b.isActive ? 'text-rose-600' : 'text-emerald-600'}`}
                      title={b.isActive ? 'Deactivate branch' : 'Activate branch'}
                    >
                      {b.isActive ? <PowerOff className="w-3.5 h-3.5" /> : <Power className="w-3.5 h-3.5" />}
                    </button>
                    <Link
                      to={`/owner/branches/${b.id}`}
                      className="px-3 py-1.5 rounded-lg bg-[#12B8A6] hover:bg-[#0e9f90] text-white font-semibold inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" /> View Details
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add / Edit Branch Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{modalMode === 'create' ? 'Add New Branch' : 'Edit Branch Details'}</h2>
              <button type="button" onClick={() => setModalMode(null)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3">
              {modalMode === 'create' && (
                <div className="grid sm:grid-cols-2 gap-3 bg-[#F7F8FA] dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Branch Type *</label>
                    <select
                      value={form.branchType}
                      onChange={(e) => setForm({ ...form, branchType: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold outline-none focus:border-[#12B8A6]"
                    >
                      <option value="REGULAR">Regular Branch (Retail / Store)</option>
                      <option value="WAREHOUSE">Warehouse (Central Distribution Hub)</option>
                    </select>
                  </div>
                  {form.branchType === 'WAREHOUSE' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">Storage Capacity (Optional)</label>
                      <input
                        value={form.storageCapacity}
                        onChange={(e) => setForm({ ...form, storageCapacity: e.target.value })}
                        placeholder="e.g. 15,000 sq.ft / 10,000 units"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none focus:border-[#12B8A6]"
                      />
                    </div>
                  )}
                </div>
              )}
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">{form.branchType === 'WAREHOUSE' ? 'Warehouse Name *' : 'Branch Name *'}</label>
                  <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none focus:border-[#12B8A6]" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Contact Number *</label>
                  <input required value={form.contactNumber} onChange={(e) => setForm({ ...form, contactNumber: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none focus:border-[#12B8A6]" />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Branch Address *</label>
                <input required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none focus:border-[#12B8A6]" />
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">State *</label>
                  <select
                    value={form.stateCode}
                    onChange={(e) => {
                      const st = INDIAN_STATES.find((s) => s.code === e.target.value);
                      setForm({ ...form, stateCode: e.target.value, state: st?.name || 'Rajasthan' });
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none focus:border-[#12B8A6]"
                  >
                    {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">City *</label>
                  <input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none focus:border-[#12B8A6]" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">PIN Code *</label>
                  <input required value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none focus:border-[#12B8A6]" />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Branch Email</label>
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none focus:border-[#12B8A6]" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Branch Manager (Optional)</label>
                  <input value={form.managerName} onChange={(e) => setForm({ ...form, managerName: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none focus:border-[#12B8A6]" />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Branch GSTIN (If Applicable)</label>
                  <input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs uppercase outline-none focus:border-[#12B8A6]" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Opening Date</label>
                  <input type="date" value={form.openingDate} onChange={(e) => setForm({ ...form, openingDate: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none focus:border-[#12B8A6]" />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3">
                <button type="button" onClick={() => setModalMode(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">
                  Cancel
                </button>
                <button disabled={saving} type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] hover:bg-[#0e9f90] text-white text-xs font-semibold disabled:opacity-60">
                  {saving ? 'Saving...' : modalMode === 'create' ? 'Create Branch' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={confirmTarget?.isActive ? `Deactivate ${confirmTarget?.name}?` : `Reactivate ${confirmTarget?.name}?`}
        message={
          confirmTarget?.isActive
            ? 'Historical invoices, purchases, and financial ledgers are permanently preserved. Staff will not be able to transact in a deactivated branch.'
            : 'This branch will become active again for billing and inventory operations.'
        }
        confirmLabel={confirmTarget?.isActive ? 'Deactivate Branch' : 'Activate Branch'}
        confirmTone={confirmTarget?.isActive ? 'danger' : 'primary'}
        loading={saving}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={handleToggleActive}
      />

      <ConfirmDialog
        open={Boolean(convertTarget)}
        title={`Convert ${convertTarget?.name} to ${convertTarget?.branchType === 'WAREHOUSE' ? 'Regular Branch' : 'Warehouse'}?`}
        message={
          convertTarget?.branchType === 'WAREHOUSE'
            ? 'Converting a Warehouse to a Regular Branch requires zero pending requests, dispatches in transit, or unresolved discrepancies.'
            : 'Converting a Regular Branch to a Warehouse generates a unique WH-XXX code and enables warehouse stock distribution. Branches with existing retail invoices cannot be converted.'
        }
        confirmLabel="Confirm Conversion"
        confirmTone="primary"
        loading={saving}
        onCancel={() => setConvertTarget(null)}
        onConfirm={handleConvertType}
      />
    </OwnerLayout>
  );
}
