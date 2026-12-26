import { useEffect, useState } from 'react';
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
import Loader from '../../components/Loader.jsx';
import PropertyCard from './PropertyCard.jsx';
import { propertyApi } from './api.js';

export default function PropertyListPage() {
  const [params, setParams] = useSearchParams();
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [compareIds, setCompareIds] = useState([]);
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const filters = {
    q: params.get('q') || '',
    city: params.get('city') || '',
    locality: params.get('locality') || '',
    type: params.get('type') || '',
    listingType: params.get('listingType') || '',
    furnishing: params.get('furnishing') || '',
    bedrooms: params.get('bedrooms') || '',
    minPrice: params.get('minPrice') || '',
    maxPrice: params.get('maxPrice') || '',
    sort: params.get('sort') || 'newest',
    page: params.get('page') || '1',
  };

  useEffect(() => {
    setResult(null);
    setError(null);
    propertyApi.list(filters).then(setResult).catch(setError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const updateFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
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
    for (const k of ['q', 'city', 'locality', 'minPrice', 'maxPrice']) {
      const val = String(fd.get(k) || '').trim();
      if (val) next.set(k, val);
      else next.delete(k);
    }
    next.delete('page');
    setParams(next);
  };

  const toggleCompare = (id) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_COMPARE_PROPERTIES) return prev;
      return [...prev, id];
    });
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Verified Properties</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            Public listings show locality only. Exact street address and contacts stay protected.
          </p>
        </div>
        {result && (
          <span className="badge badge-sponsored">{result.total} live listings</span>
        )}
      </div>

      {/* Compact Mobile-First Search & Filter Bar */}
      <form
        onSubmit={onSearchSubmit}
        className="card stack-tight"
        key={params.toString()}
        aria-label="Filter properties"
      >
        <div className="segmented-toggle" role="group" aria-label="Listing mode">
          <button
            type="button"
            className={`segmented-btn ${filters.listingType === '' ? 'active' : ''}`}
            onClick={() => updateFilter('listingType', '')}
          >
            Buy &amp; Rent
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

        <div className="filters-grid" style={{ marginTop: '0.35rem' }}>
          <input
            name="q"
            aria-label="Keyword or locality"
            placeholder="Keyword or area (e.g. Baner)"
            defaultValue={filters.q}
          />
          <input
            name="city"
            aria-label="City"
            placeholder="City (e.g. Pune)"
            defaultValue={filters.city}
          />
          <input
            name="maxPrice"
            aria-label="Maximum budget"
            type="number"
            min="0"
            placeholder="Max budget (₹)"
            defaultValue={filters.maxPrice}
          />
          <Button type="submit">Search</Button>
        </div>

        <div className="row-between" style={{ paddingTop: '0.25rem' }}>
          <button
            type="button"
            className="link-btn"
            aria-expanded={showMoreFilters}
            onClick={() => setShowMoreFilters((v) => !v)}
          >
            {showMoreFilters ? 'Hide extra filters ▲' : 'More filters (type, BHK, furnishing, sort) ▼'}
          </button>
          {params.toString() && (
            <button type="button" className="link-btn" onClick={clearAllFilters}>
              Reset filters
            </button>
          )}
        </div>

        {showMoreFilters && (
          <div className="filters-grid pref-section">
            <input
              name="locality"
              aria-label="Specific locality"
              placeholder="Locality"
              defaultValue={filters.locality}
            />
            <input
              name="minPrice"
              aria-label="Minimum budget"
              type="number"
              min="0"
              placeholder="Min budget (₹)"
              defaultValue={filters.minPrice}
            />
            <select
              aria-label="Property type"
              value={filters.type}
              onChange={(e) => updateFilter('type', e.target.value)}
            >
              <option value="">All property types</option>
              {PROPERTY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              aria-label="Minimum bedrooms"
              value={filters.bedrooms}
              onChange={(e) => updateFilter('bedrooms', e.target.value)}
            >
              <option value="">Any BHK</option>
              <option value="1">1+ BHK</option>
              <option value="2">2+ BHK</option>
              <option value="3">3+ BHK</option>
              <option value="4">4+ BHK</option>
            </select>
            <select
              aria-label="Furnishing"
              value={filters.furnishing}
              onChange={(e) => updateFilter('furnishing', e.target.value)}
            >
              <option value="">Any furnishing</option>
              {FURNISHING_TYPES.map((f) => (
                <option key={f} value={f}>
                  {f.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <select
              aria-label="Sort listings"
              value={filters.sort}
              onChange={(e) => updateFilter('sort', e.target.value)}
            >
              <option value="newest">Newest first</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
            </select>
          </div>
        )}
      </form>

      {compareIds.length > 0 && (
        <div className="compare-bar card">
          <span>
            Compare tray: <strong>{compareIds.length}</strong> / {MAX_COMPARE_PROPERTIES}
          </span>
          <div className="row-actions">
            <Button variant="outline" size="sm" type="button" onClick={() => setCompareIds([])}>
              Clear
            </Button>
            {compareIds.length >= 2 ? (
              <Link
                to={`/properties/compare?ids=${compareIds.join(',')}`}
                className="btn btn-sm"
              >
                Compare ({compareIds.length})
              </Link>
            ) : (
              <small className="text-muted">Pick 1 more</small>
            )}
          </div>
        </div>
      )}

      <ErrorMessage error={error} />
      {!result && !error && <Loader cards={6} text="Searching verified properties…" />}

      {result?.items.length === 0 && (
        <EmptyState
          title="No verified properties match these filters"
          description="Try widening your budget or clearing locality filters."
          action={
            <Button variant="outline" type="button" onClick={clearAllFilters}>
              Clear all filters
            </Button>
          }
        />
      )}

      {result && result.items.length > 0 && (
        <div className="grid grid-3">
          {result.items.map((p) => (
            <PropertyCard
              key={p.id}
              property={p}
              compareSelected={compareIds.includes(p.id)}
              onToggleCompare={toggleCompare}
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
  );
}
