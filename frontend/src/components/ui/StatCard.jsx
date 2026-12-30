import React from 'react';
import { motion } from 'framer-motion';

export default function StatCard({ icon, label, value, sub, danger = false, accent = 'teal' }) {
  const iconBg = danger
    ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400'
    : accent === 'gold'
      ? 'bg-[#D6B46A]/15 text-[#9a7830] dark:text-[#D6B46A]'
      : accent === 'navy'
        ? 'bg-[#101827] text-[#12B8A6] dark:bg-[#17243A]'
        : 'bg-[#12B8A6]/12 text-[#0f9687] dark:text-[#12B8A6]';

  return (
    <motion.div
      whileHover={{ y: -2 }}
      transition={{ duration: 0.16 }}
      className={`erp-card p-4 transition-all hover:shadow-md ${
        danger ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/20 dark:bg-rose-950/10' : 'hover:border-[#12B8A6]/40'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">{label}</span>
        {icon && (
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}>
            {icon}
          </div>
        )}
      </div>
      <div className={`font-display text-xl font-extrabold mt-2 tracking-tight ${danger ? 'text-rose-600 dark:text-rose-400' : 'text-[#101827] dark:text-white'}`}>
        {value}
      </div>
      {sub && <div className="text-[11px] text-[#64748B] dark:text-slate-400 mt-1 truncate">{sub}</div>}
    </motion.div>
  );
}
