import React from 'react';

export default function PageHeader({ badge, title, subtitle, actions }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-1">
        {badge && (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#101827] text-[#D6B46A] dark:bg-[#17243A]">
            {badge}
          </span>
        )}
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#101827] dark:text-white">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs text-[#64748B] dark:text-slate-400">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
