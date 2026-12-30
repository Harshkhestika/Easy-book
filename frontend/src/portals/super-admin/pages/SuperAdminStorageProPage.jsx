import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertTriangle, HardDrive, Plus, ShieldCheck } from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { fmtStorageMb, PORTAL_META, PortalSwitcherBar } from '../components/SuperAdminPortalTabs.jsx';
import { saApi } from '../services/superAdminApi.js';

export default function SuperAdminStorageProPage() {
  const { portalKey: paramPortal } = useParams();
  const portalKey = (paramPortal || 'ALL').toUpperCase();

  const [data, setData] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    portalKey: portalKey === 'ALL' ? 'CA_AUDIT' : portalKey,
    ownerEmail: '',
    ownerName: '',
    businessName: '',
    baseAllocatedMb: 1024,
    extraOfferMb: 2048,
    allocationType: 'TEMPORARY',
    durationDays: 30,
    reason: 'Promotional Extra Storage Offer'
  });

  const load = () => {
    saApi.get('/storage/governance', { params: { portal: portalKey } }).then((r) => setData(r.data));
  };

  useEffect(() => {
    load();
  }, [portalKey]);

  const handleAllocate = async (e) => {
    e.preventDefault();
    await saApi.post('/storage/allocations', form);
    setShowModal(false);
    setForm({ ...form, ownerEmail: '', ownerName: '', businessName: '' });
    load();
  };

  const revokeAlloc = async (id) => {
    await saApi.patch(`/storage/allocations/${id}/revoke`);
    load();
  };

  const summary = data?.summary || {};
  const ownerUsage = data?.ownerUsage || [];
  const allocations = data?.allocations || [];
  const portalLabel = PORTAL_META[portalKey]?.label || 'Overall Storage';

  return (
    <SuperAdminLayout
      title={`${portalLabel} — Storage & Quotas`}
      subtitle="Physical file consumption, owner-wise quotas, permanent & expiring extra storage offers"
      breadcrumb={['Storage Management', portalLabel]}
      actions={
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="px-3.5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] text-xs font-extrabold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Allocate Storage / Offer
        </button>
      }
    >
      <PortalSwitcherBar basePath="/super-admin/storage-governance" activePortal={portalKey} includeAll />

      {/* Top Storage Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <div className="bg-[#101827] text-white rounded-2xl p-4">
          <div className="text-[10px] uppercase text-slate-400">Physical Storage Used</div>
          <div className="text-lg font-extrabold text-[#12B8A6] mt-1">{fmtStorageMb(summary.physicalUsedMb)}</div>
        </div>
        <div className="bg-white rounded-2xl border p-4">
          <div className="text-[10px] uppercase text-[#64748B]">Total Allocated Quota</div>
          <div className="text-lg font-extrabold mt-1">{fmtStorageMb(summary.totalAllocatedMb)}</div>
        </div>
        <div className="bg-white rounded-2xl border p-4">
          <div className="text-[10px] uppercase text-[#64748B]">Available Remaining</div>
          <div className="text-lg font-extrabold text-emerald-700 mt-1">{fmtStorageMb(summary.availableQuotaMb)}</div>
        </div>
        <div className="bg-white rounded-2xl border p-4">
          <div className="text-[10px] uppercase text-[#64748B]">DB File Records Size</div>
          <div className="text-lg font-extrabold mt-1">{fmtStorageMb((summary.dbTrackedBytes || 0) / (1024 * 1024))}</div>
        </div>
      </div>

      {/* Owner / Business Usage Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto mb-6">
        <div className="px-4 py-3 border-b flex items-center gap-2 text-xs font-extrabold">
          <HardDrive className="w-4 h-4 text-[#12B8A6]" /> Owner &amp; Business Storage Utilization ({ownerUsage.length})
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-[10px] uppercase text-[#64748B] border-b">
            <tr>
              <th className="px-4 py-2.5">Portal</th>
              <th className="px-4 py-2.5">Owner / Business</th>
              <th className="px-4 py-2.5 text-right">Used</th>
              <th className="px-4 py-2.5 text-right">Allocated</th>
              <th className="px-4 py-2.5 text-right">Extra Offer</th>
              <th className="px-4 py-2.5">Quota Status</th>
              <th className="px-4 py-2.5">Expiry</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {ownerUsage.map((o, idx) => (
              <tr key={`${o.portalKey}-${o.businessId || idx}`}>
                <td className="px-4 py-2.5 font-bold">{o.portalKey}</td>
                <td className="px-4 py-2.5"><b>{o.businessName}</b><div className="text-[11px] text-[#64748B]">{o.ownerEmail}</div></td>
                <td className="px-4 py-2.5 text-right font-bold">{fmtStorageMb(o.usedMb)}</td>
                <td className="px-4 py-2.5 text-right">{fmtStorageMb(o.allocatedMb)}</td>
                <td className="px-4 py-2.5 text-right text-[#0F766E] font-bold">{o.extraOfferMb > 0 ? `+${o.extraOfferMb} MB` : '—'}</td>
                <td className="px-4 py-2.5">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                    o.status === 'WITHIN_LIMIT' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                  }`}>
                    {o.status === 'WITHIN_LIMIT' ? <ShieldCheck className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                    {o.status}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-[#64748B]">{o.expiresAt ? new Date(o.expiresAt).toLocaleDateString() : 'Permanent'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Explicit Storage Allocations & Extra Storage Grants */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <div className="px-4 py-3 border-b text-xs font-extrabold">Storage Allocations &amp; Promotional Offers ({allocations.length})</div>
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-[10px] uppercase text-[#64748B] border-b">
            <tr>
              <th className="px-4 py-2.5">Portal</th>
              <th className="px-4 py-2.5">Recipient</th>
              <th className="px-4 py-2.5">Type</th>
              <th className="px-4 py-2.5 text-right">Base + Extra</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5">Expires At</th>
              <th className="px-4 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {allocations.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-2.5 font-bold">{a.portalKey}</td>
                <td className="px-4 py-2.5"><b>{a.businessName || a.ownerName}</b><div className="text-[11px] text-[#64748B]">{a.ownerEmail}</div></td>
                <td className="px-4 py-2.5">{a.allocationType}</td>
                <td className="px-4 py-2.5 text-right font-bold">{a.baseAllocatedMb} + {a.extraOfferMb} MB</td>
                <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded-full bg-slate-100 font-bold text-[10px]">{a.status}</span></td>
                <td className="px-4 py-2.5">{a.expiresAt ? new Date(a.expiresAt).toLocaleDateString() : 'Never'}</td>
                <td className="px-4 py-2.5 text-right">
                  {a.status === 'ACTIVE' && (
                    <button type="button" onClick={() => revokeAlloc(a.id)} className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-bold hover:bg-rose-50">Revoke</button>
                  )}
                </td>
              </tr>
            ))}
            {allocations.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-6 text-center text-[#64748B]">No custom storage allocations created yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleAllocate} className="w-full max-w-lg bg-white rounded-2xl p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold">Allocate Storage or Extra Storage Offer</h3>
            <div className="grid grid-cols-2 gap-3">
              <select value={form.portalKey} onChange={(e) => setForm({ ...form, portalKey: e.target.value })} className="h-10 px-3 rounded-xl border">
                <option value="CA_AUDIT">CA_AUDIT</option>
                <option value="WAREHOUSE_ERP">WAREHOUSE_ERP</option>
                <option value="BILLNITI">BILLNITI</option>
                <option value="PUBLIC_WEBSITE">PUBLIC_WEBSITE</option>
              </select>
              <select value={form.allocationType} onChange={(e) => setForm({ ...form, allocationType: e.target.value })} className="h-10 px-3 rounded-xl border">
                <option value="TEMPORARY">Temporary Offer (Expirable)</option>
                <option value="PERMANENT">Permanent Quota Upgrade</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="Owner Name *" value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} className="h-10 px-3 rounded-xl border" />
              <input required type="email" placeholder="Owner Email *" value={form.ownerEmail} onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })} className="h-10 px-3 rounded-xl border" />
            </div>
            <input placeholder="Business / Workspace Name" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <div className="grid grid-cols-3 gap-3">
              <div><label className="text-[10px] font-bold">Base (MB)</label><input type="number" value={form.baseAllocatedMb} onChange={(e) => setForm({ ...form, baseAllocatedMb: Number(e.target.value) })} className="w-full h-10 px-3 rounded-xl border" /></div>
              <div><label className="text-[10px] font-bold">Extra Offer (MB)</label><input type="number" value={form.extraOfferMb} onChange={(e) => setForm({ ...form, extraOfferMb: Number(e.target.value) })} className="w-full h-10 px-3 rounded-xl border" /></div>
              <div><label className="text-[10px] font-bold">Days (if Temp)</label><input type="number" value={form.durationDays} onChange={(e) => setForm({ ...form, durationDays: Number(e.target.value) })} className="w-full h-10 px-3 rounded-xl border" /></div>
            </div>
            <input placeholder="Reason / Reference" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Save Allocation</button>
            </div>
          </form>
        </div>
      )}
    </SuperAdminLayout>
  );
}
