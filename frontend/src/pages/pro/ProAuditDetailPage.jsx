import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FilePlus2,
  FolderClock,
  HelpCircle,
  Lock,
  Plus,
  ShieldCheck,
  Users
} from 'lucide-react';
import ProfessionalLayout from '../../layouts/ProfessionalLayout.jsx';
import { useProAuth } from '../../context/ProAuthContext.jsx';
import { downloadProFile, proApi } from '../../services/proApi.js';
import { ExportMenu } from '../../components/pro/ProToolbar.jsx';

const TIMELINE_STAGES = [
  { key: 'PLANNING', label: 'Planning' },
  { key: 'DOCUMENTS_REQUESTED', label: 'Docs Collection' },
  { key: 'IN_PROGRESS', label: 'Audit Testing' },
  { key: 'UNDER_REVIEW', label: 'Working Papers & Review' },
  { key: 'APPROVED', label: 'Approval' },
  { key: 'REPORT_PREPARED', label: 'Report Prep' },
  { key: 'FINALIZED', label: 'Finalized' },
  { key: 'PUBLISHED', label: 'Publication' },
  { key: 'CLOSED', label: 'Closure' }
];

const ALL_STATUSES = [
  'DRAFT', 'PLANNING', 'DOCUMENTS_REQUESTED', 'IN_PROGRESS',
  'UNDER_REVIEW', 'QUERY_RAISED', 'REWORK_REQUIRED',
  'APPROVED', 'REPORT_PREPARED', 'FINALIZED', 'PUBLISHED', 'CLOSED', 'CANCELLED'
];

