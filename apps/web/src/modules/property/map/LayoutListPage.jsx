import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import EmptyState from '../../../components/EmptyState.jsx';
import ErrorMessage from '../../../components/ErrorMessage.jsx';
import Loader from '../../../components/Loader.jsx';
import PlainLayoutSvg from './PlainLayoutSvg.jsx';
import { plotMapApi } from './api.js';

export default function LayoutListPage() {
  const [layouts, setLayouts] = useState(null);
  const [cityFilter, setCityFilter] = useState('');
  const [error, setError] = useState(null);

  useEffect(() => {
    setLayouts(null);
    setError(null);
    plotMapApi
      .listPublic(cityFilter.trim() ? { city: cityFilter.trim() } : undefined)
      .then((res) => setLayouts(res.layouts || []))
      .catch(setError);
  }, [cityFilter]);

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Verified Plot Map Layouts</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            Admin-drawn residential plot projects. Public view shows plain SVG layout only; unlock
            once per project for Satellite Map &amp; direct seller contact.
          </p>
        </div>
        <div className="row-actions">
          <input
            aria-label="Filter layouts by city"
            placeholder="Filter by city (e.g. Pune)"
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            style={{
              minHeight: '40px',
              padding: '0.4rem 0.75rem',
              borderRadius: '8px',
              border: '1px solid var(--border-strong)',
              background: 'var(--surface)',
            }}
          />
        </div>
      </div>

      <ErrorMessage error={error} />
      {!layouts && !error && <Loader cards={3} text="Loading plot layouts…" />}

      {layouts && layouts.length === 0 && (
        <EmptyState
          title="No live plot layouts yet"
          description="Premium property owners and brokers can request 1 verified plot layout (up to 100 plots)."
          action={
            <Link to="/properties" className="btn">
              Browse Properties
            </Link>
          }
        />
      )}

      {layouts && layouts.length > 0 && (
        <div className="grid grid-3">
          {layouts.map((l) => (
            <article key={l.id} className="card property-card">
              <Link to={`/layouts/${l.id}`} className="property-card-link">
                <div style={{ padding: '0.75rem', background: 'var(--background)' }}>
                  <PlainLayoutSvg plots={l.plots} compact />
                </div>
                <div className="property-body">
                  <div className="row-between">
                    <span className="badge badge-approved">
                      {l.counts.available} / {l.counts.total} Available
                    </span>
                    <span className="role-tag">
                      {l.listedByRole === 'broker' ? 'Broker' : 'Owner'}
                    </span>
                  </div>
                  <h3 className="property-title">{l.title}</h3>
                  <p className="property-submeta">
                    <strong>
                      {l.locality}, {l.city}
                    </strong>{' '}
                    · {l.holdHours}h timed holds
                  </p>
                </div>
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
