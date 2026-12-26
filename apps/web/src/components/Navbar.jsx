import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/AuthContext.jsx';
import { homeDashboardFor } from '../lib/dashboard.js';
import { UniiHubLogo } from './Icons.jsx';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  const handleLogout = async () => {
    await logout();
    close();
    navigate('/');
  };

  return (
    <header className="navbar">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <div className="container navbar-inner">
        <Link to="/" className="brand" onClick={close}>
          <UniiHubLogo size={34} subtitle="Verified Property · India" />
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
            <NavLink to="/" end onClick={close}>
              Home
            </NavLink>
            <NavLink to="/properties?listingType=sale" onClick={close}>
              Buy
            </NavLink>
            <NavLink to="/properties?listingType=rent" onClick={close}>
              Rent
            </NavLink>
            <NavLink to="/layouts" onClick={close}>
              Plot Maps
            </NavLink>
            <a href="/#plans" onClick={close}>
              Plans
            </a>
            <a href="/#verification" onClick={close}>
              Verification
            </a>
          </div>

          <div className="nav-right-group">
            {user ? (
              <>
                <NavLink to={homeDashboardFor(user)} className="btn btn-sm" onClick={close}>
                  Open Workspace
                </NavLink>
                <button type="button" className="btn btn-outline btn-sm" onClick={handleLogout}>
                  Log out
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" onClick={close}>
                  Sign In
                </NavLink>
                <Link to="/register" className="btn btn-sm" onClick={close}>
                  Get Started
                </Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
