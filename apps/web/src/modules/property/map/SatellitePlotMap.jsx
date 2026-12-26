import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const STATUS_STYLE = {
  available: { color: '#53644D', fillColor: '#6E8864', fillOpacity: 0.45 },
  on_hold: { color: '#8F5C1A', fillColor: '#A96F24', fillOpacity: 0.5 },
  sold: { color: '#535351', fillColor: '#9E9A8E', fillOpacity: 0.55 },
  reserved: { color: '#2B547E', fillColor: '#4E79A7', fillOpacity: 0.45 },
};

/**
 * Interactive React + Leaflet Satellite Map for unlocked layouts, sellers, and admin drawing.
 */
export default function SatellitePlotMap({
  center,
  plots = [],
  selectedPlotId = '',
  onSelectPlot,
  drawMode = false,
  draftVertices = [],
  onAddDraftVertex,
  height = '420px',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const plotLayerRef = useRef(null);
  const draftLayerRef = useRef(null);
  const [tileMode, setTileMode] = useState('satellite');
  const tileLayerRef = useRef(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const lat = Number(center?.lat ?? 18.559);
    const lng = Number(center?.lng ?? 73.786);

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 18,
      maxZoom: 21,
    });

    plotLayerRef.current = L.layerGroup().addTo(map);
    draftLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      plotLayerRef.current = null;
      draftLayerRef.current = null;
      tileLayerRef.current = null;
    };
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
      tileMode === 'satellite'
        ? 'Imagery © Esri'
        : '© OpenStreetMap contributors';

    tileLayerRef.current = L.tileLayer(url, {
      maxZoom: 21,
      maxNativeZoom: 19,
      attribution,
    }).addTo(map);
  }, [tileMode]);

  // Handle click-to-draw vertices in Admin mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;

    const onClick = (e) => {
      if (!drawMode || !onAddDraftVertex) return;
      const lng = Math.round(e.latlng.lng * 1e6) / 1e6;
      const lat = Math.round(e.latlng.lat * 1e6) / 1e6;
      onAddDraftVertex([lng, lat]);
    };

    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [drawMode, onAddDraftVertex]);

  // Render GeoJSON plot polygons
  useEffect(() => {
    const map = mapRef.current;
    const layer = plotLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const bounds = [];

    for (const p of plots) {
      if (!p.boundary?.coordinates?.length) continue;
      const baseStyle = STATUS_STYLE[p.status] || STATUS_STYLE.available;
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
            color: isSelected ? '#FDFCF7' : baseStyle.color,
          },
        },
      );

      geoLayer.bindTooltip(
        `<strong>Plot ${p.plotNumber}</strong> · ${p.sizeSqFt} sq ft · ₹${Number(p.price).toLocaleString('en-IN')}`,
        { sticky: true },
      );

      geoLayer.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectPlot?.(p);
      });

      geoLayer.addTo(layer);
      const b = geoLayer.getBounds();
      if (b.isValid()) bounds.push(b);
    }

    if (bounds.length > 0 && !drawMode) {
      const combined = bounds.reduce((acc, b) => acc.extend(b), L.latLngBounds(bounds[0]));
      map.fitBounds(combined, { padding: [28, 28], maxZoom: 19 });
    }
  }, [plots, selectedPlotId, onSelectPlot, drawMode]);

  // Render Admin draft polygon preview while drawing
  useEffect(() => {
    const layer = draftLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (!draftVertices.length) return;
    const latLngs = draftVertices.map(([lng, lat]) => [lat, lng]);
    for (const ll of latLngs) {
      L.circleMarker(ll, {
        radius: 5,
        color: '#8F5C1A',
        fillColor: '#F0DAB8',
        fillOpacity: 1,
        weight: 2,
      }).addTo(layer);
    }
    if (latLngs.length >= 2) {
      L.polyline(latLngs, { color: '#A96F24', weight: 2.5, dashArray: '5 4' }).addTo(layer);
    }
    if (latLngs.length >= 3) {
      L.polygon(latLngs, {
        color: '#8F5C1A',
        fillColor: '#F0DAB8',
        fillOpacity: 0.35,
        weight: 2,
      }).addTo(layer);
    }
  }, [draftVertices]);

  return (
    <div className="stack-tight">
      <div className="row-between">
        <div className="segmented-toggle" role="group" aria-label="Map layer">
          <button
            type="button"
            className={`segmented-btn ${tileMode === 'satellite' ? 'active' : ''}`}
            onClick={() => setTileMode('satellite')}
          >
            Satellite View
          </button>
          <button
            type="button"
            className={`segmented-btn ${tileMode === 'street' ? 'active' : ''}`}
            onClick={() => setTileMode('street')}
          >
            Street Map
          </button>
        </div>

        <div className="row-actions" style={{ fontSize: 'var(--text-xs)' }}>
          <span className="badge badge-approved">Available</span>
          <span className="badge badge-sponsored">On Hold</span>
          <span className="badge badge-draft">Sold</span>
        </div>
      </div>

      <div
        ref={containerRef}
        style={{
          width: '100%',
          height,
          borderRadius: '14px',
          border: '1px solid var(--border-strong)',
          overflow: 'hidden',
          zIndex: 1,
        }}
      />
    </div>
  );
}
