import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import PlainLayoutSvg from './PlainLayoutSvg.jsx';
import { plotMapApi } from './api.js';
import {
  edgeLengthMeters,
  formatMeters,
  isValidLatLng,
  openRing,
  polygonAreaMetrics,
  polygonCentroid,
  roundCoord,
  snapPointToFeatures,
} from './plotGeometry.js';

export const PLOT_STATUS_STYLE = {
  available: { color: '#1B5E20', fillColor: '#2E7D32', fillOpacity: 0.52, label: 'Available', dot: '#2E7D32' },
  reserved: { color: '#BF360C', fillColor: '#E65100', fillOpacity: 0.54, label: 'Reserved', dot: '#E65100' },
  booked: { color: '#0D47A1', fillColor: '#1565C0', fillOpacity: 0.54, label: 'Booked', dot: '#1565C0' },
  sold: { color: '#B71C1C', fillColor: '#C62828', fillOpacity: 0.56, label: 'Sold', dot: '#C62828' },
  on_hold: { color: '#8F5C1A', fillColor: '#AD721F', fillOpacity: 0.54, label: 'On Hold', dot: '#AD721F' },
  unavailable: { color: '#424242', fillColor: '#757575', fillOpacity: 0.54, label: 'Unavailable', dot: '#757575' },
};

// CAD Presentation palette matching the UniiHub satellite plot layout reference.
const CAD_PLOT_STYLE = {
  available: { color: '#554E45', fillColor: '#EFECE3', fillOpacity: 0.94, label: 'Available', dot: '#2E7D32' },
  reserved: { color: '#7D4E2D', fillColor: '#F3D2B6', fillOpacity: 0.92, label: 'Reserved', dot: '#E65100' },
  booked: { color: '#525252', fillColor: '#C9CAC7', fillOpacity: 0.94, label: 'Booked', dot: '#6B7280' },
  sold: { color: '#4A4A4A', fillColor: '#A3A3A0', fillOpacity: 0.94, label: 'Sold', dot: '#C62828' },
  on_hold: { color: '#7A5420', fillColor: '#EDD3A4', fillOpacity: 0.94, label: 'On Hold', dot: '#AD721F' },
  unavailable: { color: '#3F3F3F', fillColor: '#7B7B7B', fillOpacity: 0.9, label: 'Unavailable', dot: '#4B5563' },
};

const CAD_COMMON_AREA_STYLE = {
  road: { color: '#27292C', fillColor: '#2B2E32', fillOpacity: 0.92, weight: 14, lineCap: 'round', lineJoin: 'round' },
  park: { color: '#4E7C31', fillColor: '#6BA143', fillOpacity: 0.9, weight: 1.5 },
  amenity: { color: '#1F63AC', fillColor: '#2980D9', fillOpacity: 0.9, weight: 1.5 },
  common_space: { color: '#4E7C31', fillColor: '#6BA143', fillOpacity: 0.85, weight: 1.5 },
  entrance: { color: '#181916', fillColor: '#AD721F', fillOpacity: 0.98, weight: 2 },
};

/**
 * Backward-compatible helper exported for existing callers.
 */