export default function ProAuditDetailPage() {
  const { engagementId } = useParams();
  const { hasProPerm, proUser } = useProAuth();
  const [bundle, setBundle] = useState(null);
  const [tab, setTab] = useState('overview'); // overview | planning | docs | checklist | working_papers | findings | queries | team | reviews | reports | activity
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [openCategories, setOpenCategories] = useState({});

  const [planForm, setPlanForm] = useState({ objectives: '', materiality: '', strategy: '', auditScope: '', startDate: '', targetDate: '', riskLevel: 'MEDIUM', notes: '' });
  const [newItemForm, setNewItemForm] = useState({ title: '', category: 'Other Procedures', priority: 'MEDIUM' });
  const [wpForm, setWpForm] = useState({ title: '', linkedLedger: '', description: '', calculationsText: '' });
  const [obsForm, setObsForm] = useState({ title: '', severity: 'MEDIUM', area: 'Internal Controls', description: '', rootCause: '', recommendation: '', financialImpact: '', sharedWithClient: false });
  const [qryForm, setQryForm] = useState({ subject: '', description: '', priority: 'MEDIUM', sharedWithClient: true });
  const [docReqTitle, setDocReqTitle] = useState('');
  const [docReqItems, setDocReqItems] = useState('');

  const load = async () => {
    setLoading(true);
    setErr('');
    try {
      const { data } = await proApi.get(`/audits/${engagementId}`);
      setBundle(data);
      const e = data.engagement;
      setPlanForm({
        objectives: e.objectives || '',
        materiality: e.materiality || '',
        strategy: e.strategy || '',
        auditScope: e.auditScope || '',
        startDate: e.startDate ? new Date(e.startDate).toISOString().slice(0, 10) : '',
        targetDate: e.targetDate ? new Date(e.targetDate).toISOString().slice(0, 10) : '',
        riskLevel: e.riskLevel || 'MEDIUM',
        notes: e.notes || ''
      });
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Unable to load engagement workspace');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [engagementId]);

  if (loading && !bundle) {
    return (
      <ProfessionalLayout title="Audit Engagement">
        <div className="py-20 text-center text-sm text-[#64748B]">Loading engagement workspace...</div>
      </ProfessionalLayout>
    );
  }
  if (!bundle) {
    return (
      <ProfessionalLayout title="Audit Unavailable">
        <div className="bg-white rounded-2xl border p-8 text-center max-w-md mx-auto">
          <Lock className="w-8 h-8 text-rose-500 mx-auto mb-2" />
          <div className="font-bold text-rose-700">{err}</div>
          <Link to="/professional/audits" className="inline-block mt-4 px-4 py-2 rounded-xl bg-[#101827] text-white text-xs font-bold">Back to Audits</Link>
        </div>
      </ProfessionalLayout>
    );
  }

  const { engagement: eng, docRequests = [], teamUsers = [], activityLogs = [] } = bundle;
  const checklists = eng.checklists || [];
  const allItems = checklists.flatMap((c) => c.items || []);
  const doneCount = allItems.filter((i) => ['COMPLETED', 'APPROVED', 'NOT_APPLICABLE'].includes(i.status)).length;
  const pct = allItems.length ? Math.round((doneCount / allItems.length) * 100) : 0;

  // Group checklist items by category cleanly
  const groupedChecklist = allItems.reduce((acc, item) => {
    const cat = item.category || 'General';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {});

  const canManage = hasProPerm('pro.audit.manage');
  const canReview = hasProPerm('pro.audit.review');
  const canApprove = hasProPerm('pro.audit.approve');
  const canEditWp = hasProPerm('pro.wp.edit');

  const updateEngagementStatus = async (status) => {
    setErr('');
    setMsg('');
    try {
      let extra = {};
      if (eng.status === 'CLOSED' && status !== 'CLOSED') {
        const reason = window.prompt('Mandatory reason to reopen closed engagement:');
        if (!reason?.trim()) return;
        extra.reopenReason = reason.trim();
      }
      if (status === 'CANCELLED') {
        const reason = window.prompt('Reason for cancelling engagement:');
        if (!reason?.trim()) return;
        extra.cancelledReason = reason.trim();
      }
      await proApi.patch(`/audits/${eng.id}`, { status, ...extra });
      setMsg(`Engagement moved to ${status}`);
      load();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Status update rejected');
    }
  };

  const handleChecklistAction = async (item, nextStatus) => {
    setErr('');
    setMsg('');
    try {
      let payload = { status: nextStatus };
      if (nextStatus === 'REWORK_REQUIRED') {
        const reason = window.prompt('Enter rework instructions for preparer:');
        if (!reason?.trim()) return;
        payload.reworkReason = reason.trim();
        payload.reviewerComment = reason.trim();
      }
      await proApi.patch(`/checklist-items/${item.id}`, payload);
      setMsg(`Checklist procedure marked ${nextStatus.replace(/_/g, ' ')}.`);
      load();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Checklist action denied');
    }
  };

  const currentStageIdx = TIMELINE_STAGES.findIndex((s) => s.key === eng.status);

  return (
    <ProfessionalLayout
      title={`${eng.engagementNo} — ${eng.name}`}
      subtitle={`${eng.client?.companyName} (${eng.client?.clientCode}) • ${eng.auditType.replace(/_/g, ' ')} • ${eng.auditPeriod}`}
      actions={
        <div className="flex items-center gap-2">
          <select
            disabled={!canManage && !canApprove}
            value={eng.status}
            onChange={(e) => updateEngagementStatus(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold"
          >
            {ALL_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
          </select>
          <Link to={`/professional/clients/${eng.clientId}`} className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold inline-flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" /> Client Workspace
          </Link>
        </div>
      }
    >
      {/* Clean 11-Tab Navigation */}
      <div className="flex flex-wrap gap-1.5 mb-5 text-xs">
        {[
          { id: 'overview', label: '1. Overview' },
          { id: 'planning', label: '2. Planning' },
          { id: 'docs', label: `3. Doc Requests (${docRequests.length})` },
          { id: 'checklist', label: `4. Audit Checklist (${doneCount}/${allItems.length})` },
          { id: 'working_papers', label: `5. Working Papers (${eng.workingPapers?.length || 0})` },
          { id: 'findings', label: `6. Findings (${eng.observations?.length || 0})` },
          { id: 'queries', label: `7. Queries (${eng.queries?.length || 0})` },
          { id: 'team', label: '8. Team & Tasks' },
          { id: 'reviews', label: '9. Reviews & Approvals' },
          { id: 'reports', label: `10. Reports (${eng.reports?.length || 0})` },
          { id: 'activity', label: '11. Activity' }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-2 rounded-xl font-bold transition ${
              tab === t.id ? 'bg-[#12B8A6] text-[#101827] shadow-sm' : 'bg-white border border-slate-200 text-[#64748B] hover:text-[#101827]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-semibold">{msg}</div>}
      {err && <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">{err}</div>}

      {/* 1. OVERVIEW TAB + WORKFLOW TIMELINE */}
      {tab === 'overview' && (
        <div className="space-y-5 text-xs">
          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <h3 className="text-sm font-extrabold text-[#101827] mb-3">Engagement Execution Timeline</h3>
            <div className="grid grid-cols-3 sm:grid-cols-9 gap-2">
              {TIMELINE_STAGES.map((st, idx) => {
                const completed = currentStageIdx > idx || eng.status === 'CLOSED';
                const current = st.key === eng.status;
                return (
                  <div key={st.key} className={`p-2.5 rounded-xl border text-center ${current ? 'bg-[#12B8A6] text-[#101827] border-[#12B8A6] font-extrabold' : completed ? 'bg-[#101827] text-white border-[#101827]' : 'bg-[#F7F8FA] text-[#64748B] border-slate-200'}`}>
                    <div className="text-[10px]">Stage {idx + 1}</div>
                    <div className="text-[11px] font-bold mt-0.5">{st.label}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-[#64748B]">Checklist Progress</div><div className="text-2xl font-extrabold text-[#12B8A6] mt-1">{pct}%</div><div className="text-[11px] text-[#64748B]">{doneCount} of {allItems.length} procedures done</div></div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-[#64748B]">Working Papers</div><div className="text-2xl font-extrabold mt-1">{eng.workingPapers?.length || 0}</div><div className="text-[11px] text-[#64748B]">{(eng.workingPapers || []).filter((w) => w.status === 'APPROVED').length} approved</div></div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-[#64748B]">Findings &amp; Observations</div><div className="text-2xl font-extrabold text-amber-700 mt-1">{eng.observations?.length || 0}</div></div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-[#64748B]">Open Queries</div><div className="text-2xl font-extrabold text-rose-700 mt-1">{(eng.queries || []).filter((q) => !['RESOLVED', 'CLOSED'].includes(q.status)).length}</div></div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 grid sm:grid-cols-2 gap-3">
            <div><strong>Scope:</strong> {eng.auditScope || 'Not specified yet'}</div>
            <div><strong>Materiality:</strong> {eng.materiality || 'Not set'}</div>
            <div><strong>Start Date:</strong> {eng.startDate ? new Date(eng.startDate).toISOString().slice(0, 10) : '—'}</div>
            <div><strong>Target Completion:</strong> {eng.targetDate ? new Date(eng.targetDate).toISOString().slice(0, 10) : '—'}</div>
          </div>
        </div>
      )}

      {/* 2. PLANNING TAB */}
      {tab === 'planning' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await proApi.patch(`/audits/${eng.id}`, planForm);
            setMsg('Audit plan updated.');
            load();
          }}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs max-w-4xl"
        >
          <h3 className="text-sm font-extrabold text-[#101827]">Engagement Planning &amp; Strategy</h3>
          <div className="grid sm:grid-cols-3 gap-3">
            <div><label className="font-semibold block mb-1">Start Date</label><input type="date" disabled={!canManage} value={planForm.startDate} onChange={(e) => setPlanForm({ ...planForm, startDate: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border" /></div>
            <div><label className="font-semibold block mb-1">Target Date</label><input type="date" disabled={!canManage} value={planForm.targetDate} onChange={(e) => setPlanForm({ ...planForm, targetDate: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border" /></div>
            <div>
              <label className="font-semibold block mb-1">Overall Risk Level</label>
              <select disabled={!canManage} value={planForm.riskLevel} onChange={(e) => setPlanForm({ ...planForm, riskLevel: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border bg-white">
                {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
          </div>
          <div><label className="font-semibold block mb-1">Audit Objectives</label><textarea rows={2} disabled={!canManage} value={planForm.objectives} onChange={(e) => setPlanForm({ ...planForm, objectives: e.target.value })} className="w-full p-2.5 rounded-lg border" /></div>
          <div><label className="font-semibold block mb-1">Scope &amp; Boundaries</label><textarea rows={2} disabled={!canManage} value={planForm.auditScope} onChange={(e) => setPlanForm({ ...planForm, auditScope: e.target.value })} className="w-full p-2.5 rounded-lg border" /></div>
          <div><label className="font-semibold block mb-1">Materiality Benchmark</label><input disabled={!canManage} value={planForm.materiality} onChange={(e) => setPlanForm({ ...planForm, materiality: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border" /></div>
          <div><label className="font-semibold block mb-1">Audit Strategy &amp; Risk Notes</label><textarea rows={3} disabled={!canManage} value={planForm.strategy} onChange={(e) => setPlanForm({ ...planForm, strategy: e.target.value })} className="w-full p-2.5 rounded-lg border" /></div>
          {canManage && <button type="submit" className="px-5 h-9 rounded-xl bg-[#12B8A6] text-[#101827] font-bold">Save Audit Planning</button>}
        </form>
      )}

      {/* 3. DOCUMENT REQUESTS TAB */}
      {tab === 'docs' && (
        <div className="space-y-4 text-xs">
          {canManage && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!docReqTitle.trim()) return;
                const items = docReqItems.split(',').map((s) => s.trim()).filter(Boolean).map((label) => ({ label, status: 'PENDING' }));
                await proApi.post(`/clients/${eng.clientId}/doc-requests`, { title: docReqTitle.trim(), items: items.length ? items : [{ label: docReqTitle.trim(), status: 'PENDING' }] });
                setDocReqTitle('');
                setDocReqItems('');
                load();
              }}
              className="bg-white rounded-2xl border p-4 grid sm:grid-cols-4 gap-2.5"
            >
              <input required value={docReqTitle} onChange={(e) => setDocReqTitle(e.target.value)} placeholder="Request Title *" className="h-9 px-2.5 rounded-lg border" />
              <input value={docReqItems} onChange={(e) => setDocReqItems(e.target.value)} placeholder="Items comma-separated (Bank PDF, GSTR-2B)" className="h-9 px-2.5 rounded-lg border sm:col-span-2" />
              <button type="submit" className="h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Send Document Request</button>
            </form>
          )}
          <div className="bg-white rounded-2xl border overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
                  <th className="p-3">Request Title</th>
                  <th className="p-3">Requested Items</th>
                  <th className="p-3">Due Date</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {docRequests.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100">
                    <td className="p-3 font-bold">{r.title}</td>
                    <td className="p-3 text-[#64748B]">{(Array.isArray(r.itemsJson) ? r.itemsJson : []).map((x) => x.label || x.name).join(', ')}</td>
                    <td className="p-3">{r.dueDate ? new Date(r.dueDate).toISOString().slice(0, 10) : '—'}</td>
                    <td className="p-3"><span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">{r.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. EXPANDABLE CATEGORY-BY-CATEGORY AUDIT CHECKLIST TAB */}
      {tab === 'checklist' && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border p-4">
            <div>
              <h3 className="text-sm font-extrabold text-[#101827]">Audit Procedures Checklist</h3>
              <p className="text-[11px] text-[#64748B]">Procedures follow strict Start → Ready for Review → Approve / Rework governance.</p>
            </div>
            <ExportMenu basePath={`/audits/${eng.id}/checklists/export`} filenamePrefix={`${eng.engagementNo}-checklist`} />
          </div>

          {canEditWp && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await proApi.post(`/audits/${eng.id}/checklist-items`, newItemForm);
                setNewItemForm({ title: '', category: 'Other Procedures', priority: 'MEDIUM' });
                load();
              }}
              className="bg-white rounded-2xl border p-4 grid sm:grid-cols-5 gap-2.5"
            >
              <input required value={newItemForm.title} onChange={(e) => setNewItemForm({ ...newItemForm, title: e.target.value })} placeholder="Add Checklist Procedure *" className="h-9 px-2.5 rounded-lg border sm:col-span-2" />
              <input value={newItemForm.category} onChange={(e) => setNewItemForm({ ...newItemForm, category: e.target.value })} placeholder="Category" className="h-9 px-2.5 rounded-lg border" />
              <select value={newItemForm.priority} onChange={(e) => setNewItemForm({ ...newItemForm, priority: e.target.value })} className="h-9 px-2 rounded-lg border bg-white">
                {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <button type="submit" className="h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Add Procedure</button>
            </form>
          )}

          {Object.entries(groupedChecklist).map(([category, items]) => {
            const catDone = items.filter((i) => ['COMPLETED', 'APPROVED', 'NOT_APPLICABLE'].includes(i.status)).length;
            const catPct = Math.round((catDone / Math.max(1, items.length)) * 100);
            const isOpen = openCategories[category] !== false;
            return (
              <div key={category} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenCategories((p) => ({ ...p, [category]: !isOpen }))}
                  className="w-full px-4 py-3 bg-[#F7F8FA] flex items-center justify-between text-left border-b border-slate-200"
                >
                  <span className="font-extrabold text-[#101827]">{category} ({items.length})</span>
                  <div className="flex items-center gap-3">
                    <div className="w-24 h-2 rounded-full bg-slate-200 overflow-hidden"><div className="h-full bg-[#12B8A6]" style={{ width: `${catPct}%` }} /></div>
                    <span className="font-mono font-bold text-[#12B8A6]">{catDone}/{items.length} ({catPct}%)</span>
                  </div>
                </button>
                {isOpen && (
                  <div className="divide-y divide-slate-100">
                    {items.map((item) => (
                      <div key={item.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-[#101827]">{item.title}</div>
                          {item.reworkReason && <div className="text-[11px] text-rose-700">Rework note: {item.reworkReason}</div>}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            item.status === 'APPROVED' || item.status === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700'
                              : item.status === 'REWORK_REQUIRED' ? 'bg-rose-50 text-rose-700'
                                : 'bg-slate-100 text-slate-700'
                          }`}>
                            {item.status}
                          </span>
                          {canEditWp && item.status !== 'APPROVED' && (
                            <button type="button" onClick={() => handleChecklistAction(item, 'READY_FOR_REVIEW')} className="px-2.5 py-1 rounded-lg border font-semibold hover:bg-slate-50">
                              Submit Review
                            </button>
                          )}
                          {(canReview || canApprove) && item.status !== 'APPROVED' && (
                            <>
                              <button type="button" onClick={() => handleChecklistAction(item, 'APPROVED')} className="px-2.5 py-1 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">
                                Approve
                              </button>
                              <button type="button" onClick={() => handleChecklistAction(item, 'REWORK_REQUIRED')} className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-semibold">
                                Rework
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 5. WORKING PAPERS TAB */}
      {tab === 'working_papers' && (
        <div className="space-y-4 text-xs">
          {canEditWp && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await proApi.post(`/clients/${eng.clientId}/working-papers`, { ...wpForm, engagementId: eng.id, financialYearId: eng.financialYearId });
                setWpForm({ title: '', linkedLedger: '', description: '', calculationsText: '' });
                load();
              }}
              className="bg-white rounded-2xl border p-4 grid sm:grid-cols-4 gap-2.5"
            >
              <input required value={wpForm.title} onChange={(e) => setWpForm({ ...wpForm, title: e.target.value })} placeholder="Working Paper Title *" className="h-9 px-2.5 rounded-lg border" />
              <input value={wpForm.linkedLedger} onChange={(e) => setWpForm({ ...wpForm, linkedLedger: e.target.value })} placeholder="Linked Ledger / Area" className="h-9 px-2.5 rounded-lg border" />
              <input value={wpForm.calculationsText} onChange={(e) => setWpForm({ ...wpForm, calculationsText: e.target.value })} placeholder="Sampling / Calculation Summary" className="h-9 px-2.5 rounded-lg border" />
              <button type="submit" className="h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Create Working Paper</button>
            </form>
          )}
          <div className="bg-white rounded-2xl border overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
                  <th className="p-3">Ref #</th>
                  <th className="p-3">Title</th>
                  <th className="p-3">Linked Ledger</th>
                  <th className="p-3">Status / Ver</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(eng.workingPapers || []).map((wp) => (
                  <tr key={wp.id} className="border-b border-slate-100">
                    <td className="p-3 font-mono font-bold text-[#12B8A6]">{wp.refNo}</td>
                    <td className="p-3 font-bold text-[#101827]">{wp.title}<div className="text-[11px] text-[#64748B] font-normal">{wp.calculationsText}</div></td>
                    <td className="p-3">{wp.linkedLedger || '—'}</td>
                    <td className="p-3"><span className="px-2 py-0.5 rounded bg-slate-100 font-bold">{wp.status} (v{wp.version})</span></td>
                    <td className="p-3 flex justify-end gap-1.5">
                      {canEditWp && wp.status === 'PREPARED' && (
                        <button type="button" onClick={() => proApi.patch(`/working-papers/${wp.id}`, { status: 'UNDER_REVIEW' }).then(load)} className="px-2.5 py-1 rounded-lg border font-semibold">Submit</button>
                      )}
                      {(canReview || canApprove) && wp.status !== 'APPROVED' && (
                        <button type="button" onClick={() => proApi.patch(`/working-papers/${wp.id}`, { status: 'APPROVED' }).then(load).catch((e) => setErr(e.response?.data?.error?.message))} className="px-2.5 py-1 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Approve</button>
                      )}
                      <button type="button" onClick={() => downloadProFile(`/working-papers/${wp.id}/pdf`, `${wp.refNo}.pdf`)} className="px-2.5 py-1 rounded-lg bg-[#101827] text-white font-bold inline-flex items-center gap-1">
                        <Download className="w-3 h-3" /> PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. FINDINGS & OBSERVATIONS TAB */}
      {tab === 'findings' && (
        <div className="space-y-4 text-xs">
          <div className="flex justify-between items-center bg-white rounded-2xl border p-4">
            <h3 className="text-sm font-extrabold text-[#101827]">Audit Findings &amp; Management Observations</h3>
            <ExportMenu basePath={`/audits/${eng.id}/observations/export`} filenamePrefix={`${eng.engagementNo}-findings`} />
          </div>
          {canEditWp && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await proApi.post(`/audits/${eng.id}/observations`, {
                  ...obsForm,
                  financialImpact: obsForm.financialImpact ? Number(obsForm.financialImpact) : null
                });
                setObsForm({ title: '', severity: 'MEDIUM', area: 'Internal Controls', description: '', rootCause: '', recommendation: '', financialImpact: '', sharedWithClient: false });
                load();
              }}
              className="bg-white rounded-2xl border p-4 grid sm:grid-cols-4 gap-2.5"
            >
              <input required value={obsForm.title} onChange={(e) => setObsForm({ ...obsForm, title: e.target.value })} placeholder="Finding Title *" className="h-9 px-2.5 rounded-lg border" />
              <select value={obsForm.severity} onChange={(e) => setObsForm({ ...obsForm, severity: e.target.value })} className="h-9 px-2 rounded-lg border bg-white">
                {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <input value={obsForm.area} onChange={(e) => setObsForm({ ...obsForm, area: e.target.value })} placeholder="Audit Area" className="h-9 px-2.5 rounded-lg border" />
              <input type="number" value={obsForm.financialImpact} onChange={(e) => setObsForm({ ...obsForm, financialImpact: e.target.value })} placeholder="Financial Impact (₹)" className="h-9 px-2.5 rounded-lg border" />
              <input required value={obsForm.description} onChange={(e) => setObsForm({ ...obsForm, description: e.target.value })} placeholder="Description *" className="h-9 px-2.5 rounded-lg border sm:col-span-2" />
              <input value={obsForm.recommendation} onChange={(e) => setObsForm({ ...obsForm, recommendation: e.target.value })} placeholder="Recommendation" className="h-9 px-2.5 rounded-lg border" />
              <button type="submit" className="h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Record Finding</button>
            </form>
          )}
          <div className="space-y-2.5">
            {(eng.observations || []).map((o) => (
              <div key={o.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap justify-between gap-3">
                <div className="space-y-1">
                  <div className="font-bold text-[#101827]">
                    <span className="font-mono text-[#12B8A6] mr-2">{o.findingRef || 'OBS'}</span>
                    {o.title}
                    <span className="ml-2 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">{o.severity}</span>
                  </div>
                  <p className="text-slate-700">{o.description}</p>
                  {o.recommendation && <p className="text-[11px] text-[#64748B]"><strong>Recommendation:</strong> {o.recommendation}</p>}
                </div>
                <select
                  value={o.status}
                  onChange={(e) => proApi.patch(`/observations/${o.id}`, { status: e.target.value }).then(load)}
                  className="h-8 px-2.5 rounded-lg border bg-white font-bold"
                >
                  {['OPEN', 'UNDER_INVESTIGATION', 'ACTION_REQUIRED', 'RESOLVED', 'CLOSED'].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7. QUERIES TAB (INTERNAL VS CLIENT PORTAL) */}
      {tab === 'queries' && (
        <div className="space-y-4 text-xs">
          {canEditWp && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await proApi.post(`/clients/${eng.clientId}/queries`, { ...qryForm, engagementId: eng.id, financialYearId: eng.financialYearId });
                setQryForm({ subject: '', description: '', priority: 'MEDIUM', sharedWithClient: true });
                load();
              }}
              className="bg-white rounded-2xl border p-4 space-y-2.5"
            >
              <div className="grid sm:grid-cols-3 gap-2.5">
                <input required value={qryForm.subject} onChange={(e) => setQryForm({ ...qryForm, subject: e.target.value })} placeholder="Query Subject *" className="h-9 px-2.5 rounded-lg border sm:col-span-2" />
                <select value={qryForm.priority} onChange={(e) => setQryForm({ ...qryForm, priority: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
                  {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <textarea required rows={2} value={qryForm.description} onChange={(e) => setQryForm({ ...qryForm, description: e.target.value })} placeholder="Clarification details..." className="w-full p-2.5 rounded-lg border" />
              <div className="flex justify-between items-center">
                <label className="inline-flex items-center gap-1.5 font-semibold"><input type="checkbox" checked={qryForm.sharedWithClient} onChange={(e) => setQryForm({ ...qryForm, sharedWithClient: e.target.checked })} /> Share in Read-Only Client Portal (vs Internal Team Query)</label>
                <button type="submit" className="px-4 h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Raise Query</button>
              </div>
            </form>
          )}
          <div className="space-y-2.5">
            {(eng.queries || []).map((q) => (
              <div key={q.id} className="bg-white rounded-2xl border p-4 space-y-1.5">
                <div className="flex justify-between font-bold">
                  <span>{q.queryNo} — {q.subject} <span className={`ml-2 px-2 py-0.5 rounded text-[10px] ${q.sharedWithClient ? 'bg-teal-50 text-teal-800' : 'bg-slate-100 text-slate-700'}`}>{q.sharedWithClient ? 'Client Shared' : 'Internal Only'}</span></span>
                  <span className="px-2 py-0.5 rounded bg-slate-100">{q.status}</span>
                </div>
                <p className="text-[#64748B]">{q.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 8. TEAM & TASKS TAB */}
      {tab === 'team' && (
        <div className="bg-white rounded-2xl border p-5 space-y-3 text-xs">
          <h3 className="text-sm font-extrabold">Engagement Team &amp; Authorized Workspace Personnel</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {teamUsers.map((u) => {
              const isMgr = eng.managerUserId === u.id;
              const isMember = (eng.teamUserIds || []).includes(u.id);
              return (
                <div key={u.id} className={`p-3 rounded-xl border ${isMgr || isMember ? 'border-[#12B8A6] bg-[#12B8A6]/5' : 'border-slate-200'}`}>
                  <div className="font-bold text-[#101827]">{u.fullName}</div>
                  <div className="text-[11px] text-[#64748B]">{u.employeeId} • {u.roleKey}</div>
                  {isMgr && <span className="inline-block mt-1 px-2 py-0.5 rounded bg-[#101827] text-[#D6B46A] text-[10px] font-bold">Engagement Manager</span>}
                  {!isMgr && isMember && <span className="inline-block mt-1 px-2 py-0.5 rounded bg-[#12B8A6] text-[#101827] text-[10px] font-bold">Assigned Team</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 9. REVIEWS & APPROVALS TAB */}
      {tab === 'reviews' && (
        <div className="bg-white rounded-2xl border p-5 space-y-4 text-xs">
          <h3 className="text-sm font-extrabold flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[#12B8A6]" /> Maker-Checker Governance &amp; Sign-Off Queue</h3>
          <p className="text-[#64748B]">Segregation of duties enforced by backend APIs: employees cannot approve their own prepared working papers or assigned checklist items.</p>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#F7F8FA] border">
              <div className="font-bold mb-1">Working Papers Pending Review/Approval</div>
              <div>{(eng.workingPapers || []).filter((w) => w.status !== 'APPROVED').length} pending</div>
            </div>
            <div className="p-4 rounded-xl bg-[#F7F8FA] border">
              <div className="font-bold mb-1">Engagement Approval Status</div>
              <div>Current Status: <strong>{eng.status}</strong></div>
              {canApprove && !['APPROVED', 'FINALIZED', 'PUBLISHED', 'CLOSED'].includes(eng.status) && (
                <button type="button" onClick={() => updateEngagementStatus('APPROVED')} className="mt-2 px-4 py-1.5 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">
                  Grant Final Partner/Manager Approval
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 10. REPORTS & FINALIZATION TAB */}
      {tab === 'reports' && (
        <div className="space-y-4 text-xs">
          <div className="bg-white rounded-2xl border p-4 flex flex-wrap justify-between items-center gap-2">
            <span>Generate, finalize &amp; publish engagement deliverables from stored financial &amp; audit data.</span>
            {hasProPerm('pro.report.prepare') && (
              <button
                type="button"
                onClick={async () => {
                  await proApi.post(`/clients/${eng.clientId}/reports`, { reportType: 'AUDIT_PROGRESS', title: `${eng.engagementNo} Audit Deliverable Report`, engagementId: eng.id, financialYearId: eng.financialYearId });
                  setMsg('Draft report generated from stored records.');
                  load();
                }}
                className="px-4 h-9 rounded-xl bg-[#12B8A6] text-[#101827] font-bold"
              >
                Generate Draft Report
              </button>
            )}
          </div>
          {(eng.reports || []).map((rep) => (
            <div key={rep.id} className="bg-white rounded-2xl border p-4 flex flex-wrap justify-between items-center gap-2">
              <div>
                <div className="font-bold text-sm">{rep.title} ({rep.reportNo})</div>
                <div className="text-[#64748B]">Status: <strong>{rep.status}</strong> • Prepared by {rep.preparedByName}</div>
              </div>
              <div className="flex gap-2">
                {hasProPerm('pro.report.publish') && rep.status !== 'PUBLISHED' && (
                  <button type="button" onClick={() => proApi.patch(`/reports/${rep.id}/status`, { status: 'PUBLISHED', sharedWithClient: true }).then(load)} className="px-3 py-1.5 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">
                    Publish to Portal
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await downloadProFile(`/reports/${rep.id}/export/pdf`, `${rep.reportNo}.pdf`);
                    } catch (e) {
                      setMsg(e.message || 'Failed to download report PDF');
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#101827] text-white font-bold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 11. ACTIVITY HISTORY TAB */}
      {tab === 'activity' && (
        <div className="bg-white rounded-2xl border overflow-x-auto text-xs">
          <table className="w-full">
            <thead>
              <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
                <th className="p-3">Time</th>
                <th className="p-3">Actor</th>
                <th className="p-3">Action</th>
                <th className="p-3">Summary</th>
              </tr>
            </thead>
            <tbody>
              {activityLogs.map((l) => (
                <tr key={l.id} className="border-b border-slate-100">
                  <td className="p-3 font-mono">{new Date(l.createdAt).toLocaleString()}</td>
                  <td className="p-3 font-bold">{l.actorName}</td>
                  <td className="p-3">{l.action}</td>
                  <td className="p-3">{l.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ProfessionalLayout>
  );
}
