import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  Download,
  Filter,
  RotateCcw,
  Save,
  Trash2,
  X
} from 'lucide-react';
import { downloadProFile, proApi } from '../../services/proApi.js';

export function ExportMenu({ basePath, params = {}, filenamePrefix = 'export', includeZip = false, label = 'Export' }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  const buildQs = () => {
    const sp = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== 'ALL') {
        sp.set(k, String(v));
      }
    });
    const str = sp.toString();
    return str ? `?${str}` : '';
  };

  const triggerDownload = async (fmt) => {
    setOpen(false);
    setBusy(fmt);
    setErr('');
    try {
      const qs = buildQs();
      if (fmt === 'zip') {
        await downloadProFile(`${basePath}-zip${qs}`, `${filenamePrefix}.zip`);
      } else {
        await downloadProFile(`${basePath}/${fmt}${qs}`, `${filenamePrefix}.${fmt}`);
      }
    } catch (e) {
      setErr(e.response?.data?.error?.message || `Failed to export ${fmt.toUpperCase()}`);
      setTimeout(() => setErr(''), 4000);
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="relative inline-block text-left">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        disabled={Boolean(busy)}
        className="h-9 px-3.5 rounded-xl bg-[#101827] hover:bg-[#17243A] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 transition"
      >
        <Download className="w-3.5 h-3.5 text-[#12B8A6]" />
        {busy ? `Exporting ${busy.toUpperCase()}...` : label}
        <ChevronDown className="w-3.5 h-3.5 opacity-75" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-1.5 w-44 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-40 text-xs">
            <button type="button" onClick={() => triggerDownload('pdf')} className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-semibold text-[#101827]">
              Download PDF
            </button>
            <button type="button" onClick={() => triggerDownload('xlsx')} className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-semibold text-[#101827]">
              Download Excel (.xlsx)
            </button>
            <button type="button" onClick={() => triggerDownload('csv')} className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-semibold text-[#101827]">
              Download CSV
            </button>
            {includeZip && (
              <button type="button" onClick={() => triggerDownload('zip')} className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-semibold text-[#12B8A6] border-t border-slate-100">
                Download ZIP Archive
              </button>
            )}
          </div>
        </>
      )}

      {err && (
        <div className="absolute right-0 mt-1 w-60 p-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700 z-40 shadow">
          {err}
        </div>
      )}
    </div>
  );
}

export function ProFilterBar({
  moduleKey,
  filters,
  onChange,
  onReset,
  searchPlaceholder = 'Search...',
  children,
  rightActions
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [savedList, setSavedList] = useState([]);
  const [saveName, setSaveName] = useState('');
  const [showSaveInput, setShowSaveInput] = useState(false);

  const loadSaved = () => {
    if (!moduleKey) return;
    proApi.get('/saved-filters', { params: { module: moduleKey } })
      .then((r) => setSavedList(r.data || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadSaved();
  }, [moduleKey]);

  const activeChips = Object.entries(filters || {}).filter(
    ([k, v]) => !['page', 'limit', 'sortBy', 'sortDir', 'search'].includes(k) && v !== '' && v !== 'ALL' && v !== null && v !== undefined
  );

  const handleSaveView = async (e) => {
    e.preventDefault();
    if (!saveName.trim() || !moduleKey) return;
    await proApi.post('/saved-filters', {
      module: moduleKey,
      name: saveName.trim(),
      filtersJson: filters
    });
    setSaveName('');
    setShowSaveInput(false);
    loadSaved();
  };

  const handleDeleteSaved = async (id) => {
    await proApi.delete(`/saved-filters/${id}`);
    loadSaved();
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2.5">
        <input
          value={filters.search || ''}
          onChange={(e) => onChange({ ...filters, search: e.target.value, page: 1 })}
          placeholder={searchPlaceholder}
          className="flex-1 min-w-[200px] h-9 px-3 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#12B8A6]"
        />

        {children && (
          <button
            type="button"
            onClick={() => setDrawerOpen(!drawerOpen)}
            className={`h-9 px-3.5 rounded-xl border font-bold inline-flex items-center gap-1.5 transition ${
              drawerOpen || activeChips.length
                ? 'border-[#12B8A6] bg-[#12B8A6]/10 text-[#101827]'
                : 'border-slate-300 text-[#17243A] hover:bg-slate-50'
            }`}
          >
            <Filter className="w-3.5 h-3.5" /> Filters {activeChips.length > 0 ? `(${activeChips.length})` : ''}
          </button>
        )}

        {moduleKey && savedList.length > 0 && (
          <select
            value=""
            onChange={(e) => {
              const found = savedList.find((s) => s.id === e.target.value);
              if (found?.filtersJson) onChange({ ...found.filtersJson, page: 1 });
            }}
            className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white font-semibold text-[#17243A]"
          >
            <option value="">Saved Views ({savedList.length})</option>
            {savedList.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        )}

        {moduleKey && (
          <button
            type="button"
            onClick={() => setShowSaveInput(!showSaveInput)}
            className="h-9 px-3 rounded-xl border border-slate-300 text-[#17243A] font-semibold inline-flex items-center gap-1 hover:bg-slate-50"
            title="Save Current Filter View"
          >
            <Bookmark className="w-3.5 h-3.5 text-[#D6B46A]" /> Save View
          </button>
        )}

        {(activeChips.length > 0 || filters.search) && (
          <button
            type="button"
            onClick={onReset}
            className="h-9 px-3 rounded-xl border border-slate-200 text-slate-600 hover:text-rose-700 font-semibold inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Clear All
          </button>
        )}

        {rightActions}
      </div>

      {showSaveInput && (
        <form onSubmit={handleSaveView} className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <input
            required
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder="Filter view name (e.g. Unreconciled Bank / High Value Sales)"
            className="flex-1 min-w-[220px] h-8 px-2.5 rounded-lg border border-slate-300"
          />
          <button type="submit" className="px-3 h-8 rounded-lg bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center gap-1">
            <Save className="w-3.5 h-3.5" /> Save Filter
          </button>
          {savedList.map((s) => (
            <span key={s.id} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-[11px]">
              {s.name}
              <button type="button" onClick={() => handleDeleteSaved(s.id)} className="text-rose-500 hover:text-rose-700">
                <Trash2 className="w-3 h-3" />
              </button>
            </span>
          ))}
        </form>
      )}

      {drawerOpen && children && (
        <div className="pt-3 border-t border-slate-100 grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {children}
        </div>
      )}

      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {activeChips.map(([k, v]) => (
            <span key={k} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#101827] text-white text-[11px] font-semibold">
              <span>{k}: {String(v)}</span>
              <button
                type="button"
                onClick={() => onChange({ ...filters, [k]: k.includes('Type') || k === 'status' || k === 'category' ? 'ALL' : '', page: 1 })}
                className="hover:text-[#12B8A6]"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
