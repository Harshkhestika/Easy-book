import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity, ArchiveRestore, ArrowUpDown, Bookmark, CheckCircle2, Columns3,
  Database, Download, Eye, HardDrive, HeartPulse, History, Pencil,
  Plus, RefreshCw, Search, ShieldAlert, Table2, Trash2, Upload, X
} from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { PORTAL_META, PortalSwitcherBar } from '../components/SuperAdminPortalTabs.jsx';
import { downloadSaFile, saApi } from '../services/superAdminApi.js';

function fmtBytes(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function SuperAdminPortalDbPage() {
  const { portalKey: paramPortal } = useParams();
  const portalKey = (paramPortal || 'CA_AUDIT').toUpperCase();

  const [viewMode, setViewMode] = useState('records'); // records | schema | import | history
  const [overview, setOverview] = useState(null);
  const [datasets, setDatasets] = useState([]);
  const [activeDataset, setActiveDataset] = useState('');
  const [tableMeta, setTableMeta] = useState({});
  const [records, setRecords] = useState([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [savedViews, setSavedViews] = useState([]);

  const [page, setPage] = useState(1);
  const [range, setRange] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDir, setSortDir] = useState('desc');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  // Columns visibility & bulk selection
  const [visibleCols, setVisibleCols] = useState({ code: true, title: true, subtitle: true, category: true, status: true, metrics: true, date: true });
  const [showColMenu, setShowColMenu] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  // Inspect, Create, Edit, Delete Modals
  const [detailRow, setDetailRow] = useState(null);
  const [detailHistory, setDetailHistory] = useState([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [createValues, setCreateValues] = useState({});
  const [relationOpts, setRelationOpts] = useState({});
  const [editTarget, setEditTarget] = useState(null);
  const [editValues, setEditValues] = useState({});
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [modalError, setModalError] = useState('');
  const [busy, setBusy] = useState(false);

  // Schema, Import, History states
  const [schemaData, setSchemaData] = useState({ totalModels: 0, models: [] });
  const [schemaSearch, setSchemaSearch] = useState('');
  const [expandedModel, setExpandedModel] = useState(null);
  const [importFile, setImportFile] = useState(null);
  const [importCsvText, setImportCsvText] = useState('');
  const [importPreview, setImportPreview] = useState(null);
  const [importHistory, setImportHistory] = useState([]);
  const [dbHistory, setDbHistory] = useState([]);

  const loadOverview = () => {
    saApi.get(`/database/portal/${portalKey}/overview`).then((r) => setOverview(r.data)).catch(() => {});
  };

  const loadRecords = (nextDataset = activeDataset, nextPage = page) => {
    setLoading(true);
    setSelectedIds([]);
    saApi.get(`/database/portal/${portalKey}`, {
      params: {
        dataset: nextDataset || undefined,
        range,
        fromDate,
        toDate,
        status: statusFilter,
        sortBy,
        sortDir,
        search,
        page: nextPage,
        pageSize: 20
      }
    })
      .then((r) => {
        setDatasets(r.data.datasets || []);
        setActiveDataset(r.data.activeDataset || '');
        setTableMeta(r.data.tableMeta || {});
        setRecords(r.data.records || []);
        setTotalRecords(r.data.totalRecords || 0);
        setSavedViews(r.data.savedViews || []);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setActiveDataset('');
    setPage(1);
    setViewMode('records');
    loadOverview();
    loadRecords('', 1);
  }, [portalKey]);

  useEffect(() => {
    if (range !== 'custom' || (fromDate && toDate)) {
      loadRecords(activeDataset, 1);
    }
  }, [range, statusFilter, sortBy, sortDir]);

  useEffect(() => {
    if (viewMode === 'schema') {
      saApi.get('/database/schema-inspector', { params: { search: schemaSearch } }).then((r) => setSchemaData(r.data));
    } else if (viewMode === 'import') {
      saApi.get(`/database/portal/${portalKey}/import-history`).then((r) => setImportHistory(r.data.logs || []));
    } else if (viewMode === 'history') {
      saApi.get(`/database/portal/${portalKey}/history`).then((r) => setDbHistory(r.data.logs || []));
    }
  }, [viewMode, schemaSearch, portalKey]);

  const loadRelationFieldOptions = async (fields) => {
    const map = {};
    for (const f of fields || []) {
      if (f.type === 'relation' && f.relationDataset) {
        const res = await saApi.get(`/database/relation-options/${f.relationDataset}`).catch(() => ({ data: { options: [] } }));
        map[f.relationDataset] = res.data.options || [];
      }
    }
    setRelationOpts(map);
  };

  const openInspect = async (row) => {
    setDetailRow(row);
    setDetailHistory([]);
    try {
      const { data } = await saApi.get(`/database/portal/${portalKey}/records/${activeDataset}/${row.id}`);
      setDetailRow({ ...row, raw: data.record });
      setDetailHistory(data.history || []);
    } catch { /* fallback to row */ }
  };

  const openCreateModal = async () => {
    setModalError('');
    const init = {};
    const fields = tableMeta.createFields || [];
    fields.forEach((f) => { init[f.key] = f.defaultValue ?? ''; });
    setCreateValues(init);
    await loadRelationFieldOptions(fields);
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setModalError('');
    try {
      await saApi.post(`/database/portal/${portalKey}/records/${activeDataset}`, createValues);
      setCreateOpen(false);
      setToast(`Created new record in ${tableMeta.label || activeDataset}.`);
      loadOverview();
      loadRecords(activeDataset, 1);
    } catch (err) {
      setModalError(err.response?.data?.error?.message || 'Failed to create record');
    } finally {
      setBusy(false);
    }
  };

  const openEditModal = (row) => {
    setModalError('');
    const init = {};
    for (const f of tableMeta.editFields || []) {
      const val = row.raw?.[f.key];
      init[f.key] = f.type === 'boolean' ? Boolean(val) : val ?? '';
    }
    setEditValues(init);
    setEditTarget(row);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    setModalError('');
    try {
      await saApi.patch(`/database/portal/${portalKey}/records/${activeDataset}/${editTarget.id}`, editValues);
      setToast(`Updated "${editTarget.title}" in PostgreSQL.`);
      setEditTarget(null);
      setDetailRow(null);
      loadOverview();
      loadRecords(activeDataset, page);
    } catch (err) {
      setModalError(err.response?.data?.error?.message || 'Failed to update record');
    } finally {
      setBusy(false);
    }
  };

  const toggleDeactivate = async (row) => {
    setErrorBanner('');
    try {
      await saApi.post(`/database/portal/${portalKey}/records/${activeDataset}/${row.id}/deactivate`, {});
      setToast(`Updated active status for ${row.title}.`);
      loadOverview();
      loadRecords(activeDataset, page);
    } catch (err) {
      setErrorBanner(err.response?.data?.error?.message || 'Deactivate/restore failed');
    }
  };

  const handleConfirmDelete = async (e) => {
    e.preventDefault();
    if (!deleteTarget) return;
    setBusy(true);
    setModalError('');
    try {
      const { data } = await saApi.delete(`/database/portal/${portalKey}/records/${activeDataset}/${deleteTarget.id}`, {
        params: { reason: deleteReason || 'Confirmed in Super Admin DB Control Panel' }
      });
      setDeleteTarget(null);
      setDeleteReason('');
      setDetailRow(null);
      setToast(data.softDeactivated || data.softDeleted ? `Safely deactivated/soft-deleted ${deleteTarget.code}.` : `Deleted record ${deleteTarget.code}.`);
      loadOverview();
      loadRecords(activeDataset, page);
    } catch (err) {
      setModalError(err.response?.data?.error?.message || 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkAction = async (action) => {
    if (!selectedIds.length) return;
    setErrorBanner('');
    try {
      const { data } = await saApi.post(`/database/portal/${portalKey}/records/${activeDataset}/bulk`, { ids: selectedIds, action });
      setToast(`Bulk ${action}: ${data.affected} record(s) updated.`);
      loadOverview();
      loadRecords(activeDataset, page);
    } catch (err) {
      setErrorBanner(err.response?.data?.error?.message || 'Bulk operation failed');
    }
  };

  const saveCurrentFilterView = async () => {
    const name = window.prompt('Save filter view as:');
    if (!name) return;
    await saApi.post('/database/saved-views', {
      portalKey,
      datasetKey: activeDataset,
      name,
      filtersJson: { search, statusFilter, range, sortBy, sortDir },
      columnsJson: Object.keys(visibleCols).filter((k) => visibleCols[k])
    });
    setToast(`Saved view "${name}".`);
    loadRecords(activeDataset, page);
  };

  const applySavedView = (v) => {
    const f = v.filtersJson || {};
    if (f.search !== undefined) setSearch(f.search);
    if (f.statusFilter) setStatusFilter(f.statusFilter);
    if (f.range) setRange(f.range);
    if (f.sortBy) setSortBy(f.sortBy);
    if (f.sortDir) setSortDir(f.sortDir);
    setToast(`Applied view "${v.name}".`);
  };

  const handleImportPreview = async (dryRun = true) => {
    setErrorBanner('');
    const fd = new FormData();
    fd.append('datasetKey', activeDataset);
    fd.append('dryRun', String(dryRun));
    if (importFile) fd.append('file', importFile);
    else if (importCsvText.trim()) fd.append('csvText', importCsvText);
    try {
      const { data } = await saApi.post(`/database/portal/${portalKey}/import`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      if (dryRun) {
        setImportPreview(data);
      } else {
        setImportPreview(null);
        setToast(`Imported ${data.importedCount} record(s), skipped ${data.skippedCount}.`);
        loadOverview();
        loadRecords(activeDataset, 1);
        saApi.get(`/database/portal/${portalKey}/import-history`).then((r) => setImportHistory(r.data.logs || []));
      }
    } catch (err) {
      setErrorBanner(err.response?.data?.error?.message || 'Import validation failed');
    }
  };

  const m = overview?.metrics || {};
  const portalLabel = PORTAL_META[portalKey]?.label || portalKey;
  const toggleSort = (col) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortBy(col); setSortDir('asc'); }
  };

  return (
    <SuperAdminLayout
      title={`${portalLabel} — Database Control Panel`}
      subtitle="Full PostgreSQL CRUD administration, schema inspection, CSV/Excel import, exports & immutable audit trail"
      breadcrumb={['Database', portalLabel]}
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          {['csv', 'xlsx', 'pdf', 'json'].map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => {
                const idsParam = selectedIds.length ? `&ids=${selectedIds.join(',')}` : '';
                downloadSaFile(`/database/portal/${portalKey}/export?dataset=${activeDataset}&format=${fmt}&search=${encodeURIComponent(search)}${idsParam}`, `${portalKey.toLowerCase()}-${activeDataset || 'records'}.${fmt}`);
              }}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-bold hover:bg-slate-50 inline-flex items-center gap-1 uppercase"
            >
              <Download className="w-3 h-3 text-[#12B8A6]" /> {selectedIds.length ? `${fmt} (${selectedIds.length})` : fmt}
            </button>
          ))}
          <Link to="/super-admin/backups" className="px-2.5 py-1.5 rounded-xl bg-[#101827] text-white text-[11px] font-bold inline-flex items-center gap-1">
            <ArchiveRestore className="w-3 h-3 text-[#12B8A6]" /> Backups
          </Link>
        </div>
      }
    >
      <PortalSwitcherBar basePath="/super-admin/database-portal" activePortal={portalKey} />

      {/* A. Main Database Dashboard Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 mb-5 text-xs">
        <div className="bg-[#101827] text-white rounded-2xl p-3">
          <div className="text-[10px] uppercase text-slate-400">Portal Records</div>
          <div className="text-lg font-extrabold text-[#12B8A6] mt-0.5">{m.totalRecords ?? 0}</div>
          <div className="text-[10px] text-slate-400">{m.totalTables ?? 0} tables</div>
        </div>
        <div className="bg-white rounded-2xl border p-3">
          <div className="text-[10px] uppercase text-[#64748B]">DB / Portal Size</div>
          <div className="text-sm font-extrabold mt-1">{fmtBytes(m.portalTablesSizeBytes)}</div>
          <div className="text-[10px] text-[#64748B]">Total DB: {fmtBytes(m.totalDatabaseSizeBytes)}</div>
        </div>
        <div className="bg-white rounded-2xl border p-3">
          <div className="text-[10px] uppercase text-[#64748B]">File Vault Used</div>
          <div className="text-sm font-extrabold mt-1">{fmtBytes(m.totalStorageUsedBytes)}</div>
        </div>
        <div className="bg-white rounded-2xl border p-3">
          <div className="text-[10px] uppercase text-[#64748B]">Active / Inactive</div>
          <div className="text-sm font-extrabold text-emerald-700 mt-1">{m.activeRecords ?? 0} <span className="text-slate-400">/</span> <span className="text-rose-700">{m.inactiveRecords ?? 0}</span></div>
        </div>
        <div className="bg-white rounded-2xl border p-3">
          <div className="text-[10px] uppercase text-[#64748B]">7-Day Created / Updated</div>
          <div className="text-sm font-extrabold mt-1">+{m.recentlyCreated7d ?? 0} / ~{m.recentlyUpdated7d ?? 0}</div>
        </div>
        <div className="bg-white rounded-2xl border p-3">
          <div className="text-[10px] uppercase text-[#64748B] flex items-center gap-1"><HeartPulse className="w-3 h-3 text-emerald-600" /> {m.connectionStatus || 'CONNECTED'}</div>
          <div className="text-xs font-extrabold text-emerald-700 mt-1">{m.databaseHealth || 'HEALTHY'}</div>
          <div className="text-[10px] text-[#64748B] truncate">Backup: {m.lastBackup ? new Date(m.lastBackup.createdAt).toLocaleDateString() : 'None yet'}</div>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { key: 'records', label: 'Table Explorer & CRUD', icon: Table2 },
          { key: 'schema', label: 'Database Structure / Schema', icon: Database },
          { key: 'import', label: 'CSV / Excel Import', icon: Upload },
          { key: 'history', label: 'Database Activity History', icon: History }
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setViewMode(t.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition ${
                viewMode === t.key ? 'bg-[#12B8A6] text-[#101827] border-[#12B8A6]' : 'bg-white text-[#475569] border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {toast && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between">
          <span className="inline-flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> {toast}</span>
          <button type="button" onClick={() => setToast('')}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}
      {errorBanner && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center justify-between">
          <span className="inline-flex items-center gap-2"><ShieldAlert className="w-4 h-4" /> {errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner('')}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* VIEW MODE 1: TABLE HEADER (WITH ALL PORTAL TABLES + REFRESH) + FULL-WIDTH CRUD TABLE */}
      {viewMode === 'records' && (
        <div className="space-y-3">
          {/* Heading Box with Active Table Info, Refresh Button, Add Record & Horizontal Table Selector */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-extrabold text-[#101827]">{tableMeta.label || activeDataset}</h2>
                  <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10px]">{tableMeta.pgTable}</span>
                  <span className="text-[11px] font-bold text-[#64748B]">• {datasets.length} Tables in {portalLabel}</span>
                </div>
                <p className="text-[#64748B] mt-0.5">{tableMeta.description}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => { loadOverview(); loadRecords(activeDataset, page); }}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-bold inline-flex items-center gap-1.5 hover:bg-slate-50"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#12B8A6]" /> Refresh
                </button>
                {tableMeta.canCreate && (
                  <button type="button" onClick={openCreateModal} className="px-3.5 py-1.5 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold inline-flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5" /> Add Record
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-2.5 border-t border-slate-100">
              {datasets.map((ds) => {
                const cnt = overview?.tableSummaries?.find((s) => s.key === ds.key)?.count;
                const isAct = activeDataset === ds.key;
                return (
                  <button
                    key={ds.key}
                    type="button"
                    onClick={() => { setActiveDataset(ds.key); setPage(1); loadRecords(ds.key, 1); }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      isAct ? 'bg-[#101827] text-white border-[#101827]' : 'bg-slate-50 text-[#475569] border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>{ds.label}</span>
                    {cnt !== undefined && (
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${isAct ? 'bg-[#12B8A6] text-[#101827]' : 'bg-white text-[#64748B] border border-slate-200'}`}>
                        {cnt}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Full-Width Table Workspace */}
          <div className="space-y-3">

            {/* Filters, Saved Views & Column Controls */}
            <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-2 text-xs">
              <form onSubmit={(e) => { e.preventDefault(); setPage(1); loadRecords(activeDataset, 1); }} className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-[200px] border rounded-xl px-2.5 h-9">
                  <Search className="w-3.5 h-3.5 text-slate-400" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search records..." className="w-full outline-none text-xs" />
                </div>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 px-2.5 rounded-xl border font-semibold">
                  <option value="ALL">All Statuses</option>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                  <option value="DRAFT">Draft</option>
                  <option value="FINALIZED">Finalized</option>
                </select>
                <select value={range} onChange={(e) => setRange(e.target.value)} className="h-9 px-2.5 rounded-xl border font-semibold">
                  <option value="all">All Time</option>
                  <option value="today">Today</option>
                  <option value="7d">Last 7 Days</option>
                  <option value="30d">Last 30 Days</option>
                  <option value="month">This Month</option>
                  <option value="fy">This FY</option>
                  <option value="custom">Custom</option>
                </select>
                <button type="submit" className="h-9 px-3.5 rounded-xl bg-[#101827] text-white font-bold">Filter</button>

                <div className="relative">
                  <button type="button" onClick={() => setShowColMenu((v) => !v)} className="h-9 px-3 rounded-xl border font-bold inline-flex items-center gap-1">
                    <Columns3 className="w-3.5 h-3.5" /> Columns
                  </button>
                  {showColMenu && (
                    <div className="absolute right-0 mt-1 w-44 bg-white border rounded-xl shadow-lg p-2 z-30 space-y-1">
                      {Object.keys(visibleCols).map((colKey) => (
                        <label key={colKey} className="flex items-center gap-2 px-2 py-1 hover:bg-slate-50 rounded text-[11px] font-semibold capitalize">
                          <input type="checkbox" checked={visibleCols[colKey]} onChange={(e) => setVisibleCols({ ...visibleCols, [colKey]: e.target.checked })} />
                          <span>{colKey}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <button type="button" onClick={saveCurrentFilterView} className="h-9 px-3 rounded-xl border font-bold inline-flex items-center gap-1" title="Save Filter View">
                  <Bookmark className="w-3.5 h-3.5 text-[#12B8A6]" /> Save View
                </button>
              </form>

              {savedViews.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                  <span className="text-[10px] font-bold uppercase text-[#64748B]">Saved Views:</span>
                  {savedViews.map((v) => (
                    <button key={v.id} type="button" onClick={() => applySavedView(v)} className="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-[11px] font-bold">
                      {v.name}
                    </button>
                  ))}
                </div>
              )}

              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t bg-emerald-50/70 px-3 py-2 rounded-xl">
                  <span className="font-bold text-[#101827]">{selectedIds.length} record(s) selected</span>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => handleBulkAction('ACTIVATE')} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold">Bulk Activate</button>
                    <button type="button" onClick={() => handleBulkAction('DEACTIVATE')} className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold">Bulk Deactivate</button>
                  </div>
                </div>
              )}
            </div>

            {/* Data Table */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-[#64748B] border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 w-8">
                        <input
                          type="checkbox"
                          checked={records.length > 0 && selectedIds.length === records.length}
                          onChange={(e) => setSelectedIds(e.target.checked ? records.map((r) => r.id) : [])}
                        />
                      </th>
                      {visibleCols.code && <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('code')}>Code <ArrowUpDown className="w-3 h-3 inline" /></th>}
                      {visibleCols.title && <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('title')}>Name / Title <ArrowUpDown className="w-3 h-3 inline" /></th>}
                      {visibleCols.subtitle && <th className="px-3 py-2.5">Detail / Parent</th>}
                      {visibleCols.category && <th className="px-3 py-2.5">Category</th>}
                      {visibleCols.status && <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('status')}>Status <ArrowUpDown className="w-3 h-3 inline" /></th>}
                      {visibleCols.metrics && <th className="px-3 py-2.5">Metrics</th>}
                      {visibleCols.date && <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('createdAt')}>Date <ArrowUpDown className="w-3 h-3 inline" /></th>}
                      <th className="px-3 py-2.5 text-right">Actions (View / Edit / Delete)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr><td colSpan={9} className="px-4 py-8 text-center text-[#64748B]">Loading records...</td></tr>
                    ) : records.length === 0 ? (
                      <tr><td colSpan={9} className="px-4 py-8 text-center text-[#64748B]">No matching records found.</td></tr>
                    ) : records.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(r.id)}
                            onChange={(e) => setSelectedIds((prev) => (e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id)))}
                          />
                        </td>
                        {visibleCols.code && <td className="px-3 py-2.5 font-mono font-bold text-[#101827]">{r.code}</td>}
                        {visibleCols.title && <td className="px-3 py-2.5 font-semibold text-[#101827]">{r.title}</td>}
                        {visibleCols.subtitle && <td className="px-3 py-2.5 text-[#475569]">{r.subtitle}</td>}
                        {visibleCols.category && <td className="px-3 py-2.5">{r.category}</td>}
                        {visibleCols.status && (
                          <td className="px-3 py-2.5">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              r.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' :
                              r.status === 'INACTIVE' || r.status === 'DELETED' ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-[#101827]'
                            }`}>
                              {r.status}
                            </span>
                          </td>
                        )}
                        {visibleCols.metrics && <td className="px-3 py-2.5 text-[#475569]">{r.metrics}</td>}
                        {visibleCols.date && <td className="px-3 py-2.5 text-[#64748B]">{new Date(r.createdAt).toLocaleDateString()}</td>}
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button type="button" onClick={() => openInspect(r)} className="px-2 py-1 rounded-lg border border-slate-200 hover:bg-[#101827] hover:text-white font-bold inline-flex items-center gap-1">
                              <Eye className="w-3 h-3" /> View
                            </button>
                            {tableMeta.canEdit && (
                              <button type="button" onClick={() => openEditModal(r)} className="px-2 py-1 rounded-lg border border-[#12B8A6]/60 bg-[#12B8A6]/10 text-[#0F766E] hover:bg-[#12B8A6] hover:text-[#101827] font-bold inline-flex items-center gap-1">
                                <Pencil className="w-3 h-3" /> Edit
                              </button>
                            )}
                            {tableMeta.deleteMode !== 'IMMUTABLE_LEGAL' ? (
                              <button type="button" onClick={() => { setModalError(''); setDeleteReason(''); setDeleteTarget(r); }} className="px-2 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-bold inline-flex items-center gap-1">
                                <Trash2 className="w-3 h-3" /> Delete
                              </button>
                            ) : (
                              <button type="button" onClick={() => { setModalError(''); setDeleteTarget(r); }} className="px-2 py-1 rounded-lg border border-amber-200 text-amber-800 hover:bg-amber-50 font-bold inline-flex items-center gap-1" title="Retention Protected">
                                <ShieldAlert className="w-3 h-3" /> Guard
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-[#64748B]">Showing {records.length} of {totalRecords} records (Page {page})</span>
                <div className="flex items-center gap-2">
                  <button disabled={page <= 1} onClick={() => { setPage(page - 1); loadRecords(activeDataset, page - 1); }} className="px-3 py-1 rounded-lg border disabled:opacity-40 font-bold">Prev</button>
                  <button disabled={page * 20 >= totalRecords} onClick={() => { setPage(page + 1); loadRecords(activeDataset, page + 1); }} className="px-3 py-1 rounded-lg border disabled:opacity-40 font-bold">Next</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW MODE 2: READ-ONLY SCHEMA & STRUCTURE INSPECTOR */}
      {viewMode === 'schema' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-[#101827]">PostgreSQL &amp; Prisma Schema Inspector ({schemaData.totalModels} Models)</h2>
              <p className="text-[#64748B]">Strictly read-only structure inspection (columns, data types, keys, relationships, sizes). Schema alterations occur exclusively via controlled Prisma migrations.</p>
            </div>
            <input value={schemaSearch} onChange={(e) => setSchemaSearch(e.target.value)} placeholder="Search table name..." className="h-9 px-3 rounded-xl border w-64" />
          </div>

          <div className="space-y-2">
            {(schemaData.models || []).map((mod) => (
              <div key={mod.tableName} className="border rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandedModel(expandedModel === mod.tableName ? null : mod.tableName)}
                  className="w-full px-4 py-3 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-slate-100"
                >
                  <div className="flex items-center gap-2">
                    <HardDrive className="w-3.5 h-3.5 text-[#12B8A6]" />
                    <span className="font-mono font-extrabold text-[#101827]">{mod.tableName}</span>
                    <span className="px-2 py-0.5 rounded bg-white border text-[10px] font-bold">{mod.columnCount} cols</span>
                    <span className="px-2 py-0.5 rounded bg-white border text-[10px] font-bold">{mod.relationships.length} relations</span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-mono text-[#64748B]">
                    <span>~{mod.estimatedRows} rows</span>
                    <span>{fmtBytes(mod.tableSizeBytes)}</span>
                  </div>
                </button>
                {expandedModel === mod.tableName && (
                  <div className="p-4 grid md:grid-cols-2 gap-4 bg-white border-t">
                    <div>
                      <div className="font-extrabold mb-2">Columns &amp; Constraints</div>
                      <table className="w-full text-[11px] border">
                        <thead className="bg-slate-50 border-b"><tr><th className="p-1.5 text-left">Column</th><th className="p-1.5 text-left">Type</th><th className="p-1.5 text-left">Keys</th></tr></thead>
                        <tbody className="divide-y">
                          {mod.columns.map((c) => (
                            <tr key={c.name}>
                              <td className="p-1.5 font-mono font-bold">{c.name}</td>
                              <td className="p-1.5">{c.type}{c.isRequired ? '' : '?'}</td>
                              <td className="p-1.5">{c.isId ? 'PK ' : ''}{c.isUnique ? 'UNIQUE' : ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div>
                      <div className="font-extrabold mb-2">Relationships &amp; Foreign Keys</div>
                      <div className="space-y-1 text-[11px]">
                        {mod.relationships.map((rel) => (
                          <div key={rel.fieldName} className="p-2 rounded bg-slate-50 border flex justify-between">
                            <span><b>{rel.fieldName}</b> → {rel.targetModel} {rel.isList ? '(1:N)' : '(N:1)'}</span>
                            <span className="font-mono text-[#64748B]">{rel.foreignKeyFields.join(', ')}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW MODE 3: CSV / EXCEL IMPORT + PREVIEW + HISTORY */}
      {viewMode === 'import' && (
        <div className="grid lg:grid-cols-2 gap-5 text-xs">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-extrabold text-[#101827]">Bulk Import CSV / Excel into {tableMeta.label || activeDataset}</h2>
            <p className="text-[#64748B]">Select a table in Table Explorer first. Required fields are validated &amp; duplicate keys skipped inside a PostgreSQL transaction.</p>
            <input type="file" accept=".csv,.xlsx,.xls" onChange={(e) => setImportFile(e.target.files?.[0] || null)} className="block w-full border rounded-xl p-2" />
            <div className="text-[11px] font-bold text-[#64748B]">Or paste CSV rows directly (first line = headers):</div>
            <textarea rows={5} value={importCsvText} onChange={(e) => setImportCsvText(e.target.value)} placeholder="name,email,portalInterest&#10;Rajesh Sharma,raj@demo.in,BILLNITI" className="w-full p-3 rounded-xl border font-mono" />
            <div className="flex gap-2">
              <button type="button" onClick={() => handleImportPreview(true)} className="px-4 py-2 rounded-xl bg-[#101827] text-white font-bold">Validate &amp; Preview</button>
              {importPreview && importPreview.totalRows > 0 && (
                <button type="button" onClick={() => handleImportPreview(false)} className="px-4 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Confirm &amp; Import Now</button>
              )}
            </div>
            {importPreview && (
              <div className="p-3 rounded-xl bg-slate-50 border space-y-2">
                <div className="font-bold">Preview: {importPreview.totalRows} rows • {importPreview.errorCount} validation error(s)</div>
                {importPreview.errors?.length > 0 && (
                  <pre className="text-rose-700 text-[10px] overflow-x-auto">{JSON.stringify(importPreview.errors, null, 2)}</pre>
                )}
                <pre className="text-[10px] overflow-x-auto">{JSON.stringify(importPreview.previewRows, null, 2)}</pre>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-extrabold text-[#101827]">Import History</h2>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {importHistory.map((h) => (
                <div key={h.id} className="p-3 rounded-xl border bg-slate-50 flex justify-between">
                  <div>
                    <div className="font-bold">{h.fileName} ({h.datasetKey})</div>
                    <div className="text-[11px] text-[#64748B]">By {h.importedBy} • Imported: {h.importedCount} • Skipped: {h.skippedCount}</div>
                  </div>
                  <span className="text-[10px] text-[#64748B]">{new Date(h.createdAt).toLocaleString()}</span>
                </div>
              ))}
              {importHistory.length === 0 && <div className="text-[#64748B]">No bulk imports recorded yet.</div>}
            </div>
          </div>
        </div>
      )}

      {/* VIEW MODE 4: DATABASE ACTIVITY HISTORY (BEFORE / AFTER DIFFS) */}
      {viewMode === 'history' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
          <div className="px-4 py-3 border-b font-extrabold flex items-center gap-2"><Activity className="w-4 h-4 text-[#12B8A6]" /> Immutable Database Operations Audit Trail</div>
          <table className="w-full text-left">
            <thead className="bg-slate-50 text-[10px] uppercase text-[#64748B] border-b">
              <tr>
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Admin / Staff</th>
                <th className="px-4 py-2.5">Portal</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Target ID</th>
                <th className="px-4 py-2.5">Previous → New Values (Secrets Masked)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {dbHistory.map((h) => (
                <tr key={h.id}>
                  <td className="px-4 py-2.5 whitespace-nowrap">{new Date(h.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-2.5 font-bold">{h.actorName}</td>
                  <td className="px-4 py-2.5">{h.portalKey}</td>
                  <td className="px-4 py-2.5 font-mono">{h.action}</td>
                  <td className="px-4 py-2.5 font-mono text-[10px]">{h.targetId || '—'}</td>
                  <td className="px-4 py-2.5 font-mono text-[10px] max-w-md truncate">{JSON.stringify(h.detailsJson)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* INSPECT DRAWER + RECORD HISTORY */}
      {detailRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <div className="w-full max-w-xl bg-white h-full overflow-y-auto p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <div className="text-[11px] font-mono text-[#0F766E] font-bold">{detailRow.code} • {detailRow.id}</div>
                <h3 className="text-base font-extrabold text-[#101827]">{detailRow.title}</h3>
              </div>
              <div className="flex items-center gap-1.5">
                {tableMeta.canEdit && (
                  <button type="button" onClick={() => openEditModal(detailRow)} className="px-3 py-1.5 rounded-lg bg-[#12B8A6] text-[#101827] font-extrabold inline-flex items-center gap-1">
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                )}
                <button type="button" onClick={() => toggleDeactivate(detailRow)} className="px-3 py-1.5 rounded-lg border font-bold">
                  {detailRow.status === 'ACTIVE' ? 'Deactivate' : 'Restore'}
                </button>
                <button type="button" onClick={() => setDetailRow(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
              </div>
            </div>

            <div>
              <div className="font-bold uppercase text-[10px] text-[#64748B] mb-1">Database Record JSON</div>
              <pre className="p-3 rounded-xl bg-slate-900 text-emerald-300 text-[11px] overflow-x-auto">{JSON.stringify(detailRow.raw, null, 2)}</pre>
            </div>

            <div>
              <div className="font-bold uppercase text-[10px] text-[#64748B] mb-1">Record Change History ({detailHistory.length})</div>
              <div className="space-y-2">
                {detailHistory.map((h) => (
                  <div key={h.id} className="p-2.5 rounded-xl bg-slate-50 border text-[11px]">
                    <div className="flex justify-between font-bold"><span>{h.action}</span><span>{new Date(h.createdAt).toLocaleString()}</span></div>
                    <div className="text-[#64748B]">By {h.actorName}</div>
                    <pre className="mt-1 text-[10px] overflow-x-auto">{JSON.stringify(h.detailsJson, null, 2)}</pre>
                  </div>
                ))}
                {detailHistory.length === 0 && <div className="text-[#64748B]">No prior edits recorded for this record.</div>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CREATE RECORD MODAL */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateSubmit} className="w-full max-w-lg bg-white rounded-2xl p-6 space-y-3 text-xs max-h-[85vh] overflow-y-auto shadow-2xl">
            <div className="flex items-start justify-between border-b pb-3">
              <h3 className="text-base font-extrabold">Add New Record — {tableMeta.label}</h3>
              <button type="button" onClick={() => setCreateOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            {modalError && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{modalError}</div>}
            {(tableMeta.createFields || []).map((f) => (
              <div key={f.key}>
                <label className="block font-bold mb-1">{f.label}{f.required ? ' *' : ''}</label>
                {f.type === 'relation' ? (
                  <select required={f.required} value={createValues[f.key] ?? ''} onChange={(e) => setCreateValues({ ...createValues, [f.key]: e.target.value })} className="w-full h-10 px-3 rounded-xl border">
                    <option value="">Select {f.label}...</option>
                    {(relationOpts[f.relationDataset] || []).map((opt) => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
                  </select>
                ) : f.type === 'select' ? (
                  <select value={createValues[f.key] ?? ''} onChange={(e) => setCreateValues({ ...createValues, [f.key]: e.target.value })} className="w-full h-10 px-3 rounded-xl border">
                    {(f.options || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                  </select>
                ) : f.type === 'textarea' ? (
                  <textarea required={f.required} rows={3} value={createValues[f.key] ?? ''} onChange={(e) => setCreateValues({ ...createValues, [f.key]: e.target.value })} className="w-full p-3 rounded-xl border" />
                ) : (
                  <input required={f.required} value={createValues[f.key] ?? ''} onChange={(e) => setCreateValues({ ...createValues, [f.key]: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
                )}
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">{busy ? 'Saving...' : 'Create Record'}</button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT RECORD MODAL */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEdit} className="w-full max-w-lg bg-white rounded-2xl p-6 space-y-3 text-xs max-h-[85vh] overflow-y-auto shadow-2xl">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <div className="text-[10px] font-mono text-[#0F766E] font-bold">{editTarget.code} • {editTarget.id}</div>
                <h3 className="text-base font-extrabold text-[#101827]">Edit Record</h3>
              </div>
              <button type="button" onClick={() => setEditTarget(null)}><X className="w-4 h-4" /></button>
            </div>
            {modalError && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{modalError}</div>}
            {(tableMeta.editFields || []).map((f) => (
              <div key={f.key}>
                {f.type === 'boolean' ? (
                  <label className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border font-bold cursor-pointer">
                    <input type="checkbox" checked={Boolean(editValues[f.key])} onChange={(e) => setEditValues({ ...editValues, [f.key]: e.target.checked })} />
                    <span>{f.label}</span>
                  </label>
                ) : f.type === 'select' ? (
                  <div>
                    <label className="block font-bold mb-1">{f.label}</label>
                    <select value={editValues[f.key] ?? ''} onChange={(e) => setEditValues({ ...editValues, [f.key]: e.target.value })} className="w-full h-10 px-3 rounded-xl border">
                      {(f.options || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  </div>
                ) : f.type === 'textarea' ? (
                  <div>
                    <label className="block font-bold mb-1">{f.label}</label>
                    <textarea rows={3} value={editValues[f.key] ?? ''} onChange={(e) => setEditValues({ ...editValues, [f.key]: e.target.value })} className="w-full p-3 rounded-xl border" />
                  </div>
                ) : (
                  <div>
                    <label className="block font-bold mb-1">{f.label}</label>
                    <input type={f.type === 'number' ? 'number' : 'text'} value={editValues[f.key] ?? ''} onChange={(e) => setEditValues({ ...editValues, [f.key]: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
                  </div>
                )}
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">{busy ? 'Saving...' : 'Save Changes'}</button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE / DEACTIVATE / LEGAL RETENTION CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleConfirmDelete} className="w-full max-w-md bg-white rounded-2xl p-6 space-y-3 text-xs shadow-2xl">
            <h3 className="text-base font-extrabold text-rose-700">Confirm Database Action</h3>
            <div className="p-3 rounded-xl bg-slate-50 border space-y-1">
              <div><strong>Table:</strong> {tableMeta.label}</div>
              <div><strong>Record:</strong> {deleteTarget.title} ({deleteTarget.code})</div>
              <div className="font-mono text-[10px] text-[#64748B]">ID: {deleteTarget.id}</div>
            </div>
            {tableMeta.deleteMode === 'IMMUTABLE_LEGAL' ? (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                This table contains legally retained accounting, GST/TDS, audit, invoice, or payroll records. Permanent deletion is blocked — use Edit to void, cancel, or archive status safely.
              </div>
            ) : (
              <>
                <p className="text-[#475569]">
                  {tableMeta.deleteMode === 'SOFT_ACTIVE' || tableMeta.deleteMode === 'SOFT_DELETE'
                    ? 'This action softly deactivates the record while preserving linked audit & financial history.'
                    : 'This will permanently delete the record if no child records depend on it.'}
                </p>
                <input placeholder="Reason for audit trail" value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} className="w-full h-10 px-3 rounded-xl border" />
              </>
            )}
            {modalError && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{modalError}</div>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              {tableMeta.deleteMode !== 'IMMUTABLE_LEGAL' && (
                <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-rose-600 text-white font-extrabold">
                  {busy ? 'Processing...' : tableMeta.deleteMode === 'SAFE_DELETE' ? 'Confirm Delete' : 'Confirm Soft Deactivate'}
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </SuperAdminLayout>
  );
}
