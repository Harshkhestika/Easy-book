import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileBarChart,
  FilePlus2,
  FolderClock,
  HelpCircle,
  Plus,
  ShieldAlert,
  Upload,
  UserPlus,
  Users
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import ProfessionalLayout from '../../layouts/ProfessionalLayout.jsx';
import { useProAuth } from '../../context/ProAuthContext.jsx';
import { proApi } from '../../services/proApi.js';

const PIE_COLORS = ['#12B8A6', '#101827', '#D6B46A', '#64748B', '#0EA5E9', '#6366F1'];

export default function ProDashboardPage() {
  const { workspace, proUser, hasProPerm } = useProAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    setLoading(true);
    proApi.get('/dashboard')
      .then((r) => setData(r.data))
      .catch((e) => setErr(e.response?.data?.error?.message || 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  const kpis = data?.kpis || {};
  const charts = data?.charts || {};
  const lists = data?.lists || {};

  const kpiCards = [
    { label: 'Total Clients', val: kpis.totalClients ?? 0, sub: `${kpis.activeClients ?? 0} active`, icon: Building2, tone: 'text-[#12B8A6] bg-[#12B8A6]/10' },
    { label: 'Ongoing Audits', val: kpis.ongoingAudits ?? 0, sub: `${kpis.auditCompletionPct ?? 0}% checklist done`, icon: ClipboardCheck, tone: 'text-[#101827] bg-slate-100' },
    { label: 'Completed Audits', val: kpis.completedAudits ?? 0, sub: 'Finalized / Published', icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-50' },
    { label: 'Pending Reviews', val: kpis.pendingReviews ?? 0, sub: `${kpis.openQueries ?? 0} open queries`, icon: HelpCircle, tone: 'text-amber-700 bg-amber-50' },
    { label: 'Pending Documents', val: kpis.pendingDocuments ?? 0, sub: 'Awaiting client upload', icon: FolderClock, tone: 'text-indigo-700 bg-indigo-50' },
    { label: 'Compliance Deadlines', val: kpis.upcomingDeadlinesCount ?? 0, sub: `${kpis.overdueTasksCount ?? 0} overdue`, icon: CalendarClock, tone: 'text-rose-700 bg-rose-50' },
    { label: 'Reports Ready', val: kpis.reportsReadyToPublish ?? 0, sub: 'Approved / Finalized', icon: FileBarChart, tone: 'text-teal-700 bg-teal-50' },
    { label: 'Open Risk Alerts', val: kpis.openRiskAlerts ?? 0, sub: 'Flagged anomalies', icon: ShieldAlert, tone: 'text-orange-700 bg-orange-50' }
  ];

  return (
    <ProfessionalLayout
      title={`Welcome, ${proUser?.fullName || 'Partner'}`}
      subtitle={`${workspace?.firmName || ''} • ${workspace?.workspaceCode || ''} • ${proUser?.roleName || ''}`}
      actions={
        <div className="flex items-center gap-2">
          {hasProPerm('pro.client.create') && (
            <Link
              to="/professional/clients/new"
              className="px-3.5 py-2 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold text-xs inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Add Client
            </Link>
          )}
        </div>
      }
    >
      {workspace?.credentialStatus && workspace.credentialStatus !== 'VERIFIED' && (
        <div className="mb-5 p-3.5 rounded-2xl bg-[#17243A] text-white flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#D6B46A] shrink-0" />
            <span>
              Credential status: <strong className="text-[#D6B46A]">{workspace.credentialStatus}</strong>. Workspaces operate independently for internal audit workflows; statutory verification requires formal document review.
            </span>
          </div>
          <Link to="/professional/settings" className="text-[#12B8A6] font-bold hover:underline">
            Organization Settings →
          </Link>
        </div>
      )}

      {/* Quick Action Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mb-6">
        {hasProPerm('pro.client.create') && (
          <Link to="/professional/clients/new" className="p-3 rounded-xl bg-white border border-slate-200 hover:border-[#12B8A6] flex items-center gap-2.5 text-xs font-bold shadow-sm transition">
            <Plus className="w-4 h-4 text-[#12B8A6]" /> New Client
          </Link>
        )}
        {hasProPerm('pro.employee.manage') && (
          <Link to="/professional/employees" className="p-3 rounded-xl bg-white border border-slate-200 hover:border-[#12B8A6] flex items-center gap-2.5 text-xs font-bold shadow-sm transition">
            <UserPlus className="w-4 h-4 text-[#101827]" /> Add Employee
          </Link>
        )}
        {hasProPerm('pro.audit.view') && (
          <Link to="/professional/audits" className="p-3 rounded-xl bg-white border border-slate-200 hover:border-[#12B8A6] flex items-center gap-2.5 text-xs font-bold shadow-sm transition">
            <ClipboardCheck className="w-4 h-4 text-[#12B8A6]" /> Start / View Audit
          </Link>
        )}
        {hasProPerm('pro.doc.upload') && (
          <Link to="/professional/documents" className="p-3 rounded-xl bg-white border border-slate-200 hover:border-[#12B8A6] flex items-center gap-2.5 text-xs font-bold shadow-sm transition">
            <Upload className="w-4 h-4 text-[#D6B46A]" /> Document Vault
          </Link>
        )}
        {hasProPerm('pro.report.prepare') && (
          <Link to="/professional/reports" className="p-3 rounded-xl bg-white border border-slate-200 hover:border-[#12B8A6] flex items-center gap-2.5 text-xs font-bold shadow-sm transition">
            <FilePlus2 className="w-4 h-4 text-[#12B8A6]" /> Generate Report
          </Link>
        )}
        {hasProPerm('pro.client.view') && (
          <Link to="/professional/clients" className="p-3 rounded-xl bg-white border border-slate-200 hover:border-[#12B8A6] flex items-center gap-2.5 text-xs font-bold shadow-sm transition">
            <Users className="w-4 h-4 text-[#17243A]" /> Client Directory
          </Link>
        )}
      </div>

      {err && <div className="mb-4 p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">{err}</div>}
      {loading && <div className="py-16 text-center text-sm text-[#64748B]">Loading workspace analytics...</div>}

      {!loading && data && (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {kpiCards.map((c) => {
              const Icon = c.icon;
              return (
                <div key={c.label} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm hover:shadow transition">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-xs font-semibold text-[#64748B]">{c.label}</div>
                      <div className="text-2xl font-extrabold text-[#101827] mt-1">{c.val}</div>
                      <div className="text-[11px] text-[#64748B] mt-1">{c.sub}</div>
                    </div>
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${c.tone}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Real Financial & Audit Analytics Charts */}
          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-extrabold text-[#101827]">Monthly Financial Activity (Stored Entries)</h2>
                  <p className="text-[11px] text-[#64748B]">Aggregated strictly from authorized client financial records</p>
                </div>
              </div>
              {charts.monthlyActivity?.length ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={charts.monthlyActivity}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="revenue" name="Revenue" fill="#12B8A6" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="expense" name="Expenses" fill="#17243A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-xs text-[#64748B] bg-[#F7F8FA] rounded-xl">
                  No financial entries posted yet across assigned clients.
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h2 className="text-sm font-extrabold text-[#101827] mb-1">Client Portfolio by Industry</h2>
              <p className="text-[11px] text-[#64748B] mb-4">Distribution across active client companies</p>
              {charts.industryDistribution?.length ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={charts.industryDistribution}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={82}
                        label={({ name, value }) => `${name} (${value})`}
                      >
                        {charts.industryDistribution.map((_, idx) => (
                          <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center text-xs text-[#64748B] bg-[#F7F8FA] rounded-xl">
                  Add your first client to view industry distribution.
                </div>
              )}
            </div>
          </div>

          {/* Client-wise Revenue & FY Comparison + Team Productivity */}
          {(charts.clientRevenueExpense?.length > 0 || charts.employeeProductivity?.length > 0) && (
            <div className="grid lg:grid-cols-12 gap-5">
              {charts.clientRevenueExpense?.length > 0 && (
                <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <h2 className="text-sm font-extrabold text-[#101827] mb-3">Client Revenue vs Expense Overview</h2>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={charts.clientRevenueExpense}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Bar dataKey="revenue" name="Revenue" fill="#12B8A6" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="expense" name="Expenses" fill="#D6B46A" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {charts.employeeProductivity?.length > 0 && (
                <div className={`${charts.clientRevenueExpense?.length ? 'lg:col-span-6' : 'lg:col-span-12'} bg-white rounded-2xl border border-slate-200 p-5 shadow-sm`}>
                  <h2 className="text-sm font-extrabold text-[#101827] mb-3">Team Allocation &amp; Working Paper Output</h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-[#64748B] border-b border-slate-200">
                          <th className="py-2">Employee</th>
                          <th className="py-2">ID</th>
                          <th className="py-2 text-right">Assigned Clients</th>
                          <th className="py-2 text-right">Working Papers</th>
                        </tr>
                      </thead>
                      <tbody>
                        {charts.employeeProductivity.map((emp) => (
                          <tr key={emp.userId} className="border-b border-slate-100">
                            <td className="py-2 font-semibold text-[#101827]">{emp.fullName}</td>
                            <td className="py-2 font-mono text-[11px] text-[#64748B]">{emp.employeeId}</td>
                            <td className="py-2 text-right font-bold">{emp.assignedClients}</td>
                            <td className="py-2 text-right font-bold text-[#12B8A6]">{emp.workingPapersPrepared}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Actionable Work Queues */}
          <div className="grid lg:grid-cols-3 gap-5">
            {/* Recent Clients */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-extrabold text-[#101827]">Authorized Client Workspaces</h2>
                <Link to="/professional/clients" className="text-xs font-bold text-[#12B8A6] hover:underline">All</Link>
              </div>
              <div className="space-y-2">
                {lists.recentClients?.length ? lists.recentClients.map((c) => (
                  <Link
                    key={c.id}
                    to={`/professional/clients/${c.id}`}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-[#F7F8FA] hover:bg-[#12B8A6]/10 border border-slate-100 transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#101827] truncate">{c.companyName}</div>
                      <div className="text-[11px] text-[#64748B]">{c.clientCode} • {c.clientType}</div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </Link>
                )) : (
                  <p className="text-xs text-[#64748B] py-4 text-center">No clients created or assigned yet.</p>
                )}
              </div>
            </div>

            {/* Review Queue & Deadlines */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-extrabold text-[#101827]">Audit Review &amp; Deadlines</h2>
                <Link to="/professional/compliance" className="text-xs font-bold text-[#12B8A6] hover:underline">Calendar</Link>
              </div>
              <div className="space-y-2 text-xs">
                {lists.reviewQueue?.map((e) => (
                  <Link key={e.id} to={`/professional/clients/${e.clientId}`} className="block p-2.5 rounded-xl bg-amber-50/70 border border-amber-200">
                    <div className="font-bold text-[#101827]">{e.name}</div>
                    <div className="text-[11px] text-amber-800">{e.client?.companyName} • {e.status}</div>
                  </Link>
                ))}
                {lists.pendingTasks?.map((t) => (
                  <Link key={t.id} to={`/professional/clients/${t.clientId}`} className="block p-2.5 rounded-xl bg-[#F7F8FA] border border-slate-200">
                    <div className="font-bold text-[#101827]">{t.title}</div>
                    <div className="text-[11px] text-[#64748B]">{t.client?.companyName} • Due {new Date(t.dueDate).toISOString().slice(0, 10)}</div>
                  </Link>
                ))}
                {!lists.reviewQueue?.length && !lists.pendingTasks?.length && (
                  <p className="text-xs text-[#64748B] py-4 text-center">No pending review items or due tasks.</p>
                )}
              </div>
            </div>

            {/* Team Activity */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-extrabold text-[#101827] flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-[#12B8A6]" /> Recent Team Activity
                </h2>
              </div>
              <div className="space-y-2.5 text-xs max-h-72 overflow-y-auto">
                {lists.teamActivity?.length ? lists.teamActivity.map((log) => (
                  <div key={log.id} className="pb-2 border-b border-slate-100 last:border-b-0">
                    <div className="font-semibold text-[#101827]">{log.summary}</div>
                    <div className="text-[10px] text-[#64748B] mt-0.5">
                      {log.actorName} • {new Date(log.createdAt).toLocaleString()}
                    </div>
                  </div>
                )) : (
                  <p className="text-xs text-[#64748B] py-4 text-center">No recorded activity yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </ProfessionalLayout>
  );
}
