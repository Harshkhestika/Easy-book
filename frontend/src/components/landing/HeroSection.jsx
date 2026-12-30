import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight, BarChart3, CheckCircle2, FileCheck2, Package, ShieldCheck, Sparkles, Truck, Warehouse
} from 'lucide-react';

const MONTHLY_BARS = [
  { m: 'Jul', rev: 56, exp: 34 },
  { m: 'Aug', rev: 64, exp: 38 },
  { m: 'Sep', rev: 61, exp: 36 },
  { m: 'Oct', rev: 78, exp: 42 },
  { m: 'Nov', rev: 85, exp: 46 },
  { m: 'Dec', rev: 94, exp: 48 }
];

export default function HeroSection() {
  const scrollToFeatures = () => {
    document.getElementById('features-showcase')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <section className="relative overflow-hidden bg-[#101827] text-white pt-12 pb-20 lg:pt-16 lg:pb-24">
      {/* Subtle Radial Navy/Teal Accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 right-0 w-[620px] h-[620px] rounded-full opacity-25 blur-3xl"
        style={{ background: 'radial-gradient(circle, #12B8A6 0%, transparent 70%)' }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 -left-40 w-[480px] h-[480px] rounded-full opacity-15 blur-3xl"
        style={{ background: 'radial-gradient(circle, #D6B46A 0%, transparent 70%)' }}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 grid lg:grid-cols-12 gap-12 items-center">
        {/* Left Hero Copy */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="lg:col-span-6 space-y-6"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#17243A] border border-[#D6B46A]/35 text-[11px] font-semibold text-[#D6B46A]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Enterprise Multi-Branch, Warehouse, Manufacturing &amp; GST ERP</span>
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.12] text-white">
            Run Your Entire Business.{' '}
            <span className="text-[#12B8A6]">From One Intelligent Platform.</span>
          </h1>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
            Manage inventory, purchases, warehouses, sales, manufacturing, employees, and finances with one connected ERP built to simplify your business operations.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/owner/register"
              className="px-6 py-3.5 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] text-sm font-bold inline-flex items-center gap-2 shadow-lg shadow-[#12B8A6]/25 transition"
            >
              Get Started <ArrowRight className="w-4 h-4" />
            </Link>
            <button
              type="button"
              onClick={scrollToFeatures}
              className="px-6 py-3.5 rounded-xl bg-[#17243A] hover:bg-[#1e2e49] border border-white/15 text-white text-sm font-semibold transition"
            >
              Explore Features
            </button>
            <Link
              to="/owner/login"
              className="text-xs font-semibold text-[#D6B46A] hover:underline px-2 py-2"
            >
              Owner Portal →
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-4 border-t border-white/10 text-xs text-slate-300">
            {[
              'Connected Business Operations',
              'Multi-Branch Management',
              'Real-Time Inventory Visibility',
              'Role-Based Access'
            ].map((item) => (
              <div key={item} className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#12B8A6] shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Right Hero Dashboard Mockup + Floating Cards */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.1 }}
          className="lg:col-span-6 relative"
        >
          {/* Main ERP Window */}
          <div className="rounded-2xl bg-[#17243A] border border-white/15 shadow-[0_32px_70px_rgba(0,0,0,0.45)] overflow-hidden">
            {/* Mock Browser Chrome */}
            <div className="px-4 py-2.5 bg-[#101827] border-b border-white/10 flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-400/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
                <span className="ml-2 font-mono text-slate-400">BillMaster Executive Command</span>
              </div>
              <span className="px-2 py-0.5 rounded bg-[#12B8A6]/15 text-[#12B8A6] font-semibold">
                Illustrative Sample Preview
              </span>
            </div>

            <div className="p-4 sm:p-5 space-y-4 text-xs">
              {/* Top 3 Metric Tiles */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-[#101827] border border-white/10">
                  <div className="text-[10px] text-slate-400">Total Sales (Sample)</div>
                  <div className="text-base sm:text-lg font-extrabold font-mono text-white mt-0.5">₹18,42,500</div>
                  <div className="text-[10px] text-[#12B8A6] mt-0.5">Branch + WH Direct</div>
                </div>
                <div className="p-3 rounded-xl bg-[#101827] border border-white/10">
                  <div className="text-[10px] text-slate-400">Total Purchases</div>
                  <div className="text-base sm:text-lg font-extrabold font-mono text-white mt-0.5">₹11,28,000</div>
                  <div className="text-[10px] text-[#D6B46A] mt-0.5">14 Supplier Bills</div>
                </div>
                <div className="p-3 rounded-xl bg-[#101827] border border-white/10">
                  <div className="text-[10px] text-slate-400">Inventory Value</div>
                  <div className="text-base sm:text-lg font-extrabold font-mono text-white mt-0.5">₹24,15,800</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">4 Warehouses &amp; Branches</div>
                </div>
              </div>

              {/* Monthly Revenue Chart + Branch Performance */}
              <div className="grid sm:grid-cols-12 gap-3">
                <div className="sm:col-span-7 p-3.5 rounded-xl bg-[#101827] border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-200">Monthly Revenue vs Expenses</span>
                    <BarChart3 className="w-3.5 h-3.5 text-[#12B8A6]" />
                  </div>
                  <div className="h-24 flex items-end justify-between gap-2 pt-2">
                    {MONTHLY_BARS.map((b) => (
                      <div key={b.m} className="flex-1 flex flex-col items-center gap-1">
                        <div className="w-full flex items-end justify-center gap-1 h-16">
                          <div className="w-2.5 rounded-t bg-[#12B8A6]" style={{ height: `${b.rev}%` }} />
                          <div className="w-2 rounded-t bg-[#D6B46A]/80" style={{ height: `${b.exp}%` }} />
                        </div>
                        <span className="text-[10px] text-slate-400">{b.m}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-5 p-3.5 rounded-xl bg-[#101827] border border-white/10 space-y-2">
                  <div className="font-semibold text-slate-200">Branch &amp; Warehouse Mix</div>
                  {[
                    { name: 'Jaipur Flagship', pct: 84, val: '₹7.8L' },
                    { name: 'Central WH-01', pct: 68, val: '₹5.4L' },
                    { name: 'Delhi Hub', pct: 55, val: '₹5.2L' }
                  ].map((br) => (
                    <div key={br.name} className="space-y-1">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-slate-300">{br.name}</span>
                        <span className="font-mono text-[#12B8A6]">{br.val}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div className="h-full bg-[#12B8A6] rounded-full" style={{ width: `${br.pct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bottom 2 Panels: Warehouse Summary + Recent Transactions */}
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#101827] border border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between font-semibold text-slate-200">
                    <span>Warehouse &amp; Expense Pulse</span>
                    <Warehouse className="w-3.5 h-3.5 text-[#D6B46A]" />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-300">
                    <span>In-Transit Shipments</span>
                    <span className="font-mono text-[#12B8A6]">6 Active</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-300">
                    <span>Operating Expenses</span>
                    <span className="font-mono text-[#D6B46A]">₹1,48,200</span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#101827] border border-white/10 space-y-1.5">
                  <div className="font-semibold text-slate-200">Recent Transactions</div>
                  <div className="flex justify-between text-[11px] text-slate-300">
                    <span>INV-2026-0148 · Retail</span>
                    <span className="font-mono text-emerald-400">+₹42,600</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-300">
                    <span>BINW-2026-0019 · Inward</span>
                    <span className="font-mono text-slate-400">120 BOX</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Floating Mini Cards */}
          <motion.div
            animate={{ y: [0, -5, 0] }}
            transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
            className="hidden sm:flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white text-[#101827] shadow-xl border border-slate-200 absolute -top-4 -left-4 text-xs"
          >
            <div className="w-8 h-8 rounded-lg bg-[#12B8A6]/15 text-[#12B8A6] flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold">Stock Updated</div>
              <div className="text-[10px] text-[#64748B]">+50 BOX (500 PCS) Inward</div>
            </div>
          </motion.div>

          <motion.div
            animate={{ y: [0, 5, 0] }}
            transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
            className="hidden sm:flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white text-[#101827] shadow-xl border border-slate-200 absolute -bottom-4 -left-2 text-xs"
          >
            <div className="w-8 h-8 rounded-lg bg-[#17243A] text-[#D6B46A] flex items-center justify-center">
              <FileCheck2 className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold">New Invoice Generated</div>
              <div className="text-[10px] text-[#64748B]">GST Split &amp; 80mm Ready</div>
            </div>
          </motion.div>

          <motion.div
            animate={{ y: [0, -4, 0] }}
            transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
            className="hidden xl:flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#101827] text-white shadow-xl border border-[#D6B46A]/40 -bottom-4 right-4 absolute text-xs"
          >
            <Truck className="w-4 h-4 text-[#12B8A6]" />
            <div>
              <div className="font-bold">Warehouse Dispatch Completed</div>
              <div className="text-[10px] text-slate-300">GRN &amp; POD Verified</div>
            </div>
          </motion.div>

          <div className="hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#17243A] border border-white/15 text-[10px] font-semibold text-[#D6B46A] absolute -top-3 right-4 shadow-lg">
            <ShieldCheck className="w-3.5 h-3.5 text-[#12B8A6]" /> Monthly Performance · Live Audit
          </div>
        </motion.div>
      </div>
    </section>
  );
}
