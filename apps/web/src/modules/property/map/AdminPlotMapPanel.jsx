import { useCallback, useEffect, useState } from 'react';
import {
  ALL_PLOT_STATUSES,
  FACING_DIRECTIONS,
  LAYOUT_STATUS,
  MAX_PLOTS_PER_LAYOUT,
  PLOT_STATUS,
} from '@uniihub/shared';
import { filesApi } from '../../../lib/coreApi.js';
import Button from '../../../components/Button.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import ErrorMessage from '../../../components/ErrorMessage.jsx';
import Loader from '../../../components/Loader.jsx';
import SatellitePlotMap from './SatellitePlotMap.jsx';
import { plotMapApi } from './api.js';

export default function AdminPlotMapPanel() {
  const [statusFilter, setStatusFilter] = useState('pending');
  const [layouts, setLayouts] = useState(null);
  const [activeLayoutId, setActiveLayoutId] = useState('');
  const [rejectNotes, setRejectNotes] = useState({});
  const [error, setError] = useState(null);
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  // Admin GeoJSON plot drawing state
  const [draftVertices, setDraftVertices] = useState([]);
  const [plotForm, setPlotForm] = useState({
    plotNumber: '',
    sizeSqFt: '',
    facing: FACING_DIRECTIONS[2], // east
    price: '',
    status: PLOT_STATUS.AVAILABLE,
    notes: '',
  });

  const loadQueue = useCallback(() => {
    setError(null);
    plotMapApi
      .adminListQueue(statusFilter)
      .then((res) => {
        const list = res.layouts || [];
        setLayouts(list);
        if (list.length && !list.some((x) => x.id === activeLayoutId)) {
          setActiveLayoutId(list[0].id);
        }
      })
      .catch(setError);
  }, [statusFilter, activeLayoutId]);

  useEffect(loadQueue, [loadQueue]);

  const activeLayout = layouts?.find((l) => l.id === activeLayoutId) || null;

  const openPrivateDoc = async (fileId) => {
    try {
      const link = await filesApi.getPrivateLink(fileId);
      window.open(link.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err);
    }
  };

  const decideLayout = async (id, status) => {
    setBusy(true);
    setError(null);
    setInfo('');
    try {
      await plotMapApi.adminDecide(id, { status, reason: rejectNotes[id] || '' });
      setInfo(`Layout marked ${status}.`);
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

    const closedRing = [...draftVertices, draftVertices[0]];
    setBusy(true);
    setError(null);
    setInfo('');
    try {
      await plotMapApi.adminAddPlot(activeLayout.id, {
        plotNumber: plotForm.plotNumber,
        sizeSqFt: Number(plotForm.sizeSqFt),
        facing: plotForm.facing,
        price: Number(plotForm.price),
        status: plotForm.status,
        notes: plotForm.notes,
        boundary: {
          type: 'Polygon',
          coordinates: [closedRing],
        },
      });
      setDraftVertices([]);
      setPlotForm((f) => ({ ...f, plotNumber: '', sizeSqFt: '', price: '', notes: '' }));
      setInfo(`Plot ${plotForm.plotNumber} added to ${activeLayout.title}.`);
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

  const handleDeletePlot = async (plotId) => {
    if (!activeLayout) return;
    setBusy(true);
    setError(null);
    try {
      await plotMapApi.adminDeletePlot(activeLayout.id, plotId);
      loadQueue();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <div className="row-between">
        <div className="chip-group">
          {['pending', 'live', 'on_hold', 'rejected', 'all'].map((st) => (
            <button
              key={st}
              type="button"
              className={`chip ${statusFilter === st ? 'active' : ''}`}
              onClick={() => setStatusFilter(st)}
            >
              {st.replace(/_/g, ' ')}
            </button>
          ))}
        </div>
      </div>

      <ErrorMessage error={error} />
      {info && <div className="alert alert-success">{info}</div>}
      {!layouts && !error && <Loader cards={2} text="Loading plot layout queue…" />}

      {layouts?.length === 0 && (
        <EmptyState title={`No ${statusFilter} plot layouts`} />
      )}

      {layouts?.map((l) => (
        <div
          key={l.id}
          className="card stack-tight"
          style={l.id === activeLayoutId ? { border: '2px solid var(--primary)' } : undefined}
        >
          <div className="row-between">
            <div>
              <div className="row-actions" style={{ marginBottom: '0.2rem' }}>
                <span className="badge badge-approved">{l.status}</span>
                <span className="badge badge-sponsored">
                  {l.counts.total} / {MAX_PLOTS_PER_LAYOUT} Plots Drawn
                </span>
              </div>
              <h3 style={{ margin: 0 }}>{l.title}</h3>
              <small className="text-muted">
                {l.locality}, {l.city} · Exact: {l.exactAddress} · Seller:{' '}
                {l.sellerAccount?.email}
              </small>
            </div>
            <Button
              variant="outline"
              size="sm"
              type="button"
              onClick={() => setActiveLayoutId(l.id)}
            >
              {l.id === activeLayoutId ? 'Drawing Active' : 'Draw / Edit Plots'}
            </Button>
          </div>

          <div className="row-actions">
            {l.brochure && (
              <a
                href={l.brochure.url}
                target="_blank"
                rel="noopener noreferrer"
                className="chip"
              >
                Brochure: {l.brochure.originalName}
              </a>
            )}
            {l.ownershipDocs?.map((d) => (
              <Button
                key={d.id}
                variant="outline"
                size="sm"
                type="button"
                onClick={() => openPrivateDoc(d.id)}
              >
                Private Doc: {d.originalName}
              </Button>
            ))}
          </div>

          <div className="otp-row">
            <input
              placeholder="Rejection reason (required if rejecting)"
              value={rejectNotes[l.id] || ''}
              onChange={(e) => setRejectNotes({ ...rejectNotes, [l.id]: e.target.value })}
            />
            <Button
              variant="success"
              size="sm"
              type="button"
              disabled={busy}
              onClick={() => decideLayout(l.id, LAYOUT_STATUS.LIVE)}
            >
              Approve Live
            </Button>
            <Button
              variant="danger"
              size="sm"
              type="button"
              disabled={busy}
              onClick={() => decideLayout(l.id, LAYOUT_STATUS.REJECTED)}
            >
              Reject
            </Button>
          </div>
        </div>
      ))}

      {/* Active Layout Satellite Plot Drawing & Editor */}
      {activeLayout && (
        <section className="card stack">
          <div className="row-between">
            <div>
              <h2>
                Plot Editor: {activeLayout.title} ({activeLayout.counts.total} /{' '}
                {MAX_PLOTS_PER_LAYOUT})
              </h2>
              <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
                Click 3+ corners directly on the satellite map below to outline a GeoJSON plot,
                then fill in plot number, size, facing, and price.
              </p>
            </div>
            <div className="row-actions">
              <span className="badge badge-sponsored">{draftVertices.length} vertices</span>
              {draftVertices.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => setDraftVertices([])}
                >
                  Clear Vertices
                </Button>
              )}
            </div>
          </div>

          {activeLayout.coordinates && (
            <SatellitePlotMap
              center={activeLayout.coordinates}
              plots={activeLayout.plots}
              drawMode
              draftVertices={draftVertices}
              onAddDraftVertex={(pt) => setDraftVertices((prev) => [...prev, pt])}
              height="380px"
            />
          )}

          <form onSubmit={handleAddPlot} className="filters-grid">
            <input
              required
              placeholder="Plot # (e.g. P-01)"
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
            <select
              value={plotForm.facing}
              onChange={(e) => setPlotForm({ ...plotForm, facing: e.target.value })}
            >
              {FACING_DIRECTIONS.map((f) => (
                <option key={f} value={f}>
                  {f.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <input
              required
              type="number"
              min="0"
              placeholder="Price (₹)"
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
            <Button type="submit" disabled={busy}>
              Save Plot
            </Button>
          </form>

          {activeLayout.plots?.length > 0 && (
            <div className="table-wrap">
              <table className="table responsive-table">
                <thead>
                  <tr>
                    <th>Plot #</th>
                    <th>Size</th>
                    <th>Facing</th>
                    <th>Price</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {activeLayout.plots.map((p) => (
                    <tr key={p.id}>
                      <td data-label="Plot #">
                        <strong>{p.plotNumber}</strong>
                      </td>
                      <td data-label="Size">{p.sizeSqFt} sq ft</td>
                      <td data-label="Facing">{p.facing.replace(/_/g, ' ')}</td>
                      <td data-label="Price">₹{Number(p.price).toLocaleString('en-IN')}</td>
                      <td data-label="Status">
                        <select
                          aria-label={`Change status for ${p.plotNumber}`}
                          value={p.status}
                          onChange={(e) => handleQuickStatusChange(p.id, e.target.value)}
                          style={{ padding: '0.25rem 0.45rem', minHeight: '34px' }}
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
                          variant="danger"
                          size="sm"
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeletePlot(p.id)}
                        >
                          Delete
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
