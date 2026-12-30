import React, { useEffect, useMemo, useState } from 'react';
import PortalAdSlot from '../components/PortalAdSlot.jsx';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowDownToLine, BarChart3, Bell, Boxes, CalendarCheck, CalendarDays, ClipboardCheck,
  ClipboardList, Factory, FileSpreadsheet, FileText, History, Layers, LayoutDashboard, Menu, Moon, Package,
  PlaneTakeoff, Receipt, Send, Settings, ShoppingBag, Sun, Truck, User, Users, Wallet, Warehouse, Wrench
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { api } from '../services/api.js';
import { disconnectSocket, getSocket } from '../services/socket.js';
import Sidebar from '../components/sidebar/Sidebar.jsx';
import MobileSidebarDrawer from '../components/sidebar/MobileSidebarDrawer.jsx';
import { useSidebarCollapse } from '../components/sidebar/useSidebarCollapse.js';
import AppTopbar from '../components/ui/AppTopbar.jsx';

function buildWarehouseCategories(unreadCount, company) {
  return [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      items: [
        { to: '/warehouse/dashboard', label: 'Warehouse Overview', icon: LayoutDashboard }
      ]
    },
    {
      id: 'inventory',
      label: 'Products & Inventory',
      icon: Package,
      items: [
        { to: '/warehouse/inventory', label: 'Warehouse Inventory', icon: Package },
        { to: '/warehouse/stock-inward', label: 'Stock Inward', icon: ArrowDownToLine },
        { to: '/warehouse/products', label: 'Product Management', icon: ShoppingBag },
        { to: '/warehouse/movements', label: 'Stock Movement History', icon: History }
      ]
    },
    {
      id: 'dispatch',
      label: 'Requests & Dispatch',
      icon: Send,
      items: [
        { to: '/warehouse/requests', label: 'Branch Stock Requests', icon: ClipboardList },
        { to: '/warehouse/dispatches', label: 'Dispatch Management', icon: Send },
        { to: '/warehouse/in-transit', label: 'Goods in Transit', icon: Truck },
        { to: '/warehouse/receipts', label: 'Delivery Receipts', icon: ClipboardCheck },
        { to: '/warehouse/discrepancies', label: 'Shortage & Damage Reports', icon: AlertTriangle }
      ]
    },
    ...(company?.manufacturingEnabled
      ? [
          {
            id: 'manufacturing',
            label: 'Manufacturing',
            icon: Factory,
            items: [
              { to: '/owner/manufacturing/dashboard', label: 'Manufacturing Dashboard', icon: Factory, anyOf: ['manufacturing.view_raw_materials', 'manufacturing.view_costs', 'manufacturing.view_profit'] },
              { to: '/owner/manufacturing/raw-materials', label: 'Raw Materials & Stock', icon: Boxes, anyOf: ['manufacturing.view_raw_materials', 'manufacturing.manage_raw_stock', 'inventory.view'] },
              { to: '/owner/manufacturing/boms', label: 'Bill of Materials (BOM)', icon: Layers, anyOf: ['manufacturing.bom_create', 'manufacturing.bom_edit', 'manufacturing.order_create'] },
              { to: '/owner/manufacturing/orders', label: 'Production Orders', icon: Wrench, anyOf: ['manufacturing.order_create', 'manufacturing.consume_materials', 'manufacturing.complete_production'] },
              { to: '/owner/manufacturing/reports', label: 'Manufacturing Reports', icon: BarChart3, anyOf: ['manufacturing.view_costs', 'manufacturing.view_profit', 'manufacturing.export'] }
            ]
          }
        ]
      : []),
    {
      id: 'suppliers',
      label: 'Purchases & Suppliers',
      icon: Truck,
      items: [
        { to: '/warehouse/suppliers', label: 'Suppliers Directory', icon: Truck, anyOf: ['supplier.view', 'stock.inward', 'purchase.create'] },
        { to: '/warehouse/supplier-history', label: 'Supplier History', icon: History, anyOf: ['supplier.history', 'supplier.view', 'warehouse.view'] }
      ]
    },
    {
      id: 'sales',
      label: 'Sales & Billing',
      icon: Receipt,
      items: [
        { to: '/warehouse/sales', label: 'Warehouse Direct Sales', icon: ShoppingBag },
        { to: '/warehouse/sales-history', label: 'Warehouse Sales History', icon: History }
      ]
    },
    {
      id: 'expenses',
      label: 'Expenses',
      icon: Wallet,
      items: [
        { to: '/warehouse/expenses', label: 'Warehouse Expenses', icon: Wallet, anyOf: ['expenses.view', 'expenses.create'] }
      ]
    },
    {
      id: 'staff',
      label: 'Staff & Profile',
      icon: Users,
      items: [
        { to: '/warehouse/team', label: 'Manage Warehouse Staff', icon: Users, anyOf: ['staff.view', 'staff.create', 'staff.edit'] },
        { to: '/warehouse/staff', label: 'My Profile', icon: User }
      ]
    },
    {
      id: 'hr',
      label: 'HR & Payroll',
      icon: CalendarCheck,
      items: [
        { to: '/warehouse/hr-dashboard', label: 'HR Dashboard', icon: LayoutDashboard, anyOf: ['attendance.view_own', 'attendance.view_branch', 'leave.view_own'] },
        { to: '/warehouse/hr-attendance', label: 'Attendance Management', icon: CalendarCheck, anyOf: ['attendance.view_own', 'attendance.mark', 'attendance.view_branch'] },
        { to: '/warehouse/hr-attendance-approvals', label: 'Attendance Approvals', icon: ClipboardCheck, anyOf: ['attendance.approve', 'attendance.reject', 'attendance.correct'] },
        { to: '/warehouse/hr-leaves', label: 'Leave Management', icon: PlaneTakeoff, anyOf: ['leave.apply', 'leave.view_own', 'leave.view_branch', 'leave.approve'] },
        { to: '/warehouse/hr-holidays', label: 'Holidays & Weekly Offs', icon: CalendarDays, anyOf: ['attendance.view_own', 'hr.manage_holidays', 'hr.manage_weekly_offs'] },
        { to: '/warehouse/hr-salaries', label: 'Salary Management', icon: Wallet, anyOf: ['salary.view_own', 'salary.view_employees', 'salary.create', 'salary.edit'] },
        { to: '/warehouse/hr-payroll', label: 'Payroll Processing', icon: FileSpreadsheet, anyOf: ['payroll.generate', 'payroll.review', 'salary.record_payment'] },
        { to: '/warehouse/hr-salary-slips', label: 'Salary Slips', icon: FileText, anyOf: ['salary.view_own', 'salary.view_employees'] },
        { to: '/warehouse/hr-reports', label: 'Salary & HR Reports', icon: BarChart3, anyOf: ['attendance.view_branch', 'attendance.export', 'salary.reports'] }
      ]
    },
    {
      id: 'reports',
      label: 'Reports & Settings',
      icon: BarChart3,
      items: [
        { to: '/warehouse/reports', label: 'Reports', icon: BarChart3 },
        { to: '/warehouse/notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
        { to: '/warehouse/settings', label: 'Settings', icon: Settings }
      ]
    }
  ];
}

