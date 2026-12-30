import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Briefcase,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  FolderKanban,
  Lock,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users
} from 'lucide-react';

const STAGES = [
  '1. Workspace Setup',
  '2. Client Onboarding & FY Seed',
  '3. Nested Folder & Doc Vault',
  '4. Financial Entry & CSV Import',
  '5. Bank Reconciliation & Risk Scan',
  '6. 12-Stage Audit & Checklists',
  '7. Working Papers & Queries',
  '8. Report Finalization & Client Portal'
];

const PERSONAS = [
  {
    title: 'Chartered Accountants & CA Firms',
    desc: 'Run statutory audits, tax audits, GST/TDS filings, working paper reviews, partner sign-offs, and client deliveries across dozens of firms.',
    icon: Briefcase
  },
  {
    title: 'Company Directors & Business Groups',
    desc: 'Centralize multi-entity group companies, board-level financial health tracking, compliance calendars, and internal audit trails.',
    icon: Building2
  },
  {
    title: 'Financial Consultants & Local Vendors',
    desc: 'Organize client ledgers, upload supporting agreements, run reconciliation checks, track advisory fee billing, and share clean PDF summaries.',
    icon: UserCheck
  }
];

export default function ProfessionalLandingPage() {
  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#101827] font-sans">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-[#101827]/95 backdrop-blur border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link to="/" className="text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1.5">
              <ArrowLeft className="w-3.5 h-3.5" /> BillMaster Home
            </Link>
            <div className="h-4 w-px bg-white/15" />
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[#12B8A6] text-[#101827] font-extrabold flex items-center justify-center text-sm">
                EB
              </div>
              <div>
                <div className="text-sm font-extrabold text-white leading-none">BillMaster Professional</div>
                <div className="text-[10px] text-[#D6B46A] font-medium">Audit, CA Firm &amp; Client Portal</div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs font-semibold">
            <Link
              to="/client-portal/login"
              className="px-3.5 py-2 rounded-xl border border-white/20 text-slate-200 hover:text-white hover:border-[#12B8A6]/60 transition"
            >
              Client Portal Login
            </Link>
            <Link
              to="/professional/login"
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white transition"
            >
              Firm Login
            </Link>
            <Link
              to="/professional/register"
              className="px-4 py-2 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold transition"
            >
              Register Workspace
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="bg-gradient-to-br from-[#101827] via-[#17243A] to-[#101827] text-white py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#12B8A6]/15 border border-[#12B8A6]/35 text-[#12B8A6] text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              100% SEPARATE FROM BILLMASTER BUSINESS ERP
            </div>
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-tight">
              The Digital Workspace Built for <span className="text-[#12B8A6]">CA Firms, Auditors &amp; Consultants</span>
            </h1>
            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
              Separate registration, isolated tenant workspaces, encrypted client registration numbers, structured audit
              working papers, and a strictly read-only Client Portal — engineered without mixing into retail/warehouse ERP data.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/professional/register"
                className="px-6 py-3.5 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold text-sm inline-flex items-center gap-2 shadow-lg shadow-[#12B8A6]/25 transition"
              >
                Create Professional Workspace <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/professional/login"
                className="px-6 py-3.5 rounded-xl border border-white/25 hover:border-[#D6B46A] text-white font-semibold text-sm transition"
              >
                Sign In to Workspace
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-3.5">
            {[
              { icon: FolderKanban, label: 'Auto-Seeded FY Folders', val: 'Structured Digital Vault' },
              { icon: ClipboardCheck, label: '12-Stage Audit Flow', val: 'Checklists & WP Sign-offs' },
              { icon: BarChart3, label: 'Anomaly & Risk Scan', val: 'Duplicate & Recon Checks' },
              { icon: Lock, label: 'Zero Cross-Client Leaks', val: 'IDOR-Protected Client Portal' }
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.label} className="p-4 rounded-2xl bg-white/[0.05] border border-white/10 space-y-2">
                  <div className="w-9 h-9 rounded-xl bg-[#12B8A6]/20 text-[#12B8A6] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="text-sm font-bold text-white">{card.label}</div>
                  <div className="text-xs text-slate-400">{card.val}</div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Account Types */}
      <section className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#101827]">Designed for Three Professional Practice Models</h2>
          <p className="text-sm text-[#64748B] mt-2">
            Optional credential submission &amp; review status — workspaces never fabricate statutory verification badges.
          </p>
        </div>
        <div className="grid md:grid-cols-3 gap-6">
          {PERSONAS.map((p) => {
            const Icon = p.icon;
            return (
              <div key={p.title} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm hover:shadow-md transition">
                <div className="w-11 h-11 rounded-xl bg-[#101827] text-[#D6B46A] flex items-center justify-center mb-4">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-[#101827]">{p.title}</h3>
                <p className="text-sm text-[#64748B] mt-2 leading-relaxed">{p.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 8-Step Connected Audit Lifecycle */}
      <section className="py-16 bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#12B8A6]">End-to-End Practice Workflow</div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#101827] mt-1">From Onboarding to Final Client Publication</h2>
            </div>
            <Link to="/professional/register" className="text-sm font-bold text-[#12B8A6] hover:underline inline-flex items-center gap-1">
              Launch Your Practice Workspace <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {STAGES.map((stage) => (
              <div key={stage} className="p-4 rounded-xl bg-[#F7F8FA] border border-slate-200 flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#12B8A6] shrink-0" />
                <span className="text-xs font-bold text-[#101827]">{stage}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security Architecture & CTA */}
      <section className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-3xl bg-[#101827] text-white p-8 sm:p-12 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-[#D6B46A]">
              <ShieldCheck className="w-4 h-4" /> ENTERPRISE WORKSPACE GOVERNANCE
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold">Strict Permission Boundaries at Every Layer</h2>
            <div className="grid sm:grid-cols-2 gap-3 text-xs text-slate-300 pt-1">
              <div className="flex items-center gap-2"><Users className="w-4 h-4 text-[#12B8A6]" /> Client-scoped employee assignments</div>
              <div className="flex items-center gap-2"><Lock className="w-4 h-4 text-[#12B8A6]" /> AES-256-GCM encrypted PAN / TAN / GSTIN / CIN</div>
              <div className="flex items-center gap-2"><FileText className="w-4 h-4 text-[#12B8A6]" /> Non-public document vault with version history</div>
              <div className="flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[#12B8A6]" /> Cross-portal ERP token isolation enforced</div>
            </div>
          </div>
          <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-3">
            <Link
              to="/professional/register"
              className="px-6 py-3.5 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold text-sm text-center transition"
            >
              Register Your Professional Account
            </Link>
            <Link
              to="/login"
              className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 font-semibold text-xs text-center transition"
            >
              Looking for Business ERP? Sign In Here
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
