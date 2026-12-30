import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowDownToLine, ArrowUpFromLine, BarChart2, Bell, Building2,
  CalendarCheck, CalendarDays, ClipboardCheck, FileSpreadsheet, FileText, History, KeyRound,
  LayoutDashboard, Menu, Moon, Package, PackagePlus, PlaneTakeoff, Receipt, ShoppingCart, Sun,
  Truck, User, Users, Wallet
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { api } from '../services/api.js';
import { disconnectSocket, getSocket } from '../services/socket.js';
import Sidebar from '../components/sidebar/Sidebar.jsx';
import MobileSidebarDrawer from '../components/sidebar/MobileSidebarDrawer.jsx';
import { useSidebarCollapse } from '../components/sidebar/useSidebarCollapse.js';
import AppTopbar from '../components/ui/AppTopbar.jsx';

function buildEmployeeCategories(unreadCount) {
  return [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      items: [
        { to: '/employee/dashboard', label: 'Overview', icon: LayoutDashboard, anyOf: null }
      ]
    },
    {
      id: 'staff',
      label: 'Staff Management',
      icon: Users,
      items: [
        { to: '/employee/staff', label: 'Branch Staff', icon: Users, anyOf: ['staff.view', 'staff.create', 'staff.edit'] }
      ]
    },
    {
      id: 'hr',
      label: 'HR & Payroll',
      icon: CalendarCheck,
      items: [
        { to: '/employee/hr-dashboard', label: 'HR Dashboard', icon: LayoutDashboard, anyOf: ['attendance.view_own', 'attendance.view_branch', 'leave.view_own'] },
        { to: '/employee/hr-attendance', label: 'Attendance Management', icon: CalendarCheck, anyOf: ['attendance.view_own', 'attendance.mark', 'attendance.view_branch'] },
        { to: '/employee/hr-attendance-approvals', label: 'Attendance Approvals', icon: ClipboardCheck, anyOf: ['attendance.approve', 'attendance.reject', 'attendance.correct'] },
        { to: '/employee/hr-leaves', label: 'Leave Management', icon: PlaneTakeoff, anyOf: ['leave.apply', 'leave.view_own', 'leave.view_branch', 'leave.approve'] },
        { to: '/employee/hr-holidays', label: 'Holidays & Weekly Offs', icon: CalendarDays, anyOf: ['attendance.view_own', 'hr.manage_holidays', 'hr.manage_weekly_offs'] },
        { to: '/employee/hr-salaries', label: 'Salary Management', icon: Wallet, anyOf: ['salary.view_own', 'salary.view_employees', 'salary.create', 'salary.edit'] },
        { to: '/employee/hr-payroll', label: 'Payroll Processing', icon: FileSpreadsheet, anyOf: ['payroll.generate', 'payroll.review', 'salary.record_payment'] },
        { to: '/employee/hr-salary-slips', label: 'Salary Slips', icon: FileText, anyOf: ['salary.view_own', 'salary.view_employees'] },
        { to: '/employee/hr-reports', label: 'Salary & HR Reports', icon: BarChart2, anyOf: ['attendance.view_branch', 'attendance.export', 'salary.reports'] }
      ]
    },
    {
      id: 'inventory',
      label: 'Inventory & Stock',
      icon: Package,
      items: [
        { to: '/employee/inventory', label: 'Branch Inventory', icon: Package, anyOf: ['inventory.view'] },
        { to: '/employee/low-stock', label: 'Low Stock Alerts', icon: AlertTriangle, anyOf: ['inventory.view'] },
        { to: '/employee/request-stock', label: 'Request Warehouse Stock', icon: PackagePlus, anyOf: ['stock_request.create', 'stock_request.view'] },
        { to: '/employee/receive-stock', label: 'Receive Stock (GRN)', icon: ClipboardCheck, anyOf: ['stock_receipt.confirm'] },
        { to: '/employee/stock-inward', label: 'Stock Inward', icon: ArrowDownToLine, anyOf: ['inventory.manual_adjust_add'] },
        { to: '/employee/stock-outward', label: 'Stock Outward', icon: ArrowUpFromLine, anyOf: ['stock.outward'] }
      ]
    },
    {
      id: 'sales',
      label: 'Sales & Billing',
      icon: Receipt,
      items: [
        { to: '/employee/billing', label: 'Create Sales Bill', icon: Receipt, anyOf: ['billing.create'] },
        { to: '/employee/sales-history', label: 'Sales History', icon: History, anyOf: ['billing.history'] },
        { to: '/employee/customers', label: 'Customers', icon: Users, anyOf: ['customer.view'] }
      ]
    },
    {
      id: 'purchases',
      label: 'Purchases & Suppliers',
      icon: ShoppingCart,
      items: [
        { to: '/employee/purchases', label: 'Purchase Records', icon: ShoppingCart, anyOf: ['purchase.view', 'purchase.create'] },
        { to: '/employee/suppliers', label: 'Suppliers', icon: Truck, anyOf: ['supplier.view'] }
      ]
    },
    {
      id: 'expenses',
      label: 'Expenses',
      icon: Wallet,
      items: [
        { to: '/employee/expenses', label: 'Branch Expenses', icon: Wallet, anyOf: ['expenses.view', 'expenses.create'] }
      ]
    },
    {
      id: 'reports',
      label: 'Reports & Analytics',
      icon: BarChart2,
      items: [
        { to: '/employee/reports', label: 'Branch Reports', icon: BarChart2, anyOf: ['reports.branch'] }
      ]
    },
    {
      id: 'account',
      label: 'Account & Settings',
      icon: User,
      items: [
        { to: '/employee/notifications', label: 'Notifications', icon: Bell, anyOf: null, badge: unreadCount },
        { to: '/employee/profile', label: 'My Profile', icon: User, anyOf: null },
        { to: '/change-password', label: 'Change Password', icon: KeyRound, anyOf: null }
      ]
    }
  ];
}

