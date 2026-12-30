import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Copy,
  LogOut,
  Plus,
  Settings,
  ShieldCheck,
  Trash2,
  UserPlus
} from 'lucide-react';
import ProfessionalLayout from '../../layouts/ProfessionalLayout.jsx';
import { useProAuth } from '../../context/ProAuthContext.jsx';
import { proApi } from '../../services/proApi.js';
import { ExportMenu, ProFilterBar } from '../../components/pro/ProToolbar.jsx';
import SuperEmployeesCategoryCard from '../../components/SuperEmployeesCategoryCard.jsx';

export function ProEmployeesPage() {
  const [employees, setEmployees] = useState([]);
  const [superEmployees, setSuperEmployees] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [roles, setRoles] = useState([]);
  const [empFilters, setEmpFilters] = useState({ search: '', roleId: 'ALL', isActive: 'ALL', department: '' });
  const [form, setForm] = useState({ mode: 'INVITE', fullName: '', email: '', mobile: '', designation: '', department: '', roleId: '', password: '' });
  const [inviteBanner, setInviteBanner] = useState(null);
  const [directCreatedEmp, setDirectCreatedEmp] = useState(null);

  const load = async () => {
    const [eR, rR] = await Promise.all([proApi.get('/employees', { params: empFilters }), proApi.get('/roles')]);
    setEmployees(eR.data?.employees || []);
    setSuperEmployees(eR.data?.superEmployees || []);
    setInvitations(eR.data?.invitations || []);
    setRoles(rR.data?.roles || []);
  };
  useEffect(() => { load(); }, [empFilters]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setInviteBanner(null);
    setDirectCreatedEmp(null);
    const { data } = await proApi.post('/employees', {
      ...form,
      roleId: form.roleId || undefined,
      password: form.mode === 'DIRECT' ? form.password : undefined
    });
    if (data.invitePath) setInviteBanner(data);
    else if (data.employee?.employeeId) setDirectCreatedEmp(data.employee);
    setForm({ mode: 'INVITE', fullName: '', email: '', mobile: '', designation: '', department: '', roleId: '', password: '' });
    load();
  };

  return (
    <ProfessionalLayout title="Firm Team & Employee Management" subtitle="Invite or create firm staff, assign roles, toggle access, and keep employee permissions isolated by client.">
      {directCreatedEmp && (
        <div className="mb-4 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong>Employee Account Created!</strong> {directCreatedEmp.fullName} can sign in with 6-digit Employee ID:{' '}
            <code className="px-2 py-0.5 rounded bg-white border font-mono font-bold text-[#101827]">{directCreatedEmp.employeeId}</code>
          </div>
          <button type="button" onClick={() => navigator.clipboard?.writeText(directCreatedEmp.employeeId)} className="px-3 py-1 rounded-lg bg-emerald-700 text-white font-bold inline-flex items-center gap-1">
            <Copy className="w-3 h-3" /> Copy ID
          </button>
        </div>
      )}
      {inviteBanner && (
        <div className="mb-4 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong>Invitation Generated!</strong> Share this secure onboarding link: <code>{window.location.origin}{inviteBanner.invitePath}</code>
          </div>
          <button type="button" onClick={() => navigator.clipboard?.writeText(`${window.location.origin}${inviteBanner.invitePath}`)} className="px-3 py-1 rounded-lg bg-emerald-700 text-white font-bold inline-flex items-center gap-1">
            <Copy className="w-3 h-3" /> Copy Link
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-4 mb-5 space-y-3 text-xs">
        <div className="font-extrabold text-[#101827] flex items-center gap-1.5"><UserPlus className="w-4 h-4 text-[#12B8A6]" /> Add or Invite Employee</div>
        <div className="grid sm:grid-cols-4 gap-2.5">
          <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold">
            <option value="INVITE">Send Invitation Link</option>
            <option value="DIRECT">Direct Account Setup</option>
          </select>
          <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Full Name *" className="h-9 px-2.5 rounded-lg border border-slate-300" />
          <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Work Email *" className="h-9 px-2.5 rounded-lg border border-slate-300" />
          <input required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder="Mobile *" className="h-9 px-2.5 rounded-lg border border-slate-300" />
          <input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} placeholder="Designation (e.g. Audit Senior)" className="h-9 px-2.5 rounded-lg border border-slate-300" />
          <select value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
            <option value="">Default Audit Employee Role</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          {form.mode === 'DIRECT' && (
            <input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Initial Password *" className="h-9 px-2.5 rounded-lg border border-slate-300" />
          )}
          <button type="submit" className="h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Create / Invite</button>
        </div>
      </form>

      <div className="mb-4">
        <ProFilterBar
          moduleKey="team_employees"
          filters={empFilters}
          onChange={setEmpFilters}
          onReset={() => setEmpFilters({ search: '', roleId: 'ALL', isActive: 'ALL', department: '' })}
          searchPlaceholder="Search employees by name, email or Emp ID..."
          rightActions={<ExportMenu basePath="/employees/export" params={empFilters} filenamePrefix="pro-team-directory" />}
        >
          <select value={empFilters.roleId} onChange={(e) => setEmpFilters({ ...empFilters, roleId: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
            <option value="ALL">All Roles</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <select value={empFilters.isActive} onChange={(e) => setEmpFilters({ ...empFilters, isActive: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
            <option value="ALL">All Account Statuses</option>
            <option value="true">Active Only</option>
            <option value="false">Suspended Only</option>
          </select>
          <input value={empFilters.department} onChange={(e) => setEmpFilters({ ...empFilters, department: e.target.value })} placeholder="Filter Department" className="h-9 px-2.5 rounded-lg border" />
        </ProFilterBar>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs mb-5">
        <table className="w-full">
          <thead>
            <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
              <th className="p-3">Login ID (7-digit Owner / 6-digit Staff)</th>
              <th className="p-3">Name &amp; Email</th>
              <th className="p-3">Role</th>
              <th className="p-3">Assigned Clients</th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {employees.map((emp) => (
              <tr key={emp.id} className="border-b border-slate-100">
                <td className="p-3">
                  <span className="font-mono font-bold text-[#101827]">{emp.employeeId}</span>
                  <div className="text-[10px] text-[#64748B]">
                    {emp.isOwner ? '7-digit Owner (ID or Email login)' : '6-digit Employee (ID login only)'}
                  </div>
                </td>
                <td className="p-3"><div className="font-bold text-[#101827]">{emp.fullName}</div><div className="text-[#64748B]">{emp.email}</div></td>
                <td className="p-3">{emp.roleName}</td>
                <td className="p-3">{emp.clientAssignments?.map((a) => a.client?.companyName).join(', ') || (emp.isOwner ? 'All Workspace Clients' : 'None assigned')}</td>
                <td className="p-3"><span className={`px-2 py-0.5 rounded font-bold text-[10px] ${emp.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{emp.isActive ? 'ACTIVE' : 'SUSPENDED'}</span></td>
                <td className="p-3 flex gap-2">
                  {!emp.isOwner && (
                    <>
                      <button type="button" onClick={() => proApi.patch(`/employees/${emp.id}`, { isActive: !emp.isActive }).then(load)} className="px-2.5 py-1 rounded border border-slate-300 font-semibold">
                        {emp.isActive ? 'Suspend' : 'Activate'}
                      </button>
                      <button type="button" onClick={() => proApi.delete(`/employees/${emp.id}`).then(load)} className="p-1.5 rounded border border-rose-200 text-rose-600">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {invitations.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 text-xs space-y-2">
          <h3 className="font-extrabold text-[#101827]">Pending Invitations ({invitations.length})</h3>
          {invitations.map((inv) => (
            <div key={inv.id} className="flex justify-between items-center py-2 border-b border-slate-100 last:border-b-0">
              <span>{inv.fullName} ({inv.email}) — {inv.role?.name}</span>
              <button type="button" onClick={() => proApi.post(`/invitations/${inv.id}/revoke`).then(load)} className="text-rose-600 font-bold">Revoke</button>
            </div>
          ))}
        </div>
      )}

      <SuperEmployeesCategoryCard superEmployees={superEmployees} portalLabel="CA Audit Portal" />
    </ProfessionalLayout>
  );
}

export function ProRolesPage() {
  const [roles, setRoles] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState(['pro.client.view', 'pro.doc.view', 'pro.wp.view']);

  const load = () => proApi.get('/roles').then((r) => { setRoles(r.data.roles || []); setCatalog(r.data.permissionCatalog || []); });
  useEffect(() => { load(); }, []);

  const togglePerm = (key) => setSelected((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));

  const handleCreate = async (e) => {
    e.preventDefault();
    await proApi.post('/roles', { name, permissionKeys: selected });
    setName('');
    load();
  };

  return (
    <ProfessionalLayout title="Custom Roles & Granular Permissions" subtitle="Backend-enforced RBAC templates governing every API action inside BillMaster Professional.">
      <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-5 mb-5 space-y-4 text-xs">
        <div className="flex gap-2">
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="New Custom Role Name (e.g. GST Specialist)" className="flex-1 h-9 px-3 rounded-lg border border-slate-300" />
          <button type="submit" className="px-4 h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center gap-1"><Plus className="w-4 h-4" /> Create Role</button>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {catalog.map((p) => (
            <label key={p.key} className="flex items-center gap-2 p-2 rounded-lg bg-[#F7F8FA] cursor-pointer">
              <input type="checkbox" checked={selected.includes(p.key)} onChange={() => togglePerm(p.key)} />
              <span><strong>{p.label}</strong> <span className="text-[10px] text-[#64748B]">({p.group})</span></span>
            </label>
          ))}
        </div>
      </form>

      <div className="grid md:grid-cols-2 gap-4 text-xs">
        {roles.map((r) => (
          <div key={r.id} className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="flex justify-between font-bold text-sm text-[#101827]">
              <span>{r.name}</span>
              <span className="text-xs text-[#12B8A6]">{r._count?.users || 0} staff</span>
            </div>
            <div className="text-[#64748B] mt-1">{r.description}</div>
            <div className="flex flex-wrap gap-1 mt-2">
              {r.permissionKeys?.map((k) => <span key={k} className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-mono">{k}</span>)}
            </div>
          </div>
        ))}
      </div>
    </ProfessionalLayout>
  );
}

export function ProActivityLogsPage() {
  const [logs, setLogs] = useState([]);
  const [filters, setFilters] = useState({ search: '', action: 'ALL', dateFrom: '', dateTo: '' });
  useEffect(() => {
    proApi.get('/activity', { params: filters }).then((r) => setLogs(r.data || []));
  }, [filters]);
  return (
    <ProfessionalLayout title="Workspace Audit Trail & Activity Logs" subtitle="Immutable log of sign-ins, client updates, uploads, approvals, and downloads.">
      <div className="space-y-4">
        <ProFilterBar
          moduleKey="activity_logs"
          filters={filters}
          onChange={setFilters}
          onReset={() => setFilters({ search: '', action: 'ALL', dateFrom: '', dateTo: '' })}
          searchPlaceholder="Search actor, event summary, entity..."
          rightActions={<ExportMenu basePath="/activity/export" params={filters} filenamePrefix="pro-activity-logs" />}
        >
          <input type="date" value={filters.dateFrom} onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })} className="h-9 px-2.5 rounded-lg border" />
          <input type="date" value={filters.dateTo} onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })} className="h-9 px-2.5 rounded-lg border" />
        </ProFilterBar>
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
        <table className="w-full">
          <thead>
            <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
              <th className="p-3">Time</th>
              <th className="p-3">Actor</th>
              <th className="p-3">Action</th>
              <th className="p-3">Summary</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id} className="border-b border-slate-100">
                <td className="p-3 font-mono text-[11px]">{new Date(l.createdAt).toLocaleString()}</td>
                <td className="p-3 font-bold">{l.actorName} <span className="text-[#64748B] font-normal">({l.actorRole})</span></td>
                <td className="p-3"><span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10px]">{l.action}</span></td>
                <td className="p-3">{l.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
    </ProfessionalLayout>
  );
}

export function ProNotificationsPage() {
  const [items, setItems] = useState([]);
  const load = () => proApi.get('/notifications').then((r) => setItems(r.data.items || []));
  useEffect(() => { load(); }, []);

  return (
    <ProfessionalLayout
      title="Workspace Notifications"
      actions={
        <button type="button" onClick={() => proApi.post('/notifications/read-all').then(load)} className="px-3.5 py-2 rounded-xl bg-[#101827] text-white text-xs font-bold">
          Mark All Read
        </button>
      }
    >
      <div className="space-y-2.5 text-xs">
        {items.map((n) => (
          <div key={n.id} className={`p-4 rounded-2xl border flex justify-between items-center ${n.readAt ? 'bg-white border-slate-200' : 'bg-[#12B8A6]/10 border-[#12B8A6]'}`}>
            <div>
              <div className="font-bold text-[#101827]">{n.title}</div>
              <div className="text-[#64748B]">{n.message}</div>
            </div>
            {!n.readAt && (
              <button type="button" onClick={() => proApi.post(`/notifications/${n.id}/read`).then(load)} className="px-3 py-1 rounded-lg bg-[#101827] text-white font-bold">
                Read
              </button>
            )}
          </div>
        ))}
        {!items.length && <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-[#64748B]">No notifications yet.</div>}
      </div>
    </ProfessionalLayout>
  );
}

export function ProSettingsPage() {
  const { workspace, proUser, persistSession, logoutPro } = useProAuth();
  const [sec, setSec] = useState(null);
  const [firmName, setFirmName] = useState(workspace?.firmName || '');
  const [reportHeaderNote, setReportHeaderNote] = useState(workspace?.reportHeaderNote || '');
  const [reportFooterNote, setReportFooterNote] = useState(workspace?.reportFooterNote || '');
  const [msg, setMsg] = useState('');

  const loadSec = () => proApi.get('/auth/security').then((r) => setSec(r.data));
  useEffect(() => { loadSec(); }, []);

  const handleSaveOrg = async (e) => {
    e.preventDefault();
    const { data } = await proApi.patch('/workspace', { firmName, reportHeaderNote, reportFooterNote });
    persistSession({ workspace: data });
    setMsg('Organization branding & report header saved.');
  };

  const handleToggle2FA = async () => {
    await proApi.patch('/auth/security', { twoFactorEnabled: !sec?.twoFactorEnabled });
    loadSec();
  };

  return (
    <ProfessionalLayout title="Firm Settings, Branding & Security" subtitle="Customize firm report headers, inspect login history, manage 2FA, or revoke all active sessions.">
      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{msg}</div>}
      <div className="grid lg:grid-cols-2 gap-6 text-xs">
        {proUser?.isOwner && (
          <form onSubmit={handleSaveOrg} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#101827] flex items-center gap-2"><Settings className="w-4 h-4 text-[#12B8A6]" /> Organization &amp; Report Branding</h3>
            <div>
              <label className="font-semibold block mb-1">Firm / Organization Name</label>
              <input value={firmName} onChange={(e) => setFirmName(e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="font-semibold block mb-1">PDF Report Header Sub-note</label>
              <input value={reportHeaderNote} onChange={(e) => setReportHeaderNote(e.target.value)} placeholder="Chartered Accountants • Confidential Report" className="w-full h-9 px-3 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="font-semibold block mb-1">PDF Report Footer Disclaimer</label>
              <input value={reportFooterNote} onChange={(e) => setReportFooterNote(e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
            </div>
            <button type="submit" className="px-4 h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Save Workspace Settings</button>
          </form>
        )}

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <h3 className="text-sm font-extrabold text-[#101827] flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[#12B8A6]" /> Security, 2FA &amp; Sessions</h3>
          <div className="flex items-center justify-between p-3 rounded-xl bg-[#F7F8FA]">
            <span>Two-Factor Email/Code Verification</span>
            <button type="button" onClick={handleToggle2FA} className={`px-3 py-1 rounded-lg font-bold ${sec?.twoFactorEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'}`}>
              {sec?.twoFactorEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>
          <button type="button" onClick={() => logoutPro(true)} className="px-4 py-2 rounded-xl border border-rose-300 text-rose-700 font-bold inline-flex items-center gap-1.5">
            <LogOut className="w-3.5 h-3.5" /> Logout From All Devices
          </button>

          {sec?.loginHistory?.length > 0 && (
            <div>
              <div className="font-bold mb-2">Recent Login History</div>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {sec.loginHistory.map((h) => (
                  <div key={h.id} className="flex justify-between py-1 border-b border-slate-100">
                    <span>{h.status}</span>
                    <span className="text-[#64748B]">{new Date(h.createdAt).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </ProfessionalLayout>
  );
}
