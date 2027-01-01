import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import PlainLayoutSvg from './PlainLayoutSvg.jsx';

export const PLOT_STATUS_STYLE = {
  available: { color: '#1B5E20', fillColor: '#2E7D32', fillOpacity: 0.48, label: 'Available' },
  reserved: { color: '#BF360C', fillColor: '#E65100', fillOpacity: 0.5, label: 'Reserved' },
  booked: { color: '#0D47A1', fillColor: '#1565C0', fillOpacity: 0.5, label: 'Booked' },
  sold: { color: '#B71C1C', fillColor: '#C62828', fillOpacity: 0.52, label: 'Sold' },
  on_hold: { color: '#8F5C1A', fillColor: '#AD721F', fillOpacity: 0.5, label: 'On Hold' },
  unavailable: { color: '#424242', fillColor: '#757575', fillOpacity: 0.5, label: 'Unavailable' },
};

const COMMON_AREA_STYLE = {
  road: { color: '#1F2937', fillColor: '#2C2E33', fillOpacity: 0.78, weight: 5 },
  park: { color: '#1B5E20', fillColor: '#4CAF50', fillOpacity: 0.65, weight: 2 },
  amenity: { color: '#0D47A1', fillColor: '#1976D2', fillOpacity: 0.72, weight: 2 },
  common_space: { color: '#5D4037', fillColor: '#D7CCC8', fillOpacity: 0.55, weight: 2 },
  entrance: { color: '#181916', fillColor: '#AD721F', fillOpacity: 0.95, weight: 2 },
};

/**
 * Computes approximate polygon area in sq ft from [lng, lat] ring using planar equirectangular projection.
 */
export function approxPolygonAreaSqFt(ring = []) {
  if (!Array.isArray(ring) || ring.length < 3) return 0;
  const pts = ring.map(([lng, lat]) => [Number(lng), Number(lat)]);
  const avgLatRad =
    (pts.reduce((sum, p) => sum + p[1], 0) / pts.length) * (Math.PI / 180);
  const metersPerDegLat = 111132.92;
  const metersPerDegLng = 111412.84 * Math.cos(avgLatRad);

  let areaM2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const [lng1, lat1] = pts[i];
    const [lng2, lat2] = pts[(i + 1) % pts.length];
    const x1 = lng1 * metersPerDegLng;
    const y1 = lat1 * metersPerDegLat;
    const x2 = lng2 * metersPerDegLng;
    const y2 = lat2 * metersPerDegLat;
    areaM2 += x1 * y2 - x2 * y1;
  }
  const sqMeters = Math.abs(areaM2) / 2;
  return Math.round(sqMeters * 10.7639);
}

/**
 * Interactive React + Leaflet Satellite Map for Admin drawing, Provider review, and Customer exploration.
 */
