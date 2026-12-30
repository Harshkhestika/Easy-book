import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2, Eye, EyeOff, Lock, LogIn, ShieldCheck, User } from 'lucide-react';
import AuthBrandShell from '../../components/AuthBrandShell.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

export default function OwnerLoginPage() {
  const navigate = useNavigate();
  const { loginOwner } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await loginOwner({ identifier, password, rememberMe });
      navigate('/owner/dashboard');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Authorized Company Owner credentials required');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthBrandShell
      badge="Company Owner Portal"
      title={<>Executive Control<span className="block">Across All Branches</span></>}
      subtitle="Dedicated secure sign-in for authorized Company Owners. Employees cannot access Owner endpoints or dashboards."
      footerBanner="Strict Owner-Only RBAC & Company Isolation"
    >
      <div>
        <div className="flex items-center justify-between mb-6">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#101827]">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Staff Login
          </Link>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#D6B46A] bg-[#101827] px-3 py-1 rounded-full">
            <ShieldCheck className="w-3.5 h-3.5 text-[#12B8A6]" /> Owner Portal
          </span>
        </div>

        <div className="max-w-[400px] mx-auto pt-2">
          <div className="text-center mb-6">
            <h2 className="font-display text-2xl font-extrabold text-[#101827]">Owner Sign In</h2>
            <p className="text-xs text-[#64748B] mt-1">Sign in using Owner Email, Username, or Owner UID</p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-[#101827]">Owner Identifier *</label>
              <div className="relative">
                <User className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Owner Email / Username / Owner UID"
                  className="erp-input h-11 pl-10 pr-3.5 text-sm"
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
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
              {loading ? 'Verifying Owner...' : 'Sign In to Owner Dashboard'}
            </button>
          </form>
        </div>
      </div>

      <div className="mt-8 pt-5 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
        <span className="text-xs text-[#64748B]">New business setting up BillMaster?</span>
        <Link
          to="/owner/register"
          className="w-full sm:w-auto px-4 py-2 rounded-xl border border-[#101827] text-[#101827] hover:bg-[#101827] hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
        >
          <Building2 className="w-3.5 h-3.5" />
          First-Time Company Registration
        </Link>
      </div>
    </AuthBrandShell>
  );
}
