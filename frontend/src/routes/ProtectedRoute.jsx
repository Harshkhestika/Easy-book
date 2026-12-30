import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export function ProtectedRoute({ allowedTypes, requiredAnyPermissions, children }) {
  const { user, authReady } = useAuth();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center text-sm font-medium text-slate-500">
        Verifying BillMaster session...
      </div>
    );
  }

  if (!user) {
    const loginTarget = allowedTypes?.includes('OWNER') && !allowedTypes?.includes('EMPLOYEE')
      ? '/owner/login'
      : '/login';
    return <Navigate to={loginTarget} state={{ from: location }} replace />;
  }

  if (allowedTypes && !allowedTypes.includes(user.userType)) {
    const home = user.userType === 'OWNER' ? '/owner/dashboard' : '/employee/dashboard';
    return <Navigate to={home} replace />;
  }

  if (user.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }

  if (requiredAnyPermissions?.length && user.userType !== 'OWNER') {
    const perms = user.permissions || [];
    const ok = requiredAnyPermissions.some((p) => perms.includes(p));
    if (!ok) {
      const home = user.assignedBranch?.branchType === 'WAREHOUSE' ? '/warehouse/dashboard' : '/employee/dashboard';
      return <Navigate to={home} replace />;
    }
  }

  return children;
}
