import React from 'react';
import { motion } from 'framer-motion';
import { BarChart3, Download, FileSpreadsheet, FileText } from 'lucide-react';

export default function AnalyticsSection() {
  return (
    <section id="analytics-section" className="bg-[#F7F8FA] py-20 scroll-mt-16 border-b border-slate-200/70">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl space-y-3">
            <span className="text-xs font-bold uppercase tracking-widest text-[#12B8A6]">Executive Reporting Suite</span>
            <h2 className="font-display text-2xl sm:text-4xl font-extrabold text-[#101827] tracking-tight">
              Your Entire Business. Clearly Visible.
            </h2>
            <p className="text-sm sm:text-base text-[#64748B]">
              Monitor monthly sales, purchase value, gross profit, inventory valuation, expenses, branch vs warehouse performance, and manufacturing batch costs—then export anytime.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <span className="px-3 py-2 rounded-xl bg-white border border-slate-200 inline-flex items-center gap-1.5 text-[#101827]">
              <FileSpreadsheet className="w-4 h-4 text-[#12B8A6]" /> Excel (.xlsx)
            </span>
            <span className="px-3 py-2 rounded-xl bg-white border border-slate-200 inline-flex items-center gap-1.5 text-[#101827]">
              <FileText className="w-4 h-4 text-rose-600" /> PDF Reports
            </span>
            <span className="px-3 py-2 rounded-xl bg-white border border-slate-200 inline-flex items-center gap-1.5 text-[#101827]">
              <Download className="w-4 h-4 text-[#64748B]" /> CSV Data
            </span>
          </div>
        </div>

        {/* Large Illustrative Analytics Board */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.45 }}
          className="bg-white rounded-2xl border border-slate-200 shadow-xl p-5 sm:p-7 space-y-6 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2 font-bold text-sm text-[#101827]">
              <BarChart3 className="w-5 h-5 text-[#12B8A6]" /> Consolidated Financial &amp; Operational Snapshot
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[#101827] text-[#D6B46A] text-[10px] font-bold">
              Illustrative Sample Numbers
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Monthly Sales', val: '₹18,42,500', note: 'Branch + WH Direct' },
              { label: 'Purchase Value', val: '₹11,28,000', note: 'Supplier Bills' },
              { label: 'Gross Profit', val: '₹4,92,300', note: '26.7% Gross Margin' },
              { label: 'Inventory Value', val: '₹24,15,800', note: 'Base Unit Valuation' },
              { label: 'Total Expenses', val: '₹1,48,200', note: 'Branch + WH Ops' },
              { label: 'Mfg. Production Cost', val: '₹3,12,400', note: 'When Mfg Enabled' }
            ].map((kpi) => (
              <div key={kpi.label} className="p-3.5 rounded-xl bg-[#F7F8FA] border border-slate-200/80">
                <div className="text-[10px] font-semibold text-[#64748B]">{kpi.label}</div>
                <div className="font-mono font-extrabold text-sm sm:text-base text-[#101827] mt-1">{kpi.val}</div>
                <div className="text-[10px] text-[#12B8A6] mt-0.5">{kpi.note}</div>
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 p-4 rounded-xl bg-[#F7F8FA] border border-slate-200/80 space-y-3">
              <div className="flex justify-between font-bold text-[#101827]">
                <span>Branch &amp; Warehouse Performance Comparison</span>
                <span className="text-[#64748B] font-normal">Revenue vs Expenses</span>
              </div>
              <div className="space-y-2.5">
                {[
                  { name: 'Jaipur Retail Flagship (BR-01)', rev: 78, exp: 22, revTxt: '₹7,80,000' },
                  { name: 'Delhi North Outlet (BR-02)', rev: 51, exp: 18, revTxt: '₹5,10,000' },
                  { name: 'Central Warehouse Direct (WH-01)', rev: 55, exp: 14, revTxt: '₹5,52,500' }
                ].map((loc) => (
                  <div key={loc.name} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-semibold text-[#101827]">{loc.name}</span>
                      <span className="font-mono font-bold text-[#101827]">{loc.revTxt}</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-200 overflow-hidden flex">
                      <div className="bg-[#12B8A6] h-full" style={{ width: `${loc.rev}%` }} />
                      <div className="bg-[#D6B46A] h-full" style={{ width: `${loc.exp}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 p-4 rounded-xl bg-[#101827] text-white space-y-3">
              <div className="font-bold text-sm">Instant Exportable Registers</div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Download formatted Excel workbooks, crisp printable A4 PDFs, and raw CSV files directly from Analytics, Warehouse Dispatches, Bulk Stock Inward, Manufacturing Profitability, and HR Payroll.
              </p>
              <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                {['P&L & Financial Report', 'Dispatch Register', 'Bulk Inward History', 'Mfg Profitability'].map((r) => (
                  <div key={r} className="px-2.5 py-2 rounded-lg bg-[#17243A] border border-white/10 text-[#12B8A6] font-semibold">
                    {r}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
