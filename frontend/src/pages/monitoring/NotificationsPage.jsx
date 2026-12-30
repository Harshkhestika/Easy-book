import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, CheckCircle2, Clock, ExternalLink, UserCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import OwnerLayout from '../../layouts/OwnerLayout.jsx';
import EmployeeLayout from '../../layouts/EmployeeLayout.jsx';
import WarehouseLayout from '../../layouts/WarehouseLayout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { api } from '../../services/api.js';
import { getSocket } from '../../services/socket.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function NotificationsPage() {
  const { user } = useAuth();
  const isOwner = user?.userType === 'OWNER';
  const isWarehouse = user?.assignedBranch?.branchType === 'WAREHOUSE';
  const Layout = isOwner ? OwnerLayout : isWarehouse ? WarehouseLayout : EmployeeLayout;
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNotifications = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/monitoring/notifications', {
        params: { unreadOnly: unreadOnly ? 'true' : 'false' }
      });
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
      setPendingApprovals(data.pendingApprovals || 0);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [unreadOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    const onRefresh = () => loadNotifications();
    socket.on('notification:updated', onRefresh);
    socket.on('transfer:updated', onRefresh);
    socket.on('staff:request', onRefresh);
    return () => {
      socket.off('notification:updated', onRefresh);
      socket.off('transfer:updated', onRefresh);
      socket.off('staff:request', onRefresh);
    };
  }, [unreadOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  const markRead = async (id) => {
    try {
      await api.patch(`/monitoring/notifications/${id}/read`);
      loadNotifications();
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    try {
      await api.post('/monitoring/notifications/read-all');
      loadNotifications();
    } catch {
      // ignore
    }
  };

  return (
    <Layout>
      <div className="max-w-5xl mx-auto space-y-6">
        <PageHeader
          badge="Real-Time Feed"
          title="Notifications Center"
          subtitle="Real-time alerts for employee registration requests, stock transfers, approvals, and operational updates."
          actions={
            <>
              <button
                onClick={() => setUnreadOnly((v) => !v)}
                className={unreadOnly ? 'erp-btn-primary' : 'erp-btn-secondary'}
              >
                {unreadOnly ? 'Showing Unread' : `Unread (${unreadCount})`}
              </button>
              <button
                onClick={markAllRead}
                disabled={unreadCount === 0}
                className="erp-btn-navy disabled:opacity-50"
              >
                <CheckCheck className="w-4 h-4" /> Mark All Read
              </button>
            </>
          }
        />

        {pendingApprovals > 0 && (
          <div className="p-4 rounded-2xl bg-[#D6B46A]/15 border border-[#D6B46A]/40 flex items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2.5 text-[#101827] dark:text-[#D6B46A]">
              <UserCheck className="w-4 h-4 text-[#D6B46A]" />
              <span>
                You have <strong>{pendingApprovals}</strong> pending employee registration request{pendingApprovals === 1 ? '' : 's'} awaiting approval.
              </span>
            </div>
            <Link to="/owner/pending-registrations" className="erp-btn-primary py-1.5 px-3 shrink-0">
              Review Requests
            </Link>
          </div>
        )}

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}

        {loading ? (
          <div className="h-48 rounded-2xl bg-white border animate-pulse" />
        ) : notifications.length === 0 ? (
          <EmptyState
            icon={<Bell className="w-6 h-6" />}
            title={unreadOnly ? 'No Unread Notifications' : 'All Caught Up'}
            description="System alerts, transfer dispatches, and registration requests appear here in real time."
          />
        ) : (
          <div className="erp-card divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 flex items-start justify-between gap-4 ${n.readAt ? 'opacity-75' : 'bg-[#12B8A6]/5 dark:bg-[#12B8A6]/10'}`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#101827] text-white">
                      {n.type}
                    </span>
                    {!n.readAt && <span className="w-2 h-2 rounded-full bg-[#12B8A6]" />}
                    <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {new Date(n.createdAt).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{n.title}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{n.message}</p>
                  {n.metadata?.route && (
                    <Link
                      to={n.metadata.route}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#12B8A6] hover:underline mt-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      {n.type === 'STOCK_DISPATCH' && !isOwner ? 'View Dispatch & Confirm Receipt' : 'Open Related View'}
                    </Link>
                  )}
                </div>
                {!n.readAt ? (
                  <button
                    onClick={() => markRead(n.id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50 shrink-0 inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Mark Read
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400 shrink-0">Read</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
