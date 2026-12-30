import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  LogIn,
  ShieldCheck,
  Store,
  UserPlus,
  Zap
} from 'lucide-react';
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
  { value: 'COMPOSITION', label: 'Composition Scheme (Bill of Supply)' },
  { value: 'UNREGISTERED', label: 'Unregistered Business' },
  { value: 'OTHER', label: 'Other Applicable Category' }
];

export default function QuickBillingAuthPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { qbProfile, activeBusiness, meta, persistQbSession, ssoFromExistingPortal } = useQuickBilling();

  const initialMode = searchParams.get('mode') === 'register'
    ? 'register'
    : searchParams.get('mode') === 'forgot'
      ? 'forgot'
      : searchParams.get('mode') === 'reset'
        ? 'reset'
        : 'login';

  const [tab, setTab] = useState(initialMode);
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Login form
  const [loginIdent, setLoginIdent] = useState('');
  const [loginPw, setLoginPw] = useState('');

  // Register form
  const [reg, setReg] = useState({
    fullName: '',
    mobile: '',
    email: '',
    password: '',
    confirmPassword: '',
    businessName: '',
    businessType: 'RETAIL_SHOP',
    gstStatus: 'REGULAR',
    state: 'Delhi',
    gstin: ''
  });

  // Forgot & reset
  const [forgotEmail, setForgotEmail] = useState('');
  const [devResetToken, setDevResetToken] = useState('');
  const [resetToken, setResetToken] = useState(searchParams.get('token') || '');
  const [newPassword, setNewPassword] = useState('');

  const hasExistingErpOrProToken = Boolean(
    localStorage.getItem('eb_access_token') || localStorage.getItem('eb_pro_access_token')
  );

  useEffect(() => {
    if (qbProfile) {
      navigate(activeBusiness ? '/quick-billing/dashboard' : '/quick-billing/setup', { replace: true });
    }
  }, [qbProfile, activeBusiness, navigate]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const { data } = await qbApi.post('/auth/login', { identifier: loginIdent.trim(), password: loginPw });
      persistQbSession(data);
      if (data.businesses?.length > 0) {
        navigate('/quick-billing/dashboard', { replace: true });
      } else {
        navigate('/quick-billing/setup', { replace: true });
      }
    } catch (error) {
      setErr(error.response?.data?.error?.message || error.message || 'Sign in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setErr('');
    if (reg.password !== reg.confirmPassword) {
      setErr('Password and Confirm Password do not match');
      return;
    }
    setBusy(true);
    try {
      const { data } = await qbApi.post('/auth/register', {
        ...reg,
        gstin: reg.gstStatus === 'UNREGISTERED' ? null : (reg.gstin.trim() || null)
      });
      persistQbSession(data);
      navigate('/quick-billing/setup', { replace: true });
    } catch (error) {
      setErr(error.response?.data?.error?.message || error.message || 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSsoBridge = async () => {
    setErr('');
    setBusy(true);
    try {
      const data = await ssoFromExistingPortal();
      if (data?.businesses?.length > 0) navigate('/quick-billing/dashboard', { replace: true });
      else navigate('/quick-billing/setup', { replace: true });
    } catch (error) {
      setErr(error.response?.data?.error?.message || 'Could not continue with current BillMaster session');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setErr('');
    setInfoMsg('');
    setBusy(true);
    try {
      const { data } = await qbApi.post('/auth/forgot-password', { email: forgotEmail.trim() });
      setInfoMsg(data.message);
      if (data.devResetToken) {
        setDevResetToken(data.devResetToken);
        setResetToken(data.devResetToken);
      }
    } catch (error) {
      setErr(error.response?.data?.error?.message || 'Failed to send reset link');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setErr('');
    setInfoMsg('');
    setBusy(true);
    try {
      const { data } = await qbApi.post('/auth/reset-password', { token: resetToken.trim(), newPassword });
      setInfoMsg(data.message);
      setTab('login');
    } catch (error) {
      setErr(error.response?.data?.error?.message || 'Password reset failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#101827] flex flex-col">
      <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#101827] text-white font-extrabold flex items-center justify-center text-xs border border-[#12B8A6]/40 shadow-sm">
            B<span className="text-[#12B8A6]">M</span>
          </div>
          <div>
            <span className="text-base font-extrabold tracking-tight text-[#101827]">
              Bill<span className="text-[#12B8A6]">Master</span> Quick Billing
            </span>
            <span className="ml-2 px-2 py-0.5 rounded-full bg-[#12B8A6]/15 text-[#0F766E] text-[10px] font-bold">
              GST BILL GENERATOR
            </span>
          </div>
        </Link>
        <Link to="/" className="text-xs font-semibold text-[#64748B] hover:text-[#101827] inline-flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Homepage
        </Link>
      </header>

      <div className="flex-1 max-w-6xl w-full mx-auto px-4 py-8 lg:py-12 grid lg:grid-cols-12 gap-8 items-start">
        {/* Left Value Panel */}
        <div className="lg:col-span-5 space-y-5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#12B8A6]/15 text-[#0F766E] text-xs font-bold">
            <Zap className="w-3.5 h-3.5" /> CREATE GST BILLS IN SECONDS
          </div>
          <h1 className="text-3xl font-extrabold text-[#101827] leading-tight">
            Simple, Fast &amp; Professional Billing Portal
          </h1>
          <p className="text-sm text-[#475569] leading-relaxed">
            Built for shops, traders, wholesalers &amp; freelancers. No warehouse or full accounting setup needed — enter items manually and print A4 or 58mm/80mm receipts right away.
          </p>

          <div className="space-y-2.5 text-xs">
            {[
              'Use an existing BillMaster ERP or CA Portal login without creating duplicate accounts',
              'Manage multiple shops or businesses under one Quick Billing login',
              'Automatic CGST + SGST (same-state) & IGST (inter-state) + 2-level discounts',
              'Download PDFs, share via WhatsApp or secure unguessable customer links'
            ].map((pt) => (
              <div key={pt} className="flex items-start gap-2 bg-white p-3 rounded-xl border border-slate-200">
                <CheckCircle2 className="w-4 h-4 text-[#12B8A6] shrink-0 mt-0.5" />
                <span className="font-medium text-[#17243A]">{pt}</span>
              </div>
            ))}
          </div>

          {hasExistingErpOrProToken && (
            <div className="p-4 rounded-2xl bg-[#101827] text-white space-y-2.5 shadow-lg">
              <div className="flex items-center gap-2 text-xs font-bold text-[#12B8A6]">
                <ShieldCheck className="w-4 h-4" /> Existing BillMaster Session Detected
              </div>
              <p className="text-xs text-slate-300">
                You are already logged into BillMaster in this browser. Open Quick Billing using your current account!
              </p>
              <button
                type="button"
                onClick={handleSsoBridge}
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-extrabold text-xs transition"
              >
                Continue with Current BillMaster Account →
              </button>
            </div>
          )}
        </div>

        {/* Right Auth Card */}
        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8">
          <div className="flex flex-wrap gap-2 border-b border-slate-100 pb-4 mb-5 text-xs font-bold">
            <button
              type="button"
              onClick={() => { setTab('login'); setErr(''); setInfoMsg(''); }}
              className={`px-4 py-2 rounded-xl inline-flex items-center gap-1.5 transition ${tab === 'login' ? 'bg-[#101827] text-white' : 'bg-[#F7F8FA] text-[#475569]'}`}
            >
              <LogIn className="w-3.5 h-3.5" /> Sign In (Quick Billing / BillMaster)
            </button>
            <button
              type="button"
              onClick={() => { setTab('register'); setErr(''); setInfoMsg(''); }}
              className={`px-4 py-2 rounded-xl inline-flex items-center gap-1.5 transition ${tab === 'register' ? 'bg-[#12B8A6] text-[#101827]' : 'bg-[#F7F8FA] text-[#475569]'}`}
            >
              <UserPlus className="w-3.5 h-3.5" /> New Shop / Register Free
            </button>
          </div>

          {err && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
              {err}
            </div>
          )}
          {infoMsg && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold space-y-1">
              <div>{infoMsg}</div>
              {devResetToken && (
                <div>
                  Dev Reset Token: <code className="font-mono bg-white px-1.5 py-0.5 rounded border">{devResetToken}</code>{' '}
                  <button type="button" onClick={() => setTab('reset')} className="underline font-bold ml-1">Open Reset Form →</button>
                </div>
              )}
            </div>
          )}

          {tab === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200 text-[#475569]">
                Sign in with your <strong>Quick Billing email</strong>, or reuse your existing <strong>Main BillMaster ERP</strong> or <strong>CA Professional Portal</strong> credentials.
              </div>
              <div>
                <label className="block font-bold text-[#101827] mb-1">Email Address / BillMaster Login ID *</label>
                <input
                  type="text"
                  required
                  value={loginIdent}
                  onChange={(e) => setLoginIdent(e.target.value)}
                  placeholder="shopkeeper@example.com or existing BillMaster email/ID"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#12B8A6]"
                />
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <label className="font-bold text-[#101827]">Password *</label>
                  <button type="button" onClick={() => setTab('forgot')} className="text-[#12B8A6] font-bold hover:underline">
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    value={loginPw}
                    onChange={(e) => setLoginPw(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-10 px-3 pr-10 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#12B8A6]"
                  />
                  <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-2.5 text-slate-400">
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-xl bg-[#101827] hover:bg-[#17243A] text-white font-extrabold text-sm transition disabled:opacity-60"
              >
                {busy ? 'Signing in...' : 'Open Quick Billing'}
              </button>
            </form>
          )}

          {tab === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5 text-xs">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#101827] mb-1">Full Name *</label>
                  <input required value={reg.fullName} onChange={(e) => setReg({ ...reg, fullName: e.target.value })} placeholder="Rajesh Sharma" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
                </div>
                <div>
                  <label className="block font-bold text-[#101827] mb-1">Mobile Number *</label>
                  <input required value={reg.mobile} onChange={(e) => setReg({ ...reg, mobile: e.target.value })} placeholder="9876543210" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-[#101827] mb-1">Email Address *</label>
                  <input type="email" required value={reg.email} onChange={(e) => setReg({ ...reg, email: e.target.value })} placeholder="rajesh@sharmaelectronics.in" className="w-full h-9 px-3 rounded-xl border border-slate-300" />
                </div>
                <div>
                  <label className="block font-bold text-[#101827] mb-1">Password * (min 6 chars)</label>
                  <input type="password" required minLength={6} value={reg.password} onChange={(e) => setReg({ ...reg, password: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
                </div>
                <div>
                  <label className="block font-bold text-[#101827] mb-1">Confirm Password *</label>
                  <input type="password" required minLength={6} value={reg.confirmPassword} onChange={(e) => setReg({ ...reg, confirmPassword: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300" />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F7F8FA] border border-slate-200 space-y-3">
                <div className="font-extrabold text-[#101827] flex items-center gap-1.5">
                  <Store className="w-4 h-4 text-[#12B8A6]" /> Shop / Business Information
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-[#101827] mb-1">Business / Shop Name *</label>
                    <input required value={reg.businessName} onChange={(e) => setReg({ ...reg, businessName: e.target.value })} placeholder="Sharma Electronics" className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white" />
                  </div>
                  <div>
                    <label className="block font-bold text-[#101827] mb-1">Business Type *</label>
                    <select value={reg.businessType} onChange={(e) => setReg({ ...reg, businessType: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                      {BUSINESS_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#101827] mb-1">GST Registration Status *</label>
                    <select value={reg.gstStatus} onChange={(e) => setReg({ ...reg, gstStatus: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                      {GST_STATUS_OPTIONS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#101827] mb-1">Business State *</label>
                    <select value={reg.state} onChange={(e) => setReg({ ...reg, state: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white">
                      {(meta.states?.length ? meta.states : [{ name: 'Delhi', code: '07' }, { name: 'Punjab', code: '03' }, { name: 'Maharashtra', code: '27' }]).map((s) => (
                        <option key={s.code} value={s.name}>{s.name} ({s.code})</option>
                      ))}
                    </select>
                  </div>
                  {reg.gstStatus !== 'UNREGISTERED' && (
                    <div>
                      <label className="block font-bold text-[#101827] mb-1">GSTIN (optional during quick signup)</label>
                      <input value={reg.gstin} onChange={(e) => setReg({ ...reg, gstin: e.target.value.toUpperCase() })} placeholder="03ABCDE1234F1Z5" maxLength={15} className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white font-mono" />
                    </div>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-extrabold text-sm transition disabled:opacity-60"
              >
                {busy ? 'Creating Account...' : 'Create Free Billing Account & Setup Profile →'}
              </button>
            </form>
          )}

          {tab === 'forgot' && (
            <form onSubmit={handleForgot} className="space-y-4 text-xs">
              <div className="font-bold text-sm flex items-center gap-1.5"><KeyRound className="w-4 h-4 text-[#12B8A6]" /> Forgot Password</div>
              <input type="email" required value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} placeholder="Enter registered Quick Billing email" className="w-full h-10 px-3 rounded-xl border border-slate-300" />
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className="px-5 h-10 rounded-xl bg-[#101827] text-white font-bold">Send Reset Link</button>
                <button type="button" onClick={() => setTab('login')} className="px-4 h-10 rounded-xl border border-slate-300 font-bold">Back to Login</button>
              </div>
            </form>
          )}

          {tab === 'reset' && (
            <form onSubmit={handleReset} className="space-y-4 text-xs">
              <div className="font-bold text-sm flex items-center gap-1.5"><FileText className="w-4 h-4 text-[#12B8A6]" /> Reset Password</div>
              <input required value={resetToken} onChange={(e) => setResetToken(e.target.value)} placeholder="Reset Token" className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono" />
              <input type="password" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New Password (min 6 chars)" className="w-full h-10 px-3 rounded-xl border border-slate-300" />
              <button type="submit" disabled={busy} className="px-5 h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-bold">Update Password</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
