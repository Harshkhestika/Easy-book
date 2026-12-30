import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2, Cake, Calendar, CheckCircle2, Clock, FileText, IndianRupee,
  PlaneTakeoff, Users, Wallet, XCircle
} from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmployeeAttendanceWidget from '../../components/hr/EmployeeAttendanceWidget.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';

export default function HrDashboardPage() {
  const { user, branches } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWh = !isOwner && user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWh ? WarehouseLayout : EmployeeLayout;
  const basePath = isOwner ? '/owner/hr' : isWh ? '/warehouse' : '/employee';

  const [locationType, setLocationType] = useState('ALL');
  const [branchId, setBranchId] = useState('ALL');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const loadSummary = async () => {
    setLoading(true);
    setErr('');
    try {
      const { data } = await api.get('/hr/dashboard', {
        params: {
          ...(isOwner && locationType !== 'ALL' ? { locationType } : {}),
          ...(isOwner && branchId !== 'ALL' ? { branchId } : {})
        }
      });
      setSummary(data);
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Failed to load HR dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, [locationType, branchId]);

  const k = summary?.kpis || {};
  const canViewSalary = summary?.scope?.canViewSalary;
  const linkPath = (slug) => (isOwner ? `${basePath}/${slug}` : `${basePath}/hr-${slug}`);

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="HR & Payroll Command"
          title="HR & Payroll Dashboard"
          subtitle={
            isOwner
              ? 'Company-wide employee attendance, leave balances, holiday calendar, and monthly salary summary.'
              : `Branch HR overview for ${user?.assignedBranch?.name || 'your branch'}.`
          }
          actions={
            isOwner && (
              <>
                <select
                  value={locationType}
                  onChange={(e) => { setLocationType(e.target.value); setBranchId('ALL'); }}
                  className="erp-input h-9 w-auto font-medium"
                >
                  <option value="ALL">All Locations</option>
                  <option value="REGULAR">Regular Branches Only</option>
                  <option value="WAREHOUSE">Warehouses Only</option>
                </select>
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="erp-input h-9 w-auto font-medium"
                >
                  <option value="ALL">All Branches &amp; Warehouses</option>
                  {branches
                    .filter((b) => locationType === 'ALL' || b.branchType === locationType)
                    .map((b) => (
                      <option key={b.id} value={b.id}>{b.warehouseCode || b.branchCode} — {b.name}</option>
                    ))}
                </select>
              </>
            )
          }
        />

        {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{err}</div>}

        <EmployeeAttendanceWidget onChanged={loadSummary} />

        {/* HR KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <HrKpi icon={<Users className="w-4 h-4 text-[#12B8A6]" />} label={isOwner ? 'Total Employees' : 'Assigned Employees'} value={k.totalEmployees || 0} to={isOwner ? '/owner/employees' : undefined} />
          <HrKpi icon={<CheckCircle2 className="w-4 h-4 text-emerald-600" />} label="Present Today (Approved)" value={k.presentToday || 0} to={linkPath('attendance')} />
          <HrKpi icon={<XCircle className="w-4 h-4 text-rose-600" />} label="Absent Today" value={k.absentToday || 0} />
          <HrKpi icon={<Clock className="w-4 h-4 text-[#D6B46A]" />} label="Pending Attendance Approvals" value={k.pendingAttendanceApprovals || 0} to={linkPath('attendance-approvals')} />
          <HrKpi icon={<PlaneTakeoff className="w-4 h-4 text-[#12B8A6]" />} label="On Leave Today / Pending Leaves" value={`${k.onLeaveToday || 0} / ${k.pendingLeaveApprovals || 0}`} to={linkPath('leaves')} />
          {canViewSalary && (
            <>
              <HrKpi icon={<Wallet className="w-4 h-4 text-[#101827] dark:text-[#12B8A6]" />} label="Total Monthly Salary" value={`₹${(k.totalMonthlySalary || 0).toLocaleString('en-IN')}`} to={linkPath('payroll')} />
              <HrKpi icon={<IndianRupee className="w-4 h-4 text-emerald-600" />} label="Total Salary Paid" value={`₹${(k.totalSalaryPaid || 0).toLocaleString('en-IN')}`} to={linkPath('payroll')} />
              <HrKpi icon={<FileText className="w-4 h-4 text-[#D6B46A]" />} label="Pending Salary Payments" value={`₹${(k.pendingSalaryPayments || 0).toLocaleString('en-IN')}`} to={linkPath('payroll')} />
            </>
          )}
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Upcoming Holidays */}
          <div className="erp-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#12B8A6]" /> Upcoming Holidays
              </h2>
              <Link to={linkPath('holidays')} className="text-xs font-semibold text-[#12B8A6] hover:underline">Manage Holidays</Link>
            </div>
            {loading ? (
              <div className="h-24 bg-slate-100 rounded-xl animate-pulse" />
            ) : (summary?.upcomingHolidays || []).length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No upcoming holidays scheduled.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {summary.upcomingHolidays.map((h) => (
                  <div key={h.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">{h.name}</div>
                      <div className="text-[11px] text-slate-500">{h.holidayType} · {h.locationScope} · {h.isPaid ? 'Paid' : 'Unpaid'}</div>
                    </div>
                    <span className="font-mono font-bold text-[#12B8A6] bg-blue-50 px-2.5 py-1 rounded-lg">{h.dateKey}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Upcoming Birthdays */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="font-bold text-sm flex items-center gap-2">
              <Cake className="w-4 h-4 text-rose-500" /> Upcoming Employee Birthdays (Next 30 Days)
            </h2>
            {(summary?.upcomingBirthdays || []).length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No employee birthdays within the next 30 days.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {summary.upcomingBirthdays.map((b) => (
                  <div key={b.userId} className="py-2.5 flex items-center justify-between">
                    <div>
                      <div className="font-semibold">{b.fullName} <span className="font-mono text-[11px] text-slate-400">({b.uid})</span></div>
                      <div className="text-[11px] text-slate-500">{b.branchName}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold">{b.birthdayDate}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Branch-wise & Warehouse-wise HR Summary */}
        {(summary?.branchWiseSummary || []).length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-bold text-sm flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#12B8A6]" /> Branch &amp; Warehouse HR Breakdown
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F7F8FA] dark:bg-slate-800 text-slate-500 border-b">
                  <tr>
                    <th className="p-3 text-left">Code</th>
                    <th className="p-3 text-left">Location</th>
                    <th className="p-3 text-left">Type</th>
                    <th className="p-3 text-right">Employees</th>
                    <th className="p-3 text-right">Present Today</th>
                    <th className="p-3 text-right">On Leave</th>
                    {canViewSalary && <th className="p-3 text-right">Monthly Salary Base</th>}
                    {isOwner && <th className="p-3 text-right">Details</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {summary.branchWiseSummary.map((b) => (
                    <tr key={b.branchId} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono font-bold text-[#12B8A6]">{b.warehouseCode || b.branchCode}</td>
                      <td className="p-3 font-medium">{b.name}</td>
                      <td className="p-3">{b.branchType}</td>
                      <td className="p-3 text-right font-semibold">{b.totalEmployees}</td>
                      <td className="p-3 text-right font-semibold text-emerald-600">{b.presentToday}</td>
                      <td className="p-3 text-right text-amber-700">{b.onLeaveToday}</td>
                      {canViewSalary && <td className="p-3 text-right font-semibold">₹{(b.monthlySalaryLiability || 0).toLocaleString('en-IN')}</td>}
                      {isOwner && (
                        <td className="p-3 text-right">
                          <Link to={`/owner/branches/${b.branchId}`} className="text-[#12B8A6] font-semibold hover:underline">Open Branch →</Link>
                        </td>
                      )}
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

function HrKpi({ icon, label, value, to }) {
  const card = (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm hover:border-blue-200 transition space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-slate-500">{label}</span>
        {icon}
      </div>
      <div className="text-xl font-extrabold text-slate-900 dark:text-white">{value}</div>
    </div>
  );
  return to ? <Link to={to} className="block">{card}</Link> : card;
}
