import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, KeyRound, Lock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api, getTokens, setTokens } from '../../services/api.js';

export default function ChangePasswordPage() {
  const navigate = useNavigate();
  const { user, hydrateMe } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (form.newPassword !== form.confirmPassword) {
      return setError('New passwords do not match');
    }
    setLoading(true);
    try {
      const { data } = await api.post('/auth/change-password', form);
      const { remember } = getTokens();
      setTokens(data.accessToken, data.refreshToken, remember);
      await hydrateMe();
      setSuccess(data.message);
      setTimeout(() => {
        navigate(user?.userType === 'OWNER' ? '/owner/dashboard' : '/employee/dashboard');
      }, 900);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to change password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl p-7 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#101827] text-[#12B8A6] flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-lg font-extrabold text-[#101827]">Change Password</h1>
            <p className="text-xs text-[#64748B]">
              {user?.mustChangePassword ? 'Password update required before continuing' : `Signed in as ${user?.uid}`}
            </p>
          </div>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {success && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> {success}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              required
              type="password"
              value={form.currentPassword}
              onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
              placeholder="Current Password"
              className="erp-input h-11 pl-10 pr-3.5 text-sm"
            />
          </div>
          <input
            required
            minLength={8}
            type="password"
            value={form.newPassword}
            onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
            placeholder="New Password (min 8 chars)"
            className="erp-input h-11 px-3.5 text-sm"
          />
          <input
            required
            minLength={8}
            type="password"
            value={form.confirmPassword}
            onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
            placeholder="Confirm New Password"
            className="erp-input h-11 px-3.5 text-sm"
          />
          <div className="flex gap-2.5 pt-1">
            <button
              disabled={loading}
              type="submit"
              className="flex-1 h-11 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold text-sm transition disabled:opacity-60"
            >
              {loading ? 'Updating...' : 'Update Password'}
            </button>
            {!user?.mustChangePassword && (
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="px-4 h-11 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
