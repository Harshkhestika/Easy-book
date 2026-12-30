import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, HelpCircle, Plug, Plus, Send, Shield, XCircle } from 'lucide-react';
import SuperAdminLayout from '../components/SuperAdminLayout.jsx';
import { FOUR_PORTALS } from '../components/SuperAdminPortalTabs.jsx';
import { saApi } from '../services/superAdminApi.js';

export function SuperAdminNotificationsPage() {
  const [items, setItems] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ portalKey: 'PLATFORM', title: '', message: '', category: 'SYSTEM', severity: 'INFO' });

  const load = () => saApi.get('/notifications').then((r) => setItems(r.data.notifications || []));
  useEffect(() => { load(); }, []);

  const markRead = async (id) => {
    await saApi.patch(`/notifications/${id}/read`);
    load();
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    await saApi.post('/notifications', form);
    setShowCreate(false);
    setForm({ portalKey: 'PLATFORM', title: '', message: '', category: 'SYSTEM', severity: 'INFO' });
    load();
  };

  return (
    <SuperAdminLayout
      title="Notifications & System Alerts"
      subtitle="Expiry alerts, payment events, lead captures, support escalations & platform broadcasts"
      breadcrumb={['Notifications']}
      actions={
        <button type="button" onClick={() => setShowCreate(true)} className="px-3.5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] text-xs font-extrabold inline-flex items-center gap-1">
          <Plus className="w-3.5 h-3.5" /> Broadcast Alert
        </button>
      }
    >
      <div className="space-y-3">
        {items.map((n) => (
          <div key={n.id} className={`bg-white rounded-2xl border p-4 flex items-start justify-between gap-4 text-xs ${n.isRead ? 'border-slate-200 opacity-75' : 'border-[#12B8A6]'}`}>
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#101827] text-[#12B8A6] flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">{n.portalKey}</span>
                  <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-bold">{n.category} • {n.severity}</span>
                </div>
                <div className="font-extrabold text-sm text-[#101827] mt-1">{n.title}</div>
                <p className="text-[#475569] mt-0.5">{n.message}</p>
                <div className="text-[10px] text-[#64748B] mt-1">{new Date(n.createdAt).toLocaleString()}</div>
              </div>
            </div>
            {!n.isRead && (
              <button type="button" onClick={() => markRead(n.id)} className="px-3 py-1 rounded-lg border font-bold shrink-0 hover:bg-slate-50">
                Mark Read
              </button>
            )}
          </div>
        ))}
        {items.length === 0 && <div className="bg-white rounded-2xl border p-8 text-center text-xs text-[#64748B]">No notifications yet.</div>}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="w-full max-w-md bg-white rounded-2xl p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold">Create Platform Alert</h3>
            <input required placeholder="Title *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <textarea required rows={3} placeholder="Message *" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className="w-full p-3 rounded-xl border" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Publish</button>
            </div>
          </form>
        </div>
      )}
    </SuperAdminLayout>
  );
}

