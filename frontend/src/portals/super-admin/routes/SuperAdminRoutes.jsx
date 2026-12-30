import React from 'react';
import { Navigate, Route } from 'react-router-dom';
import { useSuperAdminAuth } from '../context/SuperAdminAuthContext.jsx';
import SuperAdminLoginPage from '../pages/SuperAdminLoginPage.jsx';
import SuperAdminDashboardPage from '../pages/SuperAdminDashboardPage.jsx';
import {
  SuperAdminCategoriesPage,
  SuperAdminHomepagePage,
  SuperAdminModulesPage,
  SuperAdminPortalsPage
} from '../pages/SuperAdminPlatformPages.jsx';
import {
  SuperAdminBusinessesPage,
  SuperAdminDatabasePage,
  SuperAdminPermissionsPage,
  SuperAdminUsersPage
} from '../pages/SuperAdminUsersDbPages.jsx';
import {
  SuperAdminBackupsPage,
  SuperAdminFileManagerPage,
  SuperAdminMonitoringPage,
  SuperAdminProfilePage,
  SuperAdminSettingsPage,
  SuperAdminStoragePage
} from '../pages/SuperAdminFilesOpsPages.jsx';
import SuperAdminPortalDbPage from '../pages/SuperAdminPortalDbPage.jsx';
import SuperAdminReleasesPage from '../pages/SuperAdminReleasesPage.jsx';
import SuperAdminUsersAndDetailPage from '../pages/SuperAdminUsersAndDetailPage.jsx';
import SuperAdminRevenuePage from '../pages/SuperAdminRevenuePage.jsx';
import SuperAdminControlCenterPage from '../pages/SuperAdminControlCenterPage.jsx';
import SuperAdminAdsPage from '../pages/SuperAdminAdsPage.jsx';
import SuperAdminEmployeesPage from '../pages/SuperAdminEmployeesPage.jsx';
import SuperAdminActivityPage from '../pages/SuperAdminActivityPage.jsx';
import SuperAdminStorageProPage from '../pages/SuperAdminStorageProPage.jsx';
import SuperAdminOffersSubPage from '../pages/SuperAdminOffersSubPage.jsx';
import SuperAdminSoftwareInfoPage from '../pages/SuperAdminSoftwareInfoPage.jsx';
import {
  SuperAdminIntegrationsPage,
  SuperAdminNotificationsPage,
  SuperAdminSecurityCenterPage,
  SuperAdminSupportPage
} from '../pages/SuperAdminAdditionalPages.jsx';

export function SuperAdminProtectedRoute({ children }) {
  const { saAdmin, loading } = useSuperAdminAuth();
  if (loading) return null;
  if (!saAdmin) return <Navigate to="/super-admin/login" replace />;
  return children;
}

