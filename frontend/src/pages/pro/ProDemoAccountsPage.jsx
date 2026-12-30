import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Building2, Check, Copy, Lock, ShieldAlert, Users } from 'lucide-react';

const WORKSPACES = [
  {
    code: 'PRO-DEMO-CA-01',
    name: 'Sharma & Associates Chartered Accountants (CA Firm)',
    clients: [
      'Sunrise Retail Private Limited (2024-25, 2025-26, 2026-27)',
      'BlueSky Manufacturing Private Limited (2024-25, 2025-26)',
      'GreenLeaf Traders (2025-26, 2026-27)',
      'Royal Hospitality LLP (2025-26)',
      'TechNova Solutions Private Limited (2024-25, 2025-26, 2026-27)'
    ],
    staff: [
      { name: 'Amit Sharma', loginId: '1000001', email: 'ca.admin@easybooks.demo', role: 'Workspace Owner (7-digit ID or Email)', access: 'All 5 firm clients • Full Permissions', isOwner: true },
      { name: 'Priya Verma', loginId: '100001', email: 'senior.ca@easybooks.demo', role: 'Senior CA / Audit Manager (6-digit ID only)', access: 'Sunrise, BlueSky, GreenLeaf, TechNova • Approve, Review, Manage Audits' },
      { name: 'Rohit Kumar', loginId: '100002', email: 'accountant1@easybooks.demo', role: 'Audit Employee (6-digit ID only)', access: 'Sunrise, BlueSky, TechNova • Finance, Docs, WPs (No Publish)' },
      { name: 'Anjali Singh', loginId: '100003', email: 'accountant2@easybooks.demo', role: 'Audit Employee (6-digit ID only)', access: 'GreenLeaf, Royal Hospitality • Finance, Docs, WPs' },
      { name: 'Karan Malhotra', loginId: '100004', email: 'reviewer@easybooks.demo', role: 'Reviewer (6-digit ID only)', access: 'Sunrise, TechNova • Read-only Docs/Finance + Audit/Report Review' },
      { name: 'Suspended Demo Staff', loginId: '100009', email: 'suspended.staff@easybooks.demo', role: 'Suspended (Test)', access: 'Login Blocked (403)' }
    ]
  },
  {
    code: 'PRO-DEMO-DIR-02',
    name: 'Horizon Technologies Private Limited (Company Director)',
    clients: [
      'Horizon Technologies Private Limited (2025-26, 2026-27)',
      'Horizon Retail Division (2025-26)'
    ],
    staff: [
      { name: 'Rahul Mehta', loginId: '1000002', email: 'director@easybooks.demo', role: 'Workspace Owner (7-digit ID or Email)', access: 'Both Horizon entities • Full Permissions', isOwner: true },
      { name: 'Sneha Kapoor', loginId: '100005', email: 'finance.manager@easybooks.demo', role: 'Finance Manager (Custom, 6-digit ID only)', access: 'Both Horizon entities • Manage Finance, Recon, Audits' },
      { name: 'Vikram Jain', loginId: '100006', email: 'finance.employee@easybooks.demo', role: 'Employee (6-digit ID only)', access: 'Horizon Retail Division only • Finance, Docs, WPs' }
    ]
  },
  {
    code: 'PRO-DEMO-CON-03',
    name: 'Gupta Financial Consultancy (Consultant / Vendor)',
    clients: [
      'Gupta Electricals (2025-26, 2026-27)',
      'CityMart Distributors (2025-26)',
      'Urban Build Projects (2025-26)'
    ],
    staff: [
      { name: 'Neha Gupta', loginId: '1000003', email: 'consultant@easybooks.demo', role: 'Workspace Owner (7-digit ID or Email)', access: 'All 3 clients • Full Permissions', isOwner: true },
      { name: 'Pooja Arora', loginId: '100007', email: 'junior.consultant@easybooks.demo', role: 'Employee (6-digit ID only)', access: 'Gupta Electricals, CityMart (Blocked from Urban Build)' }
    ]
  }
];

const CLIENT_PORTAL_ACCOUNTS = [
  { company: 'Sunrise Retail Private Limited', email: 'sunrise.client@easybooks.demo', loginId: 'DEMO-SUNRISE-PORTAL', notes: 'Read-only + Permitted Doc Upload Enabled' },
  { company: 'BlueSky Manufacturing Private Limited', email: 'bluesky.client@easybooks.demo', loginId: 'DEMO-BLUESKY-PORTAL', notes: 'Strict Read-only (Upload Disabled)' },
  { company: 'GreenLeaf Traders', email: 'greenleaf.client@easybooks.demo', loginId: 'DEMO-GREENLEAF-PORTAL', notes: 'Read-only + Permitted Doc Upload Enabled' },
  { company: 'Horizon Technologies Private Limited', email: 'horizon.client@easybooks.demo', loginId: 'DEMO-HORIZON-PORTAL', notes: 'Strict Read-only' },
  { company: 'Gupta Electricals', email: 'gupta.client@easybooks.demo', loginId: 'DEMO-GUPTA-PORTAL', notes: 'Read-only + Permitted Doc Upload Enabled' },
  { company: 'Sunrise (Revoked Test)', email: 'revoked.client@easybooks.demo', loginId: 'DEMO-SUNRISE-REVOKED', notes: 'Access Revoked (Blocked with 403)' }
];

