import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, ImagePlus, Plus, Settings, Store } from 'lucide-react';
import QuickBillingLayout from '../../layouts/QuickBillingLayout.jsx';
import { useQuickBilling } from '../../context/QuickBillingContext.jsx';
import { fetchQbAssetBlobUrl, qbApi } from '../../services/quickBillingApi.js';
import QuickBillingPreview from './QuickBillingPreview.jsx';
import QuickBillingStoragePanel from './QuickBillingStoragePanel.jsx';
import SuperEmployeesCategoryCard from '../../components/SuperEmployeesCategoryCard.jsx';

export function QuickBillingBusinessProfilePage() {
  const { businesses, activeBusiness, activeBusinessId, meta, refreshQbProfile, switchBusiness } = useQuickBilling();
  const [form, setForm] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);
  const [sigPreview, setSigPreview] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!activeBusiness) return;
    const st = activeBusiness.settings || {};
    setForm({
      businessName: activeBusiness.businessName || '',
      ownerName: activeBusiness.ownerName || '',
      businessType: activeBusiness.businessType || 'RETAIL_SHOP',
      address: activeBusiness.address || '',
      city: activeBusiness.city || '',
      state: activeBusiness.state || 'Delhi',
      stateCode: activeBusiness.stateCode || '07',
      pinCode: activeBusiness.pinCode || '',
      mobile: activeBusiness.mobile || '',
      email: activeBusiness.email || '',
      website: activeBusiness.website || '',
      gstStatus: activeBusiness.gstStatus || 'UNREGISTERED',
      gstin: activeBusiness.gstin || '',
      pan: activeBusiness.pan || '',
      invoicePrefix: activeBusiness.invoicePrefix || 'EB',
      defaultTerms: st.termsAndConditions || activeBusiness.defaultTerms || '',
      headOfficeAddress: activeBusiness.headOfficeAddress || '',
      cinNo: activeBusiness.cinNo || '',
      bankName: st.bankName || '',
      bankAccountNo: st.bankAccountNo || '',
      bankIfsc: st.bankIfsc || '',
      bankBranch: st.bankBranch || '',
      upiId: st.upiId || ''
    });

    if (activeBusiness.hasLogo) fetchQbAssetBlobUrl(activeBusiness.id, 'logo').then(setLogoPreview).catch(() => setLogoPreview(null));
    else setLogoPreview(null);

    if (activeBusiness.hasSignature) fetchQbAssetBlobUrl(activeBusiness.id, 'signature').then(setSigPreview).catch(() => setSigPreview(null));
    else setSigPreview(null);
  }, [activeBusiness]);

  const handleSave = async (e) => {
    e.preventDefault();
    setMsg(''); setErr(''); setBusy(true);
    try {
      await qbApi.patch(`/businesses/${activeBusinessId}`, {
        ...form,
        termsAndConditions: form.defaultTerms,
        gstin: form.gstStatus === 'UNREGISTERED' ? null : (form.gstin?.trim() || null),
        profileCompleted: true
      });
      await refreshQbProfile();
      setMsg('Business profile updated (existing issued invoices preserve their historical snapshots).');
    } catch (error) {
      setErr(error.response?.data?.error?.message || 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleAssetUpload = async (kind, file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    await qbApi.post(`/businesses/${activeBusinessId}/${kind}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
    await refreshQbProfile();
    setMsg(`${kind === 'logo' ? 'Business Logo' : 'Signature'} uploaded cleanly.`);
  };

  return (
    <QuickBillingLayout
      title="Business Profile & Multi-Shop Manager"
      subtitle="Manage shop identity, GST registration, logo, signature, or switch between multiple businesses."
      actions={
        <Link to="/quick-billing/setup" className="px-3.5 py-2 rounded-xl bg-[#101827] text-white text-xs font-bold inline-flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5 text-[#12B8A6]" /> Add Another Business
        </Link>
      }
    >
      {/* Business Switcher Cards */}
      <div className="mb-6 grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
        {businesses.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => switchBusiness(b.id)}
            className={`p-4 rounded-2xl border text-left transition ${
              b.id === activeBusinessId
                ? 'bg-[#101827] text-white border-[#101827] shadow-md'
                : 'bg-white border-slate-200 hover:border-[#12B8A6]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#12B8A6]/20 text-[#12B8A6]">{b.businessCode}</span>
              {b.id === activeBusinessId && <span className="text-[10px] font-bold text-[#12B8A6]">ACTIVE SHOP</span>}
            </div>
            <div className="text-sm font-extrabold mt-2">{b.businessName}</div>
            <div className={`text-[11px] mt-0.5 ${b.id === activeBusinessId ? 'text-slate-300' : 'text-[#64748B]'}`}>
              {b.gstStatus} {b.gstin ? `• ${b.gstin}` : ''} • {b.state}
            </div>
          </button>
        ))}
      </div>

      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">{msg}</div>}
      {err && <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">{err}</div>}

      {form && (
        <div className="grid lg:grid-cols-12 gap-6 text-xs">
          <form onSubmit={handleSave} className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5">
            <div className="font-extrabold text-sm flex items-center gap-2"><Store className="w-4 h-4 text-[#12B8A6]" /> Edit {activeBusiness.businessName}</div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Business Name</label>
                <input required value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
              </div>
              <div>
                <label className="block font-bold mb-1">Owner Name</label>
                <input required value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
              </div>
              <div>
                <label className="block font-bold mb-1">GST Status</label>
                <select value={form.gstStatus} onChange={(e) => setForm({ ...form, gstStatus: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                  <option value="REGULAR">Regular GST Registered</option>
                  <option value="COMPOSITION">Composition Scheme</option>
                  <option value="UNREGISTERED">Unregistered</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">GSTIN</label>
                <input disabled={form.gstStatus === 'UNREGISTERED'} value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} maxLength={15} className="w-full h-9 px-3 rounded-xl border border-slate-300 font-mono disabled:bg-slate-100" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold mb-1">Address</label>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
              </div>
              <div>
                <label className="block font-bold mb-1">City</label>
                <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
              </div>
              <div>
                <label className="block font-bold mb-1">State</label>
                <select value={form.state} onChange={(e) => {
                  const st = meta.states?.find((s) => s.name === e.target.value);
                  setForm({ ...form, state: e.target.value, stateCode: st?.code || form.stateCode });
                }} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                  {(meta.states?.length ? meta.states : [{ name: 'Delhi', code: '07' }]).map((s) => <option key={s.code} value={s.name}>{s.name} ({s.code})</option>)}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">PIN Code</label>
                <input value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
              </div>
              <div>
                <label className="block font-bold mb-1">Mobile</label>
                <input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
              </div>
              <div>
                <label className="block font-bold mb-1">Email</label>
                <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
              </div>
              <div>
                <label className="block font-bold mb-1">Invoice Prefix</label>
                <input value={form.invoicePrefix} onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })} maxLength={12} className="w-full h-9 px-3 rounded-xl border border-slate-300 font-mono" />
              </div>
              <div>
                <label className="block font-bold mb-1">CIN Number (optional)</label>
                <input value={form.cinNo} onChange={(e) => setForm({ ...form, cinNo: e.target.value.toUpperCase() })} className="w-full h-9 px-3 rounded-xl border border-slate-300 font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold mb-1">Head Office / Registered Office Address (Footer)</label>
                <input value={form.headOfficeAddress} onChange={(e) => setForm({ ...form, headOfficeAddress: e.target.value })} placeholder="Printed cleanly at bottom of A4 Tax Invoice" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
              </div>
            </div>

            {/* Bank Details & UPI Section (Printed on Bills) */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="font-extrabold text-[#101827] text-xs uppercase tracking-wider">Bank Details &amp; UPI (Printed on Generated Bills)</div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Bank Name</label>
                  <input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} placeholder="e.g. State Bank of India / HDFC Bank" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Bank Account Number (Bank A/C)</label>
                  <input value={form.bankAccountNo} onChange={(e) => setForm({ ...form, bankAccountNo: e.target.value })} placeholder="e.g. 50200012345678" className="w-full h-9 px-3 rounded-xl border border-slate-300 font-mono" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Bank IFSC Code</label>
                  <input value={form.bankIfsc} onChange={(e) => setForm({ ...form, bankIfsc: e.target.value.toUpperCase() })} placeholder="e.g. HDFC0000512" className="w-full h-9 px-3 rounded-xl border border-slate-300 font-mono" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Bank Branch (optional)</label>
                  <input value={form.bankBranch} onChange={(e) => setForm({ ...form, bankBranch: e.target.value })} placeholder="e.g. Jaipur Main Branch" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold mb-1">UPI ID (optional)</label>
                  <input value={form.upiId} onChange={(e) => setForm({ ...form, upiId: e.target.value })} placeholder="e.g. shopname@okicici" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
                </div>
              </div>
            </div>

            {/* Owner Terms & Conditions Section */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="font-extrabold text-[#101827] text-xs uppercase tracking-wider">Default Terms &amp; Conditions (Printed on Bills)</div>
              <textarea
                rows={3}
                value={form.defaultTerms}
                onChange={(e) => setForm({ ...form, defaultTerms: e.target.value })}
                placeholder="1. Goods once sold will not be taken back.&#10;2. Subject to local jurisdiction."
                className="w-full p-3 rounded-xl border border-slate-300"
              />
            </div>

            <button type="submit" disabled={busy} className="px-5 h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> Save Business Profile
            </button>
          </form>

          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div className="font-extrabold text-sm flex items-center gap-2"><ImagePlus className="w-4 h-4 text-[#12B8A6]" /> Business Logo</div>
              {logoPreview && <img src={logoPreview} alt="Logo" className="h-20 object-contain rounded-lg border p-1 bg-[#F7F8FA]" />}
              <label className="block text-center py-2.5 px-3 rounded-xl border border-dashed border-slate-300 cursor-pointer hover:bg-[#F7F8FA] font-bold">
                Upload / Replace Logo
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleAssetUpload('logo', e.target.files?.[0])} />
              </label>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div className="font-extrabold text-sm flex items-center gap-2"><Building2 className="w-4 h-4 text-[#12B8A6]" /> Authorized Signature</div>
              {sigPreview && <img src={sigPreview} alt="Signature" className="h-16 object-contain rounded-lg border p-1 bg-[#F7F8FA]" />}
              <label className="block text-center py-2.5 px-3 rounded-xl border border-dashed border-slate-300 cursor-pointer hover:bg-[#F7F8FA] font-bold">
                Upload / Replace Signature
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleAssetUpload('signature', e.target.files?.[0])} />
              </label>
            </div>
          </div>

          <div className="lg:col-span-12">
            <QuickBillingStoragePanel title={`${activeBusiness.businessName} — Storage Usage & Files`} />
          </div>
        </div>
      )}
    </QuickBillingLayout>
  );
}

