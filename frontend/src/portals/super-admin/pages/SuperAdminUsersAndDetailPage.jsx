import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Eye, Search, ShieldOff, UserCheck, X } from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { fmtInr, fmtStorageMb, PORTAL_META, PortalSwitcherBar } from '../components/SuperAdminPortalTabs.jsx';
import { saApi } from '../services/superAdminApi.js';

export default function SuperAdminUsersAndDetailPage() {
  const { portalKey: paramPortal } = useParams();
  const portalKey = (paramPortal || 'CA_AUDIT').toUpperCase();

  const [users, setUsers] = useState([]);
  const [leads, setLeads] = useState([]);
  const [traffic, setTraffic] = useState({ pageViews: 0, uniqueVisitors: 0 });
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const load = () => {
    setLoading(true);
    if (portalKey === 'PUBLIC_WEBSITE') {
      saApi.get('/leads', { params: { status: statusFilter, search } })
        .then((r) => {
          setLeads(r.data.leads || []);
          setTraffic(r.data.traffic || { pageViews: 0, uniqueVisitors: 0 });
        })
        .finally(() => setLoading(false));
    } else {
      saApi.get('/users', { params: { portal: portalKey, status: statusFilter, search } })
        .then((r) => setUsers(r.data.users || []))
        .finally(() => setLoading(false));
    }
  };

  useEffect(() => {
    load();
  }, [portalKey, statusFilter]);

  const openDetail = (u) => {
    setLoadingDetail(true);
    saApi.get(`/users/${portalKey}/${u.id}/detail`)
      .then((r) => setDetail(r.data))
      .catch(() => {})
      .finally(() => setLoadingDetail(false));
  };

  const toggleUserStatus = async (u, active) => {
    await saApi.patch(`/users/${u.portal}/${u.id}/status`, { active });
    load();
    if (detail?.profile?.id === u.id) openDetail(u);
  };

  const updateLeadStatus = async (leadId, status) => {
    await saApi.patch(`/leads/${leadId}`, { status });
    load();
  };

  const portalLabel = PORTAL_META[portalKey]?.label || portalKey;

  return (
    <SuperAdminLayout
      title={`${portalLabel} — Users & Accounts`}
      subtitle="Full user directory with subscription, storage, payment history, offers, sessions & moderation"
      breadcrumb={['Users', portalLabel]}
    >
      <PortalSwitcherBar basePath="/super-admin/users-portal" activePortal={portalKey} />

      <div className="bg-white rounded-2xl border border-slate-200 p-3 mb-4 flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, UID, company..." className="w-full h-8 outline-none" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 px-2.5 rounded-lg border border-slate-200 font-semibold">
          <option value="ALL">All Statuses</option>
          {portalKey === 'PUBLIC_WEBSITE' ? (
            <>
              <option value="NEW">New</option>
              <option value="CONTACTED">Contacted</option>
              <option value="CONVERTED">Converted</option>
            </>
          ) : (
            <>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </>
          )}
        </select>
        <button type="button" onClick={load} className="h-8 px-4 rounded-lg bg-[#101827] text-white font-bold">Filter</button>
      </div>

      {portalKey === 'PUBLIC_WEBSITE' ? (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] uppercase font-bold text-[#64748B]">Page Views</div><div className="text-xl font-extrabold">{traffic.pageViews}</div></div>
            <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] uppercase font-bold text-[#64748B]">Unique Visitors</div><div className="text-xl font-extrabold">{traffic.uniqueVisitors}</div></div>
            <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] uppercase font-bold text-[#64748B]">Captured Leads</div><div className="text-xl font-extrabold">{leads.length}</div></div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-[10px] uppercase text-[#64748B] border-b">
                <tr>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Name / Company</th>
                  <th className="px-4 py-2.5">Contact</th>
                  <th className="px-4 py-2.5">Portal Interest</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {leads.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 font-bold">{l.leadType}</td>
                    <td className="px-4 py-2.5"><b>{l.name}</b><div className="text-[#64748B]">{l.companyName || '—'}</div></td>
                    <td className="px-4 py-2.5">{l.email}<div className="text-[#64748B]">{l.mobile || '—'}</div></td>
                    <td className="px-4 py-2.5">{l.portalInterest}</td>
                    <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded-full bg-slate-100 font-bold text-[10px]">{l.status}</span></td>
                    <td className="px-4 py-2.5 text-right">
                      <select value={l.status} onChange={(e) => updateLeadStatus(l.id, e.target.value)} className="h-7 px-2 rounded-lg border text-[11px] font-bold">
                        {['NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED', 'ARCHIVED'].map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-[10px] uppercase text-[#64748B] border-b">
              <tr>
                <th className="px-4 py-2.5">UID / Code</th>
                <th className="px-4 py-2.5">User</th>
                <th className="px-4 py-2.5">Role / Account Type</th>
                <th className="px-4 py-2.5">Business / Firm</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Last Login</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {loading ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">Loading portal users...</td></tr>
              ) : users.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">No users found for this portal.</td></tr>
              ) : users.map((u) => (
                <tr key={`${u.portal}-${u.id}`} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 font-mono font-bold">{u.uid}</td>
                  <td className="px-4 py-2.5">
                    <div className="font-bold text-[#101827]">{u.name}</div>
                    <div className="text-[11px] text-[#64748B]">{u.email}</div>
                  </td>
                  <td className="px-4 py-2.5">{u.accountType}</td>
                  <td className="px-4 py-2.5">{u.businessName}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      u.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                    }`}>
                      {u.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-[#64748B]">{u.lastLogin ? new Date(u.lastLogin).toLocaleDateString() : 'Never'}</td>
                  <td className="px-4 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openDetail(u)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-[#101827] hover:text-white font-bold"
                    >
                      <Eye className="w-3 h-3" /> Full Profile
                    </button>
                    {u.status === 'ACTIVE' ? (
                      <button
                        type="button"
                        onClick={() => toggleUserStatus(u, false)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-bold"
                      >
                        <ShieldOff className="w-3 h-3" /> Suspend
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleUserStatus(u, true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50 font-bold"
                      >
                        <UserCheck className="w-3 h-3" /> Activate
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Full User Profile Detail Drawer */}
      {(detail || loadingDetail) && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto p-6 shadow-2xl space-y-5 text-xs">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <div className="text-[11px] font-mono text-[#0F766E] font-bold">{detail?.profile?.uid} • {portalKey}</div>
                <h3 className="text-lg font-extrabold text-[#101827]">{detail?.profile?.fullName || 'Loading profile...'}</h3>
                <div className="text-[#64748B]">{detail?.profile?.email} • {detail?.profile?.mobile || 'No phone'}</div>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            {detail && (
              <>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#F7F8FA] border">
                    <div className="text-[10px] font-bold uppercase text-[#64748B]">Subscription</div>
                    <div className="font-extrabold text-sm mt-1">{detail.subscription?.planName || 'Free Tier'}</div>
                    <div className="text-[11px] text-[#0F766E] font-bold">{detail.subscription?.status || 'FREE'}</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F7F8FA] border">
                    <div className="text-[10px] font-bold uppercase text-[#64748B]">Storage Used / Quota</div>
                    <div className="font-extrabold text-sm mt-1">
                      {fmtStorageMb(detail.storage.usedMb)} / {fmtStorageMb(detail.storage.allocatedMb)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F7F8FA] border">
                    <div className="text-[10px] font-bold uppercase text-[#64748B]">Verified Payments</div>
                    <div className="font-extrabold text-sm mt-1">{detail.payments.length} transactions</div>
                  </div>
                </div>

                <div>
                  <h4 className="font-extrabold text-[#101827] mb-2">Linked Businesses / Workspaces ({detail.businesses.length})</h4>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {detail.businesses.map((b) => (
                      <div key={b.id} className="p-2.5 rounded-xl border bg-slate-50">
                        <div className="font-bold">{b.name}</div>
                        <div className="text-[10px] font-mono text-[#64748B]">{b.code}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="font-extrabold text-[#101827] mb-2">Payment History ({detail.payments.length})</h4>
                  {detail.payments.length === 0 ? <p className="text-[#64748B]">No payment transactions linked to this user.</p> : (
                    <div className="border rounded-xl overflow-hidden">
                      <table className="w-full text-[11px]">
                        <thead className="bg-slate-50 border-b"><tr><th className="p-2 text-left">TXN</th><th className="p-2 text-left">Plan</th><th className="p-2 text-right">Net</th><th className="p-2">Status</th></tr></thead>
                        <tbody className="divide-y">
                          {detail.payments.map((p) => (
                            <tr key={p.id}><td className="p-2 font-mono">{p.transactionId}</td><td className="p-2">{p.planName}</td><td className="p-2 text-right font-bold">{fmtInr(p.netAmount)}</td><td className="p-2 text-center">{p.paymentStatus}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="font-extrabold text-[#101827] mb-2">Offers & Referrals Applied</h4>
                  <div className="space-y-1.5">
                    {detail.offerAllocations.map((o) => (
                      <div key={o.id} className="p-2.5 rounded-xl border flex justify-between items-center">
                        <div><b>{o.offer?.offerCode}</b> — {o.valueLabel}</div>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold inline-flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> {o.status}</span>
                      </div>
                    ))}
                    {detail.offerAllocations.length === 0 && <p className="text-[#64748B]">No offers assigned.</p>}
                  </div>
                </div>

                <div>
                  <h4 className="font-extrabold text-[#101827] mb-2">Recent Sessions ({detail.loginHistory.length})</h4>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {detail.loginHistory.map((s) => (
                      <div key={s.id} className="p-2 rounded-lg bg-slate-50 border text-[11px] flex justify-between">
                        <span>{s.ipAddress || 'Unknown IP'} • {(s.userAgent || '').slice(0, 40)}</span>
                        <span className="text-[#64748B]">{new Date(s.createdAt).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </SuperAdminLayout>
  );
}
