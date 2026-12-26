import { Navigate, Route, Routes } from 'react-router-dom';
import { ROLES } from '@uniihub/shared';
import ProtectedRoute from './ProtectedRoute.jsx';
import { useAuth } from './AuthContext.jsx';
import { homeDashboardFor } from '../lib/dashboard.js';
import PublicLayout from '../layouts/PublicLayout.jsx';
import DashboardLayout from '../layouts/DashboardLayout.jsx';

import HomePage from '../pages/public/HomePage.jsx';
import NotFoundPage from '../pages/public/NotFoundPage.jsx';
import UnauthorizedPage from '../pages/public/UnauthorizedPage.jsx';
import LoginPage from '../pages/auth/LoginPage.jsx';
import RegisterPage from '../pages/auth/RegisterPage.jsx';
import ForgotPasswordPage from '../pages/auth/ForgotPasswordPage.jsx';
import ProfilePage from '../pages/account/ProfilePage.jsx';
import UserDashboard from '../pages/user/UserDashboard.jsx';
import BrokerDashboard from '../pages/broker/BrokerDashboard.jsx';
import AdminDashboard from '../pages/admin/AdminDashboard.jsx';
import {
  LayoutDetailPage,
  LayoutListPage,
  PropertyComparePage,
  PropertyDetailPage,
  PropertyFormPage,
  PropertyListPage,
} from '../modules/property/index.js';

function DashboardHome() {
  const { user } = useAuth();
  return <Navigate to={homeDashboardFor(user)} replace />;
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="properties" element={<PropertyListPage />} />
        <Route path="properties/compare" element={<PropertyComparePage />} />
        <Route path="properties/:id" element={<PropertyDetailPage />} />
        <Route path="s/:slug" element={<PropertyDetailPage />} />
        <Route path="layouts" element={<LayoutListPage />} />
        <Route path="layouts/:id" element={<LayoutDetailPage />} />
        <Route path="l/:slug" element={<LayoutDetailPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="unauthorized" element={<UnauthorizedPage />} />
      </Route>

      <Route path="dashboard" element={<DashboardLayout />}>
        <Route element={<ProtectedRoute />}>
          <Route index element={<DashboardHome />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>

        <Route element={<ProtectedRoute roles={[ROLES.USER]} />}>
          <Route path="user" element={<UserDashboard />} />
        </Route>

        <Route element={<ProtectedRoute roles={[ROLES.OWNER]} />}>
          <Route
            path="owner"
            element={<BrokerDashboard roleTitle="Owner" basePath="/dashboard/owner" />}
          />
          <Route path="owner/properties/new" element={<PropertyFormPage />} />
          <Route path="owner/properties/:id/edit" element={<PropertyFormPage />} />
        </Route>

        <Route element={<ProtectedRoute roles={[ROLES.BROKER]} />}>
          <Route
            path="broker"
            element={<BrokerDashboard roleTitle="Broker" basePath="/dashboard/broker" />}
          />
          <Route path="broker/properties/new" element={<PropertyFormPage />} />
          <Route path="broker/properties/:id/edit" element={<PropertyFormPage />} />
        </Route>

        <Route element={<ProtectedRoute roles={[ROLES.ADMIN]} />}>
          <Route path="admin" element={<AdminDashboard />} />
        </Route>
      </Route>

      <Route element={<PublicLayout />}>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
