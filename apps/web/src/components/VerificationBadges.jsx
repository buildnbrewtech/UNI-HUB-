export default function VerificationBadges({
  badges = {},
  compact = false,
  showEmptyHint = false,
}) {
  const items = [
    badges.mobile && { key: 'mobile', label: compact ? '✓ Mobile' : '✓ Mobile Verified' },
    badges.identity && { key: 'identity', label: compact ? '✓ ID' : '✓ Seller ID Verified' },
    badges.documents && { key: 'documents', label: compact ? '✓ Docs' : '✓ Ownership Docs Checked' },
    badges.siteVisit && { key: 'siteVisit', label: compact ? '✓ Site Visit' : '✓ Site Visit Passed' },
  ].filter(Boolean);

  if (items.length === 0) {
    return showEmptyHint ? (
      <span className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
        Verification in review
      </span>
    ) : null;
  }

  return (
    <div className="verify-pills" aria-label="Verification checks passed">
      {items.map((item) => (
        <span key={item.key} className="badge badge-verified">
          {item.label}
        </span>
      ))}
    </div>
  );
}
