import React, { useEffect, useState } from 'react';
import { CalendarDays, Check, CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';

const WEEKDAYS = [
  { idx: 0, label: 'Sunday' },
  { idx: 1, label: 'Monday' },
  { idx: 2, label: 'Tuesday' },
  { idx: 3, label: 'Wednesday' },
  { idx: 4, label: 'Thursday' },
  { idx: 5, label: 'Friday' },
  { idx: 6, label: 'Saturday' }
];

export default function HolidaysWeeklyOffsPage() {
  const { user, branches, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWh = !isOwner && user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWh ? WarehouseLayout : EmployeeLayout;

  const canManageHolidays = isOwner || hasPermission?.('hr.manage_holidays');
  const canManageWeeklyOffs = isOwner || hasPermission?.('hr.manage_weekly_offs');

  const [tab, setTab] = useState('HOLIDAYS');
  const [holidays, setHolidays] = useState([]);
  const [weeklyOffs, setWeeklyOffs] = useState([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  // Add Holiday Form
  const [hForm, setHForm] = useState({
    name: '',
    holidayDate: '',
    description: '',
    holidayType: 'FESTIVAL',
    isPaid: true,
    isRecurringAnnual: false,
    locationScope: 'ALL',
    applicableBranchIds: []
  });

  // Weekly Off Form
  const [wForm, setWForm] = useState({
    branchId: '',
    name: 'Standard Weekly Off',
    offDays: [0],
    alternateSaturdays: [],
    applicableScope: 'BOTH'
  });

  const loadData = async () => {
    setErr('');
    try {
      const [hRes, pRes] = await Promise.all([
        api.get('/hr/holidays'),
        api.get('/hr/policies')
      ]);
      setHolidays(hRes.data || []);
      setWeeklyOffs(pRes.data?.weeklyOffPolicies || []);
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Failed to load holidays & weekly offs');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddHoliday = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await api.post('/hr/holidays', hForm);
      setHForm({ name: '', holidayDate: '', description: '', holidayType: 'FESTIVAL', isPaid: true, isRecurringAnnual: false, locationScope: 'ALL', applicableBranchIds: [] });
      setMsg(isOwner ? 'Holiday added and announced to employees.' : 'Holiday request submitted for Owner approval.');
      await loadData();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Failed to save holiday');
    }
  };

  const handleSaveWeeklyOff = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await api.put('/hr/policies/weekly-offs', {
        ...wForm,
        branchId: wForm.branchId || null
      });
      setMsg('Weekly off schedule saved cleanly.');
      await loadData();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Failed to save weekly off policy');
    }
  };

  const toggleDay = (idx) => {
    setWForm((prev) => ({
      ...prev,
      offDays: prev.offDays.includes(idx) ? prev.offDays.filter((d) => d !== idx) : [...prev.offDays, idx]
    }));
  };

  const toggleAltSat = (wk) => {
    setWForm((prev) => ({
      ...prev,
      alternateSaturdays: prev.alternateSaturdays.includes(wk)
        ? prev.alternateSaturdays.filter((x) => x !== wk)
        : [...prev.alternateSaturdays, wk]
    }));
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="HR Schedule"
          title="Holidays & Weekly Offs"
          subtitle="Configure company, festival, branch, and warehouse holidays alongside branch-specific weekly off schedules."
          actions={
            <>
              <button type="button" onClick={() => setTab('HOLIDAYS')} className={tab === 'HOLIDAYS' ? 'erp-btn-navy' : 'erp-btn-secondary'}>
                Holidays Calendar
              </button>
              <button type="button" onClick={() => setTab('WEEKLY_OFFS')} className={tab === 'WEEKLY_OFFS' ? 'erp-btn-navy' : 'erp-btn-secondary'}>
                Weekly Off Schedules
              </button>
            </>
          }
        />

        {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{err}</div>}
        {msg && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-[#12B8A6]" /> {msg}</div>}

        {tab === 'HOLIDAYS' ? (
          <div className="grid lg:grid-cols-3 gap-6">
            {canManageHolidays && (
              <form onSubmit={handleAddHoliday} className="erp-card p-5 space-y-3 text-xs h-fit">
                <h2 className="font-display font-bold text-sm">{isOwner ? 'Create Company / Branch Holiday' : 'Request Branch Holiday'}</h2>
                <input required value={hForm.name} onChange={(e) => setHForm({ ...hForm, name: e.target.value })} placeholder="Holiday Name (e.g. Diwali)" className="erp-input h-9" />
                <input required type="date" value={hForm.holidayDate} onChange={(e) => setHForm({ ...hForm, holidayDate: e.target.value })} className="erp-input h-9" />
                <select value={hForm.holidayType} onChange={(e) => setHForm({ ...hForm, holidayType: e.target.value })} className="erp-input h-9">
                  <option value="PUBLIC">Public Holiday</option>
                  <option value="FESTIVAL">Festival (Diwali, Holi, Eid...)</option>
                  <option value="COMPANY">Company Holiday</option>
                  <option value="LOCAL">Local Holiday</option>
                  <option value="SPECIAL">Special Holiday</option>
                </select>
                {isOwner && (
                  <select value={hForm.locationScope} onChange={(e) => setHForm({ ...hForm, locationScope: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                    <option value="ALL">All Branches &amp; Warehouses</option>
                    <option value="REGULAR">Regular Branches Only</option>
                    <option value="WAREHOUSE">Warehouses Only</option>
                    <option value="SPECIFIC">Specific Branches</option>
                  </select>
                )}
                {isOwner && hForm.locationScope === 'SPECIFIC' && (
                  <div className="max-h-32 overflow-y-auto border rounded-xl p-2 space-y-1">
                    {branches.map((b) => (
                      <label key={b.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={hForm.applicableBranchIds.includes(b.id)}
                          onChange={() =>
                            setHForm((p) => ({
                              ...p,
                              applicableBranchIds: p.applicableBranchIds.includes(b.id)
                                ? p.applicableBranchIds.filter((x) => x !== b.id)
                                : [...p.applicableBranchIds, b.id]
                            }))
                          }
                        />
                        <span>{b.name} ({b.branchType})</span>
                      </label>
                    ))}
                  </div>
                )}
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={hForm.isPaid} onChange={(e) => setHForm({ ...hForm, isPaid: e.target.checked })} /> Paid Holiday</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={hForm.isRecurringAnnual} onChange={(e) => setHForm({ ...hForm, isRecurringAnnual: e.target.checked })} /> Recurring Annual</label>
                </div>
                <textarea rows={2} value={hForm.description} onChange={(e) => setHForm({ ...hForm, description: e.target.value })} placeholder="Description (optional)" className="w-full p-2.5 rounded-xl border border-slate-200" />
                <button type="submit" className="erp-btn-primary w-full h-9">
                  <Plus className="w-4 h-4" /> {isOwner ? 'Save & Announce Holiday' : 'Submit Holiday Request'}
                </button>
              </form>
            )}

            <div className={`${canManageHolidays ? 'lg:col-span-2' : 'lg:col-span-3'} bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 overflow-x-auto`}>
              <table className="w-full text-xs">
                <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                  <tr>
                    <th className="p-3 text-left">Date</th>
                    <th className="p-3 text-left">Holiday Name</th>
                    <th className="p-3 text-left">Type</th>
                    <th className="p-3 text-left">Scope</th>
                    <th className="p-3 text-center">Paid</th>
                    <th className="p-3 text-center">Status</th>
                    {isOwner && <th className="p-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {holidays.length === 0 ? (
                    <tr><td colSpan={7} className="p-8 text-center text-slate-500">No holidays configured yet.</td></tr>
                  ) : holidays.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono font-bold text-[#12B8A6]">{h.dateKey}{h.isRecurringAnnual ? ' ↻' : ''}</td>
                      <td className="p-3"><div className="font-semibold">{h.name}</div><div className="text-[10px] text-slate-400">{h.description}</div></td>
                      <td className="p-3">{h.holidayType}</td>
                      <td className="p-3">{h.locationScope}</td>
                      <td className="p-3 text-center">{h.isPaid ? 'Yes' : 'No'}</td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          h.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800'
                            : h.status === 'REJECTED' ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                        }`}>{h.status}</span>
                      </td>
                      {isOwner && (
                        <td className="p-3 text-right space-x-1">
                          {h.status === 'PENDING_APPROVAL' && (
                            <button type="button" onClick={() => api.post(`/hr/holidays/${h.id}/review`, { action: 'APPROVE' }).then(loadData)} className="px-2 py-1 rounded bg-emerald-600 text-white"><Check className="w-3 h-3" /></button>
                          )}
                          <button type="button" onClick={() => api.delete(`/hr/holidays/${h.id}`).then(loadData)} className="p-1.5 rounded hover:bg-rose-50 text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="grid lg:grid-cols-3 gap-6">
            {canManageWeeklyOffs && (
              <form onSubmit={handleSaveWeeklyOff} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 p-5 space-y-3 text-xs h-fit">
                <h2 className="font-bold text-sm">Configure Weekly Off Rule</h2>
                <input required value={wForm.name} onChange={(e) => setWForm({ ...wForm, name: e.target.value })} placeholder="Schedule Name" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">Apply To Branch / Warehouse</label>
                  <select value={wForm.branchId} onChange={(e) => setWForm({ ...wForm, branchId: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                    {isOwner && <option value="">Company Default (All Locations)</option>}
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.warehouseCode || b.branchCode} — {b.name} ({b.branchType})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">Weekly Closed Days</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {WEEKDAYS.map((d) => (
                      <label key={d.idx} className="flex items-center gap-2 p-1.5 rounded-lg border border-slate-100">
                        <input type="checkbox" checked={wForm.offDays.includes(d.idx)} onChange={() => toggleDay(d.idx)} />
                        <span>{d.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">Alternate Saturdays Off</label>
                  <div className="flex flex-wrap gap-2">
                    {[1, 2, 3, 4, 5].map((wk) => (
                      <label key={wk} className="flex items-center gap-1 px-2 py-1 rounded-lg border">
                        <input type="checkbox" checked={wForm.alternateSaturdays.includes(wk)} onChange={() => toggleAltSat(wk)} />
                        <span>{wk}th Sat</span>
                      </label>
                    ))}
                  </div>
                </div>
                <button type="submit" className="w-full h-9 rounded-xl bg-[#12B8A6] text-white font-semibold">Save Weekly Off Rule</button>
              </form>
            )}

            <div className={`${canManageWeeklyOffs ? 'lg:col-span-2' : 'lg:col-span-3'} bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 overflow-x-auto`}>
              <table className="w-full text-xs">
                <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                  <tr>
                    <th className="p-3 text-left">Policy Name</th>
                    <th className="p-3 text-left">Branch / Warehouse</th>
                    <th className="p-3 text-left">Weekly Off Days</th>
                    <th className="p-3 text-left">Alternate Saturdays</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {weeklyOffs.map((w) => (
                    <tr key={w.id}>
                      <td className="p-3 font-semibold">{w.name}</td>
                      <td className="p-3">{w.branch ? `${w.branch.branchCode} — ${w.branch.name}` : 'Company Default'}</td>
                      <td className="p-3">{(w.offDays || []).map((idx) => WEEKDAYS.find((x) => x.idx === Number(idx))?.label).join(', ') || 'None'}</td>
                      <td className="p-3">{(w.alternateSaturdays || []).length ? (w.alternateSaturdays || []).map((n) => `${n}th Sat`).join(', ') : 'None'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
