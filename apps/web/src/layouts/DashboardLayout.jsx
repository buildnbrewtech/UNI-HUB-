import { NavLink, Outlet } from 'react-router-dom';
import { ROLES } from '@uniihub/shared';
import Navbar from '../components/Navbar.jsx';
import { useAuth } from '../app/AuthContext.jsx';

const LINKS = [
  { to: '/dashboard/admin', label: 'Admin Control Center', role: ROLES.ADMIN },
  { to: '/dashboard/broker', label: 'Broker Workspace', role: ROLES.BROKER },
  { to: '/dashboard/broker/properties/new', label: '+ Add Broker Listing', role: ROLES.BROKER },
  { to: '/dashboard/owner', label: 'Owner Workspace', role: ROLES.OWNER },
  { to: '/dashboard/owner/properties/new', label: '+ Add Owner Listing', role: ROLES.OWNER },
  { to: '/dashboard/user', label: 'Buyer / Tenant Hub', role: ROLES.USER },
  { to: '/dashboard/profile', label: 'Profile & Verification', role: null },
];

export default function DashboardLayout() {
  const { user, hasRole } = useAuth();
  const links = LINKS.filter((l) => (l.role ? hasRole(l.role) : Boolean(user)));

  return (
    <div className="page">
      <Navbar />
      <div className="container dashboard-shell">
        {links.length > 0 && (
          <aside className="sidebar" aria-label="Workspace navigation">
            <div className="sidebar-heading">Workspace</div>
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end className="sidebar-link">
                {l.label}
              </NavLink>
            ))}
          </aside>
        )}
        <main id="main-content" className="dashboard-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
