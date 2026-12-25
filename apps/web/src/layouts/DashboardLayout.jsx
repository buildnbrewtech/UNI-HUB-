import { NavLink, Outlet } from 'react-router-dom';
import { ROLES } from '@uniihub/shared';
import Navbar from '../components/Navbar.jsx';
import { useAuth } from '../app/AuthContext.jsx';

const LINKS = [
  { to: '/dashboard/admin', label: 'Admin dashboard', role: ROLES.ADMIN },
  { to: '/dashboard/broker', label: 'My listings', role: ROLES.BROKER },
  { to: '/dashboard/broker/properties/new', label: 'Add property', role: ROLES.BROKER },
  { to: '/dashboard/user', label: 'My dashboard', role: ROLES.USER },
];

export default function DashboardLayout() {
  const { hasRole } = useAuth();
  const links = LINKS.filter((l) => hasRole(l.role));

  return (
    <div className="page">
      <Navbar />
      <div className="container dashboard">
        {links.length > 0 && (
          <aside className="sidebar">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end className="sidebar-link">
                {l.label}
              </NavLink>
            ))}
          </aside>
        )}
        <main className="dashboard-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
