import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, PlaneTakeoff, Plus, Sliders, X, XCircle } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';

export default function LeaveManagementPage() {
  const { user, branches, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWh = !isOwner && user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWh ? WarehouseLayout : EmployeeLayout;

  const canApply = !isOwner && hasPermission?.('leave.apply');
  const canApprove = isOwner || hasPermission?.('leave.approve');
  const canReject = isOwner || hasPermission?.('leave.reject');
  const canManageBal = isOwner || hasPermission?.('leave.manage_balances');
  const canViewBranch = isOwner || hasPermission?.('leave.view_branch') || canApprove;

  const [leaveTypes, setLeaveTypes] = useState([]);
  const [balances, setBalances] = useState([]);
  const [requests, setRequests] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [branchId, setBranchId] = useState('ALL');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  // Apply modal
  const [applyOpen, setApplyOpen] = useState(false);
  const [form, setForm] = useState({ leaveTypeId: '', startDate: '', endDate: '', isHalfDay: false, halfDaySession: 'FIRST_HALF', reason: '' });
  const [docFile, setDocFile] = useState(null);

  // Reject / Cancel modal
  const [reviewModal, setReviewModal] = useState(null); // { reqRow, action }
  const [reviewReason, setReviewReason] = useState('');

  // Balance Adjust modal
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjForm, setAdjForm] = useState({ userId: '', leaveTypeId: '', deltaDays: '1', reason: '' });

  const loadAll = async () => {
    setErr('');
    try {
      const [ltRes, reqRes] = await Promise.all([
        api.get('/hr/leave-types'),
        api.get('/hr/leaves', {
          params: {
            ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
            ...(isOwner && branchId !== 'ALL' ? { branchId } : {})
          }
        })
      ]);
      const types = ltRes.data || [];
      setLeaveTypes(types);
      if (!form.leaveTypeId && types[0]) setForm((f) => ({ ...f, leaveTypeId: types[0].id }));
      if (!adjForm.leaveTypeId && types[0]) setAdjForm((f) => ({ ...f, leaveTypeId: types[0].id }));
      setRequests(reqRes.data || []);

      if (!isOwner) {
        const balRes = await api.get('/hr/leave-balances');
        setBalances(balRes.data || []);
      } else if (canManageBal) {
        const stRes = await api.get('/staff', { params: { status: 'active' } });
        const st = stRes.data.staff || stRes.data || [];
        setStaffList(st);
        if (!adjForm.userId && st[0]) setAdjForm((f) => ({ ...f, userId: st[0].id }));
      }
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Failed to load leave data');
    }
  };

  useEffect(() => {
    loadAll();
  }, [statusFilter, branchId]);

  const handleApplySubmit = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      const fd = new FormData();
      fd.append('leaveTypeId', form.leaveTypeId);
      fd.append('startDate', form.startDate);
      if (form.endDate) fd.append('endDate', form.endDate);
      fd.append('isHalfDay', String(form.isHalfDay));
      if (form.isHalfDay) fd.append('halfDaySession', form.halfDaySession);
      fd.append('reason', form.reason);
      if (docFile) fd.append('document', docFile);

      await api.post('/hr/leaves', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setApplyOpen(false);
      setForm((f) => ({ ...f, startDate: '', endDate: '', reason: '' }));
      setDocFile(null);
      setMsg('Leave request submitted cleanly for approval.');
      await loadAll();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Leave application failed');
    }
  };

  const handleQuickApprove = async (r) => {
    setErr('');
    setMsg('');
    try {
      await api.post(`/hr/leaves/${r.id}/review`, { action: 'APPROVE' });
      setMsg(`Approved leave ${r.requestNo} and synced attendance calendar.`);
      await loadAll();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Failed to approve leave');
    }
  };

  const handleReviewModalSubmit = async (e) => {
    e.preventDefault();
    if (!reviewModal) return;
    setErr('');
    try {
      await api.post(`/hr/leaves/${reviewModal.reqRow.id}/review`, {
        action: reviewModal.action,
        reason: reviewReason
      });
      setReviewModal(null);
      setReviewReason('');
      setMsg(`Leave ${reviewModal.action.toLowerCase()} completed cleanly.`);
      await loadAll();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Action failed');
    }
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await api.post('/hr/leave-balances/adjust', {
        ...adjForm,
        deltaDays: Number(adjForm.deltaDays)
      });
      setAdjOpen(false);
      setMsg('Employee leave balance adjusted cleanly.');
      await loadAll();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Balance adjustment failed');
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Leave Balances"
          title="Leave Management"
          subtitle="Manage leave allowances, applications, manager/owner approvals, and calendar integration."
          actions={
            <>
              {canManageBal && (
                <button type="button" onClick={() => setAdjOpen(true)} className="erp-btn-secondary">
                  <Sliders className="w-3.5 h-3.5 text-[#12B8A6]" /> Adjust Leave Balance
                </button>
              )}
              {canApply && (
                <button type="button" onClick={() => setApplyOpen(true)} className="erp-btn-primary">
                  <Plus className="w-4 h-4" /> Apply for Leave
                </button>
              )}
            </>
          }
        />

        {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{err}</div>}
        {msg && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-[#12B8A6]" /> {msg}</div>}

        {/* Employee Leave Balance Cards */}
        {!isOwner && balances.length > 0 && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {balances.map((b) => (
              <div key={b.id} className="erp-card p-4 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#101827] dark:text-white">{b.leaveType.name}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${b.leaveType.isPaid ? 'bg-[#12B8A6]/15 text-[#0e9384]' : 'bg-slate-100 text-[#64748B]'}`}>
                    {b.leaveType.isPaid ? 'Paid' : 'Unpaid'}
                  </span>
                </div>
                <div className="font-display text-xl font-extrabold text-[#12B8A6]">{b.remaining} <span className="text-xs font-medium text-[#64748B]">days left</span></div>
                <div className="text-[11px] text-[#64748B]">Total: {b.totalAllowance} · Used: {b.used} · Pending: {b.pending}</div>
              </div>
            ))}
          </div>
        )}

        {/* Requests Filter & Table */}
        <div className="erp-card overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display font-bold text-sm">{canViewBranch ? 'Leave Requests & Approvals' : 'My Leave Requests'}</h2>
            <div className="flex items-center gap-2 text-xs">
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="erp-input h-8 w-auto">
                <option value="ALL">All Statuses</option>
                <option value="PENDING_APPROVAL">Pending Approval</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
              {isOwner && (
                <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="erp-input h-8 w-auto">
                  <option value="ALL">All Locations</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.warehouseCode || b.branchCode} — {b.name}</option>)}
                </select>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
                <tr>
                  <th className="erp-th">Req #</th>
                  <th className="erp-th">Employee</th>
                  <th className="erp-th">Branch</th>
                  <th className="erp-th">Leave Type</th>
                  <th className="erp-th">Dates</th>
                  <th className="erp-th text-right">Days</th>
                  <th className="erp-th">Reason</th>
                  <th className="erp-th text-center">Status</th>
                  <th className="erp-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.length === 0 ? (
                  <tr><td colSpan={9} className="p-8 text-center text-slate-500">No leave requests found.</td></tr>
                ) : requests.map((r) => {
                  const isSelf = r.userId === user?.id;
                  const isPending = r.status === 'PENDING_APPROVAL';
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono font-bold text-[#12B8A6]">{r.requestNo}</td>
                      <td className="p-3"><div className="font-semibold">{r.user?.fullName}</div><div className="text-[10px] font-mono text-slate-400">{r.employeeUid}</div></td>
                      <td className="p-3">{r.branch?.name}</td>
                      <td className="p-3 font-medium">{r.leaveType?.name} <span className="text-[10px] text-slate-400">({r.leaveType?.isPaid ? 'Paid' : 'Unpaid'})</span></td>
                      <td className="p-3 font-mono">{r.startDateKey}{r.endDateKey !== r.startDateKey ? ` → ${r.endDateKey}` : ''}</td>
                      <td className="p-3 text-right font-bold">{Number(r.totalDays)}</td>
                      <td className="p-3 max-w-[180px] truncate text-slate-600">{r.rejectionReason ? `Rejected: ${r.rejectionReason}` : r.reason}</td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          r.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800'
                            : r.status === 'REJECTED' ? 'bg-rose-100 text-rose-700'
                              : r.status === 'CANCELLED' ? 'bg-slate-200 text-slate-600'
                                : 'bg-amber-100 text-amber-800'
                        }`}>{r.status}</span>
                      </td>
                      <td className="p-3 text-right space-x-1 whitespace-nowrap">
                        {isPending && !isSelf && canApprove && (
                          <button type="button" onClick={() => handleQuickApprove(r)} className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-semibold inline-flex items-center gap-1">
                            <Check className="w-3 h-3" /> Approve
                          </button>
                        )}
                        {isPending && !isSelf && canReject && (
                          <button type="button" onClick={() => { setReviewModal({ reqRow: r, action: 'REJECT' }); setReviewReason(''); }} className="px-2 py-1 rounded-lg bg-rose-600 text-white font-semibold inline-flex items-center gap-1">
                            <XCircle className="w-3 h-3" /> Reject
                          </button>
                        )}
                        {(r.status === 'PENDING_APPROVAL' || r.status === 'APPROVED') && (isOwner || isSelf || canApprove) && (
                          <button type="button" onClick={() => { setReviewModal({ reqRow: r, action: 'CANCEL' }); setReviewReason(''); }} className="px-2 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold">
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Apply for Leave Modal */}
        {applyOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form onSubmit={handleApplySubmit} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-3.5 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm">Apply for Leave</h3>
                <button type="button" onClick={() => setApplyOpen(false)}><X className="w-4 h-4" /></button>
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Leave Type</label>
                <select required value={form.leaveTypeId} onChange={(e) => setForm({ ...form, leaveTypeId: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                  {leaveTypes.filter((t) => t.isActive).map((t) => (
                    <option key={t.id} value={t.id}>{t.name} ({t.isPaid ? 'Paid' : 'Unpaid'})</option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" checked={form.isHalfDay} onChange={(e) => setForm({ ...form, isHalfDay: e.target.checked })} />
                <span>Half Day Leave (0.5 day)</span>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">Start Date</label>
                  <input required type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
                </div>
                {!form.isHalfDay && (
                  <div>
                    <label className="block font-semibold text-slate-500 mb-1">End Date</label>
                    <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
                  </div>
                )}
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Reason</label>
                <textarea required rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full p-2.5 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">Supporting Document (Optional)</label>
                <input type="file" onChange={(e) => setDocFile(e.target.files?.[0] || null)} className="text-[11px]" />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setApplyOpen(false)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">Submit Request</button>
              </div>
            </form>
          </div>
        )}

        {/* Reject / Cancel Modal */}
        {reviewModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form onSubmit={handleReviewModalSubmit} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm">{reviewModal.action === 'REJECT' ? 'Reject Leave Request' : 'Cancel Leave Request'}</h3>
                <button type="button" onClick={() => setReviewModal(null)}><X className="w-4 h-4" /></button>
              </div>
              <textarea required rows={3} value={reviewReason} onChange={(e) => setReviewReason(e.target.value)} placeholder="Mandatory reason..." className="w-full p-2.5 rounded-xl border border-slate-200" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReviewModal(null)} className="px-4 py-2 rounded-xl border font-semibold">Close</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 text-white font-semibold">Confirm</button>
              </div>
            </form>
          </div>
        )}

        {/* Adjust Balance Modal */}
        {adjOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form onSubmit={handleAdjustSubmit} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm">Adjust Employee Leave Balance</h3>
                <button type="button" onClick={() => setAdjOpen(false)}><X className="w-4 h-4" /></button>
              </div>
              <select required value={adjForm.userId} onChange={(e) => setAdjForm({ ...adjForm, userId: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                {staffList.map((s) => <option key={s.id} value={s.id}>{s.uid} — {s.fullName}</option>)}
              </select>
              <select required value={adjForm.leaveTypeId} onChange={(e) => setAdjForm({ ...adjForm, leaveTypeId: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                {leaveTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <input required type="number" step="0.5" value={adjForm.deltaDays} onChange={(e) => setAdjForm({ ...adjForm, deltaDays: e.target.value })} placeholder="Delta days (e.g. +2 or -1)" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              <input required value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} placeholder="Mandatory audit reason" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAdjOpen(false)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">Save Balance</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </Layout>
  );
}