export function renderSuperAdminRoutes() {
  return (
    <>
      <Route path="/super-admin" element={<Navigate to="/super-admin/dashboard" replace />} />
      <Route path="/super-admin/login" element={<SuperAdminLoginPage />} />
      <Route path="/super-admin/dashboard" element={<SuperAdminProtectedRoute><SuperAdminDashboardPage /></SuperAdminProtectedRoute>} />

      {/* Section 14 Portal-wise V2 Control Center Routes */}
      <Route path="/super-admin/database-portal" element={<Navigate to="/super-admin/database-portal/CA_AUDIT" replace />} />
      <Route path="/super-admin/database-portal/:portalKey" element={<SuperAdminProtectedRoute><SuperAdminPortalDbPage /></SuperAdminProtectedRoute>} />

      <Route path="/super-admin/releases" element={<Navigate to="/super-admin/releases/CA_AUDIT" replace />} />
      <Route path="/super-admin/releases/:portalKey" element={<SuperAdminProtectedRoute><SuperAdminReleasesPage /></SuperAdminProtectedRoute>} />

      <Route path="/super-admin/users-portal" element={<Navigate to="/super-admin/users-portal/CA_AUDIT" replace />} />
      <Route path="/super-admin/users-portal/:portalKey" element={<SuperAdminProtectedRoute><SuperAdminUsersAndDetailPage /></SuperAdminProtectedRoute>} />

      <Route path="/super-admin/revenue" element={<Navigate to="/super-admin/revenue/ALL" replace />} />
      <Route path="/super-admin/revenue/:portalKey" element={<SuperAdminProtectedRoute><SuperAdminRevenuePage /></SuperAdminProtectedRoute>} />

      <Route path="/super-admin/control" element={<Navigate to="/super-admin/control/CA_AUDIT" replace />} />
      <Route path="/super-admin/control/:portalKey" element={<SuperAdminProtectedRoute><SuperAdminControlCenterPage /></SuperAdminProtectedRoute>} />

      <Route path="/super-admin/ads" element={<Navigate to="/super-admin/ads/CA_AUDIT" replace />} />
      <Route path="/super-admin/ads/:portalKey" element={<SuperAdminProtectedRoute><SuperAdminAdsPage /></SuperAdminProtectedRoute>} />

      <Route path="/super-admin/sa-employees" element={<Navigate to="/super-admin/sa-employees/ALL" replace />} />
      <Route path="/super-admin/sa-employees/:portalKey" element={<SuperAdminProtectedRoute><SuperAdminEmployeesPage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/super-employees" element={<Navigate to="/super-admin/sa-employees/ALL" replace />} />
      <Route path="/super-admin/super-employees/:portalKey" element={<SuperAdminProtectedRoute><SuperAdminEmployeesPage /></SuperAdminProtectedRoute>} />

      <Route path="/super-admin/activity" element={<Navigate to="/super-admin/activity/CA_AUDIT" replace />} />
      <Route path="/super-admin/activity/:portalKey" element={<SuperAdminProtectedRoute><SuperAdminActivityPage /></SuperAdminProtectedRoute>} />

      <Route path="/super-admin/storage-governance" element={<Navigate to="/super-admin/storage-governance/ALL" replace />} />
      <Route path="/super-admin/storage-governance/:portalKey" element={<SuperAdminProtectedRoute><SuperAdminStorageProPage /></SuperAdminProtectedRoute>} />

      <Route path="/super-admin/offers" element={<Navigate to="/super-admin/offers/CA_AUDIT" replace />} />
      <Route path="/super-admin/offers/:portalKey" element={<SuperAdminProtectedRoute><SuperAdminOffersSubPage mode="offers" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/subscriptions" element={<SuperAdminProtectedRoute><SuperAdminOffersSubPage mode="subscriptions" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/referrals" element={<SuperAdminProtectedRoute><SuperAdminOffersSubPage mode="referrals" /></SuperAdminProtectedRoute>} />

      <Route path="/super-admin/software-info" element={<Navigate to="/super-admin/software-info/overview" replace />} />
      <Route path="/super-admin/software-info/:section" element={<SuperAdminProtectedRoute><SuperAdminSoftwareInfoPage /></SuperAdminProtectedRoute>} />

      <Route path="/super-admin/notifications" element={<SuperAdminProtectedRoute><SuperAdminNotificationsPage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/support" element={<SuperAdminProtectedRoute><SuperAdminSupportPage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/security-center" element={<SuperAdminProtectedRoute><SuperAdminSecurityCenterPage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/integrations" element={<SuperAdminProtectedRoute><SuperAdminIntegrationsPage /></SuperAdminProtectedRoute>} />

      {/* V1 Foundation Routes Preserved */}
      <Route path="/super-admin/portals" element={<SuperAdminProtectedRoute><SuperAdminPortalsPage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/portals/:portalKey" element={<SuperAdminProtectedRoute><SuperAdminPortalsPage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/modules" element={<SuperAdminProtectedRoute><SuperAdminModulesPage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/categories" element={<SuperAdminProtectedRoute><SuperAdminCategoriesPage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/homepage" element={<SuperAdminProtectedRoute><SuperAdminHomepagePage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/users" element={<SuperAdminProtectedRoute><SuperAdminUsersPage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/businesses" element={<SuperAdminProtectedRoute><SuperAdminBusinessesPage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/employees" element={<SuperAdminProtectedRoute><SuperAdminUsersPage presetSegment="WAREHOUSE_EMPLOYEES" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/permissions" element={<SuperAdminProtectedRoute><SuperAdminPermissionsPage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/files" element={<SuperAdminProtectedRoute><SuperAdminFileManagerPage defaultTab="uploaded" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/documents" element={<SuperAdminProtectedRoute><SuperAdminFileManagerPage defaultTab="docs" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/storage" element={<SuperAdminProtectedRoute><SuperAdminStoragePage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/backups" element={<SuperAdminProtectedRoute><SuperAdminBackupsPage /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/database" element={<SuperAdminProtectedRoute><SuperAdminDatabasePage mode="overview" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/database/records" element={<SuperAdminProtectedRoute><SuperAdminDatabasePage mode="records" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/database/health" element={<SuperAdminProtectedRoute><SuperAdminDatabasePage mode="health" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/logs" element={<SuperAdminProtectedRoute><SuperAdminMonitoringPage mode="logs" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/health" element={<SuperAdminProtectedRoute><SuperAdminMonitoringPage mode="health" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/errors" element={<SuperAdminProtectedRoute><SuperAdminMonitoringPage mode="errors" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/settings" element={<SuperAdminProtectedRoute><SuperAdminSettingsPage section="general" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/branding" element={<SuperAdminProtectedRoute><SuperAdminSettingsPage section="branding" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/registration-settings" element={<SuperAdminProtectedRoute><SuperAdminSettingsPage section="registration" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/security" element={<SuperAdminProtectedRoute><SuperAdminSettingsPage section="security" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/deployment" element={<SuperAdminProtectedRoute><SuperAdminSettingsPage section="deployment" /></SuperAdminProtectedRoute>} />
      <Route path="/super-admin/profile" element={<SuperAdminProtectedRoute><SuperAdminProfilePage /></SuperAdminProtectedRoute>} />
    </>
  );
}