export function SuperAdminSupportPage() {
  const [tickets, setTickets] = useState([]);
  const [active, setActive] = useState(null);
  const [reply, setReply] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ portalKey: 'CA_AUDIT', requesterName: '', requesterEmail: '', businessName: '', category: 'TECHNICAL', priority: 'MEDIUM', subject: '', description: '' });

  const load = () => {
    saApi.get('/support/tickets').then((r) => {
      const list = r.data.tickets || [];
      setTickets(list);
      if (active) setActive(list.find((t) => t.id === active.id) || null);
    });
  };

  useEffect(() => { load(); }, []);

  const createTicket = async (e) => {
    e.preventDefault();
    await saApi.post('/support/tickets', form);
    setShowNew(false);
    setForm({ portalKey: 'CA_AUDIT', requesterName: '', requesterEmail: '', businessName: '', category: 'TECHNICAL', priority: 'MEDIUM', subject: '', description: '' });
    load();
  };

  const sendReply = async (e) => {
    e.preventDefault();
    if (!active || !reply.trim()) return;
    await saApi.post(`/support/tickets/${active.id}/reply`, { message: reply });
    setReply('');
    load();
  };

  const updateStatus = async (id, status) => {
    await saApi.patch(`/support/tickets/${id}`, { status });
    load();
  };

  return (
    <SuperAdminLayout
      title="Support & Helpdesk"
      subtitle="Cross-portal user support tickets, status workflow & team responses"
      breadcrumb={['Support & Helpdesk']}
      actions={
        <button type="button" onClick={() => setShowNew(true)} className="px-3.5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] text-xs font-extrabold inline-flex items-center gap-1">
          <Plus className="w-3.5 h-3.5" /> New Ticket
        </button>
      }
    >
      <div className="grid lg:grid-cols-12 gap-5 text-xs">
        <div className="lg:col-span-5 space-y-2.5">
          {tickets.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActive(t)}
              className={`w-full text-left p-4 rounded-2xl border transition ${active?.id === t.id ? 'bg-[#101827] text-white border-[#101827]' : 'bg-white border-slate-200 hover:border-[#12B8A6]'}`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold text-[#12B8A6]">{t.ticketNo} • {t.portalKey}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-[#101827]">{t.status}</span>
              </div>
              <div className="font-extrabold text-sm mt-1">{t.subject}</div>
              <div className={`text-[11px] mt-0.5 ${active?.id === t.id ? 'text-slate-300' : 'text-[#64748B]'}`}>{t.requesterName} • {t.priority}</div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5">
          {!active ? (
            <div className="h-64 flex flex-col items-center justify-center text-[#64748B]">
              <HelpCircle className="w-8 h-8 mb-2 text-[#12B8A6]" />
              Select a support ticket to view conversation &amp; respond.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3">
                <div>
                  <div className="font-mono text-[11px] font-bold text-[#0F766E]">{active.ticketNo} • {active.portalKey}</div>
                  <h3 className="text-base font-extrabold">{active.subject}</h3>
                  <div className="text-[#64748B]">{active.requesterName} ({active.requesterEmail})</div>
                </div>
                <select value={active.status} onChange={(e) => updateStatus(active.id, e.target.value)} className="h-8 px-2.5 rounded-lg border font-bold">
                  {['OPEN', 'IN_PROGRESS', 'WAITING_USER', 'RESOLVED', 'CLOSED'].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border">{active.description}</div>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {(active.replies || []).map((r) => (
                  <div key={r.id} className="p-3 rounded-xl border bg-[#F7F8FA]">
                    <div className="font-bold text-[11px]">{r.senderName} <span className="text-[#64748B]">• {new Date(r.createdAt).toLocaleString()}</span></div>
                    <p className="mt-1">{r.message}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={sendReply} className="flex gap-2">
                <input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Type support reply..." className="flex-1 h-10 px-3 rounded-xl border" />
                <button type="submit" className="px-4 h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold inline-flex items-center gap-1">
                  <Send className="w-3.5 h-3.5" /> Reply
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      {showNew && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={createTicket} className="w-full max-w-lg bg-white rounded-2xl p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold">Log Support Ticket</h3>
            <div className="grid grid-cols-2 gap-3">
              <select value={form.portalKey} onChange={(e) => setForm({ ...form, portalKey: e.target.value })} className="h-10 px-3 rounded-xl border">
                {FOUR_PORTALS.map((pk) => <option key={pk} value={pk}>{pk}</option>)}
              </select>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="h-10 px-3 rounded-xl border">
                {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="Requester Name *" value={form.requesterName} onChange={(e) => setForm({ ...form, requesterName: e.target.value })} className="h-10 px-3 rounded-xl border" />
              <input required type="email" placeholder="Email *" value={form.requesterEmail} onChange={(e) => setForm({ ...form, requesterEmail: e.target.value })} className="h-10 px-3 rounded-xl border" />
            </div>
            <input required placeholder="Subject *" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="w-full h-10 px-3 rounded-xl border" />
            <textarea required rows={3} placeholder="Issue details *" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full p-3 rounded-xl border" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold">Create Ticket</button>
            </div>
          </form>
        </div>
      )}
    </SuperAdminLayout>
  );
}

export function SuperAdminSecurityCenterPage() {
  const [data, setData] = useState({ sessions: [], failedAttempts: [] });
  const load = () => saApi.get('/security/overview').then((r) => setData(r.data));
  useEffect(() => { load(); }, []);

  const revoke = async (s) => {
    await saApi.post(`/security/sessions/${s.portalKey}/${s.id}/revoke`);
    load();
  };

  return (
    <SuperAdminLayout title="Security Center" subtitle="Active cross-portal user sessions, immediate revocation & denied access events" breadcrumb={['Security Center']}>
      <div className="grid lg:grid-cols-2 gap-5 text-xs">
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b font-extrabold flex items-center gap-2"><Shield className="w-4 h-4 text-[#12B8A6]" /> Active Sessions ({data.sessions.length})</div>
          <div className="divide-y max-h-[500px] overflow-y-auto">
            {data.sessions.map((s) => (
              <div key={s.id} className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold">{s.user} <span className="text-[10px] font-mono text-[#0F766E]">({s.portalKey})</span></div>
                  <div className="text-[11px] text-[#64748B]">{s.email} • IP: {s.ip || 'Local'}</div>
                </div>
                <button type="button" onClick={() => revoke(s)} className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-bold hover:bg-rose-50 inline-flex items-center gap-1">
                  <XCircle className="w-3 h-3" /> Revoke
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b font-extrabold">Denied / Failed Access Attempts ({data.failedAttempts.length})</div>
          <div className="divide-y max-h-[500px] overflow-y-auto">
            {data.failedAttempts.map((f) => (
              <div key={f.id} className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-rose-700">{f.action}</div>
                  <div className="text-[11px] text-[#64748B]">{f.actorName} • IP: {f.ipAddress || '—'}</div>
                </div>
                <span className="text-[10px] text-[#64748B]">{new Date(f.createdAt).toLocaleString()}</span>
              </div>
            ))}
            {data.failedAttempts.length === 0 && <div className="p-6 text-center text-[#64748B]">No denied attempts logged.</div>}
          </div>
        </div>
      </div>
    </SuperAdminLayout>
  );
}

export function SuperAdminIntegrationsPage() {
  const [items, setItems] = useState([]);
  const load = () => saApi.get('/integrations').then((r) => setItems(r.data.integrations || []));
  useEffect(() => { load(); }, []);

  const toggle = async (item) => {
    await saApi.patch(`/integrations/${item.key}`, { isEnabled: !item.isEnabled });
    load();
  };

  return (
    <SuperAdminLayout title="Integrations & Gateway Status" subtitle="Payment gateways, email, SMS, WhatsApp, storage driver, analytics & AdSense (keys masked server-side)" breadcrumb={['Integrations']}>
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
        {items.map((item) => (
          <div key={item.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">{item.category}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${item.status === 'CONNECTED' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                  {item.status}
                </span>
              </div>
              <h3 className="text-sm font-extrabold text-[#101827] mt-2 flex items-center gap-1.5">
                <Plug className="w-3.5 h-3.5 text-[#12B8A6]" /> {item.name}
              </h3>
              <p className="text-[#64748B] mt-0.5">Provider: {item.provider} • Portal: {item.portalKey}</p>
            </div>
            <div className="pt-2 border-t flex items-center justify-between">
              <span className="text-[11px] font-semibold inline-flex items-center gap-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${item.hasSecretConfigured ? 'text-emerald-600' : 'text-slate-300'}`} />
                {item.hasSecretConfigured ? 'Env Secret Present' : 'Awaiting Env Keys'}
              </span>
              <button type="button" onClick={() => toggle(item)} className={`px-3 py-1 rounded-lg font-bold border ${item.isEnabled ? 'bg-[#101827] text-white' : 'bg-slate-50'}`}>
                {item.isEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </SuperAdminLayout>
  );
}
