import { useState } from 'react';
import { Link } from 'react-router-dom';
import Button from './Button.jsx';

/**
 * Dismissible, one-time guided walkthrough shown on first dashboard visit.
 * Persists dismissal in localStorage per user so it never reappears once dismissed.
 */
export default function FirstTimeWalkthrough({ userId, title, steps = [] }) {
  const storageKey = userId ? `uniihub_walkthrough_dismissed_${userId}` : '';
  const [dismissed, setDismissed] = useState(() => {
    if (!storageKey || typeof localStorage === 'undefined') return false;
    return localStorage.getItem(storageKey) === '1';
  });

  if (dismissed || !steps.length) return null;

  const handleDismiss = () => {
    try {
      if (storageKey) localStorage.setItem(storageKey, '1');
    } catch {
      // ignore storage errors
    }
    setDismissed(true);
  };

  return (
    <div className="card stack-tight" style={{ borderLeft: '4px solid #AD721F' }}>
      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <span className="badge badge-sponsored" style={{ marginBottom: '0.35rem' }}>
            Quick Start Guide
          </span>
          <h3 style={{ margin: 0 }}>{title}</h3>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={handleDismiss}>
          Dismiss Guide
        </Button>
      </div>

      <div className="grid grid-3" style={{ gap: '0.75rem' }}>
        {steps.map((st, idx) => (
          <div key={st.label} className="card-subtle stack-tight">
            <div className="row-between">
              <strong style={{ fontSize: 'var(--text-sm)' }}>
                {idx + 1}. {st.label}
              </strong>
              {st.done && <span className="badge badge-approved">Done</span>}
            </div>
            <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-xs)' }}>
              {st.description}
            </p>
            {st.to && !st.done && (
              <div>
                <Link to={st.to} className="btn btn-sm btn-outline">
                  {st.cta || 'Open →'}
                </Link>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
