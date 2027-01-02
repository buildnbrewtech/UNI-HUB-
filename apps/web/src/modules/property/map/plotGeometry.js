/**
 * Pure geometry helpers for interactive satellite plot mapping.
 * Uses local equirectangular projection (accurate to <0.1% at site scale).
 */

const METERS_PER_DEG_LAT = 111132.92;
const SQ_M_TO_SQ_FT = 10.7639104;
const SQ_M_TO_SQ_YD = 1.19599;
const SQ_FT_PER_ACRE = 43560;

export function isValidLatLng(lat, lng) {
  if (lat === '' || lat === null || lat === undefined || typeof lat === 'boolean') return false;
  if (lng === '' || lng === null || lng === undefined || typeof lng === 'boolean') return false;
  if (typeof lat === 'string' && lat.trim() === '') return false;
  if (typeof lng === 'string' && lng.trim() === '') return false;
  const nLat = Number(lat);
  const nLng = Number(lng);
  return (
    Number.isFinite(nLat) &&
    Number.isFinite(nLng) &&
    nLat >= -85 &&
    nLat <= 85 &&
    nLng >= -180 &&
    nLng <= 180
  );
}

function refCosLat(latDeg) {
  return Math.cos((Number(latDeg) * Math.PI) / 180);
}

export function edgeLengthMeters(p1, p2) {
  if (!Array.isArray(p1) || !Array.isArray(p2)) return 0;
  const [lng1, lat1] = p1.map(Number);
  const [lng2, lat2] = p2.map(Number);
  if (!isValidLatLng(lat1, lng1) || !isValidLatLng(lat2, lng2)) return 0;
  const metersPerDegLng = 111412.84 * refCosLat((lat1 + lat2) / 2);
  const dx = (lng2 - lng1) * metersPerDegLng;
  const dy = (lat2 - lat1) * METERS_PER_DEG_LAT;
  return Math.hypot(dx, dy);
}

export function formatMeters(m) {
  if (!Number.isFinite(m) || m <= 0) return '0 m';
  return `${m.toFixed(2)} m`;
}

/**
 * Strips closing duplicate vertex if present so editing operates on distinct corners.
 */
export function openRing(ring = []) {
  if (!Array.isArray(ring)) return [];
  const pts = ring
    .filter((p) => Array.isArray(p) && p.length >= 2)
    .map(([lng, lat]) => [Number(lng), Number(lat)])
    .filter(([lng, lat]) => isValidLatLng(lat, lng));
  if (pts.length >= 2) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.abs(first[0] - last[0]) < 1e-8 && Math.abs(first[1] - last[1]) < 1e-8) {
      return pts.slice(0, -1);
    }
  }
  return pts;
}

export function cleanAndCloseRing(ring = []) {
  const raw = openRing(ring);
  const deduped = [];
  for (const pt of raw) {
    const prev = deduped[deduped.length - 1];
    if (!prev || edgeLengthMeters(prev, pt) > 0.15) {
      deduped.push([roundCoord(pt[0]), roundCoord(pt[1])]);
    }
  }
  if (deduped.length < 3) return [];
  return [...deduped, deduped[0]];
}

export function roundCoord(val) {
  return Math.round(Number(val) * 1e6) / 1e6;
}

/**
 * Returns exact-ish site area in m², sq.ft, sq.yd, and acres.
 */
export function polygonAreaMetrics(ring = []) {
  const pts = openRing(ring);
  if (pts.length < 3) return { m2: 0, sqFt: 0, sqYd: 0, acres: 0 };
  const avgLat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const metersPerDegLng = 111412.84 * refCosLat(avgLat);

  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const [lng1, lat1] = pts[i];
    const [lng2, lat2] = pts[(i + 1) % pts.length];
    const x1 = lng1 * metersPerDegLng;
    const y1 = lat1 * METERS_PER_DEG_LAT;
    const x2 = lng2 * metersPerDegLng;
    const y2 = lat2 * METERS_PER_DEG_LAT;
    area2 += x1 * y2 - x2 * y1;
  }
  const m2 = Math.abs(area2) / 2;
  const sqFt = m2 * SQ_M_TO_SQ_FT;
  return {
    m2: Math.round(m2 * 100) / 100,
    sqFt: Math.round(sqFt * 100) / 100,
    sqYd: Math.round(m2 * SQ_M_TO_SQ_YD * 100) / 100,
    acres: Math.round((sqFt / SQ_FT_PER_ACRE) * 1000) / 1000,
  };
}

