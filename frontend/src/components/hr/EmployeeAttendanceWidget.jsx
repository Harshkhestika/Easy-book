import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle, CalendarCheck, CheckCircle2, Clock, LogIn, LogOut, RefreshCw, ShieldAlert
} from 'lucide-react';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { getSocket } from '../../services/socket.js';

const ATTENDANCE_TYPE_LABELS = {
  PRESENT: 'Present',
  HALF_DAY: 'Half Day',
  WORK_FROM_HOME: 'Work From Home',
  OFFICIAL_DUTY: 'Official Duty'
};

const STATUS_BADGE = {
  NOT_SUBMITTED: 'bg-slate-100 text-slate-700',
  PENDING_APPROVAL: 'bg-amber-100 text-amber-800',
  CORRECTION_REQUESTED: 'bg-indigo-100 text-indigo-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-rose-100 text-rose-700',
  CANCELLED: 'bg-slate-200 text-slate-600'
};

export default function EmployeeAttendanceWidget({ compact = false, onChanged }) {
  const { user, hasPermission } = useAuth();
  const [data, setData] = useState(null);
  const [clock, setClock] = useState(() => new Date());
  const [attendanceType, setAttendanceType] = useState('PRESENT');
  const [remarks, setRemarks] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const canMark = user?.userType === 'OWNER' || hasPermission?.('attendance.mark');

  const loadToday = async () => {
    try {
      const res = await api.get('/hr/attendance/my-today');
      setData(res.data);
      if (res.data?.serverNow) setClock(new Date(res.data.serverNow));
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Unable to load attendance status');
    }
  };

  useEffect(() => {
    loadToday();
    const timer = setInterval(() => setClock((prev) => new Date(prev.getTime() + 1000)), 1000);
    const socket = getSocket();
    const onHrUpdate = () => loadToday();
    socket?.on('hr:updated', onHrUpdate);
    return () => {
      clearInterval(timer);
      socket?.off('hr:updated', onHrUpdate);
    };
  }, []);

  if (!canMark || user?.userType === 'OWNER') return null;

  const latest = data?.latestRecord;
  const policy = data?.policy || {};
  const isCheckInMode = policy.attendanceMode === 'CHECKIN_CHECKOUT';
  const hasOpenCheckIn = Boolean(latest && isCheckInMode && latest.checkInAt && !latest.checkOutAt && latest.status !== 'REJECTED' && latest.status !== 'CANCELLED');
  const alreadyMarked = Boolean(latest && latest.status !== 'CANCELLED' && !policy.allowMultipleShifts);

  const availableTypes = ['PRESENT', 'HALF_DAY'];
  if (policy.enableWfh) availableTypes.push('WORK_FROM_HOME');
  if (policy.enableOfficialDuty) availableTypes.push('OFFICIAL_DUTY');

  const handleMarkAttendance = async () => {
    setSubmitting(true);
    setErr('');
    setMsg('');
    try {
      await api.post('/hr/attendance/mark', { attendanceType, employeeRemarks: remarks });
      setRemarks('');
      setMsg('Attendance submitted and sent for Manager approval.');
      await loadToday();
      onChanged?.();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Failed to submit attendance');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckOut = async () => {
    if (!latest?.id) return;
    setSubmitting(true);
    setErr('');
    setMsg('');
    try {
      await api.post(`/hr/attendance/${latest.id}/checkout`, { employeeRemarks: remarks });
      setRemarks('');
      setMsg('Check-out recorded cleanly with server timestamp.');
      await loadToday();
      onChanged?.();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Check-out failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCorrection = async (e) => {
    e.preventDefault();
    if (!latest?.id || !correctionReason.trim()) return;
    setSubmitting(true);
    setErr('');
    setMsg('');
    try {
      await api.post(`/hr/attendance/${latest.id}/correction`, {
        attendanceType,
        reason: correctionReason
      });
      setCorrectionOpen(false);
      setCorrectionReason('');
      setMsg('Correction request submitted to Manager.');
      await loadToday();
      onChanged?.();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Failed to submit correction');
    } finally {
      setSubmitting(false);
    }
  };

  const basePath = user?.assignedBranch?.branchType === 'WAREHOUSE' ? '/warehouse' : '/employee';

  return (
    <div className="erp-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#101827] text-[#12B8A6] flex items-center justify-center">
            <CalendarCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display font-bold text-sm text-[#101827] dark:text-white">Daily Attendance</h2>
            <p className="text-[11px] text-slate-500">
              {clock.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
              {' · '}
              <span className="font-mono font-semibold text-[#12B8A6]">{clock.toLocaleTimeString('en-IN')}</span>
              {' · '}
              {data?.branch?.name || user?.assignedBranch?.name || 'Assigned Location'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${STATUS_BADGE[latest?.status || 'NOT_SUBMITTED']}`}>
            {(latest?.status || 'NOT_SUBMITTED').replace(/_/g, ' ')}
          </span>
          {!compact && (
            <Link to={`${basePath}/hr-attendance`} className="text-xs font-semibold text-[#12B8A6] hover:underline">
              Full Calendar →
            </Link>
          )}
        </div>
      </div>

      {data?.holidayToday && (
        <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>Public/Company Holiday Today: <strong>{data.holidayToday.name}</strong> ({data.holidayToday.isPaid ? 'Paid' : 'Unpaid'})</span>
        </div>
      )}
      {data?.isWeeklyOffToday && !data?.holidayToday && (
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs flex items-center gap-2">
          <Clock className="w-4 h-4 shrink-0 text-slate-500" />
          <span>Today is a scheduled Weekly Off for your branch. Marking attendance records Holiday/Weekly-Off work for Manager approval.</span>
        </div>
      )}

      {err && <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{err}</div>}
      {msg && <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> {msg}</div>}

      {/* Today's Timestamps + Monthly Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
        <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
          <div className="text-[10px] text-slate-400">Attendance Type</div>
          <div className="font-bold mt-0.5">{latest ? latest.attendanceType.replace(/_/g, ' ') : 'Not Marked'}</div>
        </div>
        <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
          <div className="text-[10px] text-slate-400">Check-In Time</div>
          <div className="font-mono font-bold mt-0.5">{latest?.checkInAt ? new Date(latest.checkInAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—'}</div>
        </div>
        <div className="p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-slate-800">
          <div className="text-[10px] text-slate-400">Check-Out Time</div>
          <div className="font-mono font-bold mt-0.5">{latest?.checkOutAt ? new Date(latest.checkOutAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : (hasOpenCheckIn ? 'Active Shift' : '—')}</div>
        </div>
        <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30">
          <div className="text-[10px] text-emerald-700">Approved Month Days</div>
          <div className="font-bold text-emerald-700 mt-0.5">{data?.monthlySummary?.presentDays || 0} P · {data?.monthlySummary?.halfDays || 0} HD · {data?.monthlySummary?.leaveDays || 0} L</div>
        </div>
        <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30">
          <div className="text-[10px] text-amber-700">Pending Approval</div>
          <div className="font-bold text-amber-700 mt-0.5">{data?.monthlySummary?.pendingCount || 0} ({data?.monthlySummary?.totalWorkingHours || 0}h)</div>
        </div>
      </div>

      {latest?.status === 'REJECTED' && latest?.rejectionReason && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600" />
            <span><strong>Rejected Reason:</strong> {latest.rejectionReason}</span>
          </div>
          {policy.allowCorrectionResubmit && (
            <button
              type="button"
              onClick={() => setCorrectionOpen((v) => !v)}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" /> Request Correction
            </button>
          )}
        </div>
      )}

      {correctionOpen && (
        <form onSubmit={handleCorrection} className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-wrap items-center gap-2 text-xs">
          <input
            required
            value={correctionReason}
            onChange={(e) => setCorrectionReason(e.target.value)}
            placeholder="Explain correction details for Manager review..."
            className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-indigo-200 bg-white outline-none"
          />
          <button disabled={submitting} type="submit" className="h-9 px-3.5 rounded-lg bg-[#12B8A6] text-white font-semibold">
            Submit Correction
          </button>
        </form>
      )}

      {/* Action Bar */}
      {(!alreadyMarked || hasOpenCheckIn) && (
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {!alreadyMarked && (
            <>
              <select
                value={attendanceType}
                onChange={(e) => setAttendanceType(e.target.value)}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs font-medium outline-none"
              >
                {availableTypes.map((t) => (
                  <option key={t} value={t}>{ATTENDANCE_TYPE_LABELS[t] || t}</option>
                ))}
              </select>
              <input
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional remarks..."
                className="flex-1 min-w-[160px] h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={handleMarkAttendance}
                className="h-9 px-4 rounded-xl bg-[#12B8A6] hover:bg-[#0e9f90] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5" /> {submitting ? 'Submitting...' : "Mark Today's Attendance"}
              </button>
            </>
          )}

          {hasOpenCheckIn && (
            <>
              <input
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Check-out remarks (optional)..."
                className="flex-1 min-w-[160px] h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={handleCheckOut}
                className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <LogOut className="w-3.5 h-3.5" /> Check Out Now
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
