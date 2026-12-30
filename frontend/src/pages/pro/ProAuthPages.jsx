import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Briefcase,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  FileUp,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  UserCheck
} from 'lucide-react';
import { useProAuth } from '../../context/ProAuthContext.jsx';
import { proApi } from '../../services/proApi.js';

function ProAuthShell({ title, subtitle, badge, children, footer }) {
  return (
    <div className="min-h-screen bg-[#101827] text-white flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-5/12 bg-gradient-to-br from-[#101827] via-[#17243A] to-[#0B1220] p-8 sm:p-12 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-white/10">
        <div>
          <Link to="/professional" className="inline-flex items-center gap-2 text-xs text-slate-300 hover:text-white mb-8">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to BillMaster Professional
          </Link>
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold flex items-center justify-center text-base">
              EB
            </div>
            <div>
              <div className="text-lg font-extrabold tracking-tight">BillMaster Professional</div>
              <div className="text-xs text-[#D6B46A] font-medium">Audit, CA Firm &amp; Client Management</div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#12B8A6]/15 border border-[#12B8A6]/35 text-[#12B8A6] text-xs font-semibold mb-4">
            <ShieldCheck className="w-3.5 h-3.5" /> {badge}
          </span>
          <h1 className="text-3xl font-extrabold leading-tight">{title}</h1>
          <p className="text-sm text-slate-300 mt-3 leading-relaxed">{subtitle}</p>
        </div>

        <div className="mt-10 pt-6 border-t border-white/10 space-y-2 text-xs text-slate-400">
          <div className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-[#12B8A6]" /> Completely isolated from Business ERP warehouse &amp; branch logins</div>
          <div className="flex items-center gap-2"><Lock className="w-4 h-4 text-[#12B8A6]" /> Encrypted PAN / TAN / GSTIN / CIN storage with RBAC &amp; client scoping</div>
          <div className="pt-2">
            Are you a client viewing shared audit reports?{' '}
            <Link to="/client-portal/login" className="text-[#D6B46A] font-semibold hover:underline">
              Open Client Portal →
            </Link>
          </div>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="lg:w-7/12 bg-[#F7F8FA] text-[#101827] flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8">
          {children}
          {footer && <div className="mt-6 pt-5 border-t border-slate-100 text-xs text-[#64748B]">{footer}</div>}
        </div>
      </div>
    </div>
  );
}

export function ProLoginPage() {
  const { persistSession, proUser } = useProAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [workspaceCode, setWorkspaceCode] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [needs2fa, setNeeds2fa] = useState(false);
  const [devCodeHint, setDevCodeHint] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (proUser) navigate('/professional/dashboard', { replace: true });
  }, [proUser, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await proApi.post('/auth/login', {
        identifier: identifier.trim(),
        password,
        workspaceCode: workspaceCode.trim() || undefined,
        ...(needs2fa ? { twoFactorCode } : {})
      });
      if (data.requiresTwoFactor) {
        setNeeds2fa(true);
        setDevCodeHint(data.devTwoFactorCode || '');
        setLoading(false);
        return;
      }
      persistSession(data);
      navigate('/professional/dashboard', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ProAuthShell
      badge="ISOLATED FIRM AUTHENTICATION"
      title="Sign in to Your Professional Workspace"
      subtitle="Access assigned client vaults, financial analytics, working papers, audit checklists, and report publishing."
      footer={
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              New firm or consultant?{' '}
              <Link to="/professional/register" className="text-[#12B8A6] font-bold hover:underline">Create Workspace</Link>
            </span>
            <Link to="/login" className="text-slate-500 hover:text-[#101827]">Looking for Business ERP Login?</Link>
          </div>
          {import.meta.env.DEV && (
            <div className="pt-1 border-t border-slate-100">
              <Link to="/professional/demo-accounts" className="text-[11px] font-bold text-[#D6B46A] hover:underline">
                Dev Mode: View Seeded Demo Workspaces &amp; Test Credentials →
              </Link>
            </div>
          )}
        </div>
      }
    >
      <h2 className="text-xl font-extrabold text-[#101827]">Professional Login</h2>
      <p className="text-xs text-[#64748B] mt-1">
        CA / Workspace Owners: sign in with <strong>Email or 7-digit ID</strong>. Employees: sign in with <strong>6-digit Employee ID only</strong>.
      </p>

      {error && <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">{error}</div>}
      {needs2fa && (
        <div className="mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
          Enter the 6-digit Two-Factor Verification code.
          {devCodeHint && <span className="ml-2 font-bold">Dev Code: {devCodeHint}</span>}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-[#17243A] mb-1">Owner Email / 7-Digit Owner ID / 6-Digit Employee ID *</label>
          <input
            type="text"
            required
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="e.g. partner@firm.in, 1000001 (Owner), or 100002 (Employee)"
            className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#12B8A6]"
          />
          <p className="mt-1 text-[11px] text-[#64748B]">
            Employees must enter their 6-digit numeric Employee ID. Only Workspace Owners can sign in via email.
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-[#17243A]">Password *</label>
            <Link to="/professional/forgot-password" className="text-xs text-[#12B8A6] font-semibold hover:underline">
              Forgot Password?
            </Link>
          </div>
          <div className="relative">
            <input
              type={showPw ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full h-10 px-3 pr-10 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#12B8A6]"
            />
            <button
              type="button"
              onClick={() => setShowPw(!showPw)}
              className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
            >
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#17243A] mb-1">Workspace Code (optional if email spans multiple firms)</label>
          <input
            type="text"
            value={workspaceCode}
            onChange={(e) => setWorkspaceCode(e.target.value)}
            placeholder="e.g. PRO-2026-0001"
            className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#12B8A6]"
          />
        </div>

        {needs2fa && (
          <div>
            <label className="block text-xs font-semibold text-[#17243A] mb-1">Two-Factor OTP *</label>
            <input
              type="text"
              required
              value={twoFactorCode}
              onChange={(e) => setTwoFactorCode(e.target.value)}
              placeholder="6-digit code"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#12B8A6]"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full h-11 rounded-xl bg-[#101827] hover:bg-[#17243A] text-white font-bold text-sm transition disabled:opacity-60"
        >
          {loading ? 'Signing in...' : 'Sign In to Professional Portal'}
        </button>
      </form>
    </ProAuthShell>
  );
}

export function ProRegisterPage() {
  const { persistSession } = useProAuth();
  const navigate = useNavigate();
  const [accountType, setAccountType] = useState('CA_FIRM');
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    mobile: '',
    password: '',
    confirmPassword: '',
    firmName: '',
    address: '',
    city: '',
    state: '',
    country: 'India',
    pinCode: '',
    website: '',
    caMembershipNo: '',
    frnNo: '',
    designation: '',
    practiceType: '',
    cinNo: '',
    businessType: '',
    serviceCategory: '',
    businessRegDetails: ''
  });
  const [logoFile, setLogoFile] = useState(null);
  const [credentialDoc, setCredentialDoc] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const update = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      setError('Password and Confirm Password must match');
      return;
    }
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('accountType', accountType);
      Object.entries(form).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) fd.append(k, v);
      });
      if (logoFile) fd.append('logo', logoFile);
      if (credentialDoc) fd.append('credentialDoc', credentialDoc);

      const { data } = await proApi.post('/auth/register', fd);
      persistSession(data);
      navigate('/professional/dashboard', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Workspace registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ProAuthShell
      badge="PRIMARY ADMINISTRATOR ONBOARDING"
      title="Register Your Independent Professional Workspace"
      subtitle="Creates an isolated multi-client workspace with default role templates and a unique Workspace ID. Professional credentials remain Unverified / Pending Review unless verified."
      footer={
        <span>
          Already registered?{' '}
          <Link to="/professional/login" className="text-[#12B8A6] font-bold hover:underline">Sign In Here</Link>
        </span>
      }
    >
      <h2 className="text-xl font-extrabold text-[#101827]">Create Professional Account</h2>
      <p className="text-xs text-[#64748B] mt-1">Select your account category to tailor organization fields.</p>

      <div className="grid grid-cols-3 gap-2 mt-4">
        {[
          { key: 'CA_FIRM', label: 'CA / CA Firm', icon: Briefcase },
          { key: 'DIRECTOR_OWNER', label: 'Director / Owner', icon: Building2 },
          { key: 'VENDOR_CONSULTANT', label: 'Consultant / Vendor', icon: UserCheck }
        ].map((t) => {
          const Icon = t.icon;
          const active = accountType === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setAccountType(t.key)}
              className={`p-2.5 rounded-xl border text-left transition ${
                active ? 'border-[#12B8A6] bg-[#12B8A6]/10 text-[#101827]' : 'border-slate-200 hover:bg-slate-50 text-[#64748B]'
              }`}
            >
              <Icon className={`w-4 h-4 mb-1 ${active ? 'text-[#12B8A6]' : 'text-slate-400'}`} />
              <div className="text-[11px] font-bold">{t.label}</div>
            </button>
          );
        })}
      </div>

      {error && <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">{error}</div>}

      <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs">
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="font-semibold block mb-1">Full Name *</label>
            <input required value={form.fullName} onChange={(e) => update('fullName', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
          </div>
          <div>
            <label className="font-semibold block mb-1">{accountType === 'DIRECTOR_OWNER' ? 'Company Name *' : 'Firm / Organization Name *'}</label>
            <input required value={form.firmName} onChange={(e) => update('firmName', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
          </div>
          <div>
            <label className="font-semibold block mb-1">Work Email *</label>
            <input type="email" required value={form.email} onChange={(e) => update('email', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
          </div>
          <div>
            <label className="font-semibold block mb-1">Mobile Number *</label>
            <input required value={form.mobile} onChange={(e) => update('mobile', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
          </div>
          <div>
            <label className="font-semibold block mb-1">Password (min 8 chars) *</label>
            <input type="password" required minLength={8} value={form.password} onChange={(e) => update('password', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
          </div>
          <div>
            <label className="font-semibold block mb-1">Confirm Password *</label>
            <input type="password" required minLength={8} value={form.confirmPassword} onChange={(e) => update('confirmPassword', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
          </div>
        </div>

        <div>
          <label className="font-semibold block mb-1">Office Address *</label>
          <input required value={form.address} onChange={(e) => update('address', e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300" />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div>
            <label className="font-semibold block mb-1">City *</label>
            <input required value={form.city} onChange={(e) => update('city', e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
          </div>
          <div>
            <label className="font-semibold block mb-1">State *</label>
            <input required value={form.state} onChange={(e) => update('state', e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
          </div>
          <div>
            <label className="font-semibold block mb-1">Country</label>
            <input value={form.country} onChange={(e) => update('country', e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
          </div>
          <div>
            <label className="font-semibold block mb-1">PIN Code *</label>
            <input required value={form.pinCode} onChange={(e) => update('pinCode', e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-300" />
          </div>
        </div>

        {accountType === 'CA_FIRM' && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid sm:grid-cols-2 gap-2.5">
            <div>
              <label className="font-semibold block mb-1">CA Membership No (optional)</label>
              <input value={form.caMembershipNo} onChange={(e) => update('caMembershipNo', e.target.value)} className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Firm Registration No (FRN)</label>
              <input value={form.frnNo} onChange={(e) => update('frnNo', e.target.value)} className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Designation</label>
              <input value={form.designation} onChange={(e) => update('designation', e.target.value)} placeholder="Managing Partner" className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Practice Type</label>
              <input value={form.practiceType} onChange={(e) => update('practiceType', e.target.value)} placeholder="Statutory & Tax Audit" className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white" />
            </div>
          </div>
        )}

        {accountType === 'DIRECTOR_OWNER' && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid sm:grid-cols-3 gap-2.5">
            <div>
              <label className="font-semibold block mb-1">CIN (optional)</label>
              <input value={form.cinNo} onChange={(e) => update('cinNo', e.target.value)} className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Designation</label>
              <input value={form.designation} onChange={(e) => update('designation', e.target.value)} placeholder="Director" className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Business Type</label>
              <input value={form.businessType} onChange={(e) => update('businessType', e.target.value)} placeholder="Group Holdings" className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white" />
            </div>
          </div>
        )}

        {accountType === 'VENDOR_CONSULTANT' && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid sm:grid-cols-2 gap-2.5">
            <div>
              <label className="font-semibold block mb-1">Service Category</label>
              <input value={form.serviceCategory} onChange={(e) => update('serviceCategory', e.target.value)} placeholder="Tax / GST Consulting" className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white" />
            </div>
            <div>
              <label className="font-semibold block mb-1">Business Registration Details</label>
              <input value={form.businessRegDetails} onChange={(e) => update('businessRegDetails', e.target.value)} placeholder="Optional" className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white" />
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3 pt-1">
          <label className="flex items-center gap-2 p-2.5 rounded-xl border border-dashed border-slate-300 cursor-pointer hover:bg-slate-50">
            <FileUp className="w-4 h-4 text-[#12B8A6] shrink-0" />
            <span className="truncate text-[11px]">{logoFile ? logoFile.name : 'Organization Logo (optional)'}</span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => setLogoFile(e.target.files?.[0] || null)} />
          </label>
          <label className="flex items-center gap-2 p-2.5 rounded-xl border border-dashed border-slate-300 cursor-pointer hover:bg-slate-50">
            <ShieldCheck className="w-4 h-4 text-[#D6B46A] shrink-0" />
            <span className="truncate text-[11px]">{credentialDoc ? credentialDoc.name : 'Credential Doc for Review (optional)'}</span>
            <input type="file" accept=".pdf,image/*" className="hidden" onChange={(e) => setCredentialDoc(e.target.files?.[0] || null)} />
          </label>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full h-11 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold text-sm transition disabled:opacity-60"
        >
          {loading ? 'Provisioning Workspace...' : 'Create Professional Workspace'}
        </button>
      </form>
    </ProAuthShell>
  );
}

export function ProForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await proApi.post('/auth/forgot-password', { email });
      setSent(data);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ProAuthShell badge="ACCOUNT RECOVERY" title="Reset Professional Password" subtitle="Request a secure reset token for your BillMaster Professional account.">
      <h2 className="text-lg font-extrabold flex items-center gap-2"><Mail className="w-5 h-5 text-[#12B8A6]" /> Forgot Password</h2>
      {sent ? (
        <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-2">
          <div className="font-bold">Reset request recorded</div>
          <p>{sent.message}</p>
          {sent.devResetToken && (
            <div className="p-2 rounded bg-white border font-mono break-all">
              Dev Reset Token: {sent.devResetToken} —{' '}
              <Link to={`/professional/reset-password?token=${sent.devResetToken}`} className="text-[#12B8A6] font-bold underline">
                Open Reset Form
              </Link>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Registered work email" className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm" />
          <button type="submit" disabled={loading} className="w-full h-10 rounded-xl bg-[#101827] text-white text-sm font-bold">
            {loading ? 'Sending...' : 'Request Reset Link'}
          </button>
        </form>
      )}
    </ProAuthShell>
  );
}

export function ProResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [token, setToken] = useState(params.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await proApi.post('/auth/reset-password', { token, newPassword });
      setDone(true);
      setTimeout(() => navigate('/professional/login'), 1500);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Reset failed');
    }
  };

  return (
    <ProAuthShell badge="PASSWORD RESET" title="Choose a New Password" subtitle="All active device sessions will be signed out after password reset.">
      <h2 className="text-lg font-extrabold flex items-center gap-2"><KeyRound className="w-5 h-5 text-[#12B8A6]" /> Set New Password</h2>
      {error && <div className="mt-3 p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}
      {done ? (
        <div className="mt-4 p-4 rounded-xl bg-emerald-50 text-xs text-emerald-800 font-semibold">Password updated! Redirecting to login...</div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <input required value={token} onChange={(e) => setToken(e.target.value)} placeholder="Reset Token" className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-mono" />
          <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password (min 8 chars)" className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm" />
          <button type="submit" className="w-full h-10 rounded-xl bg-[#12B8A6] text-[#101827] text-sm font-bold">Update Password</button>
        </form>
      )}
    </ProAuthShell>
  );
}

export function ProAcceptInvitationPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const { persistSession } = useProAuth();
  const navigate = useNavigate();
  const [inviteInfo, setInviteInfo] = useState(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    proApi.get(`/auth/invitation/${token}`)
      .then((r) => setInviteInfo(r.data))
      .catch((err) => setError(err.response?.data?.error?.message || 'Invitation invalid or expired'));
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const { data } = await proApi.post('/auth/accept-invitation', { token, password });
      persistSession(data);
      navigate('/professional/dashboard', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to activate employee account');
    }
  };

  return (
    <ProAuthShell badge="TEAM INVITATION" title="Accept Team Invitation" subtitle="Activate your BillMaster Professional employee profile and access your assigned client workspaces.">
      <h2 className="text-lg font-extrabold">Complete Employee Setup</h2>
      {error && <div className="mt-3 p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}
      {inviteInfo && (
        <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
          <div><span className="font-bold">Firm:</span> {inviteInfo.firmName}</div>
          <div><span className="font-bold">Name:</span> {inviteInfo.fullName} ({inviteInfo.email})</div>
          <div><span className="font-bold">Role:</span> {inviteInfo.roleName}</div>
        </div>
      )}
      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Create password (min 8 chars)" className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm" />
        <button type="submit" disabled={!token} className="w-full h-10 rounded-xl bg-[#12B8A6] text-[#101827] text-sm font-bold">
          Activate Account &amp; Enter Portal
        </button>
      </form>
    </ProAuthShell>
  );
}
