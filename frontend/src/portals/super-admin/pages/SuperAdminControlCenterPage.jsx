import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Megaphone, ShieldAlert, Sliders, ToggleLeft, ToggleRight } from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { PORTAL_META, PortalSwitcherBar } from '../components/SuperAdminPortalTabs.jsx';
import { saApi } from '../services/superAdminApi.js';

export default function SuperAdminControlCenterPage() {
  const { portalKey: paramPortal } = useParams();
  const portalKey = (paramPortal || 'CA_AUDIT').toUpperCase();

  const [portalData, setPortalData] = useState(null);
  const [saving, setSaving] = useState(false);
  const [bannerMsg, setBannerMsg] = useState('');
  const [maintMsg, setMaintMsg] = useState('');
  const [toast, setToast] = useState('');

  const load = () => {
    saApi.get(`/portals/${portalKey}`).then((r) => {
      setPortalData(r.data);
      setBannerMsg(r.data.portal?.announcementText || '');
      setMaintMsg(r.data.portal?.maintenanceMessage || '');
    });
  };

  useEffect(() => {
    load();
  }, [portalKey]);

  const toggleFlag = async (field, val) => {
    setSaving(true);
    try {
      await saApi.patch(`/portals/${portalKey}`, { [field]: val });
      setToast(`Updated ${field} on ${portalKey}`);
      load();
    } finally {
      setSaving(false);
    }
  };

  const saveMessages = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saApi.patch(`/portals/${portalKey}`, {
        announcementText: bannerMsg,
        maintenanceMessage: maintMsg
      });
      setToast('Portal banners & messages saved');
      load();
    } finally {
      setSaving(false);
    }
  };

  const toggleModule = async (mod, field) => {
    await saApi.patch(`/modules/${mod.id}`, { [field]: !mod[field] });
    setToast(`Updated module ${mod.name}`);
    load();
  };

  const p = portalData?.portal;
  const modules = portalData?.modules || [];
  const logs = portalData?.recentLogs || [];
  const portalLabel = PORTAL_META[portalKey]?.label || portalKey;

  const controls = p ? [
    { key: 'isEnabled', label: 'Portal Status (Master Switch)', desc: 'Enable or temporarily disable access to this portal.', val: p.isEnabled },
    { key: 'allowRegistration', label: 'Registration Status', desc: 'Allow or close new workspace/user signups.', val: p.allowRegistration },
    { key: 'allowLogin', label: 'Login Availability', desc: 'Pause or allow user sign-ins cleanly.', val: p.allowLogin },
    { key: 'maintenanceMode', label: 'Maintenance Mode', desc: 'Show scheduled maintenance notice across portal routes.', val: p.maintenanceMode },
    { key: 'showOnHomepage', label: 'Homepage Showcase Visibility', desc: 'Display this portal card on the public website.', val: p.showOnHomepage },
    { key: 'trialEnabled', label: 'Trial Access Availability', desc: 'Allow eligible new accounts to start a trial period.', val: p.trialEnabled },
    { key: 'subscriptionRequired', label: 'Enforce Subscription Requirement', desc: 'Require an active paid/trial plan for access.', val: p.subscriptionRequired },
    { key: 'announcementActive', label: 'Portal Announcement Banner', desc: 'Display top announcement strip when active.', val: p.announcementActive }
  ] : [];

  return (
    <SuperAdminLayout
      title={`${portalLabel} — Control Center`}
      subtitle="Live portal availability, registration & login controls, maintenance mode, module toggles & change history"
      breadcrumb={['Control Center', portalLabel]}
    >
      <PortalSwitcherBar basePath="/super-admin/control" activePortal={portalKey} />

      {toast && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {toast}
        </div>
      )}

      {/* Control Switches */}
      <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        {controls.map((c) => (
          <div key={c.key} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#101827]">{c.label}</span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => toggleFlag(c.key, !c.val)}
                  className={`p-1 rounded-lg transition ${c.val ? 'text-[#12B8A6]' : 'text-slate-400'}`}
                >
                  {c.val ? <ToggleRight className="w-6 h-6" /> : <ToggleLeft className="w-6 h-6" />}
                </button>
              </div>
              <p className="text-[11px] text-[#64748B] mt-1">{c.desc}</p>
            </div>
            <div className={`text-[10px] font-bold uppercase ${c.val ? 'text-emerald-700' : 'text-slate-500'}`}>
              Current: {c.val ? 'ENABLED' : 'DISABLED'}
            </div>
          </div>
        ))}
      </div>

      {/* Banners & Messages */}
      <form onSubmit={saveMessages} className="bg-white rounded-2xl border border-slate-200 p-5 mb-5 space-y-3 text-xs">
        <div className="flex items-center gap-2 font-extrabold text-sm text-[#101827]">
          <Megaphone className="w-4 h-4 text-[#12B8A6]" /> Portal Announcement &amp; Maintenance Copy
        </div>
        <div className="grid md:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold mb-1">Announcement Text</label>
            <input value={bannerMsg} onChange={(e) => setBannerMsg(e.target.value)} placeholder="e.g. New GST 2026 Compliance Update is now live!" className="w-full h-10 px-3 rounded-xl border" />
          </div>
          <div>
            <label className="block font-bold mb-1">Maintenance Notice Message</label>
            <input value={maintMsg} onChange={(e) => setMaintMsg(e.target.value)} placeholder="e.g. Scheduled upgrade window in progress." className="w-full h-10 px-3 rounded-xl border" />
          </div>
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#101827] text-white font-bold">Save Portal Messages</button>
        </div>
      </form>

      {/* Module Toggles & Control History */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center gap-2 font-extrabold text-sm mb-3">
            <Sliders className="w-4 h-4 text-[#12B8A6]" /> Portal Modules ({modules.length})
          </div>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {modules.map((m) => (
              <div key={m.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold text-[#101827]">{m.name}</div>
                  <div className="text-[11px] font-mono text-[#64748B]">{m.key} • {m.routePath}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleModule(m, 'isActive')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${m.isActive ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}`}
                  >
                    {m.isActive ? 'Active' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleModule(m, 'isVisible')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${m.isVisible ? 'bg-slate-100 text-[#101827]' : 'bg-slate-50 text-slate-400'}`}
                  >
                    {m.isVisible ? 'Visible' : 'Hidden'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center gap-2 font-extrabold text-sm mb-3">
            <ShieldAlert className="w-4 h-4 text-amber-600" /> Recent Control Changes ({logs.length})
          </div>
          <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
            {logs.map((l) => (
              <div key={l.id} className="p-2.5 rounded-xl bg-slate-50 border flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold">{l.action}</div>
                  <div className="text-[11px] text-[#64748B]">By {l.actorName}</div>
                </div>
                <span className="text-[10px] text-[#64748B]">{new Date(l.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </SuperAdminLayout>
  );
}
