import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { MANUFACTURING_WORKFLOW, TRADE_WORKFLOW } from './landingData.js';

function WorkflowTrack({ badge, title, steps }) {
  return (
    <div className="bg-[#17243A] rounded-2xl border border-white/10 p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="px-2.5 py-1 rounded-full bg-[#12B8A6]/15 text-[#12B8A6] text-[11px] font-bold">
          {badge}
        </span>
        <span className="text-xs font-semibold text-[#D6B46A]">{title}</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:flex lg:items-center lg:justify-between gap-3">
        {steps.map((step, idx) => {
          const Icon = step.icon;
          return (
            <React.Fragment key={step.label}>
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.3, delay: idx * 0.05 }}
                className="flex-1 min-w-0 p-3 rounded-xl bg-[#101827] border border-white/10 hover:border-[#12B8A6]/50 transition"
              >
                <div className="w-8 h-8 rounded-lg bg-[#17243A] text-[#12B8A6] flex items-center justify-center mb-2">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="text-xs font-bold text-white truncate">{step.label}</div>
                <p className="text-[10.5px] text-slate-400 mt-0.5 leading-snug">{step.desc}</p>
              </motion.div>
              {idx < steps.length - 1 && (
                <ArrowRight className="hidden lg:block w-4 h-4 text-[#D6B46A] shrink-0" aria-hidden="true" />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

export default function WorkflowSection() {
  return (
    <section className="bg-[#101827] text-white py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="max-w-3xl mx-auto text-center space-y-3">
          <span className="text-xs font-bold uppercase tracking-widest text-[#D6B46A]">End-to-End Integration</span>
          <h2 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight">
            One Connected Business. Every Operation Working Together.
          </h2>
          <p className="text-sm sm:text-base text-slate-300">
            Every purchase, stock inward, unit conversion, warehouse dispatch, production run, invoice, and salary entry automatically updates ledgers and inventory.
          </p>
        </div>

        <div className="space-y-6">
          <WorkflowTrack
            badge="Retail, Wholesale &amp; Distribution Flow"
            title="Supplier Purchase to Customer Settlement"
            steps={TRADE_WORKFLOW}
          />
          <WorkflowTrack
            badge="Factory &amp; Production Flow"
            title="Raw Materials through BOM Manufacturing to Profitability"
            steps={MANUFACTURING_WORKFLOW}
          />
        </div>
      </div>
    </section>
  );
}
