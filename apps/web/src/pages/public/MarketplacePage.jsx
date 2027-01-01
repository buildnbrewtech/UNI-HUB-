import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MAX_COMPARE_PROPERTIES, PROPERTY_TYPES, ROLES } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import Button from '../../components/Button.jsx';
import {
  IconHome,
  IconMap,
  IconMapPin,
  IconSearch,
  IconShield,
} from '../../components/Icons.jsx';
import Loader from '../../components/Loader.jsx';
import {
  DEV_DEMO_LAYOUTS,
  DEV_DEMO_PROPERTIES,
  IS_DEV_MODE,
} from '../../modules/property/demoFallback.js';
import { formatPrice } from '../../modules/property/format.js';
import { PropertyCard, propertyApi } from '../../modules/property/index.js';
import { plotMapApi } from '../../modules/property/map/api.js';

const PRIMARY_CATEGORIES = [
  {
    key: 'residential',
    name: 'Residential',
    desc: 'Apartments, villas & independent family homes',
    img: '/images/apartment.jpg',
    to: '/properties?category=residential',
  },
  {
    key: 'commercial',
    name: 'Commercial',
    desc: 'Offices, high-street showrooms & retail spaces',
    img: '/images/commercial-2.jpg',
    to: '/properties?category=commercial',
  },
  {
    key: 'plots',
    name: 'Plots & Land',
    desc: 'Sanctioned NA residential & investment plots',
    img: '/images/plot.jpg',
    to: '/properties?category=plots',
  },
  {
    key: 'apartment',
    name: 'Apartments & Flats',
    desc: '2, 3 & 4 BHK gated community residences',
    img: '/images/apartment-3.jpg',
    to: '/properties?type=apartment',
  },
  {
    key: 'villa',
    name: 'Luxury Villas',
    desc: 'Standalone duplex villas with private lawns',
    img: '/images/villa.jpg',
    to: '/properties?type=villa',
  },
  {
    key: 'projects',
    name: 'Plotted Projects',
    desc: 'Interactive GeoJSON layouts & live availability',
    img: '/images/villa-2.jpg',
    to: '/layouts',
  },
];

const BUDGET_PRESETS_SALE = [
  { label: 'Any Budget', min: '', max: '' },
  { label: 'Under ₹45 Lakh', min: '', max: '4500000' },
  { label: '₹45L – ₹90L', min: '4500000', max: '9000000' },
  { label: '₹90L – ₹1.6 Cr', min: '9000000', max: '16000000' },
  { label: '₹1.6 Cr+', min: '16000000', max: '' },
];

const BUDGET_PRESETS_RENT = [
  { label: 'Any Monthly Rent', min: '', max: '' },
  { label: 'Under ₹20,000', min: '', max: '20000' },
  { label: '₹20,000 – ₹40,000', min: '20000', max: '40000' },
  { label: '₹40,000 – ₹75,000', min: '40000', max: '75000' },
  { label: '₹75,000+', min: '75000', max: '' },
];

