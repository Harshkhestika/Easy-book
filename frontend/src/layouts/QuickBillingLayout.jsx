import React, { useEffect, useState } from 'react';
import PortalAdSlot from '../components/PortalAdSlot.jsx';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  FilePlus2,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShoppingCart,
  Users,
  X
} from 'lucide-react';
import { useQuickBilling } from '../context/QuickBillingContext.jsx';

const TOP_ITEMS = [
  { to: '/quick-billing/dashboard', label: 'Dashboard', icon: LayoutDashboard }
];

const SALES_ITEMS = [
  { to: '/quick-billing/bills', label: 'Invoices' },
  { to: '/quick-billing/challans', label: 'Delivery Challans' },
  { to: '/quick-billing/credit-notes', label: 'Credit Notes' }
];

const BOTTOM_ITEMS = [
  { to: '/quick-billing/customers', label: 'Customers', icon: Users },
  { to: '/quick-billing/reports', label: 'Reports', icon: BarChart3 },
  { to: '/quick-billing/business', label: 'Business Profile', icon: Building2 },
  { to: '/quick-billing/settings', label: 'Billing Settings', icon: Settings }
];

export default function QuickBillingLayout({ title, subtitle, actions, children }) {
  const { qbProfile, businesses, activeBusiness, switchBusiness, logoutQb } = useQuickBilling();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isSalesRoute = ['/quick-billing/bills', '/quick-billing/challans', '/quick-billing/credit-notes'].some(
    (p) => pathname.startsWith(p)
  );
  const isPaymentsRoute = pathname.startsWith('/quick-billing/payments');

  const [salesOpen, setSalesOpen] = useState(() => true);
  const [paymentsOpen, setPaymentsOpen] = useState(() => true);

  useEffect(() => {
    if (isSalesRoute) setSalesOpen(true);
    if (isPaymentsRoute) setPaymentsOpen(true);
  }, [isSalesRoute, isPaymentsRoute]);

  const handleSignOut = async () => {
    await logoutQb(false);
    navigate('/quick-billing/auth', { replace: true });
  };

  const SidebarBody = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 text-[#101827]">
      {/* Brand */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-100 shrink-0">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#101827] text-white font-extrabold flex items-center justify-center text-xs border border-[#12B8A6]/40 shadow-sm">
            B<span className="text-[#12B8A6]">M</span>
          </div>
          <div>
            <div className="text-sm font-extrabold tracking-tight text-[#101827] leading-tight">
              Bill<span className="text-[#12B8A6]">Master</span>
            </div>
            <div className="text-[10px] font-bold text-[#64748B] tracking-widest uppercase">Quick Billing Suite</div>
          </div>
        </Link>
        <button type="button" onClick={() => setMobileOpen(false)} className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Business Switcher */}
      <div className="p-3 border-b border-slate-100 space-y-2 shrink-0">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Active Shop / Business</div>
        {businesses.length > 0 ? (
          <div className="relative">
            <select
              value={activeBusiness?.id || ''}
              onChange={(e) => {
                switchBusiness(e.target.value);
                navigate('/quick-billing/dashboard');
              }}
              aria-label="Switch Quick Billing business"
              className="w-full h-9 pl-3 pr-8 rounded-xl border border-slate-200 bg-[#F7F8FA] text-xs font-bold text-[#101827] appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#12B8A6]"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.businessName} ({b.gstStatus})
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#64748B] absolute right-2.5 top-2.5 pointer-events-none" />
          </div>
        ) : (
          <div className="text-xs text-[#64748B] bg-[#F7F8FA] p-2 rounded-lg">No business added yet</div>
        )}
        <Link
          to="/quick-billing/setup"
          onClick={() => setMobileOpen(false)}
          className="w-full py-1.5 px-2.5 rounded-lg border border-dashed border-[#12B8A6]/50 text-[#0F766E] hover:bg-[#12B8A6]/10 text-[11px] font-bold flex items-center justify-center gap-1 transition"
        >
          <Plus className="w-3.5 h-3.5" /> Add Another Business
        </Link>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {TOP_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                  isActive
                    ? 'bg-[#12B8A6] text-[#101827] font-bold shadow-sm'
                    : 'text-[#475569] hover:bg-[#F7F8FA] hover:text-[#101827]'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        {/* Collapsible SALES Category (Invoices, Delivery Challans, Credit Notes — No Subscriptions) */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setSalesOpen((o) => !o)}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition ${
              isSalesRoute ? 'bg-[#101827] text-white' : 'text-[#101827] hover:bg-[#F7F8FA]'
            }`}
          >
            <span className="flex items-center gap-2.5">
              {salesOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              <ShoppingCart className="w-4 h-4 shrink-0" />
              <span>Sales</span>
            </span>
          </button>

          {salesOpen && (
            <div className="mt-1 pl-7 pr-1 space-y-0.5">
              {SALES_ITEMS.map((sub) => (
                <NavLink
                  key={sub.to}
                  to={sub.to}
                  end={sub.to === '/quick-billing/bills'}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `block px-3 py-2 rounded-xl text-xs font-semibold transition ${
                      isActive
                        ? 'bg-[#12B8A6] text-[#101827] font-bold shadow-sm'
                        : 'text-[#475569] hover:bg-[#F7F8FA] hover:text-[#101827]'
                    }`
                  }
                >
                  {sub.label}
                </NavLink>
              ))}
            </div>
          )}
        </div>

        {/* Collapsible PAYMENTS Category (Payments Received + Quick Record '+') */}
        <div className="pt-0.5">
          <button
            type="button"
            onClick={() => setPaymentsOpen((o) => !o)}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition ${
              isPaymentsRoute ? 'bg-[#101827] text-white' : 'text-[#101827] hover:bg-[#F7F8FA]'
            }`}
          >
            <span className="flex items-center gap-2.5">
              {paymentsOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              <CreditCard className="w-4 h-4 shrink-0" />
              <span>Payments</span>
            </span>
          </button>

          {paymentsOpen && (
            <div className="mt-1 pl-7 pr-1 space-y-0.5">
              <div className="flex items-center gap-1">
                <NavLink
                  to="/quick-billing/payments"
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex-1 flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
                      isActive
                        ? 'bg-[#12B8A6] text-[#101827] font-bold shadow-sm'
                        : 'text-[#475569] hover:bg-[#F7F8FA] hover:text-[#101827]'
                    }`
                  }
                >
                  <span>Payments Received</span>
                  <Plus className="w-3.5 h-3.5" />
                </NavLink>
              </div>
            </div>
          )}
        </div>

        <div className="pt-1 border-t border-slate-100 mt-2 space-y-1">
          {BOTTOM_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                    isActive
                      ? 'bg-[#12B8A6] text-[#101827] font-bold shadow-sm'
                      : 'text-[#475569] hover:bg-[#F7F8FA] hover:text-[#101827]'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Footer Profile & Sign Out */}
      <div className="p-3 border-t border-slate-100 space-y-2 shrink-0">
        {qbProfile && (
          <div className="px-3 py-2 rounded-xl bg-[#F7F8FA]">
            <div className="text-xs font-bold text-[#101827] truncate">{qbProfile.fullName}</div>
            <div className="text-[11px] text-[#64748B] truncate">{qbProfile.email}</div>
          </div>
        )}
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center justify-center gap-2 py-2 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-xs font-bold text-[#475569] transition"
        >
          <LogOut className="w-4 h-4" /> Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#101827] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarBody}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-[85vw] h-full z-10">{SidebarBody}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-20">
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
              <h1 className="text-base sm:text-lg font-extrabold text-[#101827] truncate">{title}</h1>
              {subtitle && <p className="text-xs text-[#64748B] truncate hidden sm:block">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {actions}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          <PortalAdSlot portalKey="BILLNITI" placement="DASHBOARD" className="mb-4" />
          {children}
        </main>
      </div>
    </div>
  );
}
