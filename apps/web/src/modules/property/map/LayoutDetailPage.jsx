import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ALL_PLOT_STATUSES,
  FACING_DIRECTIONS,
  LEAD_KINDS,
  PAYMENT_PURPOSES,
  PLOT_HOLD_REQUEST_STATUS,
  PLOT_STATUS,
  UNLOCK_TARGET_TYPES,
  validateLeadInput,
} from '@uniihub/shared';
import { useAuth } from '../../../app/AuthContext.jsx';
import Button from '../../../components/Button.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import ErrorMessage from '../../../components/ErrorMessage.jsx';
import FormField from '../../../components/FormField.jsx';
import Loader from '../../../components/Loader.jsx';
import PaymentCheckoutBox from '../../../components/PaymentCheckoutBox.jsx';
import { formatFullInr, formatPrice } from '../format.js';
import PlainLayoutSvg from './PlainLayoutSvg.jsx';
import SatellitePlotMap from './SatellitePlotMap.jsx';
import { plotMapApi } from './api.js';

export default function LayoutDetailPage() {
  const { id, slug } = useParams();
  const { user } = useAuth();
  const [layout, setLayout] = useState(null);
  const [selectedPlotId, setSelectedPlotId] = useState('');
  const [filters, setFilters] = useState({
    status: '',
    facing: '',
    maxPrice: '',
    minSize: '',
  });
  const [error, setError] = useState(null);
  const [actionMsg, setActionMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const [holdNote, setHoldNote] = useState('');
  const [holdHoursInput, setHoldHoursInput] = useState('');
  const [enquiryMsg, setEnquiryMsg] = useState('');
  const [enquiryErr, setEnquiryErr] = useState(null);
  const [enquirySent, setEnquirySent] = useState('');

  const loadLayout = useCallback(() => {
    setError(null);
    const req = slug ? plotMapApi.getByShareSlug(slug) : plotMapApi.get(id);
    req
      .then((res) => {
        const l = res.layout;
        setLayout(l);
        if (l.plots?.length && !selectedPlotId) {
          setSelectedPlotId(l.plots[0].id);
        }
      })
      .catch(setError);
  }, [id, slug, selectedPlotId]);

  useEffect(() => {
    setLayout(null);
    loadLayout();
  }, [id, slug, user, loadLayout]);

  const filteredPlots = useMemo(() => {
    if (!layout?.plots) return [];
    return layout.plots.filter((p) => {
      if (filters.status && p.status !== filters.status) return false;
      if (filters.facing && p.facing !== filters.facing) return false;
      if (filters.maxPrice !== '' && p.price > Number(filters.maxPrice)) return false;
      if (filters.minSize !== '' && p.sizeSqFt < Number(filters.minSize)) return false;
      return true;
    });
  }, [layout, filters]);

  const selectedPlot =
    filteredPlots.find((p) => p.id === selectedPlotId) ||
    layout?.plots?.find((p) => p.id === selectedPlotId) ||
    filteredPlots[0] ||
    null;

  if (error) return <ErrorMessage error={error} />;
  if (!layout) return <Loader cards={2} text="Loading plot layout…" />;

  const shareUrl = `${window.location.origin}/l/${layout.shareSlug}`;

  const copyShareLink = async () => {
    await navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRequestHold = async () => {
    if (!selectedPlot) return;
    setBusy(true);
    setActionMsg('');
    setError(null);
    try {
      const res = await plotMapApi.requestHold(layout.id, selectedPlot.id, holdNote);
      setLayout(res.layout);
      setHoldNote('');
      setActionMsg(
        `Hold request submitted for Plot ${selectedPlot.plotNumber}. Seller or Admin will review and activate the ${layout.holdHours}-hour hold.`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceOrApproveHold = async () => {
    if (!selectedPlot) return;
    setBusy(true);
    setActionMsg('');
    setError(null);
    try {
      const payload = holdHoursInput ? { holdHours: Number(holdHoursInput) } : {};
      const res = await plotMapApi.placeHold(layout.id, selectedPlot.id, payload);
      setLayout(res.layout);
      setActionMsg(`Timed hold activated on Plot ${selectedPlot.plotNumber}.`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleReleaseHold = async () => {
    if (!selectedPlot) return;
    setBusy(true);
    setActionMsg('');
    setError(null);
    try {
      const res = await plotMapApi.releaseHold(layout.id, selectedPlot.id);
      setLayout(res.layout);
      setActionMsg(`Hold released. Plot ${selectedPlot.plotNumber} is now available.`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleSendEnquiry = async (e) => {
    e.preventDefault();
    const errs = validateLeadInput({ kind: LEAD_KINDS.ENQUIRY, message: enquiryMsg });
    if (Object.keys(errs).length) {
      setEnquiryErr(errs.message || 'Invalid enquiry');
      return;
    }
    setBusy(true);
    setEnquiryErr(null);
    setEnquirySent('');
    try {
      await plotMapApi.sendEnquiry(layout.id, {
        kind: LEAD_KINDS.ENQUIRY,
        plotId: selectedPlot?.id,
        message: enquiryMsg,
      });
      setEnquiryMsg('');
      setEnquirySent(
        selectedPlot
          ? `Enquiry sent for Plot ${selectedPlot.plotNumber}.`
          : 'Enquiry sent to the layout seller.',
      );
    } catch (err) {
      setEnquiryErr(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="stack">
      <div className="row-between">
        <Link to="/layouts" className="back-link">
          ← Back to verified plot layouts
        </Link>
        <div className="row-actions">
          <Button variant="outline" size="sm" type="button" onClick={copyShareLink}>
            {copied ? '✓ Share Link Copied' : 'Share Layout Link'}
          </Button>
          {layout.brochure && (
            <a
              href={layout.brochure.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-brand-outline btn-sm"
            >
              Download Brochure PDF ↗
            </a>
          )}
        </div>
      </div>

      {actionMsg && <div className="alert alert-success">{actionMsg}</div>}

      {/* Header Card */}
      <section className="card stack-tight">
        <div className="page-header">
          <div>
            <div className="row-actions" style={{ marginBottom: '0.3rem' }}>
              <span className="badge badge-approved">{layout.status}</span>
              <span className="role-tag">
                {layout.listedByRole === 'broker' ? 'Broker' : 'Owner'} Layout
              </span>
              <span className="badge badge-sponsored">
                {layout.mapMode === 'satellite' ? 'Satellite Map Unlocked' : 'Plain SVG Preview'}
              </span>
            </div>
            <h1>{layout.title}</h1>
            <p className="text-muted" style={{ margin: 0 }}>
              Area: <strong style={{ color: 'var(--dark)' }}>{layout.locality}, {layout.city}</strong>
              {layout.exactAddress
                ? ` · Exact Address: ${layout.exactAddress}`
                : ' (Exact site address & GPS coordinates protected until unlock)'}
            </p>
          </div>
          <div className="row-actions">
            <span className="badge badge-approved">{layout.counts.available} Available</span>
            <span className="badge badge-sponsored">{layout.counts.on_hold} On Hold</span>
            <span className="badge badge-draft">{layout.counts.sold} Sold</span>
          </div>
        </div>
        <p className="description" style={{ marginTop: '0.4rem' }}>
          {layout.description}
        </p>
      </section>

      {/* Plot Filters */}
      <section className="card stack-tight" aria-label="Plot filters">
        <div className="row-between">
          <strong>Filter Plots ({filteredPlots.length} shown)</strong>
          <button
            type="button"
            className="link-btn"
            onClick={() => setFilters({ status: '', facing: '', maxPrice: '', minSize: '' })}
          >
            Reset plot filters
          </button>
        </div>
        <div className="filters-grid">
          <select
            aria-label="Filter by plot status"
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          >
            <option value="">All statuses</option>
            {ALL_PLOT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by facing"
            value={filters.facing}
            onChange={(e) => setFilters({ ...filters, facing: e.target.value })}
          >
            <option value="">All facings</option>
            {FACING_DIRECTIONS.map((f) => (
              <option key={f} value={f}>
                {f.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="0"
            aria-label="Minimum plot size sq ft"
            placeholder="Min size (sq ft)"
            value={filters.minSize}
            onChange={(e) => setFilters({ ...filters, minSize: e.target.value })}
          />
          <input
            type="number"
            min="0"
            aria-label="Maximum plot price"
            placeholder="Max price (₹)"
            value={filters.maxPrice}
            onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value })}
          />
        </div>
      </section>

      {/* Interactive Map + Selected Plot Inspector */}
      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        <section className="card stack-tight">
          <div className="row-between">
            <h2 style={{ margin: 0 }}>
              {layout.mapMode === 'satellite' ? 'Satellite Plot Map' : 'Plain Layout Preview (SVG)'}
            </h2>
            <small className="text-muted">Click any plot to inspect or hold</small>
          </div>

          {layout.mapMode === 'satellite' && layout.coordinates ? (
            <SatellitePlotMap
              center={layout.coordinates}
              plots={filteredPlots}
              selectedPlotId={selectedPlot?.id}
              onSelectPlot={(p) => setSelectedPlotId(p.id)}
            />
          ) : (
            <PlainLayoutSvg
              plots={filteredPlots}
              selectedPlotId={selectedPlot?.id}
              onSelectPlot={(p) => setSelectedPlotId(p.id)}
            />
          )}
        </section>

        {/* Selected Plot Details + Hold Controls */}
        <section className="card stack-tight">
          <h2>Plot Details &amp; {layout.holdHours}h Hold</h2>
          {!selectedPlot ? (
            <EmptyState title="No plot selected" description="Select a plot on the map or table." />
          ) : (
            <>
              <div className="row-between">
                <h3 style={{ margin: 0 }}>Plot {selectedPlot.plotNumber}</h3>
                <span
                  className={`badge ${
                    selectedPlot.status === PLOT_STATUS.AVAILABLE
                      ? 'badge-approved'
                      : selectedPlot.status === PLOT_STATUS.ON_HOLD
                        ? 'badge-sponsored'
                        : 'badge-draft'
                  }`}
                >
                  {selectedPlot.status.replace(/_/g, ' ')}
                </span>
              </div>

              <p className="price price-lg">{formatPrice(selectedPlot.price, 'sale')}</p>
              <small className="text-muted">{formatFullInr(selectedPlot.price, 'sale')}</small>

              <div className="specs-strip">
                <div className="spec-cell">
                  <span>Plot Size</span>
                  <strong>{Number(selectedPlot.sizeSqFt).toLocaleString('en-IN')} sq ft</strong>
                </div>
                <div className="spec-cell">
                  <span>Facing</span>
                  <strong>{selectedPlot.facing.replace(/_/g, ' ')}</strong>
                </div>
                <div className="spec-cell">
                  <span>Hold Status</span>
                  <strong>{selectedPlot.hold?.status || 'none'}</strong>
                </div>
              </div>

              {selectedPlot.notes && <p className="text-muted">{selectedPlot.notes}</p>}

              {selectedPlot.status === PLOT_STATUS.ON_HOLD && selectedPlot.hold?.expiresAt && (
                <div className="alert alert-info">
                  Timed hold active until{' '}
                  <strong>{new Date(selectedPlot.hold.expiresAt).toLocaleString()}</strong>
                </div>
              )}

              {selectedPlot.hold?.status === PLOT_HOLD_REQUEST_STATUS.REQUESTED && (
                <div className="alert alert-info">
                  Hold requested by a buyer
                  {selectedPlot.hold.requestNote ? `: "${selectedPlot.hold.requestNote}"` : '.'}
                </div>
              )}

              {/* Hold Actions */}
              {layout.isOwnerView ? (
                <div className="stack-tight card-subtle">
                  <strong style={{ fontSize: 'var(--text-sm)' }}>
                    Seller / Admin Hold Controls
                  </strong>
                  <div className="otp-row">
                    <input
                      type="number"
                      min="1"
                      max="168"
                      placeholder={`Hours (default ${layout.holdHours}h)`}
                      value={holdHoursInput}
                      onChange={(e) => setHoldHoursInput(e.target.value)}
                    />
                    <Button
                      size="sm"
                      type="button"
                      disabled={busy || selectedPlot.status === PLOT_STATUS.SOLD}
                      onClick={handlePlaceOrApproveHold}
                    >
                      {selectedPlot.hold?.status === PLOT_HOLD_REQUEST_STATUS.REQUESTED
                        ? 'Approve Hold'
                        : 'Place Hold'}
                    </Button>
                    {(selectedPlot.status === PLOT_STATUS.ON_HOLD ||
                      selectedPlot.hold?.status === PLOT_HOLD_REQUEST_STATUS.REQUESTED) && (
                      <Button
                        variant="outline"
                        size="sm"
                        type="button"
                        disabled={busy}
                        onClick={handleReleaseHold}
                      >
                        Release Hold
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                user &&
                selectedPlot.status === PLOT_STATUS.AVAILABLE && (
                  <div className="stack-tight card-subtle">
                    <strong style={{ fontSize: 'var(--text-sm)' }}>
                      Request {layout.holdHours}-Hour Plot Hold
                    </strong>
                    <div className="otp-row">
                      <input
                        placeholder="Optional note for seller (no phone/email)"
                        value={holdNote}
                        onChange={(e) => setHoldNote(e.target.value)}
                      />
                      <Button size="sm" type="button" disabled={busy} onClick={handleRequestHold}>
                        Request Hold
                      </Button>
                    </div>
                  </div>
                )
              )}
            </>
          )}
        </section>
      </div>

      {/* Whole-Layout Unlock or Unlocked Contacts */}
      {layout.contactUnlocked && layout.sellerContact ? (
        <section className="card stack-tight unlocked-card">
          <div className="row-between">
            <h2>Unlocked Project Address &amp; Seller Contact</h2>
            <span className="badge badge-approved">✓ Whole-Layout Unlock Active</span>
          </div>
          <p>
            <strong>Exact Site Address:</strong> {layout.exactAddress}
          </p>
          {layout.coordinates && (
            <p className="text-muted">
              <strong>GPS:</strong> {layout.coordinates.lat}, {layout.coordinates.lng}
            </p>
          )}
          <p>
            <strong>{layout.sellerContact.listedByRole === 'broker' ? 'Broker' : 'Owner'}:</strong>{' '}
            {layout.sellerContact.name} · +91 {layout.sellerContact.phone} ·{' '}
            {layout.sellerContact.email}
          </p>
        </section>
      ) : layout.unlockEligible ? (
        <PaymentCheckoutBox
          purpose={PAYMENT_PURPOSES.CONTACT_UNLOCK}
          targetType={UNLOCK_TARGET_TYPES.LAYOUT}
          targetId={layout.id}
          sellerRole={layout.listedByRole}
          localityLabel={`${layout.locality}, ${layout.city}`}
          title="Unlock Satellite Plot Map, Exact Address & Seller Contact"
          subtitle={`One-time unlock covers all ${layout.counts.total} plots in "${layout.title}".`}
          onCompleted={(outcome) => {
            if (outcome?.granted) loadLayout();
          }}
        />
      ) : null}

      {/* Free Enquiry on Layout / Selected Plot */}
      {!layout.isOwnerView && (
        <section className="card stack-tight">
          <h2>
            Free Enquiry {selectedPlot ? `(Plot ${selectedPlot.plotNumber})` : ''}
          </h2>
          {!user ? (
            <Link to="/login" className="btn btn-outline btn-sm">
              Sign in to send a free plot enquiry
            </Link>
          ) : (
            <form onSubmit={handleSendEnquiry} className="stack-tight">
              <ErrorMessage error={enquiryErr} />
              {enquirySent && <div className="alert alert-success">{enquirySent}</div>}
              <FormField
                as="textarea"
                rows={3}
                label="Message to seller"
                hint="Phone numbers, emails, and external links are blocked in free enquiries."
                value={enquiryMsg}
                onChange={(e) => setEnquiryMsg(e.target.value)}
              />
              <div>
                <Button type="submit" disabled={busy}>
                  Send Free Enquiry
                </Button>
              </div>
            </form>
          )}
        </section>
      )}
    </article>
  );
}
