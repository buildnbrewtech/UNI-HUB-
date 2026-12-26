import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import Loader from '../../components/Loader.jsx';
import VerificationBadges from '../../components/VerificationBadges.jsx';
import { propertyApi } from './api.js';
import { formatPrice } from './format.js';

export default function PropertyComparePage() {
  const [params] = useSearchParams();
  const ids = params.get('ids') || '';
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setItems(null);
    setError(null);
    propertyApi.compare(ids).then(setItems).catch(setError);
  }, [ids]);

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <Link to="/properties" className="back-link">
            ← Back to properties
          </Link>
          <h1>Side-by-side comparison</h1>
        </div>
      </div>

      <ErrorMessage error={error} />
      {!items && !error && <Loader text="Loading comparison…" />}

      {items && items.length === 0 && (
        <EmptyState
          title="Select at least 2 live properties to compare"
          action={
            <Link to="/properties" className="btn">
              Browse Properties
            </Link>
          }
        />
      )}

      {items && items.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Detail</th>
                {items.map((p) => (
                  <th key={p.id}>
                    <Link to={`/properties/${p.id}`}>{p.title}</Link>
                    {p.isSponsored && (
                      <div>
                        <span className="badge badge-sponsored">Sponsored</span>
                      </div>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Price / Rent</strong></td>
                {items.map((p) => (
                  <td key={p.id}>
                    <strong className="price">{formatPrice(p.price, p.listingType)}</strong>
                  </td>
                ))}
              </tr>
              <tr>
                <td><strong>Locality &amp; City</strong></td>
                {items.map((p) => (
                  <td key={p.id}>{p.locality}, {p.city}</td>
                ))}
              </tr>
              <tr>
                <td><strong>Listed By</strong></td>
                {items.map((p) => (
                  <td key={p.id}>
                    <span className="role-tag">{p.listedByRole}</span>
                  </td>
                ))}
              </tr>
              <tr>
                <td><strong>Size &amp; BHK</strong></td>
                {items.map((p) => (
                  <td key={p.id}>
                    {p.area != null ? `${Number(p.area).toLocaleString('en-IN')} sq ft` : '—'} ·{' '}
                    {p.bedrooms != null ? `${p.bedrooms} BHK` : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td><strong>Deposit</strong></td>
                {items.map((p) => (
                  <td key={p.id}>{p.deposit != null ? formatPrice(p.deposit, 'sale') : '—'}</td>
                ))}
              </tr>
              <tr>
                <td><strong>Furnishing &amp; Facing</strong></td>
                {items.map((p) => (
                  <td key={p.id}>
                    {p.furnishing ? p.furnishing.replace(/_/g, ' ') : '—'} ·{' '}
                    {p.facing ? p.facing.replace(/_/g, ' ') : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td><strong>Available From</strong></td>
                {items.map((p) => (
                  <td key={p.id}>
                    {p.availableFrom ? new Date(p.availableFrom).toLocaleDateString() : 'Immediate'}
                  </td>
                ))}
              </tr>
              <tr>
                <td><strong>Checks Passed</strong></td>
                {items.map((p) => (
                  <td key={p.id}>
                    <VerificationBadges badges={p.verificationBadges} compact showEmptyHint />
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
