import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Bell, Building2, Calendar, ChevronDown, ChevronRight, KeyRound, LogOut, Menu, Moon, Search, Settings, Sun, User, Warehouse
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.jsx';

function formatSegmentLabel(seg) {
  if (!seg) return '';
  if (seg.length === 36 && seg.includes('-')) return 'Details';
  return seg
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export default function AppTopbar({
  user,
  onOpenMobileMenu,
  locationBadge = null, // { type: 'BRANCH' | 'WAREHOUSE' | 'COMPANY', code: string, name?: string }
  searchQuery = '',
  onSearchChange,
  searchPlaceholder = 'Search...',
  dateRange,
  onDateRangeChange,
  notificationsPath = '/employee/notifications',
  profilePath = '/employee/profile',
  settingsPath = null,
  unreadCount = 0,
  onLogout
}) {
  const { darkMode, setDarkMode } = useTheme();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const close = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const segments = location.pathname.split('/').filter(Boolean);
  const crumbs = segments.map((s, idx) => ({
    label: formatSegmentLabel(s),
    isLast: idx === segments.length - 1
  }));

  const initials = (user?.fullName || 'EB')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200/90 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0">
      {/* Left: Hamburger + Breadcrumbs + Location Indicator */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="md:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-[#F7F8FA] dark:hover:bg-slate-800 text-[#101827] dark:text-slate-200"
        >
          <Menu className="w-4 h-4" />
        </button>

        {/* Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="hidden xl:flex items-center gap-1 text-xs text-[#64748B] truncate">
          <span className="font-semibold text-[#101827] dark:text-white">BillMaster</span>
          {crumbs.map((c, idx) => (
            <React.Fragment key={idx}>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className={c.isLast ? 'font-bold text-[#12B8A6] truncate' : 'truncate'}>{c.label}</span>
            </React.Fragment>
          ))}
        </nav>

        {/* Branch / Warehouse Context Pill */}
        {locationBadge && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#101827] text-white border border-white/10 text-xs shrink-0">
            {locationBadge.type === 'WAREHOUSE' ? (
              <Warehouse className="w-3.5 h-3.5 text-[#12B8A6]" />
            ) : (
              <Building2 className="w-3.5 h-3.5 text-[#D6B46A]" />
            )}
            <span className="font-mono font-bold text-[#12B8A6]">{locationBadge.code}</span>
            {locationBadge.name && <span className="hidden sm:inline font-medium text-slate-200">· {locationBadge.name}</span>}
          </div>
        )}

        {/* Global Search */}
        {onSearchChange && (
          <div className="hidden sm:flex items-center gap-2 px-3 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 w-48 lg:w-60 focus-within:border-[#12B8A6] transition">
            <Search className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            <input
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="bg-transparent text-xs outline-none w-full text-[#101827] dark:text-slate-100"
            />
          </div>
        )}

        {/* Optional Reporting Period Filter */}
        {onDateRangeChange && (
          <div className="hidden md:flex items-center gap-1.5 px-2.5 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-800 text-xs">
            <Calendar className="w-3.5 h-3.5 text-[#12B8A6]" />
            <select
              value={dateRange}
              onChange={(e) => onDateRangeChange(e.target.value)}
              className="bg-transparent font-semibold text-[#101827] dark:text-slate-100 outline-none text-xs"
            >
              <option value="TODAY">Today</option>
              <option value="YESTERDAY">Yesterday</option>
              <option value="LAST_7_DAYS">Last 7 Days</option>
              <option value="LAST_30_DAYS">Last 30 Days</option>
              <option value="THIS_MONTH">This Month</option>
              <option value="PREVIOUS_MONTH">Previous Month</option>
              <option value="THIS_YEAR">This Year</option>
              <option value="PREVIOUS_YEAR">Previous Year</option>
              <option value="CUSTOM">Custom Range</option>
            </select>
          </div>
        )}
      </div>

      {/* Right: Theme, Notifications, Profile Dropdown */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setDarkMode((d) => !d)}
          className="p-2 rounded-xl hover:bg-[#F7F8FA] dark:hover:bg-slate-800 text-[#64748B] dark:text-slate-300 transition"
          title="Toggle theme"
        >
          {darkMode ? <Sun className="w-4 h-4 text-[#D6B46A]" /> : <Moon className="w-4 h-4" />}
        </button>

        <Link
          to={notificationsPath}
          className="relative p-2 rounded-xl hover:bg-[#F7F8FA] dark:hover:bg-slate-800 text-[#64748B] dark:text-slate-300 transition"
          title="Notifications"
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </Link>

        {settingsPath && (
          <Link
            to={settingsPath}
            className="hidden sm:flex p-2 rounded-xl hover:bg-[#F7F8FA] dark:hover:bg-slate-800 text-[#64748B] dark:text-slate-300 transition"
            title="Settings"
          >
            <Settings className="w-4 h-4" />
          </Link>
        )}

        {/* User Avatar + Profile Dropdown */}
        <div className="relative pl-2 border-l border-slate-200 dark:border-slate-700" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="flex items-center gap-2 p-1 rounded-xl hover:bg-[#F7F8FA] dark:hover:bg-slate-800 transition"
          >
            <div className="w-8 h-8 rounded-lg bg-[#101827] text-[#12B8A6] border border-[#D6B46A]/40 font-display font-extrabold text-xs flex items-center justify-center">
              {initials}
            </div>
            <div className="hidden sm:block text-left">
              <div className="text-xs font-bold leading-none text-[#101827] dark:text-white">{user?.fullName}</div>
              <div className="text-[10px] font-mono text-[#12B8A6] mt-0.5">{user?.uid}</div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[#64748B] hidden sm:block" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-2 text-xs z-50">
              <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800">
                <div className="font-bold text-[#101827] dark:text-white truncate">{user?.fullName}</div>
                <div className="text-[10px] text-[#64748B] font-mono mt-0.5">{user?.userType} · {user?.uid}</div>
              </div>
              {profilePath && (
                <Link to={profilePath} onClick={() => setMenuOpen(false)} className="flex items-center gap-2 px-3.5 py-2 hover:bg-[#F7F8FA] dark:hover:bg-slate-800">
                  <User className="w-3.5 h-3.5 text-[#12B8A6]" /> My Profile
                </Link>
              )}
              {settingsPath && (
                <Link to={settingsPath} onClick={() => setMenuOpen(false)} className="flex items-center gap-2 px-3.5 py-2 hover:bg-[#F7F8FA] dark:hover:bg-slate-800">
                  <Settings className="w-3.5 h-3.5 text-[#D6B46A]" /> Settings
                </Link>
              )}
              <Link to="/change-password" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 px-3.5 py-2 hover:bg-[#F7F8FA] dark:hover:bg-slate-800">
                <KeyRound className="w-3.5 h-3.5 text-[#64748B]" /> Change Password
              </Link>
              <button
                type="button"
                onClick={() => { setMenuOpen(false); onLogout?.(); }}
                className="w-full text-left flex items-center gap-2 px-3.5 py-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 font-semibold mt-1 border-t border-slate-100 dark:border-slate-800"
              >
                <LogOut className="w-3.5 h-3.5" /> Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
