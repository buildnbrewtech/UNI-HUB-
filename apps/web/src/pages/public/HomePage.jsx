import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { PLANS, ROLES } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import Button from '../../components/Button.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import {
  IconHome,
  IconKey,
  IconLock,
  IconMap,
  IconMapPin,
  IconSearch,
  IconShield,
  IconUsers,
} from '../../components/Icons.jsx';
import Loader from '../../components/Loader.jsx';
import VerificationBadges from '../../components/VerificationBadges.jsx';
import { leadsApi } from '../../lib/coreApi.js';
import { homeDashboardFor, isAnyAdminUser } from '../../lib/dashboard.js';
import { DEV_DEMO_SELLERS } from '../../modules/property/demoFallback.js';
import { PropertyCard, propertyApi } from '../../modules/property/index.js';

function UserHome({ user }) {
  const navigate = useNavigate();
  const [searchTab, setSearchTab] = useState('sale');
  const [areaQuery, setAreaQuery] = useState('');
  const [matches, setMatches] = useState(null);
  const [featured, setFeatured] = useState(null);
  const [saved, setSaved] = useState(null);
  const [enquiries, setEnquiries] = useState(null);
  const [error, setError] = useState(null);

  const loadData = () => {
    setError(null);
    Promise.all([
      propertyApi.matches(),
      propertyApi.list({ limit: 4 }),
      propertyApi.listShortlist(),
      leadsApi.listMine(),
    ])
      .then(([m, f, s, e]) => {
        setMatches(m || []);
        setFeatured(f?.items || []);
        setSaved(s || []);
        setEnquiries(e || []);
      })
      .catch(setError);
  };

  useEffect(loadData, []);

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchTab === 'projects') {
      navigate('/layouts');
      return;
    }
    const qs = new URLSearchParams();
    qs.set('listingType', searchTab);
    if (areaQuery.trim()) qs.set('q', areaQuery.trim());
    navigate(`/properties?${qs.toString()}`);
  };

  const firstName = (user.name || 'User').split(' ')[0];

  return (
    <div className="container main stack">
      {/* Greeting & Search */}
      <section className="card stack-tight">
        <div className="row-between">
          <div>
            <h1>Hello, {firstName}</h1>
            <p className="text-muted" style={{ margin: 0 }}>
              Search verified properties or review your matches, saved homes, and enquiries.
            </p>
          </div>
          <Link to="/dashboard/profile" className="btn btn-outline btn-sm">
            Edit Preferences
          </Link>
        </div>

        <div style={{ marginTop: '0.5rem' }}>
          <div className="hero-folder-tabs" role="tablist" aria-label="Property search mode">
            <button
              type="button"
              role="tab"
              aria-selected={searchTab === 'sale'}
              className={`hero-folder-tab ${searchTab === 'sale' ? 'active' : ''}`}
              onClick={() => setSearchTab('sale')}
            >
              <IconHome size={15} />
              <span>Buy</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={searchTab === 'rent'}
              className={`hero-folder-tab ${searchTab === 'rent' ? 'active' : ''}`}
              onClick={() => setSearchTab('rent')}
            >
              <IconKey size={15} />
              <span>Rent</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={searchTab === 'projects'}
              className={`hero-folder-tab ${searchTab === 'projects' ? 'active' : ''}`}
              onClick={() => setSearchTab('projects')}
            >
              <IconMap size={15} />
              <span>Projects</span>
            </button>
          </div>

          <form onSubmit={handleSearch} className="ref-search-bar">
            <span style={{ paddingLeft: '0.55rem', color: 'var(--primary-strong)', display: 'inline-flex' }}>
              <IconMapPin size={18} />
            </span>
            <input
              aria-label="Search by city or locality"
              placeholder="Enter city, locality or keyword"
              value={areaQuery}
              onChange={(e) => setAreaQuery(e.target.value)}
            />
            <Button type="submit">
              <IconSearch size={15} />
              <span>Search</span>
            </Button>
          </form>
        </div>
      </section>

      {error && (
        <div className="card stack-tight">
          <ErrorMessage error={error} />
          <div>
            <Button variant="outline" size="sm" type="button" onClick={loadData}>
              Retry
            </Button>
          </div>
        </div>
      )}

      {/* Matches from Preferences */}
      <section className="stack-tight">
        <div className="row-between">
          <h2>Matches from Your Preferences</h2>
          <Link to="/dashboard/profile" className="link-btn">
            Update preferences
          </Link>
        </div>
        {!matches ? (
          <Loader cards={3} text="Loading your matches…" />
        ) : matches.length === 0 ? (
          <EmptyState
            title="No preference matches yet"
            description="Set your preferred city, budget, and property types to see tailored matches here."
            action={
              <Link to="/dashboard/profile" className="btn btn-sm">
                Set Preferences
              </Link>
            }
          />
        ) : (
          <div className="grid grid-3">
            {matches.slice(0, 3).map((p) => (
              <PropertyCard key={p.id} property={p} />
            ))}
          </div>
        )}
      </section>

      {/* Featured Properties */}
      <section className="stack-tight">
        <div className="row-between">
          <h2>Featured Properties</h2>
          <Link to="/properties" className="btn btn-outline btn-sm">
            Browse All →
          </Link>
        </div>
        {!featured ? (
          <Loader cards={4} text="Loading featured properties…" />
        ) : (
          <div className="ref-featured-grid">
            {featured.slice(0, 4).map((p) => (
              <PropertyCard key={p.id} property={p} />
            ))}
          </div>
        )}
      </section>

      {/* Saved Items & Recent Enquiries */}
      <div className="grid grid-2">
        <section className="card stack-tight">
          <div className="row-between">
            <h2 style={{ margin: 0 }}>Saved Properties</h2>
            <Link to="/dashboard/user" className="link-btn">
              View all ({saved?.length ?? 0})
            </Link>
          </div>
          {!saved ? (
            <Loader text="Loading saved items…" />
          ) : saved.length === 0 ? (
            <p className="text-muted" style={{ margin: 0 }}>
              No saved properties yet. Tap Shortlist on any listing.
            </p>
          ) : (
            saved.slice(0, 4).map((p) => (
              <div key={p.id} className="row-between" style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.45rem' }}>
                <Link to={`/properties/${p.id}`}>
                  <strong>{p.title}</strong>
                </Link>
                <small className="text-muted">{p.locality}, {p.city}</small>
              </div>
            ))
          )}
        </section>

        <section className="card stack-tight">
          <div className="row-between">
            <h2 style={{ margin: 0 }}>Recent Enquiries</h2>
            <Link to="/dashboard/user" className="link-btn">
              View all ({enquiries?.length ?? 0})
            </Link>
          </div>
          {!enquiries ? (
            <Loader text="Loading recent enquiries…" />
          ) : enquiries.length === 0 ? (
            <p className="text-muted" style={{ margin: 0 }}>
              No enquiries sent yet.
            </p>
          ) : (
            enquiries.slice(0, 4).map((e) => (
              <div key={e.id} className="row-between" style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.45rem' }}>
                <span>
                  <strong>{e.property?.title || e.layout?.title || 'Listing'}</strong>
                </span>
                <span className="badge badge-pending">
                  {e.kind === 'site_visit' ? `Visit: ${e.visitStatus}` : 'Enquiry'}
                </span>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  );
}

function VisitorHome() {
  return (
    <div>
      {/* Section 1 – Hero */}
      <section className="ref-hero" aria-labelledby="home-hero-heading">
        <div className="ref-hero-bg" aria-hidden="true" />
        <div className="container ref-hero-inner">
          <div className="ref-hero-content">
            <div className="gold-accent-line" aria-hidden="true" />
            <span className="section-eyebrow">Verified Indian Real Estate</span>
            <h1 id="home-hero-heading" className="ref-hero-title">
              Find. List. Connect. Grow with <span>UniiHub.</span>
            </h1>
            <p className="ref-hero-sub">
              Verified properties, protected seller connections, and interactive plot maps across
              India.
            </p>
            <div className="row-actions">
              <Link to="/marketplace" className="btn btn-lg">
                Explore Marketplace
              </Link>
              <Link to="/register" className="btn btn-outline btn-lg">
                Get Started
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2 – Three key features */}
      <section className="home-section-band home-section-surface" aria-label="Key features">
        <div className="container grid grid-3">
          <div className="card-subtle row-actions" style={{ alignItems: 'center', gap: '0.9rem' }}>
            <span className="trust-icon">
              <IconShield size={20} />
            </span>
            <div>
              <strong style={{ display: 'block', color: 'var(--dark)' }}>Verified Properties</strong>
              <small className="text-muted">Find verified property listings.</small>
            </div>
          </div>

          <div className="card-subtle row-actions" style={{ alignItems: 'center', gap: '0.9rem' }}>
            <span className="trust-icon">
              <IconLock size={20} />
            </span>
            <div>
              <strong style={{ display: 'block', color: 'var(--dark)' }}>
                Direct &amp; Secure Connections
              </strong>
              <small className="text-muted">Connect through protected contact access.</small>
            </div>
          </div>

          <div className="card-subtle row-actions" style={{ alignItems: 'center', gap: '0.9rem' }}>
            <span className="trust-icon">
              <IconMap size={20} />
            </span>
            <div>
              <strong style={{ display: 'block', color: 'var(--dark)' }}>
                Interactive Plot Maps
              </strong>
              <small className="text-muted">Explore plot layouts visually.</small>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3 – Two main audience cards */}
      <section className="home-section-band home-section-beige" aria-labelledby="audience-heading">
        <div className="container stack">
          <div>
            <span className="section-eyebrow">Built for Every Journey</span>
            <h2 id="audience-heading" style={{ margin: 0 }}>
              Choose Your Path on UniiHub
            </h2>
          </div>
          <div className="grid grid-2">
            <article className="audience-card">
              <div className="audience-card-media">
                <img
                  src="/images/apartment-2.jpg"
                  alt="Bright modern apartment building for property seekers"
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div className="stack-tight" style={{ padding: '1.35rem' }}>
                <span className="section-eyebrow" style={{ marginBottom: 0 }}>
                  Buyers &amp; Tenants
                </span>
                <h3 style={{ margin: 0 }}>For Property Seekers</h3>
                <ul className="pricing-feature-list">
                  <li>
                    <span className="pricing-check">✓</span>
                    <Link to="/properties?listingType=sale">Buy properties</Link>
                  </li>
                  <li>
                    <span className="pricing-check">✓</span>
                    <Link to="/properties?listingType=rent">Find rental properties</Link>
                  </li>
                  <li>
                    <span className="pricing-check">✓</span>
                    <Link to="/layouts">Explore projects and plots</Link>
                  </li>
                </ul>
                <div>
                  <Link to="/properties" className="btn">
                    Explore Properties
                  </Link>
                </div>
              </div>
            </article>

            <article className="audience-card">
              <div className="audience-card-media">
                <img
                  src="/images/villa-2.jpg"
                  alt="Modern villa for owners and brokers listing on UniiHub"
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div className="stack-tight" style={{ padding: '1.35rem' }}>
                <span className="section-eyebrow" style={{ marginBottom: 0 }}>
                  Property Sellers
                </span>
                <h3 style={{ margin: 0 }}>For Owners &amp; Brokers</h3>
                <ul className="pricing-feature-list">
                  <li>
                    <span className="pricing-check">✓</span>
                    <span>List properties</span>
                  </li>
                  <li>
                    <span className="pricing-check">✓</span>
                    <span>Receive buyer enquiries</span>
                  </li>
                  <li>
                    <span className="pricing-check">✓</span>
                    <span>Manage leads, follow-ups and site visits through CRM</span>
                  </li>
                </ul>
                <div>
                  <Link to="/register" className="btn">
                    List Your Property
                  </Link>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Section 4 – How It Works: Discover -> Connect -> Visit */}
      <section className="home-section-band home-section-dark" aria-labelledby="how-heading">
        <div className="container stack">
          <div>
            <span className="section-eyebrow">Simple 3-Step Flow</span>
            <h2 id="how-heading" style={{ margin: 0 }}>
              How It Works
            </h2>
          </div>
          <div className="grid grid-3">
            <div className="how-step-card">
              <div className="row-actions" style={{ alignItems: 'center' }}>
                <span className="how-step-num">01</span>
                <strong>Discover</strong>
              </div>
              <small style={{ color: 'rgba(253, 252, 247, 0.78)', lineHeight: 1.5 }}>
                Browse verified listings, locality summaries, and plain plot layouts without an
                account.
              </small>
            </div>

            <div className="how-step-card">
              <div className="row-actions" style={{ alignItems: 'center' }}>
                <span className="how-step-num">02</span>
                <strong>Connect</strong>
              </div>
              <small style={{ color: 'rgba(253, 252, 247, 0.78)', lineHeight: 1.5 }}>
                Send a free enquiry or unlock verified seller contacts and exact location safely.
              </small>
            </div>

            <div className="how-step-card">
              <div className="row-actions" style={{ alignItems: 'center' }}>
                <span className="how-step-num">03</span>
                <strong>Visit</strong>
              </div>
              <small style={{ color: 'rgba(253, 252, 247, 0.78)', lineHeight: 1.5 }}>
                Schedule site visits directly and track plot holds or follow-ups in one place.
              </small>
            </div>
          </div>
        </div>
      </section>

      {/* Section 5 – Plans (from shared PLANS config) */}
      <section id="plans" className="home-section-band home-section-cream" aria-labelledby="plans-heading">
        <div className="container stack">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <span className="section-eyebrow">For Property Owners &amp; Brokers</span>
              <h2 id="plans-heading" style={{ marginBottom: '0.2rem' }}>
                Simple, Transparent Plans
              </h2>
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
                <Link to="/register" className="btn btn-outline">
                  Get Started Free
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
                <Link to="/register" className="btn">
                  Create Account &amp; Upgrade →
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Section 6 – Featured Owners & Brokers (Dev-only Demo Profiles) */}
      {import.meta.env.DEV && (
        <section className="home-section-band home-section-surface" aria-labelledby="sellers-heading">
          <div className="container stack">
            <div className="row-between">
              <div>
                <span className="section-eyebrow">Local Development Samples</span>
                <h2 id="sellers-heading" style={{ marginBottom: '0.2rem' }}>
                  Featured Owners &amp; Brokers
                </h2>
                <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
                  Demo sample profiles for local testing — not live verified accounts.
                </p>
              </div>
              <span className="badge badge-pending">Demo Sample Profiles</span>
            </div>

            <div className="grid grid-3">
              {DEV_DEMO_SELLERS.map((seller) => (
                <article key={seller.id} className="card seller-profile-card stack-tight">
                  <div className="row-actions" style={{ alignItems: 'center', gap: '0.85rem' }}>
                    {seller.photo ? (
                      <img
                        src={seller.photo}
                        alt={seller.name}
                        style={{
                          width: '64px',
                          height: '64px',
                          borderRadius: '50%',
                          objectFit: 'cover',
                          border: '2px solid var(--beige)',
                          flexShrink: 0,
                        }}
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <div
                        style={{
                          width: '64px',
                          height: '64px',
                          borderRadius: '50%',
                          background: 'var(--beige)',
                          color: 'var(--primary-strong)',
                          display: 'grid',
                          placeItems: 'center',
                          fontWeight: 700,
                          fontSize: '1rem',
                          flexShrink: 0,
                        }}
                        aria-hidden="true"
                      >
                        {seller.initials || 'SB'}
                      </div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div className="row-actions" style={{ gap: '0.35rem', flexWrap: 'wrap' }}>
                        <span className="role-tag">{seller.roleLabel}</span>
                        <span className="badge badge-pending">Demo</span>
                      </div>
                      <h3 style={{ margin: '0.25rem 0 0', fontSize: '1rem' }}>{seller.name}</h3>
                      <small className="text-muted">{seller.locality}</small>
                    </div>
                  </div>

                  <VerificationBadges badges={seller.verificationBadges} compact />
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

export default function HomePage() {
  const { user } = useAuth();
  const { hash } = useLocation();

  useEffect(() => {
    if (hash === '#plans') {
      const el = document.getElementById('plans');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [hash]);

  if (user) {
    const isSellerOrAdmin =
      isAnyAdminUser(user) ||
      user.roles?.some((r) => [ROLES.OWNER, ROLES.BROKER].includes(r));
    if (isSellerOrAdmin) {
      return <Navigate to={hash === '#plans' ? `${homeDashboardFor(user)}/plans` : homeDashboardFor(user)} replace />;
    }
    return <UserHome user={user} />;
  }

  return <VisitorHome />;
}
