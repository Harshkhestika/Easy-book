import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, CheckCircle2, Eye, FolderTree, Globe, Layers,
  Plus, Power, Search, Settings, Trash2
} from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { saApi } from '../services/superAdminApi.js';

const fmtBytes = (b) => {
  const n = Number(b || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

export function SuperAdminPortalsPage() {
  const { portalKey } = useParams();
  const navigate = useNavigate();
  const [portals, setPortals] = useState([]);
  const [detail, setDetail] = useState(null);
  const [tab, setTab] = useState('overview');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadList = () => saApi.get('/portals').then((r) => setPortals(r.data.portals || []));
  const loadDetail = (k) => saApi.get(`/portals/${k}`).then((r) => setDetail(r.data));

  useEffect(() => {
    loadList();
    if (portalKey) loadDetail(portalKey);
    else setDetail(null);
  }, [portalKey]);

  const togglePortalField = async (portal, field, nextVal) => {
    if (field === 'isEnabled' && !nextVal) {
      if (!window.confirm(`Temporarily disable "${portal.name}"? Existing users & financial records are NOT deleted.`)) return;
    }
    setErr('');
    try {
      await saApi.patch(`/portals/${portal.key}`, { [field]: nextVal });
      setMsg(`Updated ${portal.name} (${field}).`);
      loadList();
      if (portalKey === portal.key) loadDetail(portal.key);
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Portal update failed');
    }
  };

  if (portalKey && detail) {
    const p = detail.portal;
    return (
      <SuperAdminLayout
        title={p.name}
        subtitle={`Portal Key: ${p.key} • Login: ${p.loginRoute} • Route: ${p.routePath}`}
        breadcrumb={['Platform', 'Portals', p.key]}
        actions={
          <button type="button" onClick={() => navigate('/super-admin/portals')} className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold inline-flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" /> All Portals
          </button>
        }
      >
        {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">{msg}</div>}
        {err && <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">{err}</div>}

        {/* Status Bar & Controls */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'overview', label: 'Overview' },
              { id: 'users', label: `Users (${detail.registeredUsers?.length || 0})` },
              { id: 'businesses', label: `Businesses (${detail.businesses?.length || 0})` },
              { id: 'modules', label: `Modules (${detail.modules?.length || 0})` },
              { id: 'logs', label: `Logs (${detail.recentLogs?.length || 0})` }
            ].map((t) => (
              <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`px-3 py-1.5 rounded-xl font-bold ${tab === t.id ? 'bg-[#101827] text-white' : 'bg-[#F7F8FA] text-[#475569]'}`}>
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => togglePortalField(p, 'showOnHomepage', !p.showOnHomepage)} className={`px-3 py-1.5 rounded-xl border font-bold ${p.showOnHomepage ? 'bg-sky-50 border-sky-200 text-sky-800' : 'bg-white border-slate-200 text-[#64748B]'}`}>
              {p.showOnHomepage ? 'Visible on Homepage' : 'Hidden on Homepage'}
            </button>
            <button type="button" onClick={() => togglePortalField(p, 'allowRegistration', !p.allowRegistration)} className={`px-3 py-1.5 rounded-xl border font-bold ${p.allowRegistration ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-white border-slate-200 text-[#64748B]'}`}>
              {p.allowRegistration ? 'Registration Open' : 'Registration Closed'}
            </button>
            <button type="button" onClick={() => togglePortalField(p, 'isEnabled', !p.isEnabled)} className={`px-3.5 py-1.5 rounded-xl font-extrabold inline-flex items-center gap-1 ${p.isEnabled ? 'bg-rose-600 text-white' : 'bg-[#12B8A6] text-[#101827]'}`}>
              <Power className="w-3.5 h-3.5" /> {p.isEnabled ? 'Disable Portal' : 'Activate Portal'}
            </button>
          </div>
        </div>

        {tab === 'overview' && (
          <div className="grid sm:grid-cols-4 gap-4 text-xs">
            <div className="bg-white p-4 rounded-2xl border border-slate-200"><div className="text-[#64748B] font-bold">Status</div><div className="text-lg font-extrabold mt-1">{p.isEnabled ? 'ACTIVE' : 'DISABLED'}</div></div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200"><div className="text-[#64748B] font-bold">Registered Users</div><div className="text-lg font-extrabold mt-1">{detail.registeredUsers?.length || 0}</div></div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200"><div className="text-[#64748B] font-bold">Registered Businesses</div><div className="text-lg font-extrabold mt-1">{detail.businesses?.length || 0}</div></div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200"><div className="text-[#64748B] font-bold">Portal Storage</div><div className="text-lg font-extrabold mt-1">{fmtBytes(detail.storageBytes)}</div></div>
          </div>
        )}

        {tab === 'users' && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
            <table className="w-full">
              <thead><tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b"><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Type / ID</th><th className="p-3">Status</th></tr></thead>
              <tbody>
                {(detail.registeredUsers || []).map((u) => (
                  <tr key={u.id} className="border-b border-slate-100">
                    <td className="p-3 font-bold">{u.fullName}</td>
                    <td className="p-3">{u.email}</td>
                    <td className="p-3 font-mono">{u.uid || u.employeeId || u.sourcePortal || u.roleKey || u.userType}</td>
                    <td className="p-3"><span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">{u.isActive ? 'ACTIVE' : 'SUSPENDED'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'businesses' && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
            <table className="w-full">
              <thead><tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b"><th className="p-3">Code</th><th className="p-3">Business / Firm Name</th><th className="p-3">Status</th></tr></thead>
              <tbody>
                {(detail.businesses || []).map((b) => (
                  <tr key={b.id} className="border-b border-slate-100">
                    <td className="p-3 font-mono font-bold">{b.companyCode || b.workspaceCode || b.businessCode}</td>
                    <td className="p-3 font-bold">{b.name || b.firmName || b.businessName}</td>
                    <td className="p-3">{b.isActive ? 'ACTIVE' : 'INACTIVE'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'modules' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 text-xs">
            {(detail.modules || []).map((m) => (
              <div key={m.id} className="p-3 rounded-xl bg-[#F7F8FA] flex items-center justify-between">
                <div><span className="font-bold text-[#101827]">{m.name}</span> <span className="text-[#64748B] font-mono">({m.key})</span></div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${m.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{m.isActive ? 'ACTIVE' : 'INACTIVE'}</span>
              </div>
            ))}
          </div>
        )}

        {tab === 'logs' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 text-xs">
            {(detail.recentLogs || []).length === 0 ? <div className="text-[#64748B] py-4 text-center">No recent portal admin logs.</div> : detail.recentLogs.map((l) => (
              <div key={l.id} className="p-2.5 rounded-xl bg-[#F7F8FA] flex justify-between">
                <div><strong>{l.action}</strong> — {l.actorName}</div>
                <div className="text-[#64748B]">{new Date(l.createdAt).toLocaleString()}</div>
              </div>
            ))}
          </div>
        )}
      </SuperAdminLayout>
    );
  }

  return (
    <SuperAdminLayout title="Portal Management" subtitle="Control portal availability, homepage cards, registration policies & storage across all portals" breadcrumb={['Platform', 'Portals']}>
      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">{msg}</div>}
      <div className="grid md:grid-cols-2 gap-5 text-xs">
        {portals.map((p) => (
          <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-[#101827] text-[#12B8A6] font-mono font-bold text-[10px]">{p.key}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${p.isEnabled ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                    {p.isEnabled ? 'ACTIVE' : 'DISABLED'}
                  </span>
                </div>
                <h3 className="text-base font-extrabold text-[#101827] mt-2">{p.name}</h3>
                <p className="text-[#64748B] mt-0.5">{p.description}</p>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 bg-[#F7F8FA] p-3 rounded-xl text-center">
              <div><div className="text-[10px] text-[#64748B]">Users</div><div className="font-extrabold text-sm">{p.stats?.users ?? 0}</div></div>
              <div><div className="text-[10px] text-[#64748B]">Businesses</div><div className="font-extrabold text-sm">{p.stats?.businesses ?? 0}</div></div>
              <div><div className="text-[10px] text-[#64748B]">Modules</div><div className="font-extrabold text-sm">{p.moduleCount ?? 0}</div></div>
              <div><div className="text-[10px] text-[#64748B]">Storage</div><div className="font-extrabold text-sm">{fmtBytes(p.stats?.storageBytes)}</div></div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => togglePortalField(p, 'isEnabled', !p.isEnabled)} className={`px-3 py-1.5 rounded-lg font-bold ${p.isEnabled ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                  {p.isEnabled ? 'Disable' : 'Activate'}
                </button>
                <button type="button" onClick={() => togglePortalField(p, 'showOnHomepage', !p.showOnHomepage)} className="px-3 py-1.5 rounded-lg border border-slate-200 font-bold">
                  {p.showOnHomepage ? 'Hide Card' : 'Show Card'}
                </button>
                <button type="button" onClick={() => togglePortalField(p, 'allowRegistration', !p.allowRegistration)} className="px-3 py-1.5 rounded-lg border border-slate-200 font-bold">
                  {p.allowRegistration ? 'Lock Signup' : 'Open Signup'}
                </button>
              </div>
              <Link to={`/super-admin/portals/${p.key}`} className="px-3.5 py-1.5 rounded-xl bg-[#101827] text-white font-bold inline-flex items-center gap-1">
                <Eye className="w-3.5 h-3.5 text-[#12B8A6]" /> Manage Portal
              </Link>
            </div>
          </div>
        ))}
      </div>
    </SuperAdminLayout>
  );
}

export function SuperAdminModulesPage() {
  const [modules, setModules] = useState([]);
  const [categories, setCategories] = useState([]);
  const [portals, setPortals] = useState([]);
  const [portalFilter, setPortalFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [newMod, setNewMod] = useState({ portalKey: 'BILLNITI', categoryId: '', name: '', description: '', routePath: '', displayOrder: 10 });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = () => {
    Promise.all([
      saApi.get('/modules', { params: { portalKey: portalFilter, search } }),
      saApi.get('/categories'),
      saApi.get('/portals')
    ]).then(([m, c, p]) => {
      setModules(m.data.modules || []);
      setCategories(c.data.categories || []);
      setPortals(p.data.portals || []);
    });
  };

  useEffect(() => { load(); }, [portalFilter, search]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await saApi.post('/modules', newMod);
      setMsg(`Module "${newMod.name}" added.`);
      setNewMod({ ...newMod, name: '', description: '', routePath: '' });
      load();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Could not create module');
    }
  };

  const toggleActive = async (mod) => {
    await saApi.patch(`/modules/${mod.id}`, { isActive: !mod.isActive });
    load();
  };

  const deleteMod = async (mod) => {
    if (!window.confirm(`Delete module "${mod.name}" (${mod.key})? Deactivating is safer if routes depend on it.`)) return;
    setErr('');
    try {
      await saApi.delete(`/modules/${mod.id}`);
      load();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Delete failed');
    }
  };

  return (
    <SuperAdminLayout title="Modules Hierarchy Manager" subtitle="Organize modules, categories, visibility, routes & allowed roles across every portal" breadcrumb={['Platform', 'Modules']}>
      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">{msg}</div>}
      {err && <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">{err}</div>}

      <div className="grid lg:grid-cols-12 gap-6 text-xs items-start">
        {/* Left: Hierarchy Viewer & Controls */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-2.5" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search modules or keys..." className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300" />
            </div>
            <select value={portalFilter} onChange={(e) => setPortalFilter(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-300 bg-white font-bold">
              <option value="ALL">All Portals</option>
              {portals.map((p) => <option key={p.key} value={p.key}>{p.key}</option>)}
            </select>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
                  <th className="p-3">Portal / Category</th>
                  <th className="p-3">Module Name &amp; Route</th>
                  <th className="p-3">Allowed Roles</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {modules.map((m) => (
                  <tr key={m.id} className="border-b border-slate-100 hover:bg-[#F7F8FA]">
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded bg-[#101827] text-white font-mono text-[10px] font-bold">{m.portalKey}</span>
                      <div className="text-[11px] text-[#64748B] mt-0.5">{m.category?.name || 'Uncategorized'}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-[#101827]">{m.name}</div>
                      <div className="text-[10px] font-mono text-[#64748B]">{m.key} {m.routePath ? `• ${m.routePath}` : ''}</div>
                    </td>
                    <td className="p-3 text-[11px] text-[#475569]">{Array.isArray(m.allowedRolesJson) ? m.allowedRolesJson.join(', ') : '*'}</td>
                    <td className="p-3">
                      <button type="button" onClick={() => toggleActive(m)} className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${m.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                        {m.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </button>
                    </td>
                    <td className="p-3 text-right">
                      <button type="button" onClick={() => deleteMod(m)} className="p-1.5 rounded-lg border border-rose-200 text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Add Module */}
        <form onSubmit={handleCreate} className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="font-extrabold text-sm flex items-center gap-1.5"><Plus className="w-4 h-4 text-[#12B8A6]" /> Add Module / Submodule</div>
          <select value={newMod.portalKey} onChange={(e) => setNewMod({ ...newMod, portalKey: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
            {portals.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
          </select>
          <select value={newMod.categoryId} onChange={(e) => setNewMod({ ...newMod, categoryId: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
            <option value="">Select Category (Optional)</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input required value={newMod.name} onChange={(e) => setNewMod({ ...newMod, name: e.target.value })} placeholder="Module Display Name *" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
          <input value={newMod.routePath} onChange={(e) => setNewMod({ ...newMod, routePath: e.target.value })} placeholder="Route Path (e.g. /quick-billing/challans)" className="w-full h-9 px-3 rounded-xl border border-slate-300 font-mono" />
          <textarea rows={2} value={newMod.description} onChange={(e) => setNewMod({ ...newMod, description: e.target.value })} placeholder="Short description" className="w-full p-2.5 rounded-xl border border-slate-300" />
          <button type="submit" className="w-full h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Add Module</button>
        </form>
      </div>
    </SuperAdminLayout>
  );
}

export function SuperAdminCategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState({ name: '', description: '', displayOrder: 10 });
  const [err, setErr] = useState('');

  const load = () => saApi.get('/categories').then((r) => setCategories(r.data.categories || []));
  useEffect(() => { load(); }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await saApi.post('/categories', form);
      setForm({ name: '', description: '', displayOrder: 10 });
      load();
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Could not create category');
    }
  };

  return (
    <SuperAdminLayout title="Category Management" subtitle="Top-level organizational groups for platform modules" breadcrumb={['Platform', 'Categories']}>
      {err && <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">{err}</div>}
      <div className="grid lg:grid-cols-12 gap-6 text-xs items-start">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full">
            <thead><tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b"><th className="p-3">Order</th><th className="p-3">Category</th><th className="p-3">Key</th><th className="p-3">Modules</th><th className="p-3 text-right">Actions</th></tr></thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id} className="border-b border-slate-100">
                  <td className="p-3 font-bold">{c.displayOrder}</td>
                  <td className="p-3"><div className="font-bold text-[#101827]">{c.name}</div><div className="text-[11px] text-[#64748B]">{c.description}</div></td>
                  <td className="p-3 font-mono">{c.key}</td>
                  <td className="p-3 font-bold">{c._count?.modules ?? 0}</td>
                  <td className="p-3 text-right">
                    <button type="button" onClick={async () => {
                      setErr('');
                      try { await saApi.delete(`/categories/${c.id}`); load(); }
                      catch (e2) { setErr(e2.response?.data?.error?.message || 'Cannot delete'); }
                    }} className="p-1.5 rounded-lg border border-rose-200 text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleCreate} className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="font-extrabold text-sm flex items-center gap-1.5"><FolderTree className="w-4 h-4 text-[#12B8A6]" /> Create Category</div>
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Category Name *" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
          <input type="number" value={form.displayOrder} onChange={(e) => setForm({ ...form, displayOrder: Number(e.target.value) })} placeholder="Display Order" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
          <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Description" className="w-full p-2.5 rounded-xl border border-slate-300" />
          <button type="submit" className="w-full h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Save Category</button>
        </form>
      </div>
    </SuperAdminLayout>
  );
}

export function SuperAdminHomepagePage() {
  const [portals, setPortals] = useState([]);
  const [homepage, setHomepage] = useState({ heroTitle: '', heroSubtitle: '' });
  const [maintenance, setMaintenance] = useState({ maintenanceMode: false, bannerMessage: '' });
  const [msg, setMsg] = useState('');

  const load = () => {
    Promise.all([saApi.get('/portals'), saApi.get('/settings')]).then(([p, s]) => {
      setPortals((p.data.portals || []).filter((x) => x.key !== 'PUBLIC_WEBSITE'));
      if (s.data.settings?.homepage) setHomepage(s.data.settings.homepage);
      if (s.data.settings?.maintenance) setMaintenance(s.data.settings.maintenance);
    });
  };
  useEffect(() => { load(); }, []);

  const saveHomepage = async (e) => {
    e.preventDefault();
    await saApi.patch('/settings', { homepage, maintenance });
    setMsg('Homepage configuration & maintenance settings saved to PostgreSQL.');
  };

  const saveCard = async (p) => {
    await saApi.patch(`/portals/${p.key}`, {
      name: p.name,
      description: p.description,
      showOnHomepage: p.showOnHomepage,
      displayOrder: Number(p.displayOrder || 1),
      routePath: p.routePath
    });
    setMsg(`Updated homepage portal card "${p.name}".`);
    load();
  };

  return (
    <SuperAdminLayout title="Homepage Management" subtitle="Configure public portal showcase cards, hero copy & maintenance notice live in PostgreSQL" breadcrumb={['Platform', 'Homepage']}>
      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">{msg}</div>}
      <div className="grid lg:grid-cols-12 gap-6 text-xs items-start">
        <form onSubmit={saveHomepage} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="font-extrabold text-sm flex items-center gap-1.5"><Globe className="w-4 h-4 text-[#12B8A6]" /> Hero &amp; Maintenance Settings</div>
          <div>
            <label className="block font-bold mb-1">Hero Headline</label>
            <input value={homepage.heroTitle || ''} onChange={(e) => setHomepage({ ...homepage, heroTitle: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
          </div>
          <div>
            <label className="block font-bold mb-1">Hero Subtitle</label>
            <textarea rows={3} value={homepage.heroSubtitle || ''} onChange={(e) => setHomepage({ ...homepage, heroSubtitle: e.target.value })} className="w-full p-2.5 rounded-xl border border-slate-300" />
          </div>
          <label className="flex items-center gap-2 font-bold text-rose-700 pt-2">
            <input type="checkbox" checked={Boolean(maintenance.maintenanceMode)} onChange={(e) => setMaintenance({ ...maintenance, maintenanceMode: e.target.checked })} />
            Show Public Maintenance Notice Banner
          </label>
          <input value={maintenance.bannerMessage || ''} onChange={(e) => setMaintenance({ ...maintenance, bannerMessage: e.target.value })} placeholder="Scheduled maintenance notice..." className="w-full h-9 px-3 rounded-xl border border-slate-300" />
          <button type="submit" className="w-full h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold inline-flex items-center justify-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> Save Homepage Copy
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          {portals.map((p, idx) => (
            <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-[11px] text-[#0F766E]">{p.key}</span>
                <label className="inline-flex items-center gap-1.5 font-bold">
                  <input type="checkbox" checked={p.showOnHomepage} onChange={(e) => setPortals((prev) => prev.map((x, i) => (i === idx ? { ...x, showOnHomepage: e.target.checked } : x)))} />
                  Visible on Homepage
                </label>
              </div>
              <div className="grid sm:grid-cols-3 gap-2">
                <input value={p.name} onChange={(e) => setPortals((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))} className="sm:col-span-2 h-8 px-2.5 rounded-lg border border-slate-300 font-bold" />
                <input type="number" value={p.displayOrder} onChange={(e) => setPortals((prev) => prev.map((x, i) => (i === idx ? { ...x, displayOrder: e.target.value } : x)))} className="h-8 px-2.5 rounded-lg border border-slate-300" title="Order" />
              </div>
              <input value={p.description || ''} onChange={(e) => setPortals((prev) => prev.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))} className="w-full h-8 px-2.5 rounded-lg border border-slate-300" />
              <div className="flex justify-end">
                <button type="button" onClick={() => saveCard(p)} className="px-3.5 py-1.5 rounded-lg bg-[#101827] text-white font-bold">Update Card</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </SuperAdminLayout>
  );
}
