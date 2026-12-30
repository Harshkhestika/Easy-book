import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calculator,
  ClipboardCheck,
  Download,
  FileBarChart,
  FolderLock,
  LayoutGrid,
  Lock,
  Plus,
  ShieldCheck
} from 'lucide-react';
import ProfessionalLayout from '../../layouts/ProfessionalLayout.jsx';
import { useProAuth } from '../../context/ProAuthContext.jsx';
import { downloadProFile, proApi } from '../../services/proApi.js';
import ClientDocsTab from './workspaceTabs/ClientDocsTab.jsx';
import ClientFinanceTab from './workspaceTabs/ClientFinanceTab.jsx';
import ClientAuditTab from './workspaceTabs/ClientAuditTab.jsx';
import ClientPortalAccessTab from './workspaceTabs/ClientPortalAccessTab.jsx';

export default function ProClientWorkspacePage() {
  const { clientId } = useParams();
  const { hasProPerm } = useProAuth();
  const [data, setData] = useState(null);
  const [selectedFyId, setSelectedFyId] = useState('');
  const [tab, setTab] = useState('overview'); // overview | docs | finance | audit | reports | access
  const [reportType, setReportType] = useState('AUDIT_SUMMARY');
  const [reportTitle, setReportTitle] = useState('');
  const [newFyLabel, setNewFyLabel] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [reportErr, setReportErr] = useState('');

  const load = async (fyOverride) => {
    setLoading(true);
    setErr('');
    try {
      const fy = fyOverride !== undefined ? fyOverride : selectedFyId;
      const { data: res } = await proApi.get(`/clients/${clientId}`, { params: fy ? { fyId: fy } : {} });
      setData(res);
      if (!selectedFyId && res.activeFinancialYearId) {
        setSelectedFyId(res.activeFinancialYearId);
      }
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Unable to load client workspace');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelectedFyId('');
    load('');
  }, [clientId]);

  const handleFySwitch = (fyId) => {
    setSelectedFyId(fyId);
    load(fyId);
  };

  const handleCreateFy = async (e) => {
    e.preventDefault();
    if (!newFyLabel.trim()) return;
    await proApi.post(`/clients/${clientId}/financial-years`, { label: newFyLabel.trim() });
    setNewFyLabel('');
    load();
  };

  const handleGenerateReport = async (e) => {
    e.preventDefault();
    await proApi.post(`/clients/${clientId}/reports`, {
      reportType,
      title: reportTitle.trim() || `${reportType.replace(/_/g, ' ')} Report`,
      financialYearId: selectedFyId || null
    });
    setReportTitle('');
    load();
  };

  const handleReportStatus = async (reportId, status, sharedWithClient) => {
    await proApi.patch(`/reports/${reportId}/status`, { status, sharedWithClient });
    load();
  };

  if (loading && !data) {
    return (
      <ProfessionalLayout title="Client Workspace">
        <div className="py-20 text-center text-sm text-[#64748B]">Loading client workspace...</div>
      </ProfessionalLayout>
    );
  }

  if (err || !data) {
    return (
      <ProfessionalLayout title="Client Access Denied">
        <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center max-w-lg mx-auto">
          <Lock className="w-8 h-8 text-rose-500 mx-auto mb-2" />
          <div className="text-sm font-bold text-rose-800">{err || 'Client workspace unavailable'}</div>
          <Link to="/professional/clients" className="inline-block mt-4 px-4 py-2 rounded-xl bg-[#101827] text-white text-xs font-bold">
            Back to Clients
          </Link>
        </div>
      </ProfessionalLayout>
    );
  }

  const { client, summary, healthScore, reports = [] } = data;

  return (
    <ProfessionalLayout
      title={client.companyName}
      subtitle={`${client.clientCode} • ${client.clientType.replace(/_/g, ' ')} • ${client.city || ''} ${client.state || ''}`}
      actions={
        <div className="flex items-center gap-2">
          <select
            value={selectedFyId}
            onChange={(e) => handleFySwitch(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold"
          >
            {client.financialYears?.map((f) => (
              <option key={f.id} value={f.id}>FY {f.label} {f.isCurrent ? '(Current)' : ''}</option>
            ))}
          </select>
          <Link to="/professional/clients" className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold inline-flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" /> Clients
          </Link>
        </div>
      }
    >
      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-1.5 mb-5">
        {[
          { id: 'overview', label: 'Overview & Health', icon: LayoutGrid },
          { id: 'docs', label: `Folders & Docs (${summary.docsCount})`, icon: FolderLock },
          { id: 'finance', label: 'Financials & Tax', icon: Calculator },
          { id: 'audit', label: `Audit Workspace (${summary.auditCompletion}%)`, icon: ClipboardCheck },
          { id: 'reports', label: `Reports & Sharing (${reports.length})`, icon: FileBarChart },
          { id: 'access', label: 'Team & Client Portal', icon: ShieldCheck }
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                active ? 'bg-[#12B8A6] text-[#101827] shadow-sm' : 'bg-white border border-slate-200 text-[#64748B] hover:text-[#101827]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && (
        <div className="space-y-5 text-xs">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[#64748B]">Recorded Revenue</div>
              <div className="text-xl font-extrabold text-[#101827] mt-1">₹{Number(summary.revenue || 0).toLocaleString('en-IN')}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[#64748B]">Total Expenses</div>
              <div className="text-xl font-extrabold text-[#101827] mt-1">₹{Number(summary.totalExpenses || 0).toLocaleString('en-IN')}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[#64748B]">Net Profit</div>
              <div className={`text-xl font-extrabold mt-1 ${summary.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                ₹{Number(summary.netProfit || 0).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="bg-[#101827] text-white rounded-2xl p-4">
              <div className="text-[#D6B46A] font-semibold">Readiness Indicator</div>
              <div className="text-2xl font-extrabold text-[#12B8A6] mt-1">{healthScore?.score ?? 0}%</div>
              <div className="text-[10px] text-slate-400 mt-1">{healthScore?.disclaimer}</div>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-[#101827]">Statutory &amp; Registration Profile</h3>
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#F7F8FA]">PAN: <strong className="font-mono">{client.pan || '—'}</strong></div>
                <div className="p-3 rounded-xl bg-[#F7F8FA]">GSTIN: <strong className="font-mono">{client.gstin || '—'}</strong></div>
                <div className="p-3 rounded-xl bg-[#F7F8FA]">TAN: <strong className="font-mono">{client.tan || '—'}</strong></div>
                <div className="p-3 rounded-xl bg-[#F7F8FA]">CIN / LLPIN: <strong className="font-mono">{client.cin || client.llpin || '—'}</strong></div>
                <div className="p-3 rounded-xl bg-[#F7F8FA]">Contact: <strong>{client.contactPerson || '—'} ({client.mobile || '—'})</strong></div>
                <div className="p-3 rounded-xl bg-[#F7F8FA]">Method: <strong>{client.accountingMethod} • {client.currency}</strong></div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-[#101827]">Financial Years (Multi-Year Archive)</h3>
              <div className="space-y-1.5">
                {client.financialYears?.map((fy) => (
                  <div key={fy.id} className="flex items-center justify-between p-2.5 rounded-xl bg-[#F7F8FA]">
                    <span className="font-bold">FY {fy.label}</span>
                    <span className="text-[11px] text-[#64748B]">{new Date(fy.startDate).toISOString().slice(0, 10)} → {new Date(fy.endDate).toISOString().slice(0, 10)}</span>
                  </div>
                ))}
              </div>
              {hasProPerm('pro.client.edit') && (
                <form onSubmit={handleCreateFy} className="flex gap-2 pt-2">
                  <input value={newFyLabel} onChange={(e) => setNewFyLabel(e.target.value)} placeholder="Add FY (e.g. 2024-25)" className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300" />
                  <button type="submit" className="px-3 h-8 rounded-lg bg-[#101827] text-white font-bold inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Add FY</button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'docs' && (
        <ClientDocsTab
          clientId={clientId}
          activeFyId={selectedFyId}
          canUpload={hasProPerm('pro.doc.upload')}
          canDelete={hasProPerm('pro.doc.delete')}
        />
      )}

      {tab === 'finance' && (
        <ClientFinanceTab
          clientId={clientId}
          activeFyId={selectedFyId}
          financialYears={client.financialYears || []}
          canEditFinance={hasProPerm('pro.finance.edit')}
          canReconcile={hasProPerm('pro.bank.reconcile')}
          canManageTax={hasProPerm('pro.tax.manage')}
          canReview={hasProPerm('pro.audit.review')}
        />
      )}

      {tab === 'audit' && (
        <ClientAuditTab
          clientId={clientId}
          activeFyId={selectedFyId}
          financialYears={client.financialYears || []}
          canManageAudit={hasProPerm('pro.audit.manage')}
          canApproveAudit={hasProPerm('pro.audit.approve')}
          canEditWp={hasProPerm('pro.wp.edit')}
          canReview={hasProPerm('pro.audit.review')}
        />
      )}

      {tab === 'reports' && (
        <div className="space-y-4 text-xs">
          {hasProPerm('pro.report.prepare') && (
            <form onSubmit={handleGenerateReport} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-2.5 items-center">
              <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="h-9 px-3 rounded-lg border border-slate-300 bg-white font-semibold">
                <option value="AUDIT_SUMMARY">Audit Progress &amp; Summary Report</option>
                <option value="PNL">Profit &amp; Loss Statement</option>
                <option value="BALANCE_SHEET">Balance Sheet</option>
                <option value="CASH_FLOW">Cash Flow Statement</option>
                <option value="TRIAL_BALANCE">Trial Balance</option>
                <option value="RATIO_ANALYSIS">Ratio Analysis</option>
                <option value="AUDIT_OBSERVATION">Audit Observations Report</option>
                <option value="WORKING_PAPER_INDEX">Working Paper Index</option>
                <option value="GST_SUMMARY">GST Summary</option>
                <option value="TDS_SUMMARY">TDS Summary</option>
                <option value="CLIENT_SUMMARY">Client Executive Summary</option>
              </select>
              <input value={reportTitle} onChange={(e) => setReportTitle(e.target.value)} placeholder="Custom Report Title" className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-slate-300" />
              <button type="submit" className="px-4 h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Generate Report</button>
            </form>
          )}

          <div className="space-y-3">
            {reportErr && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center justify-between gap-2">
                <span>{reportErr}</span>
                <button type="button" onClick={() => setReportErr('')} className="underline font-bold">Dismiss</button>
              </div>
            )}
            {reports.map((rep) => (
              <div key={rep.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm text-[#101827]">{rep.title} <span className="font-mono text-xs text-[#64748B]">({rep.reportNo} v{rep.version})</span></div>
                  <div className="text-[11px] text-[#64748B]">
                    Status: <strong>{rep.status}</strong> • Prepared by {rep.preparedByName}
                    {rep.sharedWithClient && <span className="ml-2 text-emerald-700 font-bold">• Shared on Client Portal</span>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {hasProPerm('pro.report.approve') && rep.status !== 'FINALIZED' && rep.status !== 'PUBLISHED' && (
                    <button type="button" onClick={() => handleReportStatus(rep.id, 'FINALIZED', false)} className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-bold">
                      Finalize
                    </button>
                  )}
                  {hasProPerm('pro.report.publish') && rep.status !== 'PUBLISHED' && (
                    <button type="button" onClick={() => handleReportStatus(rep.id, 'PUBLISHED', true)} className="px-3 py-1.5 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">
                      Publish to Client Portal
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      setReportErr('');
                      try {
                        await downloadProFile(`/reports/${rep.id}/export/pdf`, `${rep.reportNo}.pdf`);
                      } catch (e) {
                        setReportErr(e.message || `Failed to download ${rep.reportNo}.pdf`);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#101827] text-white font-bold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> PDF
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setReportErr('');
                      try {
                        await downloadProFile(`/reports/${rep.id}/export/xlsx`, `${rep.reportNo}.xlsx`);
                      } catch (e) {
                        setReportErr(e.message || `Failed to download ${rep.reportNo}.xlsx`);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold"
                  >
                    Excel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setReportErr('');
                      try {
                        await downloadProFile(`/reports/${rep.id}/export/csv`, `${rep.reportNo}.csv`);
                      } catch (e) {
                        setReportErr(e.message || `Failed to download ${rep.reportNo}.csv`);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold"
                  >
                    CSV
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'access' && (
        <ClientPortalAccessTab
          clientId={clientId}
          assignments={client.assignments}
          canManageEmployees={hasProPerm('pro.employee.manage')}
          canManagePortal={hasProPerm('pro.portal.manage')}
          onReload={() => load()}
        />
      )}
    </ProfessionalLayout>
  );
}
