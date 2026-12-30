import React from 'react';
import { motion } from 'framer-motion';
import { BarChart3, Calculator, Layers, ShieldCheck } from 'lucide-react';

const VALUE_CARDS = [
  {
    icon: ShieldCheck,
    title: 'Complete Business Control',
    description: 'Govern every branch, warehouse, manager, and employee with role-scoped permissions and complete audit trails.'
  },
  {
    icon: Layers,
    title: 'Connected Inventory & Warehousing',
    description: 'Link supplier inward, multi-unit conversions, stock requests, dispatches, and branch stock in real time.'
  },
  {
    icon: Calculator,
    title: 'Smarter Financial Management',
    description: 'Automate double-entry vouchers, GST input/output ledgers, daily expenses, supplier dues, and receivables.'
  },
  {
    icon: BarChart3,
    title: 'Real-Time Business Insights',
    description: 'Track branch performance, gross margins, production unit costs, and cash flow with exportable reports.'
  }
];

export default function BusinessValueSection() {
  return (
    <section className="bg-[#F7F8FA] py-20 border-b border-slate-200/70">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.4 }}
          className="max-w-3xl mx-auto text-center space-y-3"
        >
          <span className="text-xs font-bold uppercase tracking-widest text-[#12B8A6]">Unified Architecture</span>
          <h2 className="font-display text-2xl sm:text-4xl font-extrabold text-[#101827] tracking-tight">
            Everything Your Business Needs. Nothing Disconnected.
          </h2>
          <p className="text-sm sm:text-base text-[#64748B]">
            Replace separate billing software, stock spreadsheets, dispatch registers, and payroll files with one cohesive enterprise ERP.
          </p>
        </motion.div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {VALUE_CARDS.map((card, idx) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.title}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.35, delay: idx * 0.06 }}
                whileHover={{ y: -4 }}
                className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-sm hover:shadow-xl hover:border-[#12B8A6]/40 transition-all"
              >
                <div className="w-11 h-11 rounded-xl bg-[#101827] text-[#12B8A6] flex items-center justify-center mb-4">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-bold text-[#101827]">{card.title}</h3>
                <p className="text-xs text-[#64748B] leading-relaxed mt-2">{card.description}</p>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
