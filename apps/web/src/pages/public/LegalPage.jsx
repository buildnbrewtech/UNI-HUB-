import { Link } from 'react-router-dom';

const CONTENT = {
  terms: {
    title: 'Terms & Conditions',
    updated: '2026-12-v1',
    sections: [
      {
        heading: '1. Verified Marketplace & Consent',
        body: 'Sellers (owners and brokers) verify mobile OTP and consent once upon submitting a property or plot layout to share their verified contact details and exact site location automatically with buyers who complete a paid unlock.',
      },
      {
        heading: '2. Contact & Location Protection',
        body: 'Before a captured payment, UniiHub displays locality/area and plain SVG layout previews only. Posting phone numbers, emails, or external links in free enquiries or listing descriptions is prohibited.',
      },
      {
        heading: '3. 15-Day Listing Reconfirmation',
        body: 'Live property listings must be reconfirmed every 15 days by the owner or broker to prevent stale or already-sold inventory from remaining public.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    updated: '2026-12-v1',
    sections: [
      {
        heading: '1. Private KYC & Ownership Storage',
        body: 'Identity and ownership documents are stored in private authenticated storage and served exclusively to the uploader and UniiHub administrators via short-lived signed links.',
      },
      {
        heading: '2. Mutual Contact Reveal',
        body: 'Buyer and seller phone numbers and emails are revealed to each other strictly after a captured Razorpay unlock payment and active seller consent. Withdrawing consent hides the listing and stops future unlocks.',
      },
    ],
  },
  refund: {
    title: 'Refund & Cancellation Policy',
    updated: '2026-12-v1',
    sections: [
      {
        heading: '1. Server-Verified Pricing & GST',
        body: 'All unlock (₹199) and Premium plan (₹999 / 30 days) amounts are computed on the server in INR with applicable GST shown transparently before Razorpay checkout.',
      },
      {
        heading: '2. Automatic Refund Flagging',
        body: 'If a property or layout becomes sold, rented, hidden, or blocked while payment is in progress, contacts remain locked and the order is flagged for a 100% refund. Approved full refunds revoke unlocked access.',
      },
    ],
  },
};

export default function LegalPage({ docKey = 'terms' }) {
  const doc = CONTENT[docKey] || CONTENT.terms;

  return (
    <article className="card stack" style={{ maxWidth: '820px', margin: '0 auto' }}>
      <div className="row-between">
        <div>
          <span className="badge badge-sponsored">Policy Version {doc.updated}</span>
          <h1 style={{ marginTop: '0.4rem', marginBottom: 0 }}>{doc.title}</h1>
        </div>
        <Link to="/" className="btn btn-outline btn-sm">
          ← Back to Home
        </Link>
      </div>

      {doc.sections.map((sec) => (
        <section key={sec.heading} className="stack-tight">
          <h3>{sec.heading}</h3>
          <p className="text-muted" style={{ margin: 0 }}>
            {sec.body}
          </p>
        </section>
      ))}
    </article>
  );
}
