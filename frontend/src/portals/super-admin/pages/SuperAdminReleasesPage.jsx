import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, RefreshCw, RotateCcw, Search, Tag } from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { PORTAL_META } from '../components/SuperAdminPortalTabs.jsx';
import { saApi } from '../services/superAdminApi.js';

const RELEASE_PORTALS = ['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE', 'PLATFORM'];
const CHANGE_TYPES = ['NEW_FEATURE', 'UI_IMPROVEMENT', 'BUG_FIX', 'SECURITY_PATCH', 'PERFORMANCE', 'DB_MIGRATION', 'API_UPDATE', 'CONFIG_UPDATE'];

export default function SuperAdminReleasesPage() {
  const { portalKey: paramPortal } = useParams();
  const navigate = useNavigate();
  const portalKey = (paramPortal || 'CA_AUDIT').toUpperCase();

  const [releases, setReleases] = useState([]);
  const [latestByPortal, setLatestByPortal] = useState({});
  const [changeType, setChangeType] = useState('ALL');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    portalKey,
    version: '2.0.1',
    title: '',
    description: '',
    changeType: 'NEW_FEATURE',
    visibility: 'PUBLIC',
    deploymentStatus: 'DEPLOYED'
  });

  const load = () => {
    saApi.get('/releases', { params: { portal: portalKey, changeType, search } })
      .then((r) => {
        setReleases(r.data.releases || []);
        setLatestByPortal(r.data.latestByPortal || {});
      });
  };

  useEffect(() => {
    setForm((prev) => ({ ...prev, portalKey }));
    load();
  }, [portalKey, changeType]);

  const handlePublish = async (e) => {
    e.preventDefault();
    await saApi.post('/releases', form);
    setShowModal(false);
    setForm({ portalKey, version: '2.0.2', title: '', description: '', changeType: 'NEW_FEATURE', visibility: 'PUBLIC', deploymentStatus: 'DEPLOYED' });
    load();
  };

  const toggleStatus = async (rel, nextStatus) => {
    await saApi.patch(`/releases/${rel.id}`, { deploymentStatus: nextStatus });
    load();
  };

  const currentLatest = latestByPortal[portalKey];

  return (
    <SuperAdminLayout
      title="Software Updates & Version Management"
      subtitle="Verified portal changelogs, release notes, deployment tracking & rollback logs"
      breadcrumb={['Updates & Releases', portalKey]}
      actions={
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="px-3.5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] text-xs font-extrabold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Publish Update Note
        </button>
      }
    >
      {/* Portal Tabs */}
      <div className="mb-4 flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200">
        {RELEASE_PORTALS.map((pk) => (
          <button
            key={pk}
            type="button"
            onClick={() => navigate(`/super-admin/releases/${pk}`)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              portalKey === pk ? 'bg-[#101827] text-white' : 'text-[#475569] hover:bg-slate-100'
            }`}
          >
            {PORTAL_META[pk]?.label || 'Core & Platform'}
          </button>
        ))}
      </div>

      {/* Latest Version Banner */}
      <div className="grid sm:grid-cols-4 gap-3 mb-5">
        <div className="bg-[#101827] text-white rounded-2xl p-4">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Active Version</div>
          <div className="text-xl font-extrabold text-[#12B8A6] mt-1">{currentLatest?.version || '2.0.0'}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[10px] uppercase tracking-wider text-[#64748B]">Release Date</div>
          <div className="text-sm font-extrabold mt-1">
            {currentLatest ? new Date(currentLatest.releaseDate).toLocaleDateString() : '—'}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[10px] uppercase tracking-wider text-[#64748B]">Total Changelogs</div>
          <div className="text-xl font-extrabold mt-1">{releases.length}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[10px] uppercase tracking-wider text-[#64748B]">Deployment Mode</div>
          <div className="text-xs font-bold text-emerald-700 mt-2 flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5" /> Tracked Real DB Log
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 mb-4 flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search updates..." className="w-full h-8 outline-none" />
        </div>
        <select value={changeType} onChange={(e) => setChangeType(e.target.value)} className="h-8 px-2.5 rounded-lg border border-slate-200 font-semibold">
          <option value="ALL">All Update Types</option>
          {CHANGE_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
        </select>
        <button type="button" onClick={load} className="h-8 px-4 rounded-lg bg-[#101827] text-white font-bold">Search</button>
      </div>

      {/* Release Timeline */}
      <div className="space-y-3">
        {releases.map((rel) => (
          <div key={rel.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 flex-1 min-w-[260px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-lg bg-[#101827] text-[#12B8A6] font-mono text-xs font-extrabold">
                  v{rel.version}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold inline-flex items-center gap-1">
                  <Tag className="w-3 h-3" /> {rel.changeType.replace(/_/g, ' ')}
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  rel.deploymentStatus === 'DEPLOYED' ? 'bg-emerald-50 text-emerald-700' :
                  rel.deploymentStatus === 'ROLLED_BACK' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
                }`}>
                  {rel.deploymentStatus}
                </span>
                <span className="text-[11px] text-[#64748B]">{rel.visibility}</span>
              </div>
              <h3 className="text-sm font-extrabold text-[#101827]">{rel.title}</h3>
              <p className="text-xs text-[#475569] leading-relaxed">{rel.description}</p>
              <div className="text-[11px] text-[#64748B]">
                Updated by <b>{rel.updatedByName}</b> • {new Date(rel.releaseDate).toLocaleString()}
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs">
              {rel.deploymentStatus === 'DEPLOYED' && rel.rollbackAvailable && (
                <button
                  type="button"
                  onClick={() => toggleStatus(rel, 'ROLLED_BACK')}
                  className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 font-bold hover:bg-rose-50 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Mark Rolled Back
                </button>
              )}
              {rel.deploymentStatus === 'ROLLED_BACK' && (
                <button
                  type="button"
                  onClick={() => toggleStatus(rel, 'DEPLOYED')}
                  className="px-3 py-1.5 rounded-xl border border-emerald-200 text-emerald-700 font-bold hover:bg-emerald-50"
                >
                  Re-Deploy Log
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handlePublish} className="w-full max-w-lg bg-white rounded-2xl p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold text-[#101827]">Publish Software Release Log</h3>
            <div className="grid grid-cols-2 gap-3">
              <select value={form.portalKey} onChange={(e) => setForm({ ...form, portalKey: e.target.value })} className="h-10 px-3 rounded-xl border">
                {RELEASE_PORTALS.map((pk) => <option key={pk} value={pk}>{pk}</option>)}
              </select>
              <input required placeholder="Version (e.g. 2.1.0)" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} className="h-10 px-3 rounded-xl border" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <select value={form.changeType} onChange={(e) => setForm({ ...form, changeType: e.target.value })} className="h-10 px-3 rounded-xl border">
                {CHANGE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <select value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value })} className="h-10 px-3 rounded-xl border">
                <option value="PUBLIC">Public</option>
                <option value="INTERNAL">Internal Only</option>
              </select>
            </div>
            <input required placeholder="Update Title *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <textarea required rows={4} placeholder="Detailed release notes / migration summary *" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full p-3 rounded-xl border" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Publish Update</button>
            </div>
          </form>
        </div>
      )}
    </SuperAdminLayout>
  );
}