export function approxPolygonAreaSqFt(ring = []) {
  return Math.round(polygonAreaMetrics(ring).sqFt);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildRotatedRoadAngle(pts) {
  if (!Array.isArray(pts) || pts.length < 2) return 0;
  const [a, b] = pts;
  const dy = (Number(b[1]) - Number(a[1])) * 111132.92;
  const dx = (Number(b[0]) - Number(a[0])) * 111412.84 * Math.cos((Number(a[1]) * Math.PI) / 180);
  let deg = (-Math.atan2(dy, dx) * 180) / Math.PI;
  if (deg > 90) deg -= 180;
  if (deg < -90) deg += 180;
  return Math.round(deg * 10) / 10;
}

/**
 * Interactive CAD-grade React + Leaflet Satellite Plot Map.
 * Supports:
 * - Reference CAD satellite view (cream plots, asphalt roads w/ labels, green parks, blue amenities)
 * - Selected plot highlight with auto-calculated edge lengths (m) & area (m² + ft²) + floating card
 * - Mouse click-to-draw with live rubber-band line, meter measurement, and auto-snapping
 * - Drag corner handles to adjust polygon vertices with real-time snap & recalculation
 * - Crash-proof debounced center coordinate handling (never crashes on partial/NaN lat/lng)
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
  onUpdateDraftVertices,
  onCloseDraftPolygon,
  onPickCenter,
  snapEnabled = true,
  editingPlotId = '',
  showSearch = false,
  showCadToggle = true,
  showFloatingPlotCard = true,
  projectBadge = null,
  quickActions = null, // { onToggleFilters, onInfo, onPhotos, brochureUrl }
  height = '480px',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const boundaryLayerRef = useRef(null);
  const commonLayerRef = useRef(null);
  const plotLayerRef = useRef(null);
  const dimensionLayerRef = useRef(null);
  const draftLayerRef = useRef(null);
  const hoverLayerRef = useRef(null);
  const tileLayerRef = useRef(null);
  const lastCenterRef = useRef({ lat: null, lng: null });
  const hasFittedOnceRef = useRef(false);

  const [tileMode, setTileMode] = useState('satellite'); // 'satellite' | 'street' | 'cad'
  const [visualStyle, setVisualStyle] = useState('cad'); // 'cad' | 'status'
  const [tileFailed, setTileFailed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchMsg, setSearchMsg] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchedPin, setSearchedPin] = useState(null);
  const [appliedCenter, setAppliedCenter] = useState(() => ({
    lat: isValidLatLng(center?.lat, center?.lng) ? Number(center.lat) : 21.1458,
    lng: isValidLatLng(center?.lat, center?.lng) ? Number(center.lng) : 79.0882,
  }));
  const [cardCollapsed, setCardCollapsed] = useState(false);
  const [cardHiddenForId, setCardHiddenForId] = useState('');
  const [hoverSnapInfo, setHoverSnapInfo] = useState(null);

  const selectedPlot = useMemo(
    () => (plots || []).find((p) => p.id === selectedPlotId) || null,
    [plots, selectedPlotId],
  );

  useEffect(() => {
    setCardHiddenForId('');
    setCardCollapsed(false);
  }, [selectedPlotId]);

  // Initialize Leaflet map once with safe fallback center.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const initialLat = isValidLatLng(center?.lat, center?.lng) ? Number(center.lat) : 21.1458;
    const initialLng = isValidLatLng(center?.lat, center?.lng) ? Number(center.lng) : 79.0882;
    lastCenterRef.current = { lat: initialLat, lng: initialLng };

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: 17,
      maxZoom: 22,
      zoomControl: false,
      doubleClickZoom: !drawMode,
    });

    L.control.scale({ metric: true, imperial: false, position: 'bottomleft' }).addTo(map);

    boundaryLayerRef.current = L.layerGroup().addTo(map);
    commonLayerRef.current = L.layerGroup().addTo(map);
    plotLayerRef.current = L.layerGroup().addTo(map);
    dimensionLayerRef.current = L.layerGroup().addTo(map);
    draftLayerRef.current = L.layerGroup().addTo(map);
    hoverLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      boundaryLayerRef.current = null;
      commonLayerRef.current = null;
      plotLayerRef.current = null;
      dimensionLayerRef.current = null;
      draftLayerRef.current = null;
      hoverLayerRef.current = null;
      tileLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Safe, debounced recenter when lat/lng props change (never uses animate:true across large distances).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isValidLatLng(center?.lat, center?.lng)) return undefined;
    const nextLat = Number(center.lat);
    const nextLng = Number(center.lng);
    const prev = lastCenterRef.current;
    if (
      prev.lat !== null &&
      prev.lng !== null &&
      Math.abs(prev.lat - nextLat) < 0.000005 &&
      Math.abs(prev.lng - nextLng) < 0.000005
    ) {
      return undefined;
    }

    const timer = setTimeout(() => {
      const activeMap = mapRef.current;
      if (!activeMap || !isValidLatLng(nextLat, nextLng)) return;
      lastCenterRef.current = { lat: nextLat, lng: nextLng };
      setAppliedCenter({ lat: nextLat, lng: nextLng });
      try {
        activeMap.stop();
        activeMap.setView([nextLat, nextLng], activeMap.getZoom(), { animate: false });
      } catch {
        // Guard against any transient Leaflet projection or teardown race
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [center?.lat, center?.lng]);

  // Swap Satellite vs Street vs 2D CAD Blueprint canvas mode.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    setTileFailed(false);

    if (tileMode === 'cad') {
      // Clean 2D architectural CAD blueprint canvas — no raster tiles loaded.
      return;
    }

    const url =
      tileMode === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

    const attribution =
      tileMode === 'satellite' ? 'Imagery © Esri' : '© OpenStreetMap contributors';

    tileLayerRef.current = L.tileLayer(url, {
      maxZoom: 22,
      maxNativeZoom: 19,
      attribution,
    });
    tileLayerRef.current.on('tileerror', () => setTileFailed(true));
    tileLayerRef.current.addTo(map);
  }, [tileMode]);

  // Disable double-click zoom while actively drawing polygons.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (drawMode && drawMode !== 'pick_center') {
      map.doubleClickZoom.disable();
    } else {
      map.doubleClickZoom.enable();
    }
  }, [drawMode]);

  // Interactive mouse drawing, live rubber-band preview, and auto-snapping.
  useEffect(() => {
    const map = mapRef.current;
    const hoverLayer = hoverLayerRef.current;
    if (!map || !hoverLayer) return undefined;

    hoverLayer.clearLayers();
    setHoverSnapInfo(null);

    const computeSnapped = (latlng) => {
      const rawPt = [roundCoord(latlng.lng), roundCoord(latlng.lat)];
      if (!snapEnabled || drawMode === 'pick_center') {
        return { point: rawPt, snapped: false, kind: null };
      }
      const zoom = map.getZoom();
      const snapMeters = Math.max(0.8, Math.min(8, 22 / Math.pow(2, Math.max(0, zoom - 16))));
      return snapPointToFeatures(rawPt, {
        plots,
        projectBoundary,
        commonAreas,
        excludePlotId: editingPlotId,
        snapMeters,
        selfFirstPoint:
          drawGeometryType === 'Polygon' && draftVertices.length >= 3 ? draftVertices[0] : null,
      });
    };

    const onClick = (e) => {
      if (!drawMode) return;
      if (drawMode === 'pick_center') {
        const picked = {
          lat: roundCoord(e.latlng.lat),
          lng: roundCoord(e.latlng.lng),
        };
        lastCenterRef.current = picked;
        setAppliedCenter(picked);
        setSearchedPin(null);
        onPickCenter?.(picked);
        return;
      }
      const res = computeSnapped(e.latlng);
      if (res.kind === 'close' && draftVertices.length >= 3) {
        onCloseDraftPolygon?.();
        return;
      }
      onAddDraftVertex?.(res.point);
    };

    const onDblClick = (e) => {
      if (!drawMode || drawMode === 'pick_center') return;
      L.DomEvent.stop(e);
      if (drawGeometryType === 'Polygon' && draftVertices.length >= 3) {
        onCloseDraftPolygon?.();
      }
    };

    const onMouseMove = (e) => {
      hoverLayer.clearLayers();
      if (!drawMode || drawMode === 'pick_center') return;
      const res = computeSnapped(e.latlng);
      const curLatLng = [res.point[1], res.point[0]];

      if (res.snapped) {
        L.circleMarker(curLatLng, {
          radius: res.kind === 'close' ? 9 : 7,
          color: res.kind === 'close' ? '#2E7D32' : res.kind === 'corner' ? '#00BCD4' : '#F59E0B',
          fillColor: '#FFFFFF',
          fillOpacity: 0.7,
          weight: 2.5,
          interactive: false,
        }).addTo(hoverLayer);
        setHoverSnapInfo(res.kind);
      } else {
        setHoverSnapInfo(null);
      }

      if (draftVertices.length >= 1) {
        const prev = draftVertices[draftVertices.length - 1];
        const segMeters = edgeLengthMeters(prev, res.point);
        L.polyline([[prev[1], prev[0]], curLatLng], {
          color: tileMode === 'cad' ? '#181916' : '#FFFFFF',
          weight: 2,
          dashArray: '5 5',
          interactive: false,
        }).addTo(hoverLayer);

        if (segMeters > 0.2) {
          const midLat = (prev[1] + res.point[1]) / 2;
          const midLng = (prev[0] + res.point[0]) / 2;
          L.marker([midLat, midLng], {
            interactive: false,
            icon: L.divIcon({
              className: 'plot-dim-badge-wrap',
              html: `<span class="plot-dim-badge is-live">${formatMeters(segMeters)}</span>`,
              iconSize: [0, 0],
            }),
          }).addTo(hoverLayer);
        }
      }
    };

    map.on('click', onClick);
    map.on('dblclick', onDblClick);
    map.on('mousemove', onMouseMove);
    return () => {
      map.off('click', onClick);
      map.off('dblclick', onDblClick);
      map.off('mousemove', onMouseMove);
      hoverLayer.clearLayers();
    };
  }, [
    drawMode,
    drawGeometryType,
    draftVertices,
    snapEnabled,
    tileMode,
    plots,
    projectBoundary,
    commonAreas,
    editingPlotId,
    onAddDraftVertex,
    onCloseDraftPolygon,
    onPickCenter,
  ]);

  const fitToAll = () => {
    const map = mapRef.current;
    if (!map) return;
    const allBounds = [];
    for (const p of plots || []) {
      if (p.boundary?.coordinates?.[0]?.length >= 3) {
        const b = L.polygon(p.boundary.coordinates[0].map(([lng, lat]) => [lat, lng])).getBounds();
        if (b.isValid()) allBounds.push(b);
      }
    }
    if (projectBoundary?.coordinates?.[0]?.length >= 3) {
      const b = L.polygon(projectBoundary.coordinates[0].map(([lng, lat]) => [lat, lng])).getBounds();
      if (b.isValid()) allBounds.push(b);
    }
    if (allBounds.length > 0) {
      const combined = allBounds.reduce((acc, b) => acc.extend(b), allBounds[0]);
      map.stop();
      map.fitBounds(combined, { padding: [36, 36], maxZoom: 20, animate: false });
    } else if (isValidLatLng(appliedCenter.lat, appliedCenter.lng)) {
      map.stop();
      map.setView([Number(appliedCenter.lat), Number(appliedCenter.lng)], 17, { animate: false });
    }
  };

  const effectiveStyle = tileMode === 'cad' && visualStyle !== 'status' ? 'cad' : visualStyle;

  // Render Project Boundary (crisp outline behind plots).
  useEffect(() => {
    const layer = boundaryLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!projectBoundary?.coordinates?.length) return;

    const isCadCanvas = tileMode === 'cad';
    const geo = L.geoJSON(
      { type: 'Feature', geometry: projectBoundary },
      {
        style: {
          color: isCadCanvas || effectiveStyle === 'cad' ? '#181916' : '#AD721F',
          weight: isCadCanvas ? 2.5 : effectiveStyle === 'cad' ? 2 : 3,
          dashArray: isCadCanvas ? '8 4' : effectiveStyle === 'cad' ? '6 4' : '8 5',
          fillColor: isCadCanvas ? '#EFECE3' : effectiveStyle === 'cad' ? '#2B2E32' : '#EFDAB6',
          fillOpacity: isCadCanvas ? 0.35 : effectiveStyle === 'cad' ? 0.16 : 0.12,
        },
      },
    );
    geo.bindTooltip('Project Boundary', { sticky: true });
    geo.addTo(layer);
  }, [projectBoundary, effectiveStyle, tileMode]);

  // Render Common Areas (asphalt roads with rotated white labels, green parks, blue amenity zones).
  useEffect(() => {
    const layer = commonLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const area of commonAreas || []) {
      const style = CAD_COMMON_AREA_STYLE[area.type] || CAD_COMMON_AREA_STYLE.common_space;
      if (area.geometryType === 'Point' && Array.isArray(area.coordinates)) {
        const [lng, lat] = area.coordinates;
        if (!isValidLatLng(lat, lng)) continue;
        const labelTxt = escapeHtml(area.label || area.type);
        L.marker([Number(lat), Number(lng)], {
          interactive: false,
          icon: L.divIcon({
            className: 'cad-zone-label-wrap',
            html: `<div class="cad-pin-badge"><span></span><small>${labelTxt}</small></div>`,
            iconSize: [0, 0],
          }),
        }).addTo(layer);
      } else if (area.geometryType === 'LineString' && Array.isArray(area.coordinates)) {
        const geo = L.geoJSON(
          { type: 'Feature', geometry: { type: 'LineString', coordinates: area.coordinates } },
          { style },
        );
        geo.addTo(layer);
        if (area.label && area.coordinates.length >= 2) {
          const midIdx = Math.floor((area.coordinates.length - 1) / 2);
          const pA = area.coordinates[midIdx];
          const pB = area.coordinates[midIdx + 1];
          const angle = buildRotatedRoadAngle([pA, pB]);
          const midLat = (Number(pA[1]) + Number(pB[1])) / 2;
          const midLng = (Number(pA[0]) + Number(pB[0])) / 2;
          L.marker([midLat, midLng], {
            interactive: false,
            icon: L.divIcon({
              className: 'cad-road-label-wrap',
              html: `<span class="cad-road-label" style="transform:translate(-50%,-50%) rotate(${angle}deg)">${escapeHtml(String(area.label).toUpperCase())}</span>`,
              iconSize: [0, 0],
            }),
          }).addTo(layer);
        }
      } else if (area.coordinates?.[0]?.length >= 3) {
        const geo = L.geoJSON(
          { type: 'Feature', geometry: { type: 'Polygon', coordinates: area.coordinates } },
          { style },
        );
        geo.addTo(layer);

        const centroid = polygonCentroid(area.coordinates[0]);
        const metrics = polygonAreaMetrics(area.coordinates[0]);
        if (centroid) {
          const labelTxt = escapeHtml(String(area.label || area.type).toUpperCase());
          L.marker([centroid[1], centroid[0]], {
            interactive: false,
            icon: L.divIcon({
              className: 'cad-zone-label-wrap',
              html: `<div class="cad-zone-label"><strong>${labelTxt}</strong>${metrics.m2 > 0 ? `<small>${metrics.m2.toLocaleString('en-IN')} m²</small>` : ''}</div>`,
              iconSize: [0, 0],
            }),
          }).addTo(layer);
        }
      }
    }
  }, [commonAreas]);

  // Render GeoJSON plot polygons with CAD styling + selected plot edge dimensions & area overlay.
  useEffect(() => {
    const map = mapRef.current;
    const layer = plotLayerRef.current;
    const dimLayer = dimensionLayerRef.current;
    if (!map || !layer || !dimLayer) return;

    layer.clearLayers();
    dimLayer.clearLayers();
    const palette = effectiveStyle === 'cad' ? CAD_PLOT_STYLE : PLOT_STATUS_STYLE;
    const bounds = [];

    for (const p of plots || []) {
      const ring = p.boundary?.coordinates?.[0];
      if (!ring || ring.length < 3) continue;
      if (editingPlotId && p.id === editingPlotId) continue; // Rendered as draggable draft polygon

      const baseStyle = palette[p.status] || palette.available;
      const isSelected = p.id === selectedPlotId;

      const geoLayer = L.geoJSON(
        {
          type: 'Feature',
          properties: { id: p.id, plotNumber: p.plotNumber },
          geometry: p.boundary,
        },
        {
          style: isSelected
            ? {
                color: tileMode === 'cad' ? '#181916' : '#FFFFFF',
                weight: 3.5,
                fillColor: '#9B2FAE',
                fillOpacity: 0.88,
              }
            : {
                color: tileMode === 'cad' && effectiveStyle === 'cad' ? '#2C2A25' : baseStyle.color,
                weight: tileMode === 'cad' ? 1.8 : effectiveStyle === 'cad' ? 1.25 : 2,
                fillColor: baseStyle.fillColor,
                fillOpacity: tileMode === 'cad' ? 0.96 : baseStyle.fillOpacity,
              },
        },
      );

      geoLayer.on('click', (e) => {
        if (drawMode && drawMode !== 'pick_center') return;
        L.DomEvent.stopPropagation(e);
        onSelectPlot?.(p);
      });

      geoLayer.addTo(layer);

      const centroid = polygonCentroid(ring);
      if (centroid) {
        if (isSelected) {
          const calc = polygonAreaMetrics(ring);
          const displaySqFt = p.sizeSqFt > 0 ? Number(p.sizeSqFt) : calc.sqFt;
          const displayM2 = p.sizeSqFt > 0 ? Number(p.sizeSqFt) / 10.7639104 : calc.m2;
          L.marker([centroid[1], centroid[0]], {
            interactive: false,
            icon: L.divIcon({
              className: 'cad-plot-label-wrap',
              html: `<div class="cad-plot-selected-label"><strong>${escapeHtml(p.plotNumber)}</strong><span>${displayM2.toFixed(2)} m²</span><b>${displaySqFt.toLocaleString('en-IN', { maximumFractionDigits: 2 })} ft²</b></div>`,
              iconSize: [0, 0],
            }),
          }).addTo(dimLayer);

          // Render exact side length dimension labels around every edge of the selected plot.
          const corners = openRing(ring);
          for (let i = 0; i < corners.length; i++) {
            const a = corners[i];
            const b = corners[(i + 1) % corners.length];
            const len = edgeLengthMeters(a, b);
            if (len < 0.5) continue;
            const midLat = (a[1] + b[1]) / 2;
            const midLng = (a[0] + b[0]) / 2;
            L.marker([midLat, midLng], {
              interactive: false,
              icon: L.divIcon({
                className: 'plot-dim-badge-wrap',
                html: `<span class="plot-dim-badge">${formatMeters(len)}</span>`,
                iconSize: [0, 0],
              }),
            }).addTo(dimLayer);
          }
        } else {
          const calc = polygonAreaMetrics(ring);
          const displaySqFt = p.sizeSqFt > 0 ? Number(p.sizeSqFt) : calc.sqFt;
          const dimsText = p.dimensions || '';
          L.marker([centroid[1], centroid[0]], {
            interactive: false,
            icon: L.divIcon({
              className: 'cad-plot-label-wrap',
              html: `<span class="cad-plot-num ${effectiveStyle === 'status' ? 'is-dark-bg' : ''}">${escapeHtml(p.plotNumber)}${tileMode === 'cad' ? `<small class="cad-plot-sub">${dimsText ? escapeHtml(dimsText) : `${Math.round(displaySqFt)} ft²`}</small>` : ''}</span>`,
              iconSize: [0, 0],
            }),
          }).addTo(layer);
        }
      }

      const b = geoLayer.getBounds();
      if (b.isValid()) bounds.push(b);
    }

    if (bounds.length > 0 && !drawMode && !hasFittedOnceRef.current) {
      hasFittedOnceRef.current = true;
      const combined = bounds.reduce((acc, b) => acc.extend(b), bounds[0]);
      map.fitBounds(combined, { padding: [36, 36], maxZoom: 20, animate: false });
    }
  }, [plots, selectedPlotId, onSelectPlot, drawMode, effectiveStyle, tileMode, editingPlotId]);

  // Render active draft / editing polygon with DRAGGABLE corner handles + live edge lengths.
  useEffect(() => {
    const map = mapRef.current;
    const layer = draftLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    if (drawMode === 'pick_center' && isValidLatLng(appliedCenter?.lat, appliedCenter?.lng)) {
      L.marker([Number(appliedCenter.lat), Number(appliedCenter.lng)], {
        interactive: false,
        icon: L.divIcon({
          className: 'cad-zone-label-wrap',
          html: `<div class="cad-pin-badge"><span></span><small>Project Center Pin</small></div>`,
          iconSize: [0, 0],
        }),
      }).addTo(layer);
    } else if (searchedPin && isValidLatLng(searchedPin.lat, searchedPin.lng)) {
      L.marker([Number(searchedPin.lat), Number(searchedPin.lng)], {
        interactive: false,
        icon: L.divIcon({
          className: 'cad-zone-label-wrap',
          html: `<div class="cad-pin-badge"><span></span><small>${escapeHtml(String(searchedPin.label || 'Searched Location').slice(0, 34))}</small></div>`,
          iconSize: [0, 0],
        }),
      }).addTo(layer);
    }

    if (!draftVertices.length) return;
    const latLngs = draftVertices.map(([lng, lat]) => [lat, lng]);

    if (drawGeometryType === 'LineString' && latLngs.length >= 2) {
      L.polyline(latLngs, { color: '#2B2E32', weight: 10, opacity: 0.85 }).addTo(layer);
      L.polyline(latLngs, { color: '#FFFFFF', weight: 2, dashArray: '6 4' }).addTo(layer);
    } else if (latLngs.length >= 3) {
      L.polygon(latLngs, {
        color: drawMode === 'boundary' ? '#AD721F' : tileMode === 'cad' ? '#181916' : '#FFFFFF',
        weight: 2.5,
        fillColor: drawMode === 'boundary' ? '#EFDAB6' : '#9B2FAE',
        fillOpacity: drawMode === 'boundary' ? 0.25 : 0.45,
        dashArray: '5 4',
      }).addTo(layer);

      const metrics = polygonAreaMetrics(draftVertices);
      const centroid = polygonCentroid(draftVertices);
      if (centroid && metrics.m2 > 0) {
        L.marker([centroid[1], centroid[0]], {
          interactive: false,
          icon: L.divIcon({
            className: 'cad-plot-label-wrap',
            html: `<div class="cad-plot-selected-label"><span>${metrics.m2.toFixed(1)} m²</span><b>${Math.round(metrics.sqFt).toLocaleString('en-IN')} ft²</b></div>`,
            iconSize: [0, 0],
          }),
        }).addTo(layer);
      }

      // Live edge measurements on draft polygon
      for (let i = 0; i < draftVertices.length; i++) {
        const a = draftVertices[i];
        const b = draftVertices[(i + 1) % draftVertices.length];
        const len = edgeLengthMeters(a, b);
        if (len < 0.3) continue;
        L.marker([(a[1] + b[1]) / 2, (a[0] + b[0]) / 2], {
          interactive: false,
          icon: L.divIcon({
            className: 'plot-dim-badge-wrap',
            html: `<span class="plot-dim-badge is-live">${formatMeters(len)}</span>`,
            iconSize: [0, 0],
          }),
        }).addTo(layer);
      }
    } else if (latLngs.length === 2) {
      L.polyline(latLngs, { color: '#AD721F', weight: 2.5, dashArray: '5 4' }).addTo(layer);
      const len = edgeLengthMeters(draftVertices[0], draftVertices[1]);
      L.marker(
        [(draftVertices[0][1] + draftVertices[1][1]) / 2, (draftVertices[0][0] + draftVertices[1][0]) / 2],
        {
          interactive: false,
          icon: L.divIcon({
            className: 'plot-dim-badge-wrap',
            html: `<span class="plot-dim-badge is-live">${formatMeters(len)}</span>`,
            iconSize: [0, 0],
          }),
        },
      ).addTo(layer);
    }

    // Draggable vertex handles for effortless mouse adjustment!
    draftVertices.forEach((pt, idx) => {
      const isFirst = idx === 0 && drawGeometryType === 'Polygon' && draftVertices.length >= 3;
      const handle = L.marker([pt[1], pt[0]], {
        draggable: Boolean(onUpdateDraftVertices),
        icon: L.divIcon({
          className: 'cad-vertex-handle-wrap',
          html: `<span class="cad-vertex-handle ${isFirst ? 'is-first' : ''}" title="${onUpdateDraftVertices ? 'Drag to adjust corner' : ''}"></span>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7],
        }),
      });

      if (onUpdateDraftVertices) {
        handle.on('dragend', (ev) => {
          const ll = ev.target.getLatLng();
          let nextPt = [roundCoord(ll.lng), roundCoord(ll.lat)];
          if (snapEnabled) {
            const zoom = map.getZoom();
            const snapMeters = Math.max(0.8, Math.min(8, 22 / Math.pow(2, Math.max(0, zoom - 16))));
            const res = snapPointToFeatures(nextPt, {
              plots,
              projectBoundary,
              commonAreas,
              excludePlotId: editingPlotId,
              snapMeters,
            });
            nextPt = res.point;
          }
          const updated = draftVertices.map((v, i) => (i === idx ? nextPt : v));
          onUpdateDraftVertices(updated);
        });
      }

      if (isFirst && onCloseDraftPolygon) {
        handle.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          onCloseDraftPolygon();
        });
      }

      handle.addTo(layer);
    });
  }, [
    draftVertices,
    drawMode,
    drawGeometryType,
    tileMode,
    appliedCenter?.lat,
    appliedCenter?.lng,
    searchedPin,
    onUpdateDraftVertices,
    onCloseDraftPolygon,
    snapEnabled,
    plots,
    projectBoundary,
    commonAreas,
    editingPlotId,
  ]);

  const applySearchedLocation = (item) => {
    if (!item) return;
    const lat = roundCoord(Number(item.lat));
    const lng = roundCoord(Number(item.lng));
    if (!isValidLatLng(lat, lng)) return;
    lastCenterRef.current = { lat, lng };
    setAppliedCenter({ lat, lng });
    setSearchedPin({ lat, lng, label: item.label || `${lat}, ${lng}` });
    if (mapRef.current) {
      mapRef.current.stop();
      mapRef.current.setView([lat, lng], 17, { animate: false });
    }
    if (drawMode === 'pick_center') {
      onPickCenter?.({ lat, lng });
    }
    setSearchMsg(`Centered on: ${String(item.label || `${lat}, ${lng}`).slice(0, 75)}`);
  };

  const handleGeoSearch = async (e) => {
    if (e) {
      e.preventDefault?.();
      e.stopPropagation?.();
    }
    const q = searchQuery.trim();
    if (!q) {
      setSearchMsg('Enter a locality, city, address, or "lat, lng" coordinates.');
      return;
    }
    setSearching(true);
    setSearchMsg('');
    setSearchResults([]);
    try {
      // Instant client-side "lat, lng" coordinate support
      const coordMatch = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
      if (coordMatch && isValidLatLng(coordMatch[1], coordMatch[2])) {
        const direct = {
          label: `GPS Pin (${roundCoord(coordMatch[1])}, ${roundCoord(coordMatch[2])})`,
          lat: roundCoord(coordMatch[1]),
          lng: roundCoord(coordMatch[2]),
        };
        applySearchedLocation(direct);
        return;
      }

      const res = await plotMapApi.geocode(q);
      const list = Array.isArray(res?.results) ? res.results : [];
      if (list.length === 0) {
        setSearchMsg('Location not found. Try a broader locality/city name or paste "lat, lng".');
        return;
      }
      setSearchResults(list);
      applySearchedLocation(list[0]);
    } catch (err) {
      setSearchMsg(err?.message || 'Location search unavailable. Enter coordinates manually.');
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

  const selectedMetrics = useMemo(() => {
    if (!selectedPlot?.boundary?.coordinates?.[0]) return null;
    const calc = polygonAreaMetrics(selectedPlot.boundary.coordinates[0]);
    const sqFt = selectedPlot.sizeSqFt > 0 ? Number(selectedPlot.sizeSqFt) : calc.sqFt;
    const m2 = selectedPlot.sizeSqFt > 0 ? Number(selectedPlot.sizeSqFt) / 10.7639104 : calc.m2;
    return { m2, sqFt };
  }, [selectedPlot]);

  const selectedStatusMeta =
    selectedPlot && (PLOT_STATUS_STYLE[selectedPlot.status] || PLOT_STATUS_STYLE.available);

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
        <div className="stack-tight" role="search" aria-label="Search map location">
          <div className="row-actions" style={{ flexWrap: 'wrap' }}>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleGeoSearch(e);
                }
              }}
              placeholder="Search locality, city, address, or lat, lng (e.g. Wardha Road, Nagpur)…"
              style={{ flex: 1, minWidth: '200px' }}
            />
            <button
              type="button"
              className="btn btn-sm btn-outline"
              disabled={searching}
              onClick={handleGeoSearch}
            >
              {searching ? 'Searching…' : 'Search Location'}
            </button>
            {searchedPin && drawMode !== 'pick_center' && onPickCenter && (
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => {
                  onPickCenter({ lat: searchedPin.lat, lng: searchedPin.lng });
                  setSearchMsg(`Project center updated to ${searchedPin.lat}, ${searchedPin.lng}`);
                }}
              >
                Set as Project Center
              </button>
            )}
            {searchMsg && <small className="text-muted">{searchMsg}</small>}
          </div>
          {searchResults.length > 1 && (
            <div className="chip-group" style={{ flexWrap: 'wrap' }}>
              {searchResults.map((item, idx) => (
                <button
                  key={`${item.lat}-${item.lng}-${idx}`}
                  type="button"
                  className={`chip-btn ${
                    searchedPin &&
                    Math.abs(searchedPin.lat - item.lat) < 0.00001 &&
                    Math.abs(searchedPin.lng - item.lng) < 0.00001
                      ? 'active'
                      : ''
                  }`}
                  style={{ fontSize: '0.72rem' }}
                  onClick={() => applySearchedLocation(item)}
                >
                  {String(item.label).split(',').slice(0, 2).join(', ')}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
        <div className="chip-group" style={{ flexWrap: 'wrap' }}>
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
          {showCadToggle && (
            <button
              type="button"
              className={`chip-btn ${tileMode === 'cad' ? 'active' : ''}`}
              onClick={() => {
                setTileMode('cad');
                if ((plots?.length || 0) > 0 || projectBoundary?.coordinates?.[0]?.length >= 3) {
                  setTimeout(() => fitToAll(), 40);
                }
              }}
              title="Switch to clean 2D architectural CAD blueprint view"
            >
              CAD Layout
            </button>
          )}
          {showCadToggle && (plots?.length || 0) > 0 && (
            <button
              type="button"
              className={`chip-btn ${visualStyle === 'status' ? 'active' : ''}`}
              onClick={() => setVisualStyle((v) => (v === 'status' ? 'cad' : 'status'))}
              title="Toggle availability status color heatmap on plots"
            >
              Status Colors
            </button>
          )}
          <button
            type="button"
            className={`chip-btn ${isFullscreen ? 'active' : ''}`}
            onClick={() => setIsFullscreen((f) => !f)}
          >
            {isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
          </button>
          {hoverSnapInfo && (
            <span className="badge badge-approved" style={{ fontSize: '0.72rem' }}>
              {hoverSnapInfo === 'close'
                ? 'Click to close polygon'
                : hoverSnapInfo === 'corner'
                  ? 'Snapped to corner'
                  : 'Snapped to edge'}
            </span>
          )}
        </div>
        <div className="row-actions" style={{ flexWrap: 'wrap', gap: '0.55rem', fontSize: '0.76rem' }}>
          <span><span className="legend-dot" style={{ background: effectiveStyle === 'cad' ? '#EFECE3' : '#2E7D32', border: '1px solid #554E45' }} /> Available</span>
          <span><span className="legend-dot" style={{ background: effectiveStyle === 'cad' ? '#C9CAC7' : '#1565C0' }} /> Booked</span>
          <span><span className="legend-dot" style={{ background: effectiveStyle === 'cad' ? '#EDD3A4' : '#AD721F' }} /> On Hold</span>
          <span><span className="legend-dot" style={{ background: effectiveStyle === 'cad' ? '#A3A3A0' : '#C62828' }} /> Sold</span>
          <span><span className="legend-dot" style={{ background: '#6BA143' }} /> Open Space</span>
          <span><span className="legend-dot" style={{ background: '#2980D9' }} /> Amenity</span>
        </div>
      </div>

      {tileFailed && tileMode !== 'cad' && (
        <div className="alert alert-info">
          Map tiles could not load in this environment — switch to <strong>CAD Layout</strong> or
          use the interactive polygons below.
        </div>
      )}

      <div
        className={`cad-map-stage ${tileMode === 'cad' ? 'is-cad-mode' : ''}`}
        style={{
          height: isFullscreen ? 'calc(100vh - 145px)' : height,
        }}
      >
        <div
          ref={containerRef}
          style={{
            height: '100%',
            width: '100%',
            cursor: drawMode ? 'crosshair' : 'grab',
          }}
        />

        {tileMode === 'cad' && (
          <div className="cad-blueprint-compass" aria-hidden="true">
            <strong>N ↑</strong>
            <small>2D CAD Blueprint</small>
          </div>
        )}

        {/* Top-Left Project Badge & Filters pill (matches reference screenshot) */}
        {(projectBadge || quickActions?.onToggleFilters) && (
          <div className="cad-map-topleft">
            {projectBadge && <div className="cad-project-badge">{projectBadge}</div>}
            {quickActions?.onToggleFilters && (
              <button
                type="button"
                className="cad-dark-pill"
                onClick={quickActions.onToggleFilters}
              >
                Filters
              </button>
            )}
          </div>
        )}

        {/* Top-Right Floating Selected Plot Info Card (matches screenshot 2!) */}
        {showFloatingPlotCard && selectedPlot && !drawMode && cardHiddenForId !== selectedPlot.id && (
          <div className="cad-plot-floating-card" role="region" aria-label="Selected plot summary">
            <div className="cad-plot-card-head">
              <div>
                <small>Plot</small>
                <strong>{selectedPlot.plotNumber}</strong>
              </div>
              <div className="cad-plot-card-actions">
                <button
                  type="button"
                  aria-label={cardCollapsed ? 'Expand plot details' : 'Collapse plot details'}
                  onClick={() => setCardCollapsed((c) => !c)}
                >
                  {cardCollapsed ? '▾' : '▴'}
                </button>
                <button
                  type="button"
                  aria-label="Close plot card"
                  onClick={() => setCardHiddenForId(selectedPlot.id)}
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="cad-plot-card-status">
              <span
                className="legend-dot"
                style={{ background: selectedStatusMeta?.dot || '#2E7D32' }}
              />
              <span>{selectedStatusMeta?.label || selectedPlot.status}</span>
            </div>
            {!cardCollapsed && (
              <div className="cad-plot-card-body">
                {selectedMetrics && (
                  <div className="cad-plot-card-row">
                    <span>Area</span>
                    <strong>
                      {selectedMetrics.m2.toFixed(1)} m² / {Math.round(selectedMetrics.sqFt).toLocaleString('en-IN')} ft²
                    </strong>
                  </div>
                )}
                {selectedPlot.facing && (
                  <div className="cad-plot-card-row">
                    <span>Facing</span>
                    <strong style={{ textTransform: 'capitalize' }}>
                      {selectedPlot.facing.replace(/_/g, ' ')}
                    </strong>
                  </div>
                )}
                {selectedPlot.price > 0 && (
                  <div className="cad-plot-card-row">
                    <span>Price</span>
                    <strong>₹{Number(selectedPlot.price).toLocaleString('en-IN')}</strong>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Right Vertical Icon Rail (Info / Photos / Brochure) */}
        {quickActions && (quickActions.onInfo || quickActions.onPhotos || quickActions.brochureUrl) && (
          <div className="cad-map-rail">
            {quickActions.onInfo && (
              <button type="button" onClick={quickActions.onInfo} title="Project Info">
                <span>ⓘ</span>
                <small>Info</small>
              </button>
            )}
            {quickActions.onPhotos && (
              <button type="button" onClick={quickActions.onPhotos} title="Project Photos">
                <span>▤</span>
                <small>Photos</small>
              </button>
            )}
            {quickActions.brochureUrl && (
              <a
                href={quickActions.brochureUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Download Brochure"
              >
                <span>📄</span>
                <small>Brochure</small>
              </a>
            )}
          </div>
        )}

        {/* Bottom-Right Custom Zoom & Fit Controls */}
        <div className="cad-map-zoom">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => mapRef.current?.zoomIn()}
          >
            +
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => mapRef.current?.zoomOut()}
          >
            −
          </button>
          <button
            type="button"
            aria-label="Fit layout to view"
            title="Fit layout to screen"
            onClick={fitToAll}
          >
            ⌖
          </button>
        </div>
      </div>

      {tileFailed && tileMode !== 'cad' && plots.length > 0 && (
        <PlainLayoutSvg
          plots={plots}
          selectedPlotId={selectedPlotId}
          onSelectPlot={onSelectPlot}
        />
      )}
    </div>
  );
}
