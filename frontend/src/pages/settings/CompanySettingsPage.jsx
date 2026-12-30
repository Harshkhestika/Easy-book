import React, { useEffect, useState } from 'react';
import { CheckCircle2, Save, Upload } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { api, API_BASE_URL } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function CompanySettingsPage() {
  const { hydrateMe } = useAuth();
  const [form, setForm] = useState(null);
  const [logoUrl, setLogoUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/company').then(({ data }) => {
      setForm({
        name: data.name || '',
        businessType: data.businessType || '',
        businessCategories: Array.isArray(data.businessCategories) ? data.businessCategories : [],
        manufacturingEnabled: Boolean(data.manufacturingEnabled),
        allowFractionalPieceSales: Boolean(data.allowFractionalPieceSales),
        allowSelfDispatchReceive: Boolean(data.allowSelfDispatchReceive),
        manufacturingOverheadPolicy: data.manufacturingOverheadPolicy || 'INCLUDE_ALL',
        gstin: data.gstin || '',
        pan: data.pan || '',
        address: data.address || '',
        state: data.state || '',
        stateCode: data.stateCode || '',
        city: data.city || '',
        pinCode: data.pinCode || '',
        email: data.email || '',
        mobile: data.mobile || '',
        allowNegativeStock: Boolean(data.allowNegativeStock),
        forceFirstPwdReset: Boolean(data.forceFirstPwdReset),
        requireOwnerApprovalForWarehouseRequests: Boolean(data.requireOwnerApprovalForWarehouseRequests),
        allowWarehouseDirectSales: data.allowWarehouseDirectSales !== undefined ? Boolean(data.allowWarehouseDirectSales) : true,
        gstApplicableOnInternalTransfers: Boolean(data.gstApplicableOnInternalTransfers),
        inventoryValuationPolicy: data.inventoryValuationPolicy || 'WEIGHTED_AVERAGE',
        expenseApprovalThreshold: data.expenseApprovalThreshold !== undefined ? String(data.expenseApprovalThreshold) : '5000',
        thermalPaperWidth: data.thermalPaperWidth === 58 ? 58 : 80,
        thermalInvoiceTitle: data.thermalInvoiceTitle || 'Retail Invoice',
        thermalShowCustomerDetails: data.thermalShowCustomerDetails !== undefined ? Boolean(data.thermalShowCustomerDetails) : true,
        thermalShowGstBreakdown: data.thermalShowGstBreakdown !== undefined ? Boolean(data.thermalShowGstBreakdown) : true,
        thermalShowDiscount: data.thermalShowDiscount !== undefined ? Boolean(data.thermalShowDiscount) : true,
        thermalShowPaymentDetails: data.thermalShowPaymentDetails !== undefined ? Boolean(data.thermalShowPaymentDetails) : true,
        thermalShowFooter: data.thermalShowFooter !== undefined ? Boolean(data.thermalShowFooter) : true,
        thermalFooterMessage: data.thermalFooterMessage || ''
      });
      setLogoUrl(data.logoUrl || '');
    }).catch((err) => setError(err.response?.data?.error?.message || 'Failed to load company settings'));
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setError('');
    try {
      await api.patch('/company', form);
      await hydrateMe();
      setMsg('Company settings saved to PostgreSQL.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update settings');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setMsg('');
    const fd = new FormData();
    fd.append('logo', file);
    try {
      const { data } = await api.post('/company/logo', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setLogoUrl(data.logoUrl);
      await hydrateMe();
      setMsg('Company logo uploaded successfully.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Logo upload failed');
    }
  };

  const baseOrigin = API_BASE_URL.replace('/api/v1', '');

  return (
    <OwnerLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <PageHeader
          badge="Enterprise Configuration"
          title="Company Settings"
          subtitle="Manage company profile, GSTIN, logo, inventory controls, and password policies."
        />

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {msg && (
          <div className="p-3 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#12B8A6]" /> {msg}
          </div>
        )}

        {!form ? (
          <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 animate-pulse" />
        ) : (
          <form onSubmit={handleSave} className="erp-card p-6 space-y-5">
            <div className="flex flex-wrap items-center gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="w-16 h-16 rounded-2xl border border-slate-200 bg-[#F7F8FA] flex items-center justify-center overflow-hidden">
                {logoUrl ? (
                  <img src={`${baseOrigin}${logoUrl}`} alt="Company Logo" className="w-full h-full object-contain" />
                ) : (
                  <span className="text-xs font-bold text-[#64748B]">LOGO</span>
                )}
              </div>
              <div>
                <label className="erp-btn-secondary cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#12B8A6]" /> Upload Company Logo
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoUpload} className="hidden" />
                </label>
                <p className="text-[11px] text-[#64748B] mt-1">PNG, JPG, or WEBP up to 5MB (used on GST invoice PDFs)</p>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Company Name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} required />
              <Field label="Business Type" value={form.businessType} onChange={(v) => setForm({ ...form, businessType: v })} required />
              <Field label="GSTIN" value={form.gstin} onChange={(v) => setForm({ ...form, gstin: v.toUpperCase() })} />
              <Field label="PAN" value={form.pan} onChange={(v) => setForm({ ...form, pan: v.toUpperCase() })} />
              <Field label="Email" type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} required />
              <Field label="Mobile" value={form.mobile} onChange={(v) => setForm({ ...form, mobile: v })} required />
            </div>

            <Field label="Registered Address" value={form.address} onChange={(v) => setForm({ ...form, address: v })} required />

            <div className="grid sm:grid-cols-3 gap-4">
              <Field label="City" value={form.city} onChange={(v) => setForm({ ...form, city: v })} required />
              <Field label="State" value={form.state} onChange={(v) => setForm({ ...form, state: v })} required />
              <Field label="PIN Code" value={form.pinCode} onChange={(v) => setForm({ ...form, pinCode: v })} required />
            </div>

            <div className="pt-2 space-y-2.5 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="pb-2">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1.5">Business Categories (Multi-select)</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { key: 'RETAIL_SHOP', label: 'Retail Shop' },
                    { key: 'WHOLESALE', label: 'Wholesale' },
                    { key: 'WAREHOUSE', label: 'Warehouse' },
                    { key: 'DISTRIBUTOR', label: 'Distributor' },
                    { key: 'FACTORY_MANUFACTURING', label: 'Factory / Manufacturing Company' }
                  ].map((cat) => {
                    const checked = (form.businessCategories || []).includes(cat.key);
                    return (
                      <label
                        key={cat.key}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs cursor-pointer transition ${
                          checked ? 'bg-[#12B8A6]/12 border-[#12B8A6]/40 text-[#0e9384] font-semibold' : 'bg-[#F7F8FA] dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...new Set([...(form.businessCategories || []), cat.key])]
                              : (form.businessCategories || []).filter((x) => x !== cat.key);
                            setForm((prev) => ({
                              ...prev,
                              businessCategories: next,
                              manufacturingEnabled:
                                cat.key === 'FACTORY_MANUFACTURING' && e.target.checked ? true : prev.manufacturingEnabled
                            }));
                          }}
                          className="rounded border-slate-300 text-[#12B8A6]"
                        />
                        {cat.label}
                      </label>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.manufacturingEnabled}
                  onChange={(e) => setForm({ ...form, manufacturingEnabled: e.target.checked })}
                  className="rounded border-slate-300 text-[#12B8A6]"
                />
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Enable Factory / Manufacturing Module (BOM, Raw Materials, Production Orders &amp; Profit Analytics)
                </span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.allowFractionalPieceSales}
                  onChange={(e) => setForm({ ...form, allowFractionalPieceSales: e.target.checked })}
                  className="rounded border-slate-300 text-[#12B8A6]"
                />
                <span>Allow fractional quantities on piece-based products (PCS / Nos)</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.allowSelfDispatchReceive}
                  onChange={(e) => setForm({ ...form, allowSelfDispatchReceive: e.target.checked })}
                  className="rounded border-slate-300 text-[#12B8A6]"
                />
                <span>Allow dispatcher to self-confirm manual external dispatch receipts (off by default for tighter audit control)</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.allowNegativeStock}
                  onChange={(e) => setForm({ ...form, allowNegativeStock: e.target.checked })}
                  className="rounded border-slate-300 text-[#12B8A6]"
                />
                <span>Allow Negative Stock during sales billing (not recommended unless needed)</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.forceFirstPwdReset}
                  onChange={(e) => setForm({ ...form, forceFirstPwdReset: e.target.checked })}
                  className="rounded border-slate-300 text-[#12B8A6]"
                />
                <span>Force newly approved Employees to change password on first login</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.requireOwnerApprovalForWarehouseRequests}
                  onChange={(e) => setForm({ ...form, requireOwnerApprovalForWarehouseRequests: e.target.checked })}
                  className="rounded border-slate-300 text-[#12B8A6]"
                />
                <span>Require Company Owner approval before Warehouses can approve or dispatch branch stock requests</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.allowWarehouseDirectSales}
                  onChange={(e) => setForm({ ...form, allowWarehouseDirectSales: e.target.checked })}
                  className="rounded border-slate-300 text-[#12B8A6]"
                />
                <span>Allow Direct Customer Sales from Warehouses (tracked separately from Branch Sales &amp; Internal Transfers)</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.gstApplicableOnInternalTransfers}
                  onChange={(e) => setForm({ ...form, gstApplicableOnInternalTransfers: e.target.checked })}
                  className="rounded border-slate-300 text-[#12B8A6]"
                />
                <span>Record informational GST reference on inter-state internal warehouse-to-branch stock transfers</span>
              </label>
              <div className="pt-2 grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Inventory Valuation Policy</label>
                  <select
                    value={form.inventoryValuationPolicy}
                    onChange={(e) => setForm({ ...form, inventoryValuationPolicy: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none focus:border-[#12B8A6]"
                  >
                    <option value="WEIGHTED_AVERAGE">Weighted Average Cost</option>
                    <option value="FIFO">FIFO</option>
                  </select>
                </div>
                <Field
                  label="Daily Expense Approval Threshold (₹ — 0 = auto-approve all)"
                  type="number"
                  value={form.expenseApprovalThreshold}
                  onChange={(v) => setForm({ ...form, expenseApprovalThreshold: v })}
                />
              </div>
            </div>

            {/* Thermal Receipt Settings */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs">
              <div>
                <h2 className="text-sm font-bold">Thermal Receipt PDF &amp; Printer Settings</h2>
                <p className="text-[11px] text-slate-500">
                  Shop name, address, city/state, phone, and GSTIN are automatically pulled from your Company / Branch profile above.
                </p>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Default Thermal Paper Width</label>
                  <select
                    value={form.thermalPaperWidth}
                    onChange={(e) => setForm({ ...form, thermalPaperWidth: Number(e.target.value) })}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none focus:border-[#12B8A6]"
                  >
                    <option value={80}>80mm Standard Thermal Roll (Default)</option>
                    <option value={58}>58mm Compact Thermal Roll</option>
                  </select>
                </div>
                <Field
                  label="Thermal Receipt Title"
                  value={form.thermalInvoiceTitle}
                  onChange={(v) => setForm({ ...form, thermalInvoiceTitle: v })}
                  required
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5 pt-1">
                {[
                  ['thermalShowCustomerDetails', 'Show Customer Details on Receipt'],
                  ['thermalShowGstBreakdown', 'Show GST Slab Breakdown (CGST / SGST / IGST)'],
                  ['thermalShowDiscount', 'Show Discount Row'],
                  ['thermalShowPaymentDetails', 'Show Payment Mode, Tendered & Balance Details'],
                  ['thermalShowFooter', 'Show Footer & E & O.E.']
                ].map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form[key])}
                      onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
                      className="rounded border-slate-300 text-[#12B8A6]"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              <Field
                label="Custom Footer / Thank-You Message (Optional)"
                value={form.thermalFooterMessage}
                onChange={(v) => setForm({ ...form, thermalFooterMessage: v })}
              />
            </div>

            <div className="flex justify-end">
              <button disabled={saving} type="submit" className="px-5 py-2.5 rounded-xl bg-[#12B8A6] hover:bg-[#0e9f90] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60">
                <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </form>
        )}
      </div>
    </OwnerLayout>
  );
}

function Field({ label, value, onChange, type = 'text', required = false }) {
  return (
    <div>
      <label className="block text-[11px] font-semibold text-slate-500 mb-1">{label}</label>
      <input
        required={required}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs outline-none focus:border-[#12B8A6]"
      />
    </div>
  );
}
