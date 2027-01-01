import { Link } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext.jsx';

export default function AboutPage() {
  const { user } = useAuth();

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <span className="section-eyebrow">About UniiHub</span>
          <h1>Verified Property Discovery &amp; Plot Maps</h1>
          <p className="text-muted" style={{ margin: 0, maxWidth: '62ch' }}>
            UniiHub connects home buyers, tenants, property owners, and brokers with
            server-verified listings, transparent pricing, and protected contact sharing.
          </p>
        </div>
      </div>

      <section className="card stack-tight">
        <h2>Who we are</h2>
        <p style={{ margin: 0 }}>
          UniiHub is a multi-role property marketplace built around listing verification,
          document review, and privacy-first enquiries. Public visitors can browse properties
          and plain plot layouts freely while exact street addresses, coordinates, and direct
          phone numbers remain protected until a paid unlock with mutual consent.
        </p>
      </section>

      <section className="grid grid-2">
        <div className="card stack-tight">
          <h3>For Buyers &amp; Tenants</h3>
          <ul className="plan-feature-list">
            <li>Browse admin-reviewed sale, rent, and plotted layout listings</li>
            <li>Send free enquiries or site visit requests without exposing your phone</li>
            <li>Unlock verified seller contacts and satellite plot maps when ready</li>
          </ul>
        </div>
        <div className="card stack-tight">
          <h3>For Owners &amp; Brokers</h3>
          <ul className="plan-feature-list">
            <li>List residential, commercial, and plot properties with status tracking</li>
            <li>Manage enquiries, follow-up reminders, and site visits in the built-in CRM</li>
            <li>Upgrade to Premium for Sponsored placement and plot layout requests</li>
          </ul>
        </div>
      </section>

      <section className="card stack-tight" style={{ background: 'var(--cream-warm)' }}>
        <div className="row-between">
          <h3 style={{ margin: 0 }}>Company Details</h3>
          <span className="badge badge-pending">Placeholder</span>
        </div>
        <p className="text-muted" style={{ margin: 0 }}>
          Replace these placeholder details with your registered entity information before launch:
        </p>
        <div className="specs-strip">
          <div className="spec-cell">
            <span>Legal Entity</span>
            <strong>[Placeholder: UniiHub Technologies Pvt. Ltd.]</strong>
          </div>
          <div className="spec-cell">
            <span>Registered Office</span>
            <strong>[Placeholder: Nagpur, Maharashtra, India]</strong>
          </div>
          <div className="spec-cell">
            <span>CIN / GSTIN</span>
            <strong>[Placeholder: To be updated before launch]</strong>
          </div>
        </div>
      </section>

      <div className="row-actions">
        <Link to="/properties" className="btn">
          Explore Properties
        </Link>
        {!user && (
          <Link to="/register" className="btn btn-outline">
            Create Account
          </Link>
        )}
        <Link to="/contact" className="btn btn-outline">
          Contact Details
        </Link>
      </div>
    </div>
  );
}