export default function MarketplacePage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const defaultIntent =
    user?.roles?.includes(ROLES.USER) && user.preferences?.user?.intent === 'rent'
      ? 'rent'
      : 'sale';

  const [heroMode, setHeroMode] = useState(defaultIntent);
  const [heroKeyword, setHeroKeyword] = useState('');
  const [heroLocation, setHeroLocation] = useState('');
  const [heroType, setHeroType] = useState('');
  const [heroBudgetIdx, setHeroBudgetIdx] = useState('0');

  const [liveProperties, setLiveProperties] = useState(null);
  const [liveMatches, setLiveMatches] = useState([]);
  const [liveLayouts, setLiveLayouts] = useState(null);
  const [error, setError] = useState(null);
  const [compareIds, setCompareIds] = useState([]);

  const isCustomer = Boolean(user?.roles?.includes(ROLES.USER));

  const loadMarketplace = useCallback(() => {
    setError(null);
    Promise.all([
      propertyApi.list({ limit: 24, sort: 'newest' }),
      plotMapApi.listPublic().catch(() => ({ layouts: [] })),
      isCustomer ? propertyApi.matches().catch(() => []) : Promise.resolve([]),
    ])
      .then(([propRes, layoutRes, matchRes]) => {
        setLiveProperties(propRes?.items || []);
        setLiveLayouts(layoutRes?.layouts || []);
        setLiveMatches(Array.isArray(matchRes) ? matchRes : []);
      })
      .catch((err) => {
        setError(err);
        setLiveProperties([]);
        setLiveLayouts([]);
      });
  }, [isCustomer]);

  useEffect(() => {
    loadMarketplace();
  }, [loadMarketplace]);

  const budgetPresets = heroMode === 'rent' ? BUDGET_PRESETS_RENT : BUDGET_PRESETS_SALE;

  const handleHeroSearch = (e) => {
    e.preventDefault();
    if (heroMode === 'projects') {
      const qs = new URLSearchParams();
      if (heroLocation.trim()) qs.set('city', heroLocation.trim());
      if (heroKeyword.trim()) qs.set('q', heroKeyword.trim());
      const query = qs.toString();
      navigate(query ? `/layouts?${query}` : '/layouts');
      return;
    }

    const qs = new URLSearchParams();
    if (heroMode === 'sale' || heroMode === 'rent') qs.set('listingType', heroMode);
    const combinedQuery = [heroKeyword.trim(), heroLocation.trim()].filter(Boolean).join(' ');
    if (heroKeyword.trim()) qs.set('q', heroKeyword.trim());
    if (heroLocation.trim()) {
      // Support both city and locality discovery seamlessly via q or city
      if (!heroKeyword.trim()) qs.set('q', heroLocation.trim());
      else qs.set('q', combinedQuery);
    }
    if (heroType) qs.set('type', heroType);
    const b = budgetPresets[Number(heroBudgetIdx)] || budgetPresets[0];
    if (b?.min) qs.set('minPrice', b.min);
    if (b?.max) qs.set('maxPrice', b.max);
    navigate(`/properties?${qs.toString()}`);
  };

  const toggleCompare = (id) => {
    setCompareIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < MAX_COMPARE_PROPERTIES
          ? [...prev, id]
          : prev,
    );
  };

  // Combine real database records first; in development ONLY, supplement empty/sparse sections
  // with clearly badged `isDemoFallback: true` placeholder listings so local testing looks complete.
  const {
    featuredList,
    sponsoredList,
    recommendedList,
    newestList,
    projectList,
    hasDevPlaceholders,
  } = useMemo(() => {
    if (liveProperties === null) {
      return {
        featuredList: [],
        sponsoredList: [],
        recommendedList: [],
        newestList: [],
        projectList: [],
        hasDevPlaceholders: false,
      };
    }

    const realItems = liveProperties;
    const devPool = IS_DEV_MODE ? DEV_DEMO_PROPERTIES : [];
    const combined =
      realItems.length >= 8
        ? realItems
        : [...realItems, ...devPool.filter((d) => !realItems.some((r) => r.id === d.id))];

    const featured = [
      ...realItems.filter((p) => p.isFeatured && !p.isSponsored),
      ...devPool.filter((d) => d.isFeatured),
    ].slice(0, 6);

    const sponsored = [
      ...realItems.filter((p) => p.isSponsored),
      ...devPool.filter((d) => d.isSponsored),
    ].slice(0, 3);

    const recommendedSource =
      liveMatches.length > 0
        ? liveMatches
        : [
            ...realItems.filter(
              (p) => p.verificationBadges?.identity && p.verificationBadges?.mobile,
            ),
            ...devPool.filter((d) => d.isRecommendedDemo),
          ];
    const recommended = recommendedSource.slice(0, 3);

    const newest = [...combined]
      .sort(
        (a, b) =>
          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
      )
      .slice(0, 6);

    const realLayouts = liveLayouts || [];
    const projects =
      realLayouts.length >= 3
        ? realLayouts.slice(0, 3)
        : [...realLayouts, ...(IS_DEV_MODE ? DEV_DEMO_LAYOUTS : [])].slice(0, 3);

    const usingDev =
      IS_DEV_MODE &&
      (featured.some((x) => x.isDemoFallback) ||
        sponsored.some((x) => x.isDemoFallback) ||
        projects.some((x) => x.isDemoFallback));

    return {
      featuredList: featured,
      sponsoredList: sponsored,
      recommendedList: recommended,
      newestList: newest,
      projectList: projects,
      hasDevPlaceholders: usingDev,
    };
  }, [liveProperties, liveLayouts, liveMatches]);

  const isLoading = liveProperties === null;

  return (
    <div className="mp-page mp-fullwidth">
      {/* A. HERO SECTION */}
      <section className="mp-hero mp-hero-bleed">
        <img
          src="/images/hero.jpg"
          alt="Warm contemporary Indian residence on UniiHub Marketplace"
          className="mp-hero-bg"
        />
        <div className="mp-hero-scrim" aria-hidden="true" />
        <div className="mp-container mp-hero-inner">
          <div className="mp-hero-copy">
            <span className="mp-hero-pill">
              <IconShield size={14} /> UniiHub Property Discovery Marketplace
            </span>
            <h1>
              Discover Verified Homes,
              <br />
              <span>Commercial Spaces &amp; Plotted Projects.</span>
            </h1>
            <p>
              Browse verified listings across residential, commercial, and plotted developments —
              with protected seller contacts and interactive GeoJSON plot maps.
            </p>
          </div>

          <div className="mp-search-card">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <div className="mp-seg-tabs" role="tablist" aria-label="Marketplace mode">
                {[
                  { id: 'sale', label: 'Buy Properties' },
                  { id: 'rent', label: 'Rent Properties' },
                  { id: 'projects', label: 'Projects & Plot Layouts' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={heroMode === tab.id}
                    className={`mp-seg-btn ${heroMode === tab.id ? 'active' : ''}`}
                    onClick={() => {
                      setHeroMode(tab.id);
                      setHeroBudgetIdx('0');
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="row-actions" style={{ fontSize: 'var(--text-xs)' }}>
                <Link to="/properties?listingType=sale" className="link-btn">
                  All Buy →
                </Link>
                <span className="text-muted">·</span>
                <Link to="/properties?listingType=rent" className="link-btn">
                  All Rent →
                </Link>
                <span className="text-muted">·</span>
                <Link to="/layouts" className="link-btn">
                  All Projects →
                </Link>
              </div>
            </div>

            <form className="mp-search-grid-5" onSubmit={handleHeroSearch}>
              <div className="mp-input-wrap">
                <IconSearch size={16} />
                <input
                  type="text"
                  aria-label="Search property, title or keyword"
                  placeholder={
                    heroMode === 'projects'
                      ? 'Project or layout name…'
                      : 'Search property, BHK or keyword…'
                  }
                  value={heroKeyword}
                  onChange={(e) => setHeroKeyword(e.target.value)}
                />
              </div>

              <div className="mp-input-wrap">
                <IconMapPin size={16} />
                <input
                  type="text"
                  aria-label="Search city or locality"
                  placeholder="Location (e.g. Nagpur, Wardha Rd, Pune)"
                  value={heroLocation}
                  onChange={(e) => setHeroLocation(e.target.value)}
                />
              </div>

              {heroMode !== 'projects' && (
                <>
                  <select
                    aria-label="Property type"
                    className="mp-select"
                    value={heroType}
                    onChange={(e) => setHeroType(e.target.value)}
                  >
                    <option value="">All Property Types</option>
                    {PROPERTY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t.charAt(0).toUpperCase() + t.slice(1)}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Budget range"
                    className="mp-select"
                    value={heroBudgetIdx}
                    onChange={(e) => setHeroBudgetIdx(e.target.value)}
                  >
                    {budgetPresets.map((b, i) => (
                      <option key={b.label} value={String(i)}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </>
              )}

              <button type="submit" className="mp-search-submit">
                <IconSearch size={17} />
                <span>Search</span>
              </button>
            </form>
          </div>
        </div>
      </section>

      <div className="mp-container stack" style={{ gap: '3.25rem' }}>
        {hasDevPlaceholders && (
          <div className="info-callout row-between" style={{ flexWrap: 'wrap' }}>
            <div className="row-actions">
              <span className="info-callout-dot" aria-hidden="true">
                i
              </span>
              <span>
                <strong>Local Development Preview:</strong> Live database listings are shown first;
                items badged <strong>Dev Preview</strong> are temporary development-only sample
                records and never appear in production builds.
              </span>
            </div>
            {error && (
              <Button type="button" size="sm" variant="outline" onClick={loadMarketplace}>
                Retry Live API
              </Button>
            )}
          </div>
        )}

        {compareIds.length >= 2 && (
          <div className="compare-bar card">
            <span>
              <strong>{compareIds.length}</strong> properties selected for side-by-side comparison
            </span>
            <Link to={`/properties/compare?ids=${compareIds.join(',')}`} className="btn btn-sm">
              Compare Properties →
            </Link>
          </div>
        )}

        {/* B. PROPERTY CATEGORIES */}
        <section className="mp-section">
          <div className="mp-section-head">
            <div>
              <span className="mp-eyebrow">Browse by Category</span>
              <h2>Explore Property Categories</h2>
            </div>
            <Link to="/properties" className="btn btn-outline btn-sm">
              All Properties →
            </Link>
          </div>

          <div className="mp-cat-grid">
            {PRIMARY_CATEGORIES.map((cat) => (
              <Link key={cat.key} to={cat.to} className="mp-cat-card">
                <img src={cat.img} alt={cat.name} loading="lazy" decoding="async" />
                <div className="mp-cat-overlay">
                  <strong>{cat.name}</strong>
                  <span>{cat.desc}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {isLoading && <Loader cards={6} text="Loading Marketplace listings…" />}

        {/* C. FEATURED PROPERTIES */}
        {!isLoading && featuredList.length > 0 && (
          <section className="mp-section">
            <div className="mp-section-head">
              <div>
                <span className="mp-eyebrow">Curated Showcase</span>
                <h2>Featured Properties</h2>
              </div>
              <Link to="/properties" className="btn btn-outline btn-sm">
                View All Properties →
              </Link>
            </div>
            <div className="grid grid-3">
              {featuredList.map((p) => (
                <PropertyCard
                  key={`feat-${p.id}`}
                  property={p}
                  
                  compareSelected={compareIds.includes(p.id)}
                  onToggleCompare={!p.isDemoFallback ? toggleCompare : undefined}
                />
              ))}
            </div>
          </section>
        )}

        {/* D. SPONSORED PROPERTIES */}
        {!isLoading && sponsoredList.length > 0 && (
          <section className="mp-section mp-band-warm">
            <div className="mp-section-head">
              <div>
                <span className="mp-eyebrow">Priority Partner Inventory</span>
                <h2>Sponsored Properties</h2>
              </div>
              <span className="badge badge-sponsored">Sponsored Placement</span>
            </div>
            <div className="grid grid-3">
              {sponsoredList.map((p) => (
                <PropertyCard
                  key={`spon-${p.id}`}
                  property={p}
                  compareSelected={compareIds.includes(p.id)}
                  onToggleCompare={!p.isDemoFallback ? toggleCompare : undefined}
                />
              ))}
            </div>
          </section>
        )}

        {/* E. RECOMMENDED PROPERTIES */}
        {!isLoading && recommendedList.length > 0 && (
          <section className="mp-section">
            <div className="mp-section-head">
              <div>
                <span className="mp-eyebrow">
                  {liveMatches.length > 0 ? 'Matched to Your Preferences' : 'High-Trust Picks'}
                </span>
                <h2>Recommended Properties</h2>
              </div>
              <Link
                to={isCustomer ? '/dashboard/profile?tab=preferences' : '/properties?listingType=sale'}
                className="btn btn-outline btn-sm"
              >
                {isCustomer ? 'Tune Preferences →' : 'Explore Buy Listings →'}
              </Link>
            </div>
            <div className="grid grid-3">
              {recommendedList.map((p) => (
                <PropertyCard
                  key={`rec-${p.id}`}
                  property={p}
                  
                  compareSelected={compareIds.includes(p.id)}
                  onToggleCompare={!p.isDemoFallback ? toggleCompare : undefined}
                />
              ))}
            </div>
          </section>
        )}

        {/* F. NEWLY ADDED PROPERTIES */}
        {!isLoading && newestList.length > 0 && (
          <section className="mp-section mp-band-warm">
            <div className="mp-section-head">
              <div>
                <span className="mp-eyebrow">Fresh on UniiHub</span>
                <h2>Newly Added Properties</h2>
              </div>
              <Link to="/properties?sort=newest" className="btn btn-outline btn-sm">
                See Latest Arrivals →
              </Link>
            </div>
            <div className="grid grid-3">
              {newestList.map((p) => (
                <PropertyCard
                  key={`new-${p.id}`}
                  property={p}
                  
                  compareSelected={compareIds.includes(p.id)}
                  onToggleCompare={!p.isDemoFallback ? toggleCompare : undefined}
                />
              ))}
            </div>
          </section>
        )}

        {/* G. FEATURED PROJECTS & INTERACTIVE PLOT DEVELOPMENTS */}
        <section className="mp-section">
          <div className="mp-section-head">
            <div>
              <span className="mp-eyebrow">Interactive Plot Developments</span>
              <h2>Featured Projects</h2>
            </div>
            <Link to="/layouts" className="btn btn-outline btn-sm">
              View All Projects →
            </Link>
          </div>

          {projectList.length === 0 ? (
            <div className="card row-between" style={{ flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <h3 style={{ margin: '0 0 0.25rem' }}>Verified Plotted Developments</h3>
                <p className="text-muted" style={{ margin: 0 }}>
                  Explore official plotted layouts with numbered polygons, internal roads, and
                  24-hour timed plot holds.
                </p>
              </div>
              <Link to="/layouts" className="btn btn-sm">
                Browse Projects
              </Link>
            </div>
          ) : (
            <div className="grid grid-3">
              {projectList.map((proj) => {
                const cover =
                  proj.photos?.[0]?.url || proj.coverImage || '/images/plot.jpg';
                const totalPlots = proj.counts?.total || proj.estimatedPlots || 0;
                const availPlots = proj.counts?.available ?? 0;
                const priceLabel = proj.priceRange
                  ? `${formatPrice(proj.priceRange.min, 'sale')} – ${formatPrice(proj.priceRange.max, 'sale')}`
                  : 'Plot pricing inside';

                return (
                  <article key={proj.id} className="card property-card">
                    <Link to={`/layouts/${proj.id}`} className="property-card-link">
                      <div className="property-image">
                        <img src={cover} alt={proj.title} loading="lazy" decoding="async" />
                        <div className="card-ribbon-top">
                          <span className="badge badge-approved">
                            <IconMap size={12} /> Verified Project
                          </span>
                          {proj.isFeatured && (
                            <span className="promo-pill promo-pill-featured">Featured</span>
                          )}
                          {proj.isDemoFallback && (
                            <span className="badge badge-pending">Dev Preview</span>
                          )}
                        </div>
                        <span className="card-media-count">
                          {availPlots} / {totalPlots} Plots Available
                        </span>
                      </div>

                      <div className="property-body">
                        <div className="row-between" style={{ alignItems: 'baseline' }}>
                          <p className="price" style={{ fontSize: '1.15rem' }}>
                            {priceLabel}
                          </p>
                          <span className="role-tag">
                            {proj.listedByRole === 'broker' ? 'Broker' : 'Developer'}
                          </span>
                        </div>

                        <h3 className="property-title">{proj.title}</h3>

                        <p className="property-location-line">
                          <IconMapPin size={14} />
                          <span>
                            {proj.locality}, {proj.city}
                          </span>
                        </p>

                        <div className="property-spec-pills">
                          <span className="spec-pill">{totalPlots} Plots</span>
                          {proj.areaRange && (
                            <span className="spec-pill">
                              {proj.areaRange.min.toLocaleString('en-IN')}–
                              {proj.areaRange.max.toLocaleString('en-IN')} sq ft
                            </span>
                          )}
                          <span className="spec-pill">{proj.holdHours || 24}h Hold</span>
                        </div>

                        <div className="property-card-cta-row">
                          <small className="text-muted">
                            {proj.developerName || 'Interactive Plot Layout'}
                          </small>
                          <span className="property-view-cta">Explore Project →</span>
                        </div>
                      </div>
                    </Link>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* H. MARKETPLACE CTA */}
        <section className="mp-section">
          <div className="mp-cta-warm">
            <div className="mp-cta-warm-copy">
              <span className="badge badge-sponsored" style={{ alignSelf: 'flex-start' }}>
                <IconHome size={13} /> List Properties &amp; Plot Projects on UniiHub
              </span>
              <h2>Own a property or marketing a plotted layout?</h2>
              <p>
                List homes and commercial spaces, or draw private interactive plot maps in your
                Broker Studio and submit for UniiHub Public Verification when ready.
              </p>
              <div className="row-actions" style={{ flexWrap: 'wrap', marginTop: '0.35rem' }}>
                <Link to={user ? '/dashboard' : '/register'} className="btn">
                  List Your Property
                </Link>
                <Link
                  to={user ? '/dashboard/broker/plot-map' : '/register'}
                  className="btn btn-outline"
                >
                  Open Broker Plot Studio
                </Link>
              </div>
            </div>
            <img
              src="/images/villa.jpg"
              alt="List your verified property or plot project on UniiHub"
              className="mp-cta-warm-img"
              loading="lazy"
              decoding="async"
            />
          </div>
        </section>
      </div>
    </div>
  );
}
