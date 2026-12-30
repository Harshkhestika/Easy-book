import React, { useEffect, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, CreditCard, Download, FileSpreadsheet, Play, Send, Sliders, X
} from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';

export default function PayrollProcessingPage() {
  const { user, branches, hasPermission } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWh = !isOwner && user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWh ? WarehouseLayout : EmployeeLayout;

  const canGenerate = isOwner || hasPermission?.('payroll.generate');
  const canReview = isOwner || hasPermission?.('payroll.review');
  const canPay = isOwner || hasPermission?.('salary.record_payment');

  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [branchId, setBranchId] = useState('ALL');
  const [preview, setPreview] = useState(null);
  const [payrolls, setPayrolls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  // Payout modal
  const [payItem, setPayItem] = useState(null);
  const [payForm, setPayForm] = useState({ amountPaid: '', paymentMethod: 'BANK_TRANSFER', transactionRef: '', remarks: '' });

  // Adjustment modal (Owner)
  const [adjItem, setAdjItem] = useState(null);
  const [adjForm, setAdjForm] = useState({ adjustmentAmount: '', reason: '' });

  const loadData = async () => {
    setLoading(true);
    setErr('');
    try {
      const [pvRes, listRes] = await Promise.all([
        canGenerate ? api.get('/hr/payroll/preview', { params: { month, year, ...(isOwner && branchId !== 'ALL' ? { branchId } : {}) } }) : Promise.resolve({ data: null }),
        api.get('/hr/payroll')
      ]);
      setPreview(pvRes.data);
      setPayrolls(listRes.data || []);
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Failed to load payroll data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [month, year, branchId]);

  const handleGenerate = async () => {
    setErr('');
    setMsg('');
    try {
      await api.post('/hr/payroll/generate', { month, year, branchId: isOwner ? branchId : undefined });
      setMsg('Monthly payroll draft generated cleanly from approved attendance.');
      await loadData();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Failed to generate payroll');
    }
  };

  const handleTransition = async (payrollId, action, acknowledgePending = false) => {
    setErr('');
    setMsg('');
    try {
      await api.post(`/hr/payroll/${payrollId}/transition`, { action, acknowledgePending });
      setMsg(`Payroll status updated (${action}).`);
      await loadData();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Payroll workflow step failed');
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!payItem) return;
    setErr('');
    try {
      await api.post('/hr/payroll/payments', {
        payrollItemId: payItem.id,
        amountPaid: Number(payForm.amountPaid),
        paymentMethod: payForm.paymentMethod,
        transactionRef: payForm.transactionRef,
        remarks: payForm.remarks,
        idempotencyKey: `SPAY-${payItem.id}-${Date.now()}`
      });
      setPayItem(null);
      setMsg('Salary payout & ledger voucher recorded.');
      await loadData();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Salary payment failed');
    }
  };

  const handleAdjustment = async (e) => {
    e.preventDefault();
    if (!adjItem) return;
    setErr('');
    try {
      await api.post(`/hr/payroll/items/${adjItem.id}/adjust`, {
        adjustmentAmount: Number(adjForm.adjustmentAmount),
        reason: adjForm.reason
      });
      setAdjItem(null);
      setMsg('Payroll adjustment entry recorded with audit trail.');
      await loadData();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Adjustment failed');
    }
  };

  const downloadSlip = async (item) => {
    const res = await api.get(`/hr/salary-slips/${item.id}/pdf`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    window.open(url, '_blank');
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Payroll Run"
          title="Monthly Payroll Processing"
          subtitle="Generate payroll strictly from approved attendance, review pending flags, approve payroll, and record payouts."
          actions={
            <div className="flex flex-wrap items-center gap-2 text-xs">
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
              {canGenerate && (
                <button type="button" onClick={handleGenerate} className="erp-btn-primary h-9">
                  <Play className="w-3.5 h-3.5" /> Generate Payroll Run
                </button>
              )}
            </div>
          }
        />

        {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{err}</div>}
        {msg && <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-[#12B8A6]" /> {msg}</div>}

        {/* Live Payroll Preview */}
        {preview && (
          <div className="erp-card overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="font-display text-sm font-bold">Live Payroll Calculation Preview ({month}/{year})</div>
              <div className="flex gap-3 text-xs">
                <span>Gross: <strong>₹{preview.totals.grossEarnings.toLocaleString('en-IN')}</strong></span>
                <span>Deductions: <strong className="text-rose-600">₹{preview.totals.totalDeductions.toLocaleString('en-IN')}</strong></span>
                <span>Net Pay: <strong className="text-[#12B8A6]">₹{preview.totals.netPayable.toLocaleString('en-IN')}</strong></span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
                  <tr>
                    <th className="erp-th">Employee</th>
                    <th className="erp-th text-center">Payable Days</th>
                    <th className="erp-th text-right">Basic</th>
                    <th className="erp-th text-right">Allowances</th>
                    <th className="erp-th text-right">OT / Holiday</th>
                    <th className="erp-th text-right">Gross</th>
                    <th className="erp-th text-right">Unpaid Impact</th>
                    <th className="erp-th text-right">Deductions</th>
                    <th className="erp-th text-right">Net Payable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.items.length === 0 ? (
                    <tr><td colSpan={9} className="p-6 text-center text-slate-500">No employees with active salary structures found.</td></tr>
                  ) : preview.items.map((it) => (
                    <tr key={it.userId}>
                      <td className="p-2.5">
                        <div className="font-semibold flex items-center gap-1.5">
                          {it.employeeName} ({it.employeeUid})
                          {it.hasPendingApprovals && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] inline-flex items-center gap-0.5">
                              <AlertTriangle className="w-3 h-3" /> {it.pendingAttendanceCount} Pending
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">{it.branchName} · P:{it.presentDays} · HD:{it.halfDays} · PL:{it.paidLeaveDays} · UL:{it.unpaidLeaveDays} · WO:{it.weeklyOffDays}</div>
                      </td>
                      <td className="p-2.5 text-center font-mono font-bold">{it.payableDays}/{it.totalWorkingDays}</td>
                      <td className="p-2.5 text-right">₹{it.basicSalary.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right">₹{it.allowancesAmount.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right">₹{it.overtimeAmount.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right font-semibold">₹{it.grossEarnings.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right text-amber-700">₹{it.unpaidLeaveDeduction.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right text-rose-600">₹{it.totalDeductions.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right font-extrabold text-[#12B8A6]">₹{it.netPayable.toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Saved Payroll Runs */}
        <div className="space-y-4">
          {payrolls.map((p) => (
            <div key={p.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 bg-[#F7F8FA] border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-mono font-bold text-[#12B8A6] text-sm">{p.payrollNo}</span>
                  <span className="font-semibold">{p.month}/{p.year}</span>
                  <span>{p.branch?.name || 'All Company Locations'}</span>
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    p.status === 'PAID' ? 'bg-emerald-100 text-emerald-800'
                      : ['APPROVED', 'PARTIALLY_PAID'].includes(p.status) ? 'bg-blue-100 text-blue-800'
                        : p.status === 'CANCELLED' ? 'bg-slate-200 text-slate-600'
                          : 'bg-amber-100 text-amber-800'
                  }`}>{p.status}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span>Net: <strong>₹{Number(p.totalNetPay).toLocaleString('en-IN')}</strong></span>
                  <span>Paid: <strong className="text-emerald-600">₹{Number(p.totalPaid).toLocaleString('en-IN')}</strong></span>
                  <span>Due: <strong className="text-amber-700">₹{Number(p.balanceDue).toLocaleString('en-IN')}</strong></span>

                  {p.status === 'DRAFT' && canReview && (
                    <button type="button" onClick={() => handleTransition(p.id, 'SUBMIT_APPROVAL')} className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-semibold inline-flex items-center gap-1">
                      <Send className="w-3 h-3" /> Submit for Approval
                    </button>
                  )}
                  {['DRAFT', 'PENDING_REVIEW', 'PENDING_APPROVAL'].includes(p.status) && isOwner && (
                    <button type="button" onClick={() => handleTransition(p.id, 'APPROVE', true)} className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-semibold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Finalize &amp; Approve
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b text-slate-500">
                    <tr>
                      <th className="p-2.5 text-left">Employee</th>
                      <th className="p-2.5 text-center">Payable</th>
                      <th className="p-2.5 text-right">Gross</th>
                      <th className="p-2.5 text-right">Deductions</th>
                      <th className="p-2.5 text-right">Net Payable</th>
                      <th className="p-2.5 text-right">Paid / Balance</th>
                      <th className="p-2.5 text-center">Status</th>
                      <th className="p-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(p.items || []).map((it) => (
                      <tr key={it.id}>
                        <td className="p-2.5 font-medium">{it.employeeName} ({it.employeeUid})</td>
                        <td className="p-2.5 text-center font-mono">{Number(it.payableDays)}/{Number(it.totalWorkingDays)}</td>
                        <td className="p-2.5 text-right">₹{Number(it.grossEarnings).toLocaleString('en-IN')}</td>
                        <td className="p-2.5 text-right text-rose-600">₹{Number(it.totalDeductions).toLocaleString('en-IN')}</td>
                        <td className="p-2.5 text-right font-bold">₹{Number(it.netPayable).toLocaleString('en-IN')}</td>
                        <td className="p-2.5 text-right">₹{Number(it.paidAmount).toLocaleString('en-IN')} / ₹{Number(it.balanceDue).toLocaleString('en-IN')}</td>
                        <td className="p-2.5 text-center font-semibold">{it.paymentStatus}</td>
                        <td className="p-2.5 text-right space-x-1 whitespace-nowrap">
                          {['APPROVED', 'PARTIALLY_PAID'].includes(p.status) && Number(it.balanceDue) > 0 && canPay && it.userId !== user?.id && (
                            <button type="button" onClick={() => { setPayItem(it); setPayForm({ amountPaid: String(it.balanceDue), paymentMethod: 'BANK_TRANSFER', transactionRef: '', remarks: '' }); }} className="px-2 py-1 rounded bg-[#12B8A6] text-white font-semibold inline-flex items-center gap-1">
                              <CreditCard className="w-3 h-3" /> Pay
                            </button>
                          )}
                          {isOwner && ['APPROVED', 'PARTIALLY_PAID'].includes(p.status) && (
                            <button type="button" onClick={() => { setAdjItem(it); setAdjForm({ adjustmentAmount: '', reason: '' }); }} className="px-2 py-1 rounded border border-slate-200 font-semibold inline-flex items-center gap-1">
                              <Sliders className="w-3 h-3" /> Adjust
                            </button>
                          )}
                          {['APPROVED', 'PARTIALLY_PAID', 'PAID'].includes(p.status) && (
                            <button type="button" onClick={() => downloadSlip(it)} className="px-2 py-1 rounded border border-slate-200 text-[#12B8A6] font-semibold inline-flex items-center gap-1">
                              <Download className="w-3 h-3" /> Slip PDF
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>

        {/* Record Salary Payment Modal */}
        {payItem && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form onSubmit={handleRecordPayment} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm">Record Salary Payout — {payItem.employeeName}</h3>
                <button type="button" onClick={() => setPayItem(null)}><X className="w-4 h-4" /></button>
              </div>
              <div className="text-slate-500">Balance Due: <strong>₹{Number(payItem.balanceDue).toLocaleString('en-IN')}</strong></div>
              <input required type="number" step="0.01" max={Number(payItem.balanceDue)} value={payForm.amountPaid} onChange={(e) => setPayForm({ ...payForm, amountPaid: e.target.value })} placeholder="Amount Paid (₹)" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              <select value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="OTHER">Other</option>
              </select>
              <input value={payForm.transactionRef} onChange={(e) => setPayForm({ ...payForm, transactionRef: e.target.value })} placeholder="UTR / Transaction Reference (Optional)" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              <input value={payForm.remarks} onChange={(e) => setPayForm({ ...payForm, remarks: e.target.value })} placeholder="Remarks" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPayItem(null)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold">Confirm Payment</button>
              </div>
            </form>
          </div>
        )}

        {/* Immutable Payroll Adjustment Modal */}
        {adjItem && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <form onSubmit={handleAdjustment} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm">Payroll Correction Adjustment — {adjItem.employeeName}</h3>
                <button type="button" onClick={() => setAdjItem(null)}><X className="w-4 h-4" /></button>
              </div>
              <input required type="number" step="0.01" value={adjForm.adjustmentAmount} onChange={(e) => setAdjForm({ ...adjForm, adjustmentAmount: e.target.value })} placeholder="Adjustment Delta (+/- ₹)" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              <textarea required rows={2} value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} placeholder="Mandatory audit reason" className="w-full p-2.5 rounded-xl border border-slate-200" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAdjItem(null)} className="px-4 py-2 rounded-xl border font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#12B8A6] text-white font-semibold">Record Adjustment</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </Layout>
  );
}
