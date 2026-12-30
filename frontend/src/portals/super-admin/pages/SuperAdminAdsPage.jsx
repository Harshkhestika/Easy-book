import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Archive, BarChart3, CheckCircle2, Clock, Copy, Download, ExternalLink, Film,
  FolderKanban, Globe, HardDrive, Image as ImageIcon, Layers, Megaphone, Monitor,
  Pause, Pencil, Play, Plus, RefreshCw, ShieldAlert, Smartphone, Tablet, Trash2, Upload, X
} from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { FOUR_PORTALS, PORTAL_META, fmtInr } from '../components/SuperAdminPortalTabs.jsx';
import { AdContentCard, resolveMediaSrc } from '../../../components/PortalAdSlot.jsx';
import { downloadSaFile, saApi } from '../services/superAdminApi.js';

const AD_TYPES = [
  { key: 'IMAGE', label: '1. Image Ad' },
  { key: 'VIDEO', label: '2. Video Ad' },
  { key: 'PROMO_BANNER', label: '3. Promotional Banner' },
  { key: 'DISCOUNT_OFFER', label: '4. Discount Offer' },
  { key: 'PRODUCT', label: '5. Product Ad' },
  { key: 'SERVICE', label: '6. Service Ad' },
  { key: 'TEXT', label: '7. Text Ad' },
  { key: 'IMAGE_TEXT', label: '8. Image + Text' },
  { key: 'VIDEO_TEXT', label: '9. Video + Text' },
  { key: 'ANNOUNCEMENT', label: '10. Announcement' },
  { key: 'SUBSCRIPTION_PROMO', label: '11. Subscription Promo' },
  { key: 'CUSTOM', label: '12. Custom Ad' }
];

const PLACEMENT_OPTIONS = [
  { key: 'HOMEPAGE_HERO', label: 'Website: Homepage Hero' },
  { key: 'HOMEPAGE', label: 'Website: Homepage Promo' },
  { key: 'HEADER_BANNER', label: 'Website: Header Banner' },
  { key: 'PRODUCT_PAGES', label: 'Website: Product Pages' },
  { key: 'FOOTER', label: 'Website: Footer Promotion' },
  { key: 'DASHBOARD', label: 'Portals: Dashboard Promo Area' },
  { key: 'BILLING_DASHBOARD', label: 'BillNiti: Billing Dashboard' },
  { key: 'SIDEBAR', label: 'Portals: Sidebar Promo Area' },
  { key: 'LOGIN_PAGE', label: 'Portals: Login Page' }
];

const CTA_PRESETS = ['Get Offer', 'Buy Now', 'Register Now', 'Learn More', 'Upgrade Plan', 'Contact Us', 'Download Now', 'View Details', 'Apply Coupon'];
const COLORS = ['#101827', '#12B8A6', '#D6B46A', '#64748B'];

