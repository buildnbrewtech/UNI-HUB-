import { Link } from 'react-router-dom';

export default function ContactPage() {
  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <span className="section-eyebrow">Contact UniiHub</span>
          <h1>Support &amp; Office Details</h1>
          <p className="text-muted" style={{ margin: 0, maxWidth: '62ch' }}>
            Use the channels below for account support, listing verification queries, or
            refund assistance.
          </p>
        </div>
      </div>

      <div className="alert alert-info">
        <strong>Placeholder notice:</strong> The contact details below are development placeholders
        and must be replaced with your live support email, phone number, and office address before
        production launch.
      </div>

      <section className="grid grid-3">
        <div className="card stack-tight">
          <span className="badge badge-pending" style={{ alignSelf: 'flex-start' }}>
            Placeholder
          </span>
          <h3>General Support</h3>
          <p className="text-muted" style={{ margin: 0 }}>
            For buyer enquiries, login help, and listing reports.
          </p>
          <strong>[Placeholder: support@uniihub.example]</strong>
          <small className="text-muted">[Placeholder: +91 00000 00000]</small>
        </div>

        <div className="card stack-tight">
          <span className="badge badge-pending" style={{ alignSelf: 'flex-start' }}>
            Placeholder
          </span>
          <h3>Seller &amp; Verification Desk</h3>
          <p className="text-muted" style={{ margin: 0 }}>
            For owner/broker KYC, ownership documents, and plot layout requests.
          </p>
          <strong>[Placeholder: verify@uniihub.example]</strong>
          <small className="text-muted">[Placeholder: Mon–Sat, 10:00 AM – 6:00 PM IST]</small>
        </div>

        <div className="card stack-tight">
          <span className="badge badge-pending" style={{ alignSelf: 'flex-start' }}>
            Placeholder
          </span>
          <h3>Office Address</h3>
          <p className="text-muted" style={{ margin: 0 }}>
            Registered correspondence address.
          </p>
          <strong>[Placeholder: Street Address, Nagpur 440001, Maharashtra]</strong>
          <small className="text-muted">[Placeholder: India]</small>
        </div>
      </section>

      <section className="card stack-tight">
        <h3>Looking for help on a specific listing?</h3>
        <p className="text-muted" style={{ margin: 0 }}>
          To ask a seller about a property or request a site visit, open the property page and use
          the built-in enquiry option. To flag an inaccurate listing, use the Report button on that
          property&apos;s page.
        </p>
        <div className="row-actions">
          <Link to="/properties" className="btn btn-sm">
            Browse Properties
          </Link>
          <Link to="/refund-policy" className="btn btn-outline btn-sm">
            Refund Policy
          </Link>
          <Link to="/terms" className="btn btn-outline btn-sm">
            Terms of Use
          </Link>
        </div>
      </section>
    </div>
  );
}
