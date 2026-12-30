import React from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';

export default function SidebarCollapseButton({ collapsed, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={collapsed ? 'Expand sidebar navigation' : 'Collapse sidebar navigation'}
      aria-expanded={!collapsed}
      title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      className="hidden md:flex w-7 h-7 rounded-lg border border-white/15 bg-[#17243A] text-slate-300 hover:text-[#12B8A6] hover:border-[#12B8A6]/40 items-center justify-center transition shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#12B8A6]"
    >
      {collapsed ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
    </button>
  );
}