export default function SatellitePlotMap({
  center,
  plots = [],
  projectBoundary = null,
  commonAreas = [],
  selectedPlotId = '',
  onSelectPlot,
  drawMode = false, // false | true | 'plot' | 'boundary' | 'common_area' | 'pick_center'
  drawGeometryType = 'Polygon', // 'Polygon' | 'LineString' | 'Point'
  draftVertices = [],
  onAddDraftVertex,
  onPickCenter,
  showSearch = false,
  height = '440px',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const boundaryLayerRef = useRef(null);
  const commonLayerRef = useRef(null);
  const plotLayerRef = useRef(null);
  const draftLayerRef = useRef(null);
  const tileLayerRef = useRef(null);

  const [tileMode, setTileMode] = useState('satellite');
  const [tileFailed, setTileFailed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchMsg, setSearchMsg] = useState('');

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const lat = Number(center?.lat ?? 21.1458);
    const lng = Number(center?.lng ?? 79.0882);

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 17,
      maxZoom: 21,
    });

    boundaryLayerRef.current = L.layerGroup().addTo(map);
    commonLayerRef.current = L.layerGroup().addTo(map);
    plotLayerRef.current = L.layerGroup().addTo(map);
    draftLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      boundaryLayerRef.current = null;
      commonLayerRef.current = null;
      plotLayerRef.current = null;
      draftLayerRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  // Recenter when center prop changes significantly
  useEffect(() => {
    const map = mapRef.current;
    if (!map || center?.lat == null || center?.lng == null) return;
    map.setView([Number(center.lat), Number(center.lng)], map.getZoom());
  }, [center?.lat, center?.lng]);

  // Swap Satellite vs Street tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const url =
      tileMode === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

    const attribution =
      tileMode === 'satellite' ? 'Imagery © Esri' : '© OpenStreetMap contributors';

    tileLayerRef.current = L.tileLayer(url, {
      maxZoom: 21,
      maxNativeZoom: 19,
      attribution,
    });
    tileLayerRef.current.on('tileerror', () => setTileFailed(true));
    tileLayerRef.current.addTo(map);
  }, [tileMode]);

  // Handle click-to-draw or pick center
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;

    const onClick = (e) => {
      if (!drawMode) return;
      const lng = Math.round(e.latlng.lng * 1e6) / 1e6;
      const lat = Math.round(e.latlng.lat * 1e6) / 1e6;
      if (drawMode === 'pick_center') {
        onPickCenter?.({ lat, lng });
        return;
      }
      onAddDraftVertex?.([lng, lat]);
    };

    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [drawMode, onAddDraftVertex, onPickCenter]);

  // Render Project Boundary
  useEffect(() => {
    const layer = boundaryLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!projectBoundary?.coordinates?.length) return;

    const geo = L.geoJSON(
      { type: 'Feature', geometry: projectBoundary },
      {
        style: {
          color: '#AD721F',
          weight: 3,
          dashArray: '8 5',
          fillColor: '#EFDAB6',
          fillOpacity: 0.12,
        },
      },
    );
    geo.bindTooltip('Project Boundary', { sticky: true });
    geo.addTo(layer);
  }, [projectBoundary]);

  // Render Common Areas (roads, parks, amenities, entrance, common spaces)
  useEffect(() => {
    const layer = commonLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const area of commonAreas || []) {
      const style = COMMON_AREA_STYLE[area.type] || COMMON_AREA_STYLE.common_space;
      if (area.geometryType === 'Point' && Array.isArray(area.coordinates)) {
        const [lng, lat] = area.coordinates;
        const marker = L.circleMarker([Number(lat), Number(lng)], {
          radius: 8,
          ...style,
        });
        marker.bindTooltip(area.label || area.type, { permanent: true, direction: 'top' });
        marker.addTo(layer);
      } else if (area.coordinates) {
        const geo = L.geoJSON(
          {
            type: 'Feature',
            geometry: { type: area.geometryType || 'Polygon', coordinates: area.coordinates },
          },
          { style },
        );
        geo.bindTooltip(`${area.label || area.type}`, { sticky: true });
        geo.addTo(layer);
      }
    }
  }, [commonAreas]);

  // Render GeoJSON plot polygons
  useEffect(() => {
    const map = mapRef.current;
    const layer = plotLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const bounds = [];

    for (const p of plots) {
      if (!p.boundary?.coordinates?.length) continue;
      const baseStyle = PLOT_STATUS_STYLE[p.status] || PLOT_STATUS_STYLE.available;
      const isSelected = p.id === selectedPlotId;

      const geoLayer = L.geoJSON(
        {
          type: 'Feature',
          properties: { id: p.id, plotNumber: p.plotNumber },
          geometry: p.boundary,
        },
        {
          style: {
            ...baseStyle,
            weight: isSelected ? 4 : 2,
            color: isSelected ? '#FFFFFF' : baseStyle.color,
          },
        },
      );

      geoLayer.bindTooltip(String(p.plotNumber), {
        permanent: true,
        direction: 'center',
        className: 'plot-num-label',
      });

      geoLayer.bindPopup(
        `<strong>Plot ${p.plotNumber}</strong><br/>${p.sizeSqFt} sq ft${p.dimensions ? ` (${p.dimensions})` : ''}<br/>₹${Number(p.price).toLocaleString('en-IN')} · ${baseStyle.label}`,
      );

      geoLayer.on('click', (e) => {
        if (drawMode && drawMode !== 'pick_center') return;
        L.DomEvent.stopPropagation(e);
        onSelectPlot?.(p);
      });

      geoLayer.addTo(layer);
      const b = geoLayer.getBounds();
      if (b.isValid()) bounds.push(b);
    }

    if (bounds.length > 0 && !drawMode) {
      const combined = bounds.reduce((acc, b) => acc.extend(b), bounds[0]);
      map.fitBounds(combined, { padding: [30, 30], maxZoom: 19 });
    }
  }, [plots, selectedPlotId, onSelectPlot, drawMode]);

  // Render draft vertices while drawing
  useEffect(() => {
    const layer = draftLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (drawMode === 'pick_center' && center?.lat != null && center?.lng != null) {
      L.circleMarker([Number(center.lat), Number(center.lng)], {
        radius: 9,
        color: '#181916',
        fillColor: '#AD721F',
        fillOpacity: 0.9,
      })
        .bindTooltip('Selected Project Center', { permanent: true, direction: 'top' })
        .addTo(layer);
    }

    if (!draftVertices.length) return;
    const latLngs = draftVertices.map(([lng, lat]) => [lat, lng]);

    for (const pt of latLngs) {
      L.circleMarker(pt, {
        radius: 5,
        color: '#181916',
        fillColor: '#FFFFFF',
        fillOpacity: 1,
        weight: 2,
      }).addTo(layer);
    }

    if (drawGeometryType === 'LineString' && latLngs.length >= 2) {
      L.polyline(latLngs, { color: '#374151', weight: 4, dashArray: '6 4' }).addTo(layer);
    } else if (latLngs.length >= 3) {
      L.polygon(latLngs, {
        color: drawMode === 'boundary' ? '#AD721F' : '#181916',
        fillColor: '#EFDAB6',
        fillOpacity: 0.45,
        dashArray: '5 4',
      }).addTo(layer);
    } else if (latLngs.length === 2) {
      L.polyline(latLngs, { color: '#AD721F', dashArray: '5 4' }).addTo(layer);
    }
  }, [draftVertices, drawMode, drawGeometryType, center?.lat, center?.lng]);

  const handleGeoSearch = async (e) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    setSearchMsg('');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
      );
      const data = await res.json();
      if (!Array.isArray(data) || data.length === 0) {
        setSearchMsg('Location not found. Try a broader city or area name.');
        return;
      }
      const lat = Number(data[0].lat);
      const lng = Number(data[0].lon);
      mapRef.current?.setView([lat, lng], 17);
      if (drawMode === 'pick_center') {
        onPickCenter?.({
          lat: Math.round(lat * 1e6) / 1e6,
          lng: Math.round(lng * 1e6) / 1e6,
        });
      }
      setSearchMsg(`Centered on: ${data[0].display_name.slice(0, 70)}`);
    } catch {
      setSearchMsg('Location search unavailable offline. Enter coordinates manually.');
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 120);
    return () => clearTimeout(timer);
  }, [isFullscreen]);

  return (
    <div
      className="stack-tight"
      style={
        isFullscreen
          ? {
              position: 'fixed',
              inset: 0,
              zIndex: 1200,
              background: '#FAF7EF',
              padding: '1rem',
              overflow: 'auto',
            }
          : undefined
      }
    >
      {(showSearch || drawMode) && (
        <form onSubmit={handleGeoSearch} className="row-actions" style={{ flexWrap: 'wrap' }}>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search locality, city, or address (e.g. Wardha Road, Nagpur)…"
            style={{ flex: 1, minWidth: '220px' }}
          />
          <button type="submit" className="btn btn-sm btn-outline" disabled={searching}>
            {searching ? 'Searching…' : 'Search Location'}
          </button>
          {searchMsg && <small className="text-muted">{searchMsg}</small>}
        </form>
      )}

      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
        <div className="chip-group">
          <button
            type="button"
            className={`chip-btn ${tileMode === 'satellite' ? 'active' : ''}`}
            onClick={() => setTileMode('satellite')}
          >
            Satellite View
          </button>
          <button
            type="button"
            className={`chip-btn ${tileMode === 'street' ? 'active' : ''}`}
            onClick={() => setTileMode('street')}
          >
            Street Map
          </button>
          <button
            type="button"
            className={`chip-btn ${isFullscreen ? 'active' : ''}`}
            onClick={() => setIsFullscreen((f) => !f)}
          >
            {isFullscreen ? 'Exit Full Screen' : 'Full Screen Map'}
          </button>
        </div>
        <div className="row-actions" style={{ flexWrap: 'wrap', gap: '0.6rem', fontSize: '0.78rem' }}>
          <span><span className="legend-dot" style={{ background: '#2E7D32' }} /> Available</span>
          <span><span className="legend-dot" style={{ background: '#E65100' }} /> Reserved</span>
          <span><span className="legend-dot" style={{ background: '#1565C0' }} /> Booked</span>
          <span><span className="legend-dot" style={{ background: '#C62828' }} /> Sold</span>
          <span><span className="legend-dot" style={{ background: '#757575' }} /> Unavailable</span>
          <span><span className="legend-dot" style={{ background: '#AD721F' }} /> On Hold</span>
        </div>
      </div>

      {tileFailed && (
        <div className="alert alert-info">
          Satellite tiles could not load in this environment — interactive GeoJSON polygons remain
          active, with plain layout fallback below.
        </div>
      )}

      <div
        ref={containerRef}
        style={{
          height: isFullscreen ? 'calc(100vh - 150px)' : height,
          width: '100%',
          borderRadius: '12px',
          border: '1px solid var(--border)',
          overflow: 'hidden',
          cursor: drawMode ? 'crosshair' : 'grab',
        }}
      />

      {tileFailed && plots.length > 0 && (
        <PlainLayoutSvg
          plots={plots}
          selectedPlotId={selectedPlotId}
          onSelectPlot={onSelectPlot}
        />
      )}
    </div>
  );
}
