import React, { useEffect, useState } from 'react';
import { CheckCircle2, Edit3, Plus, Wallet, X } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';

export default function SalaryManagementPage() {
  const { user, branches, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWh = !isOwner && user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWh ? WarehouseLayout : EmployeeLayout;

  const canManage = isOwner || hasPermission?.('salary.create') || hasPermission?.('salary.edit');
  const canViewAll = isOwner || hasPermission?.('salary.view_employees');
  const canAdvances = isOwner || hasPermission?.('salary.manage_advances');

  const [tab, setTab] = useState('SALARIES');
  const [rows, setRows] = useState([]);
  const [myDetail, setMyDetail] = useState(null);
  const [advances, setAdvances] = useState([]);
  const [components, setComponents] = useState([]);
  const [locationType, setLocationType] = useState('ALL');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  // Edit Salary Modal
  const [editTarget, setEditTarget] = useState(null);
  const [sForm, setSForm] = useState({
    salaryType: 'MONTHLY',
    basicSalary: '25000',
    dailyRate: '',
    hourlyRate: '',
    paymentMethod: 'BANK_TRANSFER',
    effectiveFrom: new Date().toISOString().slice(0, 10),
    notes: '',
    components: []
  });

  // Advance Modal
  const [advOpen, setAdvOpen] = useState(false);
  const [advForm, setAdvForm] = useState({
    userId: '',
    amount: '',
    reason: '',
    recoveryMethod: 'MONTHLY_INSTALLMENT',
    recoveryPerMonth: ''
  });

  const loadData = async () => {
    setErr('');
    try {
      const [polRes, advRes] = await Promise.all([
        api.get('/hr/policies'),
        api.get('/hr/advances')
      ]);
      setComponents(polRes.data?.salaryComponents || []);
      setAdvances(advRes.data || []);

      if (canViewAll) {
        const salRes = await api.get('/hr/salaries', {
          params: { ...(isOwner && locationType !== 'ALL' ? { locationType } : {}) }
        });
        setRows(salRes.data || []);
        if (!advForm.userId && salRes.data?.[0]) {
          setAdvForm((f) => ({ ...f, userId: salRes.data[0].userId }));
        }
      } else {
        const meRes = await api.get('/hr/salaries/me');
        setMyDetail(meRes.data);
      }
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Failed to load salary data');
    }
  };

  useEffect(() => {
    loadData();
  }, [locationType]);

  const openEditModal = (row) => {
    setEditTarget(row);
    const existingComps = Array.isArray(row.salary?.components) && row.salary.components.length
      ? row.salary.components.map((c) => ({ ...c, value: c.inputValue ?? c.amount ?? 0 }))
      : components
          .filter((c) => c.code !== 'BASIC' && c.code !== 'OVERTIME' && c.code !== 'ADVANCE_RECOVERY' && c.isActive)
          .map((c) => ({ code: c.code, name: c.name, type: c.type, category: c.category, calcMode: c.calcMode, value: Number(c.defaultValue || 0), isStatutory: c.isStatutory }));

    setSForm({
      salaryType: row.salary?.salaryType || 'MONTHLY',
      basicSalary: String(row.salary?.basicSalary ?? '25000'),
      dailyRate: String(row.salary?.dailyRate || ''),
      hourlyRate: String(row.salary?.hourlyRate || ''),
      paymentMethod: row.salary?.paymentMethod || 'BANK_TRANSFER',
      effectiveFrom: new Date().toISOString().slice(0, 10),
      notes: row.salary?.notes || '',
      components: existingComps
    });
  };

  const handleSaveSalary = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setErr('');
    setMsg('');
    try {
      await api.put(`/hr/salaries/${editTarget.userId}`, {
        ...sForm,
        basicSalary: Number(sForm.basicSalary || 0),
        dailyRate: sForm.dailyRate ? Number(sForm.dailyRate) : undefined,
        hourlyRate: sForm.hourlyRate ? Number(sForm.hourlyRate) : undefined,
        components: sForm.components.map((c) => ({ ...c, value: Number(c.value || 0) }))
      });
      setEditTarget(null);
      setMsg(`Saved salary structure for ${editTarget.fullName}.`);
      await loadData();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Failed to save salary structure');
    }
  };

  const handleSaveAdvance = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await api.post('/hr/advances', {
        ...advForm,
        amount: Number(advForm.amount),
        recoveryPerMonth: advForm.recoveryPerMonth ? Number(advForm.recoveryPerMonth) : undefined
      });
      setAdvOpen(false);
      setAdvForm((f) => ({ ...f, amount: '', reason: '', recoveryPerMonth: '' }));
      setMsg('Salary advance recorded.');
      await loadData();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Failed to save salary advance');
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Compensation"
          title="Salary Management & Advances"
          subtitle="Confidential employee salary structures, configurable earnings/deductions, and advance recovery schedules."
          actions={
            <div className="flex flex-wrap gap-2 text-xs">
              <button type="button" onClick={() => setTab('SALARIES')} className={tab === 'SALARIES' ? 'erp-btn-navy' : 'erp-btn-secondary'}>
                Salary Profiles
              </button>
              <button type="button" onClick={() => setTab('ADVANCES')} className={tab === 'ADVANCES' ? 'erp-btn-navy' : 'erp-btn-secondary'}>
                Salary Advances ({advances.length})
              </button>
              {isOwner && tab === 'SALARIES' && (
                <select value={locationType} onChange={(e) => setLocationType(e.target.value)} className="erp-input h-9 w-auto">
                  <option value="ALL">All Locations</option>
                  <option value="REGULAR">Branches</option>
                  <option value="WAREHOUSE">Warehouses</option>
                </select>
              )}
              {tab === 'ADVANCES' && (
                <button type="button" onClick={() => setAdvOpen(true)} className="erp-btn-primary">
                  <Plus className="w-4 h-4" /> {canAdvances ? 'Record Advance' : 'Request Advance'}
                </button>
              )}
            </div>
          }
        />

        {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{err}</div>}
        {msg && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-[#12B8A6]" /> {msg}</div>}

        {tab === 'SALARIES' ? (
          canViewAll ? (
            <div className="erp-card overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
                  <tr>
                    <th className="erp-th">Employee ID</th>
                    <th className="erp-th">Name &amp; Designation</th>
                    <th className="erp-th">Branch / WH</th>
                    <th className="erp-th">Salary Type</th>
                    <th className="erp-th text-right">Basic</th>
                    <th className="erp-th text-right">Allowances</th>
                    <th className="erp-th text-right">Monthly Gross</th>
                    <th className="erp-th text-center">Pay Method</th>
                    {canManage && <th className="erp-th text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.length === 0 ? (
                    <tr><td colSpan={9} className="p-8 text-center text-[#64748B]">No employees found in scope.</td></tr>
                  ) : rows.map((r) => (
                    <tr key={r.userId} className="hover:bg-[#F7F8FA]/70">
                      <td className="p-3 font-mono font-bold text-[#12B8A6]">{r.uid}</td>
                      <td className="p-3"><div className="font-semibold">{r.fullName}</div><div className="text-[11px] text-[#64748B]">{r.designation}</div></td>
                      <td className="p-3">{r.branch ? `${r.branch.warehouseCode || r.branch.branchCode} — ${r.branch.name}` : '—'}</td>
                      <td className="p-3">{r.salary?.salaryType || <span className="text-amber-600">Not Configured</span>}</td>
                      <td className="p-3 text-right">₹{Number(r.salary?.basicSalary || 0).toLocaleString('en-IN')}</td>
                      <td className="p-3 text-right">₹{Number(r.salary?.allowancesTotal || 0).toLocaleString('en-IN')}</td>
                      <td className="p-3 text-right font-bold text-[#101827] dark:text-white">₹{Number(r.salary?.grossMonthlySalary || 0).toLocaleString('en-IN')}</td>
                      <td className="p-3 text-center">{r.salary?.paymentMethod || '—'}</td>
                      {canManage && (
                        <td className="p-3 text-right">
                          <button type="button" onClick={() => openEditModal(r)} className="erp-btn-secondary py-1 px-2.5 text-[#12B8A6]">
                            <Edit3 className="w-3 h-3" /> {r.salary ? 'Edit' : 'Set Salary'}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="erp-card p-5 space-y-4 text-xs">
              <h2 className="font-display font-bold text-sm">My Salary Structure</h2>
              {!myDetail?.currentSalary ? (
                <p className="text-[#64748B]">Your salary profile has not been configured yet by Owner/HR.</p>
              ) : (
                <div className="grid sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-[#F7F8FA]"><div className="text-[#64748B]">Salary Type</div><div className="font-bold text-sm mt-0.5">{myDetail.currentSalary.salaryType}</div></div>
                  <div className="p-3 rounded-xl bg-[#F7F8FA]"><div className="text-[#64748B]">Basic Salary</div><div className="font-bold text-sm mt-0.5">₹{Number(myDetail.currentSalary.basicSalary).toLocaleString('en-IN')}</div></div>
                  <div className="p-3 rounded-xl bg-[#F7F8FA]"><div className="text-[#64748B]">Allowances</div><div className="font-bold text-sm mt-0.5">₹{Number(myDetail.currentSalary.allowancesTotal).toLocaleString('en-IN')}</div></div>
                  <div className="p-3 rounded-xl bg-[#12B8A6]/12 text-[#0e9384]"><div className="opacity-80">Monthly Gross</div><div className="font-extrabold text-sm mt-0.5">₹{Number(myDetail.currentSalary.grossMonthlySalary).toLocaleString('en-IN')}</div></div>
                </div>
              )}
            </div>
          )
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                <tr>
                  <th className="p-3 text-left">Adv #</th>
                  <th className="p-3 text-left">Employee</th>
                  <th className="p-3 text-left">Reason</th>
                  <th className="p-3 text-right">Amount</th>
                  <th className="p-3 text-right">Recovered</th>
                  <th className="p-3 text-right">Remaining</th>
                  <th className="p-3 text-center">Method</th>
                  <th className="p-3 text-center">Status</th>
                  {canAdvances && <th className="p-3 text-right">Review</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {advances.map((a) => (
                  <tr key={a.id}>
                    <td className="p-3 font-mono font-bold text-[#12B8A6]">{a.advanceNo}</td>
                    <td className="p-3">{a.user?.fullName} ({a.employeeUid})</td>
                    <td className="p-3">{a.reason}</td>
                    <td className="p-3 text-right font-bold">₹{Number(a.amount).toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right text-emerald-600">₹{Number(a.recoveredAmount).toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right font-bold text-amber-700">₹{Number(a.remainingBalance).toLocaleString('en-IN')}</td>
                    <td className="p-3 text-center">{a.recoveryMethod}</td>
                    <td className="p-3 text-center font-semibold">{a.status}</td>
                    {canAdvances && (
                      <td className="p-3 text-right space-x-1">
                        {a.status === 'PENDING_APPROVAL' && a.userId !== user?.id && (
                          <>
                            <button type="button" onClick={() => api.post(`/hr/advances/${a.id}/review`, { action: 'APPROVE' }).then(loadData)} className="px-2 py-1 rounded bg-emerald-600 text-white">Approve</button>
                            <button type="button" onClick={() => api.post(`/hr/advances/${a.id}/review`, { action: 'REJECT', reason: 'Declined' }).then(loadData)} className="px-2 py-1 rounded bg-rose-600 text-white">Reject</button>
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Set / Edit Salary Structure Modal */}
        {editTarget && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto">
            <form onSubmit={handleSaveSalary} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 max-w-xl w-full p-5 space-y-4 text-xs my-8">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm">Configure Salary — {editTarget.fullName} ({editTarget.uid})</h3>
                <button type="button" onClick={() => setEditTarget(null)}><X className="w-4 h-4" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">Salary Type</label>
                  <select value={sForm.salaryType} onChange={(e) => setSForm({ ...sForm, salaryType: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                    <option value="MONTHLY">Monthly Fixed Salary</option>
                    <option value="DAILY">Daily Wage</option>
                    <option value="HOURLY">Hourly Salary</option>
                    <option value="CUSTOM">Custom Structure</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">
                    {sForm.salaryType === 'DAILY' ? 'Daily Wage Rate (₹)' : sForm.salaryType === 'HOURLY' ? 'Hourly Rate (₹)' : 'Monthly Basic Salary (₹)'}
                  </label>
                  <input required type="number" step="0.01" value={sForm.basicSalary} onChange={(e) => setSForm({ ...sForm, basicSalary: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">Payment Method</label>
                  <select value={sForm.paymentMethod} onChange={(e) => setSForm({ ...sForm, paymentMethod: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="UPI">UPI</option>
                    <option value="CASH">Cash</option>
                    <option value="CHEQUE">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">Effective Date</label>
                  <input type="date" value={sForm.effectiveFrom} onChange={(e) => setSForm({ ...sForm, effectiveFrom: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
                </div>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto border rounded-xl p-3">
                <div className="font-bold text-[11px] text-slate-500 uppercase">Earnings &amp; Deductions Components</div>
                {sForm.components.map((c, idx) => (
                  <div key={c.code} className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-6 truncate font-medium">
                      {c.name} <span className={`text-[10px] ${c.type === 'EARNING' ? 'text-emerald-600' : 'text-rose-600'}`}>({c.type})</span>
                    </div>
                    <div className="col-span-3 text-[10px] text-slate-400">{c.calcMode}</div>
                    <div className="col-span-3">
                      <input
                        type="number"
                        step="0.01"
                        value={c.value}
                        onChange={(e) => {
                          const copy = [...sForm.components];
                          copy[idx] = { ...copy[idx], value: e.target.value };
                          setSForm({ ...sForm, components: copy });
                        }}
                        className="w-full h-8 px-2 rounded-lg border border-slate-200 text-right"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">Save Salary Profile</button>
              </div>
            </form>
          </div>
        )}

        {/* Record / Request Advance Modal */}
        {advOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form onSubmit={handleSaveAdvance} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm">{canAdvances ? 'Record Salary Advance' : 'Request Salary Advance'}</h3>
                <button type="button" onClick={() => setAdvOpen(false)}><X className="w-4 h-4" /></button>
              </div>
              {canAdvances && (
                <select required value={advForm.userId} onChange={(e) => setAdvForm({ ...advForm, userId: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                  {rows.map((r) => <option key={r.userId} value={r.userId}>{r.uid} — {r.fullName}</option>)}
                </select>
              )}
              <input required type="number" step="0.01" value={advForm.amount} onChange={(e) => setAdvForm({ ...advForm, amount: e.target.value })} placeholder="Advance Amount (₹)" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              <select value={advForm.recoveryMethod} onChange={(e) => setAdvForm({ ...advForm, recoveryMethod: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                <option value="MONTHLY_INSTALLMENT">Monthly Installment</option>
                <option value="FULL_NEXT_PAYROLL">Deduct Full in Next Payroll</option>
                <option value="MANUAL">Manual Recovery</option>
              </select>
              {advForm.recoveryMethod === 'MONTHLY_INSTALLMENT' && (
                <input required type="number" step="0.01" value={advForm.recoveryPerMonth} onChange={(e) => setAdvForm({ ...advForm, recoveryPerMonth: e.target.value })} placeholder="Monthly Recovery Installment (₹)" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              )}
              <textarea required rows={2} value={advForm.reason} onChange={(e) => setAdvForm({ ...advForm, reason: e.target.value })} placeholder="Reason for advance" className="w-full p-2.5 rounded-xl border border-slate-200" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAdvOpen(false)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">Submit</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </Layout>
  );
}
