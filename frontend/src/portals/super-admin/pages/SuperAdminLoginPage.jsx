import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useSuperAdminAuth } from '../context/SuperAdminAuthContext.jsx';

export default function SuperAdminLoginPage() {
  const { loginSa } = useSuperAdminAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await loginSa(identifier, password);
      navigate('/super-admin/dashboard', { replace: true });
    } catch (error) {
      setErr(error.response?.data?.error?.message || 'Super Admin login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#101827] flex items-center justify-center p-4">
      <div className="w-full max-w-4xl bg-white rounded-3xl overflow-hidden shadow-2xl grid lg:grid-cols-12">
        {/* Left Navy Authority Panel */}
        <div className="lg:col-span-5 bg-[#17243A] text-white p-7 sm:p-9 flex flex-col justify-between">
          <div className="space-y-5">
            <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-[#12B8A6]">
              <ArrowLeft className="w-3.5 h-3.5" /> Back to BillMaster
            </Link>
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold flex items-center justify-center">
                SA
              </div>
              <div>
                <div className="text-xl font-extrabold">Bill<span className="text-[#12B8A6]">Master</span></div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-[#D6B46A]">Super Admin Control Center</div>
              </div>
            </div>
            <h1 className="text-2xl font-extrabold leading-snug">
              Central Platform Governance &amp; Monitoring
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Authorised Super Admins manage portals, module hierarchies, user access, unified files, PostgreSQL inspections, real backups, and system configuration.
            </p>
          </div>
          <div className="pt-6 border-t border-white/10 text-[11px] text-slate-300 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#12B8A6] shrink-0" />
            <span>Isolated SUPER_ADMIN JWT token domain • Strictly guarded</span>
          </div>
        </div>

        {/* Right Login Form */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 p-7 sm:p-10 space-y-4 text-xs flex flex-col justify-center">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#12B8A6]/15 text-[#0F766E] font-bold text-[10px] uppercase tracking-wider">
              <Lock className="w-3 h-3" /> Restricted Authority Access
            </span>
            <h2 className="text-xl font-extrabold text-[#101827] mt-2">Sign in to Super Admin Center</h2>
            <p className="text-[#64748B] mt-0.5">Use your Super Admin Email/UID (e.g. SA-0001) or Staff Employee ID (e.g. EMP-0001).</p>
          </div>

          {err && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {err}
            </div>
          )}

          <div>
            <label className="block font-bold text-[#101827] mb-1">Super Admin Email or UID *</label>
            <input
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="admin@billmaster.in or SA-0001"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#12B8A6]"
            />
          </div>

          <div>
            <label className="block font-bold text-[#101827] mb-1">Password *</label>
            <div className="relative">
              <input
                required
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter Super Admin password"
                className="w-full h-10 pl-3 pr-10 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#12B8A6]"
              />
              <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-2.5 text-[#64748B]">
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {import.meta.env.DEV && (
            <div className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200 text-[11px] text-[#475569]">
              <strong>Dev Bootstrap Account:</strong> <code className="font-mono">admin@billmaster.in</code> / <code className="font-mono">Super@12345</code>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-11 rounded-xl bg-[#101827] hover:bg-[#17243A] text-white font-extrabold text-sm transition disabled:opacity-60"
          >
            {busy ? 'Authenticating...' : 'Enter Super Admin Control Center'}
          </button>
        </form>
      </div>
    </div>
  );
}
