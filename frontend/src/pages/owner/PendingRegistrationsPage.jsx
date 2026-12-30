import React, { useEffect, useState } from 'react';
import { Check, Clock, UserCheck, X } from 'lucide-react';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function PendingRegistrationsPage() {
  const { branches } = useAuth();
  const [requests, setRequests] = useState([]);
  const [statusTab, setStatusTab] = useState('PENDING_APPROVAL');
  const [branchMap, setBranchMap] = useState({});
  const [forceResetMap, setForceResetMap] = useState({});
  const [rejectId, setRejectId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadRequests = async () => {
    try {
      const { data } = await api.get('/auth/pending-requests');
      setRequests(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load requests');
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const handleApprove = async (reqItem) => {
    setError('');
    setNotice('');
    const branchId = branchMap[reqItem.id] || reqItem.requestedBranchId || branches[0]?.id;
    if (!branchId) return setError('Create a branch first before approving.');
    try {
      const { data } = await api.post(`/auth/requests/${reqItem.id}/approve`, {
        branchId,
        forcePasswordChange: Boolean(forceResetMap[reqItem.id])
      });
      setNotice(data.activationInstructions);
      loadRequests();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Approval failed');
    }
  };

  const handleReject = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post(`/auth/requests/${rejectId}/reject`, { reason: rejectReason });
      setRejectId(null);
      setRejectReason('');
      loadRequests();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Rejection failed');
    }
  };

  const filtered = requests.filter((r) => r.status === statusTab);

  return (
    <OwnerLayout>
      <div className="max-w-5xl mx-auto space-y-6">
        <PageHeader
          badge="Onboarding Queue"
          title="Employee Registration Requests"
          subtitle="Review registrations, assign an official branch, and generate unique EMP-XXXX UIDs."
        />

        <div className="flex gap-2">
          {[
            { key: 'PENDING_APPROVAL', label: 'Pending' },
            { key: 'APPROVED', label: 'Approved' },
            { key: 'REJECTED', label: 'Rejected' }
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => setStatusTab(t.key)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                statusTab === t.key ? 'bg-[#101827] text-white' : 'bg-white border border-slate-200 text-[#64748B]'
              }`}
            >
              {t.label} ({requests.filter((r) => r.status === t.key).length})
            </button>
          ))}
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
        {notice && <div className="p-3.5 rounded-xl bg-[#12B8A6]/10 border border-[#12B8A6]/30 text-[#0f766e] text-xs font-medium">{notice}</div>}

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Clock className="w-6 h-6" />}
            title="No Requests in This Queue"
            description="Employee registration requests submitted from the common login page appear here for review."
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => (
              <div key={item.id} className="erp-card p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">{item.fullName}</span>
                    <StatusBadge status={item.status} />
                  </div>
                  <div className="text-[#64748B]">{item.email} • {item.mobile}</div>
                  {item.details && <div className="text-[#101827] dark:text-slate-300">Details: {item.details}</div>}
                  {item.requestedBranch && (
                    <div className="text-[#12B8A6] font-semibold">Requested: {item.requestedBranch.branchCode} — {item.requestedBranch.name}</div>
                  )}
                  {item.rejectionReason && <div className="text-rose-600">Reason: {item.rejectionReason}</div>}
                </div>

                {item.status === 'PENDING_APPROVAL' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={branchMap[item.id] || item.requestedBranchId || branches[0]?.id || ''}
                      onChange={(e) => setBranchMap({ ...branchMap, [item.id]: e.target.value })}
                      className="erp-input h-9 w-auto"
                    >
                      {branches.map((b) => <option key={b.id} value={b.id}>{b.branchCode} — {b.name}</option>)}
                    </select>
                    <label className="inline-flex items-center gap-1.5 text-[#64748B] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(forceResetMap[item.id])}
                        onChange={(e) => setForceResetMap({ ...forceResetMap, [item.id]: e.target.checked })}
                        className="accent-[#12B8A6]"
                      />
                      Force pwd change
                    </label>
                    <button onClick={() => handleApprove(item)} className="erp-btn-primary h-9 px-3.5">
                      <Check className="w-3.5 h-3.5" /> Approve &amp; Generate UID
                    </button>
                    <button onClick={() => setRejectId(item.id)} className="px-3.5 h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1">
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {rejectId && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleReject} className="w-full max-w-md bg-white rounded-2xl p-6 space-y-4">
            <h2 className="font-bold text-base flex items-center gap-2"><UserCheck className="w-4 h-4 text-rose-600" /> Reject Registration</h2>
            <textarea
              required
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Provide rejection reason..."
              className="w-full p-3 rounded-xl border border-slate-200 text-xs outline-none"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRejectId(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold">Confirm Reject</button>
            </div>
          </form>
        </div>
      )}
    </OwnerLayout>
  );
}
