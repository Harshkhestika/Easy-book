import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Filter, X } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmployeeAttendanceWidget from '../../components/hr/EmployeeAttendanceWidget.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';

const CALENDAR_STYLE = {
  PRESENT: 'bg-emerald-50 border-emerald-200 text-emerald-800',
  WORK_FROM_HOME: 'bg-emerald-50 border-emerald-200 text-emerald-800',
  OFFICIAL_DUTY: 'bg-emerald-50 border-emerald-200 text-emerald-800',
  HALF_DAY: 'bg-sky-50 border-sky-200 text-sky-800',
  PENDING_APPROVAL: 'bg-amber-50 border-amber-300 text-amber-800',
  REJECTED: 'bg-rose-50 border-rose-300 text-rose-700',
  ABSENT: 'bg-rose-100 border-rose-300 text-rose-800',
  WEEKLY_OFF: 'bg-slate-100 border-slate-200 text-slate-500',
  PUBLIC_HOLIDAY: 'bg-indigo-50 border-indigo-200 text-indigo-700',
  PAID_LEAVE: 'bg-violet-50 border-violet-200 text-violet-800',
  MEDICAL_LEAVE: 'bg-teal-50 border-teal-200 text-teal-800',
  UNPAID_LEAVE: 'bg-orange-50 border-orange-200 text-orange-800',
  UNMARKED: 'bg-white border-slate-200 text-slate-400'
};

