import React, { useEffect, useState } from 'react';
import { Activity, KeyRound, Search, ShieldCheck } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

const TABS = [
  { id: 'AUDIT', label: 'Immutable Audit Logs', icon: ShieldCheck },
  { id: 'ACTIVITY', label: 'Operational Activity', icon: Activity },
  { id: 'LOGINS', label: 'Login Security History', icon: KeyRound }
];

export default function ActivityMonitoringPage() {
  const { branches } = useAuth();
  const [tab, setTab] = useState('AUDIT');
  const [branchId, setBranchId] = useState('ALL');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [data, setData] = useState({
    auditLogs: [],
    activityLogs: [],
    loginHistory: [],
    modules: []
  });

  const loadLogs = async (q = search) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/monitoring/audit-logs', {
        params: { branchId, module: moduleFilter, search: q }
      });
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load monitoring logs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, [branchId, moduleFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <OwnerLayout searchQuery={search} onSearchChange={setSearch}>
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          badge="Security & Compliance"
          title="Activity Monitoring & Security Audit Trail"
          subtitle="Track every financial mutation, inventory adjustment, user role change, and login attempt by UID and IP."
          actions={
            <>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="erp-input w-auto"
              >
                <option value="ALL">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.branchCode})</option>
                ))}
              </select>
              <select
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
                className="erp-input w-auto"
              >
                <option value="ALL">All Modules</option>
                {data.modules.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </>
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="erp-card flex gap-2 p-1.5">
            {TABS.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                    tab === t.id ? 'bg-[#101827] text-white' : 'text-[#64748B]'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${tab === t.id ? 'text-[#12B8A6]' : ''}`} /> {t.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={(e) => { e.preventDefault(); loadLogs(search); }} className="flex gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search UID or action..."
                className="erp-input pl-9 w-56"
              />
            </div>
            <button type="submit" className="erp-btn-navy">Search</button>
          </form>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}

        {loading ? (
          <div className="h-56 rounded-2xl bg-white border animate-pulse" />
        ) : (
          <>
            {tab === 'AUDIT' && (
              data.auditLogs.length === 0 ? (
                <EmptyState icon={<ShieldCheck className="w-6 h-6" />} title="No Audit Records Found" description="Actions across branches, inventory, billing, and accounting appear here." />
              ) : (
                <div className="erp-card overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-[#64748B] border-b">
                      <tr>
                        <th className="erp-th">Timestamp</th>
                        <th className="erp-th">Actor UID</th>
                        <th className="erp-th">Module &amp; Action</th>
                        <th className="erp-th">Branch</th>
                        <th className="erp-th">Details</th>
                        <th className="erp-th">IP Address</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.auditLogs.map((log) => (
                        <tr key={log.id} className="align-top">
                          <td className="p-3 whitespace-nowrap text-slate-500">{new Date(log.createdAt).toLocaleString('en-IN')}</td>
                          <td className="p-3">
                            <p className="font-mono font-semibold text-[#12B8A6]">{log.userUid}</p>
                            <p className="text-[10px] text-slate-400">{log.userRole}</p>
                          </td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-semibold mr-1.5">{log.module}</span>
                            <span className="font-semibold">{log.action}</span>
                          </td>
                          <td className="p-3">{log.branch?.name || 'Company'}</td>
                          <td className="p-3 max-w-xs">
                            <code className="text-[10px] text-slate-600 break-all">
                              {log.newValue ? JSON.stringify(log.newValue) : '—'}
                            </code>
                          </td>
                          <td className="p-3 font-mono text-[11px] text-slate-500">{log.ipAddress || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {tab === 'ACTIVITY' && (
              data.activityLogs.length === 0 ? (
                <EmptyState icon={<Activity className="w-6 h-6" />} title="No Activity Feed Entries" description="Operational activity log entries appear here as staff work across branches." />
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                      <tr>
                        <th className="p-3 text-left">Timestamp</th>
                        <th className="p-3 text-left">UID</th>
                        <th className="p-3 text-left">Module</th>
                        <th className="p-3 text-left">Branch</th>
                        <th className="p-3 text-left">Description</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.activityLogs.map((a) => (
                        <tr key={a.id}>
                          <td className="p-3 text-slate-500">{new Date(a.createdAt).toLocaleString('en-IN')}</td>
                          <td className="p-3 font-mono font-semibold text-[#12B8A6]">{a.userUid}</td>
                          <td className="p-3 font-semibold">{a.module}</td>
                          <td className="p-3">{a.branch?.name || 'Company'}</td>
                          <td className="p-3">{a.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {tab === 'LOGINS' && (
              data.loginHistory.length === 0 ? (
                <EmptyState icon={<KeyRound className="w-6 h-6" />} title="No Login History Yet" description="Owner and employee authentication attempts appear here." />
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F8FA] text-slate-500 border-b">
                      <tr>
                        <th className="p-3 text-left">Timestamp</th>
                        <th className="p-3 text-left">User / UID</th>
                        <th className="p-3 text-left">Identifier</th>
                        <th className="p-3 text-center">Outcome</th>
                        <th className="p-3 text-left">IP Address</th>
                        <th className="p-3 text-left">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.loginHistory.map((lh) => (
                        <tr key={lh.id}>
                          <td className="p-3 text-slate-500">{new Date(lh.createdAt).toLocaleString('en-IN')}</td>
                          <td className="p-3">
                            <p className="font-semibold">{lh.user?.fullName || '—'}</p>
                            <p className="text-[11px] font-mono text-[#12B8A6]">{lh.user?.uid}</p>
                          </td>
                          <td className="p-3 font-mono">{lh.identifier}</td>
                          <td className="p-3 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${lh.success ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                              {lh.success ? 'SUCCESS' : 'FAILED'}
                            </span>
                          </td>
                          <td className="p-3 font-mono text-[11px]">{lh.ipAddress || '—'}</td>
                          <td className="p-3 text-slate-500">{lh.reason || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </>
        )}
      </div>
    </OwnerLayout>
  );
}
