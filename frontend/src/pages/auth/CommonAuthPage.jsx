import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BadgeCheck, Building2, CheckCircle2, Eye, EyeOff, FileText,
  KeyRound, Lock, LogIn, Mail, Phone, Shield, User, UserPlus
} from 'lucide-react';
import AuthBrandShell from '../../components/AuthBrandShell.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';

export default function CommonAuthPage() {
  const navigate = useNavigate();
  const { loginEmployee, registerEmployee } = useAuth();
  const [tab, setTab] = useState('login'); // 'login' | 'register'
  const [showPwd, setShowPwd] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingNotice, setPendingNotice] = useState(null);

  const [loginForm, setLoginForm] = useState(() => ({
    uid: localStorage.getItem('eb_remember_uid') || '',
    password: ''
  }));

  const [regForm, setRegForm] = useState({
    companyCode: '',
    fullName: '',
    mobile: '',
    email: '',
    details: '',
    requestedBranchId: '',
    password: '',
    confirmPassword: ''
  });
  const [companyInfo, setCompanyInfo] = useState(null);
  const [lookupError, setLookupError] = useState('');

  const handleCompanyLookup = async () => {
    setLookupError('');
    setCompanyInfo(null);
    if (!regForm.companyCode.trim()) return;
    try {
      const { data } = await api.get(`/auth/company-lookup/${regForm.companyCode.trim().toUpperCase()}`);
      setCompanyInfo(data);
      if (data.branches?.length && !regForm.requestedBranchId) {
        setRegForm((prev) => ({ ...prev, requestedBranchId: data.branches[0].id }));
      }
    } catch (err) {
      setLookupError(err.response?.data?.error?.message || 'Company ID not found');
    }
  };

  const handleEmployeeLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await loginEmployee({ ...loginForm, rememberMe });
      if (res.user?.mustChangePassword) {
        navigate('/change-password');
      } else if ((res.assignedBranch?.branchType || res.user?.assignedBranch?.branchType) === 'WAREHOUSE') {
        navigate('/warehouse/dashboard');
      } else {
        navigate('/employee/dashboard');
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  };

  const handleEmployeeRegister = async (e) => {
    e.preventDefault();
    setError('');
    setPendingNotice(null);
    if (regForm.password !== regForm.confirmPassword) {
      return setError('Passwords do not match');
    }
    setLoading(true);
    try {
      const res = await registerEmployee({
        ...regForm,
        requestedBranchId: regForm.requestedBranchId || null
      });
      setPendingNotice(res);
      setRegForm({
        companyCode: '',
        fullName: '',
        mobile: '',
        email: '',
        details: '',
        requestedBranchId: '',
        password: '',
        confirmPassword: ''
      });
      setCompanyInfo(null);
    } catch (err) {
      const details = err.response?.data?.error?.details;
      setError(details?.[0]?.message || err.response?.data?.error?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthBrandShell
      badge="Employee Portal & Common Access"
      title={<>Manage Your Business<span className="block">Smarter &amp; Easier</span></>}
      subtitle="Sign in with your official BillMaster Employee UID, or submit a branch access request for Company Owner approval."
    >
      <div>
        {/* Tabs */}
        <div className="flex items-center justify-center border-b border-slate-200 mb-6">
          <button
            type="button"
            onClick={() => { setTab('login'); setError(''); setPendingNotice(null); }}
            className={`px-7 pb-3 text-sm font-bold border-b-2 -mb-px transition ${
              tab === 'login' ? 'border-[#12B8A6] text-[#101827]' : 'border-transparent text-[#64748B] hover:text-[#101827]'
            }`}
          >
            Staff / Employee Login
          </button>
          <button
            type="button"
            onClick={() => { setTab('register'); setError(''); }}
            className={`px-7 pb-3 text-sm font-bold border-b-2 -mb-px transition ${
              tab === 'register' ? 'border-[#12B8A6] text-[#101827]' : 'border-transparent text-[#64748B] hover:text-[#101827]'
            }`}
          >
            Employee Registration
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error}
          </div>
        )}

        {pendingNotice && (
          <div className="mb-5 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs space-y-1.5">
            <div className="font-bold flex items-center gap-1.5 text-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Registration Submitted (Pending Owner Approval)
            </div>
            <p>{pendingNotice.message}</p>
            <p className="text-emerald-700">
              Company: <span className="font-semibold">{pendingNotice.companyName}</span> ({pendingNotice.companyCode}). Once approved by the Owner, you will receive your unique Employee UID to log in.
            </p>
          </div>
        )}

        {tab === 'login' ? (
          <div className="max-w-[400px] mx-auto">
            <div className="text-center mb-6">
              <h2 className="font-display text-2xl font-extrabold text-[#101827]">Staff &amp; Employee Sign In</h2>
              <p className="text-xs text-[#64748B] mt-1">Enter your backend-issued UID (e.g. EMP-0001) and password</p>
            </div>

            <form onSubmit={handleEmployeeLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-[#101827]">Employee UID *</label>
                <div className="relative">
                  <BadgeCheck className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    value={loginForm.uid}
                    onChange={(e) => setLoginForm({ ...loginForm, uid: e.target.value })}
                    placeholder="UID / Employee ID (e.g. EMP-0001)"
                    className="erp-input h-11 pl-10 pr-3.5 text-sm uppercase placeholder:normal-case"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-[#101827]">Password *</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    type={showPwd ? 'text' : 'password'}
                    value={loginForm.password}
                    onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                    placeholder="Enter password"
                    className="erp-input h-11 pl-10 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#101827]"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-2 text-[#64748B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-slate-300 text-[#12B8A6] focus:ring-[#12B8A6]"
                  />
                  Remember me
                </label>
                <Link to="/forgot-password" className="font-semibold text-[#12B8A6] hover:underline">
                  Forgot password?
                </Link>
              </div>

              <button
                disabled={loading}
                type="submit"
                className="w-full h-11 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold text-sm shadow-lg shadow-[#12B8A6]/20 inline-flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                {loading ? 'Signing In...' : 'Login to Workspace'}
              </button>
            </form>
          </div>
        ) : (
          <div className="max-w-[440px] mx-auto">
            <div className="text-center mb-4">
              <h2 className="font-display text-xl font-extrabold text-[#101827]">Employee Registration</h2>
              <p className="text-xs text-[#64748B] mt-0.5">Requests require Company Owner approval &amp; branch assignment</p>
            </div>

            <form onSubmit={handleEmployeeRegister} className="space-y-3">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Building2 className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    value={regForm.companyCode}
                    onChange={(e) => setRegForm({ ...regForm, companyCode: e.target.value.toUpperCase() })}
                    onBlur={handleCompanyLookup}
                    placeholder="Company ID (e.g. COM-2026-0001)"
                    className="erp-input pl-10 pr-3 font-mono uppercase placeholder:font-sans placeholder:normal-case"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCompanyLookup}
                  className="erp-btn-secondary h-10"
                >
                  Verify ID
                </button>
              </div>

              {lookupError && <div className="text-[11px] text-rose-600">{lookupError}</div>}
              {companyInfo && (
                <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between">
                  <span className="font-semibold">{companyInfo.name}</span>
                  <span className="text-[11px] font-mono">{companyInfo.branches.length} active branch(es)</span>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <User className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    value={regForm.fullName}
                    onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
                    placeholder="Full Name *"
                    className="erp-input pl-9 pr-3"
                  />
                </div>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    value={regForm.mobile}
                    onChange={(e) => setRegForm({ ...regForm, mobile: e.target.value })}
                    placeholder="Mobile Number *"
                    className="erp-input pl-9 pr-3"
                  />
                </div>
              </div>

              <div className="relative">
                <Mail className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  required
                  type="email"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  placeholder="Email Address *"
                  className="erp-input pl-10 pr-3"
                />
              </div>

              {companyInfo?.branches?.length > 0 && (
                <select
                  value={regForm.requestedBranchId}
                  onChange={(e) => setRegForm({ ...regForm, requestedBranchId: e.target.value })}
                  className="erp-input"
                >
                  <option value="">Requested Branch (Optional)</option>
                  {companyInfo.branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.branchCode} — {b.name} ({b.city})</option>
                  ))}
                </select>
              )}

              <div className="relative">
                <FileText className="w-4 h-4 text-[#64748B] absolute left-3.5 top-3" />
                <input
                  value={regForm.details}
                  onChange={(e) => setRegForm({ ...regForm, details: e.target.value })}
                  placeholder="Employee Details / Role (e.g. Billing Counter / Storekeeper)"
                  className="erp-input pl-10 pr-3"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    minLength={8}
                    type="password"
                    value={regForm.password}
                    onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                    placeholder="Password (min 8 chars) *"
                    className="erp-input pl-9 pr-3"
                  />
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    minLength={8}
                    type="password"
                    value={regForm.confirmPassword}
                    onChange={(e) => setRegForm({ ...regForm, confirmPassword: e.target.value })}
                    placeholder="Confirm Password *"
                    className="erp-input pl-9 pr-3"
                  />
                </div>
              </div>

              <button
                disabled={loading}
                type="submit"
                className="w-full h-10 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold text-xs shadow-lg shadow-[#12B8A6]/20 inline-flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                <UserPlus className="w-4 h-4" />
                {loading ? 'Submitting Request...' : 'Submit Registration for Approval'}
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Clearly Visible Separate Owner Login Button at Bottom */}
      <div className="mt-8 pt-5 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
        <span className="text-xs text-[#64748B]">Company Owner or Super Admin?</span>
        <Link
          to="/owner/login"
          className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#101827] hover:bg-[#17243A] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition"
        >
          <Shield className="w-3.5 h-3.5 text-[#D6B46A]" />
          Owner Portal Login
        </Link>
      </div>
    </AuthBrandShell>
  );
}
