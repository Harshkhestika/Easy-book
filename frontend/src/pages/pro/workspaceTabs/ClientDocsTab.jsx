import React, { useEffect, useState } from 'react';
import {
  Archive,
  Download,
  Edit3,
  Eye,
  FileText,
  FolderPlus,
  History,
  MessageSquare,
  Plus,
  Search,
  Share2,
  Trash2,
  Upload
} from 'lucide-react';
import { downloadProFile, fetchProBlobUrl, proApi } from '../../../services/proApi.js';
import { ExportMenu, ProFilterBar } from '../../../components/pro/ProToolbar.jsx';

const CATEGORIES = [
  'INVOICE', 'BANK_STATEMENT', 'GST_RETURN', 'TDS_DOCUMENT',
  'FINANCIAL_STATEMENT', 'AGREEMENT', 'TAX_NOTICE', 'INCORPORATION_DOC',
  'WORKING_PAPER', 'AUDIT_REPORT', 'OTHER'
];

export default function ClientDocsTab({ clientId, activeFyId, canUpload, canDelete }) {
  const [folders, setFolders] = useState([]);
  const [docs, setDocs] = useState([]);
  const [requests, setRequests] = useState([]);
  const [selectedFolderId, setSelectedFolderId] = useState('ALL');
  const [docFilters, setDocFilters] = useState({ search: '', category: 'ALL', fileType: 'ALL', sharedWithClient: 'ALL', dateFrom: '', dateTo: '' });
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [newFolderName, setNewFolderName] = useState('');
  const [uploadCategory, setUploadCategory] = useState('OTHER');
  const [sharedWithClient, setSharedWithClient] = useState(true);
  const [isRestricted, setIsRestricted] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [reqTitle, setReqTitle] = useState('');
  const [reqItems, setReqItems] = useState('');
  const [msg, setMsg] = useState('');

  const loadAll = async () => {
    const [fRes, dRes, rRes] = await Promise.all([
      proApi.get(`/clients/${clientId}/folders`),
      proApi.get(`/clients/${clientId}/documents`, {
        params: {
          ...(selectedFolderId !== 'ALL' ? { folderId: selectedFolderId } : {}),
          ...docFilters,
          ...(activeFyId ? { financialYearId: activeFyId } : {})
        }
      }),
      proApi.get(`/clients/${clientId}/doc-requests`)
    ]);
    setFolders(fRes.data || []);
    setDocs(dRes.data || []);
    setRequests(rRes.data || []);
  };

  useEffect(() => {
    loadAll();
  }, [clientId, selectedFolderId, docFilters, activeFyId]);

  const handleRenameFolder = async (folder) => {
    const next = window.prompt('Rename folder:', folder.name);
    if (!next?.trim() || next.trim() === folder.name) return;
    await proApi.patch(`/folders/${folder.id}`, { name: next.trim() });
    loadAll();
  };

  const handleArchiveFolder = async (folder) => {
    if (!window.confirm(`Archive folder "${folder.name}"?`)) return;
    await proApi.patch(`/folders/${folder.id}`, { isArchived: true });
    if (selectedFolderId === folder.id) setSelectedFolderId('ALL');
    loadAll();
  };

  const handleCreateFolder = async (e) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    await proApi.post(`/clients/${clientId}/folders`, {
      name: newFolderName.trim(),
      parentId: selectedFolderId !== 'ALL' ? selectedFolderId : null,
      financialYearId: activeFyId || null
    });
    setNewFolderName('');
    loadAll();
  };

  const handleUploadFiles = async (fileList) => {
    if (!fileList?.length) return;
    setUploading(true);
    try {
      const fd = new FormData();
      Array.from(fileList).forEach((f) => fd.append('files', f));
      if (selectedFolderId !== 'ALL') fd.append('folderId', selectedFolderId);
      if (activeFyId) fd.append('financialYearId', activeFyId);
      fd.append('category', uploadCategory);
      fd.append('sharedWithClient', String(sharedWithClient));
      fd.append('isRestricted', String(isRestricted));
      await proApi.post(`/clients/${clientId}/documents`, fd);
      setMsg(`Uploaded ${fileList.length} file(s) to encrypted vault.`);
      loadAll();
    } catch (err) {
      setMsg(err.response?.data?.error?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleToggleShare = async (doc) => {
    await proApi.patch(`/documents/${doc.id}`, { sharedWithClient: !doc.sharedWithClient });
    loadAll();
  };

  const handleDeleteDoc = async (doc) => {
    if (!window.confirm(`Soft delete "${doc.originalName}"? History will remain traceable.`)) return;
    await proApi.delete(`/documents/${doc.id}`);
    loadAll();
  };

  const handlePreview = async (doc) => {
    const res = await fetchProBlobUrl(`/documents/${doc.id}/download?preview=1`);
    setPreviewDoc({ ...doc, ...res });
  };

  const handleNewVersion = async (docId, file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('changeNote', 'Updated file version');
    await proApi.post(`/documents/${docId}/version`, fd);
    loadAll();
  };

  const handleAddComment = async (docId) => {
    const text = window.prompt('Add review comment on document:');
    if (!text?.trim()) return;
    await proApi.patch(`/documents/${docId}`, { comment: text.trim() });
    loadAll();
  };

  const handleCreateDocRequest = async (e) => {
    e.preventDefault();
    if (!reqTitle.trim()) return;
    const items = reqItems.split(',').map((s) => s.trim()).filter(Boolean).map((name) => ({ name, status: 'PENDING' }));
    await proApi.post(`/clients/${clientId}/doc-requests`, {
      title: reqTitle.trim(),
      items: items.length ? items : [{ name: reqTitle.trim(), status: 'PENDING' }]
    });
    setReqTitle('');
    setReqItems('');
    loadAll();
  };

  return (
    <div className="space-y-5">
      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{msg}</div>}

      <div className="grid lg:grid-cols-12 gap-5">
        {/* Left Folder Tree */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#17243A]">Client Folder Structure</h3>
            <button
              type="button"
              onClick={() => downloadProFile(`/clients/${clientId}/export-zip`, `client-vault-${clientId.slice(0, 8)}.zip`)}
              className="px-2.5 py-1 rounded-lg bg-[#101827] text-white text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <Download className="w-3 h-3 text-[#12B8A6]" /> ZIP All
            </button>
          </div>

          <div className="space-y-1 max-h-72 overflow-y-auto text-xs">
            <button
              type="button"
              onClick={() => setSelectedFolderId('ALL')}
              className={`w-full text-left px-3 py-2 rounded-lg font-semibold ${selectedFolderId === 'ALL' ? 'bg-[#12B8A6] text-[#101827]' : 'hover:bg-slate-50 text-[#17243A]'}`}
            >
              All Client Folders
            </button>
            {folders.map((f) => (
              <div key={f.id} className="flex items-center gap-1 group">
                <button
                  type="button"
                  onClick={() => setSelectedFolderId(f.id)}
                  className={`flex-1 min-w-0 text-left px-3 py-1.5 rounded-lg flex items-center justify-between ${selectedFolderId === f.id ? 'bg-[#12B8A6]/20 text-[#101827] font-bold' : 'hover:bg-slate-50 text-slate-700'}`}
                >
                  <span className="truncate">{f.parentId ? '↳ ' : ''}{f.name}</span>
                  <span className="text-[10px] text-[#64748B]">{f._count?.documents || 0}</span>
                </button>
                {canUpload && (
                  <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                    <button type="button" onClick={() => handleRenameFolder(f)} title="Rename folder" className="p-1 text-slate-400 hover:text-[#101827]"><Edit3 className="w-3 h-3" /></button>
                    <button type="button" onClick={() => handleArchiveFolder(f)} title="Archive folder" className="p-1 text-slate-400 hover:text-amber-600"><Archive className="w-3 h-3" /></button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {canUpload && (
            <form onSubmit={handleCreateFolder} className="pt-2 border-t border-slate-100 flex gap-2">
              <input
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="New subfolder name..."
                className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
              />
              <button type="submit" className="px-2.5 h-8 rounded-lg bg-[#101827] text-white text-xs font-bold inline-flex items-center gap-1">
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </form>
          )}

          {/* Document Requests */}
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <h4 className="text-xs font-extrabold text-[#101827]">Client Document Requests</h4>
            {canUpload && (
              <form onSubmit={handleCreateDocRequest} className="space-y-2 text-xs">
                <input value={reqTitle} onChange={(e) => setReqTitle(e.target.value)} placeholder="Request title (e.g. Q4 GST Input)" className="w-full h-8 px-2.5 rounded-lg border border-slate-300" />
                <input value={reqItems} onChange={(e) => setReqItems(e.target.value)} placeholder="Items comma separated (GSTR-2B, Bank PDF)" className="w-full h-8 px-2.5 rounded-lg border border-slate-300" />
                <button type="submit" className="w-full h-8 rounded-lg bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center justify-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> Request Documents
                </button>
              </form>
            )}
            <div className="space-y-1.5 max-h-44 overflow-y-auto text-[11px]">
              {requests.map((r) => (
                <div key={r.id} className="p-2 rounded-lg bg-[#F7F8FA] border border-slate-200">
                  <div className="flex justify-between font-bold">
                    <span>{r.title}</span>
                    <span className="text-[#12B8A6]">{r.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Document Upload & List */}
        <div className="lg:col-span-8 space-y-4">
          {canUpload && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold text-[#101827]">Upload to Private Document Vault</span>
                <div className="flex flex-wrap items-center gap-3">
                  <select value={uploadCategory} onChange={(e) => setUploadCategory(e.target.value)} className="h-8 px-2 rounded-lg border border-slate-300 bg-white">
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
                  </select>
                  <label className="inline-flex items-center gap-1.5 font-semibold">
                    <input type="checkbox" checked={sharedWithClient} onChange={(e) => setSharedWithClient(e.target.checked)} /> Share with Client Portal
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                    <input type="checkbox" checked={isRestricted} onChange={(e) => setIsRestricted(e.target.checked)} /> Restricted Audit Only
                  </label>
                </div>
              </div>
              <label className="flex flex-col items-center justify-center p-5 rounded-xl border-2 border-dashed border-slate-300 hover:border-[#12B8A6] cursor-pointer bg-[#F7F8FA]">
                <Upload className="w-6 h-6 text-[#12B8A6] mb-1" />
                <span className="font-bold text-[#101827]">{uploading ? 'Encrypting & Uploading...' : 'Select multiple PDFs, Images, CSV or Excel files'}</span>
                <input type="file" multiple className="hidden" disabled={uploading} onChange={(e) => handleUploadFiles(e.target.files)} />
              </label>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <ProFilterBar
              moduleKey="client_documents"
              filters={docFilters}
              onChange={setDocFilters}
              onReset={() => setDocFilters({ search: '', category: 'ALL', fileType: 'ALL', sharedWithClient: 'ALL', dateFrom: '', dateTo: '' })}
              searchPlaceholder="Search stored documents by title or filename..."
              rightActions={
                <div className="flex flex-wrap gap-2">
                  {selectedDocIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => downloadProFile(`/clients/${clientId}/export-zip?ids=${selectedDocIds.join(',')}`, `selected-docs-${selectedDocIds.length}.zip`)}
                      className="h-9 px-3 rounded-xl bg-[#12B8A6] text-[#101827] text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" /> ZIP Selected ({selectedDocIds.length})
                    </button>
                  )}
                  <ExportMenu basePath={`/clients/${clientId}/documents/export`} params={{ folderId: selectedFolderId, ...docFilters }} filenamePrefix="documents-register" />
                </div>
              }
            >
              <select value={docFilters.category} onChange={(e) => setDocFilters({ ...docFilters, category: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
                <option value="ALL">All Categories</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
              </select>
              <select value={docFilters.fileType} onChange={(e) => setDocFilters({ ...docFilters, fileType: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
                <option value="ALL">All File Types</option>
                <option value="pdf">PDF</option>
                <option value="spreadsheetml">Excel (.xlsx)</option>
                <option value="csv">CSV</option>
                <option value="image">Images</option>
              </select>
              <select value={docFilters.sharedWithClient} onChange={(e) => setDocFilters({ ...docFilters, sharedWithClient: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
                <option value="ALL">All Portal Visibility</option>
                <option value="true">Shared with Client</option>
                <option value="false">Firm Internal Only</option>
              </select>
              <input type="date" value={docFilters.dateFrom} onChange={(e) => setDocFilters({ ...docFilters, dateFrom: e.target.value })} className="h-9 px-2.5 rounded-lg border border-slate-300" />
            </ProFilterBar>

            <div className="flex items-center justify-between text-xs pt-1">
              <h3 className="font-extrabold uppercase tracking-wider text-[#17243A]">Stored Documents ({docs.length})</h3>
            </div>

            {docs.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#64748B]">No documents in this folder or filter yet.</div>
            ) : (
              <div className="space-y-2">
                {docs.map((doc) => (
                  <div key={doc.id} className="p-3 rounded-xl border border-slate-200 hover:border-[#12B8A6]/60 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 flex items-center gap-3">
                      <input type="checkbox" checked={selectedDocIds.includes(doc.id)} onChange={() => setSelectedDocIds((p) => p.includes(doc.id) ? p.filter((x) => x !== doc.id) : [...p, doc.id])} />
                      <FileText className="w-5 h-5 text-[#12B8A6] shrink-0" />
                      <div className="min-w-0">
                        <div className="font-bold text-[#101827] truncate">{doc.title} <span className="text-[10px] font-mono text-[#64748B]">v{doc.versionNumber}</span></div>
                        <div className="text-[11px] text-[#64748B] truncate">
                          {doc.originalName} • {doc.category} • {Math.round((doc.fileSize || 0) / 1024)} KB • By {doc.uploadedByName}
                        </div>
                        {Array.isArray(doc.commentsJson) && doc.commentsJson.length > 0 && (
                          <div className="text-[10px] text-amber-700 mt-0.5">
                            Latest note: "{doc.commentsJson[doc.commentsJson.length - 1].text}"
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {doc.sharedWithClient && <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">Client Shared</span>}
                      {doc.isRestricted && <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-bold">Restricted</span>}
                      <button type="button" onClick={() => handlePreview(doc)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50" title="Preview">
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => downloadProFile(`/documents/${doc.id}/download`, doc.originalName)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50" title="Download">
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {canUpload && (
                        <>
                          <button type="button" onClick={() => handleToggleShare(doc)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50" title="Toggle Client Share">
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => handleAddComment(doc.id)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50" title="Comment">
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                          <label className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer" title="Upload New Version">
                            <History className="w-3.5 h-3.5" />
                            <input type="file" className="hidden" onChange={(e) => handleNewVersion(doc.id, e.target.files?.[0])} />
                          </label>
                        </>
                      )}
                      {canDelete && (
                        <button type="button" onClick={() => handleDeleteDoc(doc)} className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50" title="Soft Delete">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full h-[80vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center justify-between text-xs font-bold">
              <span>{previewDoc.originalName}</span>
              <button type="button" onClick={() => { URL.revokeObjectURL(previewDoc.url); setPreviewDoc(null); }} className="px-3 py-1 rounded-lg bg-[#101827] text-white">Close</button>
            </div>
            <iframe title={previewDoc.originalName} src={previewDoc.url} className="flex-1 w-full" />
          </div>
        </div>
      )}
    </div>
  );
}
