import React from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2 } from 'lucide-react';
import { BUSINESS_SOLUTIONS } from './landingData.js';

export default function BusinessSolutionsSection() {
  return (
    <section id="solutions-section" className="bg-[#F7F8FA] py-20 scroll-mt-16 border-b border-slate-200/70">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="max-w-3xl mx-auto text-center space-y-3">
          <span className="text-xs font-bold uppercase tracking-widest text-[#12B8A6]">Tailored Operating Modes</span>
          <h2 className="font-display text-2xl sm:text-4xl font-extrabold text-[#101827] tracking-tight">
            One ERP. Different Ways to Run Your Business.
          </h2>
          <p className="text-sm sm:text-base text-[#64748B]">
            Configure BillMaster for your exact business model—or combine retail outlets, wholesale hubs, warehouses, and manufacturing under one roof.
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {BUSINESS_SOLUTIONS.map((sol, idx) => (
            <motion.div
              key={sol.title}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.35, delay: idx * 0.05 }}
              whileHover={{ y: -4 }}
              className={`bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between shadow-sm hover:shadow-xl transition-all ${
                idx === 4 ? 'md:col-span-2 lg:col-span-1' : ''
              }`}
            >
              <div className="space-y-4">
                <div className={`p-3.5 rounded-xl bg-gradient-to-br ${sol.accent} border border-slate-200/70 flex items-center justify-between`}>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#101827]">{sol.badge}</span>
                  <span className="w-2.5 h-2.5 rounded-full bg-[#12B8A6]" />
                </div>

                <h3 className="font-display text-lg font-bold text-[#101827]">{sol.title}</h3>
                <p className="text-xs text-[#64748B] leading-relaxed">{sol.description}</p>
              </div>

              <ul className="space-y-2 pt-5 mt-5 border-t border-slate-100 text-xs text-slate-700">
                {sol.highlights.map((h) => (
                  <li key={h} className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#12B8A6] shrink-0" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