export function polygonCentroid(ring = []) {
  const pts = openRing(ring);
  if (!pts.length) return null;
  if (pts.length < 3) {
    return [
      pts.reduce((s, p) => s + p[0], 0) / pts.length,
      pts.reduce((s, p) => s + p[1], 0) / pts.length,
    ];
  }
  let signed = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    const a = x0 * y1 - x1 * y0;
    signed += a;
    cx += (x0 + x1) * a;
    cy += (y0 + y1) * a;
  }
  if (Math.abs(signed) < 1e-12) {
    return [
      pts.reduce((s, p) => s + p[0], 0) / pts.length,
      pts.reduce((s, p) => s + p[1], 0) / pts.length,
    ];
  }
  return [cx / (3 * signed), cy / (3 * signed)];
}

/**
 * Estimates crisp bounding dimensions (width × depth in meters and feet).
 */
export function estimateDimensionsLabel(ring = []) {
  const pts = openRing(ring);
  if (pts.length < 3) return '';
  const lengths = [];
  for (let i = 0; i < pts.length; i++) {
    lengths.push(edgeLengthMeters(pts[i], pts[(i + 1) % pts.length]));
  }
  if (pts.length === 4) {
    const w = (lengths[0] + lengths[2]) / 2;
    const d = (lengths[1] + lengths[3]) / 2;
    return `${w.toFixed(1)}m × ${d.toFixed(1)}m`;
  }
  const sorted = [...lengths].sort((a, b) => a - b);
  return `${sorted[0].toFixed(1)}m – ${sorted[sorted.length - 1].toFixed(1)}m`;
}

/**
 * Collects all polygon/line rings from existing plots, boundary, and common areas for snapping.
 */
function extractSnapRings({ plots = [], projectBoundary = null, commonAreas = [], excludePlotId = '' }) {
  const rings = [];
  if (projectBoundary?.coordinates?.[0]) {
    rings.push({ pts: openRing(projectBoundary.coordinates[0]), closed: true });
  }
  for (const p of plots || []) {
    if (excludePlotId && p.id === excludePlotId) continue;
    if (p.boundary?.coordinates?.[0]) {
      rings.push({ pts: openRing(p.boundary.coordinates[0]), closed: true });
    }
  }
  for (const ca of commonAreas || []) {
    if (ca.geometryType === 'Polygon' && ca.coordinates?.[0]) {
      rings.push({ pts: openRing(ca.coordinates[0]), closed: true });
    } else if (ca.geometryType === 'LineString' && Array.isArray(ca.coordinates)) {
      rings.push({ pts: ca.coordinates.map(([lng, lat]) => [Number(lng), Number(lat)]), closed: false });
    }
  }
  return rings;
}

/**
 * Auto-snaps a [lng, lat] point to the nearest existing corner (priority) or edge segment
 * within snapMeters, so adjacent plots align seamlessly with zero gaps.
 */
export function snapPointToFeatures(
  point,
  { plots = [], projectBoundary = null, commonAreas = [], excludePlotId = '', snapMeters = 2.5, selfFirstPoint = null } = {},
) {
  const [lng, lat] = point;
  if (!isValidLatLng(lat, lng)) return { point, snapped: false, kind: null };

  // Snap to draft's own first vertex to close polygon effortlessly.
  if (selfFirstPoint && edgeLengthMeters(point, selfFirstPoint) <= snapMeters * 1.4) {
    return { point: [selfFirstPoint[0], selfFirstPoint[1]], snapped: true, kind: 'close' };
  }

  const rings = extractSnapRings({ plots, projectBoundary, commonAreas, excludePlotId });
  const mPerDegLng = 111412.84 * refCosLat(lat);

  let bestCorner = null;
  let bestCornerDist = snapMeters;

  let bestEdge = null;
  let bestEdgeDist = snapMeters * 0.85;

  for (const { pts, closed } of rings) {
    for (const c of pts) {
      const d = edgeLengthMeters(point, c);
      if (d < bestCornerDist) {
        bestCornerDist = d;
        bestCorner = [roundCoord(c[0]), roundCoord(c[1])];
      }
    }

    const edgeCount = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < edgeCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const ax = (a[0] - lng) * mPerDegLng;
      const ay = (a[1] - lat) * METERS_PER_DEG_LAT;
      const bx = (b[0] - lng) * mPerDegLng;
      const by = (b[1] - lat) * METERS_PER_DEG_LAT;
      const vx = bx - ax;
      const vy = by - ay;
      const lenSq = vx * vx + vy * vy;
      if (lenSq < 0.01) continue;
      const t = Math.max(0, Math.min(1, -(ax * vx + ay * vy) / lenSq));
      const px = ax + t * vx;
      const py = ay + t * vy;
      const d = Math.hypot(px, py);
      if (d < bestEdgeDist) {
        bestEdgeDist = d;
        bestEdge = [
          roundCoord(lng + px / mPerDegLng),
          roundCoord(lat + py / METERS_PER_DEG_LAT),
        ];
      }
    }
  }

  if (bestCorner) return { point: bestCorner, snapped: true, kind: 'corner' };
  if (bestEdge) return { point: bestEdge, snapped: true, kind: 'edge' };
  return { point: [roundCoord(lng), roundCoord(lat)], snapped: false, kind: null };
}

