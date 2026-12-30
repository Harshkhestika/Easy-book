import React, { useEffect, useState } from 'react';
import {
  Archive, ArchiveRestore, CheckCircle2, CloudCog, Download, Eye,
  FileCode2, FileText, Folder, FolderPlus, HardDrive, HeartPulse,
  RefreshCw, Search, Shield, Trash2, Upload, X
} from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { downloadSaFile, fetchSaPreviewBlobUrl, saApi } from '../services/superAdminApi.js';
import { useSuperAdminAuth } from '../context/SuperAdminAuthContext.jsx';

const fmtBytes = (b) => {
  const n = Number(b || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

function SourceTreeBranch({ node, depth = 0 }) {
  const [open, setOpen] = useState(depth < 1);
  if (node.type === 'file') {
    return (
      <div className="flex items-center justify-between py-1 px-2 text-[11px] text-[#475569] hover:bg-[#F7F8FA] rounded">
        <span className="flex items-center gap-1.5 font-mono truncate"><FileCode2 className="w-3.5 h-3.5 text-[#64748B]" /> {node.name}</span>
        <span className="text-[10px] text-[#94A3B8]">{fmtBytes(node.size)}</span>
      </div>
    );
  }
  return (
    <div className="space-y-0.5">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center gap-1.5 py-1 px-2 text-xs font-bold text-[#101827] hover:bg-[#F7F8FA] rounded text-left">
        <Folder className="w-3.5 h-3.5 text-[#12B8A6]" />
        <span>{node.name}</span>
        <span className="text-[10px] text-[#94A3B8] ml-auto">{open ? '−' : '+'}</span>
      </button>
      {open && node.children?.length > 0 && (
        <div className="pl-4 border-l border-slate-200 ml-3">
          {node.children.map((ch) => <SourceTreeBranch key={ch.path} node={ch} depth={depth + 1} />)}
        </div>
      )}
    </div>
  );
}

export function SuperAdminFileManagerPage({ defaultTab = 'uploaded' }) {
  const [viewMode, setViewMode] = useState(defaultTab);
  const [data, setData] = useState({ folders: [], files: [], total: 0 });
  const [sourceTree, setSourceTree] = useState([]);
  const [filters, setFilters] = useState({ portal: 'ALL', category: 'ALL', status: 'ACTIVE', folderId: 'ALL', search: '' });
  const [newFolderName, setNewFolderName] = useState('');
  const [previewItem, setPreviewItem] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadFiles = () => saApi.get('/files/overview', { params: filters }).then((r) => setData(r.data));

  useEffect(() => { loadFiles(); }, [filters]);
  useEffect(() => {
    saApi.get('/files/source-tree').then((r) => setSourceTree(r.data.sections || [])).catch(() => {});
  }, []);

  const handleUploadFiles = async (fileList) => {
    const arr = Array.from(fileList || []);
    if (!arr.length) return;
    setErr('');
    const fd = new FormData();
    arr.forEach((f) => fd.append('files', f));
    fd.append('portalKey', filters.portal === 'ALL' ? 'PLATFORM' : filters.portal);
    fd.append('category', filters.category === 'ALL' ? 'OTHER' : filters.category);
    if (filters.folderId !== 'ALL') fd.append('folderId', filters.folderId);
    try {
      const { data: res } = await saApi.post('/files/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setMsg(`Uploaded ${res.uploadedCount} file(s) securely.`);
      loadFiles();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Upload failed');
    }
  };

  const createFolder = async (e) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    await saApi.post('/files/folders', { name: newFolderName, parentId: filters.folderId !== 'ALL' ? filters.folderId : null });
    setNewFolderName('');
    loadFiles();
  };

  const openPreview = async (f) => {
    try {
      const u = await fetchSaPreviewBlobUrl(`/files/${f.source}/${f.id}/download?inline=true`);
      setPreviewItem(f);
      setPreviewUrl(u);
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Preview failed');
    }
  };

  return (
    <SuperAdminLayout
      title={defaultTab === 'docs' ? 'Uploaded Documents Center' : 'Unified File & Folder Manager'}
      subtitle="Clear separation between real uploaded vault files across all portals and read-only project source tree"
      breadcrumb={['Files', defaultTab === 'docs' ? 'Documents' : 'File Manager']}
      actions={
        <div className="flex gap-1.5 text-xs">
          <button type="button" onClick={() => setViewMode('uploaded')} className={`px-3 py-1.5 rounded-xl font-bold ${viewMode === 'uploaded' ? 'bg-[#101827] text-white' : 'bg-white border border-slate-200'}`}>
            Uploaded Files &amp; Folders
          </button>
          <button type="button" onClick={() => setViewMode('source')} className={`px-3 py-1.5 rounded-xl font-bold ${viewMode === 'source' ? 'bg-[#101827] text-white' : 'bg-white border border-slate-200'}`}>
            Source Architecture (Read-Only)
          </button>
        </div>
      }
    >
      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">{msg}</div>}
      {err && <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">{err}</div>}

      {viewMode === 'source' ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
          <div className="font-extrabold text-sm text-[#101827]">Project Source Files (Read-Only Inspection)</div>
          <div className="text-[#64748B]">Real codebase files organized into frontend, backend, shared, and docs — never mixed with database-stored user uploads.</div>
          <div className="grid md:grid-cols-2 gap-4 pt-2">
            {sourceTree.map((sec) => (
              <div key={sec.path} className="p-3 rounded-xl border border-slate-200 bg-[#F7F8FA]/50">
                <SourceTreeBranch node={sec} depth={0} />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 text-xs items-start">
          {/* Folder Tree + Create Folder */}
          <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="font-extrabold text-sm text-[#101827]">Folder Hierarchy</div>
            <button type="button" onClick={() => setFilters({ ...filters, folderId: 'ALL' })} className={`w-full text-left px-2.5 py-1.5 rounded-lg font-bold ${filters.folderId === 'ALL' ? 'bg-[#101827] text-white' : 'hover:bg-[#F7F8FA]'}`}>
              All Folders ({data.total})
            </button>
            <div className="space-y-1 max-h-72 overflow-y-auto">
              {data.folders.map((fld) => (
                <button key={fld.id} type="button" onClick={() => setFilters({ ...filters, folderId: fld.id })} className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 ${filters.folderId === fld.id ? 'bg-[#12B8A6]/20 text-[#0F766E] font-bold' : 'hover:bg-[#F7F8FA]'}`}>
                  <Folder className="w-3.5 h-3.5 text-[#12B8A6] shrink-0" />
                  <span className="truncate">{fld.name}</span>
                </button>
              ))}
            </div>
            <form onSubmit={createFolder} className="pt-2 border-t border-slate-100 flex gap-1.5">
              <input value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} placeholder="New folder name..." className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300" />
              <button type="submit" title="Create Folder" className="px-2.5 h-8 rounded-lg bg-[#12B8A6] text-[#101827] font-bold"><FolderPlus className="w-3.5 h-3.5" /></button>
            </form>
          </div>

          {/* Drag-Drop Upload + File Table */}
          <div className="lg:col-span-9 space-y-4">
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); handleUploadFiles(e.dataTransfer.files); }}
              className="block bg-white rounded-2xl border-2 border-dashed border-[#12B8A6]/50 hover:border-[#12B8A6] p-6 text-center cursor-pointer transition"
            >
              <Upload className="w-6 h-6 text-[#12B8A6] mx-auto mb-1.5" />
              <div className="font-extrabold text-[#101827]">Drag &amp; Drop Multi-File Upload, or Click to Browse</div>
              <div className="text-[11px] text-[#64748B]">Supports PDF, DOCX, XLSX, CSV, PNG, JPG, WEBP (up to 15 MB per file)</div>
              <input type="file" multiple className="hidden" onChange={(e) => handleUploadFiles(e.target.files)} />
            </label>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 grid sm:grid-cols-4 gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-2.5" />
                <input value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} placeholder="Search filename..." className="w-full h-9 pl-8 pr-2.5 rounded-xl border border-slate-300" />
              </div>
              <select value={filters.portal} onChange={(e) => setFilters({ ...filters, portal: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
                <option value="ALL">All Portals</option>
                <option value="PLATFORM">Platform Vault</option>
                <option value="BILLNITI">BillNiti Quick Billing</option>
                <option value="CA_AUDIT">CA Audit Portal</option>
              </select>
              <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
                <option value="ALL">All Categories</option>
                <option value="INVOICE_PDF">Invoice PDFs</option>
                <option value="AUDIT_DOC">Audit Docs</option>
                <option value="LOGO">Logos</option>
                <option value="SIGNATURE">Signatures</option>
                <option value="OTHER">Attachments</option>
              </select>
              <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
                <option value="ACTIVE">Active Files</option>
                <option value="ARCHIVED">Archived Files</option>
                <option value="ALL">All Statuses</option>
              </select>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
              <table className="w-full">
                <thead><tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b"><th className="p-3">File Name</th><th className="p-3">Portal &amp; Business</th><th className="p-3">Folder</th><th className="p-3 text-right">Size</th><th className="p-3">Uploaded</th><th className="p-3 text-right">Actions</th></tr></thead>
                <tbody>
                  {data.files.length === 0 ? (
                    <tr><td colSpan={6} className="p-8 text-center text-[#64748B]">No files found matching your criteria.</td></tr>
                  ) : (
                    data.files.map((f) => (
                      <tr key={`${f.source}-${f.id}`} className="border-b border-slate-100 hover:bg-[#F7F8FA]">
                        <td className="p-3"><div className="font-bold text-[#101827]">{f.fileName}</div><div className="text-[10px] text-[#64748B]">{f.mimeType}</div></td>
                        <td className="p-3"><span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10px] font-bold">{f.portalKey}</span><div className="text-[11px] text-[#64748B] mt-0.5">{f.businessName}</div></td>
                        <td className="p-3 text-[#475569]">{f.folderName}</td>
                        <td className="p-3 text-right font-mono font-bold">{fmtBytes(f.fileSize)}</td>
                        <td className="p-3 text-[#64748B]">{new Date(f.createdAt).toLocaleDateString()}</td>
                        <td className="p-3 text-right">
                          <div className="flex justify-end gap-1">
                            <button type="button" onClick={() => openPreview(f)} title="Preview" className="p-1.5 rounded-lg border border-slate-200"><Eye className="w-3.5 h-3.5" /></button>
                            <button type="button" onClick={() => downloadSaFile(`/files/${f.source}/${f.id}/download`, f.fileName)} title="Download" className="p-1.5 rounded-lg bg-[#101827] text-white"><Download className="w-3.5 h-3.5 text-[#12B8A6]" /></button>
                            {f.canDeleteOrMove && f.status === 'ACTIVE' && (
                              <button type="button" onClick={async () => { await saApi.post(`/files/${f.id}/archive`); loadFiles(); }} title="Archive" className="p-1.5 rounded-lg border border-amber-200 text-amber-700"><Archive className="w-3.5 h-3.5" /></button>
                            )}
                            {f.canDeleteOrMove && f.status === 'ARCHIVED' && (
                              <button type="button" onClick={async () => { await saApi.post(`/files/${f.id}/restore`); loadFiles(); }} title="Restore" className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700"><ArchiveRestore className="w-3.5 h-3.5" /></button>
                            )}
                            {f.canDeleteOrMove && (
                              <button type="button" onClick={async () => { if (window.confirm(`Delete ${f.fileName}?`)) { await saApi.delete(`/files/${f.id}`); loadFiles(); } }} title="Delete" className="p-1.5 rounded-lg border border-rose-200 text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {previewItem && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-4 space-y-3">
            <div className="flex justify-between items-center border-b pb-2">
              <div className="font-extrabold text-sm">{previewItem.fileName}</div>
              <button type="button" onClick={() => { URL.revokeObjectURL(previewUrl); setPreviewItem(null); }}><X className="w-4 h-4" /></button>
            </div>
            {previewItem.mimeType?.startsWith('image/') ? (
              <img src={previewUrl} alt={previewItem.fileName} className="max-h-[75vh] mx-auto object-contain" />
            ) : (
              <iframe title={previewItem.fileName} src={previewUrl} className="w-full h-[75vh] rounded-xl border" />
            )}
          </div>
        </div>
      )}
    </SuperAdminLayout>
  );
}

export function SuperAdminStoragePage() {
  const [st, setSt] = useState({ totalUsedBytes: 0, byPortal: [], byCategory: {} });
  useEffect(() => { saApi.get('/storage').then((r) => setSt(r.data)); }, []);

  return (
    <SuperAdminLayout title="Storage Management" subtitle="Real filesystem disk usage across every portal & file category" breadcrumb={['Files', 'Storage']}>
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6 text-xs">
        <div className="bg-[#101827] text-white p-4 rounded-2xl"><div className="text-slate-300 font-bold">Total Storage Used</div><div className="text-2xl font-extrabold text-[#12B8A6] mt-1">{fmtBytes(st.totalUsedBytes)}</div></div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200"><div className="text-[#64748B] font-bold">PDF Storage</div><div className="text-xl font-extrabold mt-1">{fmtBytes(st.byCategory.pdfBytes)}</div></div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200"><div className="text-[#64748B] font-bold">Document Vaults</div><div className="text-xl font-extrabold mt-1">{fmtBytes(st.byCategory.documentBytes)}</div></div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200"><div className="text-[#64748B] font-bold">Logos &amp; Signatures</div><div className="text-xl font-extrabold mt-1">{fmtBytes(st.byCategory.imageBytes)}</div></div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200"><div className="text-[#64748B] font-bold">Backups Used</div><div className="text-xl font-extrabold mt-1">{fmtBytes(st.byCategory.backupBytes)}</div></div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 text-xs">
        <div className="font-extrabold text-sm mb-3 flex items-center gap-2"><HardDrive className="w-4 h-4 text-[#12B8A6]" /> Storage Distribution by Portal</div>
        <div className="space-y-3">
          {st.byPortal.map((p) => (
            <div key={p.portal} className="p-3 rounded-xl bg-[#F7F8FA] flex items-center justify-between">
              <div><div className="font-bold text-[#101827]">{p.portal}</div><div className="text-[11px] text-[#64748B]">{p.files} file(s) on disk</div></div>
              <div className="font-mono font-extrabold text-sm">{fmtBytes(p.bytes)}</div>
            </div>
          ))}
        </div>
      </div>
    </SuperAdminLayout>
  );
}

export function SuperAdminBackupsPage() {
  const [backups, setBackups] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = () => saApi.get('/backups').then((r) => setBackups(r.data.backups || []));
  useEffect(() => { load(); }, []);

  const createBackup = async () => {
    setBusy(true); setErr('');
    try {
      const { data } = await saApi.post('/backups/create', { backupType: 'FULL_LOGICAL_JSON' });
      setMsg(`Backup "${data.fileName}" created cleanly (${fmtBytes(data.fileSize)}).`);
      load();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Backup failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (b) => {
    const phrase = window.prompt(`Restoring "${b.fileName}" updates platform portal/module configuration from backup while keeping customer records safe.\nType RESTORE_PLATFORM_BACKUP to confirm:`);
    if (!phrase) return;
    setErr('');
    try {
      const { data } = await saApi.post(`/backups/${b.id}/restore`, { confirmPhrase: phrase });
      setMsg(data.message);
      load();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Restore failed');
    }
  };

  return (
    <SuperAdminLayout
      title="Database Backups & Recovery"
      subtitle="Real SHA-256 checksummed logical snapshots stored on backend vault"
      breadcrumb={['Files', 'Backups']}
      actions={
        <button type="button" disabled={busy} onClick={createBackup} className="px-4 py-2 rounded-xl bg-[#12B8A6] text-[#101827] text-xs font-extrabold inline-flex items-center gap-1.5">
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> Create Backup Now
        </button>
      }
    >
      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">{msg}</div>}
      {err && <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">{err}</div>}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
        <table className="w-full">
          <thead><tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b"><th className="p-3">Backup File</th><th className="p-3">Type</th><th className="p-3">Size</th><th className="p-3">SHA-256 Checksum</th><th className="p-3">Status</th><th className="p-3 text-right">Actions</th></tr></thead>
          <tbody>
            {backups.length === 0 ? (
              <tr><td colSpan={6} className="p-8 text-center text-[#64748B]">No backups yet. Click &quot;Create Backup Now&quot; to generate one.</td></tr>
            ) : backups.map((b) => (
              <tr key={b.id} className="border-b border-slate-100">
                <td className="p-3"><div className="font-mono font-bold">{b.fileName}</div><div className="text-[10px] text-[#64748B]">{new Date(b.createdAt).toLocaleString()}</div></td>
                <td className="p-3">{b.backupType}</td>
                <td className="p-3 font-mono">{fmtBytes(b.fileSize)}</td>
                <td className="p-3 font-mono text-[10px] max-w-[160px] truncate">{b.checksumSha256}</td>
                <td className="p-3"><span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">{b.status}</span></td>
                <td className="p-3 text-right">
                  <div className="flex justify-end gap-1.5">
                    <button type="button" onClick={() => downloadSaFile(`/backups/${b.id}/download`, b.fileName)} className="px-2.5 py-1 rounded-lg bg-[#101827] text-white font-bold">Download</button>
                    <button type="button" onClick={() => handleRestore(b)} className="px-2.5 py-1 rounded-lg border border-amber-300 text-amber-800 font-bold">Restore</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SuperAdminLayout>
  );
}

export function SuperAdminMonitoringPage({ mode = 'logs' }) {
  const [logs, setLogs] = useState([]);
  const [health, setHealth] = useState(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (mode === 'health') {
      saApi.get('/health').then((r) => setHealth(r.data));
    } else {
      saApi.get('/logs', { params: { status: mode === 'errors' ? 'DENIED' : 'ALL', search } }).then((r) => setLogs(r.data.logs || []));
    }
  }, [mode, search]);

  if (mode === 'health') {
    return (
      <SuperAdminLayout title="System Health Telemetry" subtitle="Live backend API, PostgreSQL, storage & memory status" breadcrumb={['Monitoring', 'Health']}>
        {health && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="bg-white p-4 rounded-2xl border border-slate-200"><div className="text-[#64748B] font-bold">Backend API</div><div className="text-xl font-extrabold text-emerald-700 mt-1">{health.apiStatus}</div></div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200"><div className="text-[#64748B] font-bold">PostgreSQL Database</div><div className="text-xl font-extrabold text-emerald-700 mt-1">{health.databaseStatus}</div></div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200"><div className="text-[#64748B] font-bold">Storage Vault</div><div className="text-xl font-extrabold text-emerald-700 mt-1">{health.storageStatus}</div></div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200"><div className="text-[#64748B] font-bold">Node Heap / Uptime</div><div className="text-xl font-extrabold mt-1">{health.memoryMb?.heapUsed} MB • {health.uptimeSeconds}s</div></div>
          </div>
        )}
      </SuperAdminLayout>
    );
  }

  return (
    <SuperAdminLayout title={mode === 'errors' ? 'Security & Denied Access Logs' : 'Platform Activity & Audit Logs'} subtitle="Append-only trail of platform governance, portal toggles, logins & file actions" breadcrumb={['Monitoring', mode === 'errors' ? 'Errors' : 'Logs']}>
      <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-4 text-xs">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by actor or action..." className="w-full max-w-md h-9 px-3 rounded-xl border border-slate-300" />
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
        <table className="w-full">
          <thead><tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b"><th className="p-3">Time</th><th className="p-3">Actor</th><th className="p-3">Action</th><th className="p-3">Portal</th><th className="p-3">Result</th><th className="p-3">IP</th></tr></thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id} className="border-b border-slate-100">
                <td className="p-3 text-[#64748B]">{new Date(l.createdAt).toLocaleString()}</td>
                <td className="p-3 font-bold">{l.actorName}</td>
                <td className="p-3 font-mono font-bold text-[#101827]">{l.action}</td>
                <td className="p-3">{l.portalKey || 'PLATFORM'}</td>
                <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${l.status === 'SUCCESS' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{l.status}</span></td>
                <td className="p-3 font-mono text-[#64748B]">{l.ipAddress || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SuperAdminLayout>
  );
}

export function SuperAdminSettingsPage({ section = 'general' }) {
  const [settings, setSettings] = useState({});
  const [deploy, setDeploy] = useState(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    saApi.get('/settings').then((r) => setSettings(r.data.settings || {}));
    if (section === 'deployment') {
      saApi.get('/deployment-info').then((r) => setDeploy(r.data));
    }
  }, [section]);

  const saveSection = async (key, valueObj) => {
    await saApi.patch('/settings', { [key]: valueObj });
    setMsg(`Saved "${key}" settings to PostgreSQL.`);
  };

  if (section === 'deployment' && deploy) {
    return (
      <SuperAdminLayout title="Deployment Configuration (Render & Netlify)" subtitle="Verified production settings keeping frontend/index.html at frontend root" breadcrumb={['Configuration', 'Deployment']}>
        <div className="grid md:grid-cols-2 gap-6 text-xs">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5">
            <div className="font-extrabold text-sm flex items-center gap-2 text-[#101827]"><CloudCog className="w-4 h-4 text-[#12B8A6]" /> Netlify Frontend Static Hosting</div>
            <div><strong>Base directory:</strong> <code className="font-mono">{deploy.netlifyFrontend.baseDirectory}</code></div>
            <div><strong>Build command:</strong> <code className="font-mono">{deploy.netlifyFrontend.buildCommand}</code></div>
            <div><strong>Publish directory:</strong> <code className="font-mono">{deploy.netlifyFrontend.publishDirectory}</code></div>
            <div><strong>SPA Redirect:</strong> <code className="font-mono">{deploy.netlifyFrontend.spaRedirectFile}</code></div>
            <div><strong>Env Vars:</strong> {deploy.netlifyFrontend.requiredEnvVars.join(', ')}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5">
            <div className="font-extrabold text-sm flex items-center gap-2 text-[#101827]"><Shield className="w-4 h-4 text-[#12B8A6]" /> Render Backend Web Service</div>
            <div><strong>Root directory:</strong> <code className="font-mono">{deploy.renderBackend.rootDirectory}</code></div>
            <div><strong>Build command:</strong> <code className="font-mono">{deploy.renderBackend.buildCommand}</code></div>
            <div><strong>Start command:</strong> <code className="font-mono">{deploy.renderBackend.startCommand}</code></div>
            <div><strong>Health endpoint:</strong> <code className="font-mono">{deploy.renderBackend.healthCheckPath}</code></div>
            <div><strong>Required Env Vars:</strong> {deploy.renderBackend.requiredEnvVars.join(', ')}</div>
          </div>
        </div>
      </SuperAdminLayout>
    );
  }

  const activeObj = settings[section] || {};
  return (
    <SuperAdminLayout title={`Configuration — ${section.replace(/-/g, ' ').toUpperCase()}`} subtitle="Persisted PostgreSQL platform settings" breadcrumb={['Configuration', section]}>
      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">{msg}</div>}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 max-w-2xl space-y-3 text-xs">
        {Object.keys(activeObj).length === 0 ? (
          <div className="text-[#64748B]">Loading settings...</div>
        ) : (
          Object.entries(activeObj).map(([k, v]) => (
            <div key={k} className="grid grid-cols-12 items-center gap-3">
              <label className="col-span-5 font-bold text-[#101827]">{k}</label>
              <div className="col-span-7">
                {typeof v === 'boolean' ? (
                  <input
                    type="checkbox"
                    checked={v}
                    onChange={(e) => setSettings((prev) => ({ ...prev, [section]: { ...prev[section], [k]: e.target.checked } }))}
                  />
                ) : (
                  <input
                    value={String(v ?? '')}
                    onChange={(e) => setSettings((prev) => ({ ...prev, [section]: { ...prev[section], [k]: e.target.value } }))}
                    className="w-full h-9 px-3 rounded-xl border border-slate-300"
                  />
                )}
              </div>
            </div>
          ))
        )}
        <button type="button" onClick={() => saveSection(section, settings[section] || {})} className="px-5 h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" /> Save Configuration
        </button>
      </div>
    </SuperAdminLayout>
  );
}

export function SuperAdminProfilePage() {
  const { saAdmin, refreshMe, logoutSa } = useSuperAdminAuth();
  const [fullName, setFullName] = useState(saAdmin?.fullName || '');
  const [mobile, setMobile] = useState(saAdmin?.mobile || '');
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const saveProfile = async (e) => {
    e.preventDefault();
    await saApi.patch('/auth/profile', { fullName, mobile });
    await refreshMe();
    setMsg('Super Admin profile updated.');
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await saApi.post('/auth/change-password', pwForm);
      await logoutSa(true);
    } catch (e2) {
      setErr(e2.response?.data?.error?.message || 'Could not update password');
    }
  };

  return (
    <SuperAdminLayout title="My Super Admin Profile" subtitle={`${saAdmin?.uid} • ${saAdmin?.email}`} breadcrumb={['Account', 'Profile']}>
      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">{msg}</div>}
      {err && <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">{err}</div>}
      <div className="grid md:grid-cols-2 gap-6 text-xs">
        <form onSubmit={saveProfile} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="font-extrabold text-sm">Profile Details</div>
          <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
          <input value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="Mobile" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
          <button type="submit" className="px-5 h-9 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Save Profile</button>
        </form>

        <form onSubmit={changePassword} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="font-extrabold text-sm">Change Password (Revokes All Sessions)</div>
          <input required type="password" value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} placeholder="Current Password" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
          <input required minLength={8} type="password" value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} placeholder="New Password (min 8 chars)" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
          <button type="submit" className="px-5 h-9 rounded-xl bg-[#101827] text-white font-extrabold">Update Password &amp; Sign Out All</button>
        </form>
      </div>
    </SuperAdminLayout>
  );
}
