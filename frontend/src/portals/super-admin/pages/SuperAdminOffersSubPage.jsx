import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { BellRing, Gift, Plus, Sparkles, UserCheck, Users } from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { fmtInr, FOUR_PORTALS, PORTAL_META } from '../components/SuperAdminPortalTabs.jsx';
import { saApi } from '../services/superAdminApi.js';

export default function SuperAdminOffersSubPage({ mode }) {
  const { portalKey: paramPortal } = useParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const activeTab = mode || (pathname.includes('/subscriptions') ? 'subscriptions' : pathname.includes('/referrals') ? 'referrals' : 'offers');
  const portalKey = (paramPortal || 'CA_AUDIT').toUpperCase();

  const [offers, setOffers] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [referrals, setReferrals] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [expiryToast, setExpiryToast] = useState('');

  const [showOfferModal, setShowOfferModal] = useState(false);
  const [showSubModal, setShowSubModal] = useState(false);
  const [allocateTarget, setAllocateTarget] = useState(null);

  const [offerForm, setOfferForm] = useState({
    offerCode: '',
    name: '',
    portalKey: 'ALL',
    offerType: 'PERCENT_DISCOUNT',
    discountPct: 20,
    fixedDiscount: 500,
    freeTrialDays: 15,
    extraStorageMb: 2048,
    durationType: '30D',
    eligibleType: 'ALL',
    description: ''
  });

  const [subForm, setSubForm] = useState({
    portalKey: 'CA_AUDIT',
    ownerName: '',
    ownerEmail: '',
    businessName: '',
    planType: 'TRIAL',
    planName: 'CA Workspace Pro',
    durationType: '30D',
    amountPaid: 0
  });

  const [allocForm, setAllocForm] = useState({
    portalKey: 'CA_AUDIT',
    targetName: '',
    targetEmail: '',
    targetBusinessName: ''
  });

  const load = () => {
    saApi.get('/offers', { params: { portal: activeTab === 'offers' ? portalKey : 'ALL' } }).then((r) => {
      setOffers(r.data.offers || []);
      setAllocations(r.data.allocations || []);
      setReferrals(r.data.referrals || []);
    });
    saApi.get('/subscriptions').then((r) => setSubscriptions(r.data.subscriptions || []));
  };

  useEffect(() => {
    load();
  }, [portalKey, activeTab]);

  const handleCreateOffer = async (e) => {
    e.preventDefault();
    await saApi.post('/offers', offerForm);
    setShowOfferModal(false);
    setOfferForm({ ...offerForm, offerCode: '', name: '' });
    load();
  };

  const handleAllocateOffer = async (e) => {
    e.preventDefault();
    await saApi.post(`/offers/${allocateTarget.id}/allocate`, allocForm);
    setAllocateTarget(null);
    load();
  };

  const handleCreateSub = async (e) => {
    e.preventDefault();
    await saApi.post('/subscriptions', subForm);
    setShowSubModal(false);
    setSubForm({ ...subForm, ownerName: '', ownerEmail: '', businessName: '' });
    load();
  };

  const grantLifetime = async (s) => {
    await saApi.patch(`/subscriptions/${s.id}`, { grantLifetime: true });
    load();
  };

  const extendSub = async (s, days) => {
    await saApi.patch(`/subscriptions/${s.id}`, { extendDays: days });
    load();
  };

  const rewardReferral = async (ref) => {
    await saApi.patch(`/referrals/${ref.id}/reward`);
    load();
  };

  const scanExpiries = async () => {
    const { data } = await saApi.post('/offers/process-expiries');
    setExpiryToast(`Scanned ${data.scannedOffers} offers, ${data.scannedSubscriptions} subscriptions • ${data.notificationsCreated} alerts raised, ${data.expiredProcessed} expired`);
    load();
  };

  return (
    <SuperAdminLayout
      title="Offers, Referrals & Subscriptions"
      subtitle="Configurable promo durations (7d..Lifetime), user/business allocations, trials, referrals & expiry alerts"
      breadcrumb={['Offers & Subscriptions', activeTab]}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={scanExpiries}
            className="px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold inline-flex items-center gap-1"
          >
            <BellRing className="w-3.5 h-3.5" /> Scan Expiries
          </button>
          <button
            type="button"
            onClick={() => setShowSubModal(true)}
            className="px-3 py-1.5 rounded-xl bg-[#101827] text-white text-xs font-bold inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Grant Subscription
          </button>
          <button
            type="button"
            onClick={() => setShowOfferModal(true)}
            className="px-3 py-1.5 rounded-xl bg-[#12B8A6] text-[#101827] text-xs font-extrabold inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Create Offer
          </button>
        </div>
      }
    >
      {/* Top Mode & Portal Navigation */}
      <div className="mb-4 flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200">
        {FOUR_PORTALS.map((pk) => (
          <button
            key={pk}
            type="button"
            onClick={() => navigate(`/super-admin/offers/${pk}`)}
            className={`px-3 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'offers' && portalKey === pk ? 'bg-[#101827] text-white' : 'text-[#475569] hover:bg-slate-100'
            }`}
          >
            {PORTAL_META[pk].short} Offers
          </button>
        ))}
        <button
          type="button"
          onClick={() => navigate('/super-admin/subscriptions')}
          className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
            activeTab === 'subscriptions' ? 'bg-[#12B8A6] text-[#101827]' : 'text-[#475569] hover:bg-slate-100'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5" /> Subscriptions &amp; Trials ({subscriptions.length})
        </button>
        <button
          type="button"
          onClick={() => navigate('/super-admin/referrals')}
          className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
            activeTab === 'referrals' ? 'bg-[#12B8A6] text-[#101827]' : 'text-[#475569] hover:bg-slate-100'
          }`}
        >
          <Users className="w-3.5 h-3.5" /> Referral Program ({referrals.length})
        </button>
      </div>

      {expiryToast && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
          {expiryToast}
        </div>
      )}

      {activeTab === 'subscriptions' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-[10px] uppercase text-[#64748B] border-b">
              <tr>
                <th className="px-4 py-2.5">Portal</th>
                <th className="px-4 py-2.5">Owner / Business</th>
                <th className="px-4 py-2.5">Plan Type &amp; Name</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Expiry</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {subscriptions.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2.5 font-bold">{s.portalKey}</td>
                  <td className="px-4 py-2.5"><b>{s.businessName || s.ownerName}</b><div className="text-[11px] text-[#64748B]">{s.ownerEmail}</div></td>
                  <td className="px-4 py-2.5"><b>{s.planName}</b> <span className="text-[10px] font-mono">({s.planType})</span></td>
                  <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${s.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : s.status === 'TRIAL' ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'}`}>{s.status}</span></td>
                  <td className="px-4 py-2.5">{s.isLifetime ? 'Lifetime' : s.expiryDate ? new Date(s.expiryDate).toLocaleDateString() : '—'}</td>
                  <td className="px-4 py-2.5 text-right font-bold">{fmtInr(s.amountPaid)}</td>
                  <td className="px-4 py-2.5 text-right space-x-1 whitespace-nowrap">
                    <button type="button" onClick={() => extendSub(s, 30)} className="px-2 py-1 rounded-lg border font-bold">+30d</button>
                    {!s.isLifetime && (
                      <button type="button" onClick={() => grantLifetime(s)} className="px-2 py-1 rounded-lg bg-[#101827] text-[#D6B46A] font-bold">Lifetime</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'referrals' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-[10px] uppercase text-[#64748B] border-b">
              <tr>
                <th className="px-4 py-2.5">Code</th>
                <th className="px-4 py-2.5">Referrer</th>
                <th className="px-4 py-2.5">Referred User</th>
                <th className="px-4 py-2.5">Portal</th>
                <th className="px-4 py-2.5">Reward</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {referrals.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-mono font-bold">{r.referralCode}</td>
                  <td className="px-4 py-2.5"><b>{r.referrerName}</b><div className="text-[11px] text-[#64748B]">{r.referrerEmail}</div></td>
                  <td className="px-4 py-2.5">{r.referredName || '—'}<div className="text-[11px] text-[#64748B]">{r.referredEmail}</div></td>
                  <td className="px-4 py-2.5">{r.portalKey}</td>
                  <td className="px-4 py-2.5 font-bold">{r.rewardType} ({r.rewardStorageMb ? `${r.rewardStorageMb} MB` : fmtInr(r.rewardAmount)})</td>
                  <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{r.rewardStatus}</span></td>
                  <td className="px-4 py-2.5 text-right">
                    {r.rewardStatus !== 'GRANTED' && (
                      <button type="button" onClick={() => rewardReferral(r)} className="px-2.5 py-1 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">Approve Reward</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'offers' && (
        <div className="space-y-5">
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {offers.map((o) => (
              <div key={o.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#101827] text-[#12B8A6] font-mono font-extrabold">{o.offerCode}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100">{o.durationType}</span>
                </div>
                <h3 className="text-sm font-extrabold text-[#101827] flex items-center gap-1.5">
                  <Gift className="w-4 h-4 text-[#D6B46A]" /> {o.name}
                </h3>
                <p className="text-[#64748B]">{o.description || o.offerType}</p>
                <div className="flex items-center justify-between text-[11px] pt-2 border-t">
                  <span>Used: <b>{o.usedCount}</b>{o.usageLimit ? ` / ${o.usageLimit}` : ''}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAllocateTarget(o);
                      setAllocForm({ portalKey: o.portalKey === 'ALL' ? portalKey : o.portalKey, targetName: '', targetEmail: '', targetBusinessName: '' });
                    }}
                    className="px-3 py-1 rounded-lg bg-[#12B8A6] text-[#101827] font-bold inline-flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" /> Allocate
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <div className="px-4 py-3 border-b text-xs font-extrabold">Allocated Offers History ({allocations.length})</div>
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-[10px] uppercase text-[#64748B] border-b">
                <tr>
                  <th className="px-4 py-2.5">Offer</th>
                  <th className="px-4 py-2.5">Portal</th>
                  <th className="px-4 py-2.5">Recipient</th>
                  <th className="px-4 py-2.5">Benefit</th>
                  <th className="px-4 py-2.5">Expires</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {allocations.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-mono font-bold">{a.offer?.offerCode}</td>
                    <td className="px-4 py-2.5">{a.portalKey}</td>
                    <td className="px-4 py-2.5"><b>{a.targetName}</b> <span className="text-[#64748B]">({a.targetEmail})</span></td>
                    <td className="px-4 py-2.5 font-bold text-[#0F766E]">{a.valueLabel}</td>
                    <td className="px-4 py-2.5">{a.expiresAt ? new Date(a.expiresAt).toLocaleDateString() : 'Lifetime'}</td>
                    <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{a.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showOfferModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateOffer} className="w-full max-w-lg bg-white rounded-2xl p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold">Create Promotional Offer</h3>
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="Offer Code (e.g. LAUNCH30) *" value={offerForm.offerCode} onChange={(e) => setOfferForm({ ...offerForm, offerCode: e.target.value.toUpperCase() })} className="h-10 px-3 rounded-xl border font-mono" />
              <input required placeholder="Offer Name *" value={offerForm.name} onChange={(e) => setOfferForm({ ...offerForm, name: e.target.value })} className="h-10 px-3 rounded-xl border" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <select value={offerForm.portalKey} onChange={(e) => setOfferForm({ ...offerForm, portalKey: e.target.value })} className="h-10 px-3 rounded-xl border">
                <option value="ALL">All Portals</option>
                {FOUR_PORTALS.map((pk) => <option key={pk} value={pk}>{pk}</option>)}
              </select>
              <select value={offerForm.offerType} onChange={(e) => setOfferForm({ ...offerForm, offerType: e.target.value })} className="h-10 px-3 rounded-xl border">
                <option value="PERCENT_DISCOUNT">% Discount</option>
                <option value="FIXED_DISCOUNT">Fixed Discount</option>
                <option value="FREE_TRIAL">Free Trial</option>
                <option value="EXTRA_STORAGE">Extra Storage</option>
                <option value="PREMIUM_ACCESS">Premium Access</option>
              </select>
              <select value={offerForm.durationType} onChange={(e) => setOfferForm({ ...offerForm, durationType: e.target.value })} className="h-10 px-3 rounded-xl border">
                {['7D', '15D', '30D', '3M', '6M', '1Y', 'CUSTOM', 'LIFETIME'].map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input type="number" placeholder="Extra Storage (MB)" value={offerForm.extraStorageMb} onChange={(e) => setOfferForm({ ...offerForm, extraStorageMb: Number(e.target.value) })} className="h-10 px-3 rounded-xl border" />
              <input type="number" placeholder="Discount % / Trial Days" value={offerForm.discountPct} onChange={(e) => setOfferForm({ ...offerForm, discountPct: Number(e.target.value) })} className="h-10 px-3 rounded-xl border" />
            </div>
            <textarea rows={2} placeholder="Offer description" value={offerForm.description} onChange={(e) => setOfferForm({ ...offerForm, description: e.target.value })} className="w-full p-3 rounded-xl border" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowOfferModal(false)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Save Offer</button>
            </div>
          </form>
        </div>
      )}

      {allocateTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleAllocateOffer} className="w-full max-w-md bg-white rounded-2xl p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold">Allocate {allocateTarget.offerCode}</h3>
            <select value={allocForm.portalKey} onChange={(e) => setAllocForm({ ...allocForm, portalKey: e.target.value })} className="w-full h-10 px-3 rounded-xl border">
              {FOUR_PORTALS.map((pk) => <option key={pk} value={pk}>{pk}</option>)}
            </select>
            <input required placeholder="Recipient Name *" value={allocForm.targetName} onChange={(e) => setAllocForm({ ...allocForm, targetName: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <input required type="email" placeholder="Recipient Email *" value={allocForm.targetEmail} onChange={(e) => setAllocForm({ ...allocForm, targetEmail: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <input placeholder="Business / Workspace Name" value={allocForm.targetBusinessName} onChange={(e) => setAllocForm({ ...allocForm, targetBusinessName: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAllocateTarget(null)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Allocate Now</button>
            </div>
          </form>
        </div>
      )}

      {showSubModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateSub} className="w-full max-w-lg bg-white rounded-2xl p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold">Grant Trial / Premium / Lifetime Subscription</h3>
            <div className="grid grid-cols-2 gap-3">
              <select value={subForm.portalKey} onChange={(e) => setSubForm({ ...subForm, portalKey: e.target.value })} className="h-10 px-3 rounded-xl border">
                {FOUR_PORTALS.map((pk) => <option key={pk} value={pk}>{pk}</option>)}
              </select>
              <select value={subForm.planType} onChange={(e) => setSubForm({ ...subForm, planType: e.target.value })} className="h-10 px-3 rounded-xl border">
                {['TRIAL', 'FREE', 'PREMIUM', 'LIFETIME', 'CUSTOM'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="Owner Name *" value={subForm.ownerName} onChange={(e) => setSubForm({ ...subForm, ownerName: e.target.value })} className="h-10 px-3 rounded-xl border" />
              <input required type="email" placeholder="Owner Email *" value={subForm.ownerEmail} onChange={(e) => setSubForm({ ...subForm, ownerEmail: e.target.value })} className="h-10 px-3 rounded-xl border" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <input placeholder="Business Name" value={subForm.businessName} onChange={(e) => setSubForm({ ...subForm, businessName: e.target.value })} className="h-10 px-3 rounded-xl border" />
              <input required placeholder="Plan Label" value={subForm.planName} onChange={(e) => setSubForm({ ...subForm, planName: e.target.value })} className="h-10 px-3 rounded-xl border" />
              <select value={subForm.durationType} onChange={(e) => setSubForm({ ...subForm, durationType: e.target.value })} className="h-10 px-3 rounded-xl border">
                {['7D', '15D', '30D', '3M', '6M', '1Y', 'LIFETIME'].map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowSubModal(false)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#101827] text-white font-extrabold">Grant Access</button>
            </div>
          </form>
        </div>
      )}
    </SuperAdminLayout>
  );
}