/**
 * Auto-straightens a hand-drawn quad/polygon by projecting onto its dominant axis
 * so slightly crooked mouse clicks snap into crisp architectural right angles.
 */
export function straightenPolygonRing(ring = []) {
  const pts = openRing(ring);
  if (pts.length !== 4) return pts;
  const avgLat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const avgLng = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const mPerDegLng = 111412.84 * refCosLat(avgLat);

  const local = pts.map(([lng, lat]) => [
    (lng - avgLng) * mPerDegLng,
    (lat - avgLat) * METERS_PER_DEG_LAT,
  ]);
  // Dominant edge direction from first edge (p0 -> p1).
  const dx = local[1][0] - local[0][0];
  const dy = local[1][1] - local[0][1];
  const theta = Math.atan2(dy, dx);
  const cosT = Math.cos(-theta);
  const sinT = Math.sin(-theta);

  const rot = local.map(([x, y]) => [x * cosT - y * sinT, x * sinT + y * cosT]);
  const minX = Math.min(...rot.map((p) => p[0]));
  const maxX = Math.max(...rot.map((p) => p[0]));
  const minY = Math.min(...rot.map((p) => p[1]));
  const maxY = Math.max(...rot.map((p) => p[1]));

  const corners = [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ];
  const cosB = Math.cos(theta);
  const sinB = Math.sin(theta);

  return corners.map(([rx, ry]) => {
    const x = rx * cosB - ry * sinB;
    const y = rx * sinB + ry * cosB;
    return [roundCoord(avgLng + x / mPerDegLng), roundCoord(avgLat + y / METERS_PER_DEG_LAT)];
  });
}

/**
 * Splits a drawn 4-corner block into rows × cols equal plot polygons automatically.
 */
export function subdivideQuadIntoGrid(ring = [], rows = 1, cols = 2) {
  const pts = openRing(ring);
  if (pts.length !== 4) return [];
  const rCount = Math.max(1, Math.min(20, Math.round(Number(rows) || 1)));
  const cCount = Math.max(1, Math.min(20, Math.round(Number(cols) || 1)));

  // Bilinear interpolation across quad vertices p0(TL), p1(TR), p2(BR), p3(BL).
  const [p0, p1, p2, p3] = pts;
  const bilerp = (u, v) => [
    roundCoord(
      (1 - u) * (1 - v) * p0[0] +
        u * (1 - v) * p1[0] +
        u * v * p2[0] +
        (1 - u) * v * p3[0],
    ),
    roundCoord(
      (1 - u) * (1 - v) * p0[1] +
        u * (1 - v) * p1[1] +
        u * v * p2[1] +
        (1 - u) * v * p3[1],
    ),
  ];

  const cells = [];
  for (let r = 0; r < rCount; r++) {
    for (let c = 0; c < cCount; c++) {
      const u0 = c / cCount;
      const u1 = (c + 1) / cCount;
      const v0 = r / rCount;
      const v1 = (r + 1) / rCount;
      const a = bilerp(u0, v0);
      const b = bilerp(u1, v0);
      const cc = bilerp(u1, v1);
      const d = bilerp(u0, v1);
      cells.push([a, b, cc, d, a]);
    }
  }
  return cells;
}

/**
 * Computes the next sequential plot number from existing plot numbers (e.g. "1" -> "2", "A-04" -> "A-05").
 */
export function suggestNextPlotNumber(plots = []) {
  if (!plots || plots.length === 0) return '1';
  const last = String(plots[plots.length - 1]?.plotNumber || '').trim();
  const m = last.match(/^(.*?)(\d+)$/);
  if (!m) return String(plots.length + 1);
  const prefix = m[1];
  const digits = m[2];
  const nextNum = String(Number(digits) + 1).padStart(digits.length, '0');
  const candidate = `${prefix}${nextNum}`;
  const used = new Set(plots.map((p) => String(p.plotNumber || '').toLowerCase()));
  if (!used.has(candidate.toLowerCase())) return candidate;
  let n = plots.length + 1;
  while (used.has(`${prefix}${String(n).padStart(digits.length, '0')}`.toLowerCase())) n++;
  return `${prefix}${String(n).padStart(digits.length, '0')}`;
}
