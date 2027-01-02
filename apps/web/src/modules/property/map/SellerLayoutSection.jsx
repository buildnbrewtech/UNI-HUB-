import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ALL_PLOT_AREA_UNITS,
  ALL_PLOT_STATUSES,
  CONSENT_TERMS_VERSION,
  FACING_DIRECTIONS,
  FILE_CATEGORIES,
  LAYOUT_STATUS,
  MAPPING_WORKFLOW_STATUS,
  MAX_PLOTS_PER_LAYOUT,
  PLANS,
  PLOT_AREA_UNITS,
  PLOT_HOLD_REQUEST_STATUS,
  PLOT_STATUS,
  PROPERTY_STATUS,
  convertPlotAreaToSqFt,
  validateLayoutRequest,
} from '@uniihub/shared';
import { openPrivateFileUrl, resolveApiUrl } from '../../../lib/apiClient.js';
import { filesApi } from '../../../lib/coreApi.js';
import { propertyApi } from '../api.js';
import Button from '../../../components/Button.jsx';
import ConfirmDialog from '../../../components/ConfirmDialog.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import ErrorMessage from '../../../components/ErrorMessage.jsx';
import FormField from '../../../components/FormField.jsx';
import Loader from '../../../components/Loader.jsx';
import SatellitePlotMap from './SatellitePlotMap.jsx';
import {
  estimateDimensionsLabel,
  isValidLatLng,
  openRing,
  polygonAreaMetrics,
  straightenPolygonRing,
  subdivideQuadIntoGrid,
  suggestNextPlotNumber,
} from './plotGeometry.js';
import { plotMapApi } from './api.js';

const WORKFLOW_LABELS = {
  draft: 'Private Draft',
  submitted: 'Submitted for Verification',
  under_review: 'Under Admin Review',
  documents_required: 'Corrections / Docs Requested',
  mapping_in_progress: 'Admin Mapping in Progress',
  mapping_completed: 'Mapping Completed',
  pending_provider_review: 'Pending Your Review',
  approved: 'Approved — Pending Publish',
  published: 'Verified & Public',
  rejected: 'Rejected',
};

const AREA_UNIT_LABELS = {
  sq_ft: 'Sq. Ft',
  sq_yd: 'Sq. Yd (Gaj)',
  sq_m: 'Sq. Meter',
  acre: 'Acre',
};

const DRAW_ELEMENT_PRESETS = [
  { id: 'boundary', label: 'Project Boundary', hint: 'Click 3+ corners on the map to outline the overall site.' },
  { id: 'plot', label: 'Individual Plot', hint: 'Click 3+ corners for a plot polygon, then enter number, size & price.' },
  { id: 'road', label: 'Internal Road', hint: 'Click 2+ points along the road centerline.' },
  { id: 'entrance', label: 'Main Entrance', hint: 'Click 1 point at the project entry gate.' },
  { id: 'common_space', label: 'Common Area / Park', hint: 'Click 3+ corners to mark open space or garden.' },
  { id: 'amenity', label: 'Amenity Zone', hint: 'Click 3+ corners for clubhouse, water tank, or utility zone.' },
];

