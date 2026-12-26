export default function EmptyState({ title, description, action = null }) {
  return (
    <div className="empty-state stack-tight">
      <h3>{title}</h3>
      {description && <p className="text-muted">{description}</p>}
      {action && <div style={{ marginTop: '0.5rem' }}>{action}</div>}
    </div>
  );
}
