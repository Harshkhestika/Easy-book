import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  FolderLock,
  Lock,
  Share2,
  ShieldCheck,
  Users
} from 'lucide-react';

const HIGHLIGHTS = [
  { icon: Building2, title: 'Multi-Client Workspaces', desc: 'Isolated workspaces per company, LLP, partnership, trust, or vendor.' },
  { icon: Users, title: 'CA Firm & Team Collaboration', desc: 'Role-based staff access scoped strictly to assigned clients.' },
  { icon: ClipboardCheck, title: 'Digital Audit Workspace', desc: '12-stage audit flow, sign-off checklists & WP-001 working papers.' },
  { icon: FileSpreadsheet, title: 'Financial Statement Engine', desc: 'P&L, Balance Sheet, Cash Flow, ratios & multi-FY comparison.' },
  { icon: FolderLock, title: 'Structured Document Vault', desc: 'Auto-provisioned FY folders, versioning & encrypted sensitive IDs.' },
  { icon: CheckCircle2, title: 'Audit Checklists & Queries', desc: 'Structured audit procedures, observations & client query threads.' },
  { icon: BarChart3, title: 'Financial Analytics & Risk', desc: 'Automated duplicate, round-number & missing-evidence risk flags.' },
  { icon: Share2, title: 'Client Report Sharing', desc: 'Draft -> Review -> Finalize -> Publish workflow with full audit logs.' },
  { icon: Briefcase, title: 'Downloadable Audit Docs', desc: 'Firm-branded PDF, Excel & CSV reports plus bulk client ZIP export.' },
  { icon: Lock, title: 'Secure Client Portal', desc: 'Dedicated read-only portal preventing edits or cross-client IDOR.' }
];

export default function ProfessionalShowcaseSection() {
  return (
    <section
      id="professional-portal"
      className="py-20 bg-gradient-to-b from-[#101827] via-[#17243A] to-[#101827] text-white relative overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-10">
          <div className="lg:w-7/12 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D6B46A]/15 border border-[#D6B46A]/35 text-[#D6B46A] text-xs font-semibold tracking-wide">
              <ShieldCheck className="w-3.5 h-3.5" />
              INDEPENDENT CA, AUDIT & FINANCIAL CONSULTANT PLATFORM
            </div>

            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
              Professional Audit &amp; CA Workspace
            </h2>

            <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
              Manage multiple clients, organize financial records, collaborate with your team and deliver
              professional audit reports — all from one secure workspace.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white/[0.04] border border-white/10 hover:border-[#12B8A6]/40 transition"
                  >
                    <div className="w-8 h-8 rounded-lg bg-[#12B8A6]/15 text-[#12B8A6] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">{item.title}</div>
                      <p className="text-[11px] text-slate-400 leading-snug">{item.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-3">
              <Link
                to="/professional"
                className="px-5 py-3 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] font-bold text-sm inline-flex items-center gap-2 shadow-lg shadow-[#12B8A6]/25 transition"
              >
                Explore Professional Portal <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/professional/register"
                className="px-5 py-3 rounded-xl border border-[#D6B46A]/60 text-[#D6B46A] hover:bg-[#D6B46A]/10 font-bold text-sm inline-flex items-center gap-2 transition"
              >
                Register Your Professional Account
              </Link>
              <Link
                to="/professional/login"
                className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm transition"
              >
                Professional Login
              </Link>
            </div>
          </div>

          {/* Illustrative Audit Workspace Preview Card */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.45 }}
            className="lg:w-5/12"
          >
            <div className="rounded-2xl bg-[#0B1220] border border-white/15 shadow-2xl overflow-hidden">
              <div className="px-4 py-3 bg-white/[0.04] border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                  <div className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  <span className="ml-2 text-[11px] font-semibold text-slate-300">
                    BillMaster Pro • Illustrative Audit Workspace Preview
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#12B8A6]/20 text-[#12B8A6]">
                  ISOLATED VAULT
                </span>
              </div>

              <div className="p-5 space-y-4">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
                    <div className="text-[10px] text-slate-400 uppercase">Active Clients</div>
                    <div className="text-lg font-extrabold text-white mt-0.5">48</div>
                    <div className="text-[10px] text-[#12B8A6]">Demo sample</div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
                    <div className="text-[10px] text-slate-400 uppercase">Ongoing Audits</div>
                    <div className="text-lg font-extrabold text-[#D6B46A] mt-0.5">14</div>
                    <div className="text-[10px] text-slate-400">6 review queue</div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
                    <div className="text-[10px] text-slate-400 uppercase">Published</div>
                    <div className="text-lg font-extrabold text-emerald-400 mt-0.5">32</div>
                    <div className="text-[10px] text-slate-400">Client Portal</div>
                  </div>
                </div>

                <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-200">
                    <span>Client Workspace Tree (Demo)</span>
                    <span className="text-[10px] text-[#D6B46A]">Encrypted Tax IDs</span>
                  </div>
                  {[
                    { name: 'Orion Precision Pvt Ltd', stage: 'Finalized & Published', badge: 'bg-emerald-500/20 text-emerald-300', score: '92%' },
                    { name: 'Zenith Traders LLP', stage: 'Working Papers Review', badge: 'bg-amber-500/20 text-amber-300', score: '76%' },
                    { name: 'Saraswati Charitable Trust', stage: 'GST & TDS Prep', badge: 'bg-[#12B8A6]/20 text-[#12B8A6]', score: '64%' }
                  ].map((c) => (
                    <div key={c.name} className="flex items-center justify-between py-1.5 border-t border-white/5 text-xs">
                      <div>
                        <div className="font-semibold text-white">{c.name}</div>
                        <div className="text-[10px] text-slate-400">Checklists &amp; Bank Recon • {c.score}</div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${c.badge}`}>
                        {c.stage}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                  <span>Separate auth domain from BillMaster ERP</span>
                  <Link to="/client-portal/login" className="text-[#12B8A6] font-semibold hover:underline">
                    Client Portal Login →
                  </Link>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
