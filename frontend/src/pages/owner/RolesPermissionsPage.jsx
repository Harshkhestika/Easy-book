import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2, Copy, Edit3, Plus, Shield, ShieldCheck, ShieldOff, Trash2, Users, X
} from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { api } from '../../services/api.js';

const MODULE_LABELS = {
  dashboard: 'Dashboard & Stats',
  billing: 'Billing & Sales',
  inventory: 'Products & Inventory',
  purchases: 'Purchase & Suppliers',
  warehouse: 'Warehouse Operations',
  warehouse_dispatch: 'Warehouse & External Dispatch',
  stock_inward: 'Bulk & Single Stock Inward',
  units: 'Product Unit Conversions',
  manufacturing: 'Factory & Manufacturing',
  staff: 'Branch Staff Management',
  expenses: 'Expenses',
  reports: 'Reports & Accounting',
  settings: 'Settings & Roles',
  hr_attendance: 'HR · Attendance & Approvals',
  hr_leave: 'HR · Leaves & Balances',
  hr_salary: 'HR · Salary, Advances & Payroll',
  hr_settings: 'HR · Holidays, Offs & Policies'
};

export default function RolesPermissionsPage() {
  const [roles, setRoles] = useState([]);
  const [presets, setPresets] = useState([]);
  const [catalogue, setCatalogue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    applicableBranchType: 'BOTH',
    isActive: true,
    permissionKeys: []
  });

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [reassignRoleId, setReassignRoleId] = useState('');

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [rolesRes, catRes] = await Promise.all([
        api.get('/roles'),
        api.get('/staff/permissions/catalogue')
      ]);
      setRoles(rolesRes.data?.roles || []);
      setPresets(rolesRes.data?.presets || []);
      setCatalogue(catRes.data || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load roles & permissions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const groupedPerms = useMemo(() => {
    const map = {};
    for (const p of catalogue) {
      if (!map[p.module]) map[p.module] = [];
      map[p.module].push(p);
    }
    return map;
  }, [catalogue]);

  const openCreate = (preset = null) => {
    setError('');
    setEditingRole(null);
    setForm({
      name: preset ? preset.name : '',
      description: preset ? preset.description : '',
      applicableBranchType: preset ? preset.applicableBranchType : 'BOTH',
      isActive: true,
      permissionKeys: preset ? [...preset.permissionKeys] : ['dashboard.view']
    });
    setModalOpen(true);
  };

  const openEdit = (role) => {
    setError('');
    setEditingRole(role);
    setForm({
      name: role.name,
      description: role.description || '',
      applicableBranchType: role.applicableBranchType || 'BOTH',
      isActive: role.isActive,
      permissionKeys: [...(role.permissionKeys || [])]
    });
    setModalOpen(true);
  };

  const togglePerm = (key) => {
    setForm((prev) => ({
      ...prev,
      permissionKeys: prev.permissionKeys.includes(key)
        ? prev.permissionKeys.filter((k) => k !== key)
        : [...prev.permissionKeys, key]
    }));
  };

  const toggleModuleAll = (modKeys) => {
    const allSelected = modKeys.every((k) => form.permissionKeys.includes(k));
    setForm((prev) => ({
      ...prev,
      permissionKeys: allSelected
        ? prev.permissionKeys.filter((k) => !modKeys.includes(k))
        : Array.from(new Set([...prev.permissionKeys, ...modKeys]))
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      if (editingRole) {
        await api.patch(`/roles/${editingRole.id}`, form);
        setNotice(`Role "${form.name}" updated and synced to assigned staff.`);
      } else {
        await api.post('/roles', form);
        setNotice(`Custom role "${form.name}" created.`);
      }
      setModalOpen(false);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to save role');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (role) => {
    setError('');
    setNotice('');
    try {
      const { data } = await api.post(`/roles/${role.id}/duplicate`);
      setNotice(`Duplicated role as "${data.name}".`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to duplicate role');
    }
  };

  const handleToggleActive = async (role) => {
    setError('');
    setNotice('');
    try {
      await api.patch(`/roles/${role.id}`, { isActive: !role.isActive });
      setNotice(`Role "${role.name}" ${role.isActive ? 'deactivated' : 'activated'}.`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update role status');
    }
  };

  const handleConfirmDelete = async (e) => {
    e.preventDefault();
    if (!deleteTarget) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await api.delete(`/roles/${deleteTarget.id}`, {
        data: { reassignToRoleId: reassignRoleId || null }
      });
      setNotice(`Role "${deleteTarget.name}" deleted cleanly.`);
      setDeleteTarget(null);
      setReassignRoleId('');
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to delete role');
    } finally {
      setSaving(false);
    }
  };

  return (
    <OwnerLayout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="RBAC Security"
          title="Roles & Granular Permissions"
          subtitle="Create unlimited custom roles for Regular Branches and Warehouses. Changes enforce immediately across APIs and UI."
          actions={
            <button onClick={() => openCreate()} className="erp-btn-primary">
              <Plus className="w-4 h-4" /> Create Custom Role
            </button>
          }
        />

        {/* 1-Click Role Preset Templates */}
        {presets.length > 0 && (
          <div className="erp-card p-4 space-y-2.5">
            <p className="text-xs font-bold text-[#101827] dark:text-slate-200">Quick Role Templates (Click to customize &amp; create):</p>
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => openCreate(p)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 hover:border-[#12B8A6] text-xs font-medium inline-flex items-center gap-1.5 transition"
                >
                  <Shield className="w-3.5 h-3.5 text-[#12B8A6]" />
                  {p.name}
                  <span className="text-[10px] text-[#64748B]">({p.applicableBranchType})</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" />{notice}</div>}

        {loading ? (
          <div className="h-52 rounded-2xl bg-white border animate-pulse" />
        ) : roles.length === 0 ? (
          <EmptyState
            icon={<Shield className="w-6 h-6" />}
            title="No Custom Roles Created Yet"
            description="Click any Quick Role Template above or Create Custom Role to define company roles."
          />
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {roles.map((r) => (
              <div key={r.id} className="erp-card p-5 flex flex-col justify-between space-y-4 hover:border-[#12B8A6]/40 transition">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display font-bold text-sm text-[#101827] dark:text-white">{r.name}</h3>
                      <p className="text-[11px] text-[#64748B] mt-0.5">{r.description || 'Custom RBAC role'}</p>
                    </div>
                    <StatusBadge status={r.isActive ? 'ACTIVE' : 'CANCELLED'} label={r.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                    <span className="px-2 py-0.5 rounded-lg bg-[#101827] text-[#12B8A6] font-semibold">
                      Scope: {r.applicableBranchType}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-[#F7F8FA] dark:bg-slate-800 text-[#101827] dark:text-slate-300 font-semibold inline-flex items-center gap-1">
                      <Users className="w-3 h-3" /> {r.assignedEmployeesCount} Staff
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-[#12B8A6]/12 text-[#0e9384] font-semibold">
                      {r.permissionKeys.length} Permissions
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <button onClick={() => openEdit(r)} className="erp-btn-secondary py-1.5 px-2.5">
                    <Edit3 className="w-3.5 h-3.5 text-[#12B8A6]" /> Edit
                  </button>
                  <button onClick={() => handleDuplicate(r)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 inline-flex items-center gap-1">
                    <Copy className="w-3.5 h-3.5 text-slate-600" /> Duplicate
                  </button>
                  <button onClick={() => handleToggleActive(r)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 inline-flex items-center gap-1">
                    {r.isActive ? <ShieldOff className="w-3.5 h-3.5 text-amber-600" /> : <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />}
                    {r.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <button onClick={() => { setReassignRoleId(''); setDeleteTarget(r); }} className="px-2.5 py-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 inline-flex items-center gap-1">
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Role Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xl my-8 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">{editingRole ? `Edit Role: ${editingRole.name}` : 'Create Custom Role'}</h2>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Role Name *</label>
                  <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Branch Manager" className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Applicable Location *</label>
                  <select value={form.applicableBranchType} onChange={(e) => setForm({ ...form, applicableBranchType: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]">
                    <option value="BOTH">Both Regular &amp; Warehouse</option>
                    <option value="REGULAR">Regular Branch Only</option>
                    <option value="WAREHOUSE">Warehouse Only</option>
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                    <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                    Active Role
                  </label>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Description</label>
                <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Scope of responsibilities..." className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              </div>

              <div className="max-h-[380px] overflow-y-auto space-y-3 pr-1">
                {Object.entries(groupedPerms).map(([mod, list]) => {
                  const modKeys = list.map((x) => x.key);
                  const allOn = modKeys.every((k) => form.permissionKeys.includes(k));
                  return (
                    <div key={mod} className="rounded-xl border border-slate-200 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-700">{MODULE_LABELS[mod] || mod.toUpperCase()}</span>
                        <button type="button" onClick={() => toggleModuleAll(modKeys)} className="text-[11px] font-semibold text-[#12B8A6] hover:underline">
                          {allOn ? 'Clear All' : 'Select All'}
                        </button>
                      </div>
                      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {list.map((perm) => (
                          <label key={perm.key} className="flex items-start gap-2 p-2 rounded-lg bg-[#F7F8FA] cursor-pointer hover:bg-blue-50/40">
                            <input
                              type="checkbox"
                              checked={form.permissionKeys.includes(perm.key)}
                              onChange={() => togglePerm(perm.key)}
                              className="mt-0.5 rounded text-[#12B8A6]"
                            />
                            <div>
                              <div className="font-semibold text-[11px]">{perm.description}</div>
                              <div className="font-mono text-[10px] text-slate-400">{perm.key}</div>
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button disabled={saving} type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold disabled:opacity-60">
                  {saving ? 'Saving...' : editingRole ? 'Save & Sync Assigned Staff' : 'Create Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Safe Delete Role Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleConfirmDelete} className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border p-6 space-y-4 text-xs">
            <h2 className="text-base font-bold text-rose-700">Delete Role: {deleteTarget.name}</h2>
            {deleteTarget.assignedEmployeesCount > 0 ? (
              <div className="space-y-3">
                <p className="text-slate-600">
                  This role is currently assigned to <strong>{deleteTarget.assignedEmployeesCount}</strong> staff member(s). Select a replacement active role to safely reassign them before deletion:
                </p>
                <select required value={reassignRoleId} onChange={(e) => setReassignRoleId(e.target.value)} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]">
                  <option value="">-- Select replacement role --</option>
                  {roles.filter((r) => r.id !== deleteTarget.id && r.isActive).map((r) => (
                    <option key={r.id} value={r.id}>{r.name} ({r.applicableBranchType})</option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="text-slate-600">No active staff members hold this role. Confirm permanent deletion of this role definition?</p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
              <button disabled={saving} type="submit" className="px-4 py-2 rounded-xl bg-rose-600 text-white font-semibold">
                {saving ? 'Deleting...' : 'Delete Role'}
              </button>
            </div>
          </form>
        </div>
      )}
    </OwnerLayout>
  );
}
