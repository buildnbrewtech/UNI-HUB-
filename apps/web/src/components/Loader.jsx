export default function Loader({ text = 'Loading verified data…', cards = 0 }) {
  if (cards > 0) {
    return (
      <div role="status" aria-live="polite" className="stack-tight">
        <span className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
          {text}
        </span>
        <div className="skeleton-grid">
          {Array.from({ length: cards }).map((_, idx) => (
            <div key={idx} className="skeleton-card" />
          ))}
        </div>
      </div>
    );
  }
  return (
    <p className="text-muted" role="status" aria-live="polite">
      {text}
    </p>
  );
}
