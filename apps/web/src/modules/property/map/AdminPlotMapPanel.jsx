import { useCallback, useEffect, useState } from 'react';
import {
  ALL_COMMON_AREA_TYPES,
  ALL_PLOT_STATUSES,
  FACING_DIRECTIONS,
  MAPPING_WORKFLOW_STATUS,
  MAX_PLOTS_PER_LAYOUT,
  PLOT_STATUS,
} from '@uniihub/shared';
import { openPrivateFileUrl, resolveApiUrl } from '../../../lib/apiClient.js';
import { filesApi } from '../../../lib/coreApi.js';
import Button from '../../../components/Button.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import ErrorMessage from '../../../components/ErrorMessage.jsx';
import Loader from '../../../components/Loader.jsx';
import SatellitePlotMap, { approxPolygonAreaSqFt } from './SatellitePlotMap.jsx';
import { estimateDimensionsLabel, straightenPolygonRing, suggestNextPlotNumber } from './plotGeometry.js';
import { plotMapApi } from './api.js';

export default function AdminPlotMapPanel() {
  const [statusFilter, setStatusFilter] = useState('all');
  const [layouts, setLayouts] = useState(null);
  const [activeLayoutId, setActiveLayoutId] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [error, setError] = useState(null);
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  // Interactive drawing mode + Undo/Redo vertex stack
  const [drawMode, setDrawMode] = useState('plot'); // 'plot' | 'boundary' | 'common_area'
  const [draftVertices, setDraftVertices] = useState([]);
  const [redoVertices, setRedoVertices] = useState([]);

  const [commonAreaForm, setCommonAreaForm] = useState({
    type: 'road',
    label: 'Internal Road',
    geometryType: 'LineString',
  });

  const [plotForm, setPlotForm] = useState({
    plotNumber: '',
    sizeSqFt: '',
    dimensions: '',
    facing: FACING_DIRECTIONS[2],
    price: '',
    status: PLOT_STATUS.AVAILABLE,
    notes: '',
  });

  const [revisionReason, setRevisionReason] = useState('');

  const loadQueue = useCallback(() => {
    setError(null);
    plotMapApi
      .adminListQueue(statusFilter === 'revisions' ? 'revisions' : 'all')
      .then((res) => {
        let list = res.layouts || [];
        if (statusFilter !== 'all' && statusFilter !== 'revisions') {
          list = list.filter((l) => (l.mappingStatus || 'submitted') === statusFilter);
        }
        setLayouts(list);
        if (list.length && !list.some((x) => x.id === activeLayoutId)) {
          setActiveLayoutId(list[0].id);
        }
      })
      .catch(setError);
  }, [statusFilter, activeLayoutId]);

  useEffect(loadQueue, [loadQueue]);

  const activeLayout = layouts?.find((l) => l.id === activeLayoutId) || null;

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
  };

  const openPrivateDoc = async (fileId) => {
    try {
      const link = await filesApi.getPrivateLink(fileId);
      await openPrivateFileUrl(link.url);
    } catch (err) {
      setError(err);
    }
  };

  const runWorkflow = async (mappingStatus) => {
    if (!activeLayout) return;
    setBusy(true);
    setError(null);
    setInfo('');
    try {
      await plotMapApi.adminUpdateWorkflow(activeLayout.id, {
        mappingStatus,
        note: reviewNote,
      });
      setInfo(`Mapping workflow updated to "${mappingStatus.replace(/_/g, ' ')}".`);
      setReviewNote('');
      loadQueue();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const saveProjectBoundary = async () => {
    if (!activeLayout) return;
    if (draftVertices.length < 3) {
      setError('Click at least 3 vertices on the satellite map to draw the project boundary.');
      return;
    }
    const closedRing = [...draftVertices, draftVertices[0]];
    setBusy(true);
    setError(null);
    setInfo('');
    try {
      await plotMapApi.adminUpdateGeometry(activeLayout.id, {
        projectBoundary: { type: 'Polygon', coordinates: [closedRing] },
      });
      clearVertices();
      setInfo('Project boundary saved.');
      loadQueue();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const saveCommonArea = async () => {
    if (!activeLayout) return;
    const isPoint = commonAreaForm.type === 'entrance';
    const isLine = commonAreaForm.type === 'road' && commonAreaForm.geometryType === 'LineString';

    if (isPoint && draftVertices.length < 1) {
      setError('Click 1 point on the map for the Project Entrance.');
      return;
    }
    if (isLine && draftVertices.length < 2) {
      setError('Click at least 2 points on the map for an internal road.');
      return;
    }
    if (!isPoint && !isLine && draftVertices.length < 3) {
      setError('Click at least 3 points on the map for a common area polygon.');
      return;
    }

    const geometryType = isPoint ? 'Point' : isLine ? 'LineString' : 'Polygon';
    const coordinates = isPoint
      ? draftVertices[0]
      : isLine
        ? draftVertices
        : [[...draftVertices, draftVertices[0]]];

    const nextAreas = [
      ...(activeLayout.commonAreas || []),
      {
        id: `ca-${Date.now()}`,
        type: commonAreaForm.type,
        label: commonAreaForm.label.trim() || commonAreaForm.type,
        geometryType,
        coordinates,
      },
    ];

    setBusy(true);
    setError(null);
    setInfo('');
    try {
      await plotMapApi.adminUpdateGeometry(activeLayout.id, { commonAreas: nextAreas });
      clearVertices();
      setInfo(`${commonAreaForm.label || commonAreaForm.type} added to layout.`);
      loadQueue();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleAddPlot = async (e) => {
    e.preventDefault();
    if (!activeLayout) return;
    if (draftVertices.length < 3) {
      setError('Click at least 3 vertices on the satellite map to draw a plot boundary.');
      return;
    }
    const cleanNum = plotForm.plotNumber.trim();
    if ((activeLayout.plots || []).some((p) => p.plotNumber.toLowerCase() === cleanNum.toLowerCase())) {
      setError(`Duplicate plot number "${cleanNum}". Choose a unique plot number.`);
      return;
    }

    const closedRing = [...draftVertices, draftVertices[0]];
    setBusy(true);
    setError(null);
    setInfo('');
    try {
      await plotMapApi.adminAddPlot(activeLayout.id, {
        plotNumber: cleanNum,
        sizeSqFt: Number(plotForm.sizeSqFt),
        dimensions: plotForm.dimensions.trim(),
        facing: plotForm.facing,
        price: Number(plotForm.price),
        status: plotForm.status,
        notes: plotForm.notes,
        boundary: { type: 'Polygon', coordinates: [closedRing] },
      });
      clearVertices();
      setPlotForm((f) => ({
        ...f,
        plotNumber: '',
        sizeSqFt: '',
        dimensions: '',
        price: '',
        notes: '',
      }));
      setInfo(`Plot ${cleanNum} mapped on ${activeLayout.title}.`);
      loadQueue();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickStatusChange = async (plotId, nextStatus) => {
    if (!activeLayout) return;
    setBusy(true);
    setError(null);
    try {
      await plotMapApi.adminUpdatePlot(activeLayout.id, plotId, { status: nextStatus });
      loadQueue();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePlot = async (plot) => {
    if (!activeLayout) return;
    if (!window.confirm(`Delete Plot ${plot.plotNumber}? This cannot be undone.`)) return;
    setBusy(true);
    setError(null);
    try {
      await plotMapApi.adminDeletePlot(activeLayout.id, plot.id);
      loadQueue();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleRevisionDecision = async (decision) => {
    if (!activeLayout) return;
    setBusy(true);
    setError(null);
    setInfo('');
    try {
      await plotMapApi.adminDecideRevision(activeLayout.id, {
        decision,
        reason: revisionReason,
      });
      setRevisionReason('');
      setInfo(`Revision marked "${decision}".`);
      loadQueue();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const draftAreaSqFt = draftVertices.length >= 3 ? approxPolygonAreaSqFt(draftVertices) : 0;

  return (
    <div className="stack">
      <div className="chip-group" style={{ flexWrap: 'wrap' }}>
        {[
          'all',
          'submitted',
          'under_review',
          'documents_required',
          'mapping_in_progress',
          'mapping_completed',
          'approved',
          'published',
          'revisions',
          'rejected',
        ].map((st) => (
          <button
            key={st}
            type="button"
            className={`chip-btn ${statusFilter === st ? 'active' : ''}`}
            onClick={() => setStatusFilter(st)}
          >
            {st.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      <ErrorMessage error={error} />
      {info && <div className="alert alert-success">{info}</div>}
      {!layouts && !error && <Loader cards={2} text="Loading plot mapping requests…" />}

      {layouts?.length === 0 && (
        <EmptyState title="No plot mapping requests in this queue" />
      )}

      {layouts?.length > 0 && (
        <div className="admin-layout-selector">
          {layouts.map((l) => (
            <button
              key={l.id}
              type="button"
              className={`card-subtle layout-pill-btn ${l.id === activeLayoutId ? 'active' : ''}`}
              onClick={() => {
                setActiveLayoutId(l.id);
                clearVertices();
              }}
            >
              <strong>{l.title}</strong>
              <small>
                {l.requestCode ? `${l.requestCode} · ` : ''}
                {l.locality}, {l.city} · {(l.mappingStatus || l.status).replace(/_/g, ' ')} ·{' '}
                {l.counts?.total || 0}/{l.estimatedPlots} plots
              </small>
            </button>
          ))}
        </div>
      )}

      {activeLayout && (
        <div className="card stack">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <h2 style={{ margin: 0 }}>{activeLayout.title}</h2>
              <p className="text-muted" style={{ margin: 0 }}>
                Provider: <strong>{activeLayout.sellerAccount?.name}</strong> (
                {activeLayout.sellerAccount?.email}) · Mobile:{' '}
                {activeLayout.sellerAccount?.mobileVerified ? '✓ Verified' : 'Unverified'} · KYC:{' '}
                <strong>{activeLayout.sellerAccount?.kycStatus || 'none'}</strong>
              </p>
              <p className="text-muted" style={{ margin: '0.15rem 0 0', fontSize: 'var(--text-xs)' }}>
                Exact Site Address: {activeLayout.exactAddress || 'Not provided'} · GPS:{' '}
                {activeLayout.coordinates?.lat}, {activeLayout.coordinates?.lng} · Plots:{' '}
                {activeLayout.counts?.total || 0} drawn / {activeLayout.estimatedPlots} expected
              </p>
            </div>
            <div className="row-actions">
              {activeLayout.duplicateFlagged && (
                <span className="badge badge-rejected">Potential Duplicate Location</span>
              )}
              {activeLayout.hasPendingRevision && (
                <span className="badge badge-sponsored">Pending Revision</span>
              )}
              <span className="badge badge-pending">
                {(activeLayout.mappingStatus || activeLayout.status).replace(/_/g, ' ')}
              </span>
            </div>
          </div>

          {activeLayout.duplicateFlagged && activeLayout.duplicateMatches?.length > 0 && (
            <div className="alert alert-error stack-tight">
              <strong>Duplicate / Nearby Location Check:</strong>
              {activeLayout.duplicateMatches.map((m, idx) => (
                <small key={`${m.refId}-${idx}`}>
                  • [{m.kind}] <strong>{m.title}</strong> ({m.locality})
                  {m.distanceMeters != null ? ` — ${m.distanceMeters}m from submitted pin` : ''}
                </small>
              ))}
            </div>
          )}

          {activeLayout.pendingRevision?.status === 'submitted' && (
            <div className="card-subtle stack-tight" style={{ borderLeft: '4px solid var(--primary)' }}>
              <strong>Submitted Revision on Approved Layout</strong>
              <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
                Provider Revision Note: <strong>{activeLayout.pendingRevision.note}</strong>
              </p>
              <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                <input
                  type="text"
                  placeholder="Admin revision review reason (required to reject or request changes)…"
                  value={revisionReason}
                  onChange={(e) => setRevisionReason(e.target.value)}
                  style={{ flex: 1, minWidth: '240px' }}
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => handleRevisionDecision('approve')}
                >
                  Approve Revision
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handleRevisionDecision('changes_requested')}
                >
                  Request Revision Corrections
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={() => handleRevisionDecision('reject')}
                >
                  Reject Revision
                </Button>
              </div>
            </div>
          )}

          {/* Private Ownership Docs & Site Plan */}
          <div className="row-actions" style={{ flexWrap: 'wrap' }}>
            {activeLayout.brochure && (
              <a
                href={resolveApiUrl(activeLayout.brochure.url)}
                target="_blank"
                rel="noreferrer"
                className="btn btn-sm btn-outline"
              >
                Site Plan / Brochure ({activeLayout.brochure.originalName})
              </a>
            )}
            {(activeLayout.ownershipDocs || []).map((doc) => (
              <Button
                key={doc.id}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openPrivateDoc(doc.id)}
              >
                Private Doc: {doc.originalName}
              </Button>
            ))}
          </div>

          {/* Admin Workflow Actions */}
          <div className="card-subtle stack-tight">
            <strong>Workflow &amp; Publication Controls</strong>
            <div className="row-actions" style={{ flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="Admin review note / document request / rejection reason…"
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                style={{ flex: 1, minWidth: '240px' }}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => runWorkflow(MAPPING_WORKFLOW_STATUS.UNDER_REVIEW)}
              >
                Under Review
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => runWorkflow(MAPPING_WORKFLOW_STATUS.DOCUMENTS_REQUIRED)}
              >
                Request Docs
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => runWorkflow(MAPPING_WORKFLOW_STATUS.MAPPING_IN_PROGRESS)}
              >
                Start Mapping
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => runWorkflow(MAPPING_WORKFLOW_STATUS.MAPPING_COMPLETED)}
              >
                Complete &amp; Send to Provider
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => runWorkflow(MAPPING_WORKFLOW_STATUS.PUBLISHED)}
              >
                Approve &amp; Publish Layout
              </Button>
              <Button
                type="button"
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() => runWorkflow(MAPPING_WORKFLOW_STATUS.REJECTED)}
              >
                Reject
              </Button>
            </div>
          </div>

          {/* Interactive Satellite Drawing Toolbar */}
          <div className="card-subtle stack-tight">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <div className="chip-group">
                {[
                  { id: 'plot', label: 'Draw Plot Polygon' },
                  { id: 'boundary', label: 'Draw Project Boundary' },
                  { id: 'common_area', label: 'Draw Common Area / Road' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`chip-btn ${drawMode === m.id ? 'active' : ''}`}
                    onClick={() => {
                      setDrawMode(m.id);
                      clearVertices();
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                {draftVertices.length === 4 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setDraftVertices((v) => straightenPolygonRing(v))}
                    title="Auto-align corners to crisp 90° right angles"
                  >
                    Straighten Corners
                  </Button>
                )}
                <Button type="button" size="sm" variant="outline" onClick={undoVertex} disabled={!draftVertices.length}>
                  Undo
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={redoVertex} disabled={!redoVertices.length}>
                  Redo
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={clearVertices} disabled={!draftVertices.length}>
                  Clear ({draftVertices.length})
                </Button>
              </div>
            </div>

            {draftAreaSqFt > 0 && (
              <small className="text-muted">
                Drawn polygon area: <strong>{draftAreaSqFt.toLocaleString('en-IN')} sq ft</strong> (
                {(draftAreaSqFt / 10.7639104).toFixed(1)} m² · {(draftAreaSqFt / 43560).toFixed(2)} acres)
                {draftVertices.length >= 3 && ` · Est. ${estimateDimensionsLabel(draftVertices)}`}
              </small>
            )}

            <SatellitePlotMap
              center={activeLayout.coordinates}
              plots={activeLayout.plots || []}
              projectBoundary={activeLayout.projectBoundary}
              commonAreas={activeLayout.commonAreas || []}
              drawMode={drawMode}
              drawGeometryType={
                drawMode === 'common_area' && commonAreaForm.type === 'road'
                  ? commonAreaForm.geometryType
                  : 'Polygon'
              }
              draftVertices={draftVertices}
              onAddDraftVertex={addVertex}
              onUpdateDraftVertices={setDraftVertices}
              onCloseDraftPolygon={() => {
                if (drawMode === 'plot' && !plotForm.plotNumber) {
                  setPlotForm((f) => ({
                    ...f,
                    plotNumber: suggestNextPlotNumber(activeLayout.plots || []),
                    sizeSqFt: String(draftAreaSqFt || f.sizeSqFt || ''),
                    dimensions: estimateDimensionsLabel(draftVertices) || f.dimensions,
                  }));
                }
              }}
              snapEnabled
              showSearch
              height="480px"
            />
          </div>

          {drawMode === 'boundary' && (
            <div className="row-actions">
              <Button type="button" disabled={busy || draftVertices.length < 3} onClick={saveProjectBoundary}>
                Save Project Boundary
              </Button>
            </div>
          )}

          {drawMode === 'common_area' && (
            <div className="form-grid card-subtle">
              <select
                value={commonAreaForm.type}
                onChange={(e) => setCommonAreaForm({ ...commonAreaForm, type: e.target.value })}
              >
                {ALL_COMMON_AREA_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
              <input
                placeholder="Label (e.g. 40 ft Main Road, Central Park)"
                value={commonAreaForm.label}
                onChange={(e) => setCommonAreaForm({ ...commonAreaForm, label: e.target.value })}
              />
              <Button type="button" disabled={busy} onClick={saveCommonArea}>
                Save Common Area
              </Button>
            </div>
          )}

          {drawMode === 'plot' && (
            <form onSubmit={handleAddPlot} className="stack-tight card-subtle">
              <strong>
                Add Drawn Plot ({activeLayout.plots?.length || 0} / {MAX_PLOTS_PER_LAYOUT})
              </strong>
              <div className="form-grid">
                <input
                  required
                  placeholder="Plot No. (e.g. A-1)"
                  value={plotForm.plotNumber}
                  onChange={(e) => setPlotForm({ ...plotForm, plotNumber: e.target.value })}
                />
                <input
                  required
                  type="number"
                  min="1"
                  placeholder="Size (sq ft)"
                  value={plotForm.sizeSqFt}
                  onChange={(e) => setPlotForm({ ...plotForm, sizeSqFt: e.target.value })}
                />
                <input
                  placeholder="Dimensions (e.g. 30 x 40 ft)"
                  value={plotForm.dimensions}
                  onChange={(e) => setPlotForm({ ...plotForm, dimensions: e.target.value })}
                />
                <select
                  value={plotForm.facing}
                  onChange={(e) => setPlotForm({ ...plotForm, facing: e.target.value })}
                >
                  {FACING_DIRECTIONS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <input
                  required
                  type="number"
                  min="0"
                  placeholder="Price (INR)"
                  value={plotForm.price}
                  onChange={(e) => setPlotForm({ ...plotForm, price: e.target.value })}
                />
                <select
                  value={plotForm.status}
                  onChange={(e) => setPlotForm({ ...plotForm, status: e.target.value })}
                >
                  {ALL_PLOT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" disabled={busy || draftVertices.length < 3}>
                Save Plot to Layout
              </Button>
            </form>
          )}

          {activeLayout.plots?.length > 0 && (
            <table className="table">
              <thead>
                <tr>
                  <th>Plot #</th>
                  <th>Size</th>
                  <th>Dimensions</th>
                  <th>Facing</th>
                  <th>Price</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {activeLayout.plots.map((p) => (
                  <tr key={p.id}>
                    <td data-label="Plot #"><strong>{p.plotNumber}</strong></td>
                    <td data-label="Size">{p.sizeSqFt} sq ft</td>
                    <td data-label="Dimensions">{p.dimensions || '—'}</td>
                    <td data-label="Facing">{p.facing}</td>
                    <td data-label="Price">₹{Number(p.price).toLocaleString('en-IN')}</td>
                    <td data-label="Status">
                      <select
                        value={p.status}
                        onChange={(e) => handleQuickStatusChange(p.id, e.target.value)}
                      >
                        {ALL_PLOT_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td data-label="Actions">
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() => handleDeletePlot(p)}
                      >
                        Delete
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeLayout.decisionHistory?.length > 0 && (
            <details className="card-subtle">
              <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                Audit &amp; Admin Decision History ({activeLayout.decisionHistory.length})
              </summary>
              <div className="stack-tight" style={{ marginTop: '0.6rem' }}>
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
