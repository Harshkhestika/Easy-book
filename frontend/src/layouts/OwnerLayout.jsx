import React, { useEffect, useMemo, useState } from 'react';
import PortalAdSlot from '../components/PortalAdSlot.jsx';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity, AlertTriangle, ArrowDownToLine, ArrowLeftRight, BarChart3, Bell, Boxes, Building2,
  Calendar, CalendarCheck, CalendarDays, ClipboardCheck, ClipboardList, CreditCard, Factory, FileSpreadsheet,
  FileText, History, KeyRound, Layers, LayoutDashboard, Menu, Moon, Package, PlaneTakeoff, PlusCircle,
  Receipt, Search, Send, Settings, ShieldCheck, ShoppingBag, ShoppingCart, Sun, Truck,
  UserCheck, UserCog, Users, Wallet, Warehouse, Wrench
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { api } from '../services/api.js';
import { disconnectSocket, getSocket } from '../services/socket.js';
import Sidebar from '../components/sidebar/Sidebar.jsx';
import MobileSidebarDrawer from '../components/sidebar/MobileSidebarDrawer.jsx';
import { useSidebarCollapse } from '../components/sidebar/useSidebarCollapse.js';
import AppTopbar from '../components/ui/AppTopbar.jsx';

function buildOwnerCategories(unreadCount, company) {
  return [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      items: [
        { to: '/owner/dashboard', label: 'Overview', icon: LayoutDashboard }
      ]
    },
    {
      id: 'company',
      label: 'Company & Branch Management',
      icon: Building2,
      items: [
        { to: '/owner/branches', label: 'Branch Management', icon: Building2, matchPaths: ['/owner/branches'] }
      ]
    },
    {
      id: 'staff',
      label: 'Staff & Access Management',
      icon: Users,
      items: [
        { to: '/owner/employees', label: 'All Staff', icon: Users },
        { to: '/owner/staff', label: 'Staff & Accountant', icon: UserCog },
        { to: '/owner/roles', label: 'Roles & Permissions', icon: ShieldCheck },
        { to: '/owner/pending-registrations', label: 'Pending Registrations', icon: UserCheck },
        { to: '/owner/activity', label: 'Employee Activity', icon: Activity }
      ]
    },
    {
      id: 'hr',
      label: 'HR & Payroll',
      icon: CalendarCheck,
      items: [
        { to: '/owner/hr/dashboard', label: 'HR Dashboard', icon: LayoutDashboard },
        { to: '/owner/hr/staff', label: 'Staff Directory', icon: Users },
        { to: '/owner/hr/attendance', label: 'Attendance Management', icon: CalendarCheck },
        { to: '/owner/hr/attendance-approvals', label: 'Attendance Approvals', icon: ClipboardCheck },
        { to: '/owner/hr/leaves', label: 'Leave Management', icon: PlaneTakeoff },
        { to: '/owner/hr/holidays', label: 'Holidays & Weekly Offs', icon: CalendarDays },
        { to: '/owner/hr/salaries', label: 'Salary Management', icon: Wallet },
        { to: '/owner/hr/payroll', label: 'Payroll Processing', icon: FileSpreadsheet },
        { to: '/owner/hr/salary-slips', label: 'Salary Slips', icon: FileText },
        { to: '/owner/hr/reports', label: 'Salary Reports', icon: BarChart3 },
        { to: '/owner/hr/settings', label: 'HR Settings', icon: Settings }
      ]
    },
    {
      id: 'inventory',
      label: 'Products & Inventory',
      icon: Package,
      items: [
        { to: '/owner/products', label: 'All Products', icon: ShoppingBag },
        { to: '/owner/inventory', label: 'Inventory Management', icon: Package },
        { to: '/owner/transfers', label: 'Stock Transfers', icon: ArrowLeftRight }
      ]
    },
    {
      id: 'warehouse',
      label: 'Warehouse Management',
      icon: Warehouse,
      items: [
        { to: '/owner/warehouses', label: 'All Warehouses', icon: Warehouse },
        { to: '/warehouse/dashboard', label: 'Warehouse Overview', icon: LayoutDashboard },
        { to: '/warehouse/inventory', label: 'Warehouse Inventory', icon: Package },
        { to: '/warehouse/stock-inward', label: 'Stock Inward', icon: ArrowDownToLine },
        { to: '/warehouse/requests', label: 'Stock Requests', icon: ClipboardList },
        { to: '/warehouse/dispatches', label: 'Dispatch Management', icon: Send },
        { to: '/warehouse/in-transit', label: 'In-Transit Stock', icon: Truck },
        { to: '/warehouse/receipts', label: 'Stock Receipts', icon: ClipboardCheck },
        { to: '/warehouse/discrepancies', label: 'Stock Discrepancies', icon: AlertTriangle },
        { to: '/warehouse/sales', label: 'Warehouse Direct Sales', icon: ShoppingBag }
      ]
    },
    ...(company?.manufacturingEnabled
      ? [
          {
            id: 'manufacturing',
            label: 'Manufacturing',
            icon: Factory,
            items: [
              { to: '/owner/manufacturing/dashboard', label: 'Manufacturing Dashboard', icon: Factory },
              { to: '/owner/manufacturing/raw-materials', label: 'Raw Materials & Stock', icon: Boxes },
              { to: '/owner/manufacturing/boms', label: 'Bill of Materials (BOM)', icon: Layers },
              { to: '/owner/manufacturing/orders', label: 'Production Orders', icon: Wrench },
              { to: '/owner/manufacturing/reports', label: 'Production & Profit Reports', icon: BarChart3 }
            ]
          }
        ]
      : []),
    {
      id: 'sales',
      label: 'Sales & Billing',
      icon: Receipt,
      items: [
        { to: '/owner/billing', label: 'Create New Bill', icon: PlusCircle },
        { to: '/owner/sales', label: 'Sales History & Invoices', icon: Receipt }
      ]
    },
    {
      id: 'purchases',
      label: 'Purchases & Suppliers',
      icon: ShoppingCart,
      items: [
        { to: '/owner/suppliers', label: 'All Suppliers', icon: Truck },
        { to: '/owner/purchases', label: 'Purchase Management', icon: ShoppingCart },
        { to: '/owner/supplier-history', label: 'Supplier History', icon: History }
      ]
    },
    {
      id: 'expenses',
      label: 'Expenses',
      icon: Wallet,
      items: [
        { to: '/owner/expenses', label: 'All Expenses', icon: Wallet }
      ]
    },
    {
      id: 'accounting',
      label: 'Accounting & Payments',
      icon: CreditCard,
      items: [
        { to: '/owner/pending-payments', label: 'Pending Payments', icon: CreditCard },
        { to: '/owner/gst', label: 'GST & Tax Ledgers', icon: FileSpreadsheet }
      ]
    },
    {
      id: 'reports',
      label: 'Reports & Analytics',
      icon: BarChart3,
      items: [
        { to: '/owner/analytics', label: 'Analytics & Reports', icon: BarChart3 }
      ]
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: Settings,
      items: [
        { to: '/owner/settings', label: 'Company & Thermal Settings', icon: Settings },
        { to: '/owner/notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
        { to: '/change-password', label: 'Change Password', icon: KeyRound }
      ]
    }
  ];
}

