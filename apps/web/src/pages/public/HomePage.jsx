import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PLANS, PROPERTY_TYPES } from '@uniihub/shared';
import Button from '../../components/Button.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import { IconLock, IconMap, IconShield } from '../../components/Icons.jsx';
import Loader from '../../components/Loader.jsx';
import { PropertyCard, propertyApi } from '../../modules/property/index.js';

const BUY_BUDGETS = [
  { label: 'Any budget', value: '' },
  { label: 'Up to ₹40 Lakh', value: '4000000' },
  { label: 'Up to ₹75 Lakh', value: '7500000' },
  { label: 'Up to ₹1.25 Cr', value: '12500000' },
  { label: 'Up to ₹2.50 Cr', value: '25000000' },
];

const RENT_BUDGETS = [
  { label: 'Any monthly rent', value: '' },
  { label: 'Up to ₹15,000/mo', value: '15000' },
  { label: 'Up to ₹25,000/mo', value: '25000' },
  { label: 'Up to ₹45,000/mo', value: '45000' },
  { label: 'Up to ₹80,000/mo', value: '80000' },
];

export default function HomePage() {
  const navigate = useNavigate();
  const [listingType, setListingType] = useState('sale');
  const [areaQuery, setAreaQuery] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [propertyType, setPropertyType] = useState('');

  const [feed, setFeed] = useState(null);
  const [feedError, setFeedError] = useState(null);

  useEffect(() => {
    setFeed(null);
    setFeedError(null);
    propertyApi
      .list({ listingType, limit: 6 })
      .then((res) => setFeed(res.items || []))
      .catch(setFeedError);
  }, [listingType]);

  const handleSearch = (e) => {
    e.preventDefault();
    const qs = new URLSearchParams();
    qs.set('listingType', listingType);
    if (areaQuery.trim()) qs.set('q', areaQuery.trim());
    if (maxPrice) qs.set('maxPrice', maxPrice);
    if (propertyType) qs.set('type', propertyType);
    navigate(`/properties?${qs.toString()}`);
  };

  const budgets = listingType === 'rent' ? RENT_BUDGETS : BUY_BUDGETS;

  return (
    <div className="stack">
      {/* 1. HERO BANNER + DEVICE PREVIEW + INTEGRATED SEARCH-FIRST BAR (Reference Panel 1) */}
      <section className="hero-banner" aria-labelledby="home-hero-heading">
        <div className="hero-split">
          <div>
            <span className="badge badge-sponsored" style={{ marginBottom: '0.75rem' }}>
              India&apos;s Verified Property &amp; Plot Map Platform
            </span>
            <h1 id="home-hero-heading" className="hero-headline">
              Verified Homes.
              <span className="hero-headline-accent">Trusted Plot Maps.</span>
            </h1>
            <p className="hero-lead">
              Buy or rent directly from mobile- &amp; deed-verified owners and RERA brokers. Public
              listings show locality only — exact address, plot coordinates, and contacts unlock on
              captured payment.
            </p>

            <div className="hero-feature-pills">
              <span className="hero-feature-pill">
                <span className="hero-feature-icon">
                  <IconShield size={14} />
                </span>
                4-Point Verified
              </span>
              <span className="hero-feature-pill">
                <span className="hero-feature-icon">
                  <IconLock size={14} />
                </span>
                Spam-Free Contacts
              </span>
              <span className="hero-feature-pill">
                <span className="hero-feature-icon">
                  <IconMap size={14} />
                </span>
                Admin-Drawn Plot Maps
              </span>
            </div>

            <div className="row-actions">
              <Link to="/properties" className="btn btn-lg">
                Explore Verified Listings
              </Link>
              <Link to="/register" className="btn btn-outline btn-lg">
                List Property Free (5 Slots)
              </Link>
            </div>
          </div>

          {/* Right Product Preview Stage (Desktop Plot/Portfolio View + Phone Card) */}
          <div className="hero-device-stage" aria-hidden="true">
            <div className="hero-desktop-mock">
              <div className="hero-desktop-screen">
                <div className="hero-mock-topbar">
                  <strong style={{ fontSize: '0.76rem' }}>
                    UniiHub · Baner &amp; Kalyani Nagar Verified Feed
                  </strong>
                  <span className="badge badge-approved">4/4 Checks Passed</span>
                </div>

                <div className="hero-mock-kpis">
                  <div className="hero-mock-kpi">
                    <small>Active Listings</small>
                    <strong>25 / 25</strong>
                  </div>
                  <div className="hero-mock-kpi">
                    <small>Direct Unlock</small>
                    <strong style={{ color: 'var(--primary-strong)' }}>₹199</strong>
                  </div>
                  <div className="hero-mock-kpi">
                    <small>Reconfirm Cycle</small>
                    <strong>15 Days</strong>
                  </div>
                </div>

                <div>
                  <div
                    className="row-between"
                    style={{ fontSize: '0.68rem', marginBottom: '0.3rem' }}
                  >
                    <strong>Verified Plot Layout Preview (Max 100 Plots)</strong>
                    <span className="text-muted">Live · Hold · Sold</span>
                  </div>
                  <div className="hero-mock-plotgrid">
                    <span className="hero-plot-cell">P-01</span>
                    <span className="hero-plot-cell">P-02</span>
                    <span className="hero-plot-cell hold">P-03</span>
                    <span className="hero-plot-cell">P-04</span>
                    <span className="hero-plot-cell sold">P-05</span>
                    <span className="hero-plot-cell">P-06</span>
                    <span className="hero-plot-cell sold">P-07</span>
                    <span className="hero-plot-cell">P-08</span>
                    <span className="hero-plot-cell">P-09</span>
                    <span className="hero-plot-cell hold">P-10</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="hero-phone-mock">
              <div className="hero-phone-screen">
                <strong style={{ fontSize: '0.72rem' }}>Mobile Quick Unlock</strong>
                <div className="hero-phone-row active">✓ Mobile &amp; KYC Verified</div>
                <div className="hero-phone-row">✓ Private Deed Checked</div>
                <div className="hero-phone-row">✓ Site Visit Passed</div>
                <div
                  style={{
                    background: 'var(--primary-strong)',
                    color: '#FFFFFF',
                    textAlign: 'center',
                    padding: '0.32rem',
                    borderRadius: '6px',
                    fontWeight: 700,
                  }}
                >
                  Unlock Contact · ₹199
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Integrated Search-First Bar inside Hero */}
        <form
          onSubmit={handleSearch}
          className="search-hero-card stack-tight"
          aria-label="Search verified properties"
        >
          <div className="row-between">
            <div className="segmented-toggle" role="group" aria-label="Buy or Rent">
              <button
                type="button"
                className={`segmented-btn ${listingType === 'sale' ? 'active' : ''}`}
                aria-pressed={listingType === 'sale'}
                onClick={() => {
                  setListingType('sale');
                  setMaxPrice('');
                }}
              >
                Buy Property
              </button>
              <button
                type="button"
                className={`segmented-btn ${listingType === 'rent' ? 'active' : ''}`}
                aria-pressed={listingType === 'rent'}
                onClick={() => {
                  setListingType('rent');
                  setMaxPrice('');
                }}
              >
                Rent Home
              </button>
            </div>
            <small className="text-muted">
              Area-only public search · zero broker spam calls
            </small>
          </div>

          <div className="home-search-fields" style={{ marginTop: '0.25rem' }}>
            <div className="field search-area-col">
              <label htmlFor="home-area">City or Locality</label>
              <input
                id="home-area"
                placeholder="e.g. Baner, Kalyani Nagar, Wakad, Pune"
                value={areaQuery}
                onChange={(e) => setAreaQuery(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="home-budget">
                {listingType === 'rent' ? 'Monthly Budget' : 'Max Budget'}
              </label>
              <select
                id="home-budget"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
              >
                {budgets.map((b) => (
                  <option key={b.label} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="home-type">Property Type</label>
              <select
                id="home-type"
                value={propertyType}
                onChange={(e) => setPropertyType(e.target.value)}
              >
                <option value="">All types</option>
                {PROPERTY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            <div className="field search-btn-col">
              <Button size="lg" block type="submit">
                Search Verified
              </Button>
            </div>
          </div>
        </form>

        <div className="trusted-cities-bar">
          <span>Active across major Indian residential corridors</span>
          <div className="city-badges">
            <span>PUNE</span>
            <span>MUMBAI</span>
            <span>BENGALURU</span>
            <span>HYDERABAD</span>
            <span>NAGPUR</span>
          </div>
        </div>
      </section>

      {/* 2. VERIFIED LISTINGS FEED */}
      <section className="stack-tight" aria-labelledby="home-feed-heading">
        <div className="row-between">
          <div>
            <h2 id="home-feed-heading">
              {listingType === 'rent' ? 'Verified Rentals' : 'Verified Properties for Sale'}
            </h2>
            <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
              Admin-approved photos &amp; ownership checks · Reconfirmed every 15 days
            </p>
          </div>
          <Link to={`/properties?listingType=${listingType}`} className="btn btn-outline btn-sm">
            View all listings →
          </Link>
        </div>

        <ErrorMessage error={feedError} />
        {!feed && !feedError && <Loader cards={3} text="Loading verified listings…" />}

        {feed && feed.length === 0 && (
          <EmptyState
            title={`No live ${listingType === 'rent' ? 'rental' : 'sale'} listings yet`}
            description="Are you a property owner or verified broker? List up to 5 active properties free."
            action={
              <Link to="/register" className="btn">
                List a Property Free
              </Link>
            }
          />
        )}

        {feed && feed.length > 0 && (
          <div className="grid grid-3">
            {feed.map((property) => (
              <PropertyCard key={property.id} property={property} />
            ))}
          </div>
        )}
      </section>

      {/* 3. VERIFICATION & PROTECTION PILLARS */}
      <section id="verification" className="trust-strip" aria-label="Why UniiHub is trusted">
        <div className="trust-item">
          <span className="trust-icon">
            <IconShield size={20} />
          </span>
          <div>
            <strong style={{ fontSize: 'var(--text-sm)' }}>4-Point Verification</strong>
            <p className="text-muted" style={{ fontSize: 'var(--text-xs)', margin: '0.2rem 0 0' }}>
              Mobile OTP, private Identity KYC, ownership deed inspection, and UniiHub site visit
              checks.
            </p>
          </div>
        </div>
        <div className="trust-item">
          <span className="trust-icon">
            <IconLock size={20} />
          </span>
          <div>
            <strong style={{ fontSize: 'var(--text-sm)' }}>Mutual Contact &amp; Map Protection</strong>
            <p className="text-muted" style={{ fontSize: 'var(--text-xs)', margin: '0.2rem 0 0' }}>
              Area only before payment. Exact street address, GPS coordinates, and contacts unlock
              for ₹199 upon Razorpay capture.
            </p>
          </div>
        </div>
        <div className="trust-item">
          <span className="trust-icon">
            <IconMap size={20} />
          </span>
          <div>
            <strong style={{ fontSize: 'var(--text-sm)' }}>Interactive Plot Layouts</strong>
            <p className="text-muted" style={{ fontSize: 'var(--text-xs)', margin: '0.2rem 0 0' }}>
              Admin-drawn plot maps (up to 100 plots) with facing, sizes, 24h holds, and satellite
              unlock (Coming soon).
            </p>
          </div>
        </div>
      </section>

      {/* 4. SIMPLE & TRANSPARENT PLANS (Reference Panel 3) */}
      <section id="plans" className="stack-tight" aria-labelledby="home-plans-heading">
        <div style={{ textAlign: 'center', maxWidth: '580px', margin: '0 auto 0.5rem' }}>
          <h2 id="home-plans-heading">Simple &amp; Transparent Pricing</h2>
          <p className="text-muted" style={{ fontSize: 'var(--text-sm)', margin: 0 }}>
            Shared plan limits for direct Property Owners and Verified Brokers. Browse &amp; free
            enquiries are ₹0 for buyers and tenants.
          </p>
        </div>

        <div className="pricing-cards-grid">
          <div className="pricing-card">
            <div>
              <div className="pricing-head">
                <h3>Buyer &amp; Direct Unlock</h3>
                <small className="text-muted">For homebuyers &amp; tenants</small>
                <div className="pricing-amount">₹199</div>
                <small className="text-muted">per verified property / plot layout</small>
              </div>
              <ul className="pricing-feature-list" style={{ marginTop: '1rem' }}>
                <li>
                  <span className="pricing-check">✓</span>
                  <span>Free search, shortlist, compare &amp; match alerts</span>
                </li>
                <li>
                  <span className="pricing-check">✓</span>
                  <span>Free questions &amp; site visit requests</span>
                </li>
                <li>
                  <span className="pricing-check">✓</span>
                  <span>Exact street address, GPS pin &amp; verified seller phone on unlock</span>
                </li>
                <li>
                  <span className="pricing-check">✓</span>
                  <span>Auto-refund flagged if listing turns unavailable during payment</span>
                </li>
              </ul>
            </div>
            <Link to="/properties" className="btn btn-outline btn-block">
              Browse Verified Homes
            </Link>
          </div>

          <div className="pricing-card">
            <div>
              <div className="pricing-head">
                <h3>{PLANS.free.name} Seller</h3>
                <small className="text-muted">For individual owners &amp; new brokers</small>
                <div className="pricing-amount">₹0</div>
                <small className="text-muted">forever · no card required</small>
              </div>
              <ul className="pricing-feature-list" style={{ marginTop: '1rem' }}>
                <li>
                  <span className="pricing-check">✓</span>
                  <span>Up to {PLANS.free.maxActiveListings} active listings (pending, live, on hold)</span>
                </li>
                <li>
                  <span className="pricing-check">✓</span>
                  <span>Buyer enquiry &amp; site visit inbox</span>
                </li>
                <li>
                  <span className="pricing-check">✓</span>
                  <span>4-point verification trust badges</span>
                </li>
                <li>
                  <span className="pricing-check">✓</span>
                  <span>Shareable protected property links</span>
                </li>
              </ul>
            </div>
            <Link to="/register" className="btn btn-outline btn-block">
              Start Free
            </Link>
          </div>

          <div className="pricing-card featured">
            <span className="pricing-popular-ribbon">Most Popular</span>
            <div>
              <div className="pricing-head">
                <h3>{PLANS.premium.name} Seller</h3>
                <small className="text-muted">For active owners, agencies &amp; plot developers</small>
                <div className="pricing-amount">₹{PLANS.premium.priceInr}</div>
                <small className="text-muted">/ {PLANS.premium.durationDays} days</small>
              </div>
              <ul className="pricing-feature-list" style={{ marginTop: '1rem' }}>
                <li>
                  <span className="pricing-check">✓</span>
                  <span>Up to {PLANS.premium.maxActiveListings} active listings</span>
                </li>
                <li>
                  <span className="pricing-check">✓</span>
                  <span>&ldquo;Sponsored&rdquo; priority badge &amp; top placement</span>
                </li>
                <li>
                  <span className="pricing-check">✓</span>
                  <span>Per-listing Views, Shortlists &amp; Paid Unlock Analytics</span>
                </li>
                <li>
                  <span className="pricing-check">✓</span>
                  <span>
                    CRM Pipeline &amp; {PLANS.premium.maxLifetimeLayouts} Plot Layout (max{' '}
                    {PLANS.premium.maxPlotsPerLayout} plots, once/account)
                  </span>
                </li>
              </ul>
            </div>
            <Link to="/register" className="btn btn-block">
              Choose Premium
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
