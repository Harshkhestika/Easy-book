import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarCheck2 } from 'lucide-react';

export default function CTASection({ onOpenDemo }) {
  return (
    <section className="relative overflow-hidden bg-[#101827] text-white py-20 border-b border-white/10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{ background: 'radial-gradient(circle at 80% 50%, #12B8A6 0%, transparent 55%)' }}
      />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10 space-y-6">
        <span className="inline-block px-3 py-1 rounded-full bg-[#17243A] border border-[#D6B46A]/35 text-[11px] font-bold uppercase tracking-wider text-[#D6B46A]">
          Start With BillMaster Today
        </span>
        <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
          Bring Your Entire Business Together with Bill<span className="text-[#12B8A6]">Master</span>.
        </h2>
        <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto leading-relaxed">
          From your first purchase to your final sale, manage every important business operation through one connected platform.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            to="/owner/register"
            className="px-7 py-3.5 rounded-xl bg-[#12B8A6] hover:bg-[#0ea595] text-[#101827] text-sm font-bold inline-flex items-center gap-2 shadow-xl shadow-[#12B8A6]/25 transition"
          >
            Get Started <ArrowRight className="w-4 h-4" />
          </Link>
          <button
            type="button"
            onClick={onOpenDemo}
            className="px-6 py-3.5 rounded-xl bg-[#17243A] hover:bg-[#1e2f4b] border border-white/20 text-white text-sm font-semibold inline-flex items-center gap-2 transition"
          >
            <CalendarCheck2 className="w-4 h-4 text-[#D6B46A]" /> Request a Demo
          </button>
        </div>
      </div>
    </section>
  );
}
