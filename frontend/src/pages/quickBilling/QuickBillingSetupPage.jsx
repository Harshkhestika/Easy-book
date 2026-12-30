import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, CheckCircle2, ImagePlus, Store } from 'lucide-react';
import QuickBillingLayout from '../../layouts/QuickBillingLayout.jsx';
import { useQuickBilling } from '../../context/QuickBillingContext.jsx';
import { qbApi } from '../../services/quickBillingApi.js';

const BUSINESS_TYPES = [
  { value: 'RETAIL_SHOP', label: 'Retail Shop' },
  { value: 'WHOLESALE_BUSINESS', label: 'Wholesale Business' },
  { value: 'TRADER', label: 'Trader' },
  { value: 'MANUFACTURER', label: 'Manufacturer' },
  { value: 'SERVICE_PROVIDER', label: 'Service Provider' },
  { value: 'FREELANCER', label: 'Freelancer' },
  { value: 'DISTRIBUTOR', label: 'Distributor' },
  { value: 'OTHER', label: 'Other' }
];

const GST_STATUS_OPTIONS = [
  { value: 'REGULAR', label: 'Regular GST Registered' },
  { value: 'COMPOSITION', label: 'Composition Scheme' },
  { value: 'UNREGISTERED', label: 'Unregistered' },
  { value: 'OTHER', label: 'Other Applicable Category' }
];

