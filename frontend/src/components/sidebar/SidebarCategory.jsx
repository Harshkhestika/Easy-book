import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import SidebarSubmenuItem from './SidebarSubmenuItem.jsx';

/**
 * Accordion category row for expanded sidebar, and accessible flyout popover trigger for collapsed mode.
 */
export default function SidebarCategory({
  category,
  isExpanded,
  hasActiveChild,
  collapsed,
  isPopoverOpen,
  onToggleCategory,
  onOpenPopover,
  onClosePopover,
  onNavigate,
  isItemActive
}) {
  const Icon = category.icon;
  const panelId = useId();
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const closeTimerRef = useRef(null);
  const [popoverCoords, setPopoverCoords] = useState({ top: 72, left: 76 });

  const totalBadge = category.items.reduce((acc, it) => acc + (Number(it.badge) || 0), 0);

  const computeCoords = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const estimatedHeight = Math.min(400, 48 + category.items.length * 36);
    const maxTop = Math.max(12, window.innerHeight - estimatedHeight - 12);
    setPopoverCoords({
      top: Math.min(rect.top, maxTop),
      left: rect.right + 8
    });
  };

  const clearHoverTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    clearHoverTimer();
    closeTimerRef.current = setTimeout(() => {
      onClosePopover?.(category.id);
    }, 140);
  };

  useEffect(() => () => clearHoverTimer(), []);

  useEffect(() => {
    if (!collapsed || !isPopoverOpen) return undefined;
    computeCoords();

    const handleOutside = (e) => {
      if (
        triggerRef.current?.contains(e.target) ||
        popoverRef.current?.contains(e.target)
      ) {
        return;
      }
      onClosePopover?.(category.id);
    };

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        onClosePopover?.(category.id);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('resize', computeCoords);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', computeCoords);
    };
  }, [collapsed, isPopoverOpen, category.id, onClosePopover]);

  if (collapsed) {
    return (
      <div
        className="relative"
        onMouseEnter={() => {
          clearHoverTimer();
          computeCoords();
          onOpenPopover?.(category.id);
        }}
        onMouseLeave={scheduleClose}
      >
        <button
          ref={triggerRef}
          type="button"
          onClick={() => {
            computeCoords();
            if (isPopoverOpen) onClosePopover?.(category.id);
            else onOpenPopover?.(category.id);
          }}
          aria-label={category.label}
          aria-haspopup="menu"
          aria-expanded={isPopoverOpen}
          title={category.label}
          className={`relative w-10 h-10 mx-auto rounded-xl flex items-center justify-center transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#12B8A6] ${
            hasActiveChild || isPopoverOpen
              ? 'bg-[#12B8A6]/20 text-[#12B8A6]'
              : 'text-slate-400 hover:bg-[#17243A] hover:text-white'
          }`}
        >
          <Icon className="w-[18px] h-[18px] shrink-0" />
          {totalBadge > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-600" />
          )}
        </button>

        {isPopoverOpen && (
          <div
            ref={popoverRef}
            role="menu"
            aria-label={category.label}
            style={{ top: popoverCoords.top, left: popoverCoords.left }}
            onMouseEnter={clearHoverTimer}
            onMouseLeave={scheduleClose}
            className="fixed z-50 w-56 rounded-xl bg-[#17243A] border border-white/15 shadow-2xl py-1.5 px-1.5 space-y-0.5"
          >
            <div className="px-2.5 py-1.5 text-[11px] font-bold text-[#D6B46A] uppercase tracking-wider flex items-center justify-between">
              <span className="truncate">{category.label}</span>
            </div>
            {category.items.map((item) => (
              <SidebarSubmenuItem
                key={item.to}
                item={item}
                compact
                isActive={isItemActive(item)}
                onSelect={(selected) => {
                  onClosePopover?.(category.id);
                  onNavigate?.(selected);
                }}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-0.5">
      <button
        type="button"
        onClick={() => onToggleCategory(category.id)}
        aria-expanded={isExpanded}
        aria-controls={panelId}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#12B8A6] ${
          hasActiveChild
            ? 'bg-[#17243A] text-[#12B8A6] font-semibold border border-[#12B8A6]/25'
            : isExpanded
              ? 'bg-[#17243A] text-white'
              : 'text-slate-300 hover:bg-[#17243A]/70 hover:text-white'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <Icon
            className={`w-4 h-4 shrink-0 transition-colors ${
              hasActiveChild || isExpanded
                ? 'text-[#12B8A6]'
                : 'text-slate-400'
            }`}
          />
          <span className="truncate">{category.label}</span>
        </span>

        <span className="flex items-center gap-1.5 shrink-0">
          {totalBadge > 0 && !isExpanded && (
            <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
              {totalBadge > 99 ? '99+' : totalBadge}
            </span>
          )}
          {isExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 transition-transform duration-200" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 transition-transform duration-200" />
          )}
        </span>
      </button>

      <div
        id={panelId}
        role="region"
        aria-label={`${category.label} submenu`}
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
        }`}
      >
        <div className="overflow-hidden">
          <div className="ml-[21px] pl-2.5 py-0.5 space-y-0.5 border-l border-white/10">
            {category.items.map((item) => (
              <SidebarSubmenuItem
                key={item.to}
                item={item}
                isActive={isItemActive(item)}
                onSelect={onNavigate}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
