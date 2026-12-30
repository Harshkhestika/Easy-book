import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FolderLock,
  Plus
} from 'lucide-react';
import ProfessionalLayout from '../../layouts/ProfessionalLayout.jsx';
import { useProAuth } from '../../context/ProAuthContext.jsx';
import { downloadProFile, proApi } from '../../services/proApi.js';
import { ExportMenu, ProFilterBar } from '../../components/pro/ProToolbar.jsx';

export function ProAuditsListPage() {
  const [audits, setAudits] = useState([]);
  const [clients, setClients] = useState([]);
  const [filters, setFilters] = useState({ search: '', clientId: 'ALL', status: 'ALL', auditType: 'ALL', riskLevel: 'ALL', dateFrom: '', dateTo: '' });

  useEffect(() => {
    proApi.get('/clients').then((r) => setClients(r.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    proApi.get('/audits', { params: filters }).then((r) => setAudits(r.data || []));
  }, [filters]);

  return (
    <ProfessionalLayout title="Audit Engagements" subtitle="Filter, export, and open dedicated engagement workspaces across authorized clients.">
      <div className="space-y-4">
        <ProFilterBar
          moduleKey="workspace_audits"
          filters={filters}
          onChange={setFilters}
          onReset={() => setFilters({ search: '', clientId: 'ALL', status: 'ALL', auditType: 'ALL', riskLevel: 'ALL', dateFrom: '', dateTo: '' })}
          searchPlaceholder="Search engagement ref #, title, or period..."
          rightActions={<ExportMenu basePath="/audits/export" params={filters} filenamePrefix="audit-engagements" />}
        >
          <select value={filters.clientId} onChange={(e) => setFilters({ ...filters, clientId: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
            <option value="ALL">All Clients</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
          </select>
          <select value={filters.auditType} onChange={(e) => setFilters({ ...filters, auditType: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
            <option value="ALL">All Audit Types</option>
            {['STATUTORY_AUDIT', 'INTERNAL_AUDIT', 'TAX_AUDIT', 'GST_AUDIT', 'STOCK_AUDIT', 'BANK_AUDIT', 'FINANCIAL_REVIEW', 'COMPLIANCE_REVIEW', 'DUE_DILIGENCE'].map((t) => (
              <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
            ))}
          </select>
          <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
            <option value="ALL">All Statuses</option>
            {['DRAFT', 'PLANNING', 'DOCUMENTS_REQUESTED', 'IN_PROGRESS', 'UNDER_REVIEW', 'QUERY_RAISED', 'REWORK_REQUIRED', 'APPROVED', 'REPORT_PREPARED', 'FINALIZED', 'PUBLISHED', 'CLOSED', 'CANCELLED'].map((s) => (
              <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
            ))}
          </select>
          <select value={filters.riskLevel} onChange={(e) => setFilters({ ...filters, riskLevel: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
            <option value="ALL">All Risk Levels</option>
            {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <input type="date" value={filters.dateFrom} onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })} className="h-9 px-2.5 rounded-lg border" />
          <input type="date" value={filters.dateTo} onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })} className="h-9 px-2.5 rounded-lg border" />
        </ProFilterBar>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
          <table className="w-full">
            <thead>
              <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
                <th className="p-3">Engagement #</th>
                <th className="p-3">Client</th>
                <th className="p-3">Title</th>
                <th className="p-3">Type</th>
                <th className="p-3">Risk</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {audits.map((a) => (
                <tr key={a.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="p-3 font-mono font-bold text-[#12B8A6]">{a.engagementNo}</td>
                  <td className="p-3 font-bold text-[#101827]">{a.client?.companyName}</td>
                  <td className="p-3">{a.name}</td>
                  <td className="p-3">{a.auditType.replace(/_/g, ' ')}</td>
                  <td className="p-3"><span className={`px-2 py-0.5 rounded text-[10px] font-bold ${['HIGH', 'CRITICAL'].includes(a.riskLevel) ? 'bg-rose-50 text-rose-700' : 'bg-slate-100'}`}>{a.riskLevel}</span></td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded bg-slate-100 font-semibold text-[10px]">{a.status}</span></td>
                  <td className="p-3 text-right">
                    <Link to={`/professional/audits/${a.id}`} className="px-3 py-1 rounded-lg bg-[#101827] text-white font-bold inline-flex items-center gap-1">
                      Open Engagement <ArrowRight className="w-3 h-3 text-[#12B8A6]" />
                    </Link>
                  </td>
                </tr>
              ))}
              {!audits.length && <tr><td colSpan={7} className="p-10 text-center text-[#64748B]">No engagements match current filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </ProfessionalLayout>
  );
}

export function ProTemplatesPage() {
  const [templates, setTemplates] = useState([]);
  const [name, setName] = useState('');
  const [auditType, setAuditType] = useState('STATUTORY_AUDIT');
  const [stepsText, setStepsText] = useState('Trial Balance & Ledger Verification, Bank Reconciliation Check, GST & TDS Compliance Review');

  const load = () => proApi.get('/templates').then((r) => setTemplates(r.data || []));
  useEffect(() => { load(); }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    const checklistItemsJson = stepsText.split(',').map((s) => s.trim()).filter(Boolean).map((title) => ({ title, category: 'Procedure' }));
    await proApi.post('/templates', { name, auditType, checklistItemsJson });
    setName('');
    load();
  };

  return (
    <ProfessionalLayout title="Audit Checklist Templates" subtitle="Reusable audit checklist procedures applied when launching new client audits.">
      <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-4 mb-5 grid sm:grid-cols-4 gap-3 text-xs">
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Template Name (e.g. Tax Audit 44AB)" className="h-9 px-3 rounded-lg border border-slate-300" />
        <select value={auditType} onChange={(e) => setAuditType(e.target.value)} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
          <option value="STATUTORY_AUDIT">Statutory Audit</option>
          <option value="TAX_AUDIT">Tax Audit</option>
          <option value="GST_AUDIT">GST Audit</option>
          <option value="INTERNAL_AUDIT">Internal Audit</option>
          <option value="OTHER">Custom</option>
        </select>
        <input value={stepsText} onChange={(e) => setStepsText(e.target.value)} placeholder="Comma-separated checklist procedures" className="h-9 px-3 rounded-lg border border-slate-300" />
        <button type="submit" className="h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center justify-center gap-1"><Plus className="w-4 h-4" /> Save Template</button>
      </form>

      <div className="grid md:grid-cols-2 gap-4 text-xs">
        {templates.map((t) => (
          <div key={t.id} className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="font-extrabold text-sm text-[#101827]">{t.name}</div>
            <div className="text-[11px] text-[#12B8A6] font-semibold">{t.auditType} • {Array.isArray(t.checklistItemsJson) ? t.checklistItemsJson.length : 0} steps</div>
            <ul className="mt-2 space-y-1 text-[#64748B] list-disc pl-4">
              {(Array.isArray(t.checklistItemsJson) ? t.checklistItemsJson : []).map((st, idx) => <li key={idx}>{st.title}</li>)}
            </ul>
          </div>
        ))}
      </div>
    </ProfessionalLayout>
  );
}

export function ProFinanceIndexPage() {
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState('');
  useEffect(() => {
    proApi.get('/clients', { params: search ? { search } : {} }).then((r) => setClients(r.data || []));
  }, [search]);
  return (
    <ProfessionalLayout title="Client Financial Management & Bank Reconciliation" subtitle="Select a client workspace to manage ledgers, CSV imports, statements, and bank reconciliation.">
      <div className="mb-4 max-w-md">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter client companies..." className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs" />
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
        {clients.map((c) => (
          <Link key={c.id} to={`/professional/clients/${c.id}`} className="bg-white rounded-2xl border border-slate-200 p-4 hover:border-[#12B8A6] transition block">
            <div className="font-mono text-[10px] font-bold text-[#12B8A6]">{c.clientCode}</div>
            <div className="text-sm font-extrabold text-[#101827] mt-1">{c.companyName}</div>
            <div className="text-[#64748B] mt-1">Open Financials, Ratios &amp; Bank Recon →</div>
          </Link>
        ))}
      </div>
    </ProfessionalLayout>
  );
}

export function ProComplianceIndexPage() {
  const [tasks, setTasks] = useState([]);
  const [clients, setClients] = useState([]);
  const [filters, setFilters] = useState({ search: '', clientId: 'ALL', status: 'ALL', category: 'ALL', dateFrom: '', dateTo: '' });
  const [form, setForm] = useState({ clientId: '', title: '', category: 'GST', dueDate: new Date().toISOString().slice(0, 10) });

  const load = async () => {
    const [tR, cR] = await Promise.all([proApi.get('/compliance-tasks', { params: filters }), proApi.get('/clients')]);
    setTasks(tR.data || []);
    setClients(cR.data || []);
  };
  useEffect(() => { load(); }, [filters]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.clientId) return;
    await proApi.post(`/clients/${form.clientId}/compliance-tasks`, form);
    setForm({ ...form, title: '' });
    load();
  };

  return (
    <ProfessionalLayout title="Tax & Compliance Calendar" subtitle="Track statutory deadlines across GST, TDS, Income Tax & ROC for your clients.">
      <div className="space-y-4">
        <ProFilterBar
          moduleKey="compliance_calendar"
          filters={filters}
          onChange={setFilters}
          onReset={() => setFilters({ search: '', clientId: 'ALL', status: 'ALL', category: 'ALL', dateFrom: '', dateTo: '' })}
          searchPlaceholder="Search compliance tasks..."
          rightActions={<ExportMenu basePath="/compliance-tasks/export" params={filters} filenamePrefix="compliance-calendar" />}
        >
          <select value={filters.clientId} onChange={(e) => setFilters({ ...filters, clientId: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
            <option value="ALL">All Clients</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
          </select>
          <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
            <option value="ALL">All Categories</option>
            {['GST', 'TDS', 'INCOME_TAX', 'ROC', 'AUDIT', 'OTHER'].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
            <option value="ALL">All Statuses</option>
            {['UPCOMING', 'IN_PROGRESS', 'OVERDUE', 'COMPLETED'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <input type="date" value={filters.dateFrom} onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })} className="h-9 px-2.5 rounded-lg border" />
        </ProFilterBar>

        <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-4 grid sm:grid-cols-5 gap-2.5 text-xs">
          <select required value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
            <option value="">Select Client *</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
          </select>
          <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Compliance Task (e.g. GSTR-3B Jan)" className="h-9 px-2.5 rounded-lg border border-slate-300 sm:col-span-2" />
          <input type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300" />
          <button type="submit" className="h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Add Deadline</button>
        </form>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
          <table className="w-full">
            <thead>
              <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
                <th className="p-3">Client</th>
                <th className="p-3">Category</th>
                <th className="p-3">Task</th>
                <th className="p-3">Due Date</th>
                <th className="p-3">Status</th>
                <th className="p-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.id} className="border-b border-slate-100">
                  <td className="p-3 font-bold">{t.client?.companyName}</td>
                  <td className="p-3">{t.category}</td>
                  <td className="p-3">{t.title}</td>
                  <td className="p-3 font-mono">{new Date(t.dueDate).toISOString().slice(0, 10)}</td>
                  <td className="p-3"><span className={`px-2 py-0.5 rounded font-bold text-[10px] ${t.status === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700' : t.status === 'OVERDUE' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>{t.status}</span></td>
                  <td className="p-3">
                    {t.status !== 'COMPLETED' && (
                      <button type="button" onClick={() => proApi.patch(`/compliance-tasks/${t.id}`, { status: 'COMPLETED' }).then(load)} className="px-2.5 py-1 rounded bg-[#101827] text-white font-bold inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-[#12B8A6]" /> Complete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </ProfessionalLayout>
  );
}

export function ProDocumentsIndexPage() {
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState('');
  useEffect(() => {
    proApi.get('/clients', { params: search ? { search } : {} }).then((r) => setClients(r.data || []));
  }, [search]);
  return (
    <ProfessionalLayout title="Encrypted Client Document Vaults" subtitle="Select any authorized client workspace to upload, filter, version, or export ZIP archives.">
      <div className="mb-4 max-w-md">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter client document vaults..." className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs" />
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
        {clients.map((c) => (
          <div key={c.id} className="bg-white rounded-2xl border border-slate-200 p-4 hover:border-[#12B8A6] flex items-center justify-between gap-2">
            <Link to={`/professional/clients/${c.id}`} className="flex-1 min-w-0">
              <div className="font-bold text-sm text-[#101827] truncate">{c.companyName}</div>
              <div className="text-[#64748B] mt-0.5">{c._count?.documents || 0} stored document(s)</div>
            </Link>
            <button type="button" onClick={() => downloadProFile(`/clients/${c.id}/export-zip`, `${c.clientCode}-vault.zip`)} title="Download ZIP Archive" className="p-2 rounded-xl bg-[#101827] text-white shrink-0">
              <FolderLock className="w-4 h-4 text-[#12B8A6]" />
            </button>
          </div>
        ))}
      </div>
    </ProfessionalLayout>
  );
}

export function ProReportsIndexPage() {
  const { hasProPerm } = useProAuth();
  const [reports, setReports] = useState([]);
  const [clients, setClients] = useState([]);
  const [filters, setFilters] = useState({ search: '', clientId: 'ALL', status: 'ALL', reportType: 'ALL', sharedWithClient: 'ALL' });
  const [downloadingKey, setDownloadingKey] = useState('');
  const [downloadErr, setDownloadErr] = useState('');

  useEffect(() => { proApi.get('/clients').then((r) => setClients(r.data || [])).catch(() => {}); }, []);
  const load = () => proApi.get('/reports', { params: filters }).then((r) => setReports(r.data || []));
  useEffect(() => { load(); }, [filters]);

  const handleExportReport = async (r, fmt) => {
    const key = `${r.id}:${fmt}`;
    setDownloadingKey(key);
    setDownloadErr('');
    try {
      await downloadProFile(`/reports/${r.id}/export/${fmt}`, `${r.reportNo}.${fmt}`);
    } catch (e) {
      setDownloadErr(e.message || `Failed to download ${r.reportNo}.${fmt}`);
    } finally {
      setDownloadingKey('');
    }
  };

  return (
    <ProfessionalLayout title="Client Reports & Publication Register" subtitle="Firm-branded Financial Statements, Audit Summaries & Published Client Deliverables.">
      <div className="space-y-4 text-xs">
        {downloadErr && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center justify-between gap-2">
            <span>{downloadErr}</span>
            <button type="button" onClick={() => setDownloadErr('')} className="text-rose-800 font-bold underline">Dismiss</button>
          </div>
        )}
        <ProFilterBar
          moduleKey="workspace_reports"
          filters={filters}
          onChange={setFilters}
          onReset={() => setFilters({ search: '', clientId: 'ALL', status: 'ALL', reportType: 'ALL', sharedWithClient: 'ALL' })}
          searchPlaceholder="Search report # or title..."
          rightActions={<ExportMenu basePath="/reports/export" params={filters} filenamePrefix="reports-register" />}
        >
          <select value={filters.clientId} onChange={(e) => setFilters({ ...filters, clientId: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
            <option value="ALL">All Clients</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
          </select>
          <select value={filters.reportType} onChange={(e) => setFilters({ ...filters, reportType: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
            <option value="ALL">All Report Types</option>
            {['PNL', 'BALANCE_SHEET', 'CASH_FLOW', 'TRIAL_BALANCE', 'AUDIT_SUMMARY', 'AUDIT_PROGRESS', 'WORKING_PAPER_INDEX', 'GST_SUMMARY', 'TDS_SUMMARY'].map((t) => (
              <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
            ))}
          </select>
          <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
            <option value="ALL">All Statuses</option>
            {['DRAFT', 'REVIEWED', 'APPROVED', 'FINALIZED', 'PUBLISHED'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={filters.sharedWithClient} onChange={(e) => setFilters({ ...filters, sharedWithClient: e.target.value })} className="h-9 px-2.5 rounded-lg border bg-white">
            <option value="ALL">All Sharing Modes</option>
            <option value="true">Published to Client Portal</option>
            <option value="false">Internal Only</option>
          </select>
        </ProFilterBar>

        <div className="space-y-3">
          {reports.map((r) => (
            <div key={r.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold text-sm text-[#101827]">{r.title} <span className="font-mono text-xs text-[#64748B]">({r.reportNo})</span></div>
                <div className="text-[#64748B]">{r.client?.companyName} • Status: <strong>{r.status}</strong> {r.sharedWithClient ? '• Published to Portal' : ''}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {hasProPerm('pro.report.publish') && r.status !== 'PUBLISHED' && (
                  <button type="button" onClick={() => proApi.patch(`/reports/${r.id}/status`, { status: 'PUBLISHED', sharedWithClient: true }).then(load)} className="px-3 py-1.5 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">
                    Publish to Client
                  </button>
                )}
                <button type="button" disabled={downloadingKey === `${r.id}:pdf`} onClick={() => handleExportReport(r, 'pdf')} className="px-3 py-1.5 rounded-lg bg-[#101827] text-white font-bold inline-flex items-center gap-1 disabled:opacity-60">
                  <Download className="w-3.5 h-3.5" /> {downloadingKey === `${r.id}:pdf` ? 'PDF...' : 'PDF'}
                </button>
                <button type="button" disabled={downloadingKey === `${r.id}:xlsx`} onClick={() => handleExportReport(r, 'xlsx')} className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold disabled:opacity-60">
                  {downloadingKey === `${r.id}:xlsx` ? 'Excel...' : 'Excel'}
                </button>
                <button type="button" disabled={downloadingKey === `${r.id}:csv`} onClick={() => handleExportReport(r, 'csv')} className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold disabled:opacity-60">
                  {downloadingKey === `${r.id}:csv` ? 'CSV...' : 'CSV'}
                </button>
              </div>
            </div>
          ))}
          {!reports.length && <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-[#64748B]">No reports match current filters.</div>}
        </div>
      </div>
    </ProfessionalLayout>
  );
}

export function ProFeesPage() {
  const [invoices, setInvoices] = useState([]);
  const [clients, setClients] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [form, setForm] = useState({ clientId: '', title: 'Statutory Audit & Retainer Fee', desc: 'Professional Services', amount: '' });

  const load = async () => {
    const [iR, cR] = await Promise.all([
      proApi.get('/fee-invoices', { params: statusFilter !== 'ALL' ? { status: statusFilter } : {} }),
      proApi.get('/clients')
    ]);
    setInvoices(iR.data || []);
    setClients(cR.data || []);
  };
  useEffect(() => { load(); }, [statusFilter]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.clientId || !form.amount) return;
    await proApi.post('/fee-invoices', {
      clientId: form.clientId,
      title: form.title,
      items: [{ description: form.desc, amount: Number(form.amount) }]
    });
    setForm({ ...form, amount: '' });
    load();
  };

  const handleRecordPayment = async (inv) => {
    const bal = Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount));
    if (bal <= 0) return;
    await proApi.post(`/fee-invoices/${inv.id}/payments`, { amount: bal, method: 'BANK_TRANSFER' });
    load();
  };

  return (
    <ProfessionalLayout title="Professional Fee Billing" subtitle="Separate CA firm retainer & audit fee invoices — isolated from Business ERP retail billing.">
      <div className="flex flex-wrap gap-2 mb-4 text-xs">
        {['ALL', 'UNPAID', 'PARTIALLY_PAID', 'PAID'].map((st) => (
          <button key={st} type="button" onClick={() => setStatusFilter(st)} className={`px-3.5 py-1.5 rounded-xl font-bold ${statusFilter === st ? 'bg-[#101827] text-white' : 'bg-white border text-[#64748B]'}`}>
            {st.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-4 mb-5 grid sm:grid-cols-5 gap-2.5 text-xs">
        <select required value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
          <option value="">Select Client *</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
        </select>
        <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Invoice Title" className="h-9 px-2.5 rounded-lg border border-slate-300" />
        <input required value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} placeholder="Service Description" className="h-9 px-2.5 rounded-lg border border-slate-300" />
        <input type="number" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="Fee Amount (+18% GST)" className="h-9 px-2.5 rounded-lg border border-slate-300" />
        <button type="submit" className="h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Issue Fee Invoice</button>
      </form>

      <div className="space-y-3 text-xs">
        {invoices.map((inv) => (
          <div key={inv.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-sm text-[#101827]">{inv.invoiceNo} — {inv.title}</div>
              <div className="text-[#64748B]">{inv.client?.companyName} • Total ₹{Number(inv.totalAmount).toLocaleString('en-IN')} • Paid ₹{Number(inv.paidAmount).toLocaleString('en-IN')} • <strong>{inv.status}</strong></div>
            </div>
            <div className="flex gap-2">
              {inv.status !== 'PAID' && (
                <button type="button" onClick={() => handleRecordPayment(inv)} className="px-3 py-1.5 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">
                  Mark Paid
                </button>
              )}
              <button type="button" onClick={() => downloadProFile(`/fee-invoices/${inv.id}/pdf`, `${inv.invoiceNo}.pdf`)} className="px-3 py-1.5 rounded-lg bg-[#101827] text-white font-bold inline-flex items-center gap-1">
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
            </div>
          </div>
        ))}
      </div>
    </ProfessionalLayout>
  );
}
