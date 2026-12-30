import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LogOut, X } from 'lucide-react';
import { EasyBooksEnterpriseMark } from '../landing/Navbar.jsx';
import SidebarCategory from './SidebarCategory.jsx';
import SidebarCollapseButton from './SidebarCollapseButton.jsx';

function matchesPath(item, pathname) {
  if (pathname === item.to) return true;
  if (item.matchPaths?.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return true;
  }
  return false;
}

export default function Sidebar({
  categories = [],
  user,
  company,
  subtitle,
  collapsed = false,
  onToggleCollapse,
  onCloseMobile,
  onNavigate,
  onLogout,
  footerSlot = null,
  collapseDefaultDashboard = true
}) {
  const location = useLocation();
  const [activePopoverId, setActivePopoverId] = useState(null);

  const visibleCategories = useMemo(() => {
    const isOwner = user?.userType === 'OWNER';
    const perms = user?.permissions || [];

    return categories
      .map((cat) => {
        const accessibleItems = (cat.items || []).filter((item) => {
          if (isOwner) return true;
          if (!item.anyOf || item.anyOf.length === 0) return true;
          return item.anyOf.some((key) => perms.includes(key));
        });
        return { ...cat, items: accessibleItems };
      })
      .filter((cat) => cat.items.length > 0);
  }, [categories, user?.userType, user?.permissions]);

  const isItemActive = useCallback(
    (item) => matchesPath(item, location.pathname),
    [location.pathname]
  );

  const activeCategoryId = useMemo(() => {
    const found = visibleCategories.find((cat) =>
      cat.items.some((item) => matchesPath(item, location.pathname))
    );
    return found?.id || null;
  }, [visibleCategories, location.pathname]);

  const [expandedCategoryId, setExpandedCategoryId] = useState(() => {
    if (!activeCategoryId) return null;
    if (collapseDefaultDashboard && activeCategoryId === 'dashboard' && visibleCategories[0]?.id === 'dashboard') {
      return null;
    }
    return activeCategoryId;
  });

  useEffect(() => {
    if (!activeCategoryId) return;
    if (collapseDefaultDashboard && activeCategoryId === 'dashboard' && expandedCategoryId === null) {
      return;
    }
    setExpandedCategoryId(activeCategoryId);
  }, [activeCategoryId]);

  const handleToggleCategory = useCallback((catId) => {
    setExpandedCategoryId((prev) => (prev === catId ? null : catId));
  }, []);

  const initials = (user?.fullName || 'EB')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="h-full flex flex-col bg-[#101827] border-r border-white/10 text-slate-200 select-none">
      {/* Brand Header */}
      <div className={`h-16 px-3.5 flex items-center ${collapsed ? 'justify-center' : 'justify-between'} border-b border-white/10 shrink-0`}>
        {!collapsed && (
          <Link to="/" onClick={onCloseMobile} className="flex items-center gap-2.5 min-w-0 hover:opacity-90 transition">
            <EasyBooksEnterpriseMark className="w-8 h-8 shrink-0" />
            <div className="min-w-0">
              <div className="font-display font-bold text-[13px] leading-tight truncate text-white">
                {company?.name || 'BillMaster'}
              </div>
              <div className="text-[10px] font-mono font-semibold text-[#D6B46A] truncate mt-0.5">
                {subtitle || company?.companyCode || user?.uid}
              </div>
            </div>
          </Link>
        )}

        {onToggleCollapse && (
          <SidebarCollapseButton collapsed={collapsed} onToggle={onToggleCollapse} />
        )}

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="md:hidden w-7 h-7 rounded-lg border border-white/15 text-slate-300 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Category Accordion Navigation */}
      <nav
        aria-label="Main navigation"
        className="flex-1 overflow-y-auto overflow-x-hidden p-2.5 space-y-1"
      >
        {visibleCategories.map((category) => (
          <SidebarCategory
            key={category.id}
            category={category}
            collapsed={collapsed}
            isExpanded={expandedCategoryId === category.id}
            hasActiveChild={activeCategoryId === category.id}
            isPopoverOpen={activePopoverId === category.id}
            onToggleCategory={handleToggleCategory}
            onOpenPopover={setActivePopoverId}
            onClosePopover={(id) => setActivePopoverId((curr) => (curr === id ? null : curr))}
            onNavigate={onNavigate}
            isItemActive={isItemActive}
          />
        ))}
      </nav>

      {/* Bottom User Profile & Logout */}
      <div className="p-2.5 border-t border-white/10 space-y-2 shrink-0 bg-[#0d1421]">
        {footerSlot}
        {!collapsed && (
          <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-[#17243A] border border-white/10">
            <div className="w-8 h-8 rounded-lg bg-[#12B8A6] text-[#101827] font-display font-extrabold text-xs flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-white truncate">{user?.fullName || 'User'}</div>
              <div className="text-[10px] font-mono text-[#D6B46A] truncate">
                {user?.userType} · {user?.uid}
              </div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={onLogout}
          title={collapsed ? 'Logout' : undefined}
          className={`w-full flex items-center ${collapsed ? 'justify-center px-2' : 'gap-2.5 px-3'} py-2 rounded-xl text-[12px] font-semibold text-rose-400 hover:bg-rose-500/15 hover:text-rose-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500`}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && <span>Logout</span>}
        </button>
      </div>
    </div>
  );
}