export default function ProDemoAccountsPage() {
  const [copied, setCopied] = useState('');

  if (!import.meta.env.DEV) {
    return (
      <div className="min-h-screen bg-[#101827] text-white flex items-center justify-center p-6">
        <div className="max-w-md bg-white text-[#101827] rounded-2xl p-6 text-center space-y-3">
          <Lock className="w-8 h-8 text-rose-600 mx-auto" />
          <h1 className="text-lg font-extrabold">Development-Only Reference</h1>
          <p className="text-xs text-[#64748B]">Demo credentials reference is disabled outside development mode.</p>
          <Link to="/professional/login" className="inline-block px-4 py-2 rounded-xl bg-[#101827] text-white text-xs font-bold">Go to Login</Link>
        </div>
      </div>
    );
  }

  const copy = (val) => {
    navigator.clipboard?.writeText(val);
    setCopied(val);
    setTimeout(() => setCopied(''), 1200);
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#101827] p-6 sm:p-10 font-sans">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link to="/professional/login" className="text-xs font-bold text-[#12B8A6] inline-flex items-center gap-1 hover:underline mb-2">
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Professional Login
            </Link>
            <h1 className="text-2xl font-extrabold">BillMaster Professional — Dev Demo Credentials Reference</h1>
            <p className="text-xs text-[#64748B] mt-1">
              Development-only directory of isolated demo workspaces, team logins, and read-only client portal accounts.
            </p>
          </div>
          <div className="px-4 py-2.5 rounded-xl bg-[#101827] text-white text-xs">
            Demo Password for all active accounts:{' '}
            <button type="button" onClick={() => copy('Demo@12345')} className="ml-1 font-mono font-bold text-[#D6B46A] underline">
              Demo@12345
            </button>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>Synthetic test records only (PAN/GSTIN/documents are explicitly marked DEMO). Never expose or enable demo seed credentials in production.</span>
        </div>

        {WORKSPACES.map((ws) => (
          <div key={ws.code} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <span className="px-2 py-0.5 rounded bg-[#101827] text-[#D6B46A] font-mono text-[10px] font-bold">{ws.code}</span>
                <h2 className="text-base font-extrabold mt-1 flex items-center gap-2"><Building2 className="w-4 h-4 text-[#12B8A6]" /> {ws.name}</h2>
              </div>
              <Link to="/professional/login" className="px-3.5 py-2 rounded-xl bg-[#12B8A6] text-[#101827] text-xs font-bold">
                Open Professional Login
              </Link>
            </div>

            <div className="text-xs text-[#64748B]">
              <strong>Demo Clients:</strong> {ws.clients.join(' • ')}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F7F8FA] text-[#64748B] text-left">
                    <th className="p-2.5">Name</th>
                    <th className="p-2.5">Login ID (7/6-digit)</th>
                    <th className="p-2.5">Email (Owners Only)</th>
                    <th className="p-2.5">Role</th>
                    <th className="p-2.5">Assigned Scope &amp; Permissions</th>
                  </tr>
                </thead>
                <tbody>
                  {ws.staff.map((s) => (
                    <tr key={s.email} className="border-t border-slate-100">
                      <td className="p-2.5 font-bold">{s.name}</td>
                      <td className="p-2.5 font-mono">
                        <button type="button" onClick={() => copy(s.loginId)} className="inline-flex items-center gap-1 font-bold text-[#101827] hover:text-[#12B8A6]">
                          {s.loginId} {copied === s.loginId ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-slate-400" />}
                        </button>
                      </td>
                      <td className="p-2.5 font-mono text-[#64748B]">
                        {s.isOwner ? (
                          <button type="button" onClick={() => copy(s.email)} className="inline-flex items-center gap-1 hover:text-[#12B8A6]">
                            {s.email} {copied === s.email ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-slate-400" />}
                          </button>
                        ) : (
                          <span>{s.email} <span className="text-[10px] text-amber-700">(ID login only)</span></span>
                        )}
                      </td>
                      <td className="p-2.5">{s.role}</td>
                      <td className="p-2.5 text-[#64748B]">{s.access}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold flex items-center gap-2"><Users className="w-4 h-4 text-[#D6B46A]" /> Read-Only Client Portal Accounts</h2>
            <Link to="/client-portal/login" className="px-3.5 py-2 rounded-xl bg-[#101827] text-white text-xs font-bold">
              Open Client Portal Login
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F8FA] text-[#64748B] text-left">
                  <th className="p-2.5">Client Company</th>
                  <th className="p-2.5">Email</th>
                  <th className="p-2.5">Portal Login ID</th>
                  <th className="p-2.5">Access Policy</th>
                </tr>
              </thead>
              <tbody>
                {CLIENT_PORTAL_ACCOUNTS.map((c) => (
                  <tr key={c.loginId} className="border-t border-slate-100">
                    <td className="p-2.5 font-bold">{c.company}</td>
                    <td className="p-2.5 font-mono">
                      <button type="button" onClick={() => copy(c.email)} className="inline-flex items-center gap-1 hover:text-[#12B8A6]">
                        {c.email} <Copy className="w-3 h-3 text-slate-400" />
                      </button>
                    </td>
                    <td className="p-2.5 font-mono text-[#12B8A6] font-bold">{c.loginId}</td>
                    <td className="p-2.5 text-[#64748B]">{c.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
