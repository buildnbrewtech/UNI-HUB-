import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FURNISHING_TYPES,
  LISTING_TYPES,
  MAX_COMPARE_PROPERTIES,
  PROPERTY_TYPES,
} from '@uniihub/shared';
import Loader from '../../components/Loader.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import PropertyCard from './PropertyCard.jsx';
import { propertyApi } from './api.js';

export default function PropertyListPage() {
  const [params, setParams] = useSearchParams();
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [compareIds, setCompareIds] = useState([]);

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
          <h1>Browse properties</h1>
          <p className="text-muted">
            Verified listings with area-level location. Exact address and contacts stay protected.
          </p>
        </div>
      </div>

      <form onSubmit={onSearchSubmit} className="card stack">
        <div className="filters-grid">
          <input name="q" placeholder="Keyword (title or area)" defaultValue={filters.q} />
          <input name="city" placeholder="City (e.g. Pune)" defaultValue={filters.city} />
          <input name="locality" placeholder="Area / locality" defaultValue={filters.locality} />
          <input
            name="minPrice"
            type="number"
            min="0"
            placeholder="Min price / rent (₹)"
            defaultValue={filters.minPrice}
          />
          <input
            name="maxPrice"
            type="number"
            min="0"
            placeholder="Max price / rent (₹)"
            defaultValue={filters.maxPrice}
          />
          <button className="btn btn-sm">Apply search</button>
        </div>

        <div className="filters">
          <select
            value={filters.listingType}
            onChange={(e) => updateFilter('listingType', e.target.value)}
          >
            <option value="">Buy or rent</option>
            {LISTING_TYPES.map((t) => (
              <option key={t} value={t}>
                For {t}
              </option>
            ))}
          </select>
          <select value={filters.type} onChange={(e) => updateFilter('type', e.target.value)}>
            <option value="">All property types</option>
            {PROPERTY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            value={filters.bedrooms}
            onChange={(e) => updateFilter('bedrooms', e.target.value)}
          >
            <option value="">Any bedrooms</option>
            <option value="1">1+ BHK</option>
            <option value="2">2+ BHK</option>
            <option value="3">3+ BHK</option>
            <option value="4">4+ BHK</option>
          </select>
          <select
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
          <select value={filters.sort} onChange={(e) => updateFilter('sort', e.target.value)}>
            <option value="newest">Newest first</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </select>
        </div>
      </form>

      {compareIds.length > 0 && (
        <div className="compare-bar card">
          <span>
            Selected for comparison: <strong>{compareIds.length}</strong> / {MAX_COMPARE_PROPERTIES}
          </span>
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={() => setCompareIds([])}
            >
              Clear
            </button>
            {compareIds.length >= 2 && (
              <Link
                to={`/properties/compare?ids=${compareIds.join(',')}`}
                className="btn btn-sm"
              >
                Compare ({compareIds.length})
              </Link>
            )}
          </div>
        </div>
      )}

      <ErrorMessage error={error} />
      {!result && !error && <Loader />}
      {result?.items.length === 0 && <p>No matching live properties found.</p>}

      <div className="grid grid-3">
        {result?.items.map((p) => (
          <PropertyCard
            key={p.id}
            property={p}
            compareSelected={compareIds.includes(p.id)}
            onToggleCompare={toggleCompare}
          />
        ))}
      </div>

      {result?.pages > 1 && (
        <div className="pagination">
          <button
            className="btn btn-sm btn-outline"
            disabled={result.page <= 1}
            onClick={() => updateFilter('page', String(result.page - 1))}
          >
            Previous
          </button>
          <span>
            Page {result.page} of {result.pages}
          </span>
          <button
            className="btn btn-sm btn-outline"
            disabled={result.page >= result.pages}
            onClick={() => updateFilter('page', String(result.page + 1))}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
