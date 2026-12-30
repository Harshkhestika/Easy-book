import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function ModuleFeatureSection({
  id,
  eyebrow,
  heading,
  description,
  features,
  visual,
  reversed = false,
  theme = 'white', // 'white' | 'ivory' | 'navy'
  learnMoreTo = '/owner/register',
  learnMoreLabel = 'Explore in BillMaster'
}) {
  const isDark = theme === 'navy';
  const bgClass =
    theme === 'navy'
      ? 'bg-[#101827] text-white'
      : theme === 'ivory'
        ? 'bg-[#F7F8FA] text-[#101827]'
        : 'bg-white text-[#101827]';

  return (
    <section id={id} className={`${bgClass} py-16 sm:py-20 scroll-mt-16 border-b border-slate-200/60 dark:border-white/10`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Copy Column */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.4 }}
          className={`lg:col-span-5 space-y-5 ${reversed ? 'lg:order-2' : 'lg:order-1'}`}
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#12B8A6]/12 text-[#12B8A6] border border-[#12B8A6]/25">
            {eyebrow}
          </div>

          <h3 className={`font-display text-2xl sm:text-3xl font-extrabold tracking-tight leading-snug ${isDark ? 'text-white' : 'text-[#101827]'}`}>
            {heading}
          </h3>

          <p className={`text-sm leading-relaxed ${isDark ? 'text-slate-300' : 'text-[#64748B]'}`}>
            {description}
          </p>

          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 pt-1">
            {features.map((feat) => (
              <li key={feat} className="flex items-start gap-2 text-xs">
                <CheckCircle2 className="w-4 h-4 text-[#12B8A6] shrink-0 mt-0.5" />
                <span className={isDark ? 'text-slate-200' : 'text-slate-700'}>{feat}</span>
              </li>
            ))}
          </ul>

          <div className="pt-2">
            <Link
              to={learnMoreTo}
              className={`inline-flex items-center gap-1.5 text-xs font-bold transition ${
                isDark ? 'text-[#12B8A6] hover:text-[#2DD4BF]' : 'text-[#101827] hover:text-[#12B8A6]'
              }`}
            >
              {learnMoreLabel} <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </motion.div>

        {/* Visual Mockup Column */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.45, delay: 0.08 }}
          className={`lg:col-span-7 ${reversed ? 'lg:order-1' : 'lg:order-2'}`}
        >
          {visual}
        </motion.div>
      </div>
    </section>
  );
}