export default function QuickBillingSetupPage() {
  const { qbProfile, activeBusiness, businesses, meta, refreshQbProfile, switchBusiness } = useQuickBilling();
  const navigate = useNavigate();

  // If user clicked "+ Add Another Business", createMode=true; if user just registered and profileCompleted=false, complete initial business
  const [createNew, setCreateNew] = useState(businesses.length === 0 || Boolean(activeBusiness?.profileCompleted));
  const [form, setForm] = useState({
    businessName: '',
    ownerName: qbProfile?.fullName || '',
    businessType: 'RETAIL_SHOP',
    address: '',
    city: '',
    state: 'Delhi',
    stateCode: '07',
    pinCode: '',
    mobile: qbProfile?.mobile || '',
    email: qbProfile?.email || '',
    website: '',
    gstStatus: 'REGULAR',
    gstin: '',
    pan: '',
    invoicePrefix: 'EB',
    defaultTerms: 'Goods once sold will not be taken back. Payment due as agreed.',
    defaultCurrency: 'INR'
  });
  const [logoFile, setLogoFile] = useState(null);
  const [sigFile, setSigFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (activeBusiness && !activeBusiness.profileCompleted) {
      setCreateNew(false);
      setForm({
        businessName: activeBusiness.businessName || '',
        ownerName: activeBusiness.ownerName || qbProfile?.fullName || '',
        businessType: activeBusiness.businessType || 'RETAIL_SHOP',
        address: activeBusiness.address || '',
        city: activeBusiness.city || '',
        state: activeBusiness.state || 'Delhi',
        stateCode: activeBusiness.stateCode || '07',
        pinCode: activeBusiness.pinCode || '',
        mobile: activeBusiness.mobile || qbProfile?.mobile || '',
        email: activeBusiness.email || qbProfile?.email || '',
        website: activeBusiness.website || '',
        gstStatus: activeBusiness.gstStatus || 'UNREGISTERED',
        gstin: activeBusiness.gstin || '',
        pan: activeBusiness.pan || '',
        invoicePrefix: activeBusiness.invoicePrefix || 'EB',
        defaultTerms: activeBusiness.defaultTerms || 'Goods once sold will not be taken back.',
        defaultCurrency: activeBusiness.defaultCurrency || 'INR'
      });
    }
  }, [activeBusiness, qbProfile]);

  const handleStateChange = (stateName) => {
    const found = meta.states?.find((s) => s.name === stateName);
    setForm((p) => ({ ...p, state: stateName, stateCode: found ? found.code : p.stateCode }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const payload = {
        ...form,
        gstin: form.gstStatus === 'UNREGISTERED' ? null : (form.gstin.trim() || null),
        profileCompleted: true
      };
      let saved;
      if (!createNew && activeBusiness) {
        const res = await qbApi.patch(`/businesses/${activeBusiness.id}`, payload);
        saved = res.data;
      } else {
        const res = await qbApi.post('/businesses', payload);
        saved = res.data;
      }

      if (logoFile) {
        const fd = new FormData();
        fd.append('file', logoFile);
        await qbApi.post(`/businesses/${saved.id}/logo`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      }
      if (sigFile) {
        const fd = new FormData();
        fd.append('file', sigFile);
        await qbApi.post(`/businesses/${saved.id}/signature`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      }

      switchBusiness(saved.id);
      await refreshQbProfile();
      navigate('/quick-billing/dashboard', { replace: true });
    } catch (error) {
      setErr(error.response?.data?.error?.message || error.message || 'Could not save business profile');
    } finally {
      setBusy(false);
    }
  };

  return (
    <QuickBillingLayout
      title={createNew ? 'Add New Business / Shop' : 'Complete Business Profile Setup'}
      subtitle="Configure your shop details, GST registration status, logo, and invoice prefix."
    >
      <div className="max-w-4xl mx-auto bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 mb-5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#101827]">
            <Store className="w-5 h-5 text-[#12B8A6]" />
            {createNew ? 'Create New Shop / Business Profile' : `Complete Setup for ${activeBusiness?.businessName}`}
          </div>
          {activeBusiness && !activeBusiness.profileCompleted && (
            <button type="button" onClick={() => setCreateNew(!createNew)} className="text-xs font-bold text-[#12B8A6] underline">
              {createNew ? `Complete "${activeBusiness.businessName}" instead` : '+ Create another business instead'}
            </button>
          )}
        </div>

        {err && <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">{err}</div>}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block font-bold mb-1">Business / Shop Name *</label>
              <input required value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} placeholder="e.g. Sharma Electronics" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            </div>
            <div>
              <label className="block font-bold mb-1">Owner Name *</label>
              <input required value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            </div>
            <div>
              <label className="block font-bold mb-1">Business Type</label>
              <select value={form.businessType} onChange={(e) => setForm({ ...form, businessType: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                {BUSINESS_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">GST Registration Status *</label>
              <select value={form.gstStatus} onChange={(e) => setForm({ ...form, gstStatus: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                {GST_STATUS_OPTIONS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
              </select>
            </div>
            {form.gstStatus !== 'UNREGISTERED' ? (
              <div>
                <label className="block font-bold mb-1">GSTIN (15-digit)</label>
                <input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} maxLength={15} placeholder="03ABCDE1234F1Z5" className="w-full h-9 px-3 rounded-xl border border-slate-300 font-mono" />
              </div>
            ) : (
              <div>
                <label className="block font-bold mb-1 text-[#64748B]">GSTIN (Not required)</label>
                <input disabled value="Unregistered — Issues Bill of Supply" className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-[#64748B]" />
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block font-bold mb-1">Shop / Business Address *</label>
              <input required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Shop No 12, Main Market Road" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            </div>
            <div>
              <label className="block font-bold mb-1">City *</label>
              <input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Ludhiana" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            </div>
            <div>
              <label className="block font-bold mb-1">State &amp; Code *</label>
              <select value={form.state} onChange={(e) => handleStateChange(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                {(meta.states?.length ? meta.states : [{ name: 'Punjab', code: '03' }, { name: 'Delhi', code: '07' }]).map((s) => (
                  <option key={s.code} value={s.name}>{s.name} ({s.code})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">PIN Code *</label>
              <input required value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value })} placeholder="141001" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            </div>
            <div>
              <label className="block font-bold mb-1">Mobile Number *</label>
              <input required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            </div>
            <div>
              <label className="block font-bold mb-1">Email Address</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            </div>
            <div>
              <label className="block font-bold mb-1">PAN (optional)</label>
              <input value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })} maxLength={10} placeholder="ABCDE1234F" className="w-full h-9 px-3 rounded-xl border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="block font-bold mb-1">Website (optional)</label>
              <input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://myshop.in" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            </div>
            <div>
              <label className="block font-bold mb-1">Invoice Prefix</label>
              <input required value={form.invoicePrefix} onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })} maxLength={12} placeholder="EB" className="w-full h-9 px-3 rounded-xl border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="block font-bold mb-1">Default Currency</label>
              <select value={form.defaultCurrency} onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                <option value="INR">INR (₹)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold mb-1">Default Invoice Terms &amp; Conditions</label>
            <textarea rows={2} value={form.defaultTerms} onChange={(e) => setForm({ ...form, defaultTerms: e.target.value })} className="w-full p-2.5 rounded-xl border border-slate-300" />
          </div>

          <div className="grid sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-center gap-2 p-3 rounded-xl border border-dashed border-slate-300 cursor-pointer hover:bg-[#F7F8FA]">
              <ImagePlus className="w-4 h-4 text-[#12B8A6] shrink-0" />
              <span className="truncate font-semibold">{logoFile ? logoFile.name : 'Upload Business Logo (PNG/JPG, optional)'}</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => setLogoFile(e.target.files?.[0] || null)} />
            </label>
            <label className="flex items-center gap-2 p-3 rounded-xl border border-dashed border-slate-300 cursor-pointer hover:bg-[#F7F8FA]">
              <Building2 className="w-4 h-4 text-[#12B8A6] shrink-0" />
              <span className="truncate font-semibold">{sigFile ? sigFile.name : 'Upload Signature Image (PNG/JPG, optional)'}</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => setSigFile(e.target.files?.[0] || null)} />
            </label>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="px-6 h-10 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-extrabold inline-flex items-center gap-1.5 transition disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              {busy ? 'Saving Profile...' : 'Save & Open Quick Billing Dashboard'}
            </button>
          </div>
        </form>
      </div>
    </QuickBillingLayout>
  );
}
