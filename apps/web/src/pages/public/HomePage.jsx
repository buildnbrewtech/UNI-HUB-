import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PROPERTY_TYPES } from '@uniihub/shared';
import Button from '../../components/Button.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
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
      {/* 1. SEARCH FIRST */}
      <section className="search-hero-card stack-tight" aria-labelledby="home-search-heading">
        <div className="row-between">
          <div>
            <h1 id="home-search-heading">Find verified homes &amp; plots in India</h1>
            <p className="text-muted" style={{ margin: 0 }}>
              Direct owners &amp; verified brokers · Area shown publicly, contacts spam-protected
            </p>
          </div>
          <span className="badge badge-verified">✓ 4-Check Verification</span>
        </div>

        <form onSubmit={handleSearch} className="stack-tight" style={{ marginTop: '0.5rem' }}>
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

          <div className="home-search-fields" style={{ marginTop: '0.35rem' }}>
            <div className="field search-area-col">
              <label htmlFor="home-area">City or Locality</label>
              <input
                id="home-area"
                placeholder="e.g. Baner, Kharadi, Pune, Bengaluru"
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
      </section>

      {/* 2. VERIFIED LISTINGS FEED */}
      <section className="stack-tight" aria-labelledby="home-feed-heading">
        <div className="row-between">
          <div>
            <h2 id="home-feed-heading">
              {listingType === 'rent' ? 'Verified Rentals' : 'Verified Properties for Sale'}
            </h2>
            <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
              Admin-approved photos &amp; documents · Reconfirmed every 15 days
            </p>
          </div>
          <Link to={`/properties?listingType=${listingType}`} className="btn btn-outline btn-sm">
            View all →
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

      {/* 3. TRUST & VERIFICATION EXPLAINER */}
      <section className="trust-strip" aria-label="Why UniiHub is trusted">
        <div className="trust-item">
          <span className="trust-icon">✓</span>
          <div>
            <strong style={{ fontSize: 'var(--text-sm)' }}>4-Point Verification</strong>
            <p className="text-muted" style={{ fontSize: 'var(--text-xs)', margin: 0 }}>
              Mobile OTP, Identity KYC, private ownership deeds, and UniiHub site visit checks.
            </p>
          </div>
        </div>
        <div className="trust-item">
          <span className="trust-icon">🔒</span>
          <div>
            <strong style={{ fontSize: 'var(--text-sm)' }}>Zero Number-Leak Spam</strong>
            <p className="text-muted" style={{ fontSize: 'var(--text-xs)', margin: 0 }}>
              Public listings show locality only. Exact address &amp; mutual contacts unlock on capture.
            </p>
          </div>
        </div>
        <div className="trust-item">
          <span className="trust-icon">▦</span>
          <div>
            <strong style={{ fontSize: 'var(--text-sm)' }}>Interactive Plot Maps</strong>
            <p className="text-muted" style={{ fontSize: 'var(--text-xs)', margin: 0 }}>
              Admin-drawn plot layouts with live availability &amp; satellite unlock (Coming soon).
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
