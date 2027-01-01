import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FURNISHING_TYPES,
  LISTING_TYPES,
  MAX_COMPARE_PROPERTIES,
  PROPERTY_TYPES,
} from '@uniihub/shared';
import Button from '../../components/Button.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import { IconGrid, IconMapPin, IconSearch } from '../../components/Icons.jsx';
import Loader from '../../components/Loader.jsx';
import PropertyCard from './PropertyCard.jsx';
import {
  IS_DEV_MODE,
  filterDevDemoProperties,
  sortPropertiesByPromotionPriority,
} from './demoFallback.js';
import { propertyApi } from './api.js';

const CATEGORY_TABS = [
  { key: '', label: 'All Properties' },
  { key: 'residential', label: 'Residential' },
  { key: 'commercial', label: 'Commercial' },
  { key: 'plots', label: 'Plots & Land' },
];

export default function PropertyListPage() {
  const [params, setParams] = useSearchParams();
  const [liveResult, setLiveResult] = useState(null);
  const [error, setError] = useState(null);
  const [showDevSamples, setShowDevSamples] = useState(IS_DEV_MODE);
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'
  const [compareIds, setCompareIds] = useState([]);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const filters = {
    q: params.get('q') || '',
    city: params.get('city') || '',
    locality: params.get('locality') || '',
    category: params.get('category') || '',
    type: params.get('type') || '',
    listingType: params.get('listingType') || '',
    furnishing: params.get('furnishing') || '',
    bedrooms: params.get('bedrooms') || '',
    minPrice: params.get('minPrice') || '',
    maxPrice: params.get('maxPrice') || '',
    minArea: params.get('minArea') || '',
    maxArea: params.get('maxArea') || '',
    sort: params.get('sort') || 'newest',
    page: params.get('page') || '1',
  };

  const loadListings = useCallback(() => {
    setLiveResult(null);
    setError(null);
    propertyApi
      .list(filters)
      .then(setLiveResult)
      .catch((err) => {
        setError(err);
        setLiveResult({ items: [], total: 0, page: 1, pages: 1 });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    loadListings();
  }, [loadListings]);

  const result = useMemo(() => {
    if (!liveResult) return null;
    if (!IS_DEV_MODE || !showDevSamples) return liveResult;

    const devRes = filterDevDemoProperties(filters);
    const liveItems = liveResult.items || [];
    if (liveItems.length >= 12) return liveResult;

    const merged = sortPropertiesByPromotionPriority(
      [...liveItems, ...devRes.items.filter((d) => !liveItems.some((r) => r.id === d.id))],
      filters.sort,
    );
    return {
      items: merged,
      total: (liveResult.total || 0) + devRes.total,
      liveTotal: liveResult.total || 0,
      devTotal: devRes.total,
      page: liveResult.page || 1,
      pages: Math.max(liveResult.pages || 1, devRes.pages || 1),
    };
  }, [liveResult, showDevSamples, params]);

  const updateFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === 'category' && value) next.delete('type');
    if (key === 'type' && value) next.delete('category');
    if (key !== 'page') next.delete('page');
    setParams(next);
  };

  const clearAllFilters = () => {
    setParams(new URLSearchParams());
  };

  const onSearchSubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const next = new URLSearchParams(params);
    for (const k of ['q', 'city', 'locality', 'minPrice', 'maxPrice', 'minArea', 'maxArea']) {
      const val = String(fd.get(k) || '').trim();
      if (val) next.set(k, val);
      else next.delete(k);
    }
    next.delete('page');
    setParams(next);
    setMobileFiltersOpen(false);
  };

  const toggleCompare = (id) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_COMPARE_PROPERTIES) return prev;
      return [...prev, id];
    });
  };

  const pageHeading = useMemo(() => {
    const txPrefix =
      filters.listingType === 'rent'
        ? 'Properties for Rent'
        : filters.listingType === 'sale'
          ? 'Properties for Sale'
          : 'Verified Properties';
    if (filters.type) {
      const tName = filters.type.charAt(0).toUpperCase() + filters.type.slice(1);
      return `${tName}s ${filters.listingType === 'rent' ? 'for Rent' : filters.listingType === 'sale' ? 'for Sale' : ''}`.trim();
    }
    if (filters.category === 'residential') return `Residential ${txPrefix}`;
    if (filters.category === 'commercial') return `Commercial ${txPrefix}`;
    if (filters.category === 'plots') return 'Residential & Investment Plots';
    return txPrefix;
  }, [filters.category, filters.type, filters.listingType]);

  const activeFilterCount = [
    filters.q,
    filters.city,
    filters.locality,
    filters.category,
    filters.type,
    filters.listingType,
    filters.furnishing,
    filters.bedrooms,
    filters.minPrice,
    filters.maxPrice,
    filters.minArea,
    filters.maxArea,
  ].filter(Boolean).length;

  return (
    <div className="stack">
      {/* Top Discovery Bar: Breadcrumb, Category Quick-Tabs, Search & View Controls */}
      <section className="results-hero-bar card stack-tight">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <div className="row-actions" style={{ marginBottom: '0.2rem', fontSize: 'var(--text-xs)' }}>
              <Link to="/marketplace" className="link-btn">
                Marketplace
              </Link>
              <span className="text-muted">/</span>
              <span className="text-muted">Property Results</span>
            </div>
            <h1 style={{ margin: 0 }}>
              {pageHeading}
              {filters.city ? ` in ${filters.city}` : ''}
            </h1>
            <p className="text-muted" style={{ margin: '0.2rem 0 0', fontSize: 'var(--text-sm)' }}>
              {result
                ? `Showing ${result.items.length} of ${result.total} matching properties · Locality shown publicly, exact street address & contacts protected.`
                : 'Searching verified properties…'}
            </p>
          </div>

          <div className="row-actions" style={{ flexWrap: 'wrap' }}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mobile-filter-trigger"
              onClick={() => setMobileFiltersOpen(true)}
            >
              Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
            </Button>

            <div className="view-toggle-group" role="group" aria-label="Layout presentation">
              <button
                type="button"
                className={`view-toggle-btn ${viewMode === 'grid' ? 'active' : ''}`}
                onClick={() => setViewMode('grid')}
                title="Grid view"
              >
                <IconGrid size={15} />
                <span>Grid</span>
              </button>
              <button
                type="button"
                className={`view-toggle-btn ${viewMode === 'list' ? 'active' : ''}`}
                onClick={() => setViewMode('list')}
                title="List view"
              >
                <span>☰ List</span>
              </button>
            </div>

            <select
              aria-label="Sort properties"
              className="results-sort-select"
              value={filters.sort}
              onChange={(e) => updateFilter('sort', e.target.value)}
            >
              <option value="newest">Sort: Newest First</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="area_desc">Area: Largest First</option>
            </select>
          </div>
        </div>

        {/* Quick Category & Buy/Rent Switcher */}
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.6rem', paddingTop: '0.35rem' }}>
          <div className="chip-group" style={{ flexWrap: 'wrap' }}>
            {CATEGORY_TABS.map((tab) => {
              const isActive = !filters.type && filters.category === tab.key;
              return (
                <button
                  key={tab.key || 'all'}
                  type="button"
                  className={`chip-btn ${isActive ? 'active' : ''}`}
                  onClick={() => updateFilter('category', tab.key)}
                >
                  {tab.label}
                </button>
              );
            })}
            <Link to="/layouts" className="chip-btn" style={{ textDecoration: 'none' }}>
              Plotted Projects →
            </Link>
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
              <span>Include Dev Preview samples</span>
            </label>
          )}
        </div>
      </section>

      {/* Left Filter Sidebar + Right Results */}
      <div className="browse-split">
        {mobileFiltersOpen && (
          <div
            className="browse-filter-backdrop"
            aria-hidden="true"
            onClick={() => setMobileFiltersOpen(false)}
          />
        )}

        <aside className={`browse-filter-sidebar ${mobileFiltersOpen ? 'open' : ''}`}>
          <form
            onSubmit={onSearchSubmit}
            className="card stack-tight"
            key={params.toString()}
            aria-label="Property filters"
          >
            <div className="row-between">
              <h3 style={{ margin: 0 }}>Search &amp; Filters</h3>
              <div className="row-actions">
                {activeFilterCount > 0 && (
                  <button type="button" className="link-btn" onClick={clearAllFilters}>
                    Reset ({activeFilterCount})
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-outline btn-sm mobile-filter-close"
                  onClick={() => setMobileFiltersOpen(false)}
                >
                  Close
                </button>
              </div>
            </div>

            <div className="field">
              <label htmlFor="f-q">Keyword / Property Title</label>
              <div className="input-icon-field">
                <IconSearch size={15} />
                <input
                  id="f-q"
                  name="q"
                  placeholder="3 BHK, villa, society…"
                  defaultValue={filters.q}
                />
              </div>
            </div>

            <div className="form-grid" style={{ gap: '0.5rem' }}>
              <div className="field">
                <label htmlFor="f-city">City</label>
                <div className="input-icon-field">
                  <IconMapPin size={14} />
                  <input
                    id="f-city"
                    name="city"
                    placeholder="Nagpur, Pune"
                    defaultValue={filters.city}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="f-locality">Locality</label>
                <input
                  id="f-locality"
                  name="locality"
                  placeholder="Wardha Rd, Baner"
                  defaultValue={filters.locality}
                />
              </div>
            </div>

            <div className="field">
              <label>Buy / Rent</label>
              <div className="segmented-toggle" style={{ width: '100%', minWidth: 0 }}>
                <button
                  type="button"
                  className={`segmented-btn ${filters.listingType === '' ? 'active' : ''}`}
                  onClick={() => updateFilter('listingType', '')}
                >
                  All
                </button>
                {LISTING_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`segmented-btn ${filters.listingType === t ? 'active' : ''}`}
                    onClick={() => updateFilter('listingType', t)}
                  >
                    {t === 'sale' ? 'Buy' : 'Rent'}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label htmlFor="f-type">Property Type</label>
              <select
                id="f-type"
                value={filters.type}
                onChange={(e) => updateFilter('type', e.target.value)}
              >
                <option value="">All Property Types</option>
                {PROPERTY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            {filters.type !== 'plot' && filters.category !== 'plots' && (
              <div className="field">
                <label htmlFor="f-bhk">Configuration (BHK)</label>
                <div className="chip-group">
                  {[
                    { val: '', label: 'Any' },
                    { val: '1', label: '1+' },
                    { val: '2', label: '2+' },
                    { val: '3', label: '3+' },
                    { val: '4', label: '4+' },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      className={`chip-btn ${filters.bedrooms === opt.val ? 'active' : ''}`}
                      onClick={() => updateFilter('bedrooms', opt.val)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="form-grid" style={{ gap: '0.5rem' }}>
              <div className="field">
                <label htmlFor="f-min">Min Price (₹)</label>
                <input
                  id="f-min"
                  name="minPrice"
                  type="number"
                  min="0"
                  placeholder="Min ₹"
                  defaultValue={filters.minPrice}
                />
              </div>
              <div className="field">
                <label htmlFor="f-max">Max Price (₹)</label>
                <input
                  id="f-max"
                  name="maxPrice"
                  type="number"
                  min="0"
                  placeholder="Max ₹"
                  defaultValue={filters.maxPrice}
                />
              </div>
            </div>

            <div className="form-grid" style={{ gap: '0.5rem' }}>
              <div className="field">
                <label htmlFor="f-min-area">Min Area (sq ft)</label>
                <input
                  id="f-min-area"
                  name="minArea"
                  type="number"
                  min="0"
                  placeholder="e.g. 1000"
                  defaultValue={filters.minArea}
                />
              </div>
              <div className="field">
                <label htmlFor="f-max-area">Max Area (sq ft)</label>
                <input
                  id="f-max-area"
                  name="maxArea"
                  type="number"
                  min="0"
                  placeholder="Any"
                  defaultValue={filters.maxArea}
                />
              </div>
            </div>

            {filters.type !== 'plot' && filters.category !== 'plots' && (
              <div className="field">
                <label htmlFor="f-furnishing">Furnishing</label>
                <select
                  id="f-furnishing"
                  value={filters.furnishing}
                  onChange={(e) => updateFilter('furnishing', e.target.value)}
                >
                  <option value="">Any Furnishing</option>
                  {FURNISHING_TYPES.map((f) => (
                    <option key={f} value={f}>
                      {f.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <Button block type="submit">
              Apply Search &amp; Filters
            </Button>
          </form>
        </aside>

        <div className="stack">
          {compareIds.length > 0 && (
            <div className="compare-bar card">
              <span>
                Compare tray: <strong>{compareIds.length}</strong> / {MAX_COMPARE_PROPERTIES}
              </span>
              <div className="row-actions">
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => setCompareIds([])}
                >
                  Clear
                </Button>
                {compareIds.length >= 2 ? (
                  <Link
                    to={`/properties/compare?ids=${compareIds.join(',')}`}
                    className="btn btn-sm"
                  >
                    Compare ({compareIds.length}) →
                  </Link>
                ) : (
                  <small className="text-muted">Select 1 more live listing</small>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="card stack-tight">
              <ErrorMessage error={error} />
              <div className="row-actions">
                <Button type="button" variant="outline" size="sm" onClick={loadListings}>
                  Retry Live API
                </Button>
              </div>
            </div>
          )}

          {!result && !error && <Loader cards={6} text="Searching verified properties…" />}

          {result?.items.length === 0 && (
            <EmptyState
              title="No properties match your selected filters"
              description="Try broadening your price/area range or clearing active filters."
              action={
                <Button variant="outline" type="button" onClick={clearAllFilters}>
                  Clear All Filters
                </Button>
              }
            />
          )}

          {result && result.items.length > 0 && (
            <div className={viewMode === 'list' ? 'property-results-list' : 'property-results-grid'}>
              {result.items.map((p) => (
                <PropertyCard
                  key={p.id}
                  property={p}
                  layout={viewMode}
                  compareSelected={compareIds.includes(p.id)}
                  onToggleCompare={!p.isDemoFallback ? toggleCompare : undefined}
                />
              ))}
            </div>
          )}

          {result?.pages > 1 && (
            <div className="pagination">
              <Button
                variant="outline"
                size="sm"
                type="button"
                disabled={result.page <= 1}
                onClick={() => updateFilter('page', String(result.page - 1))}
              >
                ← Previous
              </Button>
              <span>
                Page <strong>{result.page}</strong> of <strong>{result.pages}</strong>
              </span>
              <Button
                variant="outline"
                size="sm"
                type="button"
                disabled={result.page >= result.pages}
                onClick={() => updateFilter('page', String(result.page + 1))}
              >
                Next →
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
