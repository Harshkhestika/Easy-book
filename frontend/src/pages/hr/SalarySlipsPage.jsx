import React, { useEffect, useState } from 'react';
import { Download, FileText, Printer } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';

export default function SalarySlipsPage() {
  const { user, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWh = !isOwner && user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWh ? WarehouseLayout : EmployeeLayout;
  const canViewOthers = isOwner || hasPermission?.('salary.view_employees');

  const [staffList, setStaffList] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [detail, setDetail] = useState(null);
  const [err, setErr] = useState('');

  const loadSlips = async (uidTarget = selectedUserId) => {
    setErr('');
    try {
      const endpoint = uidTarget && canViewOthers ? `/hr/salaries/${uidTarget}` : '/hr/salaries/me';
      const { data } = await api.get(endpoint);
      setDetail(data);
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Unable to load salary slips');
    }
  };

  useEffect(() => {
    if (canViewOthers) {
      api.get('/hr/salaries')
        .then((res) => {
          const list = res.data || [];
          setStaffList(list);
          if (list[0]) {
            setSelectedUserId(list[0].userId);
            loadSlips(list[0].userId);
          } else if (!isOwner) {
            loadSlips('');
          }
        })
        .catch(() => {});
    } else {
      loadSlips('');
    }
  }, []);

  const openPdf = async (item, autoPrint = false) => {
    const res = await api.get(`/hr/salary-slips/${item.id}/pdf`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const w = window.open(url, '_blank');
    if (autoPrint && w) setTimeout(() => w.print(), 700);
  };

  return (
    <Layout>
      <div className="max-w-6xl mx-auto space-y-6">
        <PageHeader
          badge="Payslips & Payouts"
          title="Salary Slips & Payment History"
          subtitle="View, print, and download monthly salary slips for approved payroll cycles."
          actions={
            canViewOthers && staffList.length > 0 && (
              <select
                value={selectedUserId}
                onChange={(e) => { setSelectedUserId(e.target.value); loadSlips(e.target.value); }}
                className="erp-input h-9 w-auto font-medium"
              >
                {staffList.map((s) => <option key={s.userId} value={s.userId}>{s.uid} — {s.fullName}</option>)}
              </select>
            )
          }
        />

        {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{err}</div>}

        <div className="erp-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
              <tr>
                <th className="erp-th">Payroll #</th>
                <th className="erp-th">Month / Year</th>
                <th className="erp-th text-center">Payable Days</th>
                <th className="erp-th text-right">Gross Earnings</th>
                <th className="erp-th text-right">Deductions</th>
                <th className="erp-th text-right">Net Salary</th>
                <th className="erp-th text-right">Paid</th>
                <th className="erp-th text-center">Status</th>
                <th className="erp-th text-right">Slip Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(detail?.salarySlips || []).length === 0 ? (
                <tr><td colSpan={9} className="p-8 text-center text-[#64748B]">No finalized salary slips found.</td></tr>
              ) : detail.salarySlips.map((slip) => (
                <tr key={slip.id} className="hover:bg-[#F7F8FA]/70">
                  <td className="p-3 font-mono font-bold text-[#12B8A6]">{slip.payroll.payrollNo}</td>
                  <td className="p-3 font-semibold">{slip.payroll.month}/{slip.payroll.year}</td>
                  <td className="p-3 text-center font-mono">{Number(slip.payableDays)}/{Number(slip.totalWorkingDays)}</td>
                  <td className="p-3 text-right">₹{Number(slip.grossEarnings).toLocaleString('en-IN')}</td>
                  <td className="p-3 text-right text-rose-600">₹{Number(slip.totalDeductions).toLocaleString('en-IN')}</td>
                  <td className="p-3 text-right font-extrabold">₹{Number(slip.netPayable).toLocaleString('en-IN')}</td>
                  <td className="p-3 text-right text-emerald-600">₹{Number(slip.paidAmount).toLocaleString('en-IN')}</td>
                  <td className="p-3 text-center"><StatusBadge status={slip.paymentStatus} /></td>
                  <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                    <button type="button" onClick={() => openPdf(slip, false)} className="erp-btn-primary py-1 px-2.5 text-[11px]">
                      <Download className="w-3 h-3" /> PDF
                    </button>
                    <button type="button" onClick={() => openPdf(slip, true)} className="erp-btn-secondary py-1 px-2.5 text-[11px]">
                      <Printer className="w-3 h-3" /> Print
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Layout>
  );
}
