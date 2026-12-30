import React, { useEffect, useState } from 'react';
import {
  Copy,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserPlus
} from 'lucide-react';
import { proApi } from '../../../services/proApi.js';

export default function ClientPortalAccessTab({ clientId, assignments = [], canManageEmployees, canManagePortal, onReload }) {
  const [accessList, setAccessList] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [assignForm, setAssignForm] = useState({
    userId: '',
    responsibility: 'Audit Associate',
    canViewFinancials: true,
    canEditFinancials: true,
    canManageDocs: true,
    canManageAudit: true
  });
  const [portalForm, setPortalForm] = useState({
    contactName: '',
    email: '',
    password: '',
    allowClientUpload: false
  });
  const [createdBanner, setCreatedBanner] = useState(null);

  const load = async () => {
    const [pRes, eRes] = await Promise.all([
      proApi.get(`/clients/${clientId}/portal-access`).catch(() => ({ data: [] })),
      proApi.get('/employees').catch(() => ({ data: { employees: [] } }))
    ]);
    setAccessList(pRes.data || []);
    setEmployees(eRes.data?.employees || []);
  };

  useEffect(() => {
    load();
  }, [clientId]);

  const handleAssign = async (e) => {
    e.preventDefault();
    if (!assignForm.userId) return;
    await proApi.post(`/clients/${clientId}/assignments`, assignForm);
    setAssignForm({ ...assignForm, userId: '' });
    onReload?.();
  };

  const handleRemoveAssignment = async (userId) => {
    await proApi.delete(`/clients/${clientId}/assignments/${userId}`);
    onReload?.();
  };

  const handleCreatePortal = async (e) => {
    e.preventDefault();
    const { data } = await proApi.post(`/clients/${clientId}/portal-access`, {
      ...portalForm,
      password: portalForm.password.trim() || undefined
    });
    setCreatedBanner(data);
    setPortalForm({ contactName: '', email: '', password: '', allowClientUpload: false });
    load();
  };

  const handleTogglePortal = async (acc, field, val) => {
    const { data } = await proApi.patch(`/portal-access/${acc.id}`, { [field]: val });
    if (data.activationUrl) setCreatedBanner(data);
    load();
  };

  const copyText = (txt) => navigator.clipboard?.writeText(txt);

  return (
    <div className="grid lg:grid-cols-2 gap-6 text-xs">
      {/* Assigned Firm Staff */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <h3 className="text-sm font-extrabold text-[#101827] flex items-center gap-2"><UserPlus className="w-4 h-4 text-[#12B8A6]" /> Assigned Firm Staff ({assignments.length})</h3>
        {canManageEmployees && (
          <form onSubmit={handleAssign} className="bg-[#F7F8FA] p-3.5 rounded-xl space-y-2.5">
            <select value={assignForm.userId} onChange={(e) => setAssignForm({ ...assignForm, userId: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="">Select Employee to Assign...</option>
              {employees.filter((e) => !e.isOwner && e.isActive).map((emp) => (
                <option key={emp.id} value={emp.id}>{emp.fullName} ({emp.roleName})</option>
              ))}
            </select>
            <input value={assignForm.responsibility} onChange={(e) => setAssignForm({ ...assignForm, responsibility: e.target.value })} placeholder="Responsibility" className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white" />
            <div className="flex flex-wrap gap-3">
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={assignForm.canEditFinancials} onChange={(e) => setAssignForm({ ...assignForm, canEditFinancials: e.target.checked })} /> Edit Finance</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={assignForm.canManageDocs} onChange={(e) => setAssignForm({ ...assignForm, canManageDocs: e.target.checked })} /> Manage Docs</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={assignForm.canManageAudit} onChange={(e) => setAssignForm({ ...assignForm, canManageAudit: e.target.checked })} /> Audit Work</label>
            </div>
            <button type="submit" className="px-4 h-9 rounded-lg bg-[#101827] text-white font-bold">Assign to Client</button>
          </form>
        )}

        <div className="space-y-2">
          {assignments.map((a) => (
            <div key={a.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between">
              <div>
                <div className="font-bold text-[#101827]">{a.user?.fullName} <span className="text-[10px] font-mono text-[#64748B]">{a.user?.employeeId}</span></div>
                <div className="text-[11px] text-[#64748B]">{a.responsibility} • {a.user?.roleKey}</div>
              </div>
              {canManageEmployees && (
                <button type="button" onClick={() => handleRemoveAssignment(a.userId)} className="text-rose-600 font-bold hover:underline">
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Read-Only Client Portal Accounts */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-[#101827] flex items-center gap-2"><Lock className="w-4 h-4 text-[#D6B46A]" /> Read-Only Client Portal Credentials</h3>
        </div>

        {createdBanner && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1.5">
            <div className="font-extrabold text-emerald-900">Portal Access Provisioned ({createdBanner.loginId})</div>
            <div className="text-[11px] text-emerald-800 break-all">
              Activation URL: <code>{window.location.origin}{createdBanner.activationUrl}</code>
            </div>
            <button
              type="button"
              onClick={() => copyText(`${window.location.origin}${createdBanner.activationUrl}`)}
              className="px-2.5 py-1 rounded bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
            >
              <Copy className="w-3 h-3" /> Copy Secure Activation Link
            </button>
          </div>
        )}

        {canManagePortal && (
          <form onSubmit={handleCreatePortal} className="bg-[#F7F8FA] p-3.5 rounded-xl space-y-2.5">
            <div className="grid sm:grid-cols-2 gap-2">
              <input required value={portalForm.contactName} onChange={(e) => setPortalForm({ ...portalForm, contactName: e.target.value })} placeholder="Client Contact Name *" className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white" />
              <input type="email" required value={portalForm.email} onChange={(e) => setPortalForm({ ...portalForm, email: e.target.value })} placeholder="Client Email *" className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white" />
            </div>
            <input type="password" minLength={8} value={portalForm.password} onChange={(e) => setPortalForm({ ...portalForm, password: e.target.value })} placeholder="Optional initial password (or leave blank for activation link)" className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white" />
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-1.5 font-semibold">
                <input type="checkbox" checked={portalForm.allowClientUpload} onChange={(e) => setPortalForm({ ...portalForm, allowClientUpload: e.target.checked })} /> Allow Client Doc Upload
              </label>
              <button type="submit" className="px-4 h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Create Client Login
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2">
          {accessList.map((acc) => (
            <div key={acc.id} className="p-3 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-bold text-[#101827]">{acc.contactName} • <span className="font-mono text-[#12B8A6]">{acc.loginId}</span></div>
                  <div className="text-[11px] text-[#64748B]">{acc.email} • {acc.hasPassword ? 'Password Active' : 'Pending Activation'}</div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${acc.isEnabled ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                  {acc.isEnabled ? 'ENABLED' : 'DISABLED'}
                </span>
              </div>
              {canManagePortal && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button type="button" onClick={() => handleTogglePortal(acc, 'isEnabled', !acc.isEnabled)} className="px-2.5 py-1 rounded-lg border border-slate-300 font-semibold">
                    {acc.isEnabled ? 'Disable Access' : 'Enable Access'}
                  </button>
                  <button type="button" onClick={() => handleTogglePortal(acc, 'allowClientUpload', !acc.allowClientUpload)} className="px-2.5 py-1 rounded-lg border border-slate-300 font-semibold">
                    {acc.allowClientUpload ? 'Disable Client Upload' : 'Allow Client Upload'}
                  </button>
                  <button type="button" onClick={() => handleTogglePortal(acc, 'regenerateInvite', true)} className="px-2.5 py-1 rounded-lg border border-slate-300 font-semibold inline-flex items-center gap-1">
                    <RefreshCw className="w-3 h-3" /> New Activation Link
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
