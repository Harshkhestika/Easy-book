import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, Building2, Edit3, KeyRound, Plus, Power, PowerOff,
  RotateCcw, Search, Shield, Trash2, UserPlus, Users, X
} from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import SuperEmployeesCategoryCard from '../../components/SuperEmployeesCategoryCard.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function EmployeeManagementPage() {
  const { user, branches, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouseMgr = !isOwner && user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouseMgr ? WarehouseLayout : EmployeeLayout;

  const canCreateStaff = isOwner || hasPermission?.('staff.create');
  const canEditStaff = isOwner || hasPermission?.('staff.edit');
  const canAssignRole = isOwner || hasPermission?.('staff.assign_role');
  const canManagePerms = isOwner || hasPermission?.('staff.manage_permissions');
  const canDeactivate = isOwner || hasPermission?.('staff.deactivate');

  const [staffList, setStaffList] = useState([]);
  const [roles, setRoles] = useState([]);
  const [catalogue, setCatalogue] = useState([]);
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('all');
  const [joiningFrom, setJoiningFrom] = useState('');
  const [joiningTo, setJoiningTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [branchTarget, setBranchTarget] = useState(null);
  const [permTarget, setPermTarget] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [activityTarget, setActivityTarget] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const defaultBranchId = isOwner ? (branches[0]?.id || '') : (user?.assignedBranchId || '');

  const [createForm, setCreateForm] = useState({
    fullName: '',
    email: '',
    mobile: '',
    username: '',
    password: '',
    userType: 'EMPLOYEE',
    branchId: defaultBranchId,
    roleId: '',
    createInlineRole: false,
    inlineRoleName: '',
    inlineRoleBranchType: 'BOTH',
    designation: 'Branch Staff',
    department: 'Operations',
    joiningDate: new Date().toISOString().slice(0, 10),
    maxExpenseApprovalLimit: '',
    forcePasswordChange: true
  });

  const [editForm, setEditForm] = useState({
    fullName: '',
    email: '',
    mobile: '',
    username: '',
    roleId: '',
    designation: '',
    department: '',
    joiningDate: '',
    maxExpenseApprovalLimit: '',
    notes: ''
  });

  const [nextBranchId, setNextBranchId] = useState('');
  const [selectedPerms, setSelectedPerms] = useState([]);
  const [permRoleId, setPermRoleId] = useState('');
  const [resetForm, setResetForm] = useState({ newPassword: '', forcePasswordChange: true });
  const [activityData, setActivityData] = useState(null);
  const [superEmployees, setSuperEmployees] = useState([]);
  const [saving, setSaving] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [staffRes, catRes, rolesRes, superEmpRes] = await Promise.all([
        api.get('/staff', {
          params: {
            search,
            branchId: isOwner ? branchFilter : undefined,
            roleId: roleFilter !== 'ALL' ? roleFilter : undefined,
            status: statusFilter,
            includeDeleted: statusFilter === 'deleted' ? 'true' : undefined,
            joiningFrom: joiningFrom || undefined,
            joiningTo: joiningTo || undefined
          }
        }),
        api.get('/staff/permissions/catalogue').catch(() => ({ data: [] })),
        api.get('/roles').catch(() => ({ data: { roles: [] } })),
        api.get('/staff/super-employees').catch(() => ({ data: { superEmployees: [] } }))
      ]);
      setStaffList(staffRes.data);
      setCatalogue(catRes.data || []);
      setRoles(rolesRes.data?.roles || []);
      setSuperEmployees(superEmpRes.data?.superEmployees || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load staff list');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [branchFilter, roleFilter, statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const fallback = isOwner ? branches[0]?.id : user?.assignedBranchId;
    if (fallback && !createForm.branchId) {
      setCreateForm((p) => ({ ...p, branchId: fallback }));
    }
  }, [branches, user]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadAll();
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const payload = {
        fullName: createForm.fullName,
        email: createForm.email,
        mobile: createForm.mobile,
        username: createForm.username.trim() || null,
        password: createForm.password,
        userType: isOwner ? createForm.userType : 'EMPLOYEE',
        branchIds: [isOwner ? createForm.branchId : user?.assignedBranchId],
        roleId: !createForm.createInlineRole && createForm.roleId ? createForm.roleId : null,
        ...(isOwner && createForm.createInlineRole && createForm.inlineRoleName.trim()
          ? {
              newRole: {
                name: createForm.inlineRoleName.trim(),
                applicableBranchType: createForm.inlineRoleBranchType,
                permissionKeys: ['dashboard.view', 'inventory.view', 'billing.create', 'billing.history']
              }
            }
          : {}),
        designation: createForm.designation,
        department: createForm.department,
        joiningDate: createForm.joiningDate || null,
        ...(isOwner && createForm.maxExpenseApprovalLimit !== ''
          ? { maxExpenseApprovalLimit: Number(createForm.maxExpenseApprovalLimit) }
          : {}),
        forcePasswordChange: createForm.forcePasswordChange
      };

      const { data } = await api.post('/staff', payload);
      setNotice(`Created ${data.userType} ${data.fullName} with official UID: ${data.uid}`);
      setCreateOpen(false);
      setCreateForm({
        fullName: '',
        email: '',
        mobile: '',
        username: '',
        password: '',
        userType: 'EMPLOYEE',
        branchId: isOwner ? (branches[0]?.id || '') : (user?.assignedBranchId || ''),
        roleId: '',
        createInlineRole: false,
        inlineRoleName: '',
        inlineRoleBranchType: 'BOTH',
        designation: 'Branch Staff',
        department: 'Operations',
        joiningDate: new Date().toISOString().slice(0, 10),
        maxExpenseApprovalLimit: '',
        forcePasswordChange: true
      });
      loadAll();
    } catch (err) {
      const details = err.response?.data?.error?.details;
      setError(details?.[0]?.message || err.response?.data?.error?.message || 'Failed to create staff');
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (emp) => {
    setEditTarget(emp);
    setEditForm({
      fullName: emp.fullName || '',
      email: emp.email || '',
      mobile: emp.mobile || '',
      username: emp.username || '',
      roleId: emp.roleId || '',
      designation: emp.employeeProfile?.designation || '',
      department: emp.employeeProfile?.department || '',
      joiningDate: emp.employeeProfile?.joiningDate ? new Date(emp.employeeProfile.joiningDate).toISOString().slice(0, 10) : '',
      maxExpenseApprovalLimit: emp.maxExpenseApprovalLimit != null ? String(Number(emp.maxExpenseApprovalLimit)) : '',
      notes: emp.employeeProfile?.notes || ''
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.patch(`/staff/${editTarget.id}`, {
        ...editForm,
        username: editForm.username.trim() || null,
        roleId: canAssignRole ? (editForm.roleId || null) : undefined,
        maxExpenseApprovalLimit: isOwner && editForm.maxExpenseApprovalLimit !== '' ? Number(editForm.maxExpenseApprovalLimit) : undefined
      });
      setEditTarget(null);
      setNotice('Staff details updated & logged.');
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleChangeBranch = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.patch(`/staff/${branchTarget.id}/branch`, { branchId: nextBranchId });
      setBranchTarget(null);
      setNotice('Assigned branch updated & sessions refreshed.');
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Branch update failed');
    } finally {
      setSaving(false);
    }
  };

  const openPermissionsModal = (emp) => {
    setPermTarget(emp);
    setPermRoleId(emp.roleId || '');
    setSelectedPerms(emp.permissions || []);
  };

  const handleRolePresetChange = (rId) => {
    setPermRoleId(rId);
    if (!rId) return;
    const found = roles.find((r) => r.id === rId);
    if (found?.permissionKeys) {
      setSelectedPerms([...found.permissionKeys]);
    }
  };

  const togglePermKey = (key) => {
    setSelectedPerms((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleSavePerms = async () => {
    setSaving(true);
    setError('');
    try {
      await api.put(`/staff/${permTarget.id}/permissions`, {
        permissionKeys: selectedPerms,
        ...(canAssignRole ? { roleId: permRoleId || null } : {})
      });
      setPermTarget(null);
      setNotice('Staff permissions & role saved and enforced immediately.');
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update permissions');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post(`/staff/${resetTarget.id}/reset-password`, resetForm);
      setResetTarget(null);
      setResetForm({ newPassword: '', forcePasswordChange: true });
      setNotice(data.message);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Password reset failed');
    } finally {
      setSaving(false);
    }
  };

  const openActivityModal = async (emp) => {
    setActivityTarget(emp);
    setActivityData(null);
    try {
      const { data } = await api.get(`/staff/${emp.id}`);
      setActivityData(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load activity');
    }
  };

  const handleToggleStatus = async () => {
    setSaving(true);
    setError('');
    try {
      await api.patch(`/staff/${statusTarget.id}/status`, { isActive: !statusTarget.isActive });
      setStatusTarget(null);
      setNotice('Staff status updated.');
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Status update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleSoftDelete = async () => {
    setSaving(true);
    setError('');
    try {
      const { data } = await api.delete(`/staff/${deleteTarget.id}`, { data: { reason: 'Owner soft-deletion from Staff Console' } });
      setDeleteTarget(null);
      setNotice(data.message);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to delete staff account');
    } finally {
      setSaving(false);
    }
  };

  const handleRestore = async (emp) => {
    setError('');
    try {
      await api.post(`/staff/${emp.id}/restore`);
      setNotice(`Restored ${emp.fullName} (${emp.uid}) to Active status.`);
      loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to restore staff');
    }
  };

  const groupedCatalogue = catalogue.reduce((acc, p) => {
    if (!acc[p.module]) acc[p.module] = [];
    acc[p.module].push(p);
    return acc;
  }, {});

  return (
    <Layout searchQuery={search} onSearchChange={setSearch}>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Workforce Directory"
          title={isOwner ? 'Staff, Roles & Access Management' : `Branch Staff — ${user?.assignedBranch?.name || ''}`}
          subtitle={
            isOwner
              ? 'Create staff, appoint Branch Managers, assign custom roles, and audit activity across all company branches.'
              : 'Manage employees in your assigned branch within your authorized permission limits.'
          }
          actions={
            <>
              {isOwner && (
                <Link to="/owner/roles" className="erp-btn-secondary">
                  <Shield className="w-4 h-4 text-[#12B8A6]" /> Manage Custom Roles ({roles.length})
                </Link>
              )}
              {canCreateStaff && (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="erp-btn-primary"
                >
                  <UserPlus className="w-4 h-4" /> Add Staff Member
                </button>
              )}
            </>
          }
        />

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs font-medium">{notice}</div>}

        {/* Filters */}
        <form onSubmit={handleSearchSubmit} className="erp-card p-4 flex flex-wrap gap-2.5 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search UID, Username, Name, Email, Mobile..."
              className="erp-input pl-9"
            />
          </div>
          {isOwner && (
            <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="erp-input w-auto">
              <option value="ALL">All Branches</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.branchCode} — {b.name}</option>)}
            </select>
          )}
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="erp-input w-auto">
            <option value="ALL">All Roles</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="erp-input w-auto">
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Deactivated</option>
            {isOwner && <option value="deleted">Soft Deleted</option>}
          </select>
          <input type="date" title="Joined From" value={joiningFrom} onChange={(e) => setJoiningFrom(e.target.value)} className="erp-input w-auto" />
          <input type="date" title="Joined To" value={joiningTo} onChange={(e) => setJoiningTo(e.target.value)} className="erp-input w-auto" />
          <button type="submit" className="erp-btn-navy">Apply</button>
        </form>

        {/* Table */}
        {loading ? (
          <div className="h-56 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 animate-pulse" />
        ) : staffList.length === 0 ? (
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="No Staff Members Found"
            description="Create a staff member or adjust your branch, role, or joining date filters."
          />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-[#64748B] border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="erp-th">UID</th>
                  <th className="erp-th">Staff Member</th>
                  <th className="erp-th">Branch</th>
                  <th className="erp-th">Role</th>
                  <th className="erp-th">Joined</th>
                  <th className="erp-th">Status</th>
                  <th className="erp-th">Permissions</th>
                  <th className="erp-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-slate-800">
                {staffList.map((emp) => {
                  const isSelf = emp.id === user?.id;
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="p-3.5 font-mono font-bold text-[#12B8A6]">{emp.uid}</td>
                      <td className="p-3.5">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {emp.fullName} {isSelf && <span className="text-[10px] text-slate-400">(You)</span>}
                        </div>
                        <div className="text-slate-500">{emp.email} • {emp.mobile}</div>
                      </td>
                      <td className="p-3.5">
                        {emp.assignedBranch ? (
                          <span className="inline-flex items-center gap-1 font-mono bg-blue-50 text-[#12B8A6] px-2 py-0.5 rounded">
                            {emp.assignedBranch.branchCode} • {emp.assignedBranch.name}
                          </span>
                        ) : (
                          <span className="text-slate-400">Unassigned</span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 font-semibold text-[11px]">
                          {emp.role?.name || emp.employeeProfile?.designation || emp.userType}
                        </span>
                      </td>
                      <td className="p-3.5 text-slate-500">
                        {emp.employeeProfile?.joiningDate ? new Date(emp.employeeProfile.joiningDate).toLocaleDateString() : '—'}
                      </td>
                      <td className="p-3.5">
                        <span className={`px-2 py-0.5 rounded-full font-semibold text-[11px] ${
                          emp.isDeleted
                            ? 'bg-slate-200 text-slate-700'
                            : emp.isActive
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                        }`}>
                          {emp.isDeleted ? 'Deleted (Archived)' : emp.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <button
                          type="button"
                          disabled={isSelf || emp.isDeleted || (!canManagePerms && !canAssignRole)}
                          onClick={() => openPermissionsModal(emp)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-blue-50 text-[#12B8A6] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Shield className="w-3.5 h-3.5" /> {(emp.permissions || []).length}
                        </button>
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center justify-end gap-1">
                          {emp.isDeleted ? (
                            isOwner && (
                              <button onClick={() => handleRestore(emp)} title="Restore Staff Account" className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold inline-flex items-center gap-1">
                                <RotateCcw className="w-3.5 h-3.5" /> Restore
                              </button>
                            )
                          ) : (
                            <>
                              {canEditStaff && !isSelf && (
                                <button onClick={() => openEditModal(emp)} title="Edit Details" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50">
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {isOwner && (
                                <button onClick={() => { setBranchTarget(emp); setNextBranchId(emp.assignedBranchId || branches[0]?.id || ''); }} title="Change Branch" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[#12B8A6]">
                                  <Building2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canEditStaff && !isSelf && (
                                <button onClick={() => setResetTarget(emp)} title="Reset Password" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-amber-600">
                                  <KeyRound className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button onClick={() => openActivityModal(emp)} title="View Activity & History" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-indigo-600">
                                <Activity className="w-3.5 h-3.5" />
                              </button>
                              {canDeactivate && !isSelf && (
                                <button onClick={() => setStatusTarget(emp)} title={emp.isActive ? 'Deactivate' : 'Activate'} className={`p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 ${emp.isActive ? 'text-rose-600' : 'text-emerald-600'}`}>
                                  {emp.isActive ? <PowerOff className="w-3.5 h-3.5" /> : <Power className="w-3.5 h-3.5" />}
                                </button>
                              )}
                              {isOwner && (
                                <button onClick={() => setDeleteTarget(emp)} title="Safe Soft Delete" className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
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

      <SuperEmployeesCategoryCard superEmployees={superEmployees} portalLabel="Warehouse ERP" />

      {/* Create Staff Modal */}
      {createOpen && (
        <Modal title="Add Staff Member" onClose={() => setCreateOpen(false)}>
          <form onSubmit={handleCreate} className="space-y-3 text-xs">
            <div className="grid sm:grid-cols-2 gap-3">
              <input required placeholder="Full Name *" value={createForm.fullName} onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              <input required placeholder="Mobile *" value={createForm.mobile} onChange={(e) => setCreateForm({ ...createForm, mobile: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <input required type="email" placeholder="Email Address *" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              <input placeholder="Username (Optional)" value={createForm.username} onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {isOwner ? (
                <select value={createForm.userType} onChange={(e) => setCreateForm({ ...createForm, userType: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]">
                  <option value="EMPLOYEE">Employee (Single Branch)</option>
                  <option value="ACCOUNTANT">Accountant</option>
                </select>
              ) : (
                <input disabled value="Employee" className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-100" />
              )}
              <select
                disabled={!isOwner}
                value={createForm.branchId}
                onChange={(e) => setCreateForm({ ...createForm, branchId: e.target.value })}
                className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] disabled:bg-slate-100"
              >
                {(isOwner ? branches : [user?.assignedBranch].filter(Boolean)).map((b) => (
                  <option key={b.id} value={b.id}>{b.branchCode} — {b.name} ({b.branchType})</option>
                ))}
              </select>
            </div>

            {canAssignRole && (
              <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold">Assign Role</label>
                  {isOwner && (
                    <button type="button" onClick={() => setCreateForm({ ...createForm, createInlineRole: !createForm.createInlineRole })} className="text-[#12B8A6] font-semibold">
                      {createForm.createInlineRole ? 'Use Existing Role' : '+ Create New Role Inline'}
                    </button>
                  )}
                </div>
                {createForm.createInlineRole && isOwner ? (
                  <div className="grid sm:grid-cols-2 gap-2">
                    <input required placeholder="New Custom Role Name *" value={createForm.inlineRoleName} onChange={(e) => setCreateForm({ ...createForm, inlineRoleName: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white" />
                    <select value={createForm.inlineRoleBranchType} onChange={(e) => setCreateForm({ ...createForm, inlineRoleBranchType: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
                      <option value="BOTH">Both Regular &amp; Warehouse</option>
                      <option value="REGULAR">Regular Branch Only</option>
                      <option value="WAREHOUSE">Warehouse Only</option>
                    </select>
                  </div>
                ) : (
                  <select value={createForm.roleId} onChange={(e) => setCreateForm({ ...createForm, roleId: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border bg-white">
                    <option value="">Default Branch Permissions (No Custom Role)</option>
                    {roles.filter((r) => r.isActive).map((r) => (
                      <option key={r.id} value={r.id}>{r.name} ({r.applicableBranchType} · {r.permissionKeys.length} perms)</option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <div className="grid sm:grid-cols-3 gap-2.5">
              <input placeholder="Designation" value={createForm.designation} onChange={(e) => setCreateForm({ ...createForm, designation: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              <input type="date" title="Joining Date" value={createForm.joiningDate} onChange={(e) => setCreateForm({ ...createForm, joiningDate: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              {isOwner && (
                <input type="number" min="0" placeholder="Expense Limit (Opt.)" value={createForm.maxExpenseApprovalLimit} onChange={(e) => setCreateForm({ ...createForm, maxExpenseApprovalLimit: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
              )}
            </div>

            <input required minLength={8} type="password" placeholder="Temporary Password (min 8 chars) *" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA]" />
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={createForm.forcePasswordChange} onChange={(e) => setCreateForm({ ...createForm, forcePasswordChange: e.target.checked })} />
              Force password change on first login
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200">Cancel</button>
              <button disabled={saving} type="submit" className="px-4 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold inline-flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" /> {saving ? 'Creating...' : 'Generate UID & Create'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Details Modal */}
      {editTarget && (
        <Modal title={`Edit ${editTarget.uid} — ${editTarget.fullName}`} onClose={() => setEditTarget(null)}>
          <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="Full Name" value={editForm.fullName} onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })} className="h-10 px-3 rounded-xl border bg-[#F7F8FA]" />
              <input placeholder="Username" value={editForm.username} onChange={(e) => setEditForm({ ...editForm, username: e.target.value })} className="h-10 px-3 rounded-xl border bg-[#F7F8FA]" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input required type="email" placeholder="Email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} className="h-10 px-3 rounded-xl border bg-[#F7F8FA]" />
              <input required placeholder="Mobile" value={editForm.mobile} onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })} className="h-10 px-3 rounded-xl border bg-[#F7F8FA]" />
            </div>
            {canAssignRole && (
              <div>
                <label className="block font-semibold mb-1">Assigned Role (Syncs Permissions)</label>
                <select value={editForm.roleId} onChange={(e) => setEditForm({ ...editForm, roleId: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]">
                  <option value="">Custom / Manual Permissions</option>
                  {roles.filter((r) => r.isActive).map((r) => (
                    <option key={r.id} value={r.id}>{r.name} ({r.applicableBranchType})</option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-3 gap-2.5">
              <input placeholder="Designation" value={editForm.designation} onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })} className="h-10 px-3 rounded-xl border bg-[#F7F8FA]" />
              <input type="date" value={editForm.joiningDate} onChange={(e) => setEditForm({ ...editForm, joiningDate: e.target.value })} className="h-10 px-3 rounded-xl border bg-[#F7F8FA]" />
              {isOwner && (
                <input type="number" min="0" placeholder="Expense Limit" value={editForm.maxExpenseApprovalLimit} onChange={(e) => setEditForm({ ...editForm, maxExpenseApprovalLimit: e.target.value })} className="h-10 px-3 rounded-xl border bg-[#F7F8FA]" />
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-xl border">Cancel</button>
              <button disabled={saving} type="submit" className="px-4 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">Save Details</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Change Branch Modal (Owner) */}
      {branchTarget && (
        <Modal title={`Change Assigned Branch (${branchTarget.uid})`} onClose={() => setBranchTarget(null)}>
          <form onSubmit={handleChangeBranch} className="space-y-4 text-xs">
            <p className="text-slate-500">Changing branch revokes active sessions and restricts this employee strictly to the new branch.</p>
            <select value={nextBranchId} onChange={(e) => setNextBranchId(e.target.value)} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]">
              {branches.map((b) => <option key={b.id} value={b.id}>{b.branchCode} — {b.name} ({b.branchType})</option>)}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBranchTarget(null)} className="px-4 py-2 rounded-xl border">Cancel</button>
              <button disabled={saving} type="submit" className="px-4 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">Update Branch</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Permissions Matrix Modal */}
      {permTarget && (
        <Modal title={`Permissions Matrix — ${permTarget.uid}`} onClose={() => setPermTarget(null)}>
          <div className="space-y-3 text-xs">
            {canAssignRole && (
              <div>
                <label className="block font-semibold mb-1">Apply Custom Role Preset</label>
                <select value={permRoleId} onChange={(e) => handleRolePresetChange(e.target.value)} className="w-full h-9 px-3 rounded-xl border bg-[#F7F8FA]">
                  <option value="">Custom Per-User Permissions</option>
                  {roles.filter((r) => r.isActive).map((r) => (
                    <option key={r.id} value={r.id}>{r.name} ({r.applicableBranchType})</option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
              {Object.entries(groupedCatalogue).map(([mod, perms]) => (
                <div key={mod} className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200 space-y-2">
                  <div className="font-bold uppercase text-[10px] tracking-wider text-[#12B8A6]">{mod}</div>
                  <div className="space-y-1.5">
                    {perms.map((p) => (
                      <label key={p.key} className="flex items-center justify-between gap-2 cursor-pointer">
                        <span>{p.description} <span className="font-mono text-[10px] text-slate-400">({p.key})</span></span>
                        <input
                          type="checkbox"
                          checked={selectedPerms.includes(p.key)}
                          onChange={() => togglePermKey(p.key)}
                          className="rounded border-slate-300 text-[#12B8A6]"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPermTarget(null)} className="px-4 py-2 rounded-xl border">Cancel</button>
              <button disabled={saving} onClick={handleSavePerms} className="px-4 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">Save Permissions</button>
            </div>
          </div>
        </Modal>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <Modal title={`Reset Password (${resetTarget.uid})`} onClose={() => setResetTarget(null)}>
          <form onSubmit={handleResetPassword} className="space-y-3 text-xs">
            <input required minLength={8} type="password" placeholder="New Temporary Password (min 8 chars)" value={resetForm.newPassword} onChange={(e) => setResetForm({ ...resetForm, newPassword: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-[#F7F8FA]" />
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={resetForm.forcePasswordChange} onChange={(e) => setResetForm({ ...resetForm, forcePasswordChange: e.target.checked })} />
              Force employee to change password on next login
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setResetTarget(null)} className="px-4 py-2 rounded-xl border">Cancel</button>
              <button disabled={saving} type="submit" className="px-4 py-2 rounded-xl bg-amber-600 text-white font-semibold">Reset Password</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Activity Modal */}
      {activityTarget && (
        <Modal title={`Activity & Audit History — ${activityTarget.uid}`} onClose={() => setActivityTarget(null)}>
          {!activityData ? (
            <div className="py-8 text-center text-xs text-slate-500">Loading activity...</div>
          ) : (
            <div className="space-y-4 text-xs max-h-[60vh] overflow-y-auto">
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 rounded-xl bg-[#F7F8FA] border text-center">
                  <div className="text-[10px] text-slate-500">Bills Created</div>
                  <div className="font-bold text-sm">{activityData.activitySummary?.invoiceCount || 0}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#F7F8FA] border text-center">
                  <div className="text-[10px] text-slate-500">Stock Moves</div>
                  <div className="font-bold text-sm">{activityData.activitySummary?.movementCount || 0}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#F7F8FA] border text-center">
                  <div className="text-[10px] text-slate-500">Expenses</div>
                  <div className="font-bold text-sm">{activityData.activitySummary?.expenseCount || 0}</div>
                </div>
              </div>
              <div>
                <div className="font-bold mb-2">Recent Audit Actions</div>
                {activityData.auditLogs.length === 0 ? (
                  <div className="text-slate-400">No audit records yet.</div>
                ) : (
                  <div className="space-y-1.5">
                    {activityData.auditLogs.map((a) => (
                      <div key={a.id} className="p-2 rounded-lg bg-[#F7F8FA] flex justify-between">
                        <span className="font-mono font-semibold text-[#12B8A6]">{a.action}</span>
                        <span className="text-slate-400">{new Date(a.createdAt).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <div className="font-bold mb-2">Recent Logins</div>
                {activityData.loginHistory.length === 0 ? (
                  <div className="text-slate-400">No login records yet.</div>
                ) : (
                  <div className="space-y-1.5">
                    {activityData.loginHistory.map((l) => (
                      <div key={l.id} className="p-2 rounded-lg bg-[#F7F8FA] flex justify-between">
                        <span className={l.success ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
                          {l.success ? 'SUCCESS' : `FAILED (${l.reason || 'AUTH'})`}
                        </span>
                        <span className="text-slate-400">{new Date(l.createdAt).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </Modal>
      )}

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.isActive ? `Deactivate ${statusTarget?.uid}?` : `Activate ${statusTarget?.uid}?`}
        message={
          statusTarget?.isActive
            ? 'Deactivated staff are immediately signed out and cannot log in. Historical UID and transactions remain preserved.'
            : 'This staff account will regain access to their assigned branch.'
        }
        confirmLabel={statusTarget?.isActive ? 'Deactivate' : 'Activate'}
        confirmTone={statusTarget?.isActive ? 'danger' : 'primary'}
        loading={saving}
        onCancel={() => setStatusTarget(null)}
        onConfirm={handleToggleStatus}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Safe Soft Delete ${deleteTarget?.fullName} (${deleteTarget?.uid})?`}
        message="This safely archives the account, revokes active tokens, and blocks future logins WITHOUT deleting historical invoices, stock movements, expenses, or audit logs. You can restore the account later."
        confirmLabel="Soft Delete Staff"
        confirmTone="danger"
        loading={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleSoftDelete}
      />
    </Layout>
  );
}

function Modal({ title, children, onClose }) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-6 space-y-4 my-8">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">{title}</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
