import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArchiveRestore,
  Award,
  Bell,
  Briefcase,
  ChevronDown,
  ChevronRight,
  Database,
  FileCode2,
  FolderKanban,
  Gift,
  Globe,
  HardDrive,
  HeartPulse,
  HelpCircle,
  IndianRupee,
  Info,
  LayoutDashboard,
  Layers,
  LogOut,
  Megaphone,
  Menu,
  Plug,
  Receipt,
  RefreshCw,
  Settings,
  Shield,
  ShieldAlert,
  Sliders,
  UserCheck,
  UserCog,
  Users,
  Warehouse,
  X
} from 'lucide-react';
import { useSuperAdminAuth } from '../context/SuperAdminAuthContext.jsx';
import { hasPortalUiAccess, hasSaUiPerm } from './SuperAdminPortalTabs.jsx';

const FOUR_SUBPORTALS = [
  { key: 'CA_AUDIT', label: 'CA Audit', icon: Briefcase },
  { key: 'WAREHOUSE_ERP', label: 'Warehouse ERP', icon: Warehouse },
  { key: 'BILLNITI', label: 'BillNiti', icon: Receipt },
  { key: 'PUBLIC_WEBSITE', label: 'Public Website & Marketing', icon: Globe }
];

const NAV_SECTIONS = [
  {
    id: 'overview',
    sectionTitle: 'OVERVIEW',
    groups: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        feature: 'Dashboard',
        to: '/super-admin/dashboard'
      }
    ]
  },
  {
    id: 'management',
    sectionTitle: 'MANAGEMENT',
    groups: [
      {
        id: 'database',
        label: '1. Database',
        icon: Database,
        feature: 'Database',
        children: FOUR_SUBPORTALS.map((p) => ({ portalKey: p.key, to: `/super-admin/database-portal/${p.key}`, label: `${p.label} Database`, icon: p.icon }))
          .concat([{ multiPortalOnly: true, to: '/super-admin/database', label: 'Classic Record Explorer', icon: Layers }])
      },
      {
        id: 'updates',
        label: '2. Updates & Releases',
        icon: RefreshCw,
        feature: 'Updates',
        children: FOUR_SUBPORTALS.map((p) => ({ portalKey: p.key, to: `/super-admin/releases/${p.key}`, label: `${p.label} Updates`, icon: p.icon }))
          .concat([{ portalKey: 'PUBLIC_WEBSITE', to: '/super-admin/releases/PLATFORM', label: 'Website & Core Releases', icon: Globe }])
      },
      {
        id: 'users',
        label: '3. Users',
        icon: Users,
        feature: 'Users',
        children: FOUR_SUBPORTALS.map((p) => ({ portalKey: p.key, to: `/super-admin/users-portal/${p.key}`, label: `${p.label} Users`, icon: p.icon }))
          .concat([{ multiPortalOnly: true, to: '/super-admin/users', label: 'All Cross-Portal Users', icon: UserCheck }])
      },
      {
        id: 'revenue',
        label: '4. Revenue',
        icon: IndianRupee,
        feature: 'Revenue',
        children: [
          { multiPortalOnly: true, to: '/super-admin/revenue/ALL', label: 'All Income Overview', icon: IndianRupee },
          ...FOUR_SUBPORTALS.map((p) => ({ portalKey: p.key, to: `/super-admin/revenue/${p.key}`, label: `${p.label} Income`, icon: p.icon }))
        ]
      },
      {
        id: 'control',
        label: '5. Control Center',
        icon: Sliders,
        feature: 'Control',
        children: FOUR_SUBPORTALS.map((p) => ({ portalKey: p.key, to: `/super-admin/control/${p.key}`, label: `${p.label} Controls`, icon: p.icon }))
          .concat([
            { multiPortalOnly: true, to: '/super-admin/modules', label: 'Module Visibility Matrix', icon: Layers },
            { portalKey: 'PUBLIC_WEBSITE', to: '/super-admin/homepage', label: 'Homepage Management', icon: Globe }
          ])
      },
      {
        id: 'ads',
        label: '6. Ad Management',
        icon: Megaphone,
        feature: 'Ads',
        children: FOUR_SUBPORTALS.map((p) => ({ portalKey: p.key, to: `/super-admin/ads/${p.key}`, label: `${p.label} Ads`, icon: p.icon }))
          .concat([{ portalKey: 'PUBLIC_WEBSITE', to: '/super-admin/ads/ADSENSE', label: 'Google AdSense', icon: Globe }])
      },
      {
        id: 'employees',
        label: '7. Super Employees',
        icon: Award,
        feature: 'Employees',
        children: [
          { to: '/super-admin/sa-employees/ALL', label: 'Central Super Employees', icon: UserCheck },
          ...FOUR_SUBPORTALS.map((p) => ({ portalKey: p.key, to: `/super-admin/sa-employees/${p.key}`, label: `${p.label} Staff`, icon: p.icon })),
          { to: '/super-admin/sa-employees/DESIGNATIONS', label: 'Designations & Matrix', icon: Shield }
        ]
      },
      {
        id: 'activity',
        label: '8. Activity & Reports',
        icon: Activity,
        feature: 'Activity',
        children: FOUR_SUBPORTALS.map((p) => ({ portalKey: p.key, to: `/super-admin/activity/${p.key}`, label: `${p.label} Activity`, icon: p.icon }))
      },
      {
        id: 'storage',
        label: '9. Storage Management',
        icon: HardDrive,
        feature: 'Storage',
        children: [
          { multiPortalOnly: true, to: '/super-admin/storage-governance/ALL', label: 'Overall Storage & Quotas', icon: HardDrive },
          ...FOUR_SUBPORTALS.map((p) => ({ portalKey: p.key, to: `/super-admin/storage-governance/${p.key}`, label: `${p.label} Storage`, icon: p.icon })),
          { multiPortalOnly: true, to: '/super-admin/files', label: 'File Vault & Folders', icon: FolderKanban }
        ]
      },
      {
        id: 'offers',
        label: '10. Offers & Subscriptions',
        icon: Gift,
        feature: 'Offers',
        children: FOUR_SUBPORTALS.map((p) => ({ portalKey: p.key, to: `/super-admin/offers/${p.key}`, label: `${p.label} Offers`, icon: p.icon }))
          .concat([
            { multiPortalOnly: true, to: '/super-admin/subscriptions', label: 'Subscriptions & Trials', icon: UserCheck },
            { multiPortalOnly: true, to: '/super-admin/referrals', label: 'Referral Program', icon: Users }
          ])
      },
      {
        id: 'softwareInfo',
        label: '11. Software Information',
        icon: Info,
        feature: 'SoftwareInfo',
        children: [
          { to: '/super-admin/software-info/overview', label: 'Platform Overview', icon: Info },
          { to: '/super-admin/software-info/features', label: 'Feature Directory', icon: Layers },
          { to: '/super-admin/software-info/technical', label: 'Technical Info', icon: FileCode2 },
          { to: '/super-admin/software-info/docs', label: 'Documentation', icon: FileCode2 }
        ]
      }
    ]
  },
  {
    id: 'additional',
    sectionTitle: 'ADDITIONAL MANAGEMENT',
    groups: [
      { id: 'notifications', label: 'Notifications', icon: Bell, feature: 'Dashboard', to: '/super-admin/notifications' },
      { id: 'support', label: 'Support & Helpdesk', icon: HelpCircle, feature: 'Support', to: '/super-admin/support' },
      { id: 'securityCenter', label: 'Security Center', icon: Shield, feature: 'Security', to: '/super-admin/security-center' },
      { id: 'integrations', label: 'Integrations', icon: Plug, feature: 'Integrations', to: '/super-admin/integrations' },
      { id: 'backups', label: 'Backup & Recovery', icon: ArchiveRestore, feature: 'Backup', to: '/super-admin/backups' },
      { id: 'health', label: 'System Health', icon: HeartPulse, feature: 'Dashboard', to: '/super-admin/health' },
      { id: 'auditHistory', label: 'Audit History', icon: Activity, feature: 'Activity', to: '/super-admin/logs' }
    ]
  },
  {
    id: 'account',
    sectionTitle: 'ACCOUNT',
    groups: [
      { id: 'profile', label: 'My Profile', icon: UserCog, feature: 'Dashboard', to: '/super-admin/profile' },
      { id: 'settings', label: 'Settings', icon: Settings, feature: 'Control', to: '/super-admin/settings' }
    ]
  }
];

