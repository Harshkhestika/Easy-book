import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Download,
  FileText,
  HardDrive,
  RotateCcw,
  Trash2,
  Upload
} from 'lucide-react';
import { useQuickBilling } from '../../context/QuickBillingContext.jsx';
import { downloadQbFile, qbApi } from '../../services/quickBillingApi.js';

export function formatStorageUnits(bytes = 0) {
  const b = Number(bytes || 0);
  if (b <= 0) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function QuickBillingStoragePanel() {
  const { activeBusinessId, businesses, refreshQbProfile } = useQuickBilling();
  const [filters, setFilters] = useState({
    scope: 'BUSINESS',
    targetBusinessId: 'ALL',
    fileType: 'ALL',
    status: 'ALL',
    fromDate: '',
    toDate: ''
  });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [uploading, setUploading] = useState(false);

  const load = () => {
    if (!activeBusinessId) return;
    setLoading(true);
    qbApi.get(`/businesses/${activeBusinessId}/storage`, { params: filters })
      .then((r) => setData(r.data))
      .catch((e) => setErr(e.response?.data?.error?.message || 'Failed to load storage stats'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [activeBusinessId, filters]);

  const handleUploadAttachment = async (file) => {
    if (!file) return;
    setUploading(true);
    setErr(''); setMsg('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      await qbApi.post(`/businesses/${activeBusinessId}/attachments`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setMsg(`Uploaded "${file.name}" and updated storage usage.`);
      load();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Attachment upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleArchive = async (f) => {
    setErr(''); setMsg('');
    await qbApi.post(`/businesses/${activeBusinessId}/storage/${f.id}/archive`);
    setMsg(`Archived "${f.fileName}".`);
    load();
  };

  const handleRestore = async (f) => {
    setErr(''); setMsg('');
    await qbApi.post(`/businesses/${activeBusinessId}/storage/${f.id}/restore`);
    setMsg(`Restored "${f.fileName}".`);
    load();
  };

  const handleDelete = async (f) => {
    if (!window.confirm(`Delete "${f.fileName}" (${formatStorageUnits(f.fileSize)})?`)) return;
    setErr(''); setMsg('');
    try {
      await qbApi.delete(`/businesses/${activeBusinessId}/storage/${f.id}`);
      setMsg(`Deleted "${f.fileName}" and freed ${formatStorageUnits(f.fileSize)}.`);
      await refreshQbProfile();
      load();
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Cannot delete this file');
    }
  };

  const pct = Math.min(100, Number(data?.percentUsed || 0));

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-[#101827] flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-[#12B8A6]" /> Billing Storage Usage &amp; Document Vault
          </h3>
          <p className="text-[11px] text-[#64748B]">Real filesystem sizes for generated Invoice PDFs, logos, signatures, and attachments.</p>
        </div>
        <label className="px-3.5 py-2 rounded-xl bg-[#101827] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#17243A]">
          <Upload className="w-3.5 h-3.5 text-[#12B8A6]" />
          {uploading ? 'Uploading...' : 'Upload Attachment'}
          <input type="file" className="hidden" onChange={(e) => handleUploadAttachment(e.target.files?.[0])} />
        </label>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">{msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">{err}</div>}
      {data?.nearQuotaWarning && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          Warning: Your business has used {data.percentUsed}% of its configured {data.quotaMb} MB storage quota.
        </div>
      )}

      {/* Visual Storage Bar Card */}
      <div className="rounded-2xl bg-[#101827] text-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] text-slate-300 uppercase tracking-wider font-bold">Storage Used</div>
            <div className="text-xl font-extrabold text-[#12B8A6] mt-0.5">
              {loading ? '...' : formatStorageUnits(data?.usedBytes)}{' '}
              <span className="text-xs font-semibold text-slate-300">of {formatStorageUnits(data?.quotaBytes)} ({pct}%)</span>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-slate-300">Available Storage</div>
            <div className="text-sm font-extrabold text-white">{loading ? '...' : formatStorageUnits(data?.availableBytes)}</div>
          </div>
        </div>
        <div className="w-full h-3 rounded-full bg-white/10 overflow-hidden">
          <div className={`h-full rounded-full transition-all ${pct >= 80 ? 'bg-amber-400' : 'bg-[#12B8A6]'}`} style={{ width: `${Math.max(pct > 0 ? 2 : 0, pct)}%` }} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 text-[11px]">
          <div className="p-2.5 rounded-xl bg-white/[0.05]"><div className="text-slate-400">Invoice PDFs</div><div className="font-bold">{formatStorageUnits(data?.breakdownBytes?.invoicePdfs)}</div></div>
          <div className="p-2.5 rounded-xl bg-white/[0.05]"><div className="text-slate-400">Logos</div><div className="font-bold">{formatStorageUnits(data?.breakdownBytes?.businessLogos)}</div></div>
          <div className="p-2.5 rounded-xl bg-white/[0.05]"><div className="text-slate-400">Signatures</div><div className="font-bold">{formatStorageUnits(data?.breakdownBytes?.signatures)}</div></div>
          <div className="p-2.5 rounded-xl bg-white/[0.05]"><div className="text-slate-400">Attachments</div><div className="font-bold">{formatStorageUnits(data?.breakdownBytes?.attachments)}</div></div>
          <div className="p-2.5 rounded-xl bg-white/[0.05]"><div className="text-slate-400">Archived Docs</div><div className="font-bold">{formatStorageUnits(data?.breakdownBytes?.archived)}</div></div>
        </div>
      </div>

      {/* Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200"><div className="text-[#64748B]">Total Bills</div><div className="text-base font-extrabold">{data?.counts?.totalBills ?? 0}</div></div>
        <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200"><div className="text-[#64748B]">Total PDF Files</div><div className="text-base font-extrabold">{data?.counts?.totalPdfFiles ?? 0}</div></div>
        <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200"><div className="text-[#64748B]">Uploaded Docs</div><div className="text-base font-extrabold">{data?.counts?.totalUploadedDocs ?? 0}</div></div>
        <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200"><div className="text-[#64748B]">Largest File</div><div className="text-base font-extrabold">{formatStorageUnits(data?.largestFiles?.[0]?.fileSize || 0)}</div></div>
      </div>

      {/* Filters */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2">
        <select value={filters.scope} onChange={(e) => setFilters({ ...filters, scope: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
          <option value="BUSINESS">Active Business Only</option>
          <option value="ALL_MY_BUSINESSES">All My Businesses</option>
        </select>
        {filters.scope === 'ALL_MY_BUSINESSES' && (
          <select value={filters.targetBusinessId} onChange={(e) => setFilters({ ...filters, targetBusinessId: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
            <option value="ALL">All Shops</option>
            {businesses.map((b) => <option key={b.id} value={b.id}>{b.businessName}</option>)}
          </select>
        )}
        <select value={filters.fileType} onChange={(e) => setFilters({ ...filters, fileType: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
          <option value="ALL">All Document Types</option>
          <option value="INVOICE_PDF">Generated Invoice PDFs</option>
          <option value="BUSINESS_LOGO">Business Logos</option>
          <option value="SIGNATURE">Signatures</option>
          <option value="ATTACHMENT">Attachments</option>
        </select>
        <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white">
          <option value="ALL">Active &amp; Archived</option>
          <option value="ACTIVE">Active Only</option>
          <option value="ARCHIVED">Archived Only</option>
        </select>
        <input type="date" value={filters.fromDate} onChange={(e) => setFilters({ ...filters, fromDate: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300" />
        <input type="date" value={filters.toDate} onChange={(e) => setFilters({ ...filters, toDate: e.target.value })} className="h-9 px-2.5 rounded-xl border border-slate-300" />
      </div>

      {/* Stored Files Table */}
      <div className="overflow-x-auto border border-slate-200 rounded-2xl">
        <table className="w-full">
          <thead>
            <tr className="bg-[#F7F8FA] text-[#64748B] text-left border-b">
              <th className="p-2.5">File Name &amp; Linked Invoice</th>
              <th className="p-2.5">Type</th>
              <th className="p-2.5">Business</th>
              <th className="p-2.5 text-right">Size</th>
              <th className="p-2.5">Date</th>
              <th className="p-2.5">Status</th>
              <th className="p-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(data?.files || []).length === 0 ? (
              <tr><td colSpan={7} className="p-6 text-center text-[#64748B]">No files match the selected filters.</td></tr>
            ) : (
              data.files.map((f) => (
                <tr key={f.id} className="border-t border-slate-100 hover:bg-[#F7F8FA]">
                  <td className="p-2.5">
                    <div className="font-bold text-[#101827] flex items-center gap-1.5"><FileText className="w-3.5 h-3.5 text-[#12B8A6]" /> {f.fileName}</div>
                    {f.invoiceNo && <div className="text-[10px] text-[#64748B]">Invoice: {f.invoiceNo} ({f.invoiceStatus})</div>}
                  </td>
                  <td className="p-2.5">{f.fileType.replace(/_/g, ' ')}</td>
                  <td className="p-2.5 text-[#475569]">{f.businessName}</td>
                  <td className="p-2.5 text-right font-mono font-bold">{formatStorageUnits(f.fileSize)}</td>
                  <td className="p-2.5 text-[#64748B]">{new Date(f.createdAt).toLocaleDateString()}</td>
                  <td className="p-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${f.status === 'ARCHIVED' ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'}`}>
                      {f.status}
                    </span>
                  </td>
                  <td className="p-2.5">
                    <div className="flex justify-end gap-1">
                      <button type="button" onClick={() => downloadQbFile(`/businesses/${activeBusinessId}/storage/${f.id}/download`, f.fileName)} title="Download" className="p-1.5 rounded-lg bg-[#101827] text-white"><Download className="w-3.5 h-3.5 text-[#12B8A6]" /></button>
                      {f.status === 'ACTIVE' ? (
                        <button type="button" onClick={() => handleArchive(f)} title="Archive" className="p-1.5 rounded-lg border border-slate-200 hover:bg-white"><Archive className="w-3.5 h-3.5" /></button>
                      ) : (
                        <button type="button" onClick={() => handleRestore(f)} title="Restore" className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700"><RotateCcw className="w-3.5 h-3.5" /></button>
                      )}
                      {f.canDelete ? (
                        <button type="button" onClick={() => handleDelete(f)} title="Delete eligible file" className="p-1.5 rounded-lg border border-rose-200 text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                      ) : (
                        <span title={f.retentionReason || 'Retained for legal compliance'} className="px-1.5 py-1 rounded bg-slate-100 text-[10px] text-[#64748B]">Retained</span>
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
  );
}
