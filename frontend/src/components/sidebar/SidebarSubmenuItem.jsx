import React from 'react';
import { Link } from 'react-router-dom';

export default function SidebarSubmenuItem({ item, isActive, onSelect, compact = false }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      onClick={() => onSelect?.(item)}
      aria-current={isActive ? 'page' : undefined}
      className={`group flex items-center justify-between gap-2 rounded-lg text-[12px] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#12B8A6] ${
        compact ? 'px-2.5 py-2' : 'px-2.5 py-1.5'
      } ${
        isActive
          ? 'bg-[#12B8A6]/15 text-[#12B8A6] font-semibold border border-[#12B8A6]/25'
          : 'text-slate-300 font-normal hover:bg-[#17243A] hover:text-white'
      }`}
    >
      <span className="flex items-center gap-2 min-w-0">
        {Icon && (
          <Icon
            className={`w-3.5 h-3.5 shrink-0 transition-colors ${
              isActive
                ? 'text-[#12B8A6]'
                : 'text-slate-400 group-hover:text-slate-200'
            }`}
          />
        )}
        <span className="truncate">{item.label}</span>
      </span>

      {item.badge > 0 && (
        <span className="ml-auto min-w-[18px] h-[18px] px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
          {item.badge > 99 ? '99+' : item.badge}
        </span>
      )}
    </Link>
  );
}
