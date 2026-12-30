import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2, CheckCircle2, Plus } from 'lucide-react';
import AuthBrandShell from '../../components/AuthBrandShell.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const INDIAN_STATES = [
  { code: '08', name: 'Rajasthan' },
  { code: '07', name: 'Delhi' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '24', name: 'Gujarat' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '06', name: 'Haryana' }
];

export default function OwnerRegisterPage() {
  const navigate = useNavigate();
  const { registerOwner, createFirstBranch } = useAuth();
  const [step, setStep] = useState(1); // 1 = Company+Owner, 2 = First Branch
  const [createdCompany, setCreatedCompany] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    ownerFullName: '',
    companyName: '',
    email: '',
    mobile: '',
    username: '',
    password: '',
    confirmPassword: '',
    businessType: 'Retail & Wholesale Trading',
    gstin: '',
    address: '',
    state: 'Rajasthan',
    stateCode: '08',
    city: '',
    pinCode: ''
  });

  const [branchForm, setBranchForm] = useState({
    name: 'Head Office',
    address: '',
    contactNumber: '',
    email: '',
    managerName: '',
    gstin: '',
    state: 'Rajasthan',
    stateCode: '08',
    city: '',
    pinCode: ''
  });

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      return setError('Passwords do not match');
    }
    setLoading(true);
    try {
      const res = await registerOwner(form);
      setCreatedCompany(res);
      setBranchForm((prev) => ({
        ...prev,
        address: form.address,
        contactNumber: form.mobile,
        email: form.email,
        managerName: form.ownerFullName,
        gstin: form.gstin,
        state: form.state,
        stateCode: form.stateCode,
        city: form.city,
        pinCode: form.pinCode
      }));
      setStep(2);
    } catch (err) {
      const details = err.response?.data?.error?.details;
      setError(details?.[0]?.message || err.response?.data?.error?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handleFirstBranch = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await createFirstBranch(branchForm);
      navigate('/owner/dashboard');
    } catch (err) {
      const details = err.response?.data?.error?.details;
      setError(details?.[0]?.message || err.response?.data?.error?.message || 'Branch creation failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthBrandShell
      badge="First-Time Company Onboarding"
      title={<>Register Your Company<span className="block">In Two Guided Steps</span></>}
      subtitle="Automatically generates your Company ID, Owner UID, Chart of Accounts, Indian GST slabs, and first Branch."
    >
      <div>
        <div className="flex items-center justify-between mb-4">
          <Link to="/owner/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#101827]">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Owner Login
          </Link>
          <span className="px-2.5 py-0.5 rounded-full bg-[#101827] text-[#D6B46A] text-[11px] font-bold">Step {step} of 2</span>
        </div>

        {error && (
          <div className="mb-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error}
          </div>
        )}

        {step === 1 ? (
          <form onSubmit={handleRegister} className="space-y-2.5">
            <h2 className="font-display text-xl font-extrabold text-[#101827] mb-2">Company &amp; Owner Details</h2>

            <div className="grid sm:grid-cols-2 gap-2.5">
              <input required placeholder="Owner Full Name *" value={form.ownerFullName} onChange={(e) => setForm({ ...form, ownerFullName: e.target.value })} className="erp-input" />
              <input required placeholder="Company Legal Name *" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className="erp-input" />
            </div>

            <div className="grid sm:grid-cols-3 gap-2.5">
              <input required type="email" placeholder="Owner Email *" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="erp-input" />
              <input required placeholder="Mobile Number *" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="erp-input" />
              <input required placeholder="Owner Username *" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="erp-input" />
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5">
              <input required placeholder="Business Type (e.g. Retail, Factory) *" value={form.businessType} onChange={(e) => setForm({ ...form, businessType: e.target.value })} className="erp-input" />
              <input placeholder="GSTIN (Optional)" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} className="erp-input uppercase placeholder:normal-case" />
            </div>

            <input required placeholder="Company Registered Address *" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="erp-input" />

            <div className="grid sm:grid-cols-3 gap-2.5">
              <select
                value={form.stateCode}
                onChange={(e) => {
                  const st = INDIAN_STATES.find((s) => s.code === e.target.value);
                  setForm({ ...form, stateCode: e.target.value, state: st?.name || 'Rajasthan' });
                }}
                className="erp-input"
              >
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
              </select>
              <input required placeholder="City *" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="erp-input" />
              <input required placeholder="PIN Code *" value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value })} className="erp-input" />
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5">
              <input required minLength={8} type="password" placeholder="Password (min 8 chars) *" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="erp-input" />
              <input required minLength={8} type="password" placeholder="Confirm Password *" value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} className="erp-input" />
            </div>

            <button
              disabled={loading}
              type="submit"
              className="w-full h-11 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold text-sm shadow-lg shadow-[#12B8A6]/20 inline-flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              <Building2 className="w-4 h-4" />
              {loading ? 'Creating Company & IDs...' : 'Create Company & Continue'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleFirstBranch} className="space-y-3">
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-sm">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Company Created Successfully!
              </div>
              <div>
                Company ID: <span className="font-mono font-bold">{createdCompany?.company?.companyCode}</span> • Owner UID: <span className="font-mono font-bold">{createdCompany?.user?.uid}</span>
              </div>
            </div>

            <h2 className="text-lg font-bold text-[#0f1f3d]">Add Your First Branch</h2>

            <div className="grid sm:grid-cols-2 gap-2.5">
              <input required placeholder="Branch Name" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] text-xs focus:bg-white focus:border-[#12B8A6] outline-none" />
              <input required placeholder="Contact Number" value={branchForm.contactNumber} onChange={(e) => setBranchForm({ ...branchForm, contactNumber: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] text-xs focus:bg-white focus:border-[#12B8A6] outline-none" />
            </div>

            <input required placeholder="Branch Address" value={branchForm.address} onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] text-xs focus:bg-white focus:border-[#12B8A6] outline-none" />

            <div className="grid sm:grid-cols-3 gap-2.5">
              <select
                value={branchForm.stateCode}
                onChange={(e) => {
                  const st = INDIAN_STATES.find((s) => s.code === e.target.value);
                  setBranchForm({ ...branchForm, stateCode: e.target.value, state: st?.name || 'Rajasthan' });
                }}
                className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] text-xs focus:bg-white focus:border-[#12B8A6] outline-none"
              >
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
              </select>
              <input required placeholder="City" value={branchForm.city} onChange={(e) => setBranchForm({ ...branchForm, city: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] text-xs focus:bg-white focus:border-[#12B8A6] outline-none" />
              <input required placeholder="PIN Code" value={branchForm.pinCode} onChange={(e) => setBranchForm({ ...branchForm, pinCode: e.target.value })} className="h-10 px-3 rounded-xl border border-slate-200 bg-[#F7F8FA] text-xs focus:bg-white focus:border-[#12B8A6] outline-none" />
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                disabled={loading}
                type="submit"
                className="flex-1 h-11 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold text-sm inline-flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                {loading ? 'Creating Branch...' : 'Create First Branch & Open Dashboard'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/owner/dashboard')}
                className="erp-btn-secondary h-11 px-4"
              >
                Skip for Now
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-slate-200 text-center text-xs text-[#64748B]">
        Already registered? <Link to="/owner/login" className="font-semibold text-[#12B8A6] hover:underline">Owner Login</Link>
      </div>
    </AuthBrandShell>
  );
}
