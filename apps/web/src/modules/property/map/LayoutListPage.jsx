import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { resolveApiUrl } from '../../../lib/apiClient.js';
import Button from '../../../components/Button.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import ErrorMessage from '../../../components/ErrorMessage.jsx';
import { IconMap, IconMapPin, IconSearch } from '../../../components/Icons.jsx';
import Loader from '../../../components/Loader.jsx';
import { DEV_DEMO_LAYOUTS, IS_DEV_MODE } from '../demoFallback.js';
import { formatPrice } from '../format.js';
import PlainLayoutSvg from './PlainLayoutSvg.jsx';
import { plotMapApi } from './api.js';

export default function LayoutListPage() {
  const [params, setParams] = useSearchParams();
  const [liveLayouts, setLiveLayouts] = useState(null);
  const [cityFilter, setCityFilter] = useState(params.get('city') || '');
  const [queryFilter, setQueryFilter] = useState(params.get('q') || '');
  const [showDevSamples, setShowDevSamples] = useState(IS_DEV_MODE);
  const [error, setError] = useState(null);

  const loadLayouts = useCallback(() => {
    setLiveLayouts(null);
    setError(null);
    plotMapApi
      .listPublic(cityFilter.trim() ? { city: cityFilter.trim() } : undefined)
      .then((res) => setLiveLayouts(res.layouts || []))
      .catch((err) => {
        setError(err);
        setLiveLayouts([]);
      });
  }, [cityFilter]);

  useEffect(() => {
    loadLayouts();
  }, [loadLayouts]);

  const layouts = useMemo(() => {
    if (liveLayouts === null) return null;
    const q = queryFilter.trim().toLowerCase();
    const cityQ = cityFilter.trim().toLowerCase();

    const filterFn = (l) => {
      if (cityQ && !String(l.city || '').toLowerCase().includes(cityQ)) return false;
      if (
        q &&
        !`${l.title || ''} ${l.locality || ''} ${l.city || ''} ${l.developerName || ''}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    };

    const realFiltered = liveLayouts.filter(filterFn);
    if (!IS_DEV_MODE || !showDevSamples) return realFiltered;

    const devFiltered = DEV_DEMO_LAYOUTS.filter(filterFn);
    return [
      ...realFiltered,
      ...devFiltered.filter((d) => !realFiltered.some((r) => r.id === d.id)),
    ];
  }, [liveLayouts, cityFilter, queryFilter, showDevSamples]);

  const handleSearch = (e) => {
    e.preventDefault();
    const next = new URLSearchParams();
    if (cityFilter.trim()) next.set('city', cityFilter.trim());
    if (queryFilter.trim()) next.set('q', queryFilter.trim());
    setParams(next);
  };

  return (
    <div className="stack">
      <section className="results-hero-bar card stack-tight">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <div className="row-actions" style={{ fontSize: 'var(--text-xs)', marginBottom: '0.2rem' }}>
              <Link to="/marketplace" className="link-btn">
                Marketplace
              </Link>
              <span className="text-muted">/</span>
              <span className="text-muted">Verified Plotted Projects</span>
            </div>
            <h1 style={{ margin: 0 }}>Plotted Developments &amp; Interactive Layouts</h1>
            <p className="text-muted" style={{ margin: '0.2rem 0 0', fontSize: 'var(--text-sm)' }}>
              Explore UniiHub-verified plotted projects with live plot inventory, dimensions,
              amenities, and interactive maps.
            </p>
          </div>

          {IS_DEV_MODE && (
            <label
              className="row-actions"
              style={{ fontSize: 'var(--text-xs)', cursor: 'pointer', color: 'var(--text-muted)' }}
            >
              <input
                type="checkbox"
                checked={showDevSamples}
                onChange={(e) => setShowDevSamples(e.target.checked)}
              />
              <span>Include Dev Preview projects</span>
            </label>
          )}
        </div>

        <form onSubmit={handleSearch} className="row-actions" style={{ flexWrap: 'wrap', paddingTop: '0.35rem' }}>
          <div className="input-icon-field" style={{ flex: '1 1 240px' }}>
            <IconSearch size={15} />
            <input
              aria-label="Search project or developer"
              placeholder="Search project, locality or developer…"
              value={queryFilter}
              onChange={(e) => setQueryFilter(e.target.value)}
            />
          </div>
          <div className="input-icon-field" style={{ flex: '0 1 210px' }}>
            <IconMapPin size={15} />
            <input
              aria-label="Filter by city"
              placeholder="City (e.g. Nagpur, Pune)"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
            />
          </div>
          <Button type="submit" size="sm">
            Filter Projects
          </Button>
          {(cityFilter || queryFilter) && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setCityFilter('');
                setQueryFilter('');
                setParams(new URLSearchParams());
              }}
            >
              Reset
            </Button>
          )}
        </form>
      </section>

      {error && (
        <div className="card stack-tight">
          <ErrorMessage error={error} />
          <div>
            <Button type="button" variant="outline" size="sm" onClick={loadLayouts}>
              Retry Live API
            </Button>
          </div>
        </div>
      )}

      {!layouts && !error && <Loader cards={3} text="Loading plotted projects…" />}

      {layouts && layouts.length === 0 && (
        <EmptyState
          title="No verified plot projects match your search"
          description="Try clearing city filters or browse individual plot listings."
          action={
            <Link to="/properties?category=plots" className="btn">
              Browse Plot Listings
            </Link>
          }
        />
      )}

      {layouts && layouts.length > 0 && (
        <div className="grid grid-3">
          {layouts.map((l) => {
            const cover = resolveApiUrl(l.photos?.[0]?.url) || l.coverImage || null;
            const totalPlots = l.counts?.total || l.estimatedPlots || 0;
            const availPlots = l.counts?.available ?? 0;
            const priceText = l.priceRange
              ? `${formatPrice(l.priceRange.min, 'sale')} – ${formatPrice(l.priceRange.max, 'sale')}`
              : 'View Plot Prices';

            return (
              <article key={l.id} className="card property-card">
                <Link to={`/layouts/${l.id}`} className="property-card-link">
                  {cover ? (
                    <div className="property-image">
                      <img src={cover} alt={l.title} loading="lazy" decoding="async" />
                      <div className="card-ribbon-top">
                        <span className="badge badge-approved">
                          <IconMap size={12} /> Verified Layout
                        </span>
                        {l.isFeatured && (
                          <span className="promo-pill promo-pill-featured">Featured</span>
                        )}
                        {l.isDemoFallback && (
                          <span className="badge badge-pending">Dev Preview</span>
                        )}
                      </div>
                      <span className="card-media-count">
                        {availPlots} / {totalPlots} Plots Available
                      </span>
                    </div>
                  ) : (
                    <div style={{ padding: '0.75rem', background: 'var(--background)' }}>
                      <PlainLayoutSvg plots={l.plots} compact />
                    </div>
                  )}

                  <div className="property-body">
                    <div className="row-between" style={{ alignItems: 'baseline' }}>
                      <p className="price" style={{ fontSize: '1.12rem' }}>
                        {priceText}
                      </p>
                      <span className="role-tag">
                        {l.listedByRole === 'broker' ? 'Broker' : 'Developer'}
                      </span>
                    </div>

                    <h3 className="property-title">{l.title}</h3>

                    <p className="property-location-line">
                      <IconMapPin size={14} />
                      <span>
                        {l.locality}, {l.city}
                      </span>
                    </p>

                    <div className="property-spec-pills">
                      <span className="spec-pill">{totalPlots} Plots</span>
                      {l.areaRange && (
                        <span className="spec-pill">
                          {l.areaRange.min.toLocaleString('en-IN')}–
                          {l.areaRange.max.toLocaleString('en-IN')} sq ft
                        </span>
                      )}
                      <span className="spec-pill">{l.holdHours || 24}h Timed Hold</span>
                    </div>

                    <div className="property-card-cta-row">
                      <small className="text-muted">
                        {l.developerName || 'Interactive Plot Map'}
                      </small>
                      <span className="property-view-cta">View Project →</span>
                    </div>
                  </div>
                </Link>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
