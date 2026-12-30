import React, { useEffect, useMemo, useState } from 'react';
import PortalAdSlot from '../components/PortalAdSlot.jsx';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  Calculator,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileBarChart,
  FileSpreadsheet,
  FolderLock,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Plus,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X
} from 'lucide-react';
import { useProAuth } from '../context/ProAuthContext.jsx';
import { getProLogoUrl, proApi } from '../services/proApi.js';

const SIDEBAR_GROUPS = [
  {
    group: 'Overview',
    items: [
      { to: '/professional/dashboard', label: 'Dashboard', icon: LayoutDashboard }
    ]
  },
  {
    group: 'Clients',
    items: [
      { to: '/professional/clients', label: 'All Clients', icon: Building2, perm: 'pro.client.view' },
      { to: '/professional/clients/new', label: 'Add Client', icon: Plus, perm: 'pro.client.create' }
    ]
  },
  {
    group: 'Audit & Assurance',
    items: [
      { to: '/professional/audits', label: 'Audit Engagements', icon: ClipboardCheck, perm: 'pro.audit.view' },
      { to: '/professional/templates', label: 'Audit Templates', icon: FileSpreadsheet, perm: 'pro.audit.manage' }
    ]
  },
  {
    group: 'Financial Management',
    items: [
      { to: '/professional/finance', label: 'Financial Statements & Recon', icon: Calculator, perm: 'pro.finance.view' }
    ]
  },
  {
    group: 'Tax & Compliance',
    items: [
      { to: '/professional/compliance', label: 'GST, TDS & Deadlines', icon: CalendarClock, perm: 'pro.tax.manage' }
    ]
  },
  {
    group: 'Documents',
    items: [
      { to: '/professional/documents', label: 'Document Vault & Requests', icon: FolderLock, perm: 'pro.doc.view' }
    ]
  },
  {
    group: 'Team',
    items: [
      { to: '/professional/employees', label: 'Employees', icon: Users, perm: 'pro.employee.manage' },
      { to: '/professional/roles', label: 'Roles & Permissions', icon: ShieldCheck, ownerOrPerm: 'pro.access.manage' },
      { to: '/professional/activity', label: 'Activity Logs', icon: Activity, perm: 'pro.activity.view' }
    ]
  },
  {
    group: 'Reports',
    items: [
      { to: '/professional/reports', label: 'Client Reports', icon: FileBarChart, perm: 'pro.report.prepare' }
    ]
  },
  {
    group: 'Business',
    items: [
      { to: '/professional/fees', label: 'Pro Fee Billing', icon: Receipt, perm: 'pro.fees.manage' }
    ]
  },
  {
    group: 'Settings',
    items: [
      { to: '/professional/notifications', label: 'Notifications', icon: Bell },
      { to: '/professional/settings', label: 'Firm & Security Settings', icon: Settings }
    ]
  }
];

