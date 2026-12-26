const STATUS_COLORS = {
  available: { fill: '#EBF0E8', stroke: '#53644D', text: '#1D1D1B' },
  on_hold: { fill: '#F0DAB8', stroke: '#A96F24', text: '#1D1D1B' },
  sold: { fill: '#DFD9C8', stroke: '#8E8878', text: '#535351' },
  reserved: { fill: '#E7EEF6', stroke: '#2B547E', text: '#1D1D1B' },
};

function centroid(pts = []) {
  if (!pts.length) return [500, 300];
  const unique = pts.length > 1 ? pts.slice(0, -1) : pts;
  let sx = 0;
  let sy = 0;
  for (const [x, y] of unique) {
    sx += x;
    sy += y;
  }
  return [sx / unique.length, sy / unique.length];
}

/**
 * Plain SVG layout preview used BEFORE payment (no satellite tiles, no GPS coordinates).
 */
export default function PlainLayoutSvg({
  plots = [],
  selectedPlotId = '',
  onSelectPlot,
  compact = false,
}) {
  if (!plots.length) {
    return (
      <div className="empty-state" style={{ padding: compact ? '1.5rem' : '2.5rem' }}>
        <p className="text-muted" style={{ margin: 0 }}>
          Plots are being drawn by UniiHub Admin. Check back shortly.
        </p>
      </div>
    );
  }

  return (
    <div className="svg-layout-frame">
      <svg
        viewBox="0 0 1000 600"
        width="100%"
        role="img"
        aria-label="Plain plot layout preview"
        style={{ display: 'block', background: '#FAF7EE', borderRadius: '12px' }}
      >
        <defs>
          <pattern id="uh-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#EFECE2" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="1000" height="600" fill="url(#uh-grid)" />

        {plots.map((p) => {
          const pts = p.svgPoints || [];
          if (!pts.length) return null;
          const pointsStr = pts.map(([x, y]) => `${x},${y}`).join(' ');
          const [cx, cy] = centroid(pts);
          const palette = STATUS_COLORS[p.status] || STATUS_COLORS.available;
          const isSelected = p.id === selectedPlotId;

          return (
            <g
              key={p.id}
              onClick={() => onSelectPlot?.(p)}
              style={{ cursor: onSelectPlot ? 'pointer' : 'default' }}
            >
              <polygon
                points={pointsStr}
                fill={palette.fill}
                stroke={isSelected ? '#8F5C1A' : palette.stroke}
                strokeWidth={isSelected ? 4 : 2}
              />
              <text
                x={cx}
                y={cy - 4}
                textAnchor="middle"
                fontSize={compact ? '16' : '14'}
                fontWeight="800"
                fill={palette.text}
              >
                {p.plotNumber}
              </text>
              {!compact && (
                <text
                  x={cx}
                  y={cy + 14}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="600"
                  fill="#535351"
                >
                  {p.sizeSqFt} sq ft
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {!compact && (
        <div className="row-actions" style={{ marginTop: '0.65rem', fontSize: 'var(--text-xs)' }}>
          <span className="badge badge-approved">Available</span>
          <span className="badge badge-sponsored">On Hold (24h)</span>
          <span className="badge badge-draft">Sold</span>
          <span className="text-muted">
            Plain schematic preview · Unlock for interactive Satellite Map &amp; exact site pin
          </span>
        </div>
      )}
    </div>
  );
}
