import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Plus,
  SearchCheck,
  ShieldAlert
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { proApi } from '../../../services/proApi.js';
import { ExportMenu, ProFilterBar } from '../../../components/pro/ProToolbar.jsx';

const AUDIT_TYPES = [
  'STATUTORY_AUDIT', 'INTERNAL_AUDIT', 'TAX_AUDIT', 'GST_AUDIT',
  'CONCURRENT_AUDIT', 'STOCK_AUDIT', 'BANK_AUDIT', 'SPECIAL_AUDIT',
  'MANAGEMENT_AUDIT', 'DUE_DILIGENCE', 'FINANCIAL_REVIEW', 'COMPLIANCE_REVIEW', 'OTHER'
];

const AUDIT_STATUSES = [
  'DRAFT', 'PLANNING', 'DOCUMENTS_REQUESTED', 'IN_PROGRESS',
  'UNDER_REVIEW', 'QUERY_RAISED', 'REWORK_REQUIRED',
  'APPROVED', 'REPORT_PREPARED', 'FINALIZED', 'PUBLISHED', 'CLOSED', 'CANCELLED'
];

export default function ClientAuditTab({ clientId, activeFyId, financialYears = [], canManageAudit, canReview }) {
  const navigate = useNavigate();
  const [viewTab, setViewTab] = useState('engagements'); // engagements | risk
  const [audits, setAudits] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [filters, setFilters] = useState({ search: '', status: 'ALL', auditType: 'ALL', riskLevel: 'ALL' });
  const [riskFilters, setRiskFilters] = useState({ search: '', status: 'ALL', priority: 'ALL' });
  const [scanMsg, setScanMsg] = useState('');
  const [scanning, setScanning] = useState(false);

  // 6-Step Create Audit Engagement Wizard State
  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [wizard, setWizard] = useState({
    name: '',
    auditType: 'STATUTORY_AUDIT',
    financialYearId: activeFyId || '',
    auditPeriod: 'FY 2025-26',
    auditScope: '',
    managerUserId: '',
    teamUserIds: [],
    startDate: new Date().toISOString().slice(0, 10),
    targetDate: '',
    riskLevel: 'MEDIUM',
    objectives: '',
    materiality: '',
    strategy: '',
    notes: '',
    templateId: '',
    customChecklistText: 'Verify incorporation & registrations\nReconcile Bank Statements\nVouch Sales & Output GST\nVouch Purchases & ITC\nVerify Financial Statements',
    docRequirementsText: 'Full Year Bank Statement PDF\nSales & Purchase Register Excel\nGSTR-3B & 2B Summary\nTDS Challan Register',
    docDueDate: ''
  });
  const [creating, setCreating] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const load = async () => {
    const [aR, rR, tR, eR] = await Promise.all([
      proApi.get(`/clients/${clientId}/audits`, { params: { ...(activeFyId ? { financialYearId: activeFyId } : {}), ...filters } }),
      proApi.get(`/clients/${clientId}/risk-alerts`, { params: riskFilters }),
      proApi.get('/templates').catch(() => ({ data: [] })),
      proApi.get('/employees').catch(() => ({ data: { employees: [] } }))
    ]);
    setAudits(aR.data || []);
    setAlerts(rR.data || []);
    setTemplates(tR.data || []);
    setEmployees((eR.data?.employees || []).filter((u) => u.isActive));
  };

  useEffect(() => {
    load();
  }, [clientId, activeFyId, filters, riskFilters]);

  useEffect(() => {
    setWizard((w) => ({ ...w, financialYearId: activeFyId || financialYears[0]?.id || '' }));
  }, [activeFyId, financialYears]);

  const handleRunRiskScan = async () => {
    setScanning(true);
    setScanMsg('');
    try {
      const { data } = await proApi.post(`/clients/${clientId}/risk-alerts/scan`, { financialYearId: activeFyId || 'ALL' });
      setScanMsg(data.insufficientData ? data.message : `Analyzed ${data.scannedRecords} ledger records → flagged ${data.alertsCreated} suggestion(s) for review.`);
      setViewTab('risk');
      load();
    } catch (e) {
      setErrMsg(e.response?.data?.error?.message || 'Risk scan failed');
    } finally {
      setScanning(false);
    }
  };

  const handleWizardSubmit = async () => {
    setCreating(true);
    setErrMsg('');
    try {
      const customChecklistItems = !wizard.templateId
        ? wizard.customChecklistText.split('\n').map((s) => s.trim()).filter(Boolean).map((title) => ({ title, category: 'Standard Procedures' }))
        : undefined;
      const docRequirements = wizard.docRequirementsText.split('\n').map((s) => s.trim()).filter(Boolean).map((label) => ({ label, category: 'OTHER' }));

      const { data } = await proApi.post(`/clients/${clientId}/audits`, {
        name: wizard.name,
        auditType: wizard.auditType,
        financialYearId: wizard.financialYearId || null,
        auditPeriod: wizard.auditPeriod,
        auditScope: wizard.auditScope,
        objectives: wizard.objectives,
        materiality: wizard.materiality,
        strategy: wizard.strategy,
        notes: wizard.notes,
        managerUserId: wizard.managerUserId || null,
        teamUserIds: wizard.teamUserIds,
        startDate: wizard.startDate || null,
        targetDate: wizard.targetDate || null,
        riskLevel: wizard.riskLevel,
        templateId: wizard.templateId || null,
        customChecklistItems,
        docRequirements,
        docDueDate: wizard.docDueDate || null
      });
      setWizardOpen(false);
      navigate(`/professional/audits/${data.id}`);
    } catch (e) {
      setErrMsg(e.response?.data?.error?.message || 'Failed to create audit engagement');
    } finally {
      setCreating(false);
    }
  };

  // Metrics calculated strictly from loaded client engagements
  const totalEng = audits.length;
  const completedEng = audits.filter((a) => ['FINALIZED', 'PUBLISHED', 'CLOSED'].includes(a.status)).length;
  const pendingReviewEng = audits.filter((a) => a.status === 'UNDER_REVIEW' || a.status === 'QUERY_RAISED').length;
  const allItems = audits.flatMap((a) => (a.checklists || []).flatMap((c) => c.items || []));
  const doneItems = allItems.filter((i) => ['COMPLETED', 'APPROVED', 'NOT_APPLICABLE'].includes(i.status)).length;
  const completionPct = allItems.length ? Math.round((doneItems / allItems.length) * 100) : 0;
  const openQueriesCount = audits.reduce((s, a) => s + (a.queries || []).filter((q) => !['RESOLVED', 'CLOSED'].includes(q.status)).length, 0);
  const highRiskCount = alerts.filter((a) => a.status === 'OPEN' && ['HIGH', 'CRITICAL'].includes(a.priority)).length;

  const progressChartData = audits.map((a) => {
    const items = (a.checklists || []).flatMap((c) => c.items || []);
    const done = items.filter((i) => ['COMPLETED', 'APPROVED', 'NOT_APPLICABLE'].includes(i.status)).length;
    return {
      name: a.engagementNo,
      progress: items.length ? Math.round((done / items.length) * 100) : 0
    };
  });

  return (
    <div className="space-y-5 text-xs">
      {/* Top Workspace Header & View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setViewTab('engagements')}
            className={`px-4 py-2 rounded-xl font-bold transition ${viewTab === 'engagements' ? 'bg-[#101827] text-white' : 'bg-white border border-slate-200 text-[#64748B]'}`}
          >
            Audit Engagements ({totalEng})
          </button>
          <button
            type="button"
            onClick={() => setViewTab('risk')}
            className={`px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 transition ${viewTab === 'risk' ? 'bg-[#101827] text-white' : 'bg-white border border-slate-200 text-[#64748B]'}`}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-[#D6B46A]" /> Risk &amp; Anomaly Analysis ({alerts.filter((a) => a.status === 'OPEN').length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={scanning}
            onClick={handleRunRiskScan}
            className="h-9 px-3.5 rounded-xl bg-[#101827] text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <SearchCheck className="w-4 h-4 text-[#D6B46A]" /> {scanning ? 'Analyzing Ledgers...' : 'Run Risk & Anomaly Scan'}
          </button>
          {canManageAudit && (
            <button
              type="button"
              onClick={() => { setStep(1); setWizardOpen(true); }}
              className="h-9 px-4 rounded-xl bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Start New Audit
            </button>
          )}
        </div>
      </div>

      {scanMsg && <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">{scanMsg}</div>}
      {errMsg && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">{errMsg}</div>}

      {/* ================================================================= */}
      {/* ENGAGEMENTS OVERVIEW (CLEAN, NO CLUTTERED INLINE CHECKLISTS)      */}
      {/* ================================================================= */}
      {viewTab === 'engagements' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5"><div className="text-[#64748B]">Total Engagements</div><div className="text-xl font-extrabold mt-0.5">{totalEng}</div></div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5"><div className="text-[#64748B]">Active Audits</div><div className="text-xl font-extrabold text-[#12B8A6] mt-0.5">{totalEng - completedEng}</div></div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5"><div className="text-[#64748B]">Completed</div><div className="text-xl font-extrabold text-emerald-700 mt-0.5">{completedEng}</div></div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5"><div className="text-[#64748B]">Pending Review</div><div className="text-xl font-extrabold text-amber-700 mt-0.5">{pendingReviewEng}</div></div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5"><div className="text-[#64748B]">Open Queries</div><div className="text-xl font-extrabold mt-0.5">{openQueriesCount}</div></div>
            <div className="bg-[#101827] text-white rounded-2xl p-3.5"><div className="text-[#D6B46A]">Checklist Completion</div><div className="text-xl font-extrabold text-[#12B8A6] mt-0.5">{completionPct}%</div><div className="text-[10px] text-slate-400">{highRiskCount} high risk flags</div></div>
          </div>

          {progressChartData.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#17243A] mb-3">Audit Checklist Completion Progress (%)</h3>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={progressChartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="progress" name="Completion %" fill="#12B8A6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <ProFilterBar
            moduleKey="client_audits"
            filters={filters}
            onChange={setFilters}
            onReset={() => setFilters({ search: '', status: 'ALL', auditType: 'ALL', riskLevel: 'ALL' })}
            searchPlaceholder="Search audit reference # or engagement name..."
            rightActions={
              <ExportMenu basePath="/audits/export" params={{ clientId, ...filters }} filenamePrefix="client-audits" />
            }
          >
            <select value={filters.auditType} onChange={(e) => setFilters({ ...filters, auditType: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="ALL">All Audit Types</option>
              {AUDIT_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
            </select>
            <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="ALL">All Statuses</option>
              {AUDIT_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
            </select>
            <select value={filters.riskLevel} onChange={(e) => setFilters({ ...filters, riskLevel: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="ALL">All Risk Levels</option>
              {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </ProFilterBar>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
                  <th className="p-3">Ref #</th>
                  <th className="p-3">Engagement Name</th>
                  <th className="p-3">Audit Type</th>
                  <th className="p-3">FY / Period</th>
                  <th className="p-3">Progress</th>
                  <th className="p-3">Risk</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {audits.map((eng) => {
                  const items = (eng.checklists || []).flatMap((c) => c.items || []);
                  const done = items.filter((i) => ['COMPLETED', 'APPROVED', 'NOT_APPLICABLE'].includes(i.status)).length;
                  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
                  return (
                    <tr key={eng.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-[#12B8A6]">{eng.engagementNo}</td>
                      <td className="p-3 font-bold text-[#101827]">{eng.name}</td>
                      <td className="p-3">{eng.auditType.replace(/_/g, ' ')}</td>
                      <td className="p-3">{eng.financialYear?.label || eng.auditPeriod}</td>
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-2 rounded-full bg-slate-200 overflow-hidden"><div className="h-full bg-[#12B8A6]" style={{ width: `${pct}%` }} /></div>
                          <span className="font-mono text-[11px]">{pct}%</span>
                        </div>
                      </td>
                      <td className="p-3"><span className={`px-2 py-0.5 rounded text-[10px] font-bold ${eng.riskLevel === 'HIGH' || eng.riskLevel === 'CRITICAL' ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-700'}`}>{eng.riskLevel}</span></td>
                      <td className="p-3"><span className="px-2 py-0.5 rounded-full bg-[#101827]/5 text-[#101827] font-bold text-[10px]">{eng.status.replace(/_/g, ' ')}</span></td>
                      <td className="p-3 text-right">
                        <Link to={`/professional/audits/${eng.id}`} className="px-3 py-1.5 rounded-xl bg-[#101827] hover:bg-[#17243A] text-white font-bold inline-flex items-center gap-1">
                          Open Engagement <ArrowRight className="w-3 h-3 text-[#12B8A6]" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
                {!audits.length && (
                  <tr><td colSpan={8} className="p-10 text-center text-[#64748B]">No audit engagements match filters. Click <strong>Start New Audit</strong> to launch the engagement wizard.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* DEDICATED RISK & ANOMALY ANALYSIS VIEW                            */}
      {/* ================================================================= */}
      {viewTab === 'risk' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-2xl bg-[#17243A] text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertOctagon className="w-4 h-4 text-[#D6B46A]" />
              <span>Analytical suggestions based on stored financial transactions — requires human auditor verification (never automatically marks transactions as fraud).</span>
            </div>
            <ExportMenu basePath={`/clients/${clientId}/risk-alerts/export`} filenamePrefix="risk-anomaly-report" />
          </div>

          <ProFilterBar
            moduleKey="risk_alerts"
            filters={riskFilters}
            onChange={setRiskFilters}
            onReset={() => setRiskFilters({ search: '', status: 'ALL', priority: 'ALL' })}
            searchPlaceholder="Search flagged issues..."
          >
            <select value={riskFilters.status} onChange={(e) => setRiskFilters({ ...riskFilters, status: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="ALL">All Statuses</option>
              <option value="OPEN">Open</option>
              <option value="REVIEWED">Reviewed</option>
              <option value="RESOLVED">Resolved</option>
              <option value="DISMISSED">Dismissed</option>
            </select>
            <select value={riskFilters.priority} onChange={(e) => setRiskFilters({ ...riskFilters, priority: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
              <option value="ALL">All Priorities</option>
              {['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </ProFilterBar>

          <div className="space-y-2.5">
            {alerts.map((a) => (
              <div key={a.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${['CRITICAL', 'HIGH'].includes(a.priority) ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>{a.priority}</span>
                    <span className="font-mono text-[10px] text-[#64748B]">{a.alertType}</span>
                    <h4 className="font-extrabold text-[#101827]">{a.title}</h4>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{a.status}</span>
                  </div>
                  <p className="text-slate-700">{a.description}</p>
                  <p className="text-[11px] text-[#64748B]"><strong>Reason:</strong> {a.reason} • <strong>Suggested Action:</strong> {a.suggestedAction}</p>
                  {a.reviewNote && <p className="text-[11px] text-emerald-700"><strong>Note:</strong> {a.reviewNote}</p>}
                  {a.dismissReason && <p className="text-[11px] text-slate-500"><strong>Dismissed Reason:</strong> {a.dismissReason}</p>}
                </div>
                {canReview && a.status === 'OPEN' && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const note = window.prompt('Investigation / Review notes:') || 'Reviewed with supporting vouchers';
                        await proApi.patch(`/risk-alerts/${a.id}`, { status: 'RESOLVED', reviewNote: note });
                        load();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const reason = window.prompt('Mandatory reason to dismiss this alert:');
                        if (!reason?.trim()) return;
                        await proApi.patch(`/risk-alerts/${a.id}`, { status: 'DISMISSED', dismissReason: reason.trim() });
                        load();
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-bold"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
            {!alerts.length && (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-[#64748B]">
                No risk alerts found. Click <strong>Run Risk &amp; Anomaly Scan</strong> to analyze current client ledger &amp; bank entries.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 6-STEP CREATE AUDIT ENGAGEMENT WIZARD                             */}
      {/* ================================================================= */}
      {wizardOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#101827] flex items-center gap-2"><ClipboardCheck className="w-5 h-5 text-[#12B8A6]" /> Start New Audit Engagement — Step {step} of 6</h3>
                <p className="text-[11px] text-[#64748B]">Structured onboarding wizard for engagement setup, team, planning, checklists &amp; document requests.</p>
              </div>
              <button type="button" onClick={() => setWizardOpen(false)} className="px-2.5 py-1 rounded-lg border text-xs font-bold">Close</button>
            </div>

            <div className="grid grid-cols-6 gap-1">
              {['1. Info', '2. Team', '3. Plan', '4. Checklist', '5. Docs', '6. Review'].map((lbl, idx) => (
                <button key={lbl} type="button" onClick={() => setStep(idx + 1)} className={`py-1.5 rounded-lg text-[11px] font-bold ${step === idx + 1 ? 'bg-[#12B8A6] text-[#101827]' : step > idx + 1 ? 'bg-[#101827] text-white' : 'bg-slate-100 text-slate-500'}`}>
                  {lbl}
                </button>
              ))}
            </div>

            {step === 1 && (
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="font-semibold block mb-1">Engagement Name *</label>
                  <input required value={wizard.name} onChange={(e) => setWizard({ ...wizard, name: e.target.value })} placeholder="e.g. FY 2025-26 Statutory Financial Audit" className="w-full h-9 px-3 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Audit Type</label>
                  <select value={wizard.auditType} onChange={(e) => setWizard({ ...wizard, auditType: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
                    {AUDIT_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Financial Year</label>
                  <select value={wizard.financialYearId} onChange={(e) => setWizard({ ...wizard, financialYearId: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
                    {financialYears.map((f) => <option key={f.id} value={f.id}>FY {f.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Audit Period</label>
                  <input value={wizard.auditPeriod} onChange={(e) => setWizard({ ...wizard, auditPeriod: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-semibold block mb-1">Scope &amp; Description</label>
                  <textarea rows={3} value={wizard.auditScope} onChange={(e) => setWizard({ ...wizard, auditScope: e.target.value })} className="w-full p-2.5 rounded-lg border border-slate-300" />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-3">
                <div>
                  <label className="font-semibold block mb-1">Engagement Manager</label>
                  <select value={wizard.managerUserId} onChange={(e) => setWizard({ ...wizard, managerUserId: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
                    <option value="">Default Current User</option>
                    {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName} ({e.roleName})</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Audit Team &amp; Reviewers</label>
                  <div className="flex flex-wrap gap-2">
                    {employees.map((e) => (
                      <label key={e.id} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border bg-[#F7F8FA] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={wizard.teamUserIds.includes(e.id)}
                          onChange={() => setWizard((w) => ({
                            ...w,
                            teamUserIds: w.teamUserIds.includes(e.id) ? w.teamUserIds.filter((x) => x !== e.id) : [...w.teamUserIds, e.id]
                          }))}
                        />
                        <span>{e.fullName}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Start Date</label>
                  <input type="date" value={wizard.startDate} onChange={(e) => setWizard({ ...wizard, startDate: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Target Completion Date</label>
                  <input type="date" value={wizard.targetDate} onChange={(e) => setWizard({ ...wizard, targetDate: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Risk Level</label>
                  <select value={wizard.riskLevel} onChange={(e) => setWizard({ ...wizard, riskLevel: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
                    {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="font-semibold block mb-1">Audit Objectives &amp; Materiality Threshold</label>
                  <input value={wizard.materiality} onChange={(e) => setWizard({ ...wizard, materiality: e.target.value })} placeholder="e.g. Overall Materiality 1% of Revenue (Rs. 2,50,000)" className="w-full h-9 px-3 rounded-lg border border-slate-300" />
                </div>
                <div className="sm:col-span-3">
                  <label className="font-semibold block mb-1">Audit Strategy &amp; Key Risks</label>
                  <textarea rows={3} value={wizard.strategy} onChange={(e) => setWizard({ ...wizard, strategy: e.target.value })} className="w-full p-2.5 rounded-lg border border-slate-300" />
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-3">
                <div>
                  <label className="font-semibold block mb-1">Select Existing Checklist Template (or leave Custom below)</label>
                  <select value={wizard.templateId} onChange={(e) => setWizard({ ...wizard, templateId: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
                    <option value="">Use Custom Checklist Items Below</option>
                    {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.auditType})</option>)}
                  </select>
                </div>
                {!wizard.templateId && (
                  <div>
                    <label className="font-semibold block mb-1">Checklist Procedures (One per line)</label>
                    <textarea rows={6} value={wizard.customChecklistText} onChange={(e) => setWizard({ ...wizard, customChecklistText: e.target.value })} className="w-full p-2.5 rounded-lg border border-slate-300" />
                  </div>
                )}
              </div>
            )}

            {step === 5 && (
              <div className="space-y-3">
                <div>
                  <label className="font-semibold block mb-1">Initial Document Request Items (One per line)</label>
                  <textarea rows={5} value={wizard.docRequirementsText} onChange={(e) => setWizard({ ...wizard, docRequirementsText: e.target.value })} className="w-full p-2.5 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Document Submission Due Date</label>
                  <input type="date" value={wizard.docDueDate} onChange={(e) => setWizard({ ...wizard, docDueDate: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300" />
                </div>
              </div>
            )}

            {step === 6 && (
              <div className="bg-[#F7F8FA] rounded-xl p-4 space-y-2 border border-slate-200">
                <div className="font-extrabold text-sm text-[#101827]">Review Engagement Setup</div>
                <div><strong>Name:</strong> {wizard.name || '(Missing title!)'}</div>
                <div><strong>Type &amp; Risk:</strong> {wizard.auditType} • Risk: {wizard.riskLevel}</div>
                <div><strong>Period:</strong> {wizard.auditPeriod} ({wizard.startDate} → {wizard.targetDate || 'TBD'})</div>
                <div><strong>Materiality:</strong> {wizard.materiality || 'Standard'}</div>
                <div><strong>Team Count:</strong> {wizard.teamUserIds.length} member(s) selected</div>
                <div><strong>Checklist Source:</strong> {wizard.templateId ? 'Selected Template' : `${wizard.customChecklistText.split('\n').filter(Boolean).length} procedures`}</div>
              </div>
            )}

            <div className="flex justify-between pt-3 border-t">
              <button type="button" disabled={step <= 1} onClick={() => setStep((s) => s - 1)} className="px-4 h-9 rounded-xl border font-bold disabled:opacity-40">
                Back
              </button>
              {step < 6 ? (
                <button type="button" onClick={() => setStep((s) => s + 1)} className="px-5 h-9 rounded-xl bg-[#101827] text-white font-bold">
                  Next Step →
                </button>
              ) : (
                <button type="button" disabled={creating || !wizard.name.trim()} onClick={handleWizardSubmit} className="px-6 h-9 rounded-xl bg-[#12B8A6] text-[#101827] font-bold disabled:opacity-50">
                  {creating ? 'Creating Engagement...' : 'Create Audit Engagement'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
