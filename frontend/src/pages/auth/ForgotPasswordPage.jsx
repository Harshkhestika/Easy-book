import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, KeyRound, Mail } from 'lucide-react';
import AuthBrandShell from '../../components/AuthBrandShell.jsx';
import { api } from '../../services/api.js';

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [identifier, setIdentifier] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [info, setInfo] = useState('');
  const [devCode, setDevCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequestCode = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { identifier });
      setInfo(data.message);
      if (data.devResetCode) setDevCode(data.devResetCode);
      setStep(2);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to initiate reset');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      return setError('Passwords do not match');
    }
    setLoading(true);
    try {
      const { data } = await api.post('/auth/reset-password', {
        identifier,
        resetToken,
        newPassword,
        confirmPassword
      });
      setInfo(data.message);
      setTimeout(() => navigate('/login'), 1200);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Invalid or expired reset code');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthBrandShell
      badge="Account Recovery"
      title={<>Reset Your<span className="block">BillMaster Password</span></>}
      subtitle="Verify your account identifier and reset code to securely rotate your session and restore access."
    >
      <div>
        <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#101827] mb-6">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Login
        </Link>

        <div className="max-w-[390px] mx-auto">
          <h2 className="font-display text-2xl font-extrabold text-[#101827] mb-1">Forgot Password</h2>
          <p className="text-xs text-[#64748B] mb-5">
            {step === 1 ? 'Enter your Email, Username, Owner UID, or Employee UID' : 'Enter the reset code and choose a strong new password'}
          </p>

          {error && <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
          {info && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-[#12B8A6]" />
                {info}
              </div>
              {devCode && (
                <div className="font-mono text-xs pt-1">
                  Development Reset Code: <span className="font-bold">{devCode}</span>
                </div>
              )}
            </div>
          )}

          {step === 1 ? (
            <form onSubmit={handleRequestCode} className="space-y-4">
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Email / Username / EMP-0001 / OWN-0001"
                  className="erp-input h-11 pl-10 pr-3.5 text-sm"
                />
              </div>
              <button
                disabled={loading}
                type="submit"
                className="w-full h-11 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold text-sm transition disabled:opacity-60"
              >
                {loading ? 'Generating Reset Code...' : 'Request Reset Code'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleReset} className="space-y-3.5">
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="6-Digit Reset Code"
                  className="erp-input h-11 pl-10 pr-3.5 text-sm font-mono"
                />
              </div>
              <input
                required
                minLength={8}
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New Password (min 8 chars)"
                className="erp-input h-11 px-3.5 text-sm"
              />
              <input
                required
                minLength={8}
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm New Password"
                className="erp-input h-11 px-3.5 text-sm"
              />
              <button
                disabled={loading}
                type="submit"
                className="w-full h-11 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold text-sm transition disabled:opacity-60"
              >
                {loading ? 'Updating Password...' : 'Reset Password'}
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="pt-4 text-center text-xs text-slate-400">BillMaster Secure Session Recovery</div>
    </AuthBrandShell>
  );
}
