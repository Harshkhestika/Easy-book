import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, BarChart3, FileCheck2, ShieldCheck, Store, TrendingUp } from 'lucide-react';
import { EasyBooksEnterpriseMark } from './landing/Navbar.jsx';

export function EasyBooksLogo({ className = 'w-10 h-10' }) {
  return <EasyBooksEnterpriseMark className={className} />;
}

export default function AuthBrandShell({
  badge,
  title,
  subtitle,
  children,
  footerBanner = 'Multi-Branch GST Accounting, Warehouse Logistics & Manufacturing'
}) {
  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-3 sm:p-6 lg:p-8 font-sans">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="w-full max-w-[1160px] bg-white rounded-[24px] shadow-[0_28px_70px_rgba(16,24,39,0.12)] border border-slate-200/80 overflow-hidden grid lg:grid-cols-12"
      >
        {/* Left Enterprise Midnight Navy Showcase Panel */}
        <div className="lg:col-span-5 relative flex flex-col justify-between bg-[#101827] text-white overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full opacity-25 blur-3xl"
            style={{ background: 'radial-gradient(circle, #12B8A6 0%, transparent 70%)' }}
          />
          <div className="p-7 sm:p-9 relative z-10 space-y-6">
            <div className="flex items-center justify-between gap-2">
              <Link to="/" className="flex items-center gap-3 hover:opacity-90 transition">
                <EasyBooksEnterpriseMark className="w-10 h-10 shrink-0" />
                <div>
                  <div className="font-display text-xl font-extrabold tracking-tight leading-none text-white flex items-center gap-1.5">
                    <span>Bill<span className="text-[#12B8A6]">Master</span></span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-widest bg-[#17243A] text-[#D6B46A] border border-[#D6B46A]/35">
                      ERP
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">Smart GST Billing &amp; Business Platform</div>
                </div>
              </Link>
              <Link
                to="/"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-[#12B8A6] transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Home
              </Link>
            </div>

            <div>
              {badge && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#17243A] border border-[#D6B46A]/35 text-[#D6B46A] text-[11px] font-semibold mb-4">
                  {badge}
                </span>
              )}

              <h1 className="font-display text-2xl sm:text-[28px] font-extrabold tracking-tight leading-[1.2] text-white mb-2.5">
                {title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{subtitle}</p>
            </div>

            <div className="space-y-2.5 pt-1">
              <FeatureItem icon={<Store className="w-4 h-4" />} label="Multi-Branch & Warehouse Isolation" />
              <FeatureItem icon={<FileCheck2 className="w-4 h-4" />} label="GST Billing, A4 PDF & Thermal Receipts" />
              <FeatureItem icon={<TrendingUp className="w-4 h-4" />} label="Manufacturing BOM & Real-Time Valuation" />
              <FeatureItem icon={<ShieldCheck className="w-4 h-4" />} label="Role & UID-Locked RBAC Security" />
            </div>
          </div>

          <div className="relative pt-2">
            <div className="px-7 pb-6 hidden sm:block">
              <div className="rounded-xl border border-white/10 bg-[#17243A] shadow-xl p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                    <BarChart3 className="w-3.5 h-3.5 text-[#12B8A6]" />
                    <span>Illustrative ERP Preview</span>
                  </div>
                  <span className="text-[10px] font-mono text-[#D6B46A] font-semibold">Balanced Vouchers</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[10px]">
                  <div className="rounded-lg bg-[#101827] border border-white/10 p-2">
                    <div className="text-slate-400">Stock Sync</div>
                    <div className="font-mono font-bold text-[#12B8A6] mt-0.5">Atomic</div>
                  </div>
                  <div className="rounded-lg bg-[#101827] border border-white/10 p-2">
                    <div className="text-slate-400">GST Split</div>
                    <div className="font-mono font-bold text-white mt-0.5">Auto</div>
                  </div>
                  <div className="rounded-lg bg-[#101827] border border-white/10 p-2">
                    <div className="text-slate-400">Permissions</div>
                    <div className="font-mono font-bold text-[#D6B46A] mt-0.5">133 Keys</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-[#17243A] border-t border-white/10 text-slate-200 px-7 py-3.5 flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#12B8A6] shrink-0" />
              <span className="text-[11px] font-medium">{footerBanner}</span>
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-7 bg-white p-6 sm:p-9 lg:p-10 flex flex-col justify-between">
          {children}
        </div>
      </motion.div>
    </div>
  );
}

function FeatureItem({ icon, label }) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-8 h-8 rounded-xl bg-[#17243A] border border-white/10 text-[#12B8A6] flex items-center justify-center shrink-0">
        {icon}
      </div>
      <span className="text-xs font-medium text-slate-200">{label}</span>
    </div>
  );
}
