import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { ROLES } from '@uniihub/shared';
import { useAuth } from '../app/AuthContext.jsx';
import {
  IconBell,
  IconGrid,
  IconHome,
  IconPlus,
  IconSearch,
  IconSettings,
  IconShield,
  UniiHubLogo,
} from '../components/Icons.jsx';

const LINKS = [
  { to: '/dashboard/admin', label: 'Admin Control', role: ROLES.ADMIN, icon: IconShield },
  { to: '/dashboard/broker', label: 'Dashboard', role: ROLES.BROKER, icon: IconGrid },
  {
    to: '/dashboard/broker/properties/new',
    label: 'Add Listing',
    role: ROLES.BROKER,
    icon: IconPlus,
  },
  { to: '/dashboard/owner', label: 'Dashboard', role: ROLES.OWNER, icon: IconGrid },
  {
    to: '/dashboard/owner/properties/new',
    label: 'Add Listing',
    role: ROLES.OWNER,
    icon: IconPlus,
  },
  { to: '/dashboard/user', label: 'Buyer & Tenant Hub', role: ROLES.USER, icon: IconHome },
  { to: '/properties', label: 'Browse Marketplace', role: null, icon: IconSearch },
  { to: '/dashboard/profile', label: 'Settings & KYC', role: null, icon: IconSettings },
];

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function primaryRoleLabel(roles = []) {
  if (roles.includes(ROLES.ADMIN)) return 'Platform Admin';
  if (roles.includes(ROLES.BROKER)) return 'Verified Broker';
  if (roles.includes(ROLES.OWNER)) return 'Property Owner';
  return 'Buyer / Tenant';
}

export default function DashboardLayout() {
  const { user, hasRole, logout } = useAuth();
  const navigate = useNavigate();
  const [searchText, setSearchText] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const links = LINKS.filter((l) => (l.role ? hasRole(l.role) : Boolean(user)));
  const roleSubtitle = primaryRoleLabel(user?.roles);

  const handleQuickSearch = (e) => {
    e.preventDefault();
    const q = searchText.trim();
    navigate(q ? `/properties?q=${encodeURIComponent(q)}` : '/properties');
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="workspace-app">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Left Dark Workspace Sidebar (Desktop pinned, Mobile drawer) */}
      <aside
        className={`ws-sidebar ${mobileNavOpen ? 'open' : ''}`}
        aria-label="Workspace navigation"
      >
        <div className="ws-sidebar-top">
          <Link
            to="/"
            className="ws-brand-link"
            onClick={() => setMobileNavOpen(false)}
          >
            <UniiHubLogo size={36} lightText subtitle={roleSubtitle} />
          </Link>
          <button
            type="button"
            className="ws-close-mobile"
            aria-label="Close sidebar"
            onClick={() => setMobileNavOpen(false)}
          >
            ✕
          </button>
        </div>

        <nav className="ws-nav">
          {links.map((l) => {
            const IconComp = l.icon;
            return (
              <NavLink
                key={l.to}
                to={l.to}
                end
                className="ws-nav-link"
                onClick={() => setMobileNavOpen(false)}
              >
                <span className="ws-nav-icon">
                  <IconComp size={18} />
                </span>
                <span>{l.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="ws-sidebar-footer">
          <div className="ws-help-box">
            <strong>Need Help?</strong>
            <span>support@uniihub.in</span>
            <small>15-day verified listing desk</small>
          </div>
        </div>
      </aside>

      {mobileNavOpen && (
        <div
          className="ws-backdrop"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Right Main Column: Topbar + Workspace Content */}
      <div className="ws-main-col">
        <header className="ws-topbar">
          <div className="ws-topbar-left">
            <button
              type="button"
              className="ws-burger"
              aria-label="Open workspace navigation"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(true)}
            >
              ☰
            </button>

            <form className="ws-search-form" onSubmit={handleQuickSearch}>
              <span className="ws-search-icon">
                <IconSearch size={16} />
              </span>
              <input
                type="search"
                aria-label="Search verified properties or localities"
                placeholder="Search locality, city, or property…"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </form>
          </div>

          <div className="ws-topbar-right">
            <Link
              to={hasRole(ROLES.USER) ? '/dashboard/user' : '/dashboard/profile'}
              className="ws-icon-btn"
              title="Notifications & verification status"
              aria-label="Notifications and verification"
            >
              <IconBell size={18} />
            </Link>

            {user && (
              <Link to="/dashboard/profile" className="ws-user-chip">
                <span className="ws-avatar" aria-hidden="true">
                  {getInitials(user.name)}
                </span>
                <span className="ws-user-meta">
                  <strong>{user.name}</strong>
                  <small>{roleSubtitle}</small>
                </span>
              </Link>
            )}

            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleLogout}
            >
              Log out
            </button>
          </div>
        </header>

        <main id="main-content" className="ws-body">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
