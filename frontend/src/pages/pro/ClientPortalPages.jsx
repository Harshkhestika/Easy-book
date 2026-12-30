import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Building2,
  Download,
  FileBarChart,
  FileText,
  HelpCircle,
  Lock,
  LogOut,
  Receipt,
  ShieldCheck,
  Upload
} from 'lucide-react';
import {
  PORTAL_TOKEN_KEY,
  PORTAL_USER_KEY,
  downloadPortalFile,
  portalApi
} from '../../services/proApi.js';

export function ClientPortalLoginPage() {
  const [params] = useSearchParams();
  const inviteToken = params.get('token') || '';
  const navigate = useNavigate();

  const [inviteInfo, setInviteInfo] = useState(null);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (localStorage.getItem(PORTAL_TOKEN_KEY)) {
      navigate('/client-portal/dashboard', { replace: true });
      return;
    }
    if (inviteToken) {
      portalApi.get(`/invite/${inviteToken}`)
        .then((r) => setInviteInfo(r.data))
        .catch((err) => setError(err.response?.data?.error?.message || 'Invitation link invalid or expired'));
    }
  }, [inviteToken, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = inviteToken
        ? await portalApi.post('/activate', { token: inviteToken, password })
        : await portalApi.post('/login', { identifier, password });
      localStorage.setItem(PORTAL_TOKEN_KEY, data.accessToken);
      localStorage.setItem(PORTAL_USER_KEY, JSON.stringify(data.portalUser));
      navigate('/client-portal/dashboard', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#101827] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white text-[#101827] rounded-2xl shadow-2xl border border-slate-200 p-7">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-[#12B8A6] text-[#101827] font-extrabold flex items-center justify-center">EB</div>
          <div>
            <div className="text-base font-extrabold">BillMaster Client Portal</div>
            <div className="text-xs text-[#64748B] flex items-center gap-1"><Lock className="w-3 h-3 text-[#12B8A6]" /> Dedicated Read-Only Client Access</div>
          </div>
        </div>

        {inviteToken && inviteInfo && (
          <div className="mb-4 p-3 rounded-xl bg-[#F7F8FA] border border-slate-200 text-xs space-y-1">
            <div className="font-bold text-[#101827]">Activate Portal Account for {inviteInfo.companyName}</div>
            <div>Issued by Firm: <strong>{inviteInfo.firmName}</strong></div>
            <div>Login ID: <strong className="font-mono">{inviteInfo.loginId}</strong> ({inviteInfo.email})</div>
          </div>
        )}

        {error && <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {!inviteToken && (
            <div>
              <label className="font-semibold block mb-1">Client Login ID or Email *</label>
              <input
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. CL-2026-0001-AB or director@company.com"
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          )}

          <div>
            <label className="font-semibold block mb-1">{inviteToken ? 'Create Portal Password (min 8 chars) *' : 'Password *'}</label>
            <input
              type="password"
              required
              minLength={inviteToken ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <button type="submit" disabled={loading} className="w-full h-10 rounded-xl bg-[#101827] hover:bg-[#17243A] text-white font-bold text-sm">
            {loading ? 'Authenticating...' : inviteToken ? 'Activate & Open Client Portal' : 'Sign In to Client Portal'}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-slate-100 flex justify-between text-[11px] text-[#64748B]">
          <Link to="/professional/login" className="text-[#12B8A6] font-semibold hover:underline">CA Firm / Staff Login</Link>
          <Link to="/" className="hover:text-[#101827]">BillMaster Home</Link>
        </div>
      </div>
    </div>
  );
}

export function ClientPortalDashboardPage() {
  const navigate = useNavigate();
  const [portalUser, setPortalUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem(PORTAL_USER_KEY) || 'null'); } catch { return null; }
  });
  const [dash, setDash] = useState(null);
  const [fyId, setFyId] = useState('');
  const [replyMap, setReplyMap] = useState({});
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = async (selectedFy) => {
    try {
      const [meR, dR] = await Promise.all([
        portalApi.get('/me'),
        portalApi.get('/dashboard', { params: selectedFy ? { financialYearId: selectedFy } : {} })
      ]);
      setPortalUser(meR.data);
      setDash(dR.data);
      if (!selectedFy && dR.data.activeFinancialYear?.id) {
        setFyId(dR.data.activeFinancialYear.id);
      }
    } catch (e) {
      if (e.response?.status === 401 || e.response?.status === 403) {
        localStorage.removeItem(PORTAL_TOKEN_KEY);
        localStorage.removeItem(PORTAL_USER_KEY);
        navigate('/client-portal/login', { replace: true });
      } else {
        setErr(e.response?.data?.error?.message || 'Unable to load portal data');
      }
    }
  };

  useEffect(() => {
    if (!localStorage.getItem(PORTAL_TOKEN_KEY)) {
      navigate('/client-portal/login', { replace: true });
      return;
    }
    load('');
  }, [navigate]);

  const handleReply = async (queryId) => {
    const text = (replyMap[queryId] || '').trim();
    if (!text) return;
    await portalApi.post(`/queries/${queryId}/respond`, { response: text });
    setReplyMap((p) => ({ ...p, [queryId]: '' }));
    setMsg('Response submitted to your auditor.');
    load(fyId);
  };

  const handleUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (fyId) fd.append('financialYearId', fyId);
      await portalApi.post('/documents/upload', fd);
      setMsg(`Uploaded "${file.name}" to your firm's review vault.`);
      load(fyId);
    } catch (e) {
      setErr(e.response?.data?.error?.message || 'Upload disabled or failed');
    } finally {
      setUploading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem(PORTAL_TOKEN_KEY);
    localStorage.removeItem(PORTAL_USER_KEY);
    navigate('/client-portal/login', { replace: true });
  };

  if (!dash) {
    return <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center text-sm text-[#64748B]">Loading Client Portal...</div>;
  }

  const income = dash.financialSummary?.incomeStatement || {};

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#101827] font-sans">
      <header className="bg-[#101827] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#12B8A6] text-[#101827] font-extrabold flex items-center justify-center text-xs shrink-0">EB</div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold truncate">{dash.client?.companyName} <span className="text-[#D6B46A] font-mono text-xs">({dash.client?.clientCode})</span></div>
              <div className="text-[11px] text-slate-300 truncate">Published by {portalUser?.workspace?.firmName} • Read-Only Client View</div>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <select
              value={fyId}
              onChange={(e) => { setFyId(e.target.value); load(e.target.value); }}
              className="h-9 px-3 rounded-xl bg-[#17243A] border border-white/15 text-white font-semibold"
            >
              {dash.client?.financialYears?.map((f) => (
                <option key={f.id} value={f.id}>FY {f.label}</option>
              ))}
            </select>
            <button type="button" onClick={handleLogout} className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 inline-flex items-center gap-1.5 font-semibold">
              <LogOut className="w-3.5 h-3.5" /> Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6 text-xs">
        <div className="p-3.5 rounded-2xl bg-[#17243A] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#12B8A6] shrink-0" />
            <span>Read-only portal access. Only finalized reports and documents explicitly shared by your auditor are visible here.</span>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-[10px] font-bold">READ ONLY</span>
        </div>

        {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800">{msg}</div>}
        {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">{err}</div>}

        {/* Financial Overview Cards */}
        <div className="grid sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-[#64748B]">Period Revenue</div>
            <div className="text-xl font-extrabold mt-1">₹{Number(income.totalRevenue || 0).toLocaleString('en-IN')}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-[#64748B]">Direct + Operating Expenses</div>
            <div className="text-xl font-extrabold mt-1">₹{(Number(income.directExpenses || 0) + Number(income.indirectExpenses || 0)).toLocaleString('en-IN')}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-[#64748B]">Net Profit</div>
            <div className="text-xl font-extrabold text-[#12B8A6] mt-1">₹{Number(income.netProfit || 0).toLocaleString('en-IN')}</div>
          </div>
        </div>

        {/* Published Reports */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-[#101827] flex items-center gap-2"><FileBarChart className="w-4 h-4 text-[#12B8A6]" /> Published Audit &amp; Financial Reports ({dash.publishedReports?.length || 0})</h2>
          {dash.publishedReports?.length ? dash.publishedReports.map((rep) => (
            <div key={rep.id} className="p-3.5 rounded-xl bg-[#F7F8FA] border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[#101827]">{rep.title} <span className="font-mono text-[#64748B]">({rep.reportNo} v{rep.version})</span></div>
                <div className="text-[11px] text-[#64748B]">Prepared by {rep.preparedByName} • Published {rep.publishedAt ? new Date(rep.publishedAt).toISOString().slice(0, 10) : ''}</div>
              </div>
              <button
                type="button"
                onClick={() => downloadPortalFile(`/reports/${rep.id}/pdf`, `${rep.reportNo}.pdf`)}
                className="px-4 py-2 rounded-xl bg-[#101827] text-white font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#12B8A6]" /> Download PDF
              </button>
            </div>
          )) : (
            <p className="text-[#64748B] py-4">No reports published to your portal yet.</p>
          )}
        </section>

        {/* Shared Documents + Conditional Upload */}
        <div className="grid lg:grid-cols-2 gap-5">
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#101827] flex items-center gap-2"><FileText className="w-4 h-4 text-[#12B8A6]" /> Shared Documents ({dash.sharedDocuments?.length || 0})</h2>
              {portalUser?.allowClientUpload && (
                <label className="px-3 py-1.5 rounded-xl bg-[#12B8A6] text-[#101827] font-bold cursor-pointer inline-flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5" /> {uploading ? 'Uploading...' : 'Upload Document'}
                  <input type="file" className="hidden" disabled={uploading} onChange={(e) => handleUpload(e.target.files?.[0])} />
                </label>
              )}
            </div>
            {dash.sharedDocuments?.length ? dash.sharedDocuments.map((d) => (
              <div key={d.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between">
                <div className="min-w-0">
                  <div className="font-bold truncate">{d.title}</div>
                  <div className="text-[11px] text-[#64748B] truncate">{d.originalName} • {d.category}</div>
                </div>
                <button
                  type="button"
                  onClick={() => downloadPortalFile(`/documents/${d.id}/download`, d.originalName)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </button>
              </div>
            )) : <p className="text-[#64748B]">No documents shared yet.</p>}
          </section>

          {/* Shared Queries */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-extrabold text-[#101827] flex items-center gap-2"><HelpCircle className="w-4 h-4 text-[#D6B46A]" /> Auditor Clarification Queries ({dash.sharedQueries?.length || 0})</h2>
            {dash.sharedQueries?.length ? dash.sharedQueries.map((q) => (
              <div key={q.id} className="p-3 rounded-xl border border-slate-200 space-y-2">
                <div className="flex justify-between font-bold">
                  <span>{q.queryNo} — {q.subject}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100">{q.status}</span>
                </div>
                <p className="text-[#64748B]">{q.description}</p>
                {Array.isArray(q.commentsJson) && q.commentsJson.map((c) => (
                  <div key={c.id} className="p-2 rounded bg-[#F7F8FA]"><strong>{c.authorName}:</strong> {c.text}</div>
                ))}
                <div className="flex gap-2">
                  <input
                    value={replyMap[q.id] || ''}
                    onChange={(e) => setReplyMap((p) => ({ ...p, [q.id]: e.target.value }))}
                    placeholder="Write response to auditor..."
                    className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300"
                  />
                  <button type="button" onClick={() => handleReply(q.id)} className="px-3 h-8 rounded-lg bg-[#12B8A6] text-[#101827] font-bold">
                    Reply
                  </button>
                </div>
              </div>
            )) : <p className="text-[#64748B]">No open clarification queries.</p>}
          </section>
        </div>

        {/* Fee Invoices Transparency */}
        {dash.feeInvoices?.length > 0 && (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
            <h2 className="text-sm font-extrabold text-[#101827] flex items-center gap-2"><Receipt className="w-4 h-4 text-[#12B8A6]" /> Firm Fee Statements</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {dash.feeInvoices.map((inv) => (
                <div key={inv.id} className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200">
                  <div className="font-bold">{inv.invoiceNo} — {inv.title}</div>
                  <div className="text-[#64748B] mt-0.5">Total: ₹{Number(inv.totalAmount).toLocaleString('en-IN')} • Status: <strong>{inv.status}</strong></div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