function fmtBytes(b) {
  const n = Number(b || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

const DEFAULT_AD_FORM = (portalKey) => ({
  id: null,
  name: '',
  campaignId: '',
  portalKeys: [portalKey === 'ALL' || portalKey === 'ADSENSE' ? 'PUBLIC_WEBSITE' : portalKey],
  placements: [portalKey === 'PUBLIC_WEBSITE' ? 'HOMEPAGE' : 'DASHBOARD'],
  adType: 'PROMO_BANNER',
  mediaUrl: '',
  mobileMediaUrl: '',
  thumbnailUrl: '',
  desktopMediaId: null,
  mobileMediaId: null,
  videoMediaId: null,
  thumbnailMediaId: null,
  title: '',
  description: '',
  showButton: true,
  ctaText: 'Learn More',
  buttonStyle: 'PRIMARY',
  buttonColor: '#12B8A6',
  destinationUrl: '/quick-billing',
  openInNewTab: false,
  bannerClickable: false,
  includeOffer: false,
  offerJson: {
    offerTitle: '',
    discountPct: '',
    fixedDiscount: '',
    couponCode: '',
    offerDescription: '',
    validFrom: new Date().toISOString().slice(0, 10),
    validUntil: '',
    eligiblePlan: 'ALL',
    userEligibility: 'ALL',
    minPurchase: '',
    maxDiscount: '',
    terms: ''
  },
  styleJson: {
    bgColor: '#FFFFFF',
    textColor: '#101827',
    fontSize: '13px',
    shortDescription: '',
    altText: '',
    mutedAutoplay: true,
    showControls: true,
    videoDurationSec: 15,
    showDesktop: true,
    showTablet: true,
    showMobile: true,
    maxImpressionsPerUser: 0
  },
  priority: 1,
  rotationSeconds: 5,
  displayFrequency: 'ALWAYS',
  startDate: new Date().toISOString().slice(0, 16),
  endDate: '',
  status: 'ACTIVE'
});

export default function SuperAdminAdsPage() {
  const { portalKey: paramPortal } = useParams();
  const navigate = useNavigate();
  const portalKey = (paramPortal || 'CA_AUDIT').toUpperCase();
  const isAdSenseTab = portalKey === 'ADSENSE';

  const [subTab, setSubTab] = useState(isAdSenseTab ? 'adsense' : 'ads'); // ads | campaigns | analytics | storage | adsense
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [ads, setAds] = useState([]);
  const [portalCards, setPortalCards] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [mediaFiles, setMediaFiles] = useState([]);
  const [mediaStats, setMediaStats] = useState({});
  const [adsenseConfigs, setAdsenseConfigs] = useState([]);
  const [adsenseEarnings, setAdsenseEarnings] = useState({});
  const [analytics, setAnalytics] = useState(null);
  const [rotCfg, setRotCfg] = useState({ defaultRotationSeconds: 5, autoRotate: true, manualNav: true, showArrows: true, showIndicators: true, pauseOnHover: true });

  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderStep, setBuilderStep] = useState(1);
  const [previewDevice, setPreviewDevice] = useState('DESKTOP'); // DESKTOP | TABLET | MOBILE
  const [form, setForm] = useState(() => DEFAULT_AD_FORM(portalKey));
  const [toast, setToast] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const [cmpModal, setCmpModal] = useState(false);
  const [cmpForm, setCmpForm] = useState({ name: '', description: '', targetPortals: ['BILLNITI'], budget: 0, startDate: new Date().toISOString().slice(0, 10), endDate: '' });

  const [asForm, setAsForm] = useState({ portalKey: 'PUBLIC_WEBSITE', publisherId: '', isEnabled: false, verificationStatus: 'NOT_CONFIGURED', complianceStatus: 'COMPLIANT', adsTxtContent: '', notes: '' });

  const load = () => {
    saApi.get('/ads', { params: { portal: isAdSenseTab ? 'ALL' : portalKey, status: statusFilter } }).then((r) => {
      setAds(r.data.ads || []);
      setPortalCards(r.data.portalCards || []);
      setCampaigns(r.data.campaigns || []);
      setMediaFiles(r.data.mediaFiles || []);
      setMediaStats(r.data.mediaStats || {});
      setAdsenseConfigs(r.data.adsenseConfigs || []);
      setAdsenseEarnings(r.data.adsenseEarningsSummary || {});
      if (r.data.rotationConfig) setRotCfg(r.data.rotationConfig);
      const foundAs = (r.data.adsenseConfigs || []).find((c) => c.portalKey === asForm.portalKey) || r.data.adsenseConfigs?.[0];
      if (foundAs) setAsForm({ ...foundAs, publisherId: foundAs.publisherId || '', adsTxtContent: foundAs.adsTxtContent || '', notes: foundAs.notes || '' });
    });
  };

  useEffect(() => {
    if (isAdSenseTab) setSubTab('adsense');
    else if (subTab === 'adsense') setSubTab('ads');
    load();
  }, [portalKey, statusFilter]);

  useEffect(() => {
    if (subTab === 'analytics') {
      saApi.get('/ads/analytics').then((r) => setAnalytics(r.data)).catch(() => {});
    }
  }, [subTab]);

  const saveDisplayConfig = async (patch) => {
    const next = { ...rotCfg, ...patch };
    setRotCfg(next);
    await saApi.put('/ads/rotation-config', next);
    setToast('Updated global rotation & display settings.');
  };

  const handleUploadMedia = async (file, targetField, idField, mediaKind = 'IMAGE') => {
    if (!file) return;
    setErrMsg('');
    const fd = new FormData();
    fd.append('file', file);
    fd.append('mediaKind', mediaKind);
    try {
      const { data } = await saApi.post('/ads/media/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      if (targetField && idField) {
        setForm((prev) => ({ ...prev, [targetField]: data.publicUrl, [idField]: data.id }));
      }
      setToast(`Uploaded ${data.fileName} (${fmtBytes(data.fileSize)})`);
      load();
    } catch (err) {
      setErrMsg(err.response?.data?.error?.message || 'Media upload failed');
    }
  };

  const handleSaveAd = async (e) => {
    e.preventDefault();
    setErrMsg('');
    const payload = {
      ...form,
      campaignId: form.campaignId || null,
      offerJson: form.includeOffer ? form.offerJson : {},
      endDate: form.endDate || null
    };
    try {
      if (form.id) await saApi.patch(`/ads/${form.id}`, payload);
      else await saApi.post('/ads', payload);
      setBuilderOpen(false);
      setToast(form.id ? 'Advertisement updated.' : 'Advertisement created & published.');
      load();
    } catch (err) {
      setErrMsg(err.response?.data?.error?.message || 'Failed to save advertisement');
    }
  };

  const openEditAd = (ad) => {
    const hasOffer = Boolean(ad.offerJson && (ad.offerJson.couponCode || ad.offerJson.offerTitle));
    setForm({
      ...DEFAULT_AD_FORM(portalKey),
      ...ad,
      portalKeys: Array.isArray(ad.portalKeysJson) ? ad.portalKeysJson : ['PUBLIC_WEBSITE'],
      placements: Array.isArray(ad.placementsJson) && ad.placementsJson.length ? ad.placementsJson : [ad.placement || 'DASHBOARD'],
      includeOffer: hasOffer,
      offerJson: { ...DEFAULT_AD_FORM(portalKey).offerJson, ...(ad.offerJson || {}) },
      styleJson: { ...DEFAULT_AD_FORM(portalKey).styleJson, ...(ad.styleJson || {}) },
      startDate: ad.startDate ? new Date(ad.startDate).toISOString().slice(0, 16) : '',
      endDate: ad.endDate ? new Date(ad.endDate).toISOString().slice(0, 16) : ''
    });
    setBuilderStep(1);
    setErrMsg('');
    setBuilderOpen(true);
  };

  const changeAdStatus = async (ad, status) => {
    await saApi.patch(`/ads/${ad.id}`, { status });
    setToast(`Advertisement ${ad.adCode} -> ${status}`);
    load();
  };

  const duplicateAd = async (ad) => {
    await saApi.post(`/ads/${ad.id}/duplicate`);
    setToast(`Duplicated ${ad.adCode} as Draft.`);
    load();
  };

  const deleteAd = async (id) => {
    await saApi.delete(`/ads/${id}`);
    load();
  };

  const runLifecycleCheck = async () => {
    const { data } = await saApi.post('/ads/process-lifecycle');
    setToast(`Lifecycle sync: ${data.activatedCount} activated, ${data.expiredCount} expired.`);
    load();
  };

  const saveCampaign = async (e) => {
    e.preventDefault();
    await saApi.post('/ads/campaigns', cmpForm);
    setCmpModal(false);
    setCmpForm({ name: '', description: '', targetPortals: ['BILLNITI'], budget: 0, startDate: new Date().toISOString().slice(0, 10), endDate: '' });
    load();
  };

  const toggleCampaignStatus = async (c) => {
    await saApi.patch(`/ads/campaigns/${c.id}`, { status: c.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' });
    load();
  };

  const deleteMedia = async (m) => {
    setErrMsg('');
    try {
      await saApi.delete(`/ads/media/${m.id}`);
      setToast(`Deleted unused media ${m.fileName}`);
      load();
    } catch (err) {
      setErrMsg(err.response?.data?.error?.message || 'Cannot delete active media');
    }
  };

  const saveAdSense = async (e) => {
    e.preventDefault();
    await saApi.put(`/adsense/${asForm.portalKey}`, asForm);
    setToast(`Saved Google AdSense config for ${asForm.portalKey}.`);
    load();
  };

  return (
    <SuperAdminLayout
      title={subTab === 'adsense' ? 'Google AdSense Configuration' : 'Advertisement & Promotion Control Center'}
      subtitle="Create multi-portal ads (12 types), upload images/videos, attach offers & CTA buttons, schedule & track analytics"
      breadcrumb={['Ad Management', portalKey]}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={runLifecycleCheck} className="px-3 py-2 rounded-xl border bg-white text-xs font-bold inline-flex items-center gap-1 hover:bg-slate-50">
            <RefreshCw className="w-3.5 h-3.5 text-[#12B8A6]" /> Sync Schedules
          </button>
          <button
            type="button"
            onClick={() => { setForm(DEFAULT_AD_FORM(portalKey)); setBuilderStep(1); setErrMsg(''); setBuilderOpen(true); }}
            className="px-4 py-2 rounded-xl bg-[#12B8A6] text-[#101827] text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Create Advertisement
          </button>
        </div>
      }
    >
      {/* A. 4 Portal Advertisement Cards */}
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-5">
        {portalCards.map((pc) => {
          const active = portalKey === pc.portalKey && subTab !== 'adsense';
          return (
            <button
              key={pc.portalKey}
              type="button"
              onClick={() => { setSubTab('ads'); navigate(`/super-admin/ads/${pc.portalKey}`); }}
              className={`text-left rounded-2xl p-4 border transition ${
                active ? 'bg-[#101827] text-white border-[#101827]' : 'bg-white border-slate-200 hover:border-[#12B8A6]'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`text-xs font-extrabold uppercase ${active ? 'text-[#12B8A6]' : 'text-[#101827]'}`}>
                  {PORTAL_META[pc.portalKey]?.label || pc.portalKey}
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${active ? 'bg-white/10 text-white' : 'bg-slate-100'}`}>
                  CTR {pc.ctr}%
                </span>
              </div>
              <div className="grid grid-cols-2 gap-y-1 text-[11px]">
                <div>Total Ads: <b>{pc.totalAds}</b></div>
                <div>Active: <b className="text-emerald-500">{pc.activeAds}</b></div>
                <div>Scheduled: <b>{pc.scheduledAds}</b></div>
                <div>Expired: <b>{pc.expiredAds}</b></div>
                <div>Impressions: <b>{pc.impressions}</b></div>
                <div>Clicks: <b>{pc.clicks}</b></div>
              </div>
              <div className="mt-2 pt-2 border-t border-current/10 text-[10px] flex justify-between opacity-80">
                <span>Active Offers</span>
                <b>{pc.activeOffers}</b>
              </div>
            </button>
          );
        })}
      </div>

      {/* Sub-Section Tabs */}
      <div className="mb-4 flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200 text-xs">
        {[
          { key: 'ads', label: 'Advertisements', icon: Megaphone },
          { key: 'campaigns', label: `Campaigns (${campaigns.length})`, icon: Layers },
          { key: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
          { key: 'storage', label: `Media Storage (${mediaFiles.length})`, icon: HardDrive },
          { key: 'adsense', label: 'Google AdSense (Public Site Only)', icon: Globe }
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setSubTab(t.key);
                if (t.key === 'adsense') navigate('/super-admin/ads/ADSENSE');
                else if (isAdSenseTab) navigate('/super-admin/ads/PUBLIC_WEBSITE');
              }}
              className={`px-3.5 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 transition ${
                subTab === t.key ? 'bg-[#12B8A6] text-[#101827]' : 'text-[#475569] hover:bg-slate-100'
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
      {errMsg && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center justify-between">
          <span className="inline-flex items-center gap-2"><ShieldAlert className="w-4 h-4" /> {errMsg}</span>
          <button type="button" onClick={() => setErrMsg('')}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* TAB 1: ADVERTISEMENTS + DISPLAY/ROTATION CONTROLS */}
      {subTab === 'ads' && (
        <div className="space-y-4">
          {/* Rotation & Display Settings */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5 font-extrabold text-[#101827]">
                <Clock className="w-4 h-4 text-[#12B8A6]" /> Rotation Timer:
              </div>
              {[2, 3, 5, 10].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => saveDisplayConfig({ defaultRotationSeconds: sec })}
                  className={`px-2.5 py-1 rounded-lg font-bold border ${rotCfg.defaultRotationSeconds === sec ? 'bg-[#101827] text-white' : 'bg-slate-50'}`}
                >
                  {sec}s
                </button>
              ))}
              <input type="number" min={1} max={120} value={rotCfg.defaultRotationSeconds} onChange={(e) => setRotCfg({ ...rotCfg, defaultRotationSeconds: Number(e.target.value) })} className="w-16 h-8 px-2 rounded-lg border text-center font-bold" />
              <button type="button" onClick={() => saveDisplayConfig({})} className="px-3 py-1 rounded-lg bg-[#12B8A6] text-[#101827] font-extrabold">Save Timer</button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {[
                { key: 'autoRotate', label: 'Auto Rotate' },
                { key: 'manualNav', label: 'Manual Nav' },
                { key: 'showArrows', label: 'Arrows' },
                { key: 'showIndicators', label: 'Indicators' },
                { key: 'pauseOnHover', label: 'Pause Hover' }
              ].map((opt) => (
                <label key={opt.key} className="inline-flex items-center gap-1 font-semibold">
                  <input type="checkbox" checked={Boolean(rotCfg[opt.key])} onChange={(e) => saveDisplayConfig({ [opt.key]: e.target.checked })} />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Portal Scope & Status Filter */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {['ALL', ...FOUR_PORTALS].map((pk) => (
                <button
                  key={pk}
                  type="button"
                  onClick={() => navigate(`/super-admin/ads/${pk}`)}
                  className={`px-3 py-1.5 rounded-xl font-bold border ${portalKey === pk ? 'bg-[#101827] text-white' : 'bg-white'}`}
                >
                  {pk === 'ALL' ? 'All Portals' : PORTAL_META[pk]?.short}
                </button>
              ))}
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 px-3 rounded-xl border bg-white font-bold">
              <option value="ALL">All Statuses</option>
              {['ACTIVE', 'SCHEDULED', 'PAUSED', 'DRAFT', 'EXPIRED', 'ARCHIVED'].map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
          </div>

          {/* Ad Cards */}
          <div className="grid md:grid-cols-2 gap-4">
            {ads.map((ad) => (
              <div key={ad.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100">{ad.adCode}</span>
                      <span className="text-[10px] font-bold text-[#0F766E]">{ad.adType}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        ad.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' :
                        ad.status === 'SCHEDULED' ? 'bg-blue-50 text-blue-700' :
                        ad.status === 'PAUSED' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {ad.status}
                      </span>
                      {ad.campaign && <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold">{ad.campaign.name}</span>}
                    </div>
                    <h3 className="text-sm font-extrabold text-[#101827] mt-1">{ad.title}</h3>
                    <div className="text-[11px] text-[#64748B]">
                      Portals: {(ad.portalKeysJson || []).join(', ')} • Placements: {(ad.placementsJson || [ad.placement]).join(', ')}
                    </div>
                  </div>
                </div>

                {/* Live Embedded Mini Preview */}
                <AdContentCard ad={ad} previewMode />

                <div className="pt-2 border-t flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 text-[11px] font-semibold text-[#475569]">
                    <span>Imp: <b>{ad.impressions}</b></span>
                    <span>Clicks: <b>{ad.clicks}</b></span>
                    <span>Unique: <b>{ad.uniqueClicks || 0}</b></span>
                    <span>{ad.rotationSeconds}s</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <button type="button" onClick={() => openEditAd(ad)} className="px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1 hover:bg-[#101827] hover:text-white"><Pencil className="w-3 h-3" /> Edit</button>
                    <button type="button" onClick={() => changeAdStatus(ad, ad.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE')} className="px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1">
                      {ad.status === 'ACTIVE' ? <><Pause className="w-3 h-3" /> Pause</> : <><Play className="w-3 h-3" /> Activate</>}
                    </button>
                    <button type="button" onClick={() => duplicateAd(ad)} className="p-1.5 rounded-lg border hover:bg-slate-50" title="Duplicate"><Copy className="w-3 h-3" /></button>
                    <button type="button" onClick={() => changeAdStatus(ad, 'ARCHIVED')} className="p-1.5 rounded-lg border hover:bg-slate-50" title="Archive"><Archive className="w-3 h-3" /></button>
                    <button type="button" onClick={() => deleteAd(ad.id)} className="p-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50" title="Delete"><Trash2 className="w-3 h-3" /></button>
                  </div>
                </div>
              </div>
            ))}
            {ads.length === 0 && (
              <div className="col-span-full bg-white rounded-2xl border p-8 text-center text-xs text-[#64748B]">
                No advertisements matching the selected portal/status. Click <b>+ Create Advertisement</b> to launch one.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CAMPAIGN MANAGEMENT */}
      {subTab === 'campaigns' && (
        <div className="space-y-4 text-xs">
          <div className="flex justify-between items-center bg-white p-4 rounded-2xl border">
            <div>
              <h2 className="text-sm font-extrabold">Campaign Management</h2>
              <p className="text-[#64748B]">Group multiple image, video, and offer advertisements into coordinated campaigns.</p>
            </div>
            <button type="button" onClick={() => setCmpModal(true)} className="px-4 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold inline-flex items-center gap-1">+ New Campaign</button>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {campaigns.map((c) => (
              <div key={c.id} className="bg-white rounded-2xl border p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100">{c.campaignCode}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{c.status}</span>
                </div>
                <h3 className="text-sm font-extrabold">{c.name}</h3>
                <p className="text-[#64748B]">{c.description || 'Multi-ad campaign'}</p>
                <div className="flex justify-between pt-2 border-t text-[11px]">
                  <span>Budget: <b>{fmtInr(c.budget)}</b> • Ads: <b>{c._count?.ads || 0}</b></span>
                  <button type="button" onClick={() => toggleCampaignStatus(c)} className="px-2.5 py-1 rounded-lg border font-bold">
                    {c.status === 'ACTIVE' ? 'Pause Campaign' : 'Resume Campaign'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: INTERNAL ADVERTISEMENT ANALYTICS & EXPORTS */}
      {subTab === 'analytics' && (
        <div className="space-y-4 text-xs">
          <div className="bg-white rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold">Internal Advertisement Analytics</h2>
              <p className="text-[#64748B]">Tracked strictly via verified impression/click/redemption events (separated from Google AdSense).</p>
            </div>
            <div className="flex gap-1.5">
              {['csv', 'xlsx', 'pdf'].map((fmt) => (
                <button key={fmt} type="button" onClick={() => downloadSaFile(`/ads/analytics/export?format=${fmt}`, `billmaster-ad-analytics.${fmt}`)} className="px-3 py-1.5 rounded-xl border font-bold inline-flex items-center gap-1 uppercase">
                  <Download className="w-3 h-3 text-[#12B8A6]" /> {fmt}
                </button>
              ))}
            </div>
          </div>

          {analytics && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="bg-[#101827] text-white rounded-2xl p-4"><div className="text-[10px] uppercase text-slate-400">Total Impressions</div><div className="text-lg font-extrabold text-[#12B8A6] mt-1">{analytics.totals.totalImpressions}</div></div>
                <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] uppercase text-[#64748B]">Total Clicks</div><div className="text-lg font-extrabold mt-1">{analytics.totals.totalClicks}</div></div>
                <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] uppercase text-[#64748B]">Unique Clicks</div><div className="text-lg font-extrabold mt-1">{analytics.totals.totalUniqueClicks}</div></div>
                <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] uppercase text-[#64748B]">Overall CTR</div><div className="text-lg font-extrabold text-emerald-700 mt-1">{analytics.totals.ctr}%</div></div>
                <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] uppercase text-[#64748B]">Offer Redemptions</div><div className="text-lg font-extrabold mt-1">{analytics.totals.redemptions}</div></div>
              </div>

              <div className="grid lg:grid-cols-2 gap-4">
                <div className="bg-white rounded-2xl border p-4">
                  <div className="font-extrabold mb-3">Portal-wise Performance</div>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.byPortal}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="portal" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="impressions" fill="#101827" />
                        <Bar dataKey="clicks" fill="#12B8A6" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="bg-white rounded-2xl border p-4">
                  <div className="font-extrabold mb-3">Device-wise Events</div>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={analytics.byDevice} dataKey="impressions" nameKey="device" cx="50%" cy="50%" outerRadius={75} label>
                          {(analytics.byDevice || []).map((_, idx) => <Cell key={idx} fill={COLORS[idx % COLORS.length]} />)}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: ADVERTISEMENT STORAGE MANAGEMENT */}
      {subTab === 'storage' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-[#101827] text-white rounded-2xl p-4"><div className="text-[10px] uppercase text-slate-400">Total Ad Storage</div><div className="text-lg font-extrabold text-[#12B8A6] mt-1">{fmtBytes(mediaStats.totalBytes)}</div></div>
            <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] uppercase text-[#64748B]">Image Storage</div><div className="text-lg font-extrabold mt-1">{fmtBytes(mediaStats.imageBytes)}</div></div>
            <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] uppercase text-[#64748B]">Video Storage</div><div className="text-lg font-extrabold mt-1">{fmtBytes(mediaStats.videoBytes)}</div></div>
            <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] uppercase text-[#64748B]">Active Media</div><div className="text-lg font-extrabold text-emerald-700 mt-1">{mediaStats.activeCount || 0}</div></div>
            <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] uppercase text-[#64748B]">Archived Media</div><div className="text-lg font-extrabold mt-1">{mediaStats.archivedCount || 0}</div></div>
          </div>

          <div className="bg-white rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="font-bold">Upload Ad Image (JPG/PNG/WebP) or Video (MP4/WebM) to Disk Vault (up to 50MB):</span>
            <label className="px-4 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold cursor-pointer inline-flex items-center gap-1.5">
              <Upload className="w-4 h-4" /> Upload Media
              <input type="file" accept="image/*,video/mp4,video/webm" className="hidden" onChange={(e) => handleUploadMedia(e.target.files?.[0], null, null)} />
            </label>
          </div>

          <div className="bg-white rounded-2xl border overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-slate-50 text-[10px] uppercase border-b">
                <tr><th className="p-3">Preview</th><th className="p-3">File Name</th><th className="p-3">Type</th><th className="p-3">Size</th><th className="p-3">Status</th><th className="p-3 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y">
                {mediaFiles.map((m) => (
                  <tr key={m.id}>
                    <td className="p-3">
                      {m.mediaKind === 'VIDEO' ? <Film className="w-6 h-6 text-[#101827]" /> : <img src={resolveMediaSrc(m.publicUrl)} alt={m.fileName} className="w-12 h-8 object-cover rounded border" />}
                    </td>
                    <td className="p-3 font-bold">{m.fileName}</td>
                    <td className="p-3">{m.mediaKind} ({m.mimeType})</td>
                    <td className="p-3 font-mono">{fmtBytes(m.fileSize)}</td>
                    <td className="p-3"><span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{m.status}</span></td>
                    <td className="p-3 text-right space-x-1">
                      <button type="button" onClick={() => saApi.patch(`/ads/media/${m.id}/archive`).then(load)} className="px-2.5 py-1 rounded-lg border font-bold">{m.status === 'ACTIVE' ? 'Archive' : 'Restore'}</button>
                      <button type="button" onClick={() => deleteMedia(m)} className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-bold">Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: GOOGLE ADSENSE (STRICTLY PUBLIC WEBSITE ONLY) */}
      {subTab === 'adsense' && (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
            <b>Google AdSense Policy Enforcement:</b> Google AdSense controls advertiser creatives served. AdSense scripts are permitted strictly on eligible <b>Public Website &amp; Marketing</b> pages and are automatically blocked from authenticated logged-in workspaces (CA Audit, Warehouse ERP, BillNiti).
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] font-bold text-[#64748B]">Estimated Earnings</div><div className="text-base font-extrabold">{fmtInr(adsenseEarnings.estimated)}</div></div>
            <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] font-bold text-[#64748B]">Finalised Revenue</div><div className="text-base font-extrabold">{fmtInr(adsenseEarnings.finalised)}</div></div>
            <div className="bg-emerald-50 border-emerald-200 rounded-2xl border p-4"><div className="text-[10px] font-bold text-emerald-700">Actual Payouts</div><div className="text-base font-extrabold text-emerald-800">{fmtInr(adsenseEarnings.received)}</div></div>
            <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] font-bold text-[#64748B]">Pending Payout</div><div className="text-base font-extrabold text-amber-700">{fmtInr(adsenseEarnings.pending)}</div></div>
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <form onSubmit={saveAdSense} className="bg-white rounded-2xl border p-5 space-y-3">
              <h3 className="text-sm font-extrabold">Google AdSense Publisher Account (Public Website)</h3>
              <div className="grid grid-cols-2 gap-3">
                <input value={asForm.publisherId} onChange={(e) => setAsForm({ ...asForm, publisherId: e.target.value })} placeholder="pub-XXXXXXXXXXXXXXXX" className="h-10 px-3 rounded-xl border font-mono" />
                <select value={asForm.verificationStatus} onChange={(e) => setAsForm({ ...asForm, verificationStatus: e.target.value })} className="h-10 px-3 rounded-xl border">
                  <option value="NOT_CONFIGURED">NOT_CONFIGURED</option>
                  <option value="PENDING">PENDING</option>
                  <option value="VERIFIED">VERIFIED</option>
                </select>
              </div>
              <label className="flex items-center gap-2 font-bold">
                <input type="checkbox" checked={Boolean(asForm.isEnabled)} onChange={(e) => setAsForm({ ...asForm, isEnabled: e.target.checked })} />
                Enable Google AdSense on eligible Public Website slots
              </label>
              <textarea rows={3} value={asForm.adsTxtContent} onChange={(e) => setAsForm({ ...asForm, adsTxtContent: e.target.value })} placeholder="google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0" className="w-full p-3 rounded-xl border font-mono" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#101827] text-white font-bold">Save AdSense Configuration</button>
            </form>
            <div className="bg-white rounded-2xl border p-5 space-y-2">
              <h3 className="text-sm font-extrabold">Policy &amp; Separation Status</h3>
              {adsenseConfigs.map((cfg) => (
                <div key={cfg.id} className="p-3 rounded-xl bg-slate-50 border flex justify-between">
                  <div><b>{cfg.portalKey}</b><div className="text-[11px] font-mono text-[#64748B]">{cfg.portalKey === 'PUBLIC_WEBSITE' ? (cfg.publisherId || 'Not configured') : 'Blocked (Authenticated Portal)'}</div></div>
                  <span className="px-2 py-0.5 rounded-full bg-white border text-[10px] font-bold h-fit">{cfg.portalKey === 'PUBLIC_WEBSITE' ? cfg.verificationStatus : 'ISOLATED'}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 6-STEP ADVERTISEMENT BUILDER + LIVE RESPONSIVE PREVIEW DRAWER */}
      {builderOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="w-full max-w-6xl bg-white rounded-2xl shadow-2xl overflow-hidden grid lg:grid-cols-12 max-h-[92vh]">
            {/* Left 6-Step Wizard Form */}
            <form onSubmit={handleSaveAd} className="lg:col-span-7 p-5 overflow-y-auto space-y-4 text-xs border-r">
              <div className="flex items-center justify-between border-b pb-3">
                <div>
                  <h3 className="text-base font-extrabold">{form.id ? 'Edit Advertisement' : 'Create Advertisement'}</h3>
                  <p className="text-[#64748B]">Step {builderStep} of 6</p>
                </div>
                <button type="button" onClick={() => setBuilderOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[1, 2, 3, 4, 5, 6].map((st) => (
                  <button key={st} type="button" onClick={() => setBuilderStep(st)} className={`px-3 py-1 rounded-lg font-bold border ${builderStep === st ? 'bg-[#101827] text-white' : 'bg-slate-50'}`}>
                    Step {st}
                  </button>
                ))}
              </div>

              {errMsg && <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{errMsg}</div>}

              {builderStep === 1 && (
                <div className="space-y-3">
                  <div className="font-extrabold text-sm">Step 1: Select Target Portals &amp; Campaign</div>
                  <div className="grid grid-cols-2 gap-2">
                    {FOUR_PORTALS.map((pk) => (
                      <label key={pk} className="flex items-center gap-2 p-2.5 rounded-xl border bg-slate-50 font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.portalKeys.includes(pk)}
                          onChange={(e) => setForm({ ...form, portalKeys: e.target.checked ? [...form.portalKeys, pk] : form.portalKeys.filter((x) => x !== pk) })}
                        />
                        <span>{PORTAL_META[pk].label}</span>
                      </label>
                    ))}
                  </div>
                  <button type="button" onClick={() => setForm({ ...form, portalKeys: [...FOUR_PORTALS] })} className="px-3 py-1 rounded-lg border font-bold">Select All 4 Portals</button>
                  <div>
                    <label className="block font-bold mb-1">Optional Campaign Group</label>
                    <select value={form.campaignId || ''} onChange={(e) => setForm({ ...form, campaignId: e.target.value })} className="w-full h-10 px-3 rounded-xl border">
                      <option value="">Standalone Advertisement</option>
                      {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.campaignCode})</option>)}
                    </select>
                  </div>
                  <input required placeholder="Internal Campaign / Ad Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
                </div>
              )}

              {builderStep === 2 && (
                <div className="space-y-3">
                  <div className="font-extrabold text-sm">Step 2: Choose Advertisement Type (12 Formats)</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {AD_TYPES.map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setForm({ ...form, adType: t.key })}
                        className={`p-2.5 rounded-xl border text-left font-bold ${form.adType === t.key ? 'bg-[#12B8A6] text-[#101827] border-[#12B8A6]' : 'bg-white hover:bg-slate-50'}`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {builderStep === 3 && (
                <div className="space-y-3">
                  <div className="font-extrabold text-sm">Step 3: Media Upload &amp; Promotional Content</div>
                  <input required placeholder="Advertisement Headline *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
                  <input placeholder="Short Subtitle / One-line hook" value={form.styleJson.shortDescription || ''} onChange={(e) => setForm({ ...form, styleJson: { ...form.styleJson, shortDescription: e.target.value } })} className="w-full h-10 px-3 rounded-xl border" />
                  <textarea rows={2} placeholder="Detailed Description" value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full p-3 rounded-xl border" />

                  <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border">
                    <div>
                      <label className="block font-bold mb-1">Upload Image or Video (JPG/PNG/WebP/MP4)</label>
                      <input type="file" accept="image/*,video/mp4,video/webm" onChange={(e) => handleUploadMedia(e.target.files?.[0], 'mediaUrl', form.adType.includes('VIDEO') ? 'videoMediaId' : 'desktopMediaId', form.adType.includes('VIDEO') ? 'VIDEO' : 'IMAGE')} className="text-[11px]" />
                      <input placeholder="Or paste media URL" value={form.mediaUrl || ''} onChange={(e) => setForm({ ...form, mediaUrl: e.target.value })} className="mt-1.5 w-full h-8 px-2 rounded border" />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Optional Mobile Image / Video Poster</label>
                      <input type="file" accept="image/*" onChange={(e) => handleUploadMedia(e.target.files?.[0], form.adType.includes('VIDEO') ? 'thumbnailUrl' : 'mobileMediaUrl', form.adType.includes('VIDEO') ? 'thumbnailMediaId' : 'mobileMediaId', 'THUMBNAIL')} className="text-[11px]" />
                      <input placeholder="Alt Text" value={form.styleJson.altText || ''} onChange={(e) => setForm({ ...form, styleJson: { ...form.styleJson, altText: e.target.value } })} className="mt-1.5 w-full h-8 px-2 rounded border" />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div><label className="font-bold">Bg Color</label><input type="color" value={form.styleJson.bgColor || '#FFFFFF'} onChange={(e) => setForm({ ...form, styleJson: { ...form.styleJson, bgColor: e.target.value } })} className="w-full h-9 rounded border" /></div>
                    <div><label className="font-bold">Text Color</label><input type="color" value={form.styleJson.textColor || '#101827'} onChange={(e) => setForm({ ...form, styleJson: { ...form.styleJson, textColor: e.target.value } })} className="w-full h-9 rounded border" /></div>
                    <div><label className="font-bold">Video Duration (s)</label><input type="number" value={form.styleJson.videoDurationSec || 15} onChange={(e) => setForm({ ...form, styleJson: { ...form.styleJson, videoDurationSec: Number(e.target.value) } })} className="w-full h-9 px-2 rounded border" /></div>
                  </div>
                </div>
              )}

              {builderStep === 4 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-sm">Step 4: Optional Discount &amp; Offer</span>
                    <label className="inline-flex items-center gap-1.5 font-bold">
                      <input type="checkbox" checked={form.includeOffer} onChange={(e) => setForm({ ...form, includeOffer: e.target.checked })} />
                      Attach Promotional Offer
                    </label>
                  </div>
                  {form.includeOffer && (
                    <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 border">
                      <input placeholder="Offer Title (e.g. Get 20% OFF)" value={form.offerJson.offerTitle} onChange={(e) => setForm({ ...form, offerJson: { ...form.offerJson, offerTitle: e.target.value } })} className="h-9 px-2.5 rounded-lg border" />
                      <input placeholder="Coupon Code (e.g. SAVE20)" value={form.offerJson.couponCode} onChange={(e) => setForm({ ...form, offerJson: { ...form.offerJson, couponCode: e.target.value.toUpperCase() } })} className="h-9 px-2.5 rounded-lg border font-mono" />
                      <input type="number" placeholder="Discount %" value={form.offerJson.discountPct} onChange={(e) => setForm({ ...form, offerJson: { ...form.offerJson, discountPct: e.target.value } })} className="h-9 px-2.5 rounded-lg border" />
                      <input type="number" placeholder="Fixed Discount INR" value={form.offerJson.fixedDiscount} onChange={(e) => setForm({ ...form, offerJson: { ...form.offerJson, fixedDiscount: e.target.value } })} className="h-9 px-2.5 rounded-lg border" />
                      <input type="date" placeholder="Valid Until" value={form.offerJson.validUntil} onChange={(e) => setForm({ ...form, offerJson: { ...form.offerJson, validUntil: e.target.value } })} className="h-9 px-2.5 rounded-lg border" />
                      <input placeholder="Terms & Conditions" value={form.offerJson.terms} onChange={(e) => setForm({ ...form, offerJson: { ...form.offerJson, terms: e.target.value } })} className="h-9 px-2.5 rounded-lg border" />
                    </div>
                  )}
                </div>
              )}

              {builderStep === 5 && (
                <div className="space-y-3">
                  <div className="font-extrabold text-sm">Step 5: Clickable CTA Button &amp; Link</div>
                  <label className="flex items-center gap-2 font-bold">
                    <input type="checkbox" checked={form.showButton} onChange={(e) => setForm({ ...form, showButton: e.target.checked })} />
                    Show CTA Button on Advertisement
                  </label>
                  {form.showButton ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      <select value={CTA_PRESETS.includes(form.ctaText) ? form.ctaText : 'CUSTOM'} onChange={(e) => e.target.value !== 'CUSTOM' && setForm({ ...form, ctaText: e.target.value })} className="h-9 px-2.5 rounded-lg border">
                        {CTA_PRESETS.map((p) => <option key={p} value={p}>{p}</option>)}
                        <option value="CUSTOM">Custom Text...</option>
                      </select>
                      <input placeholder="Custom Button Text" value={form.ctaText} onChange={(e) => setForm({ ...form, ctaText: e.target.value })} className="h-9 px-2.5 rounded-lg border" />
                      <select value={form.buttonStyle} onChange={(e) => setForm({ ...form, buttonStyle: e.target.value })} className="h-9 px-2.5 rounded-lg border">
                        {['PRIMARY', 'DARK', 'OUTLINE', 'GOLD'].map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                      <input type="color" value={form.buttonColor} onChange={(e) => setForm({ ...form, buttonColor: e.target.value })} className="w-full h-9 rounded-lg border" />
                    </div>
                  ) : (
                    <label className="flex items-center gap-2 font-bold">
                      <input type="checkbox" checked={form.bannerClickable} onChange={(e) => setForm({ ...form, bannerClickable: e.target.checked })} />
                      Make whole banner clickable using Destination URL
                    </label>
                  )}
                  <input placeholder="Destination URL or Internal Route (e.g. /quick-billing or https://...)" value={form.destinationUrl || ''} onChange={(e) => setForm({ ...form, destinationUrl: e.target.value })} className="w-full h-10 px-3 rounded-xl border font-mono" />
                  <label className="flex items-center gap-2 font-semibold">
                    <input type="checkbox" checked={form.openInNewTab} onChange={(e) => setForm({ ...form, openInNewTab: e.target.checked })} /> Open link in new browser tab
                  </label>
                </div>
              )}

              {builderStep === 6 && (
                <div className="space-y-3">
                  <div className="font-extrabold text-sm">Step 6: Display Placements, Rotation &amp; Schedule</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {PLACEMENT_OPTIONS.map((pl) => (
                      <label key={pl.key} className="flex items-center gap-1.5 p-2 rounded-lg border bg-slate-50 text-[11px] font-bold">
                        <input
                          type="checkbox"
                          checked={form.placements.includes(pl.key)}
                          onChange={(e) => setForm({ ...form, placements: e.target.checked ? [...form.placements, pl.key] : form.placements.filter((x) => x !== pl.key) })}
                        />
                        <span>{pl.label}</span>
                      </label>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div><label className="font-bold">Status</label><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full h-9 px-2 rounded-lg border">{['ACTIVE', 'SCHEDULED', 'DRAFT', 'PAUSED'].map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
                    <div><label className="font-bold">Rotation (sec)</label><input type="number" min={1} value={form.rotationSeconds} onChange={(e) => setForm({ ...form, rotationSeconds: Number(e.target.value) })} className="w-full h-9 px-2 rounded-lg border" /></div>
                    <div><label className="font-bold">Priority</label><input type="number" min={1} value={form.priority} onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })} className="w-full h-9 px-2 rounded-lg border" /></div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="font-bold">Start Date/Time</label><input type="datetime-local" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="w-full h-9 px-2 rounded-lg border" /></div>
                    <div><label className="font-bold">End Date/Time (optional)</label><input type="datetime-local" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="w-full h-9 px-2 rounded-lg border" /></div>
                  </div>
                </div>
              )}

              <div className="flex justify-between pt-3 border-t">
                <button type="button" disabled={builderStep <= 1} onClick={() => setBuilderStep((s) => s - 1)} className="px-4 py-2 rounded-xl border font-bold disabled:opacity-40">Back</button>
                <div className="flex gap-2">
                  {builderStep < 6 && <button type="button" onClick={() => setBuilderStep((s) => s + 1)} className="px-4 py-2 rounded-xl bg-[#101827] text-white font-bold">Next Step →</button>}
                  <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">{form.id ? 'Save Changes' : 'Save & Publish Ad'}</button>
                </div>
              </div>
            </form>

            {/* Right Live Desktop / Tablet / Mobile Preview Pane */}
            <div className="lg:col-span-5 bg-[#F7F8FA] p-5 flex flex-col justify-between overflow-y-auto">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#64748B]">Live Portal Preview</span>
                  <div className="flex gap-1">
                    {[
                      { key: 'DESKTOP', icon: Monitor },
                      { key: 'TABLET', icon: Tablet },
                      { key: 'MOBILE', icon: Smartphone }
                    ].map((d) => {
                      const Icon = d.icon;
                      return (
                        <button key={d.key} type="button" onClick={() => setPreviewDevice(d.key)} className={`p-1.5 rounded-lg border ${previewDevice === d.key ? 'bg-[#101827] text-white' : 'bg-white'}`}>
                          <Icon className="w-3.5 h-3.5" />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={`mx-auto transition-all ${previewDevice === 'MOBILE' ? 'max-w-[320px]' : previewDevice === 'TABLET' ? 'max-w-[440px]' : 'w-full'}`}>
                  <AdContentCard ad={{ ...form, offerJson: form.includeOffer ? form.offerJson : {} }} previewMode />
                </div>
              </div>

              <div className="mt-4 p-3 rounded-xl bg-white border text-[11px] text-[#64748B] space-y-1">
                <div><b>Portals:</b> {form.portalKeys.join(', ') || 'None'}</div>
                <div><b>Placements:</b> {form.placements.join(', ') || 'None'}</div>
                <div><b>Rotation:</b> {form.rotationSeconds}s • <b>Status:</b> {form.status}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Campaign Modal */}
      {cmpModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={saveCampaign} className="w-full max-w-md bg-white rounded-2xl p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold">Create Ad Campaign</h3>
            <input required placeholder="Campaign Name (e.g. New Year Promo) *" value={cmpForm.name} onChange={(e) => setCmpForm({ ...cmpForm, name: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <textarea rows={2} placeholder="Description" value={cmpForm.description} onChange={(e) => setCmpForm({ ...cmpForm, description: e.target.value })} className="w-full p-3 rounded-xl border" />
            <input type="number" placeholder="Budget (INR)" value={cmpForm.budget} onChange={(e) => setCmpForm({ ...cmpForm, budget: Number(e.target.value) })} className="w-full h-10 px-3 rounded-xl border" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCmpModal(false)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Create Campaign</button>
            </div>
          </form>
        </div>
      )}
    </SuperAdminLayout>
  );
}
