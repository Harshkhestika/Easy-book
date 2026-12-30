import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Download, FileCode2, Info, Layers, Plus } from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { saApi } from '../services/superAdminApi.js';

export default function SuperAdminSoftwareInfoPage() {
  const { section: paramSec } = useParams();
  const navigate = useNavigate();
  const section = (paramSec || 'overview').toLowerCase();

  const [info, setInfo] = useState(null);
  const [search, setSearch] = useState('');
  const [showDocModal, setShowDocModal] = useState(false);
  const [docForm, setDocForm] = useState({
    slug: '',
    portalKey: 'PLATFORM',
    category: 'ADMIN_GUIDE',
    title: '',
    summary: '',
    contentMarkdown: ''
  });

  const load = () => {
    saApi.get('/software-info').then((r) => setInfo(r.data));
  };

  useEffect(() => {
    load();
  }, []);

  const updateFeatureStatus = async (feat, status) => {
    await saApi.patch(`/software-info/features/${feat.id}`, { status });
    load();
  };

  const handleSaveDoc = async (e) => {
    e.preventDefault();
    await saApi.post('/software-info/docs', docForm);
    setShowDocModal(false);
    setDocForm({ slug: '', portalKey: 'PLATFORM', category: 'ADMIN_GUIDE', title: '', summary: '', contentMarkdown: '' });
    load();
  };

  const downloadMd = (doc) => {
    const blob = new Blob([`# ${doc.title}\n\n${doc.contentMarkdown}`], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.slug}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const features = (info?.features || []).filter((f) =>
    !search || f.name.toLowerCase().includes(search.toLowerCase()) || f.portalKey.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <SuperAdminLayout
      title="Software Information & Platform Directory"
      subtitle="Platform architecture, portal directory, live feature statuses & internal technical documentation"
      breadcrumb={['Software Information', section]}
      actions={
        <button
          type="button"
          onClick={() => setShowDocModal(true)}
          className="px-3.5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] text-xs font-extrabold inline-flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> Add Documentation
        </button>
      }
    >
      <div className="mb-5 flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200">
        {[
          { key: 'overview', label: 'Platform Overview', icon: Info },
          { key: 'features', label: 'Feature Directory', icon: Layers },
          { key: 'technical', label: 'Technical Info', icon: FileCode2 },
          { key: 'docs', label: 'Documentation', icon: FileCode2 }
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => navigate(`/super-admin/software-info/${t.key}`)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
                section === t.key ? 'bg-[#101827] text-white' : 'text-[#475569] hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {section === 'overview' && (
        <div className="grid md:grid-cols-2 gap-4">
          {(info?.portals || []).map((p) => (
            <div key={p.key} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-sm text-[#101827]">{p.name}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${p.isEnabled ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                  {p.isEnabled ? 'ACTIVE' : 'DISABLED'}
                </span>
              </div>
              <p className="text-[#475569]">{p.description}</p>
              <div className="text-[11px] font-mono text-[#64748B]">Route: {p.routePath} • Login: {p.loginRoute}</div>
            </div>
          ))}
        </div>
      )}

      {section === 'features' && (
        <div className="space-y-4">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search feature name or portal..." className="w-full max-w-md h-10 px-4 rounded-xl border bg-white text-xs" />
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-[10px] uppercase text-[#64748B] border-b">
                <tr>
                  <th className="px-4 py-2.5">Portal</th>
                  <th className="px-4 py-2.5">Feature Name</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Version</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {features.map((f) => (
                  <tr key={f.id}>
                    <td className="px-4 py-2.5 font-bold">{f.portalKey}</td>
                    <td className="px-4 py-2.5"><b>{f.name}</b><div className="text-[11px] text-[#64748B]">{f.description}</div></td>
                    <td className="px-4 py-2.5">{f.category}</td>
                    <td className="px-4 py-2.5 font-mono">v{f.versionAdded}</td>
                    <td className="px-4 py-2.5">
                      <select value={f.status} onChange={(e) => updateFeatureStatus(f, e.target.value)} className="h-8 px-2 rounded-lg border text-[11px] font-bold">
                        {['ACTIVE', 'UNDER_DEVELOPMENT', 'COMING_SOON', 'DISABLED', 'DEPRECATED'].map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'technical' && info?.technical && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 text-xs">
          <h3 className="text-sm font-extrabold text-[#101827]">System &amp; Stack Verification</h3>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border"><div className="text-[10px] font-bold text-[#64748B]">Node.js Runtime</div><div className="text-sm font-extrabold mt-1">{info.technical.nodeVersion}</div></div>
            <div className="p-3.5 rounded-xl bg-slate-50 border"><div className="text-[10px] font-bold text-[#64748B]">Prisma Models</div><div className="text-sm font-extrabold mt-1">{info.technical.prismaModelCount} Database Models</div></div>
            <div className="p-3.5 rounded-xl bg-slate-50 border"><div className="text-[10px] font-bold text-[#64748B]">Storage Driver</div><div className="text-sm font-extrabold mt-1">{info.technical.storageDriver}</div></div>
          </div>
          <div className="grid sm:grid-cols-5 gap-2">
            {Object.entries(info.technical.environmentChecks || {}).map(([k, ok]) => (
              <div key={k} className={`p-3 rounded-xl border font-bold flex items-center gap-1.5 ${ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-slate-50 text-slate-500'}`}>
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{k}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'docs' && (
        <div className="grid md:grid-cols-2 gap-4">
          {(info?.docs || []).map((doc) => (
            <div key={doc.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100">{doc.category} • {doc.portalKey}</span>
                <button type="button" onClick={() => downloadMd(doc)} className="px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1">
                  <Download className="w-3 h-3" /> .MD
                </button>
              </div>
              <h3 className="text-sm font-extrabold text-[#101827]">{doc.title}</h3>
              <p className="text-[#475569]">{doc.summary}</p>
              <pre className="p-3 rounded-xl bg-slate-50 border text-[11px] whitespace-pre-wrap font-sans">{doc.contentMarkdown}</pre>
            </div>
          ))}
        </div>
      )}

      {showDocModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveDoc} className="w-full max-w-lg bg-white rounded-2xl p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold">Add Documentation Guide</h3>
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="Slug (e.g. billing-guide) *" value={docForm.slug} onChange={(e) => setDocForm({ ...docForm, slug: e.target.value })} className="h-10 px-3 rounded-xl border font-mono" />
              <select value={docForm.category} onChange={(e) => setDocForm({ ...docForm, category: e.target.value })} className="h-10 px-3 rounded-xl border">
                {['ADMIN_GUIDE', 'USER_GUIDE', 'API', 'ARCHITECTURE', 'SECURITY', 'RELEASE_NOTES'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <input required placeholder="Title *" value={docForm.title} onChange={(e) => setDocForm({ ...docForm, title: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <input placeholder="Summary" value={docForm.summary} onChange={(e) => setDocForm({ ...docForm, summary: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <textarea required rows={5} placeholder="Markdown content *" value={docForm.contentMarkdown} onChange={(e) => setDocForm({ ...docForm, contentMarkdown: e.target.value })} className="w-full p-3 rounded-xl border font-mono" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowDocModal(false)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Save Doc</button>
            </div>
          </form>
        </div>
      )}
    </SuperAdminLayout>
  );
}