export default function AttendanceManagementPage() {
  const { user, branches, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWh = !isOwner && user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWh ? WarehouseLayout : EmployeeLayout;
  const canViewBranch = isOwner || hasPermission?.('attendance.view_branch') || hasPermission?.('attendance.approve');

  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [branchId, setBranchId] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [userId, setUserId] = useState('');
  const [staffList, setStaffList] = useState([]);
  const [data, setData] = useState(null);
  const [selectedDay, setSelectedDay] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadAttendance = async () => {
    setLoading(true);
    try {
      const res = await api.get('/hr/attendance', {
        params: {
          month,
          year,
          ...(isOwner && branchId !== 'ALL' ? { branchId } : {}),
          ...(userId && canViewBranch ? { userId } : {}),
          ...(status !== 'ALL' ? { status } : {})
        }
      });
      setData(res.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canViewBranch) {
      api.get('/staff', { params: { status: 'active' } })
        .then((res) => setStaffList(res.data.staff || res.data || []))
        .catch(() => {});
    }
  }, [canViewBranch]);

  useEffect(() => {
    loadAttendance();
  }, [month, year, branchId, userId, status]);

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Time & Shift Logs"
          title="Attendance Management & Calendar"
          subtitle="Monthly visual calendar, daily check-in/check-out records, and working hour tracking."
          actions={
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Filter className="w-3.5 h-3.5 text-[#64748B]" />
              <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="erp-input h-9 w-auto">
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>{new Date(2026, i, 1).toLocaleString('en-IN', { month: 'long' })}</option>
                ))}
              </select>
              <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="erp-input w-20 h-9" />
              {isOwner && (
                <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="erp-input h-9 w-auto">
                  <option value="ALL">All Locations</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.warehouseCode || b.branchCode} — {b.name}</option>)}
                </select>
              )}
              {canViewBranch && (
                <select value={userId} onChange={(e) => setUserId(e.target.value)} className="erp-input h-9 w-auto">
                  <option value="">{isOwner ? 'Select Employee (Calendar)' : 'My Calendar'}</option>
                  {staffList.map((s) => <option key={s.id} value={s.id}>{s.uid} — {s.fullName}</option>)}
                </select>
              )}
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="erp-input h-9 w-auto">
                <option value="ALL">All Statuses</option>
                <option value="APPROVED">Approved</option>
                <option value="PENDING_APPROVAL">Pending Approval</option>
                <option value="REJECTED">Rejected</option>
                <option value="CORRECTION_REQUESTED">Correction Requested</option>
              </select>
            </div>
          }
        />

        <EmployeeAttendanceWidget onChanged={loadAttendance} />

        {/* Visual Monthly Calendar */}
        <div className="erp-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display font-bold text-sm flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#12B8A6]" /> Monthly Attendance Calendar
            </h2>
            <div className="flex flex-wrap gap-2 text-[10px] font-semibold">
              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">Present</span>
              <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-800">Half Day</span>
              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800">Pending</span>
              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700">Rejected / Absent</span>
              <span className="px-2 py-0.5 rounded bg-violet-100 text-violet-800">Paid Leave</span>
              <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">Holiday</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600">Weekly Off</span>
            </div>
          </div>

          {loading ? (
            <div className="h-44 bg-slate-100 rounded-xl animate-pulse" />
          ) : (
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
              {(data?.calendarDays || []).map((cell) => (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedDay(cell)}
                  className={`p-2.5 rounded-xl border text-left transition hover:shadow-sm ${CALENDAR_STYLE[cell.visualStatus] || CALENDAR_STYLE.UNMARKED}`}
                >
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span>{cell.day}</span>
                    <span className="opacity-70">{cell.weekday}</span>
                  </div>
                  <div className="mt-1 text-[10px] font-semibold truncate">
                    {cell.holiday ? cell.holiday.name : cell.visualStatus.replace(/_/g, ' ')}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Attendance Records Table */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between text-sm font-bold">
            <span className="flex items-center gap-2"><Clock className="w-4 h-4 text-[#12B8A6]" /> Attendance Log ({data?.records?.length || 0})</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                <tr>
                  <th className="p-3 text-left">Date</th>
                  <th className="p-3 text-left">Employee</th>
                  <th className="p-3 text-left">Location</th>
                  <th className="p-3 text-left">Type</th>
                  <th className="p-3 text-left">In / Out</th>
                  <th className="p-3 text-right">Work Hrs</th>
                  <th className="p-3 text-center">Late / Flags</th>
                  <th className="p-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.records || []).length === 0 ? (
                  <tr><td colSpan={8} className="p-8 text-center text-slate-500">No attendance entries found for selected filters.</td></tr>
                ) : data.records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="p-3 font-mono font-semibold">{r.dateKey}</td>
                    <td className="p-3"><span className="font-semibold">{r.employeeName}</span> <span className="font-mono text-[11px] text-slate-400">({r.employeeUid})</span></td>
                    <td className="p-3">{r.branch?.name}</td>
                    <td className="p-3 font-medium">{r.attendanceType.replace(/_/g, ' ')}</td>
                    <td className="p-3 font-mono">
                      {r.checkInAt ? new Date(r.checkInAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—'}
                      {' / '}
                      {r.checkOutAt ? new Date(r.checkOutAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—'}
                    </td>
                    <td className="p-3 text-right font-semibold">{((r.workingMinutes || 0) / 60).toFixed(2)}h</td>
                    <td className="p-3 text-center">
                      {r.isLate && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] mr-1">Late {r.lateMinutes}m</span>}
                      {r.missingCheckout && <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px]">No Check-Out</span>}
                    </td>
                    <td className="p-3 text-center font-semibold">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] ${
                        r.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800'
                          : r.status === 'REJECTED' ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                      }`}>{r.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Date Detail Modal */}
        {selectedDay && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 max-w-lg w-full p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-[#12B8A6]" /> Attendance Details — {selectedDay.dateKey}</h3>
                <button type="button" onClick={() => setSelectedDay(null)} className="p-1 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
              </div>
              <div className="text-xs space-y-2">
                <div><strong>Status:</strong> {selectedDay.visualStatus.replace(/_/g, ' ')}</div>
                {selectedDay.holiday && <div><strong>Holiday:</strong> {selectedDay.holiday.name} ({selectedDay.holiday.isPaid ? 'Paid' : 'Unpaid'})</div>}
                {selectedDay.isWeeklyOff && <div><strong>Schedule:</strong> Weekly Off</div>}
                {selectedDay.records.length === 0 ? (
                  <p className="text-slate-500">No attendance record submitted for this date.</p>
                ) : selectedDay.records.map((rec) => (
                  <div key={rec.id} className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200 space-y-1">
                    <div className="font-semibold">{rec.attendanceType} · {rec.status}</div>
                    <div>Check-in: {rec.checkInAt ? new Date(rec.checkInAt).toLocaleString() : '—'}</div>
                    <div>Check-out: {rec.checkOutAt ? new Date(rec.checkOutAt).toLocaleString() : '—'}</div>
                    {rec.rejectionReason && <div className="text-rose-700">Rejection Reason: {rec.rejectionReason}</div>}
                    {rec.employeeRemarks && <div className="text-slate-600">Remarks: {rec.employeeRemarks}</div>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
