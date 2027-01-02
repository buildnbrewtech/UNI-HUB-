import { Link, Outlet, useLocation } from 'react-router-dom';
import { UniiHubLogo } from '../components/Icons.jsx';
import Navbar from '../components/Navbar.jsx';

export default function PublicLayout() {
  const { pathname } = useLocation();
  const isFullBleed = pathname === '/' || pathname === '/marketplace';
  const isWidePropertyRoute =
    pathname.startsWith('/properties') ||
    pathname.startsWith('/s/') ||
    pathname.startsWith('/layouts') ||
    pathname.startsWith('/l/');

  const mainClass = isFullBleed
    ? 'main-full'
    : isWidePropertyRoute
      ? 'viewport-shell main-compact'
      : 'container main';

  return (
    <div className="page">
      <Navbar />
      <main id="main-content" className={mainClass}>
        <Outlet />
      </main>
      <footer className="footer">
        <div className="viewport-shell">
          <div className="footer-grid">
            <div className="footer-col">
              <div>
                <UniiHubLogo size={32} lightText subtitle="Verified Property & Plot Maps" />
              </div>
              <p style={{ marginTop: '0.5rem', maxWidth: '280px', color: 'rgba(253, 252, 247, 0.78)' }}>
                Connecting homebuyers and tenants with verified owners, landlords, and brokers
                across India.
              </p>
            </div>

            <div className="footer-col">
              <strong>Marketplace</strong>
              <Link to="/marketplace">Property Marketplace</Link>
              <Link to="/properties?listingType=sale">Buy Properties</Link>
              <Link to="/properties?listingType=rent">Rent Homes</Link>
              <Link to="/layouts">Plot Map Projects</Link>
            </div>

            <div className="footer-col">
              <strong>Owners &amp; Brokers</strong>
              <Link to="/register">List Your Property</Link>
              <Link to="/register">Join as a Broker</Link>
              <Link to="/login">Provider Login</Link>
              <Link to="/plans">Plans &amp; Pricing</Link>
            </div>

            <div className="footer-col">
              <strong>Company &amp; Support</strong>
              <Link to="/about">About UniiHub</Link>
              <Link to="/contact">Contact &amp; Support</Link>
              <Link to="/terms">Terms &amp; Conditions</Link>
              <Link to="/privacy">Privacy Policy</Link>
              <Link to="/refund-policy">Refund Policy</Link>
            </div>
          </div>

          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} UniiHub — Verified Property Marketplace</span>
            <span>Area-first privacy · Razorpay signature-verified unlocks</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
