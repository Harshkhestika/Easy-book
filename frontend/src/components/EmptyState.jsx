import React from 'react';
import { motion } from 'framer-motion';

export default function EmptyState({ icon, title, description, action }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="erp-card border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-3"
    >
      {icon && (
        <div className="w-12 h-12 rounded-2xl bg-[#101827] text-[#12B8A6] flex items-center justify-center mx-auto shadow-sm">
          {icon}
        </div>
      )}
      <h3 className="font-display font-bold text-base text-[#101827] dark:text-white">{title}</h3>
      <p className="text-xs text-[#64748B] dark:text-slate-400 max-w-md mx-auto leading-relaxed">{description}</p>
      {action && <div className="pt-2">{action}</div>}
    </motion.div>
  );
}
