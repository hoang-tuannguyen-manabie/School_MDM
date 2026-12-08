import React, { useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  MDM_PROVIDER_TYPES,
  ROLES,
  type MdmProviderType,
} from '@school-mdm/contracts';
import { OnboardingGuide } from './components/OnboardingGuide';
import { DesktopUpdateBanner } from './components/DesktopUpdateBanner';
import { AdminLogin } from './components/AdminLogin';
import { TeacherClassroomView } from './views/TeacherClassroomView';
import { QuickConnectView } from './views/QuickConnectView';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { AdminDesktopShell } from './layouts/AdminDesktopShell';
import { AdminOverviewView } from './views/AdminOverviewView';
import { AdminDevicesView } from './views/AdminDevicesView';
import { AdminClassesView } from './views/AdminClassesView';
import { ApplicationsManagementView } from './views/ApplicationsManagementView';
import {
  AdminPoliciesView,
  AdminSessionsView,
  AdminUsersView,
  AdminReportsView,
  AdminAuditLogsView,
  AdminMacWifiConfigView,
} from './views/AdminModulesViews';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function PortalLayout(): React.ReactElement {
  const location = useLocation();
  const navigate = useNavigate();

  // Route for tablet quick-connect scanned from QR code
  if (location.pathname === '/connect') {
    return <QuickConnectView />;
  }

  const [provider, setProvider] = useState<MdmProviderType>(MDM_PROVIDER_TYPES.CLASSROOM_DPC);
  const [portalMode, setPortalMode] = useState<'TEACHER' | 'ADMIN'>(() => {
    if (location.pathname.startsWith('/admin')) {
      return 'ADMIN';
    }
    return (localStorage.getItem('school_mdm_active_portal') as 'TEACHER' | 'ADMIN') || 'TEACHER';
  });
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => {
    return sessionStorage.getItem('school_mdm_admin_auth') === 'true';
  });
  const [showAdminLoginModal, setShowAdminLoginModal] = useState<boolean>(false);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);

  const handleSwitchToAdmin = () => {
    if (isAdminAuthenticated) {
      setPortalMode('ADMIN');
      localStorage.setItem('school_mdm_active_portal', 'ADMIN');
    } else {
      setShowAdminLoginModal(true);
    }
  };

  const handleAdminLoginSuccess = () => {
    setIsAdminAuthenticated(true);
    setShowAdminLoginModal(false);
    setPortalMode('ADMIN');
    localStorage.setItem('school_mdm_active_portal', 'ADMIN');
  };

  const handleAdminLogout = () => {
    sessionStorage.removeItem('school_mdm_admin_auth');
    setIsAdminAuthenticated(false);
    setPortalMode('TEACHER');
    localStorage.setItem('school_mdm_active_portal', 'TEACHER');
    navigate('/');
  };

  const handleSwitchToTeacher = () => {
    setPortalMode('TEACHER');
    localStorage.setItem('school_mdm_active_portal', 'TEACHER');
    setShowAdminLoginModal(false);
    navigate('/');
  };

  // TEACHER PORTAL MODE (Stitch Teacher Companion Design System)
  if (portalMode === 'TEACHER') {
    return (
      <>
        <OnboardingGuide
          isOpen={showOnboarding}
          onClose={() => setShowOnboarding(false)}
          currentRole={ROLES.TEACHER}
          currentProvider={provider}
          onSelectRole={() => {}}
          onSelectProvider={setProvider}
          onNavigate={(path) => navigate(path)}
        />
        {showAdminLoginModal && (
          <AdminLogin
            isModal
            onSuccess={handleAdminLoginSuccess}
            onCancel={() => setShowAdminLoginModal(false)}
          />
        )}
        <TeacherClassroomView
          onOpenAdminLogin={handleSwitchToAdmin}
          onOpenOnboarding={() => setShowOnboarding(true)}
        />
      </>
    );
  }

  // ADMIN PORTAL MODE - Prompt login if not authenticated
  if (!isAdminAuthenticated) {
    return (
      <>
        <OnboardingGuide
          isOpen={showOnboarding}
          onClose={() => setShowOnboarding(false)}
          currentRole={ROLES.ADMIN}
          currentProvider={provider}
          onSelectRole={() => {}}
          onSelectProvider={setProvider}
          onNavigate={(path) => navigate(path)}
        />
        <AdminLogin
          onSuccess={handleAdminLoginSuccess}
          onCancel={handleSwitchToTeacher}
        />
      </>
    );
  }

  // ADMIN PORTAL MODE - Stitch Desktop Shell (7 regions)
  return (
    <WorkspaceProvider
      provider={provider}
      setProvider={setProvider}
      onOpenOnboarding={() => setShowOnboarding(true)}
      onSwitchToTeacher={handleSwitchToTeacher}
      onLogout={handleAdminLogout}
    >
      <OnboardingGuide
        isOpen={showOnboarding}
        onClose={() => setShowOnboarding(false)}
        currentRole={ROLES.ADMIN}
        currentProvider={provider}
        onSelectRole={() => {}}
        onSelectProvider={setProvider}
        onNavigate={(path) => navigate(path)}
      />

      <AdminDesktopShell
        isSidebarCollapsed={isSidebarCollapsed}
        onToggleSidebar={() => setIsSidebarCollapsed((prev) => !prev)}
      >
        <div className="stitch-admin-module">
          <Routes>
            <Route path="/" element={<AdminOverviewView />} />
            <Route path="/devices" element={<AdminDevicesView />} />
            <Route path="/classes" element={<AdminClassesView />} />
            <Route path="/applications" element={<ApplicationsManagementView />} />
            <Route path="/policies" element={<AdminPoliciesView />} />
            <Route path="/sessions" element={<AdminSessionsView />} />
            <Route path="/users" element={<AdminUsersView />} />
            <Route path="/reports" element={<AdminReportsView />} />
            <Route path="/audit-logs" element={<AdminAuditLogsView />} />
            <Route path="/mdm-config" element={<AdminMacWifiConfigView />} />
            <Route path="*" element={<AdminOverviewView />} />
          </Routes>
        </div>
      </AdminDesktopShell>
    </WorkspaceProvider>
  );
}

export function App(): React.ReactElement {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <PortalLayout />
        <DesktopUpdateBanner />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
