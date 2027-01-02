import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ROLES } from '@uniihub/shared';
import { useAuth } from '../app/AuthContext.jsx';
import { homeDashboardFor, sellerBasePathFor } from '../lib/dashboard.js';
import { IconBell, IconHeart, UniiHubLogo } from './Icons.jsx';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const [open, setOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const close = () => {
    setOpen(false);
    setProfileOpen(false);
  };

  const isHome = pathname === '/' && hash !== '#plans';
  const isMarketplace =
    pathname === '/marketplace' ||
    pathname.startsWith('/properties') ||
    pathname.startsWith('/layouts') ||
    pathname.startsWith('/s/') ||
    pathname.startsWith('/l/');
  const isPlans =
    (pathname === '/' && hash === '#plans') ||
    pathname === '/plans' ||
    pathname.endsWith('/plans');
  const isAbout = pathname === '/about';
  const isContact = pathname === '/contact';
  const isSaved = pathname === '/dashboard/user/shortlist';
  const isCustomer = Boolean(user?.roles?.includes(ROLES.USER));
  const isSeller = Boolean(user?.roles?.some((r) => r === ROLES.BROKER || r === ROLES.OWNER));
  const plansHref = isSeller ? `${sellerBasePathFor(user)}/plans` : '/#plans';

  const handleLogout = async () => {
    await logout();
    close();
    navigate('/');
  };

  const firstName = user?.name?.split(' ')[0] || 'Account';

  return (
    <header className="navbar">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <div className="viewport-shell navbar-inner">
        <Link to="/" className="brand" onClick={close}>
          <UniiHubLogo size={32} />
        </Link>

        <button
          type="button"
          className="menu-toggle"
          aria-label="Toggle navigation menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? '✕' : '☰'}
        </button>

        <nav className={`nav-links ${open ? 'open' : ''}`} aria-label="Main navigation">
          <div className="nav-center-group">
            <Link to="/" className={isHome ? 'active' : ''} onClick={close}>
              Home
            </Link>
            <Link to="/marketplace" className={isMarketplace ? 'active' : ''} onClick={close}>
              Marketplace
            </Link>
            <Link to={plansHref} className={isPlans ? 'active' : ''} onClick={close}>
              Plans
            </Link>
            <Link to="/about" className={isAbout ? 'active' : ''} onClick={close}>
              About
            </Link>
            <Link to="/contact" className={isContact ? 'active' : ''} onClick={close}>
              Contact
            </Link>
          </div>

          <div className="nav-right-group">
            {user ? (
              <>
                {isCustomer && (
                  <Link
                    to="/dashboard/user/shortlist"
                    className={`nav-icon-link ${isSaved ? 'active' : ''}`}
                    onClick={close}
                    title="Saved properties"
                  >
                    <IconHeart size={16} />
                    <span>Saved</span>
                  </Link>
                )}
                <Link
                  to={homeDashboardFor(user)}
                  className="nav-icon-link"
                  onClick={close}
                  aria-label="Dashboard & Notifications"
                  title="Dashboard & Notifications"
                >
                  <IconBell size={17} />
                </Link>

                <div className="profile-menu-wrap">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    aria-expanded={profileOpen}
                    onClick={() => setProfileOpen((v) => !v)}
                  >
                    {firstName} ▾
                  </button>
                  {profileOpen && (
                    <div className="profile-menu-dropdown" role="menu">
                      <Link to={homeDashboardFor(user)} role="menuitem" onClick={close}>
                        Dashboard
                      </Link>
                      <Link to="/dashboard/profile" role="menuitem" onClick={close}>
                        Profile &amp; Settings
                      </Link>
                      <button type="button" role="menuitem" onClick={handleLogout}>
                        Log out
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-outline btn-sm" onClick={close}>
                  Login
                </Link>
                <Link to="/register" className="btn btn-sm" onClick={close}>
                  Create Account
                </Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
