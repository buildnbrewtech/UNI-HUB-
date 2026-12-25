import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Loader from '../../components/Loader.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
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
          <h1>Compare properties</h1>
        </div>
      </div>

      <ErrorMessage error={error} />
      {!items && !error && <Loader />}

      {items && items.length > 0 && (
        <div className="table-wrap">
          <table className="table compare-table">
            <thead>
              <tr>
                <th>Attribute</th>
                {items.map((p) => (
                  <th key={p.id}>
                    <Link to={`/properties/${p.id}`}>{p.title}</Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Area & City</strong></td>
                {items.map((p) => (
                  <td key={p.id}>{p.locality}, {p.city}</td>
                ))}
              </tr>
              <tr>
                <td><strong>Type / For</strong></td>
                {items.map((p) => (
                  <td key={p.id}>{p.type} · {p.listingType}</td>
                ))}
              </tr>
              <tr>
                <td><strong>Price / Rent</strong></td>
                {items.map((p) => (
                  <td key={p.id}>{formatPrice(p.price, p.listingType)}</td>
                ))}
              </tr>
              <tr>
                <td><strong>Deposit</strong></td>
                {items.map((p) => (
                  <td key={p.id}>{p.deposit != null ? formatPrice(p.deposit, 'sale') : '—'}</td>
                ))}
              </tr>
              <tr>
                <td><strong>Area (sq ft)</strong></td>
                {items.map((p) => (
                  <td key={p.id}>{p.area ?? '—'}</td>
                ))}
              </tr>
              <tr>
                <td><strong>Bedrooms / Bathrooms</strong></td>
                {items.map((p) => (
                  <td key={p.id}>{p.bedrooms ?? '—'} / {p.bathrooms ?? '—'}</td>
                ))}
              </tr>
              <tr>
                <td><strong>Furnishing</strong></td>
                {items.map((p) => (
                  <td key={p.id}>{p.furnishing ? p.furnishing.replace(/_/g, ' ') : '—'}</td>
                ))}
              </tr>
              <tr>
                <td><strong>Facing</strong></td>
                {items.map((p) => (
                  <td key={p.id}>{p.facing ? p.facing.replace(/_/g, ' ') : '—'}</td>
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
                <td><strong>Verifications</strong></td>
                {items.map((p) => (
                  <td key={p.id}>
                    {[
                      p.verificationBadges?.mobile && 'Mobile',
                      p.verificationBadges?.identity && 'ID',
                      p.verificationBadges?.documents && 'Docs',
                      p.verificationBadges?.siteVisit && 'Site Visit',
                    ]
                      .filter(Boolean)
                      .join(', ') || 'Pending'}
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
