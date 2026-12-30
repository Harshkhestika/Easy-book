import React, { useEffect, useState } from 'react';
import { CheckCircle2, Plus, Save, Settings } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { api } from '../../services/api.js';

export default function HrSettingsPage() {
  const [branches, setBranches] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [policyForm, setPolicyForm] = useState(null);
  const [components, setComponents] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [newLt, setNewLt] = useState({ name: '', code: '', isPaid: true, annualAllowance: '6' });
  const [newComp, setNewComp] = useState({ name: '', code: '', type: 'EARNING', category: 'ALLOWANCE', calcMode: 'FIXED', defaultValue: '0', isStatutory: false, isActive: true });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadAll = async () => {
    setErr('');
    try {
      const [polRes, stRes] = await Promise.all([
        api.get('/hr/policies'),
        api.get('/staff', { params: { status: 'active' } })
      ]);
      const pols = polRes.data.attendancePolicies || [];
      setBranches(polRes.data.branches || []);
      setComponents(polRes.data.salaryComponents || []);
      setLeaveTypes(polRes.data.leaveTypes || []);
      setStaffList(stRes.data.staff || stRes.data || []);

      const activePol = pols.find((p) => (p.branchId || '') === selectedBranchId) || pols[0];
      if (activePol) {
        setPolicyForm({
          attendanceMode: activePol.attendanceMode,
          allowMultipleShifts: activePol.allowMultipleShifts,
          workStartTime: activePol.workStartTime,
          workEndTime: activePol.workEndTime,
          graceMinutes: activePol.graceMinutes,
          breakMinutes: activePol.breakMinutes,
          standardHoursPerDay: activePol.standardHoursPerDay,
          halfDayThresholdHours: activePol.halfDayThresholdHours,
          enableLateArrival: activePol.enableLateArrival,
          enableEarlyDeparture: activePol.enableEarlyDeparture,
          enableOvertime: activePol.enableOvertime,
          overtimeMultiplier: activePol.overtimeMultiplier,
          enableWfh: activePol.enableWfh,
          enableOfficialDuty: activePol.enableOfficialDuty,
          allowCorrectionResubmit: activePol.allowCorrectionResubmit,
          salaryCalcBasis: activePol.salaryCalcBasis,
          fixedPayableDays: activePol.fixedPayableDays,
          holidayCompMode: activePol.holidayCompMode,
          holidayExtraPayMultiplier: activePol.holidayExtraPayMultiplier,
          alternateApproverUserId: activePol.alternateApproverUserId || ''
        });
      }
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Failed to load HR settings');
    }
  };

  useEffect(() => {
    loadAll();
  }, [selectedBranchId]);

  const handleSavePolicy = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await api.put('/hr/policies/attendance', {
        ...policyForm,
        branchId: selectedBranchId || null,
        alternateApproverUserId: policyForm.alternateApproverUserId || null
      });
      setMsg('Attendance & payroll policy saved to PostgreSQL.');
      await loadAll();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Failed to save policy');
    }
  };

  const handleToggleComponent = async (comp) => {
    await api.put('/hr/policies/salary-components', { ...comp, isActive: !comp.isActive });
    await loadAll();
  };

  const handleAddComponent = async (e) => {
    e.preventDefault();
    await api.put('/hr/policies/salary-components', newComp);
    setNewComp({ name: '', code: '', type: 'EARNING', category: 'ALLOWANCE', calcMode: 'FIXED', defaultValue: '0', isStatutory: false, isActive: true });
    setMsg('Salary component saved.');
    await loadAll();
  };

  const handleAddLeaveType = async (e) => {
    e.preventDefault();
    await api.put('/hr/leave-types', newLt);
    setNewLt({ name: '', code: '', isPaid: true, annualAllowance: '6' });
    setMsg('Leave type saved.');
    await loadAll();
  };

  return (
    <OwnerLayout>
      <div className="max-w-6xl mx-auto space-y-6">
        <PageHeader
          badge="HR Policies"
          title="HR, Attendance & Salary Policy Settings"
          subtitle="Configure attendance mode, shift timings, overtime, salary calculation basis, statutory components, and leave policies."
          actions={
            <select value={selectedBranchId} onChange={(e) => setSelectedBranchId(e.target.value)} className="erp-input h-9 w-auto font-medium">
              <option value="">Company-Wide Default Policy</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.warehouseCode || b.branchCode} — {b.name}</option>)}
            </select>
          }
        />

        {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{err}</div>}
        {msg && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-[#12B8A6]" /> {msg}</div>}

        {policyForm && (
          <form onSubmit={handleSavePolicy} className="erp-card p-5 space-y-4 text-xs">
            <h2 className="font-display font-bold text-sm">Attendance, Shift &amp; Payroll Calculation Rules</h2>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Attendance Mode</label>
                <select value={policyForm.attendanceMode} onChange={(e) => setPolicyForm({ ...policyForm, attendanceMode: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                  <option value="CHECKIN_CHECKOUT">Check-In &amp; Check-Out Timestamps</option>
                  <option value="SIMPLE">Simple Daily Submission</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Salary Calculation Basis</label>
                <select value={policyForm.salaryCalcBasis} onChange={(e) => setPolicyForm({ ...policyForm, salaryCalcBasis: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                  <option value="CALENDAR_DAYS">Calendar Days (28/30/31)</option>
                  <option value="FIXED_30">Fixed Payable Days (e.g. 30)</option>
                  <option value="WORKING_DAYS">Scheduled Working Days Only</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Holiday Work Compensation</label>
                <select value={policyForm.holidayCompMode} onChange={(e) => setPolicyForm({ ...policyForm, holidayCompMode: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                  <option value="EXTRA_PAY">Extra Pay Multiplier</option>
                  <option value="COMP_OFF">Compensatory Off Credit (+1 Day)</option>
                  <option value="NONE">No Additional Compensation</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Work Start Time</label>
                <input type="time" value={policyForm.workStartTime} onChange={(e) => setPolicyForm({ ...policyForm, workStartTime: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Work End Time</label>
                <input type="time" value={policyForm.workEndTime} onChange={(e) => setPolicyForm({ ...policyForm, workEndTime: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Alternate Approver (Fallback)</label>
                <select value={policyForm.alternateApproverUserId} onChange={(e) => setPolicyForm({ ...policyForm, alternateApproverUserId: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                  <option value="">None (Owner / Regular Manager)</option>
                  {staffList.map((s) => <option key={s.id} value={s.id}>{s.uid} — {s.fullName}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Grace Period (Minutes)</label>
                <input type="number" value={policyForm.graceMinutes} onChange={(e) => setPolicyForm({ ...policyForm, graceMinutes: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Standard Hours / Day</label>
                <input type="number" step="0.5" value={policyForm.standardHoursPerDay} onChange={(e) => setPolicyForm({ ...policyForm, standardHoursPerDay: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Overtime Multiplier</label>
                <input type="number" step="0.1" value={policyForm.overtimeMultiplier} onChange={(e) => setPolicyForm({ ...policyForm, overtimeMultiplier: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-2 pt-2">
              {[
                ['enableLateArrival', 'Track Late Arrivals'],
                ['enableEarlyDeparture', 'Track Early Departures'],
                ['enableOvertime', 'Enable Overtime Pay'],
                ['enableWfh', 'Enable Work From Home'],
                ['enableOfficialDuty', 'Enable Official Duty'],
                ['allowMultipleShifts', 'Allow Multiple Shifts / Day'],
                ['allowCorrectionResubmit', 'Allow Correction Requests']
              ].map(([k, lbl]) => (
                <label key={k} className="flex items-center gap-2 font-medium">
                  <input type="checkbox" checked={Boolean(policyForm[k])} onChange={(e) => setPolicyForm({ ...policyForm, [k]: e.target.checked })} />
                  <span>{lbl}</span>
                </label>
              ))}
            </div>

            <div className="flex justify-end">
              <button type="submit" className="erp-btn-primary">
                <Save className="w-4 h-4" /> Save HR Policy
              </button>
            </div>
          </form>
        )}

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Salary Components */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
            <h2 className="font-bold text-sm">Configurable Salary Components (Earnings &amp; Statutory)</h2>
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
              {components.map((c) => (
                <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{c.name} <span className="font-mono text-[10px] text-slate-400">({c.code})</span></div>
                    <div className="text-[10px] text-slate-500">{c.type} · {c.calcMode} · Default: {Number(c.defaultValue)} {c.isStatutory ? '· Statutory' : ''}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleComponent(c)}
                    className={`px-2.5 py-1 rounded-lg font-semibold ${c.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}
                  >
                    {c.isActive ? 'Active' : 'Inactive'}
                  </button>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddComponent} className="grid grid-cols-3 gap-2 pt-2 border-t">
              <input required value={newComp.name} onChange={(e) => setNewComp({ ...newComp, name: e.target.value })} placeholder="Name" className="h-8 px-2 rounded-lg border" />
              <input required value={newComp.code} onChange={(e) => setNewComp({ ...newComp, code: e.target.value })} placeholder="CODE" className="h-8 px-2 rounded-lg border" />
              <select value={newComp.type} onChange={(e) => setNewComp({ ...newComp, type: e.target.value, category: e.target.value === 'EARNING' ? 'ALLOWANCE' : 'OTHER' })} className="h-8 px-2 rounded-lg border">
                <option value="EARNING">Earning</option>
                <option value="DEDUCTION">Deduction</option>
              </select>
              <button type="submit" className="col-span-3 h-8 rounded-lg bg-[#12B8A6] text-white font-semibold inline-flex items-center justify-center gap-1"><Plus className="w-3.5 h-3.5" /> Add Salary Component</button>
            </form>
          </div>

          {/* Leave Types Config */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
            <h2 className="font-bold text-sm">Leave Types &amp; Annual Allowances</h2>
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
              {leaveTypes.map((lt) => (
                <div key={lt.id} className="py-2 flex items-center justify-between">
                  <div>
                    <div className="font-semibold">{lt.name} ({lt.code})</div>
                    <div className="text-[10px] text-slate-500">{lt.isPaid ? 'Paid' : 'Unpaid'} · {Number(lt.annualAllowance)} days/yr · {lt.accrualFrequency}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-blue-50 text-[#12B8A6] font-semibold">{lt.isActive ? 'Active' : 'Inactive'}</span>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddLeaveType} className="grid grid-cols-4 gap-2 pt-2 border-t">
              <input required value={newLt.name} onChange={(e) => setNewLt({ ...newLt, name: e.target.value })} placeholder="Leave Name" className="col-span-2 h-8 px-2 rounded-lg border" />
              <input required value={newLt.code} onChange={(e) => setNewLt({ ...newLt, code: e.target.value })} placeholder="CODE" className="h-8 px-2 rounded-lg border" />
              <input required type="number" value={newLt.annualAllowance} onChange={(e) => setNewLt({ ...newLt, annualAllowance: e.target.value })} placeholder="Days" className="h-8 px-2 rounded-lg border" />
              <label className="col-span-2 flex items-center gap-1.5"><input type="checkbox" checked={newLt.isPaid} onChange={(e) => setNewLt({ ...newLt, isPaid: e.target.checked })} /> Paid Leave</label>
              <button type="submit" className="col-span-2 h-8 rounded-lg bg-[#12B8A6] text-white font-semibold inline-flex items-center justify-center gap-1"><Plus className="w-3.5 h-3.5" /> Add Leave Type</button>
            </form>
          </div>
        </div>
      </div>
    </OwnerLayout>
  );
}