export default function ProfessionalLayout({ title, subtitle, actions, children }) {
  const { proUser, workspace, logoutPro, hasProPerm } = useProAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchRes, setSearchRes] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    proApi.get('/notifications?unreadOnly=true')
      .then((r) => setUnreadCount(r.data.unreadCount || 0))
      .catch(() => {});
  }, [location.pathname]);

  useEffect(() => {
    const q = searchQ.trim();
    if (q.length < 2) {
      setSearchRes(null);
      return;
    }
    const timer = setTimeout(() => {
      proApi.get(`/search?q=${encodeURIComponent(q)}`).then((r) => setSearchRes(r.data)).catch(() => {});
    }, 260);
    return () => clearTimeout(timer);
  }, [searchQ]);

  const visibleGroups = useMemo(() => {
    return SIDEBAR_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((item) => {
        if (item.ownerOrPerm) return proUser?.isOwner || hasProPerm(item.ownerOrPerm);
        if (item.perm) return hasProPerm(item.perm);
        return true;
      })
    })).filter((g) => g.items.length > 0);
  }, [proUser, hasProPerm]);

  const handleLogout = async () => {
    await logoutPro(false);
    navigate('/professional/login', { replace: true });
  };

  const logoSrc = workspace?.hasLogo ? getProLogoUrl(workspace.id) : null;

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#101827] text-slate-200 select-none">
      {/* Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
        <Link to="/professional/dashboard" className="flex items-center gap-2.5 min-w-0">
          {logoSrc ? (
            <img src={logoSrc} alt={workspace?.firmName} className="w-8 h-8 rounded-lg object-cover bg-white shrink-0" />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-[#12B8A6] text-[#101827] font-extrabold flex items-center justify-center text-xs shrink-0">
              BM
            </div>
          )}
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-white truncate">{workspace?.firmName || 'BillMaster Pro'}</div>
              <div className="text-[10px] text-[#D6B46A] font-mono truncate">{workspace?.workspaceCode}</div>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Scrollable Menu Groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-4">
        {visibleGroups.map((g) => (
          <div key={g.group}>
            {!collapsed && (
              <div className="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {g.group}
              </div>
            )}
            <div className="space-y-0.5">
              {g.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/professional/dashboard' || item.to === '/professional/clients'}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold transition ${
                        isActive
                          ? 'bg-[#12B8A6] text-[#101827] font-bold shadow-sm'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom User & Isolation Indicator */}
      <div className="p-3 border-t border-white/10 space-y-2 shrink-0">
        {!collapsed && (
          <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
            <div className="flex items-center justify-between gap-1.5">
              <div className="text-xs font-bold text-white truncate">{proUser?.fullName}</div>
              {proUser?.employeeId && (
                <span className="px-1.5 py-0.5 rounded bg-white/10 text-[#D6B46A] font-mono text-[9px] font-bold shrink-0">
                  {proUser.employeeId}
                </span>
              )}
            </div>
            <div className="text-[10px] text-[#12B8A6] font-semibold truncate">{proUser?.roleName}</div>
            <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
              <Lock className="w-3 h-3" /> Pro Portal ({workspace?.credentialStatus || 'UNVERIFIED'})
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-300 hover:text-rose-200 text-xs font-semibold transition"
        >
          <LogOut className="w-4 h-4" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#101827] flex">
      {/* Desktop Sidebar */}
      <aside className={`hidden lg:block sticky top-0 h-screen shrink-0 transition-all duration-200 ${collapsed ? 'w-[70px]' : 'w-64'}`}>
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-[85vw] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 text-slate-300 hover:text-white z-20"
            >
              <X className="w-5 h-5" />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#101827] hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-[#101827] truncate">{title || 'Workspace'}</h1>
              {subtitle && <p className="text-xs text-[#64748B] truncate">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Global Workspace Search */}
            <div className="relative hidden md:block w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search clients, docs, queries, reports..."
                className="w-full h-9 pl-9 pr-3 rounded-xl bg-[#F7F8FA] border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#12B8A6]"
              />
              {searchRes && (
                <div className="absolute right-0 mt-1.5 w-96 bg-white rounded-2xl border border-slate-200 shadow-xl p-3 z-50 max-h-96 overflow-y-auto text-xs space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#64748B]">
                    <span>Search Results</span>
                    <button type="button" onClick={() => setSearchQ('')} className="text-slate-400 hover:text-slate-700">Close</button>
                  </div>
                  {searchRes.clients?.map((c) => (
                    <Link
                      key={c.id}
                      to={`/professional/clients/${c.id}`}
                      onClick={() => setSearchQ('')}
                      className="block p-2 rounded-lg hover:bg-[#F7F8FA]"
                    >
                      <div className="font-bold text-[#101827]">{c.companyName}</div>
                      <div className="text-[10px] text-[#64748B]">Client • {c.clientCode}</div>
                    </Link>
                  ))}
                  {searchRes.documents?.map((d) => (
                    <Link
                      key={d.id}
                      to={`/professional/clients/${d.clientId}`}
                      onClick={() => setSearchQ('')}
                      className="block p-2 rounded-lg hover:bg-[#F7F8FA]"
                    >
                      <div className="font-bold text-[#101827]">{d.title}</div>
                      <div className="text-[10px] text-[#64748B]">Document • {d.originalName}</div>
                    </Link>
                  ))}
                  {searchRes.reports?.map((r) => (
                    <Link
                      key={r.id}
                      to={`/professional/clients/${r.clientId}`}
                      onClick={() => setSearchQ('')}
                      className="block p-2 rounded-lg hover:bg-[#F7F8FA]"
                    >
                      <div className="font-bold text-[#101827]">{r.title}</div>
                      <div className="text-[10px] text-[#64748B]">Report • {r.reportNo} ({r.status})</div>
                    </Link>
                  ))}
                  {!searchRes.clients?.length && !searchRes.documents?.length && !searchRes.reports?.length && (
                    <div className="py-4 text-center text-slate-400">No permitted matches found.</div>
                  )}
                </div>
              )}
            </div>

            {actions}

            <Link
              to="/professional/notifications"
              className="relative p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-[#17243A]"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#12B8A6] text-[#101827] text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          <PortalAdSlot portalKey="CA_AUDIT" placement="DASHBOARD" className="mb-4" />
          {children}
        </main>
      </div>
    </div>
  );
}
