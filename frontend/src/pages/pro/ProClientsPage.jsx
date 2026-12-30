import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  ClipboardCheck,
  FileText,
  FolderOpen,
  HardDrive,
  Plus,
  Search,
  Shield,
  Users
} from 'lucide-react';
import ProfessionalLayout from '../../layouts/ProfessionalLayout.jsx';
import { useProAuth } from '../../context/ProAuthContext.jsx';
import { proApi } from '../../services/proApi.js';
import { ExportMenu, ProFilterBar } from '../../components/pro/ProToolbar.jsx';

const CLIENT_TYPES = [
  'PRIVATE_LIMITED', 'PUBLIC_LIMITED', 'LLP', 'PARTNERSHIP', 'PROPRIETORSHIP',
  'INDIVIDUAL', 'STARTUP', 'TRUST_SOCIETY', 'NGO', 'LOCAL_VENDOR', 'OTHER'
];

function formatStorageBytes(bytes = 0) {
  const value = Number(bytes || 0);
  if (value <= 0) return '0 B';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(2)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function ProClientsListPage() {
  const { hasProPerm } = useProAuth();
  const [clients, setClients] = useState([]);
  const [filters, setFilters] = useState({ search: '', clientType: 'ALL', industry: '', fyLabel: 'ALL', isActive: 'true' });
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    proApi.get('/clients', { params: filters })
      .then((r) => setClients(r.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [filters]);

  const totalStorageBytes = clients.reduce((sum, c) => sum + Number(c.storageBytes || 0), 0);
  const totalDocuments = clients.reduce((sum, c) => sum + Number(c._count?.documents || 0), 0);
  const totalEngagements = clients.reduce((sum, c) => sum + Number(c._count?.engagements ?? c._count?.audits ?? 0), 0);

  return (
    <ProfessionalLayout
      title="Client Companies & Workspaces"
      subtitle="Isolated client workspaces — financial records, folders, audits & reports never mix across clients."
      actions={
        hasProPerm('pro.client.create') && (
          <Link
            to="/professional/clients/new"
            className="px-4 py-2 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold text-xs inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Add New Client
          </Link>
        )
      }
    >
      <div className="mb-5">
        <ProFilterBar
          moduleKey="clients_directory"
          filters={filters}
          onChange={setFilters}
          onReset={() => setFilters({ search: '', clientType: 'ALL', industry: '', fyLabel: 'ALL', isActive: 'true' })}
          searchPlaceholder="Search by company name, client code, industry, city..."
          rightActions={<ExportMenu basePath="/clients/export" params={filters} filenamePrefix="pro-clients" />}
        >
          <select value={filters.clientType} onChange={(e) => setFilters({ ...filters, clientType: e.target.value })} className="h-9 px-3 rounded-lg border border-slate-300 bg-white">
            <option value="ALL">All Client Types</option>
            {CLIENT_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
          </select>
          <input value={filters.industry} onChange={(e) => setFilters({ ...filters, industry: e.target.value })} placeholder="Filter Industry (e.g. Retail)" className="h-9 px-3 rounded-lg border border-slate-300" />
          <select value={filters.fyLabel} onChange={(e) => setFilters({ ...filters, fyLabel: e.target.value })} className="h-9 px-3 rounded-lg border border-slate-300 bg-white">
            <option value="ALL">All Financial Years</option>
            {['2024-25', '2025-26', '2026-27'].map((fy) => <option key={fy} value={fy}>FY {fy}</option>)}
          </select>
          <select value={filters.isActive} onChange={(e) => setFilters({ ...filters, isActive: e.target.value })} className="h-9 px-3 rounded-lg border border-slate-300 bg-white">
            <option value="true">Active Clients Only</option>
            <option value="ALL">All (Active &amp; Inactive)</option>
          </select>
        </ProFilterBar>

        {!loading && clients.length > 0 && (
          <div className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-[#64748B]">Clients Shown</div>
                <div className="text-lg font-extrabold text-[#101827] mt-0.5">{clients.length}</div>
              </div>
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-[#101827] flex items-center justify-center">
                <Building2 className="w-4 h-4" />
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-[#64748B]">Audit Engagements</div>
                <div className="text-lg font-extrabold text-[#101827] mt-0.5">{totalEngagements}</div>
              </div>
              <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <ClipboardCheck className="w-4 h-4" />
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-[#64748B]">Vault Documents</div>
                <div className="text-lg font-extrabold text-[#101827] mt-0.5">{totalDocuments}</div>
              </div>
              <div className="w-9 h-9 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center">
                <FileText className="w-4 h-4" />
              </div>
            </div>
            <div className="bg-[#101827] rounded-xl border border-[#17243A] px-4 py-3 flex items-center justify-between text-white">
              <div>
                <div className="text-[11px] font-semibold text-slate-300">Section Storage Used</div>
                <div className="text-lg font-extrabold text-[#12B8A6] mt-0.5">{formatStorageBytes(totalStorageBytes)}</div>
              </div>
              <div className="w-9 h-9 rounded-lg bg-[#17243A] text-[#D6B46A] flex items-center justify-center">
                <HardDrive className="w-4 h-4" />
              </div>
            </div>
          </div>
        )}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-[#64748B]">Loading client workspaces...</div>
      ) : clients.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <Building2 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <div className="text-sm font-bold text-[#101827]">No client workspaces found</div>
          <p className="text-xs text-[#64748B] mt-1">Only clients assigned to you (or created by Workspace Owner) appear here.</p>
          {hasProPerm('pro.client.create') && (
            <Link to="/professional/clients/new" className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-bold text-xs">
              <Plus className="w-4 h-4" /> Onboard First Client
            </Link>
          )}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {clients.map((c) => (
            <div key={c.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-[#12B8A6] transition flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="px-2 py-0.5 rounded bg-[#101827] text-[#D6B46A] font-mono text-[10px] font-bold">{c.clientCode}</span>
                    <h3 className="text-base font-extrabold text-[#101827] mt-1.5">{c.companyName}</h3>
                    <div className="text-xs text-[#64748B]">{c.clientType.replace(/_/g, ' ')} {c.industry ? `• ${c.industry}` : ''}</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {c.isActive ? 'ACTIVE' : 'INACTIVE'}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 text-[11px] bg-[#F7F8FA] p-3 rounded-xl">
                  <div><span className="text-[#64748B]">PAN:</span> <span className="font-mono font-bold">{c.pan || '—'}</span></div>
                  <div><span className="text-[#64748B]">GSTIN:</span> <span className="font-mono font-bold">{c.gstin || '—'}</span></div>
                  <div><span className="text-[#64748B]">City:</span> <span className="font-semibold">{c.city || '—'}</span></div>
                  <div><span className="text-[#64748B]">FY:</span> <span className="font-semibold">{c.financialYears?.[0]?.label || c.defaultFyLabel}</span></div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                  <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" /> {c.assignments?.length || 0} assigned</span>
                  <div className="flex items-center gap-2">
                    <span>{c._count?.engagements ?? c._count?.audits ?? 0} audits • {c._count?.documents || 0} docs</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-[#101827] font-semibold">
                      <HardDrive className="w-3 h-3 text-[#12B8A6]" /> {formatStorageBytes(c.storageBytes)}
                    </span>
                  </div>
                </div>
              </div>

              <Link
                to={`/professional/clients/${c.id}`}
                className="mt-4 w-full py-2.5 rounded-xl bg-[#101827] hover:bg-[#17243A] text-white text-xs font-bold flex items-center justify-center gap-2 transition"
              >
                <FolderOpen className="w-4 h-4 text-[#12B8A6]" /> Open Client Workspace <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ))}
        </div>
      )}
    </ProfessionalLayout>
  );
}

export function ProCreateClientPage() {
  const navigate = useNavigate();
  const [employees, setEmployees] = useState([]);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    companyName: '',
    tradeName: '',
    clientType: 'PRIVATE_LIMITED',
    groupName: '',
    businessType: '',
    industry: '',
    registeredAddress: '',
    city: '',
    state: '',
    country: 'India',
    pinCode: '',
    website: '',
    contactPerson: '',
    email: '',
    mobile: '',
    pan: '',
    tan: '',
    gstin: '',
    cin: '',
    llpin: '',
    regNumber: '',
    defaultFyLabel: '2025-26',
    fyStartDate: '2025-04-01',
    fyEndDate: '2026-03-31',
    accountingMethod: 'ACCRUAL',
    currency: 'INR',
    openingBalance: 0,
    gstRegistered: true,
    tdsApplicable: true,
    taxAuditApplicable: false,
    statutoryCategories: ['GST', 'Income Tax'],
    assignedEmployeeIds: []
  });

  useEffect(() => {
    proApi.get('/employees').then((r) => setEmployees(r.data.employees || [])).catch(() => {});
  }, []);

  const update = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  const toggleEmp = (id) => {
    setForm((p) => ({
      ...p,
      assignedEmployeeIds: p.assignedEmployeeIds.includes(id)
        ? p.assignedEmployeeIds.filter((x) => x !== id)
        : [...p.assignedEmployeeIds, id]
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    setSaving(true);
    try {
      const { data } = await proApi.post('/clients', form);
      navigate(`/professional/clients/${data.id}`);
    } catch (error) {
      setErr(error.response?.data?.error?.message || 'Failed to create client');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ProfessionalLayout
      title="Onboard New Client Company"
      subtitle="Automatically creates an isolated client workspace, default FY folder hierarchy, and encrypted confidential IDs."
    >
      {err && <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">{err}</div>}
      <form onSubmit={handleSubmit} className="space-y-5 max-w-5xl">
        {/* Step 1: Basic Info */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-[#101827]">1. Entity &amp; Contact Information</h2>
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="font-semibold block mb-1">Company / Entity Name *</label>
              <input required value={form.companyName} onChange={(e) => update('companyName', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Client Type</label>
              <select value={form.clientType} onChange={(e) => update('clientType', e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
                {CLIENT_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Trade Name</label>
              <input value={form.tradeName} onChange={(e) => update('tradeName', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Industry</label>
              <input value={form.industry} onChange={(e) => update('industry', e.target.value)} placeholder="Manufacturing / IT / Retail" className="w-full h-9 px-3 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Group Name (if any)</label>
              <input value={form.groupName} onChange={(e) => update('groupName', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Contact Person</label>
              <input value={form.contactPerson} onChange={(e) => update('contactPerson', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Client Email</label>
              <input type="email" value={form.email} onChange={(e) => update('email', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Mobile Number</label>
              <input value={form.mobile} onChange={(e) => update('mobile', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold block mb-1">Registered Address</label>
              <input value={form.registeredAddress} onChange={(e) => update('registeredAddress', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-semibold block mb-1">City</label>
                <input value={form.city} onChange={(e) => update('city', e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="font-semibold block mb-1">State</label>
                <input value={form.state} onChange={(e) => update('state', e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
              </div>
            </div>
          </div>
        </section>

        {/* Step 2: Encrypted Registration Info */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#101827]">2. Confidential Tax &amp; Statutory Identifiers</h2>
            <span className="text-[11px] font-semibold text-[#12B8A6] inline-flex items-center gap-1"><Shield className="w-3.5 h-3.5" /> Encrypted at rest &amp; masked for non-authorized staff</span>
          </div>
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="font-semibold block mb-1">PAN</label>
              <input value={form.pan} onChange={(e) => update('pan', e.target.value.toUpperCase())} placeholder="AABCO1234F" className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="font-semibold block mb-1">GSTIN</label>
              <input value={form.gstin} onChange={(e) => update('gstin', e.target.value.toUpperCase())} placeholder="27AABCO1234F1Z2" className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="font-semibold block mb-1">TAN</label>
              <input value={form.tan} onChange={(e) => update('tan', e.target.value.toUpperCase())} className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="font-semibold block mb-1">CIN</label>
              <input value={form.cin} onChange={(e) => update('cin', e.target.value.toUpperCase())} className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="font-semibold block mb-1">LLPIN</label>
              <input value={form.llpin} onChange={(e) => update('llpin', e.target.value.toUpperCase())} className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Other Reg Number</label>
              <input value={form.regNumber} onChange={(e) => update('regNumber', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono" />
            </div>
          </div>
        </section>

        {/* Step 3: Financial Year & Tax Applicability */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
          <h2 className="text-sm font-extrabold text-[#101827]">3. Financial Year &amp; Configurable Tax Applicability</h2>
          <div className="grid sm:grid-cols-5 gap-3">
            <div>
              <label className="font-semibold block mb-1">Financial Year Label</label>
              <input value={form.defaultFyLabel} onChange={(e) => update('defaultFyLabel', e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="font-semibold block mb-1">FY Start Date</label>
              <input type="date" value={form.fyStartDate} onChange={(e) => update('fyStartDate', e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="font-semibold block mb-1">FY End Date</label>
              <input type="date" value={form.fyEndDate} onChange={(e) => update('fyEndDate', e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Method</label>
              <select value={form.accountingMethod} onChange={(e) => update('accountingMethod', e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white">
                <option value="ACCRUAL">Accrual</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Opening Balance</label>
              <input type="number" value={form.openingBalance} onChange={(e) => update('openingBalance', e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
            </div>
          </div>
          <div className="flex flex-wrap gap-5 pt-2">
            <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={form.gstRegistered} onChange={(e) => update('gstRegistered', e.target.checked)} /> GST Registered</label>
            <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={form.tdsApplicable} onChange={(e) => update('tdsApplicable', e.target.checked)} /> TDS Applicable</label>
            <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={form.taxAuditApplicable} onChange={(e) => update('taxAuditApplicable', e.target.checked)} /> Tax Audit Applicable</label>
          </div>
        </section>

        {/* Step 4: Initial Employee Assignment */}
        {employees.length > 0 && (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
            <h2 className="text-sm font-extrabold text-[#101827]">4. Assign Workspace Team Members (Optional)</h2>
            <div className="flex flex-wrap gap-2">
              {employees.filter((e) => !e.isOwner && e.isActive).map((emp) => (
                <label key={emp.id} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-[#F7F8FA] cursor-pointer">
                  <input type="checkbox" checked={form.assignedEmployeeIds.includes(emp.id)} onChange={() => toggleEmp(emp.id)} />
                  <span className="font-semibold">{emp.fullName}</span>
                  <span className="text-[10px] text-[#64748B]">({emp.roleName})</span>
                </label>
              ))}
            </div>
          </section>
        )}

        <div className="flex justify-end gap-3">
          <Link to="/professional/clients" className="px-5 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700">Cancel</Link>
          <button type="submit" disabled={saving} className="px-6 py-2.5 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] text-xs font-bold">
            {saving ? 'Provisioning Client Workspace...' : 'Create Client Workspace'}
          </button>
        </div>
      </form>
    </ProfessionalLayout>
  );
}
