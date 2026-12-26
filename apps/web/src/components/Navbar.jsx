import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/AuthContext.jsx';
import { homeDashboardFor } from '../lib/dashboard.js';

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
          <span className="brand-mark" aria-hidden="true">
            U
          </span>
          <span className="brand-text">
            <span className="brand-name">UniiHub</span>
            <span className="brand-sub">Verified Property · India</span>
          </span>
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
          <NavLink to="/" end onClick={close}>
            Home
          </NavLink>
          <NavLink to="/properties" onClick={close}>
            Browse Properties
          </NavLink>
          {user ? (
            <>
              <NavLink to={homeDashboardFor(user)} onClick={close}>
                Dashboard
              </NavLink>
              <NavLink to="/dashboard/profile" onClick={close}>
                Profile
              </NavLink>
              <span className="nav-user">Hi, {user.name.split(' ')[0]}</span>
              <button type="button" className="btn btn-outline btn-sm" onClick={handleLogout}>
                Log out
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" onClick={close}>
                Log in
              </NavLink>
              <Link to="/register" className="btn btn-sm" onClick={close}>
                List / Join Free
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
