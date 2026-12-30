import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Download, Search } from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { PORTAL_META, PortalSwitcherBar } from '../components/SuperAdminPortalTabs.jsx';
import { downloadSaFile, saApi } from '../services/superAdminApi.js';

export default function SuperAdminActivityPage() {
  const { portalKey: paramPortal } = useParams();
  const portalKey = (paramPortal || 'CA_AUDIT').toUpperCase();

  const [logs, setLogs] = useState([]);
  const [range, setRange] = useState('30d');
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');

  const load = () => {
    saApi.get('/activity', { params: { portal: portalKey, range, status, search } })
      .then((r) => setLogs(r.data.logs || []));
  };

  useEffect(() => {
    load();
  }, [portalKey, range, status]);

  const portalLabel = PORTAL_META[portalKey]?.label || portalKey;

  return (
    <SuperAdminLayout
      title={`${portalLabel} — Activity Audit`}
      subtitle="Immutable cross-portal security, operational & admin audit events"
      breadcrumb={['Activity', portalLabel]}
      actions={
        <div className="flex items-center gap-1.5">
          {['csv', 'xlsx', 'pdf'].map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => downloadSaFile(`/activity/export?portal=${portalKey}&format=${fmt}`, `activity-${portalKey.toLowerCase()}.${fmt}`)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-bold hover:bg-slate-50 inline-flex items-center gap-1 uppercase"
            >
              <Download className="w-3 h-3 text-[#12B8A6]" /> {fmt}
            </button>
          ))}
        </div>
      }
    >
      <PortalSwitcherBar basePath="/super-admin/activity" activePortal={portalKey} includeAll />

      <div className="bg-white rounded-2xl border border-slate-200 p-3 mb-4 flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search action or actor..." className="w-full h-8 outline-none" />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 px-2.5 rounded-lg border border-slate-200 font-semibold">
          <option value="ALL">All Statuses</option>
          <option value="SUCCESS">Success</option>
          <option value="DENIED">Denied</option>
          <option value="FAILED">Failed</option>
        </select>
        <select value={range} onChange={(e) => setRange(e.target.value)} className="h-8 px-2.5 rounded-lg border border-slate-200 font-semibold">
          <option value="today">Today</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
          <option value="all">All Time</option>
        </select>
        <button type="button" onClick={load} className="h-8 px-4 rounded-lg bg-[#101827] text-white font-bold">Filter</button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-[10px] uppercase text-[#64748B] border-b">
            <tr>
              <th className="px-4 py-2.5">Timestamp</th>
              <th className="px-4 py-2.5">Portal</th>
              <th className="px-4 py-2.5">Actor</th>
              <th className="px-4 py-2.5">Action</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5">IP Address</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {logs.map((l) => (
              <tr key={l.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-2.5 text-[#64748B]">{new Date(l.createdAt).toLocaleString()}</td>
                <td className="px-4 py-2.5 font-bold">{l.portalKey || 'PLATFORM'}</td>
                <td className="px-4 py-2.5"><b>{l.actorName}</b> <span className="text-[10px] text-[#64748B]">({l.actorType})</span></td>
                <td className="px-4 py-2.5 font-mono">{l.action}</td>
                <td className="px-4 py-2.5">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    l.status === 'SUCCESS' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                  }`}>
                    {l.status}
                  </span>
                </td>
                <td className="px-4 py-2.5 font-mono text-[11px]">{l.ipAddress || '—'}</td>
              </tr>
            ))}
            {logs.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-[#64748B]">No activity logs found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </SuperAdminLayout>
  );
}