export default function OwnerLayout({ children, searchQuery = '', onSearchChange, dateRange = 'THIS_MONTH', onDateRangeChange }) {
  const navigate = useNavigate();
  const { user, company, logout } = useAuth();
  const { darkMode, setDarkMode } = useTheme();
  const [collapsed, toggleCollapsed] = useSidebarCollapse('eb_owner_sidebar_collapsed');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;
    const refreshBadge = () => {
      api.get('/monitoring/notifications')
        .then((res) => { if (active) setUnreadCount(res.data.unreadCount || 0); })
        .catch(() => {});
    };
    refreshBadge();
    const socket = getSocket();
    if (socket) {
      socket.on('notification:updated', refreshBadge);
      socket.on('transfer:updated', refreshBadge);
      socket.on('staff:request', refreshBadge);
    }
    return () => {
      active = false;
      if (socket) {
        socket.off('notification:updated', refreshBadge);
        socket.off('transfer:updated', refreshBadge);
        socket.off('staff:request', refreshBadge);
      }
    };
  }, []);

  const handleLogout = async () => {
    disconnectSocket();
    await logout();
    navigate('/owner/login');
  };

  const categories = useMemo(() => buildOwnerCategories(unreadCount, company), [unreadCount, company?.manufacturingEnabled]);

  return (
    <div className="h-screen overflow-hidden flex bg-[#F7F8FA] dark:bg-slate-950 text-[#101827] dark:text-slate-100">
      {/* Desktop & Tablet Sidebar */}
      <aside className={`${collapsed ? 'w-[72px]' : 'w-[260px]'} hidden md:block transition-all duration-200 shrink-0 h-full`}>
        <Sidebar
          categories={categories}
          user={user}
          company={company}
          subtitle={company?.companyCode}
          collapsed={collapsed}
          onToggleCollapse={toggleCollapsed}
          onLogout={handleLogout}
        />
      </aside>

      {/* Mobile Drawer */}
      <MobileSidebarDrawer open={mobileOpen} onClose={() => setMobileOpen(false)}>
        <Sidebar
          categories={categories}
          user={user}
          company={company}
          subtitle={company?.companyCode}
          collapsed={false}
          onCloseMobile={() => setMobileOpen(false)}
          onNavigate={() => setMobileOpen(false)}
          onLogout={handleLogout}
        />
      </MobileSidebarDrawer>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <AppTopbar
          user={user}
          onOpenMobileMenu={() => setMobileOpen(true)}
          locationBadge={company?.companyCode ? { type: 'COMPANY', code: company.companyCode, name: company.name } : null}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          searchPlaceholder="Global search (branches, UID)..."
          dateRange={dateRange}
          onDateRangeChange={onDateRangeChange}
          notificationsPath="/owner/notifications"
          profilePath="/owner/settings"
          settingsPath="/owner/settings"
          unreadCount={unreadCount}
          onLogout={handleLogout}
        />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <PortalAdSlot portalKey="WAREHOUSE_ERP" placement="DASHBOARD" className="mb-4" />
          {children}
        </main>
      </div>
    </div>
  );
}
