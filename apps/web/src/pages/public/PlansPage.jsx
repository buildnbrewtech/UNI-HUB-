import { Link } from 'react-router-dom';
import { PLANS, ROLES } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { sellerBasePathFor } from '../../lib/dashboard.js';

export function PlansSection({ standalone = false }) {
  const { user } = useAuth();
  const isSeller = Boolean(user?.roles?.some((r) => r === ROLES.OWNER || r === ROLES.BROKER));
  const upgradeTo = isSeller ? `${sellerBasePathFor(user)}/plans` : '/register';
  const freeTo = isSeller ? `${sellerBasePathFor(user)}` : '/register';
  const HeadingTag = standalone ? 'h1' : 'h2';

  return (
    <section
      id="plans"
      className={standalone ? 'container main stack' : 'home-section-band home-section-cream'}
      aria-labelledby="plans-heading"
    >
      <div className={standalone ? 'stack' : 'container stack'}>
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <span className="section-eyebrow">For Property Owners &amp; Brokers</span>
            <HeadingTag id="plans-heading" style={{ marginBottom: '0.2rem' }}>
              Simple, Transparent Plans
            </HeadingTag>
            <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
              Start free and upgrade whenever you need more listings, CRM tools, and plot layout
              verification.
            </p>
          </div>
        </div>

        <div className="grid grid-2">
          <article className="card stack-tight">
            <div className="row-between">
              <h3 style={{ margin: 0 }}>{PLANS.free.name}</h3>
              <span className="badge badge-draft">Starter</span>
            </div>
            <p className="price price-lg" style={{ margin: 0 }}>
              ₹0 <small className="text-muted" style={{ fontSize: 'var(--text-sm)' }}>/ month</small>
            </p>
            <ul style={{ margin: 0, paddingLeft: '1.2rem', lineHeight: 1.75 }}>
              <li>Up to {PLANS.free.maxActiveListings} active listings (pending, live, or on hold)</li>
              <li>Standard Marketplace placement &amp; enquiry inbox</li>
              <li>Basic CRM workspace &amp; private plot layout drafts</li>
              <li>Free account registration with OTP verification</li>
            </ul>
            <div style={{ marginTop: 'auto', paddingTop: '0.5rem' }}>
              <Link to={freeTo} className="btn btn-outline">
                {isSeller ? 'Go to Dashboard' : 'Get Started Free'}
              </Link>
            </div>
          </article>

          <article
            className="card stack-tight"
            style={{ border: '2px solid var(--primary)', background: 'var(--surface)' }}
          >
            <div className="row-between">
              <h3 style={{ margin: 0 }}>{PLANS.premium.name}</h3>
              <span className="badge badge-sponsored">Popular</span>
            </div>
            <p className="price price-lg" style={{ margin: 0 }}>
              ₹{PLANS.premium.priceInr}{' '}
              <small className="text-muted" style={{ fontSize: 'var(--text-sm)' }}>
                / {PLANS.premium.durationDays} days
              </small>
            </p>
            <ul style={{ margin: 0, paddingLeft: '1.2rem', lineHeight: 1.75 }}>
              <li>Up to {PLANS.premium.maxActiveListings} active listings</li>
              <li>Sponsored priority placement in Marketplace search</li>
              <li>Full CRM, analytics &amp; follow-up reminders</li>
              <li>1 verified public plot layout (up to {PLANS.premium.maxPlotsPerLayout} plots)</li>
            </ul>
            <div style={{ marginTop: 'auto', paddingTop: '0.5rem' }}>
              <Link to={upgradeTo} className="btn">
                {isSeller ? 'Manage / Upgrade Plan →' : 'Create Account & Upgrade →'}
              </Link>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

export default function PlansPage() {
  return <PlansSection standalone />;
}