export function QuickBillingSettingsPage() {
  const { activeBusiness, activeBusinessId, meta, refreshQbProfile } = useQuickBilling();
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [superEmployees, setSuperEmployees] = useState([]);

  useEffect(() => {
    qbApi.get('/super-employees').then((r) => setSuperEmployees(r.data?.superEmployees || [])).catch(() => setSuperEmployees([]));
  }, [activeBusinessId]);

  useEffect(() => {
    if (!activeBusiness) return;
    const st = activeBusiness.settings || {};
    setForm({
      invoicePrefix: activeBusiness.invoicePrefix || 'EB',
      financialYear: st.financialYear || activeBusiness.financialYear || '2026-27',
      defaultGstRate: Number(st.defaultGstRate ?? 18),
      allowCustomGstRate: st.allowCustomGstRate ?? true,
      defaultUnit: st.defaultUnit || 'PCS',
      defaultDiscountType: st.defaultDiscountType || 'FIXED',
      defaultPaymentMethod: st.defaultPaymentMethod || 'CASH',
      defaultPaymentTerms: st.defaultPaymentTerms || '',
      defaultNotes: st.defaultNotes || '',
      termsAndConditions: st.termsAndConditions || '',
      bankName: st.bankName || '',
      bankAccountNo: st.bankAccountNo || '',
      bankIfsc: st.bankIfsc || '',
      bankBranch: st.bankBranch || '',
      upiId: st.upiId || '',
      invoiceTheme: st.invoiceTheme || 'EMERALD_NAVY',
      defaultLayout: st.defaultLayout || 'A4',
      pdfOrientation: st.pdfOrientation || 'LANDSCAPE',
      defaultCopyType: st.defaultCopyType || 'ORIGINAL',
      storageQuotaMb: Number(st.storageQuotaMb ?? 1024),
      currency: st.currency || 'INR',
      publicSharingEnabled: st.publicSharingEnabled ?? true,
      defaultShareExpiryDays: Number(st.defaultShareExpiryDays ?? 30),
      roundOffEnabled: st.roundOffEnabled ?? true
    });
  }, [activeBusiness]);

  const handleSave = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      await qbApi.patch(`/businesses/${activeBusinessId}/settings`, form);
      await refreshQbProfile();
      setMsg('Billing & template settings saved. Historical issued invoices remain untouched.');
    } finally {
      setBusy(false);
    }
  };

  if (!activeBusiness || !form) return <QuickBillingLayout title="Billing Settings"><div className="p-8 text-xs text-[#64748B]">Select a business first.</div></QuickBillingLayout>;

  const isReg = activeBusiness.gstStatus === 'REGULAR';
  const rate = isReg ? Number(form.defaultGstRate || 0) : 0;
  const halfRate = rate / 2;
  const cgstAmt = isReg ? (1000 * halfRate) / 100 : 0;
  const sgstAmt = isReg ? (1000 * halfRate) / 100 : 0;
  const sampleCalc = {
    isIntraState: true,
    zeroTaxDoc: activeBusiness.gstStatus === 'UNREGISTERED' || activeBusiness.gstStatus === 'COMPOSITION',
    items: [{
      productName: 'Sample Item',
      hsnSac: '8517',
      quantity: 2,
      unit: form.defaultUnit,
      unitPrice: 500,
      grossAmount: 1000,
      itemDisc: 0,
      taxableAmount: 1000,
      gstRate: rate,
      cgstRate: halfRate,
      cgstAmount: cgstAmt,
      sgstRate: halfRate,
      sgstAmount: sgstAmt,
      igstRate: 0,
      igstAmount: 0,
      taxAmount: cgstAmt + sgstAmt,
      lineTotal: 1000 + cgstAmt + sgstAmt
    }],
    totalQuantity: 2,
    subtotalGross: 1000, itemDiscountTotal: 0, invoiceDiscountAmount: 0, totalDiscount: 0,
    taxableTotal: 1000,
    cgstTotal: cgstAmt,
    sgstTotal: sgstAmt,
    igstTotal: 0,
    taxTotal: cgstAmt + sgstAmt,
    freightCharge: 0, insuranceCharge: 0, packingForwardingCharge: 0, otherCharges: 0,
    additionalChargesTaxRate: 0, additionalChargesTaxTotal: 0,
    otherChargesTotal: 0, roundOff: 0,
    grandTotal: 1000 + cgstAmt + sgstAmt,
    paidAmount: 0,
    balanceDue: 1000 + cgstAmt + sgstAmt
  };

  return (
    <QuickBillingLayout title="Billing & Template Settings" subtitle={`Configure defaults, bank/UPI details & invoice layout for ${activeBusiness.businessName}`}>
      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">{msg}</div>}
      <div className="grid xl:grid-cols-12 gap-6 items-start text-xs">
        <form onSubmit={handleSave} className="xl:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="font-extrabold text-sm flex items-center gap-2"><Settings className="w-4 h-4 text-[#12B8A6]" /> Invoice &amp; Tax Defaults</div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold mb-1">Invoice Prefix</label>
              <input value={form.invoicePrefix} onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })} className="w-full h-9 px-3 rounded-xl border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="block font-bold mb-1">Financial Year</label>
              <select value={form.financialYear} onChange={(e) => setForm({ ...form, financialYear: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                {['2024-25', '2025-26', '2026-27'].map((fy) => <option key={fy} value={fy}>{fy}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Default GST Rate (%)</label>
              <select value={form.defaultGstRate} onChange={(e) => setForm({ ...form, defaultGstRate: Number(e.target.value) })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                {(meta.gstRates || [0, 5, 12, 18, 28]).map((r) => <option key={r} value={r}>{r}%</option>)}
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Default Unit</label>
              <select value={form.defaultUnit} onChange={(e) => setForm({ ...form, defaultUnit: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                {(meta.units?.length ? meta.units : [{ code: 'PCS', label: 'Pieces (PCS)' }]).filter((u) => u.code !== 'OTHER').map((u) => <option key={u.code} value={u.code}>{u.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Default Layout Template</label>
              <select value={form.defaultLayout} onChange={(e) => setForm({ ...form, defaultLayout: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                <option value="A4">Standard A4 GST Invoice</option>
                <option value="COMPACT">Compact Invoice</option>
                <option value="THERMAL_80">Thermal Receipt 80mm</option>
                <option value="THERMAL_58">Thermal Receipt 58mm</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Default Payment Method</label>
              <select value={form.defaultPaymentMethod} onChange={(e) => setForm({ ...form, defaultPaymentMethod: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                {['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'CREDIT'].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">A4 PDF Orientation</label>
              <select value={form.pdfOrientation} onChange={(e) => setForm({ ...form, pdfOrientation: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                <option value="LANDSCAPE">Landscape (16-Column Full Width)</option>
                <option value="PORTRAIT">Portrait (Full Borders)</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Default Invoice Copy Type</label>
              <select value={form.defaultCopyType} onChange={(e) => setForm({ ...form, defaultCopyType: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                <option value="ORIGINAL">Original for Recipient</option>
                <option value="DUPLICATE">Duplicate for Transporter</option>
                <option value="TRIPLICATE">Triplicate for Supplier</option>
                <option value="EXTRA">Extra Copy</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Storage Quota Limit (MB)</label>
              <input type="number" min="50" max="102400" value={form.storageQuotaMb} onChange={(e) => setForm({ ...form, storageQuotaMb: Number(e.target.value) })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2.5">
            <div className="font-extrabold text-[#101827]">Bank &amp; UPI Details (Printed on Bills)</div>
            <div className="grid sm:grid-cols-2 gap-2.5">
              <input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} placeholder="Bank Name" className="h-9 px-3 rounded-xl border border-slate-300" />
              <input value={form.bankAccountNo} onChange={(e) => setForm({ ...form, bankAccountNo: e.target.value })} placeholder="Account Number" className="h-9 px-3 rounded-xl border border-slate-300 font-mono" />
              <input value={form.bankIfsc} onChange={(e) => setForm({ ...form, bankIfsc: e.target.value.toUpperCase() })} placeholder="IFSC Code" className="h-9 px-3 rounded-xl border border-slate-300 font-mono" />
              <input value={form.upiId} onChange={(e) => setForm({ ...form, upiId: e.target.value })} placeholder="UPI ID (e.g. shop@okicici)" className="h-9 px-3 rounded-xl border border-slate-300" />
            </div>
          </div>

          <div>
            <label className="block font-bold mb-1">Terms &amp; Conditions</label>
            <textarea rows={2} value={form.termsAndConditions} onChange={(e) => setForm({ ...form, termsAndConditions: e.target.value })} className="w-full p-2.5 rounded-xl border border-slate-300" />
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={form.allowCustomGstRate} onChange={(e) => setForm({ ...form, allowCustomGstRate: e.target.checked })} /> Allow Custom GST Rates on Bills</label>
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={form.roundOffEnabled} onChange={(e) => setForm({ ...form, roundOffEnabled: e.target.checked })} /> Auto Round-Off Grand Total to Nearest Rupee</label>
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={form.publicSharingEnabled} onChange={(e) => setForm({ ...form, publicSharingEnabled: e.target.checked })} /> Enable Public Customer Invoice Share Links</label>
          </div>

          <button type="submit" disabled={busy} className="px-6 h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">
            {busy ? 'Saving...' : 'Save Billing Settings'}
          </button>
        </form>

        <div className="xl:col-span-6 space-y-2">
          <div className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center justify-between">
            <span className="font-extrabold">Live Template Preview ({form.defaultLayout})</span>
            <span className="text-[11px] text-[#64748B]">Updates immediately as you change layout / bank / UPI</span>
          </div>
          <QuickBillingPreview
            business={activeBusiness}
            settings={form}
            layout={form.defaultLayout}
            orientation={form.pdfOrientation}
            copyType={form.defaultCopyType}
            invoiceNo={`${form.invoicePrefix}-2026-0001`}
            invoiceDate={new Date().toISOString().slice(0, 10)}
            invoiceType={activeBusiness.gstStatus === 'REGULAR' ? 'TAX_INVOICE' : 'BILL_OF_SUPPLY'}
            customer={{ name: 'Sample Customer', mobile: '9876543210', state: activeBusiness.state }}
            calc={sampleCalc}
            paymentMethod={form.defaultPaymentMethod}
            termsAndConditions={form.termsAndConditions}
          />
        </div>
      </div>

      <div className="mt-6">
        <QuickBillingStoragePanel title="Billing Document & PDF Storage Management" />
      </div>

      <SuperEmployeesCategoryCard superEmployees={superEmployees} portalLabel="BillNiti Quick Billing" />
    </QuickBillingLayout>
  );
}