export default function EmployeeLayout({ children }) {
  const navigate = useNavigate();
  const { user, company, logout } = useAuth();
  const { darkMode, setDarkMode } = useTheme();
  const [collapsed, toggleCollapsed] = useSidebarCollapse('eb_employee_sidebar_collapsed');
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
      socket.on('warehouse:dispatch_created', refreshBadge);
      socket.on('warehouse:request_updated', refreshBadge);
    }
    return () => {
      active = false;
      if (socket) {
        socket.off('notification:updated', refreshBadge);
        socket.off('warehouse:dispatch_created', refreshBadge);
        socket.off('warehouse:request_updated', refreshBadge);
      }
    };
  }, []);

  const handleLogout = async () => {
    disconnectSocket();
    await logout();
    navigate('/login');
  };

  const branch = user?.assignedBranch;
  const categories = useMemo(() => buildEmployeeCategories(unreadCount), [unreadCount]);

  return (
    <div className="h-screen overflow-hidden flex bg-[#F7F8FA] dark:bg-slate-950 text-[#101827] dark:text-slate-100">
      <aside className={`${collapsed ? 'w-[72px]' : 'w-[252px]'} hidden md:block transition-all duration-200 shrink-0 h-full`}>
        <Sidebar
          categories={categories}
          user={user}
          company={company}
          subtitle={user?.uid}
          collapsed={collapsed}
          onToggleCollapse={toggleCollapsed}
          onLogout={handleLogout}
        />
      </aside>

      <MobileSidebarDrawer open={mobileOpen} onClose={() => setMobileOpen(false)}>
        <Sidebar
          categories={categories}
          user={user}
          company={company}
          subtitle={user?.uid}
          collapsed={false}
          onCloseMobile={() => setMobileOpen(false)}
          onNavigate={() => setMobileOpen(false)}
          onLogout={handleLogout}
        />
      </MobileSidebarDrawer>

      <div className="flex-1 flex flex-col min-w-0">
        <AppTopbar
          user={user}
          onOpenMobileMenu={() => setMobileOpen(true)}
          locationBadge={{ type: 'BRANCH', code: branch?.branchCode || 'UNASSIGNED', name: branch?.name }}
          notificationsPath="/employee/notifications"
          profilePath="/employee/profile"
          unreadCount={unreadCount}
          onLogout={handleLogout}
        />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