export default function SuperAdminLayout({ title, subtitle, breadcrumb = [], actions, children }) {
  const { saAdmin, logoutSa } = useSuperAdminAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const findActiveGroup = () => {
    for (const sec of NAV_SECTIONS) {
      for (const g of sec.groups) {
        if (g.to && pathname === g.to) return g.id;
        if (g.children?.some((c) => pathname === c.to || pathname.startsWith(`${c.to}/`))) return g.id;
      }
    }
    return 'dashboard';
  };

  const activeGroupId = findActiveGroup();
  const [expanded, setExpanded] = useState(() => ({ [activeGroupId]: true }));

  useEffect(() => {
    setMobileOpen(false);
    setExpanded((prev) => ({ ...prev, [activeGroupId]: true }));
  }, [pathname, activeGroupId]);

  const handleLogout = async () => {
    await logoutSa(false);
    navigate('/super-admin/login', { replace: true });
  };

  const SidebarInner = (
    <div className="h-full flex flex-col bg-[#101827] text-slate-200 border-r border-white/10 select-none">
      <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
        <Link to="/super-admin/dashboard" className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#12B8A6] text-[#101827] font-extrabold flex items-center justify-center text-xs shrink-0">
            SA
          </div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold tracking-tight text-white truncate">
              Bill<span className="text-[#12B8A6]">Master</span>
            </div>
            <div className="text-[10px] font-bold tracking-widest uppercase text-[#D6B46A]">
              {saAdmin?.accountType === 'EMPLOYEE' ? saAdmin.role : 'Super Admin'}
            </div>
          </div>
        </Link>
        <button type="button" onClick={() => setMobileOpen(false)} className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:bg-white/10">
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {NAV_SECTIONS.map((sec) => {
          const isEmp = saAdmin?.accountType === 'EMPLOYEE';
          const visibleGroups = sec.groups
            .map((g) => {
              if (!hasSaUiPerm(saAdmin, g.feature, 'view')) return null;
              if (!g.children) return g;
              const visibleChildren = g.children.filter((c) => {
                if (!isEmp) return true;
                if (c.multiPortalOnly && (saAdmin?.assignedPortals?.length || 0) <= 1) return false;
                if (c.portalKey && !hasPortalUiAccess(saAdmin, c.portalKey)) return false;
                return true;
              });
              if (visibleChildren.length === 0) return null;
              return { ...g, visibleChildren };
            })
            .filter(Boolean);
          if (visibleGroups.length === 0) return null;
          return (
            <div key={sec.id} className="space-y-1">
              <div className="px-2.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                {sec.sectionTitle}
              </div>
              {visibleGroups.map((g) => {
                const Icon = g.icon;
                if (g.to) {
                  return (
                    <NavLink
                      key={g.id}
                      to={g.to}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${
                          isActive ? 'bg-[#12B8A6] text-[#101827] font-bold shadow-sm' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                        }`
                      }
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{g.label}</span>
                    </NavLink>
                  );
                }

                const isOpen = Boolean(expanded[g.id]);
                const childList = g.visibleChildren || g.children || [];
                const hasActiveChild = childList.some((c) => pathname === c.to || pathname.startsWith(`${c.to}/`));

                return (
                  <div key={g.id} className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => setExpanded((prev) => ({ ...prev, [g.id]: !prev[g.id] }))}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
                        hasActiveChild ? 'bg-[#17243A] text-white border border-white/10' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${hasActiveChild ? 'text-[#12B8A6]' : ''}`} />
                        <span className="truncate">{g.label}</span>
                      </span>
                      {isOpen ? <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-400" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />}
                    </button>

                    {isOpen && (
                      <div className="space-y-0.5 pl-4 border-l border-white/10 ml-3.5 my-1">
                        {childList.map((c) => {
                          const CIcon = c.icon;
                          return (
                            <NavLink
                              key={c.to}
                              to={c.to}
                              className={({ isActive }) =>
                                `flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition ${
                                  isActive
                                    ? 'bg-[#12B8A6] text-[#101827] font-bold shadow-sm'
                                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                                }`
                              }
                            >
                              <CIcon className="w-3 h-3 shrink-0" />
                              <span className="truncate">{c.label}</span>
                            </NavLink>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-2 shrink-0">
        {saAdmin && (
          <div className="px-3 py-2 rounded-xl bg-[#17243A] border border-white/10">
            <div className="text-xs font-bold text-white truncate">{saAdmin.fullName}</div>
            <div className="text-[10px] font-mono text-[#D6B46A] truncate">{saAdmin.uid} • {saAdmin.email}</div>
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="w-full py-2 rounded-xl border border-white/15 hover:bg-rose-500/20 hover:text-rose-200 hover:border-rose-400/30 text-xs font-bold text-slate-300 flex items-center justify-center gap-1.5 transition"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#101827] flex">
      <aside className="hidden lg:block w-68 shrink-0 sticky top-0 h-screen w-[270px]">
        {SidebarInner}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{SidebarInner}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="min-h-16 bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-[#101827]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B]">
                <Link to="/super-admin/dashboard" className="hover:text-[#101827]">Super Admin</Link>
                {breadcrumb.map((b, i) => (
                  <React.Fragment key={i}>
                    <span>/</span>
                    <span className={i === breadcrumb.length - 1 ? 'text-[#0F766E] font-bold' : ''}>{b}</span>
                  </React.Fragment>
                ))}
              </div>
              <h1 className="text-base sm:text-lg font-extrabold text-[#101827] truncate">{title}</h1>
              {subtitle && <p className="text-xs text-[#64748B] truncate">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {actions}
            <Link to="/super-admin/notifications" className="p-2 rounded-xl border border-slate-200 text-[#475569] hover:bg-slate-50" title="Notifications">
              <Bell className="w-4 h-4 text-[#101827]" />
            </Link>
            <Link to="/" className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-[#475569] hover:bg-slate-50 inline-flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5 text-[#12B8A6]" /> Public Site
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
