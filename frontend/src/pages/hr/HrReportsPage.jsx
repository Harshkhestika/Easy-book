import React, { useEffect, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';

const ATTENDANCE_REPORTS = [
  { key: 'MONTHLY', label: 'Monthly Attendance' },
  { key: 'DAILY', label: 'Daily Attendance' },
  { key: 'BRANCH_WISE', label: 'Branch-Wise Attendance' },
  { key: 'WAREHOUSE_WISE', label: 'Warehouse-Wise Attendance' },
  { key: 'LATE_ARRIVAL', label: 'Late Arrival Report' },
  { key: 'EARLY_DEPARTURE', label: 'Early Departure Report' },
  { key: 'HALF_DAY', label: 'Half-Day Report' },
  { key: 'ABSENCE', label: 'Absence & Unpaid Leave Report' },
  { key: 'PENDING_APPROVAL', label: 'Pending Approval Report' },
  { key: 'LEAVE', label: 'Leave Summary Report' }
];

const SALARY_REPORTS = [
  { key: 'MONTHLY_SALARY', label: 'Monthly Salary Report' },
  { key: 'BRANCH_SALARY', label: 'Branch-Wise Salary Expense' },
  { key: 'WAREHOUSE_SALARY', label: 'Warehouse-Wise Salary Expense' },
  { key: 'PAID_SALARY', label: 'Paid Salary Report' },
  { key: 'PENDING_SALARY', label: 'Pending Salary Report' },
  { key: 'SALARY_ADVANCE', label: 'Salary Advances Report' },
  { key: 'PAYROLL_SUMMARY', label: 'Payroll Summary Report' }
];

export default function HrReportsPage() {
  const { user, branches, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWh = !isOwner && user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWh ? WarehouseLayout : EmployeeLayout;

  const canSalary = isOwner || hasPermission?.('salary.reports') || hasPermission?.('salary.view_employees');
  const canAtt = isOwner || hasPermission?.('attendance.view_branch') || hasPermission?.('attendance.export');
  const canExport = isOwner || hasPermission?.('attendance.export') || hasPermission?.('salary.export') || hasPermission?.('reports.export');

  const now = new Date();
  const [reportGroup, setReportGroup] = useState(canSalary && !canAtt ? 'SALARY' : 'ATTENDANCE');
  const [reportType, setReportType] = useState('MONTHLY');
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [branchId, setBranchId] = useState('ALL');
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');

  const loadReport = async () => {
    setErr('');
    try {
      const res = await api.get('/hr/reports', {
        params: {
          reportGroup,
          reportType,
          month,
          year,
          ...(isOwner && branchId !== 'ALL' ? { branchId } : {})
        }
      });
      setData(res.data);
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Failed to generate HR report');
    }
  };

  useEffect(() => {
    loadReport();
  }, [reportGroup, reportType, month, year, branchId]);

  const handleDownload = async (format) => {
    const res = await api.get(`/hr/reports/export/${format}`, {
      params: {
        reportGroup,
        reportType,
        month,
        year,
        ...(isOwner && branchId !== 'ALL' ? { branchId } : {})
      },
      responseType: 'blob'
    });
    const ext = format === 'excel' ? 'xlsx' : format;
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BillMaster_HR_${reportGroup}_${reportType}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const typeOptions = reportGroup === 'SALARY' ? SALARY_REPORTS : ATTENDANCE_REPORTS;

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="HR Analytics"
          title="Attendance & Salary Reports"
          subtitle="Filterable HR analytics and exports in Excel, PDF, and CSV formats."
          actions={
            canExport && (
              <>
                <button type="button" onClick={() => handleDownload('excel')} className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1"><FileSpreadsheet className="w-3.5 h-3.5" /> Excel</button>
                <button type="button" onClick={() => handleDownload('pdf')} className="erp-btn-navy"><Download className="w-3.5 h-3.5" /> PDF</button>
                <button type="button" onClick={() => handleDownload('csv')} className="erp-btn-secondary"><Download className="w-3.5 h-3.5" /> CSV</button>
              </>
            )
          }
        />

        <div className="erp-card p-4 flex flex-wrap gap-3 text-xs">
          {canAtt && (
            <button
              type="button"
              onClick={() => { setReportGroup('ATTENDANCE'); setReportType('MONTHLY'); }}
              className={`px-3.5 py-2 rounded-xl font-semibold transition ${reportGroup === 'ATTENDANCE' ? 'bg-[#101827] text-white' : 'border border-slate-200 text-[#64748B]'}`}
            >
              Attendance Reports
            </button>
          )}
          {canSalary && (
            <button
              type="button"
              onClick={() => { setReportGroup('SALARY'); setReportType('MONTHLY_SALARY'); }}
              className={`px-3.5 py-2 rounded-xl font-semibold transition ${reportGroup === 'SALARY' ? 'bg-[#101827] text-white' : 'border border-slate-200 text-[#64748B]'}`}
            >
              Salary Reports
            </button>
          )}
          <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="erp-input h-9 w-auto">
            {typeOptions.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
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
        </div>

        {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{err}</div>}

        <div className="erp-card overflow-x-auto">
          <div className="p-4 border-b border-slate-100 font-display font-bold text-sm">{data?.title || 'Report Preview'}</div>
          <table className="w-full text-xs">
            <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
              <tr>
                {(data?.columns || []).map((c) => <th key={c} className="erp-th">{c}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.rows || []).length === 0 ? (
                <tr><td colSpan={Math.max(1, data?.columns?.length || 1)} className="p-8 text-center text-slate-500">No records matched the selected report filters.</td></tr>
              ) : data.rows.map((r, idx) => (
                <tr key={idx} className="hover:bg-slate-50/70">
                  {r.map((val, cIdx) => <td key={cIdx} className="p-3">{String(val)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Layout>
  );
}
