import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, ClipboardCheck, Edit3, X, XCircle } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';

export default function AttendanceApprovalsPage() {
  const { user, branches, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWh = !isOwner && user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWh ? WarehouseLayout : EmployeeLayout;

  const canApprove = isOwner || hasPermission?.('attendance.approve');
  const canReject = isOwner || hasPermission?.('attendance.reject');
  const canCorrect = isOwner || hasPermission?.('attendance.correct');

  const [filterMode, setFilterMode] = useState('PENDING');
  const [branchId, setBranchId] = useState('ALL');
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const [actionTarget, setActionTarget] = useState(null); // { rec, action }
  const [reason, setReason] = useState('');
  const [overrideType, setOverrideType] = useState('PRESENT');

  const loadQueue = async () => {
    setLoading(true);
    setErr('');
    try {
      const { data } = await api.get('/hr/attendance', {
        params: {
          ...(filterMode === 'PENDING' ? { pendingOnly: 'true' } : {}),
          ...(isOwner && branchId !== 'ALL' ? { branchId } : {})
        }
      });
      setRecords(data.records || []);
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Failed to load attendance approvals');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQueue();
  }, [filterMode, branchId]);

  const handleQuickApprove = async (rec) => {
    setErr('');
    setMsg('');
    try {
      await api.post(`/hr/attendance/${rec.id}/review`, { action: 'APPROVE' });
      setMsg(`Approved ${rec.employeeName}'s attendance for ${rec.dateKey}.`);
      await loadQueue();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Approval failed');
    }
  };

  const handleModalSubmit = async (e) => {
    e.preventDefault();
    if (!actionTarget) return;
    setErr('');
    setMsg('');
    try {
      await api.post(`/hr/attendance/${actionTarget.rec.id}/review`, {
        action: actionTarget.action,
        reason,
        ...(actionTarget.action === 'CORRECT' ? { attendanceType: overrideType } : {})
      });
      setActionTarget(null);
      setReason('');
      setMsg('Attendance decision saved.');
      await loadQueue();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Decision failed');
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-5">
        <PageHeader
          badge="Attendance Verification"
          title="Attendance Approvals Queue"
          subtitle="Review employee daily attendance, verify check-in/check-out times, approve, reject with reason, or correct."
          actions={
            <>
              <button
                type="button"
                onClick={() => setFilterMode('PENDING')}
                className={filterMode === 'PENDING' ? 'erp-btn-primary' : 'erp-btn-secondary'}
              >
                Pending Review
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('ALL')}
                className={filterMode === 'ALL' ? 'erp-btn-primary' : 'erp-btn-secondary'}
              >
                All This Month
              </button>
              {isOwner && (
                <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="erp-input h-9 w-auto">
                  <option value="ALL">All Branches</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.warehouseCode || b.branchCode} — {b.name}</option>)}
                </select>
              )}
            </>
          }
        />

        {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{err}</div>}
        {msg && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-[#12B8A6]" /> {msg}</div>}

        <div className="erp-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
              <tr>
                <th className="erp-th">Date</th>
                <th className="erp-th">Employee</th>
                <th className="erp-th">Branch / WH</th>
                <th className="erp-th">Type</th>
                <th className="erp-th">In / Out</th>
                <th className="erp-th">Remarks</th>
                <th className="erp-th text-center">Status</th>
                <th className="erp-th text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={8} className="p-8 text-center text-[#64748B]">Loading attendance queue...</td></tr>
              ) : records.length === 0 ? (
                <tr><td colSpan={8} className="p-8 text-center text-[#64748B]">No pending attendance approvals.</td></tr>
              ) : records.map((rec) => {
                const isSelf = rec.userId === user?.id;
                const isPending = ['PENDING_APPROVAL', 'CORRECTION_REQUESTED'].includes(rec.status);
                return (
                  <tr key={rec.id} className="hover:bg-[#F7F8FA]/70">
                    <td className="p-3 font-mono font-bold">{rec.dateKey}</td>
                    <td className="p-3"><div className="font-semibold">{rec.employeeName}</div><div className="font-mono text-[10px] text-[#64748B]">{rec.employeeUid}</div></td>
                    <td className="p-3">{rec.branch?.name}</td>
                    <td className="p-3 font-medium">{rec.attendanceType.replace(/_/g, ' ')}</td>
                    <td className="p-3 font-mono">
                      {rec.checkInAt ? new Date(rec.checkInAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—'}
                      {' / '}
                      {rec.checkOutAt ? new Date(rec.checkOutAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—'}
                    </td>
                    <td className="p-3 max-w-[200px] truncate text-[#64748B]">{rec.correctionReason || rec.employeeRemarks || rec.rejectionReason || '—'}</td>
                    <td className="p-3 text-center">
                      <StatusBadge status={rec.status} />
                    </td>
                    <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                      {isSelf && !isOwner ? (
                        <span className="text-[10px] italic text-slate-400">Self-review blocked</span>
                      ) : (
                        <>
                          {isPending && canApprove && (
                            <button type="button" onClick={() => handleQuickApprove(rec)} className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1">
                              <Check className="w-3 h-3" /> Approve
                            </button>
                          )}
                          {isPending && canReject && (
                            <button type="button" onClick={() => { setActionTarget({ rec, action: 'REJECT' }); setReason(''); }} className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1">
                              <XCircle className="w-3 h-3" /> Reject
                            </button>
                          )}
                          {(isOwner || canCorrect) && (
                            <button type="button" onClick={() => { setActionTarget({ rec, action: 'CORRECT' }); setOverrideType(rec.attendanceType); setReason(''); }} className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 font-semibold inline-flex items-center gap-1">
                              <Edit3 className="w-3 h-3" /> Correct
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {actionTarget && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form onSubmit={handleModalSubmit} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm">
                  {actionTarget.action === 'REJECT' ? 'Reject Attendance' : 'Correct / Override Attendance'}
                </h3>
                <button type="button" onClick={() => setActionTarget(null)}><X className="w-4 h-4" /></button>
              </div>
              <div className="text-xs text-slate-500">
                {actionTarget.rec.employeeName} ({actionTarget.rec.employeeUid}) · {actionTarget.rec.dateKey}
              </div>
              {actionTarget.action === 'CORRECT' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Attendance Type</label>
                  <select value={overrideType} onChange={(e) => setOverrideType(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs">
                    <option value="PRESENT">Present</option>
                    <option value="HALF_DAY">Half Day</option>
                    <option value="ABSENT">Absent</option>
                    <option value="PAID_LEAVE">Paid Leave</option>
                    <option value="UNPAID_LEAVE">Unpaid Leave</option>
                    <option value="MEDICAL_LEAVE">Medical Leave</option>
                    <option value="WORK_FROM_HOME">Work From Home</option>
                    <option value="OFFICIAL_DUTY">Official Duty</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Mandatory Reason</label>
                <textarea required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Enter audit reason..." className="w-full p-2.5 rounded-xl border border-slate-200 text-xs outline-none" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setActionTarget(null)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#12B8A6] text-white text-xs font-semibold">Confirm</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </Layout>
  );
}
