import { Link, Outlet } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';

export default function PublicLayout() {
  return (
    <div className="page">
      <Navbar />
      <main id="main-content" className="container main">
        <Outlet />
      </main>
      <footer className="footer">
        <div className="container row-between">
          <span>© {new Date().getFullYear()} UniiHub — Verified Property &amp; Plot Maps</span>
          <div className="row-actions">
            <Link to="/properties">Browse Listings</Link>
            <span>·</span>
            <Link to="/register">List Property</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