export default function SellerLayoutSection({ isPremium, layoutUsedAt, onRefreshParent }) {
  const [layouts, setLayouts] = useState(null);
  const [myProps, setMyProps] = useState([]);
  const [activeLayoutId, setActiveLayoutId] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState('studio'); // 'studio' | 'details' | 'verify' | 'share' | 'revision'
  const [error, setError] = useState(null);
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState('');
  const [copiedText, setCopiedText] = useState('');
  const [selectedPlot, setSelectedPlot] = useState(null);
  const [correctionNotes, setCorrectionNotes] = useState({});
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Create new private project form
  const [createForm, setCreateForm] = useState({
    linkedPropertyId: '',
    title: '',
    developerName: '',
    description: '',
    city: 'Nagpur',
    locality: '',
    exactAddress: '',
    lat: '21.1458',
    lng: '79.0882',
    totalAreaSqFt: '',
    estimatedPlots: '20',
    amenitiesText: 'Internal Concrete Roads, Entrance Arch, Street Lighting, Underground Drainage',
  });
  const [createErrors, setCreateErrors] = useState({});

  // Edit active layout metadata & submission docs
  const [editForm, setEditForm] = useState({
    title: '',
    developerName: '',
    description: '',
    city: '',
    locality: '',
    exactAddress: '',
    lat: '',
    lng: '',
    totalAreaSqFt: '',
    estimatedPlots: '20',
    amenitiesText: '',
    consentAccepted: false,
  });
  const [uploadedPhotos, setUploadedPhotos] = useState([]);
  const [uploadedBrochure, setUploadedBrochure] = useState(null);
  const [uploadedOwnershipDocs, setUploadedOwnershipDocs] = useState([]);

  // Interactive Leaflet drawing state
  const [drawTool, setDrawTool] = useState('plot');
  const [draftVertices, setDraftVertices] = useState([]);
  const [redoVertices, setRedoVertices] = useState([]);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [editingPlotId, setEditingPlotId] = useState('');
  const [gridRows, setGridRows] = useState('1');
  const [gridCols, setGridCols] = useState('4');
  const [gridDefaultPrice, setGridDefaultPrice] = useState('2500000');
  const [gridDefaultFacing, setGridDefaultFacing] = useState(FACING_DIRECTIONS[2]);
  const [featureLabel, setFeatureLabel] = useState('');
  const [commonSpaceSubtype, setCommonSpaceSubtype] = useState('park');

  const [plotForm, setPlotForm] = useState({
    plotNumber: '',
    areaValue: '',
    areaUnit: PLOT_AREA_UNITS.SQ_FT,
    dimensions: '',
    facing: FACING_DIRECTIONS[2],
    price: '',
    status: PLOT_STATUS.AVAILABLE,
    notes: '',
  });

  // Revision form for already-approved live layouts
  const [revisionNote, setRevisionNote] = useState('');
  const [revisionTitle, setRevisionTitle] = useState('');
  const [revisionDescription, setRevisionDescription] = useState('');
  const [revisionBoundary, setRevisionBoundary] = useState(null);

  const loadMine = useCallback(
    (preferId = '') => {
      setError(null);
      Promise.all([plotMapApi.listMine(), propertyApi.listMine().catch(() => [])])
        .then(([res, props]) => {
          const list = res.layouts || [];
          const linkableProps = (props || []).filter(
            (p) => p && String(p.status || '').toLowerCase() !== PROPERTY_STATUS.REJECTED,
          );
          setLayouts(list);
          setMyProps(linkableProps);
          setCreateForm((f) =>
            f.linkedPropertyId && !linkableProps.some((p) => p.id === f.linkedPropertyId)
              ? { ...f, linkedPropertyId: '' }
              : f,
          );
          const nextId =
            preferId ||
            (list.some((x) => x.id === activeLayoutId) ? activeLayoutId : list[0]?.id || '');
          setActiveLayoutId(nextId);
          if (list.length === 0) setShowCreateForm(true);
        })
        .catch(setError);
    },
    [activeLayoutId],
  );

  useEffect(() => {
    loadMine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeLayout = layouts?.find((l) => l.id === activeLayoutId) || null;

  useEffect(() => {
    if (!activeLayout) return;
    setEditForm({
      title: activeLayout.title || '',
      developerName: activeLayout.developerName || '',
      description: activeLayout.description || '',
      city: activeLayout.city || '',
      locality: activeLayout.locality || '',
      exactAddress: activeLayout.exactAddress || '',
      lat: String(activeLayout.coordinates?.lat ?? '21.1458'),
      lng: String(activeLayout.coordinates?.lng ?? '79.0882'),
      totalAreaSqFt: activeLayout.totalAreaSqFt ? String(activeLayout.totalAreaSqFt) : '',
      estimatedPlots: String(activeLayout.estimatedPlots || 20),
      amenitiesText: (activeLayout.amenities || []).join(', '),
      consentAccepted: Boolean(activeLayout.sellerConsent?.accepted),
    });
    setUploadedPhotos(activeLayout.photos || []);
    setUploadedBrochure(activeLayout.brochure || null);
    setUploadedOwnershipDocs(activeLayout.ownershipDocs || []);
    setRevisionTitle(activeLayout.pendingRevision?.title || activeLayout.title || '');
    setRevisionDescription(
      activeLayout.pendingRevision?.description || activeLayout.description || '',
    );
    setRevisionNote(activeLayout.pendingRevision?.note || '');
    setRevisionBoundary(
      activeLayout.pendingRevision?.projectBoundary || activeLayout.projectBoundary || null,
    );
    setDraftVertices([]);
    setRedoVertices([]);
    setSelectedPlot(activeLayout.plots?.[0] || null);
  }, [activeLayout?.id]);

  const isApprovedLive = Boolean(
    activeLayout && (activeLayout.status === LAYOUT_STATUS.LIVE || activeLayout.isVerifiedPublic),
  );
  const canDirectEdit = Boolean(
    activeLayout &&
      !isApprovedLive &&
      (activeLayout.isPrivateDraft ||
        activeLayout.status === LAYOUT_STATUS.DRAFT ||
        [
          MAPPING_WORKFLOW_STATUS.DRAFT,
          MAPPING_WORKFLOW_STATUS.DOCUMENTS_REQUIRED,
          MAPPING_WORKFLOW_STATUS.REJECTED,
        ].includes(activeLayout.mappingStatus)),
  );

  const addVertex = (pt) => {
    setDraftVertices((prev) => [...prev, pt]);
    setRedoVertices([]);
  };

  const undoVertex = () => {
    setDraftVertices((prev) => {
      if (!prev.length) return prev;
      const last = prev[prev.length - 1];
      setRedoVertices((r) => [last, ...r]);
      return prev.slice(0, -1);
    });
  };

  const redoVertex = () => {
    setRedoVertices((r) => {
      if (!r.length) return r;
      const [first, ...rest] = r;
      setDraftVertices((prev) => [...prev, first]);
      return rest;
    });
  };

  const clearVertices = () => {
    setDraftVertices([]);
    setRedoVertices([]);
    setEditingPlotId('');
  };

  const handleStartEditPlot = (p) => {
    if (!p) return;
    setSelectedPlot(p);
    setDrawTool('plot');
    setEditingPlotId(p.id);
    const corners = openRing(p.boundary?.coordinates?.[0] || []);
    setDraftVertices(corners);
    setRedoVertices([]);
    setPlotForm({
      plotNumber: String(p.plotNumber || ''),
      areaValue: String(p.areaValue ?? p.sizeSqFt ?? ''),
      areaUnit: p.areaUnit || PLOT_AREA_UNITS.SQ_FT,
      dimensions: p.dimensions || '',
      facing: p.facing || FACING_DIRECTIONS[2],
      price: String(p.price ?? ''),
      status: p.status || PLOT_STATUS.AVAILABLE,
      notes: p.notes || '',
    });
    setInfo(`Editing Plot ${p.plotNumber} — drag white corners on the map to adjust, or update metadata below.`);
  };

  const handleAutoFillFromPolygon = () => {
    if (draftVertices.length < 3 || !activeLayout) return;
    const metrics = polygonAreaMetrics(draftVertices);
    const nextNum = editingPlotId ? plotForm.plotNumber : suggestNextPlotNumber(activeLayout.plots || []);
    const dims = estimateDimensionsLabel(draftVertices);
    setPlotForm((f) => ({
      ...f,
      plotNumber: f.plotNumber || nextNum,
      areaValue: String(Math.round(metrics.sqFt)),
      areaUnit: PLOT_AREA_UNITS.SQ_FT,
      dimensions: dims || f.dimensions,
    }));
  };

  const handleAutoSubdivideBlock = async () => {
    if (!activeLayout) return;
    if (draftVertices.length !== 4) {
      setError('Click exactly 4 corners around a plot block to auto-split into a numbered plot grid.');
      return;
    }
    const r = Math.max(1, Math.min(20, Number(gridRows) || 1));
    const c = Math.max(1, Math.min(20, Number(gridCols) || 1));
    const existingCount = activeLayout.plots?.length || 0;
    if (existingCount + r * c > MAX_PLOTS_PER_LAYOUT) {
      setError(`This grid would exceed the maximum of ${MAX_PLOTS_PER_LAYOUT} plots per layout.`);
      return;
    }
    const cells = subdivideQuadIntoGrid(draftVertices, r, c);
    setBusy(true);
    setError(null);
    setInfo('');
    try {
      let runningPlots = activeLayout.plots || [];
      for (const ring of cells) {
        const metrics = polygonAreaMetrics(ring);
        const plotNumber = suggestNextPlotNumber(runningPlots);
        const dims = estimateDimensionsLabel(ring);
        const res = await plotMapApi.sellerAddPlot(activeLayout.id, {
          plotNumber,
          areaValue: Math.round(metrics.sqFt),
          areaUnit: PLOT_AREA_UNITS.SQ_FT,
          sizeSqFt: Math.round(metrics.sqFt),
          dimensions: dims,
          facing: gridDefaultFacing,
          price: Number(gridDefaultPrice) || 0,
          status: PLOT_STATUS.AVAILABLE,
          notes: '',
          boundary: { type: 'Polygon', coordinates: [ring] },
        });
        runningPlots = res.layout.plots || [];
        setLayouts((prev) => (prev || []).map((x) => (x.id === res.layout.id ? res.layout : x)));
      }
      clearVertices();
      setInfo(`Auto-generated ${cells.length} adjusted plots! Click any plot to fine-tune its corners, number, or price.`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const drawnMetrics = draftVertices.length >= 3 ? polygonAreaMetrics(draftVertices) : { m2: 0, sqFt: 0, acres: 0 };
  const drawnSqFt = Math.round(drawnMetrics.sqFt);

  const handleCreatePrivateDraft = async (e) => {
    e.preventDefault();
    const amenities = createForm.amenitiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const rawLat = String(createForm.lat ?? '').trim();
    const rawLng = String(createForm.lng ?? '').trim();
    const payload = {
      ...(createForm.linkedPropertyId && { linkedPropertyId: createForm.linkedPropertyId }),
      title: createForm.title.trim(),
      developerName: createForm.developerName.trim(),
      description: createForm.description.trim(),
      city: createForm.city.trim(),
      locality: createForm.locality.trim(),
      exactAddress: createForm.exactAddress.trim(),
      coordinates: {
        lat: rawLat === '' ? NaN : Number(rawLat),
        lng: rawLng === '' ? NaN : Number(rawLng),
      },
      totalAreaSqFt: createForm.totalAreaSqFt ? Number(createForm.totalAreaSqFt) : undefined,
      estimatedPlots: Number(createForm.estimatedPlots || 20),
      amenities,
      asDraft: true,
    };

    const errs = validateLayoutRequest(payload);
    setCreateErrors(errs);
    if (Object.keys(errs).length) return;

    setBusy(true);
    setError(null);
    setInfo('');
    try {
      const res = await plotMapApi.requestLayout(payload);
      const created = res.layout;
      setShowCreateForm(false);
      setWorkspaceTab('studio');
      setInfo(
        `Private plot draft "${created.title}" created. You can now draw your project boundary, roads, amenities, and plots on the map.`,
      );
      loadMine(created.id);
    } catch (err) {
      if (err.details) setCreateErrors(err.details);
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDraftDetails = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (!activeLayout) return;
    const amenities = editForm.amenitiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const rawEditLat = String(editForm.lat ?? '').trim();
    const rawEditLng = String(editForm.lng ?? '').trim();
    if (!isValidLatLng(rawEditLat, rawEditLng)) {
      setError('Enter a valid Latitude (-85 to 85) and Longitude (-180 to 180).');
      return;
    }

    setBusy(true);
    setError(null);
    setInfo('');
    try {
      const res = await plotMapApi.updatePrivateLayout(activeLayout.id, {
        title: editForm.title.trim(),
        developerName: editForm.developerName.trim(),
        description: editForm.description.trim(),
        city: editForm.city.trim(),
        locality: editForm.locality.trim(),
        exactAddress: editForm.exactAddress.trim(),
        coordinates: { lat: Number(rawEditLat), lng: Number(rawEditLng) },
        totalAreaSqFt: editForm.totalAreaSqFt ? Number(editForm.totalAreaSqFt) : null,
        estimatedPlots: Number(editForm.estimatedPlots || 20),
        amenities,
        photoIds: uploadedPhotos.map((p) => p.id),
        brochureId: uploadedBrochure ? uploadedBrochure.id : null,
        ownershipDocIds: uploadedOwnershipDocs.map((d) => d.id),
        consentAccepted: Boolean(editForm.consentAccepted),
      });
      setLayouts((prev) => (prev || []).map((x) => (x.id === res.layout.id ? res.layout : x)));
      setInfo('Private draft project details saved.');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDrawnFeature = async () => {
    if (!activeLayout) return;

    if (drawTool === 'boundary') {
      if (draftVertices.length < 3) {
        setError('Click at least 3 corner points on the map to draw the project boundary.');
        return;
      }
      const closedRing = [...draftVertices, draftVertices[0]];
      if (isApprovedLive) {
        setRevisionBoundary({ type: 'Polygon', coordinates: [closedRing] });
        clearVertices();
        setInfo('Proposed boundary staged in your Revision draft. Submit the revision for Admin re-verification.');
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const res = await plotMapApi.sellerUpdateGeometry(activeLayout.id, {
          projectBoundary: { type: 'Polygon', coordinates: [closedRing] },
        });
        setLayouts((prev) => (prev || []).map((x) => (x.id === res.layout.id ? res.layout : x)));
        clearVertices();
        setInfo('Overall project boundary saved to your private draft.');
      } catch (err) {
        setError(err);
      } finally {
        setBusy(false);
      }
      return;
    }

    const isEntrance = drawTool === 'entrance';
    const isRoad = drawTool === 'road';
    if (isEntrance && draftVertices.length < 1) {
      setError('Click 1 point on the map to place the project entrance.');
      return;
    }
    if (isRoad && draftVertices.length < 2) {
      setError('Click at least 2 points on the map to draw an internal road.');
      return;
    }
    if (!isEntrance && !isRoad && draftVertices.length < 3) {
      setError('Click at least 3 corners on the map to draw this area.');
      return;
    }

    const type =
      drawTool === 'common_space'
        ? commonSpaceSubtype
        : drawTool === 'amenity'
          ? 'amenity'
          : isEntrance
            ? 'entrance'
            : 'road';
    const geometryType = isEntrance ? 'Point' : isRoad ? 'LineString' : 'Polygon';
    const coordinates = isEntrance
      ? draftVertices[0]
      : isRoad
        ? draftVertices
        : [[...draftVertices, draftVertices[0]]];
    const defaultLabel =
      isEntrance
        ? 'Main Entrance Gate'
        : isRoad
          ? '30 ft Internal Road'
          : type === 'park'
            ? 'Landscaped Garden'
            : type === 'amenity'
              ? 'Clubhouse / Amenity'
              : 'Common Open Space';

    const nextAreas = [
      ...(activeLayout.commonAreas || []),
      {
        id: `ca-${Date.now()}`,
        type,
        label: featureLabel.trim() || defaultLabel,
        geometryType,
        coordinates,
      },
    ];

    setBusy(true);
    setError(null);
    try {
      const res = await plotMapApi.sellerUpdateGeometry(activeLayout.id, {
        commonAreas: nextAreas,
      });
      setLayouts((prev) => (prev || []).map((x) => (x.id === res.layout.id ? res.layout : x)));
      clearVertices();
      setFeatureLabel('');
      setInfo(`${featureLabel.trim() || defaultLabel} saved to private layout.`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveCommonArea = async (areaId) => {
    if (!activeLayout) return;
    const nextAreas = (activeLayout.commonAreas || []).filter((a) => a.id !== areaId);
    setBusy(true);
    setError(null);
    try {
      const res = await plotMapApi.sellerUpdateGeometry(activeLayout.id, {
        commonAreas: nextAreas,
      });
      setLayouts((prev) => (prev || []).map((x) => (x.id === res.layout.id ? res.layout : x)));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDrawnPlot = async (e) => {
    e.preventDefault();
    if (!activeLayout) return;
    if (draftVertices.length < 3) {
      setError('Click at least 3 corners on the map to draw the plot polygon first.');
      return;
    }
    const areaVal = plotForm.areaValue
      ? Number(plotForm.areaValue)
      : drawnSqFt > 0
        ? drawnSqFt
        : 0;
    const unit = plotForm.areaValue ? plotForm.areaUnit : PLOT_AREA_UNITS.SQ_FT;
    const plotNum = plotForm.plotNumber.trim() || suggestNextPlotNumber(activeLayout.plots || []);
    const dims = plotForm.dimensions.trim() || estimateDimensionsLabel(draftVertices);
    const closedRing = [...draftVertices, draftVertices[0]];

    setBusy(true);
    setError(null);
    try {
      const payload = {
        plotNumber: plotNum,
        areaValue: areaVal,
        areaUnit: unit,
        sizeSqFt: convertPlotAreaToSqFt(areaVal, unit),
        dimensions: dims,
        facing: plotForm.facing,
        price: Number(plotForm.price),
        status: plotForm.status,
        notes: plotForm.notes.trim(),
        boundary: { type: 'Polygon', coordinates: [closedRing] },
      };
      const res = editingPlotId
        ? await plotMapApi.sellerUpdatePlot(activeLayout.id, editingPlotId, payload)
        : await plotMapApi.sellerAddPlot(activeLayout.id, payload);
      setLayouts((prev) => (prev || []).map((x) => (x.id === res.layout.id ? res.layout : x)));
      const wasEdit = Boolean(editingPlotId);
      clearVertices();
      setPlotForm((f) => ({
        ...f,
        plotNumber: '',
        areaValue: '',
        dimensions: '',
        price: '',
        notes: '',
      }));
      setInfo(
        wasEdit
          ? `Plot ${plotNum} updated and saved.`
          : `Plot ${plotNum} saved to your private layout.`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePlotField = async (plotId, patch) => {
    if (!activeLayout) return;
    setBusy(true);
    setError(null);
    try {
      const res = await plotMapApi.sellerUpdatePlot(activeLayout.id, plotId, patch);
      setLayouts((prev) => (prev || []).map((x) => (x.id === res.layout.id ? res.layout : x)));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePlot = async (plotId) => {
    if (!activeLayout) return;
    setBusy(true);
    setError(null);
    try {
      const res = await plotMapApi.sellerDeletePlot(activeLayout.id, plotId);
      setLayouts((prev) => (prev || []).map((x) => (x.id === res.layout.id ? res.layout : x)));
      setInfo('Plot removed from private draft.');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e, category) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setUploading(category);
    setError(null);
    try {
      for (const file of files) {
        const asset = await filesApi.upload(file, category);
        if (category === FILE_CATEGORIES.BROCHURE) {
          setUploadedBrochure(asset);
        } else if (category === FILE_CATEGORIES.PHOTO) {
          setUploadedPhotos((prev) => [...prev, asset]);
        } else {
          setUploadedOwnershipDocs((prev) => [...prev, asset]);
        }
      }
    } catch (err) {
      setError(err);
    } finally {
      setUploading('');
    }
  };

  const openPrivateDoc = async (fileId) => {
    try {
      const link = await filesApi.getPrivateLink(fileId);
      await openPrivateFileUrl(link.url);
    } catch (err) {
      setError(err);
    }
  };

  const handleSubmitForVerification = async () => {
    if (!activeLayout) return;
    const amenities = editForm.amenitiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setBusy(true);
    setError(null);
    setInfo('');
    try {
      const res = await plotMapApi.submitDraft(activeLayout.id, {
        title: editForm.title.trim(),
        developerName: editForm.developerName.trim(),
        description: editForm.description.trim(),
        city: editForm.city.trim(),
        locality: editForm.locality.trim(),
        exactAddress: editForm.exactAddress.trim(),
        totalAreaSqFt: editForm.totalAreaSqFt ? Number(editForm.totalAreaSqFt) : undefined,
        estimatedPlots: Number(editForm.estimatedPlots || 20),
        amenities,
        photoIds: uploadedPhotos.map((p) => p.id),
        brochureId: uploadedBrochure ? uploadedBrochure.id : undefined,
        ownershipDocIds: uploadedOwnershipDocs.map((d) => d.id),
        consentAccepted: Boolean(editForm.consentAccepted),
      });
      setLayouts((prev) => (prev || []).map((x) => (x.id === res.layout.id ? res.layout : x)));
      setInfo(
        'Submitted to UniiHub Admin Control Center for public verification. Private drafts remain protected until approved.',
      );
      onRefreshParent?.();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleClientPreviewToggle = async (enabled, regenerate = false) => {
    if (!activeLayout) return;
    setBusy(true);
    setError(null);
    try {
      const res = await plotMapApi.manageClientPreview(activeLayout.id, {
        enabled,
        regenerate,
        revoke: !enabled,
      });
      setLayouts((prev) => (prev || []).map((x) => (x.id === res.layout.id ? res.layout : x)));
      setInfo(
        enabled
          ? 'Restricted client presentation link active.'
          : 'Client presentation link disabled.',
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteDraft = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    try {
      await plotMapApi.deletePrivateLayout(deleteTarget.id);
      setDeleteTarget(null);
      setInfo('Private plot draft deleted.');
      loadMine();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitRevision = async (submitNow) => {
    if (!activeLayout) return;
    setBusy(true);
    setError(null);
    try {
      const res = await plotMapApi.saveRevision(activeLayout.id, {
        title: revisionTitle.trim(),
        description: revisionDescription.trim(),
        projectBoundary: revisionBoundary,
        note: revisionNote.trim(),
        submit: submitNow,
      });
      setLayouts((prev) => (prev || []).map((x) => (x.id === res.layout.id ? res.layout : x)));
      setInfo(
        submitNow
          ? 'Revision submitted to UniiHub Admin for re-verification. Your live approved boundaries stay intact until approved.'
          : 'Revision draft saved.',
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleProviderReview = async (id, action) => {
    setBusy(true);
    setError(null);
    setInfo('');
    try {
      const res = await plotMapApi.providerReview(id, {
        action,
        note: correctionNotes[id] || '',
      });
      setLayouts((prev) => (prev || []).map((x) => (x.id === res.layout.id ? res.layout : x)));
      setInfo(
        action === 'approve_for_publish'
          ? 'Layout confirmed and sent to Admin for final publication.'
          : 'Correction request submitted.',
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleHoldAction = async (layoutId, plotId, approve) => {
    setBusy(true);
    setError(null);
    try {
      const res = approve
        ? await plotMapApi.placeHold(layoutId, plotId, {})
        : await plotMapApi.releaseHold(layoutId, plotId);
      setLayouts((prev) => (prev || []).map((x) => (x.id === res.layout.id ? res.layout : x)));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const copyUrl = async (url, label) => {
    await navigator.clipboard?.writeText(url);
    setCopiedText(label);
    setTimeout(() => setCopiedText(''), 2200);
  };

  const clientPreviewUrl = activeLayout?.clientPreviewToken
    ? `${window.location.origin}/layouts/preview/${activeLayout.clientPreviewToken}`
    : '';

  const activePreset = DRAW_ELEMENT_PRESETS.find((d) => d.id === drawTool) || DRAW_ELEMENT_PRESETS[1];
  const mapDrawMode =
    !canDirectEdit && !(isApprovedLive && workspaceTab === 'revision' && drawTool === 'boundary')
      ? false
      : drawTool === 'boundary'
        ? 'boundary'
        : drawTool === 'plot'
          ? 'plot'
          : 'common_area';
  const mapDrawGeoType =
    drawTool === 'road' ? 'LineString' : drawTool === 'entrance' ? 'Point' : 'Polygon';

  return (
    <div className="stack">
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete private plot draft?"
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.title}" and all ${deleteTarget.counts?.total || 0} drawn plots? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Draft"
        busy={busy}
        onConfirm={handleConfirmDeleteDraft}
        onCancel={() => setDeleteTarget(null)}
      />

      <div className="card row-between" style={{ flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <span className="section-eyebrow">Private Mapping Studio &amp; Public Verification</span>
          <h2 style={{ margin: '0.1rem 0 0.25rem' }}>Plot Projects &amp; Interactive Layouts</h2>
          <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
            Create and draw private plot layouts immediately for your own client presentations —
            no Admin approval required for private drafts. Submit for UniiHub Verification whenever
            you are ready to publish publicly on the Marketplace.
          </p>
        </div>
        <Button
          type="button"
          variant={showCreateForm ? 'outline' : 'primary'}
          onClick={() => setShowCreateForm((v) => !v)}
        >
          {showCreateForm ? 'Close New Project Form' : '+ New Private Plot Layout'}
        </Button>
      </div>

      <ErrorMessage error={error} />
      {info && (
        <div className="alert alert-success" role="status" aria-live="polite">
          {info}
        </div>
      )}

      {/* STEP 2–4: CREATE NEW PRIVATE PLOT PROJECT */}
      {showCreateForm && (
        <form onSubmit={handleCreatePrivateDraft} className="card stack">
          <div className="row-between">
            <div>
              <span className="badge badge-sponsored">Private Draft · Instant Access</span>
              <h3 style={{ margin: '0.35rem 0 0.15rem' }}>Create Private Plot Project</h3>
              <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
                Saved privately to your account. Private drafts never appear in public Marketplace
                searches until verified by UniiHub Admin.
              </p>
            </div>
          </div>

          {myProps.length > 0 && (
            <FormField
              as="select"
              label="Link Existing Listing (Optional)"
              name="linkedPropertyId"
              value={createForm.linkedPropertyId}
              onChange={(e) => {
                const propId = e.target.value;
                const picked = myProps.find((p) => p.id === propId);
                const hasPickedCoords = isValidLatLng(
                  picked?.coordinates?.lat,
                  picked?.coordinates?.lng,
                );
                setCreateForm((f) => ({
                  ...f,
                  linkedPropertyId: propId,
                  ...(picked && !f.title
                    ? {
                        title: picked.title,
                        city: picked.city || f.city,
                        locality: picked.locality || '',
                        exactAddress: picked.exactAddress || '',
                      }
                    : {}),
                  ...(hasPickedCoords
                    ? {
                        lat: String(picked.coordinates.lat),
                        lng: String(picked.coordinates.lng),
                      }
                    : {}),
                }));
              }}
            >
              <option value="">— Standalone plot project —</option>
              {myProps.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.locality}, {p.city})
                </option>
              ))}
            </FormField>
          )}

          <div className="form-grid">
            <FormField
              label="Project Name *"
              name="title"
              value={createForm.title}
              onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
              error={createErrors.title}
              placeholder="e.g. Sahyadri Meadows Phase II"
            />
            <FormField
              label="Developer / Agency Name"
              name="developerName"
              value={createForm.developerName}
              onChange={(e) => setCreateForm({ ...createForm, developerName: e.target.value })}
              error={createErrors.developerName}
              placeholder="e.g. Orange City Infra"
            />
            <FormField
              label="City *"
              name="city"
              value={createForm.city}
              onChange={(e) => setCreateForm({ ...createForm, city: e.target.value })}
              error={createErrors.city}
              placeholder="Nagpur"
            />
            <FormField
              label="Locality / Area *"
              name="locality"
              value={createForm.locality}
              onChange={(e) => setCreateForm({ ...createForm, locality: e.target.value })}
              error={createErrors.locality}
              placeholder="Wardha Road / Jamtha"
            />
            <FormField
              label="Total Land Area (sq ft)"
              name="totalAreaSqFt"
              type="number"
              value={createForm.totalAreaSqFt}
              onChange={(e) => setCreateForm({ ...createForm, totalAreaSqFt: e.target.value })}
              error={createErrors.totalAreaSqFt}
              placeholder="85000"
            />
            <FormField
              label={`Expected Number of Plots (max ${MAX_PLOTS_PER_LAYOUT}) *`}
              name="estimatedPlots"
              type="number"
              min="1"
              max={MAX_PLOTS_PER_LAYOUT}
              value={createForm.estimatedPlots}
              onChange={(e) => setCreateForm({ ...createForm, estimatedPlots: e.target.value })}
              error={createErrors.estimatedPlots}
            />
          </div>

          <FormField
            label="Exact Site Address (Optional in draft · required for public verification)"
            name="exactAddress"
            value={createForm.exactAddress}
            onChange={(e) => setCreateForm({ ...createForm, exactAddress: e.target.value })}
            error={createErrors.exactAddress}
            placeholder="Survey / Khasra No., Village, Road, City (never shown publicly before unlock)"
          />

          <div className="card-subtle stack-tight">
            <strong>Select Geographical Location (Satellite / Street View)</strong>
            <small className="text-muted">
              Search locality or click on the map to pin your actual project location. Switch
              between Satellite View and Street Map anytime.
            </small>
            <SatellitePlotMap
              center={{ lat: createForm.lat, lng: createForm.lng }}
              drawMode="pick_center"
              showSearch
              showFloatingPlotCard={false}
              height="310px"
              onPickCenter={({ lat, lng }) =>
                setCreateForm((f) => ({ ...f, lat: String(lat), lng: String(lng) }))
              }
            />
            <div className="form-grid">
              <FormField
                label="Latitude"
                name="lat"
                type="text"
                inputMode="decimal"
                placeholder="21.1458"
                value={createForm.lat}
                onChange={(e) => setCreateForm((f) => ({ ...f, lat: e.target.value }))}
                error={createErrors.coordinates}
              />
              <FormField
                label="Longitude"
                name="lng"
                type="text"
                inputMode="decimal"
                placeholder="79.0882"
                value={createForm.lng}
                onChange={(e) => setCreateForm((f) => ({ ...f, lng: e.target.value }))}
                error={
                  !createErrors.coordinates &&
                  String(createForm.lng ?? '').trim() !== '' &&
                  !isValidLatLng(
                    isValidLatLng(createForm.lat, 0) ? createForm.lat : 0,
                    createForm.lng,
                  )
                    ? 'Longitude must be between -180 and 180'
                    : undefined
                }
              />
            </div>
          </div>

          <FormField
            label="Project Amenities (comma-separated)"
            name="amenitiesText"
            value={createForm.amenitiesText}
            onChange={(e) => setCreateForm({ ...createForm, amenitiesText: e.target.value })}
          />

          <FormField
            as="textarea"
            rows={2}
            label="Project Overview"
            name="description"
            value={createForm.description}
            onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
            error={createErrors.description}
            placeholder="Short summary of road width, utilities, entrance, and layout highlights (no phone/email/links)."
          />

          <div className="row-actions">
            <Button type="submit" loading={busy} loadingText="Saving private draft…">
              Save as Private Draft &amp; Open Drawing Studio
            </Button>
            <Button type="button" variant="outline" onClick={() => setShowCreateForm(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {!layouts && !error && <Loader cards={2} text="Loading your plot layouts…" />}

      {layouts?.length === 0 && !showCreateForm && (
        <EmptyState
          title="No plot layouts created yet"
          description="Start a private plot draft to draw project boundaries, roads, amenities, and numbered plots on Leaflet satellite maps."
          action={
            <Button type="button" onClick={() => setShowCreateForm(true)}>
              + Create First Private Plot Draft
            </Button>
          }
        />
      )}

      {/* PROJECT SELECTOR BAR: CLEAR SEPARATION OF PRIVATE DRAFTS VS PUBLIC / SUBMITTED */}
      {layouts?.length > 0 && (
        <div className="admin-layout-selector">
          {layouts.map((l) => {
            const mStatus = l.mappingStatus || MAPPING_WORKFLOW_STATUS.DRAFT;
            const isDraftItem = l.isPrivateDraft || l.status === LAYOUT_STATUS.DRAFT;
            return (
              <button
                key={l.id}
                type="button"
                className={`card-subtle layout-pill-btn ${l.id === activeLayoutId ? 'active' : ''}`}
                onClick={() => {
                  setActiveLayoutId(l.id);
                  setWorkspaceTab('studio');
                }}
              >
                <div className="row-between" style={{ gap: '0.5rem', width: '100%' }}>
                  <strong>{l.title}</strong>
                  <span
                    className={`badge ${
                      l.status === LAYOUT_STATUS.LIVE
                        ? 'badge-approved'
                        : isDraftItem
                          ? 'badge-draft'
                          : mStatus === 'rejected'
                            ? 'badge-rejected'
                            : 'badge-pending'
                    }`}
                  >
                    {isDraftItem ? 'Private Draft' : WORKFLOW_LABELS[mStatus] || mStatus}
                  </span>
                </div>
                <small>
                  {l.locality}, {l.city} · {l.counts?.total || 0} plots drawn
                </small>
              </button>
            );
          })}
        </div>
      )}

      {/* ACTIVE LAYOUT WORKSPACE */}
      {activeLayout && (
        <div className="card stack">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <div className="row-actions" style={{ marginBottom: '0.25rem' }}>
                {activeLayout.requestCode && (
                  <span className="badge badge-draft">{activeLayout.requestCode}</span>
                )}
                <span
                  className={`badge ${
                    isApprovedLive
                      ? 'badge-approved'
                      : activeLayout.isPrivateDraft
                        ? 'badge-sponsored'
                        : activeLayout.mappingStatus === 'rejected'
                          ? 'badge-rejected'
                          : 'badge-pending'
                  }`}
                >
                  {activeLayout.isPrivateDraft
                    ? 'Private Draft (Only You)'
                    : WORKFLOW_LABELS[activeLayout.mappingStatus] || activeLayout.status}
                </span>
                {activeLayout.hasPendingRevision && (
                  <span className="badge badge-pending">Revision Under Admin Review</span>
                )}
              </div>
              <h2 style={{ margin: 0 }}>{activeLayout.title}</h2>
              <p className="text-muted" style={{ margin: '0.15rem 0 0', fontSize: 'var(--text-sm)' }}>
                {activeLayout.locality}, {activeLayout.city} ·{' '}
                <strong>{activeLayout.counts?.total || 0}</strong> / {MAX_PLOTS_PER_LAYOUT} plots
                drawn · <strong>{activeLayout.counts?.available || 0}</strong> available
              </p>
            </div>

            <div className="row-actions" style={{ flexWrap: 'wrap' }}>
              {isApprovedLive && (
                <>
                  <Link to={`/layouts/${activeLayout.id}`} className="btn btn-sm btn-outline">
                    Open Public Project Page ↗
                  </Link>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      copyUrl(
                        `${window.location.origin}/l/${activeLayout.shareSlug}`,
                        'public-link',
                      )
                    }
                  >
                    {copiedText === 'public-link' ? '✓ Public Link Copied' : 'Copy Public Link'}
                  </Button>
                </>
              )}
              {activeLayout.isPrivateDraft && (
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={() => setDeleteTarget(activeLayout)}
                >
                  Delete Draft
                </Button>
              )}
            </div>
          </div>

          {activeLayout.adminReviewNote && (
            <div className="alert alert-info">
              <strong>Admin Review Note:</strong> {activeLayout.adminReviewNote}
            </div>
          )}
          {activeLayout.rejectionReason && (
            <div className="alert alert-error">
              <strong>Admin Rejection Reason:</strong> {activeLayout.rejectionReason} — You can
              update your layout or documents below and resubmit for verification.
            </div>
          )}

          {/* WORKSPACE TABS */}
          <div className="tab-bar" role="tablist" aria-label="Plot project workspace">
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'studio'}
              className={`tab-btn ${workspaceTab === 'studio' ? 'active' : ''}`}
              onClick={() => setWorkspaceTab('studio')}
            >
              1. Interactive Plot Studio ({activeLayout.counts?.total || 0} Plots)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'details'}
              className={`tab-btn ${workspaceTab === 'details' ? 'active' : ''}`}
              onClick={() => setWorkspaceTab('details')}
            >
              2. Project Details &amp; Media
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'share'}
              className={`tab-btn ${workspaceTab === 'share' ? 'active' : ''}`}
              onClick={() => setWorkspaceTab('share')}
            >
              3. Private Client Presentation
            </button>
            {!isApprovedLive ? (
              <button
                type="button"
                role="tab"
                aria-selected={workspaceTab === 'verify'}
                className={`tab-btn ${workspaceTab === 'verify' ? 'active' : ''}`}
                onClick={() => setWorkspaceTab('verify')}
              >
                4. Submit for UniiHub Verification
              </button>
            ) : (
              <button
                type="button"
                role="tab"
                aria-selected={workspaceTab === 'revision'}
                className={`tab-btn ${workspaceTab === 'revision' ? 'active' : ''}`}
                onClick={() => setWorkspaceTab('revision')}
              >
                4. Propose Revision (Re-Verification)
              </button>
            )}
          </div>

          {/* TAB 1: INTERACTIVE PLOT DRAWING & INSPECTION STUDIO */}
          {workspaceTab === 'studio' && (
            <div className="stack">
              {!canDirectEdit && (
                <div className="alert alert-info">
                  {isApprovedLive
                    ? 'Official verified boundaries are locked so live buyers see tamper-proof plot polygons. To modify boundaries or layout details, open the "Propose Revision (Re-Verification)" tab.'
                    : 'This layout is currently in the UniiHub Admin verification queue. Direct boundary editing is paused while Admin reviews your submission.'}
                </div>
              )}

              {canDirectEdit && (
                <div className="card-subtle stack-tight">
                  <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div className="chip-group" style={{ flexWrap: 'wrap' }}>
                      {DRAW_ELEMENT_PRESETS.map((tool) => (
                        <button
                          key={tool.id}
                          type="button"
                          className={`chip-btn ${drawTool === tool.id ? 'active' : ''}`}
                          onClick={() => {
                            setDrawTool(tool.id);
                            clearVertices();
                          }}
                        >
                          {tool.label}
                        </button>
                      ))}
                    </div>
                    <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className={`chip-btn ${snapEnabled ? 'active' : ''}`}
                        onClick={() => setSnapEnabled((s) => !s)}
                        title="Auto-snap drawn corners to nearby plots, edges, and boundaries"
                      >
                        {snapEnabled ? 'Auto-Snap: ON' : 'Auto-Snap: OFF'}
                      </button>
                      {draftVertices.length === 4 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setDraftVertices((v) => straightenPolygonRing(v))}
                          title="Auto-align 4 corners to crisp 90° right angles"
                        >
                          Straighten Corners
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!draftVertices.length}
                        onClick={undoVertex}
                      >
                        Undo
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!redoVertices.length}
                        onClick={redoVertex}
                      >
                        Redo
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!draftVertices.length && !editingPlotId}
                        onClick={clearVertices}
                      >
                        {editingPlotId ? 'Cancel Edit' : `Clear (${draftVertices.length})`}
                      </Button>
                    </div>
                  </div>
                  <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                    <small className="text-muted">
                      {editingPlotId
                        ? `Adjusting Plot ${plotForm.plotNumber}: drag white corners with your mouse, or click Save below.`
                        : `${activePreset.hint} Drag white corner dots anytime to adjust. Double-click or click the green first dot to finish.`}
                    </small>
                    {drawnSqFt > 0 && (
                      <small>
                        Area:{' '}
                        <strong>{drawnMetrics.m2.toFixed(1)} m²</strong> /{' '}
                        <strong>{drawnSqFt.toLocaleString('en-IN')} ft²</strong> (
                        {drawnMetrics.acres.toFixed(2)} acres) ·{' '}
                        <strong>{estimateDimensionsLabel(draftVertices)}</strong>
                      </small>
                    )}
                  </div>
                </div>
              )}

              <SatellitePlotMap
                center={
                  isValidLatLng(editForm.lat, editForm.lng)
                    ? { lat: Number(editForm.lat), lng: Number(editForm.lng) }
                    : activeLayout.coordinates
                }
                plots={activeLayout.plots || []}
                projectBoundary={activeLayout.projectBoundary}
                commonAreas={activeLayout.commonAreas || []}
                selectedPlotId={selectedPlot?.id || ''}
                onSelectPlot={setSelectedPlot}
                drawMode={canDirectEdit ? mapDrawMode : false}
                drawGeometryType={mapDrawGeoType}
                draftVertices={draftVertices}
                onAddDraftVertex={addVertex}
                onUpdateDraftVertices={setDraftVertices}
                onCloseDraftPolygon={handleAutoFillFromPolygon}
                onPickCenter={
                  canDirectEdit
                    ? ({ lat, lng }) =>
                        setEditForm((f) => ({ ...f, lat: String(lat), lng: String(lng) }))
                    : undefined
                }
                snapEnabled={snapEnabled}
                editingPlotId={editingPlotId}
                projectBadge={activeLayout.title}
                showSearch
                height="500px"
              />

              {/* SAVE CONTROLS FOR DRAWN ELEMENTS */}
              {canDirectEdit && drawTool === 'boundary' && (
                <div className="card-subtle row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div>
                    <strong>Overall Project Boundary</strong>
                    <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-xs)' }}>
                      {activeLayout.projectBoundary
                        ? 'A project boundary is saved. Draw 3+ points to replace it.'
                        : 'No project boundary saved yet. Click 3+ corners around your layout.'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    disabled={busy || draftVertices.length < 3}
                    onClick={handleSaveDrawnFeature}
                  >
                    Save Project Boundary
                  </Button>
                </div>
              )}

              {canDirectEdit &&
                ['road', 'entrance', 'common_space', 'amenity'].includes(drawTool) && (
                  <div className="card-subtle stack-tight">
                    <strong>Save {activePreset.label}</strong>
                    <div className="form-grid">
                      {drawTool === 'common_space' && (
                        <select
                          aria-label="Common space category"
                          value={commonSpaceSubtype}
                          onChange={(e) => setCommonSpaceSubtype(e.target.value)}
                        >
                          <option value="park">Park / Landscaped Garden</option>
                          <option value="common_space">Common Open Space</option>
                        </select>
                      )}
                      <input
                        placeholder={
                          drawTool === 'road'
                            ? 'Label (e.g. 40 ft Internal Road)'
                            : drawTool === 'entrance'
                              ? 'Label (e.g. Main Entry Arch)'
                              : drawTool === 'amenity'
                                ? 'Label (e.g. Clubhouse, Overhead Tank)'
                                : 'Label (e.g. Central Garden)'
                        }
                        value={featureLabel}
                        onChange={(e) => setFeatureLabel(e.target.value)}
                      />
                      <Button type="button" disabled={busy} onClick={handleSaveDrawnFeature}>
                        Save {activePreset.label}
                      </Button>
                    </div>

                    {activeLayout.commonAreas?.length > 0 && (
                      <div className="row-actions" style={{ flexWrap: 'wrap', marginTop: '0.35rem' }}>
                        {activeLayout.commonAreas.map((ca) => (
                          <span key={ca.id} className="badge badge-draft">
                            {ca.label || ca.type}{' '}
                            <button
                              type="button"
                              aria-label={`Remove ${ca.label || ca.type}`}
                              onClick={() => handleRemoveCommonArea(ca.id)}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                cursor: 'pointer',
                                fontWeight: 800,
                                marginLeft: '0.25rem',
                              }}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

              {canDirectEdit && drawTool === 'plot' && (
                <form onSubmit={handleSaveDrawnPlot} className="card-subtle stack-tight">
                  <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                    <strong>
                      {editingPlotId
                        ? `Edit Plot ${plotForm.plotNumber || ''} (Polygon & Details)`
                        : `Add Drawn Plot (${activeLayout.plots?.length || 0} / ${MAX_PLOTS_PER_LAYOUT})`}
                    </strong>
                    {drawnSqFt > 0 && (
                      <button
                        type="button"
                        className="link-btn"
                        onClick={handleAutoFillFromPolygon}
                      >
                        Auto-fill size, dimensions &amp; next # ({drawnSqFt.toLocaleString('en-IN')} sq ft)
                      </button>
                    )}
                  </div>
                  <div className="form-grid">
                    <FormField
                      label="Plot Number *"
                      name="plotNumber"
                      required
                      placeholder="e.g. A-01"
                      value={plotForm.plotNumber}
                      onChange={(e) => setPlotForm({ ...plotForm, plotNumber: e.target.value })}
                    />
                    <div className="form-grid" style={{ gap: '0.5rem' }}>
                      <FormField
                        label="Plot Size *"
                        name="areaValue"
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        placeholder={drawnSqFt > 0 ? String(drawnSqFt) : '1500'}
                        value={plotForm.areaValue}
                        onChange={(e) => setPlotForm({ ...plotForm, areaValue: e.target.value })}
                      />
                      <FormField
                        as="select"
                        label="Area Unit"
                        name="areaUnit"
                        value={plotForm.areaUnit}
                        onChange={(e) => setPlotForm({ ...plotForm, areaUnit: e.target.value })}
                      >
                        {ALL_PLOT_AREA_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {AREA_UNIT_LABELS[u] || u}
                          </option>
                        ))}
                      </FormField>
                    </div>
                    <FormField
                      label="Dimensions"
                      name="dimensions"
                      placeholder="e.g. 30 x 50 ft"
                      value={plotForm.dimensions}
                      onChange={(e) => setPlotForm({ ...plotForm, dimensions: e.target.value })}
                    />
                    <FormField
                      as="select"
                      label="Facing"
                      name="facing"
                      value={plotForm.facing}
                      onChange={(e) => setPlotForm({ ...plotForm, facing: e.target.value })}
                    >
                      {FACING_DIRECTIONS.map((f) => (
                        <option key={f} value={f}>
                          {f.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </FormField>
                    <FormField
                      label="Plot Price (₹) *"
                      name="price"
                      type="number"
                      min="0"
                      required
                      placeholder="3500000"
                      value={plotForm.price}
                      onChange={(e) => setPlotForm({ ...plotForm, price: e.target.value })}
                    />
                    <FormField
                      as="select"
                      label="Availability / Status"
                      name="status"
                      value={plotForm.status}
                      onChange={(e) => setPlotForm({ ...plotForm, status: e.target.value })}
                    >
                      {ALL_PLOT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </FormField>
                  </div>
                  <FormField
                    label="Plot Notes (optional)"
                    name="notes"
                    placeholder="e.g. Corner plot facing garden (no phone/email)"
                    value={plotForm.notes}
                    onChange={(e) => setPlotForm({ ...plotForm, notes: e.target.value })}
                  />
                  <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                    <Button type="submit" disabled={busy || draftVertices.length < 3}>
                      {editingPlotId ? 'Save Plot Changes' : 'Save Drawn Plot to Private Draft'}
                    </Button>
                    {editingPlotId && (
                      <Button type="button" variant="outline" onClick={clearVertices}>
                        Cancel Edit
                      </Button>
                    )}
                  </div>

                  {/* Quick Power Tool: Split 4-corner block into a grid of equal plots */}
                  {!editingPlotId && draftVertices.length === 4 && (
                    <div
                      className="card-subtle stack-tight"
                      style={{ marginTop: '0.5rem', borderLeft: '3px solid var(--primary)' }}
                    >
                      <strong style={{ fontSize: 'var(--text-sm)' }}>
                        Auto-Adjust Block → Split 4 Corners into Plot Grid
                      </strong>
                      <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                        <label style={{ fontSize: 'var(--text-xs)' }}>
                          Rows:{' '}
                          <input
                            type="number"
                            min="1"
                            max="20"
                            value={gridRows}
                            onChange={(e) => setGridRows(e.target.value)}
                            style={{ width: '64px' }}
                          />
                        </label>
                        <label style={{ fontSize: 'var(--text-xs)' }}>
                          Plots/Row:{' '}
                          <input
                            type="number"
                            min="1"
                            max="20"
                            value={gridCols}
                            onChange={(e) => setGridCols(e.target.value)}
                            style={{ width: '64px' }}
                          />
                        </label>
                        <label style={{ fontSize: 'var(--text-xs)' }}>
                          Default ₹:{' '}
                          <input
                            type="number"
                            min="0"
                            value={gridDefaultPrice}
                            onChange={(e) => setGridDefaultPrice(e.target.value)}
                            style={{ width: '110px' }}
                          />
                        </label>
                        <select
                          aria-label="Default facing for grid plots"
                          value={gridDefaultFacing}
                          onChange={(e) => setGridDefaultFacing(e.target.value)}
                        >
                          {FACING_DIRECTIONS.map((f) => (
                            <option key={f} value={f}>
                              {f.replace(/_/g, ' ')}
                            </option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={handleAutoSubdivideBlock}
                        >
                          Generate {Math.max(1, Number(gridRows) || 1) * Math.max(1, Number(gridCols) || 1)} Plots
                        </Button>
                      </div>
                    </div>
                  )}
                </form>
              )}

              {/* PROVIDER REVIEW PANEL WHEN ADMIN COMPLETES MAPPING */}
              {(activeLayout.mappingStatus === MAPPING_WORKFLOW_STATUS.MAPPING_COMPLETED ||
                activeLayout.mappingStatus === MAPPING_WORKFLOW_STATUS.PENDING_PROVIDER_REVIEW) && (
                <div className="card-subtle stack-tight">
                  <h4 style={{ margin: 0 }}>Review Admin-Completed Official Plot Map</h4>
                  <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
                    Confirm the mapped plots to approve publication, or send correction notes.
                  </p>
                  <FormField
                    label="Correction Notes (required only if requesting changes)"
                    name="correctionNote"
                    value={correctionNotes[activeLayout.id] || ''}
                    onChange={(e) =>
                      setCorrectionNotes((prev) => ({
                        ...prev,
                        [activeLayout.id]: e.target.value,
                      }))
                    }
                  />
                  <div className="row-actions">
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => handleProviderReview(activeLayout.id, 'approve_for_publish')}
                    >
                      Confirm &amp; Request Publication
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => handleProviderReview(activeLayout.id, 'request_correction')}
                    >
                      Request Corrections
                    </Button>
                  </div>
                </div>
              )}

              {/* PENDING BUYER 24H HOLD REQUESTS ON LIVE LAYOUT */}
              {(activeLayout.plots || []).some(
                (p) => p.hold?.status === PLOT_HOLD_REQUEST_STATUS.REQUESTED,
              ) && (
                <div className="card-subtle stack-tight">
                  <strong>Pending Buyer Plot Hold Requests</strong>
                  {activeLayout.plots
                    .filter((p) => p.hold?.status === PLOT_HOLD_REQUEST_STATUS.REQUESTED)
                    .map((p) => (
                      <div key={p.id} className="row-between">
                        <span>
                          Plot <strong>{p.plotNumber}</strong> —{' '}
                          {p.hold?.requestNote || 'Buyer requested 24h hold'}
                        </span>
                        <div className="row-actions">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleHoldAction(activeLayout.id, p.id, true)}
                          >
                            Approve {activeLayout.holdHours}h Hold
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => handleHoldAction(activeLayout.id, p.id, false)}
                          >
                            Decline
                          </Button>
                        </div>
                      </div>
                    ))}
                </div>
              )}

              {/* DRAWN PLOTS TABLE */}
              {activeLayout.plots?.length > 0 && (
                <div className="table-wrap">
                  <table className="table responsive-table">
                    <thead>
                      <tr>
                        <th>Plot #</th>
                        <th>Size</th>
                        <th>Dimensions</th>
                        <th>Facing</th>
                        <th>Price (₹)</th>
                        <th>Availability</th>
                        {canDirectEdit && <th>Actions</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {activeLayout.plots.map((p) => (
                        <tr
                          key={p.id}
                          onClick={() => setSelectedPlot(p)}
                          style={{ cursor: 'pointer' }}
                        >
                          <td data-label="Plot #">
                            <strong>{p.plotNumber}</strong>
                          </td>
                          <td data-label="Size">
                            {p.areaUnit && p.areaUnit !== 'sq_ft'
                              ? `${p.areaValue} ${AREA_UNIT_LABELS[p.areaUnit] || p.areaUnit} (${Number(p.sizeSqFt).toLocaleString('en-IN')} sq ft)`
                              : `${Number(p.sizeSqFt).toLocaleString('en-IN')} sq ft`}
                          </td>
                          <td data-label="Dimensions">{p.dimensions || '—'}</td>
                          <td data-label="Facing">{p.facing?.replace(/_/g, ' ')}</td>
                          <td data-label="Price">₹{Number(p.price).toLocaleString('en-IN')}</td>
                          <td data-label="Availability">
                            {canDirectEdit ? (
                              <select
                                aria-label={`Status for plot ${p.plotNumber}`}
                                value={p.status}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) =>
                                  handleUpdatePlotField(p.id, { status: e.target.value })
                                }
                              >
                                {ALL_PLOT_STATUSES.map((s) => (
                                  <option key={s} value={s}>
                                    {s.replace(/_/g, ' ')}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="badge badge-pending">
                                {p.status.replace(/_/g, ' ')}
                              </span>
                            )}
                          </td>
                          {canDirectEdit && (
                            <td data-label="Actions" onClick={(e) => e.stopPropagation()}>
                              <div className="row-actions">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => handleStartEditPlot(p)}
                                >
                                  Edit
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="danger"
                                  disabled={busy}
                                  onClick={() => handleDeletePlot(p.id)}
                                >
                                  Delete
                                </Button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PROJECT DETAILS & MEDIA */}
          {workspaceTab === 'details' && (
            <form onSubmit={handleSaveDraftDetails} className="stack">
              <div className="form-grid">
                <FormField
                  label="Project Name"
                  name="editTitle"
                  disabled={!canDirectEdit}
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                />
                <FormField
                  label="Developer / Agency Name"
                  name="editDeveloper"
                  disabled={!canDirectEdit}
                  value={editForm.developerName}
                  onChange={(e) => setEditForm({ ...editForm, developerName: e.target.value })}
                />
                <FormField
                  label="City"
                  name="editCity"
                  disabled={!canDirectEdit}
                  value={editForm.city}
                  onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
                />
                <FormField
                  label="Locality"
                  name="editLocality"
                  disabled={!canDirectEdit}
                  value={editForm.locality}
                  onChange={(e) => setEditForm({ ...editForm, locality: e.target.value })}
                />
                <FormField
                  label="Total Land Area (sq ft)"
                  name="editTotalArea"
                  type="number"
                  disabled={!canDirectEdit}
                  value={editForm.totalAreaSqFt}
                  onChange={(e) => setEditForm({ ...editForm, totalAreaSqFt: e.target.value })}
                />
                <FormField
                  label="Expected Plots"
                  name="editEstimatedPlots"
                  type="number"
                  min="1"
                  max={MAX_PLOTS_PER_LAYOUT}
                  disabled={!canDirectEdit}
                  value={editForm.estimatedPlots}
                  onChange={(e) => setEditForm({ ...editForm, estimatedPlots: e.target.value })}
                />
                <FormField
                  label="Latitude"
                  name="editLat"
                  type="text"
                  inputMode="decimal"
                  placeholder="21.1458"
                  disabled={!canDirectEdit}
                  value={editForm.lat}
                  onChange={(e) => setEditForm((f) => ({ ...f, lat: e.target.value }))}
                />
                <FormField
                  label="Longitude"
                  name="editLng"
                  type="text"
                  inputMode="decimal"
                  placeholder="79.0882"
                  disabled={!canDirectEdit}
                  value={editForm.lng}
                  onChange={(e) => setEditForm((f) => ({ ...f, lng: e.target.value }))}
                />
              </div>

              <FormField
                label="Exact Site Address (private until paid unlock)"
                name="editExactAddress"
                disabled={!canDirectEdit}
                value={editForm.exactAddress}
                onChange={(e) => setEditForm({ ...editForm, exactAddress: e.target.value })}
              />

              <FormField
                label="Amenities (comma-separated)"
                name="editAmenities"
                disabled={!canDirectEdit}
                value={editForm.amenitiesText}
                onChange={(e) => setEditForm({ ...editForm, amenitiesText: e.target.value })}
              />

              <FormField
                as="textarea"
                rows={3}
                label="Project Overview"
                name="editDescription"
                disabled={!canDirectEdit}
                value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
              />

              {canDirectEdit && (
                <>
                  <div className="form-grid">
                    <div className="field">
                      <label>Project Cover / Gallery Photos</label>
                      <input
                        type="file"
                        multiple
                        accept=".jpg,.jpeg,.jfif,.png,.webp"
                        disabled={uploading === FILE_CATEGORIES.PHOTO}
                        onChange={(e) => handleFileUpload(e, FILE_CATEGORIES.PHOTO)}
                      />
                      {uploadedPhotos.length > 0 && (
                        <div className="row-actions" style={{ flexWrap: 'wrap', marginTop: '0.45rem' }}>
                          {uploadedPhotos.map((ph) => (
                            <div
                              key={ph.id}
                              className="card-subtle stack-tight"
                              style={{ padding: '0.35rem', width: '112px' }}
                            >
                              {ph.url && (
                                <a
                                  href={resolveApiUrl(ph.url)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <img
                                    src={resolveApiUrl(ph.url)}
                                    alt={ph.originalName}
                                    style={{
                                      width: '100%',
                                      height: '68px',
                                      objectFit: 'cover',
                                      borderRadius: '6px',
                                    }}
                                  />
                                </a>
                              )}
                              <div className="row-between" style={{ gap: '0.25rem' }}>
                                <small
                                  style={{
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    fontSize: '0.68rem',
                                  }}
                                >
                                  {ph.originalName}
                                </small>
                                <button
                                  type="button"
                                  className="link-btn"
                                  aria-label={`Remove ${ph.originalName}`}
                                  onClick={() =>
                                    setUploadedPhotos((prev) => prev.filter((x) => x.id !== ph.id))
                                  }
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="field">
                      <label>Site Plan / Brochure (PDF or Image)</label>
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.jfif,.png,.webp"
                        disabled={uploading === FILE_CATEGORIES.BROCHURE}
                        onChange={(e) => handleFileUpload(e, FILE_CATEGORIES.BROCHURE)}
                      />
                      {uploadedBrochure && (
                        <div className="chip-group" style={{ marginTop: '0.35rem' }}>
                          <span className="chip">
                            {uploadedBrochure.url ? (
                              <a
                                href={resolveApiUrl(uploadedBrochure.url)}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {uploadedBrochure.originalName} ↗
                              </a>
                            ) : (
                              uploadedBrochure.originalName
                            )}{' '}
                            <button
                              type="button"
                              className="link-btn"
                              onClick={() => setUploadedBrochure(null)}
                            >
                              ✕
                            </button>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <Button type="submit" loading={busy}>
                      Save Project Details
                    </Button>
                  </div>
                </>
              )}
            </form>
          )}

          {/* TAB 3: RESTRICTED PRIVATE CLIENT PRESENTATION */}
          {workspaceTab === 'share' && (
            <div className="card-subtle stack">
              <div>
                <span className="badge badge-sponsored">Restricted Client Presentation</span>
                <h3 style={{ margin: '0.35rem 0 0.2rem' }}>
                  Present Your Plot Layout Privately to Clients
                </h3>
                <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
                  Generate a revocable private client preview link. Clients with the token can
                  explore your drawn plots, sizes, prices, and availability — while your private
                  ownership documents, exact street address, and admin notes never leave your
                  account.
                </p>
              </div>

              {activeLayout.clientPreviewEnabled && clientPreviewUrl ? (
                <div className="card stack-tight">
                  <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                    <strong>Active Restricted Client Link</strong>
                    <span className="badge badge-approved">Enabled</span>
                  </div>
                  <code
                    style={{
                      padding: '0.6rem 0.8rem',
                      background: 'var(--background)',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      wordBreak: 'break-all',
                      fontSize: 'var(--text-xs)',
                    }}
                  >
                    {clientPreviewUrl}
                  </code>
                  <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => copyUrl(clientPreviewUrl, 'client-preview')}
                    >
                      {copiedText === 'client-preview' ? '✓ Link Copied' : 'Copy Client Link'}
                    </Button>
                    <Link
                      to={`/layouts/preview/${activeLayout.clientPreviewToken}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-sm btn-outline"
                    >
                      Open Client View ↗
                    </Link>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => handleClientPreviewToggle(true, true)}
                    >
                      Rotate Token
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      onClick={() => handleClientPreviewToggle(false)}
                    >
                      Revoke Access
                    </Button>
                  </div>
                </div>
              ) : (
                <div>
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => handleClientPreviewToggle(true)}
                  >
                    Generate Restricted Client Presentation Link
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* TAB 4A: SUBMIT FOR UNIIHUB PUBLIC VERIFICATION */}
          {workspaceTab === 'verify' && !isApprovedLive && (
            <div className="stack">
              <div className="card-subtle stack-tight">
                <h3 style={{ margin: 0 }}>Submit for UniiHub Public Verification</h3>
                <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
                  UniiHub Admin verifies your KYC, ownership/development authorisation documents,
                  actual GPS location, project boundary, plot polygons, and duplicate checks before
                  publishing your project on the public Marketplace.
                </p>
              </div>

              {!isPremium && !activeLayout.entitlementReserved && (
                <div className="alert alert-info row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div>
                    <strong>Public Verification Requires Active Premium Plan:</strong> Private plot
                    drafts are included on all broker/owner accounts, while public Marketplace
                    project verification &amp; publishing uses your Premium layout entitlement (₹
                    {PLANS.premium.priceInr} / {PLANS.premium.durationDays} days).
                  </div>
                  <Link to="../plans" relative="path" className="btn btn-sm">
                    Upgrade to Premium
                  </Link>
                </div>
              )}

              <div className="form-grid">
                <FormField
                  label="Exact Site Address (Required for Admin Verification) *"
                  name="verifyAddress"
                  value={editForm.exactAddress}
                  onChange={(e) => setEditForm({ ...editForm, exactAddress: e.target.value })}
                  placeholder="Survey / Plot / Khasra No., Road, Locality, City"
                />
                <div className="field">
                  <label>Ownership / Development Authorisation Documents (Required) *</label>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.jfif,.png,.webp"
                    disabled={uploading === FILE_CATEGORIES.OWNERSHIP_DOC}
                    onChange={(e) => handleFileUpload(e, FILE_CATEGORIES.OWNERSHIP_DOC)}
                  />
                  {uploadedOwnershipDocs.length > 0 ? (
                    <div className="chip-group" style={{ marginTop: '0.35rem', flexWrap: 'wrap' }}>
                      {uploadedOwnershipDocs.map((doc) => (
                        <span key={doc.id} className="chip">
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => openPrivateDoc(doc.id)}
                          >
                            {doc.originalName} ↗
                          </button>{' '}
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() =>
                              setUploadedOwnershipDocs((prev) =>
                                prev.filter((x) => x.id !== doc.id),
                              )
                            }
                          >
                            ✕
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <small className="field-hint">
                      Stored in encrypted private admin-only storage; never shown publicly.
                    </small>
                  )}
                </div>
              </div>

              <FormField
                as="textarea"
                rows={3}
                label="Detailed Project Overview (min 20 chars) *"
                name="verifyDescription"
                value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                placeholder="Describe road widths, drainage, water, power, legal sanctions, and plot configuration."
              />

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={editForm.consentAccepted}
                  onChange={(e) =>
                    setEditForm({ ...editForm, consentAccepted: e.target.checked })
                  }
                />
                <span>
                  I consent ({CONSENT_TERMS_VERSION}) to publish this project once verified by
                  UniiHub Admin and share contact details &amp; official satellite map with buyers
                  after paid layout unlock.
                </span>
              </label>

              <div className="row-actions">
                <Button
                  type="button"
                  disabled={
                    busy ||
                    (!isPremium && !activeLayout.entitlementReserved) ||
                    (Boolean(layoutUsedAt) && !activeLayout.entitlementReserved)
                  }
                  loading={busy}
                  onClick={handleSubmitForVerification}
                >
                  Submit for UniiHub Verification
                </Button>
                {canDirectEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={handleSaveDraftDetails}
                  >
                    Save Progress as Private Draft
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* TAB 4B: PROPOSE REVISION FOR APPROVED PUBLIC LAYOUTS */}
          {workspaceTab === 'revision' && isApprovedLive && (
            <div className="stack">
              <div className="card-subtle stack-tight">
                <h3 style={{ margin: 0 }}>Revision &amp; Re-Verification Workflow</h3>
                <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
                  Official approved boundaries cannot be altered directly. Stage updates below and
                  submit for UniiHub Admin re-verification — your live public project remains
                  unchanged until Admin approves the revision.
                </p>
              </div>

              {activeLayout.pendingRevision?.reviewNote && (
                <div className="alert alert-info">
                  <strong>Latest Revision Feedback ({activeLayout.pendingRevision.status}):</strong>{' '}
                  {activeLayout.pendingRevision.reviewNote}
                </div>
              )}

              <FormField
                label="Updated Project Title"
                name="revTitle"
                value={revisionTitle}
                onChange={(e) => setRevisionTitle(e.target.value)}
              />
              <FormField
                as="textarea"
                rows={3}
                label="Updated Project Overview"
                name="revDesc"
                value={revisionDescription}
                onChange={(e) => setRevisionDescription(e.target.value)}
              />

              <div className="card-subtle stack-tight">
                <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                  <strong>Optional: Redraw Proposed Project Boundary</strong>
                  <div className="row-actions">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setDrawTool('boundary');
                        clearVertices();
                      }}
                    >
                      Start Redrawing Boundary
                    </Button>
                    {draftVertices.length >= 3 && (
                      <Button type="button" size="sm" onClick={handleSaveDrawnFeature}>
                        Stage Drawn Boundary
                      </Button>
                    )}
                  </div>
                </div>
                <SatellitePlotMap
                  center={activeLayout.coordinates}
                  plots={activeLayout.plots || []}
                  projectBoundary={revisionBoundary || activeLayout.projectBoundary}
                  commonAreas={activeLayout.commonAreas || []}
                  drawMode="boundary"
                  draftVertices={draftVertices}
                  onAddDraftVertex={addVertex}
                  onUpdateDraftVertices={setDraftVertices}
                  snapEnabled={snapEnabled}
                  height="380px"
                />
              </div>

              <FormField
                as="textarea"
                rows={2}
                label="What changed & why? (Required for Admin re-verification) *"
                name="revNote"
                value={revisionNote}
                onChange={(e) => setRevisionNote(e.target.value)}
                placeholder="e.g. Updated north boundary corner as per revised demarcation survey."
              />

              <div className="row-actions">
                <Button
                  type="button"
                  loading={busy}
                  onClick={() => handleSubmitRevision(true)}
                >
                  Submit Revision for Re-Verification
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handleSubmitRevision(false)}
                >
                  Save Revision Draft
                </Button>
              </div>
            </div>
          )}

          {/* AUDIT / DECISION HISTORY */}
          {activeLayout.decisionHistory?.length > 0 && (
            <details className="card-subtle">
              <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                Verification &amp; Decision History ({activeLayout.decisionHistory.length})
              </summary>
              <div className="stack-tight" style={{ marginTop: '0.65rem' }}>
                {activeLayout.decisionHistory.map((d, idx) => (
                  <div
                    key={`${d.action}-${idx}`}
                    className="row-between"
                    style={{
                      fontSize: 'var(--text-xs)',
                      borderBottom: '1px solid var(--border)',
                      paddingBottom: '0.35rem',
                    }}
                  >
                    <span>
                      <strong>{d.action.replace(/_/g, ' ')}</strong> ({d.actorRole})
                      {d.reason ? ` — ${d.reason}` : ''}
                    </span>
                    <span className="text-muted">
                      {d.at ? new Date(d.at).toLocaleString() : ''}
                    </span>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
