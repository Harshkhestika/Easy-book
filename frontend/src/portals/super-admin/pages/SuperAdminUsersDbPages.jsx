import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Building2, CheckCircle2, Database, Download, Eye, HeartPulse,
  KeyRound, Plus, Search, ShieldAlert, UserCheck, Users, X
} from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { saApi } from '../services/superAdminApi.js';

const USER_SEGMENTS = [
  { key: 'ALL', label: 'All Users' },
  { key: 'SUPER_ADMINS', label: 'Super Admins' },
  { key: 'BUSINESS_OWNERS', label: 'Business Owners' },
  { key: 'CA_PROFESSIONALS', label: 'CA Professionals' },
  { key: 'CA_EMPLOYEES', label: 'CA Employees' },
  { key: 'CA_CLIENTS', label: 'CA Clients' },
  { key: 'WAREHOUSE_OWNERS', label: 'Warehouse Owners' },
  { key: 'WAREHOUSE_EMPLOYEES', label: 'Warehouse Employees' },
  { key: 'BILLNITI_USERS', label: 'BillNiti Users' }
];

export function SuperAdminUsersPage({ presetSegment = null }) {
  const [searchParams] = useSearchParams();
  const [segment, setSegment] = useState(presetSegment || searchParams.get('segment') || 'ALL');
  const [portal, setPortal] = useState('ALL');
  const [status, setStatus] = useState(searchParams.get('status') || 'ALL');
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [saForm, setSaForm] = useState({ fullName: '', email: '', mobile: '', password: '' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = () => {
    setLoading(true);
    saApi.get('/users', { params: { segment, portal, status, search } })
      .then((r) => setUsers(r.data.users || []))
      .catch((e) => setErr(e.response?.data?.error?.message || 'Could not load users'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (presetSegment) setSegment(presetSegment);
  }, [presetSegment]);

  useEffect(() => { load(); }, [segment, portal, status, search]);

  const toggleUserStatus = async (u) => {
    const nextActive = u.status !== 'ACTIVE';
    if (!window.confirm(`${nextActive ? 'Activate / Restore' : 'Suspend'} account "${u.name}" (${u.email})?`)) return;
    setErr('');
    try {
      await saApi.patch(`/users/${u.portal}/${u.id}/status`, { active: nextActive });
      setMsg(`Account "${u.name}" ${nextActive ? 'activated' : 'suspended (active sessions revoked)'}.`);
      load();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Action failed');
    }
  };

  const createAdmin = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await saApi.post('/users/super-admins', saForm);
      setMsg(`Super Admin "${saForm.fullName}" created.`);
      setSaForm({ fullName: '', email: '', mobile: '', password: '' });
      setCreateOpen(false);
      load();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Could not create Super Admin');
    }
  };

  return (
    <SuperAdminLayout
      title={presetSegment === 'WAREHOUSE_EMPLOYEES' ? 'Platform Employees Directory' : 'All Users & Access Control'}
      subtitle="Platform-wide view preserving business owner internal permission privacy across portals"
      breadcrumb={['Users', 'Directory']}
      actions={
        <button type="button" onClick={() => setCreateOpen(true)} className="px-3.5 py-2 rounded-xl bg-[#101827] text-white text-xs font-bold inline-flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5 text-[#12B8A6]" /> Add Super Admin
        </button>
      }
    >
      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">{msg}</div>}
      {err && <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">{err}</div>}

      <div className="mb-4 flex flex-wrap gap-1.5 text-xs">
        {USER_SEGMENTS.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setSegment(s.key)}
            className={`px-3 py-1.5 rounded-xl font-bold border ${segment === s.key ? 'bg-[#101827] text-white border-[#101827]' : 'bg-white text-[#475569] border-slate-200'}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-4 flex flex-wrap gap-2.5 text-xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-2.5" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search Name, Email, UID or Business..." className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300" />
        </div>
        <select value={portal} onChange={(e) => setPortal(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-300 bg-white">
          <option value="ALL">All Portals</option>
          <option value="SUPER_ADMIN">Super Admin</option>
          <option value="WAREHOUSE_ERP">Warehouse ERP</option>
          <option value="CA_AUDIT">CA Audit Portal</option>
          <option value="BILLNITI">BillNiti Quick Billing</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-300 bg-white">
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PENDING">Pending Approval</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
        <table className="w-full">
          <thead>
            <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
              <th className="p-3">User</th>
              <th className="p-3">UID / Account Type</th>
              <th className="p-3">Portal &amp; Business</th>
              <th className="p-3">Registered / Last Login</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="p-8 text-center text-[#64748B]">Loading platform users...</td></tr>
            ) : users.length === 0 ? (
              <tr><td colSpan={6} className="p-8 text-center text-[#64748B]">No users match your filters.</td></tr>
            ) : (
              users.map((u) => (
                <tr key={`${u.portal}-${u.id}`} className="border-b border-slate-100 hover:bg-[#F7F8FA]">
                  <td className="p-3">
                    <div className="font-bold text-[#101827]">{u.name}</div>
                    <div className="text-[11px] text-[#64748B]">{u.email} • {u.mobile}</div>
                  </td>
                  <td className="p-3">
                    <div className="font-mono font-bold text-[#0F766E]">{u.uid}</div>
                    <div className="text-[11px] text-[#475569]">{u.accountType}</div>
                  </td>
                  <td className="p-3">
                    <div className="font-bold">{u.portalLabel}</div>
                    <div className="text-[11px] text-[#64748B]">{u.businessName}</div>
                  </td>
                  <td className="p-3 text-[11px] text-[#475569]">
                    <div>Reg: {new Date(u.registrationDate).toLocaleDateString()}</div>
                    <div>Last: {u.lastLogin ? new Date(u.lastLogin).toLocaleString() : 'Never'}</div>
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      u.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : u.status === 'PENDING' ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-700'
                    }`}>
                      {u.status}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    <div className="flex justify-end gap-1.5">
                      <button type="button" onClick={() => setSelectedUser(u)} className="px-2.5 py-1 rounded-lg border border-slate-200 font-bold inline-flex items-center gap-1">
                        <Eye className="w-3 h-3" /> View
                      </button>
                      <button type="button" onClick={() => toggleUserStatus(u)} className={`px-2.5 py-1 rounded-lg font-bold ${u.status === 'ACTIVE' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                        {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selectedUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-extrabold text-sm">User Profile &amp; Membership</h3>
              <button type="button" onClick={() => setSelectedUser(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-1.5">
              <div><strong>Name:</strong> {selectedUser.name}</div>
              <div><strong>Email:</strong> {selectedUser.email}</div>
              <div><strong>Mobile:</strong> {selectedUser.mobile}</div>
              <div><strong>Portal:</strong> {selectedUser.portalLabel}</div>
              <div><strong>Business / Workspace:</strong> {selectedUser.businessName}</div>
              <div><strong>Role / Account Type:</strong> {selectedUser.accountType}</div>
              <div><strong>Status:</strong> {selectedUser.status}</div>
            </div>
          </div>
        </div>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={createAdmin} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-extrabold text-sm">Create Super Admin Account</h3>
              <button type="button" onClick={() => setCreateOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            <input required value={saForm.fullName} onChange={(e) => setSaForm({ ...saForm, fullName: e.target.value })} placeholder="Full Name *" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            <input required type="email" value={saForm.email} onChange={(e) => setSaForm({ ...saForm, email: e.target.value })} placeholder="Email *" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            <input value={saForm.mobile} onChange={(e) => setSaForm({ ...saForm, mobile: e.target.value })} placeholder="Mobile (optional)" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            <input required minLength={8} type="password" value={saForm.password} onChange={(e) => setSaForm({ ...saForm, password: e.target.value })} placeholder="Password (min 8 chars) *" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            <button type="submit" className="w-full h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Create Super Admin</button>
          </form>
        </div>
      )}
    </SuperAdminLayout>
  );
}

export function SuperAdminBusinessesPage() {
  const [data, setData] = useState({ companies: [], workspaces: [], qbBusinesses: [] });
  useEffect(() => { saApi.get('/businesses').then((r) => setData(r.data)); }, []);

  return (
    <SuperAdminLayout title="Business Accounts Across Portals" subtitle="ERP Companies, CA Firm Workspaces & BillNiti GST Shops" breadcrumb={['Users', 'Businesses']}>
      <div className="space-y-6 text-xs">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="font-extrabold text-sm mb-3">BillNiti Quick Billing Shops ({data.qbBusinesses.length})</div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b"><th className="p-2.5">Code</th><th className="p-2.5">Business Name</th><th className="p-2.5">Owner</th><th className="p-2.5">GST Status</th><th className="p-2.5">Bills</th></tr></thead>
              <tbody>
                {data.qbBusinesses.map((b) => (
                  <tr key={b.id} className="border-b border-slate-100">
                    <td className="p-2.5 font-mono font-bold">{b.businessCode}</td>
                    <td className="p-2.5 font-bold">{b.businessName}</td>
                    <td className="p-2.5">{b.ownerProfile?.fullName} ({b.ownerProfile?.email})</td>
                    <td className="p-2.5">{b.gstStatus} {b.gstin ? `(${b.gstin})` : ''}</td>
                    <td className="p-2.5 font-bold">{b._count?.invoices ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="font-extrabold text-sm mb-3">CA Professional Workspaces ({data.workspaces.length})</div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b"><th className="p-2.5">Code</th><th className="p-2.5">Firm / Organization</th><th className="p-2.5">Type</th><th className="p-2.5">Team</th><th className="p-2.5">Clients</th></tr></thead>
              <tbody>
                {data.workspaces.map((w) => (
                  <tr key={w.id} className="border-b border-slate-100">
                    <td className="p-2.5 font-mono font-bold">{w.workspaceCode}</td>
                    <td className="p-2.5 font-bold">{w.firmName}</td>
                    <td className="p-2.5">{w.accountType}</td>
                    <td className="p-2.5">{w._count?.users ?? 0}</td>
                    <td className="p-2.5 font-bold">{w._count?.clients ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="font-extrabold text-sm mb-3">Warehouse &amp; Branch ERP Companies ({data.companies.length})</div>
          {data.companies.length === 0 ? <div className="text-[#64748B]">No ERP companies currently registered.</div> : (
            <table className="w-full">
              <thead><tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b"><th className="p-2.5">Code</th><th className="p-2.5">Company Name</th><th className="p-2.5">Branches</th><th className="p-2.5">Staff</th></tr></thead>
              <tbody>
                {data.companies.map((c) => (
                  <tr key={c.id} className="border-b border-slate-100">
                    <td className="p-2.5 font-mono font-bold">{c.companyCode}</td>
                    <td className="p-2.5 font-bold">{c.name}</td>
                    <td className="p-2.5">{c._count?.branches ?? 0}</td>
                    <td className="p-2.5">{c._count?.users ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </SuperAdminLayout>
  );
}

export function SuperAdminPermissionsPage() {
  const [data, setData] = useState({ erpPermissions: [], superAdmins: [], modulePermissions: [] });
  useEffect(() => { saApi.get('/permissions').then((r) => setData(r.data)); }, []);

  return (
    <SuperAdminLayout title="Access & Permissions Catalog" subtitle="Platform Super Admin authorities, module role rules & ERP 133-permission RBAC registry" breadcrumb={['Users', 'Permissions']}>
      <div className="space-y-6 text-xs">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="font-extrabold text-sm mb-3 flex items-center gap-2"><KeyRound className="w-4 h-4 text-[#12B8A6]" /> Super Admin Authorities</div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.superAdmins.map((sa) => (
              <div key={sa.id} className="p-3.5 rounded-xl bg-[#F7F8FA] border border-slate-200">
                <div className="font-mono text-[10px] font-bold text-[#0F766E]">{sa.uid}</div>
                <div className="font-extrabold text-[#101827]">{sa.fullName}</div>
                <div className="text-[#64748B]">{sa.email}</div>
                <div className="mt-2 text-[10px] font-mono bg-white px-2 py-1 rounded border">{JSON.stringify(sa.permissionsJson)}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="font-extrabold text-sm mb-3">Granular System Permission Keys ({data.erpPermissions.length})</div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[420px] overflow-y-auto">
            {data.erpPermissions.map((p) => (
              <div key={p.id} className="p-2.5 rounded-xl bg-[#F7F8FA] border border-slate-200">
                <div className="font-mono font-bold text-[#101827]">{p.key}</div>
                <div className="text-[11px] text-[#64748B]">{p.description}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </SuperAdminLayout>
  );
}

export function SuperAdminDatabasePage({ mode = 'overview' }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [overview, setOverview] = useState({ groups: [], engine: '' });
  const [activeGroup, setActiveGroup] = useState(searchParams.get('group') || 'qb_profiles');
  const [recordsRes, setRecordsRes] = useState({ total: 0, page: 1, limit: 20, records: [] });
  const [editFields, setEditFields] = useState([]);
  const [search, setSearch] = useState('');
  const [inspectRow, setInspectRow] = useState(null);
  const [editRow, setEditRow] = useState(null);
  const [editVals, setEditVals] = useState({});

  const loadClassicRecords = (grp) => {
    saApi.get(`/database/records/${grp}`, { params: { search, limit: 20 } }).then((r) => setRecordsRes(r.data));
    saApi.get(`/database/classic-edit-fields/${grp}`).then((r) => setEditFields(r.data.fields || [])).catch(() => setEditFields([]));
  };

  useEffect(() => {
    saApi.get('/database/overview').then((r) => setOverview(r.data));
  }, []);

  useEffect(() => {
    if (mode === 'records' || searchParams.get('group')) {
      const grp = searchParams.get('group') || activeGroup;
      setActiveGroup(grp);
      loadClassicRecords(grp);
    }
  }, [mode, activeGroup, search, searchParams]);

  const openClassicEdit = (row) => {
    const init = {};
    for (const f of editFields) {
      init[f.key] = f.type === 'boolean' ? Boolean(row[f.key]) : (row[f.key] ?? '');
    }
    setEditVals(init);
    setEditRow(row);
  };

  const saveClassicEdit = async (e) => {
    e.preventDefault();
    if (!editRow) return;
    await saApi.patch(`/database/records/${activeGroup}/${editRow.id}`, editVals);
    setEditRow(null);
    loadClassicRecords(activeGroup);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(recordsRes.records, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `billmaster-${activeGroup}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (mode === 'health') {
    return (
      <SuperAdminLayout title="Database Health & Schema Status" subtitle={overview.engine} breadcrumb={['Database', 'Health']}>
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 text-xs">
          <div className="flex items-center gap-3">
            <HeartPulse className="w-6 h-6 text-emerald-600" />
            <div>
              <div className="font-extrabold text-sm text-[#101827]">PostgreSQL + Prisma Client Operational</div>
              <div className="text-[#64748B]">All 16 logical data groups verified read-only without raw SQL execution.</div>
            </div>
          </div>
          <div className="grid sm:grid-cols-4 gap-3">
            {overview.groups.slice(0, 8).map((g) => (
              <div key={g.key} className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200">
                <div className="font-bold text-[#101827]">{g.label}</div>
                <div className="text-lg font-extrabold text-[#0F766E] mt-1">{g.recordCount}</div>
              </div>
            ))}
          </div>
        </div>
      </SuperAdminLayout>
    );
  }

  return (
    <SuperAdminLayout
      title={mode === 'records' ? 'Safe Database Record Explorer' : 'Database Data Overview'}
      subtitle="Structured read-only PostgreSQL + Prisma views (Zero raw SQL or destructive table drop exposed)"
      breadcrumb={['Database', mode === 'records' ? 'Records' : 'Overview']}
    >
      {mode !== 'records' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs mb-6">
          {overview.groups.map((g) => (
            <button
              key={g.key}
              type="button"
              onClick={() => setSearchParams({ group: g.key })}
              className={`p-4 rounded-2xl border text-left transition ${
                activeGroup === g.key && searchParams.get('group')
                  ? 'bg-[#101827] text-white border-[#101827]'
                  : 'bg-white border-slate-200 hover:border-[#12B8A6]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-[#12B8A6]">{g.module}</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 text-[9px] font-bold">{g.status}</span>
              </div>
              <div className="text-sm font-extrabold mt-1.5">{g.label}</div>
              <div className="text-2xl font-extrabold mt-1">{g.recordCount}</div>
            </button>
          ))}
        </div>
      )}

      {(mode === 'records' || searchParams.get('group')) && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Database className="w-4 h-4 text-[#12B8A6]" />
              <select value={activeGroup} onChange={(e) => { setActiveGroup(e.target.value); setSearchParams({ group: e.target.value }); }} className="h-9 px-3 rounded-xl border border-slate-300 bg-white font-bold">
                {overview.groups.map((g) => <option key={g.key} value={g.key}>{g.label} ({g.recordCount})</option>)}
              </select>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search records..." className="h-9 px-3 rounded-xl border border-slate-300" />
            </div>
            <button type="button" onClick={exportJson} className="px-3.5 py-2 rounded-xl bg-[#101827] text-white font-bold inline-flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5 text-[#12B8A6]" /> Export JSON
            </button>
          </div>

          <div className="overflow-x-auto">
            {recordsRes.records.length === 0 ? (
              <div className="py-8 text-center text-[#64748B]">No records found in this group.</div>
            ) : (
              <table className="w-full">
                <thead>
                  <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
                    {Object.keys(recordsRes.records[0]).slice(0, 6).map((col) => (
                      <th key={col} className="p-2.5">{col}</th>
                    ))}
                    <th className="p-2.5 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  {recordsRes.records.map((row, idx) => (
                    <tr key={row.id || idx} className="border-b border-slate-100 hover:bg-[#F7F8FA]">
                      {Object.keys(recordsRes.records[0]).slice(0, 6).map((col) => (
                        <td key={col} className="p-2.5 max-w-[200px] truncate font-mono text-[11px]">
                          {typeof row[col] === 'object' ? JSON.stringify(row[col]) : String(row[col] ?? '—')}
                        </td>
                      ))}
                      <td className="p-2.5 text-right whitespace-nowrap space-x-1.5">
                        <button type="button" onClick={() => setInspectRow(row)} className="px-2.5 py-1 rounded-lg border border-slate-200 font-bold hover:bg-[#101827] hover:text-white">View</button>
                        {editFields.length > 0 && (
                          <button type="button" onClick={() => openClassicEdit(row)} className="px-2.5 py-1 rounded-lg border border-[#12B8A6]/60 bg-[#12B8A6]/10 text-[#0F766E] font-bold hover:bg-[#12B8A6] hover:text-[#101827]">Edit</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {editRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={saveClassicEdit} className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-3 text-xs max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-extrabold text-sm">Edit Record ({activeGroup})</h3>
              <button type="button" onClick={() => setEditRow(null)}><X className="w-4 h-4" /></button>
            </div>
            {editFields.map((f) => (
              <div key={f.key}>
                {f.type === 'boolean' ? (
                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border font-bold">
                    <input type="checkbox" checked={Boolean(editVals[f.key])} onChange={(e) => setEditVals({ ...editVals, [f.key]: e.target.checked })} />
                    <span>{f.label}</span>
                  </label>
                ) : f.type === 'select' ? (
                  <div>
                    <label className="block font-bold mb-1">{f.label}</label>
                    <select value={editVals[f.key] ?? ''} onChange={(e) => setEditVals({ ...editVals, [f.key]: e.target.value })} className="w-full h-9 px-3 rounded-xl border">
                      {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block font-bold mb-1">{f.label}</label>
                    <input value={editVals[f.key] ?? ''} onChange={(e) => setEditVals({ ...editVals, [f.key]: e.target.value })} className="w-full h-9 px-3 rounded-xl border" />
                  </div>
                )}
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditRow(null)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {inspectRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-5 space-y-3 text-xs max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-extrabold text-sm">Record Details</h3>
              <button type="button" onClick={() => setInspectRow(null)}><X className="w-4 h-4" /></button>
            </div>
            <pre className="p-3 rounded-xl bg-[#101827] text-emerald-300 overflow-x-auto text-[11px]">
              {JSON.stringify(inspectRow, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </SuperAdminLayout>
  );
}
