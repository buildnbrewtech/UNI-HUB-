import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PROPERTY_TYPES, LISTING_TYPES } from '@uniihub/shared';
import Loader from '../../components/Loader.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import PropertyCard from './PropertyCard.jsx';
import { propertyApi } from './api.js';

export default function PropertyListPage() {
  const [params, setParams] = useSearchParams();
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const filters = {
    city: params.get('city') || '',
    type: params.get('type') || '',
    listingType: params.get('listingType') || '',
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

  const onCitySubmit = (e) => {
    e.preventDefault();
    updateFilter('city', new FormData(e.currentTarget).get('city').trim());
  };

  return (
    <>
      <h1>Properties</h1>

      <div className="filters">
        <form onSubmit={onCitySubmit} className="filter-city">
          <input name="city" placeholder="City" defaultValue={filters.city} key={filters.city} />
          <button className="btn btn-sm">Search</button>
        </form>
        <select value={filters.type} onChange={(e) => updateFilter('type', e.target.value)}>
          <option value="">All types</option>
          {PROPERTY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select value={filters.listingType} onChange={(e) => updateFilter('listingType', e.target.value)}>
          <option value="">Buy or rent</option>
          {LISTING_TYPES.map((t) => (
            <option key={t} value={t}>
              For {t}
            </option>
          ))}
        </select>
      </div>

      <ErrorMessage error={error} />
      {!result && !error && <Loader />}
      {result?.items.length === 0 && <p>No properties found.</p>}

      <div className="grid grid-3">
        {result?.items.map((p) => (
          <PropertyCard key={p.id} property={p} />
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
    </>
  );
}