export default function WarehouseLayout({ children, searchQuery = '', onSearchChange }) {
  const navigate = useNavigate();
  const { user, company, logout } = useAuth();
  const { darkMode, setDarkMode } = useTheme();
  const [collapsed, toggleCollapsed] = useSidebarCollapse('eb_warehouse_sidebar_collapsed');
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
      socket.on('warehouse:request_updated', refreshBadge);
      socket.on('warehouse:receipt_confirmed', refreshBadge);
      socket.on('warehouse:discrepancy_updated', refreshBadge);
    }
    return () => {
      active = false;
      if (socket) {
        socket.off('notification:updated', refreshBadge);
        socket.off('warehouse:request_updated', refreshBadge);
        socket.off('warehouse:receipt_confirmed', refreshBadge);
        socket.off('warehouse:discrepancy_updated', refreshBadge);
      }
    };
  }, []);

  const handleLogout = async () => {
    disconnectSocket();
    await logout();
    navigate(user?.userType === 'OWNER' ? '/owner/login' : '/login');
  };

  const branch = user?.assignedBranch;
  const subtitle = `${branch?.warehouseCode || branch?.branchCode || 'WAREHOUSE'} · ${user?.uid || ''}`;
  const categories = useMemo(() => buildWarehouseCategories(unreadCount, company), [unreadCount, company?.manufacturingEnabled]);

  const ownerFooter = user?.userType === 'OWNER' ? (
    <Link
      to="/owner/dashboard"
      title={collapsed ? 'Back to Owner Hub' : undefined}
      className={`w-full flex items-center ${collapsed ? 'justify-center px-2' : 'gap-2.5 px-3'} py-2 rounded-xl text-[12px] font-semibold text-[#12B8A6] bg-[#12B8A6]/10 border border-[#12B8A6]/25 hover:bg-[#12B8A6]/20 transition-colors`}
    >
      <LayoutDashboard className="w-4 h-4 shrink-0" />
      {!collapsed && <span>Back to Owner Hub</span>}
    </Link>
  ) : null;

  return (
    <div className="h-screen overflow-hidden flex bg-[#F7F8FA] dark:bg-slate-950 text-[#101827] dark:text-slate-100">
      <aside className={`${collapsed ? 'w-[72px]' : 'w-[258px]'} hidden md:block transition-all duration-200 shrink-0 h-full`}>
        <Sidebar
          categories={categories}
          user={user}
          company={company}
          subtitle={subtitle}
          collapsed={collapsed}
          onToggleCollapse={toggleCollapsed}
          onLogout={handleLogout}
          footerSlot={ownerFooter}
        />
      </aside>

      <MobileSidebarDrawer open={mobileOpen} onClose={() => setMobileOpen(false)}>
        <Sidebar
          categories={categories}
          user={user}
          company={company}
          subtitle={subtitle}
          collapsed={false}
          onCloseMobile={() => setMobileOpen(false)}
          onNavigate={() => setMobileOpen(false)}
          onLogout={handleLogout}
          footerSlot={ownerFooter}
        />
      </MobileSidebarDrawer>

      <div className="flex-1 flex flex-col min-w-0">
        <AppTopbar
          user={user}
          onOpenMobileMenu={() => setMobileOpen(true)}
          locationBadge={{
            type: 'WAREHOUSE',
            code: branch?.warehouseCode || (user?.userType === 'OWNER' ? 'ALL WAREHOUSES' : 'WAREHOUSE'),
            name: branch?.name
          }}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          searchPlaceholder="Search warehouse records..."
          notificationsPath="/warehouse/notifications"
          profilePath="/warehouse/profile"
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
