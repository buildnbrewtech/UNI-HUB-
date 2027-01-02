import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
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
import { resolveApiUrl } from '../../../lib/apiClient.js';
import Button from '../../../components/Button.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import ErrorMessage from '../../../components/ErrorMessage.jsx';
import FormField from '../../../components/FormField.jsx';
import {
  IconCheckCircle,
  IconMap,
  IconMapPin,
  IconShield,
} from '../../../components/Icons.jsx';
import Loader from '../../../components/Loader.jsx';
import PaymentCheckoutBox from '../../../components/PaymentCheckoutBox.jsx';
import VerificationBadges from '../../../components/VerificationBadges.jsx';
import { findDevDemoLayout } from '../demoFallback.js';
import { formatFullInr, formatPrice } from '../format.js';
import PlainLayoutSvg from './PlainLayoutSvg.jsx';
import SatellitePlotMap from './SatellitePlotMap.jsx';
import { plotMapApi } from './api.js';

const AREA_UNIT_SHORT = {
  sq_ft: 'sq ft',
  sq_yd: 'sq yd',
  sq_m: 'sq m',
  acre: 'acre',
};

export default function LayoutDetailPage() {
  const { id, slug, previewToken } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const enquiryRef = useRef(null);

  const [layout, setLayout] = useState(null);
  const [activeTab, setActiveTab] = useState('map'); // 'map' | 'overview' | 'developer'
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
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
    const demo = findDevDemoLayout(id || slug);
    if (demo) {
      setLayout(demo);
      if (demo.plots?.length) setSelectedPlotId((prev) => prev || demo.plots[0].id);
      return;
    }

    const req = previewToken
      ? plotMapApi.getByClientPreviewToken(previewToken)
      : slug
        ? plotMapApi.getByShareSlug(slug)
        : plotMapApi.get(id);

    req
      .then((res) => {
        const l = res.layout;
        setLayout(l);
        if (l.plots?.length) {
          setSelectedPlotId((prev) => prev || l.plots[0].id);
        }
      })
      .catch(setError);
  }, [id, slug, previewToken]);

  useEffect(() => {
    setLayout(null);
    setSelectedPlotId('');
    setActivePhotoIdx(0);
    loadLayout();
  }, [id, slug, previewToken, user, loadLayout]);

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

  if (error) {
    return (
      <div className="stack-tight">
        <ErrorMessage error={error} />
        <div>
          <Button type="button" variant="outline" size="sm" onClick={loadLayout}>
            Retry
          </Button>
        </div>
      </div>
    );
  }
  if (!layout) return <Loader cards={2} text="Loading project details…" />;

  const isClientPreview = Boolean(layout.isClientPreview || previewToken);
  const isDemo = Boolean(layout.isDemoFallback);
  const isVerifiedPublic = Boolean(layout.status === 'live' && !layout.isPrivateDraft);

  const galleryPhotos =
    layout.photos?.length > 0
      ? layout.photos.map((ph) => ({ ...ph, url: resolveApiUrl(ph.url) }))
      : [{ id: 'proj-cover', url: layout.coverImage || '/images/plot.jpg' }];
  const activePhoto = galleryPhotos[activePhotoIdx] || galleryPhotos[0];
  const resolvedBrochureUrl = layout.brochure?.url ? resolveApiUrl(layout.brochure.url) : '';

  const shareUrl = layout.shareSlug
    ? `${window.location.origin}/l/${layout.shareSlug}`
    : window.location.href;

  const priceRangeText = layout.priceRange
    ? layout.priceRange.min === layout.priceRange.max
      ? formatPrice(layout.priceRange.min, 'sale')
      : `${formatPrice(layout.priceRange.min, 'sale')} – ${formatPrice(layout.priceRange.max, 'sale')}`
    : selectedPlot
      ? formatPrice(selectedPlot.price, 'sale')
      : 'Contact for pricing';

  const areaRangeText = layout.areaRange
    ? layout.areaRange.min === layout.areaRange.max
      ? `${layout.areaRange.min.toLocaleString('en-IN')} sq ft`
      : `${layout.areaRange.min.toLocaleString('en-IN')} – ${layout.areaRange.max.toLocaleString('en-IN')} sq ft`
    : layout.totalAreaSqFt
      ? `${Number(layout.totalAreaSqFt).toLocaleString('en-IN')} sq ft layout`
      : 'Varied plot sizes';

  const amenitiesList =
    Array.isArray(layout.amenities) && layout.amenities.length > 0
      ? layout.amenities
      : (layout.commonAreas || []).map((a) => a.label || a.type);

  const copyShareLink = async () => {
    await navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const scrollToEnquiry = () => {
    enquiryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleRequestHold = async () => {
    if (!selectedPlot || isDemo || isClientPreview) return;
    setBusy(true);
    setActionMsg('');
    setError(null);
    try {
      const res = await plotMapApi.requestHold(layout.id, selectedPlot.id, holdNote);
      setLayout(res.layout);
      setHoldNote('');
      setActionMsg(
        `Hold request submitted for Plot ${selectedPlot.plotNumber}. Seller or Admin will activate the ${layout.holdHours}-hour hold.`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceOrApproveHold = async () => {
    if (!selectedPlot || isDemo || isClientPreview) return;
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
    if (!selectedPlot || isDemo || isClientPreview) return;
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
          : 'Project enquiry sent to the provider.',
      );
    } catch (err) {
      setEnquiryErr(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="project-detail-page stack">
      {/* Top Breadcrumb & Single-Click Actions */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
        <div className="row-actions" style={{ fontSize: 'var(--text-sm)' }}>
          <Link to="/marketplace" className="link-btn">
            Marketplace
          </Link>
          <span className="text-muted">/</span>
          <Link to="/layouts" className="link-btn">
            Projects
          </Link>
          <span className="text-muted">/</span>
          <span className="text-muted">{layout.title}</span>
        </div>

        <div className="row-actions" style={{ flexWrap: 'wrap' }}>
          {!isClientPreview && (
            <Button variant="outline" size="sm" type="button" onClick={copyShareLink}>
              {copied ? '✓ Project Link Copied' : 'Share Project'}
            </Button>
          )}
          {layout.brochure && (
            <a
              href={resolvedBrochureUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-brand-outline btn-sm"
            >
              Download Brochure ↗
            </a>
          )}
          {isVerifiedPublic && !layout.isOwnerView && !isDemo && (
            <Button size="sm" type="button" onClick={scrollToEnquiry}>
              Enquire Now
            </Button>
          )}
        </div>
      </div>

      {isClientPreview && !isVerifiedPublic && (
        <div className="alert alert-info">
          <strong>Private Broker Client Presentation:</strong> This interactive plot layout is a
          private presentation shared directly by your broker and has not yet completed UniiHub
          public verification. Sensitive documents and exact address remain protected.
        </div>
      )}

      {isDemo && (
        <div className="alert alert-info">
          <strong>Development Preview Project:</strong> Local development sample layout for UI
          preview — never shown in production builds.
        </div>
      )}

      {actionMsg && (
        <div className="alert alert-success" role="status" aria-live="polite">
          {actionMsg}
        </div>
      )}

      {/* SINGLE-PAGE PROJECT SUMMARY HERO CARD */}
      <section className="project-hero-card card">
        <div className="project-hero-grid">
          <div className="project-hero-media">
            <img src={activePhoto.url} alt={layout.title} decoding="async" />
            {galleryPhotos.length > 1 && (
              <div className="project-hero-thumbs">
                {galleryPhotos.map((ph, idx) => (
                  <button
                    key={ph.id}
                    type="button"
                    aria-label={`Project photo ${idx + 1}`}
                    className={`project-thumb-dot ${idx === activePhotoIdx ? 'active' : ''}`}
                    onClick={() => setActivePhotoIdx(idx)}
                  >
                    <img src={ph.url} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="project-hero-info stack-tight">
            <div className="row-actions" style={{ flexWrap: 'wrap' }}>
              {isVerifiedPublic ? (
                <span className="badge badge-approved">
                  <IconShield size={12} /> UniiHub Verified Project
                </span>
              ) : (
                <span className="badge badge-pending">
                  {layout.isPrivateDraft ? 'Private Draft' : layout.mappingStatus || layout.status}
                </span>
              )}
              <span className="role-tag">
                {layout.developerName ||
                  `${layout.listedByRole === 'broker' ? 'Verified Broker' : 'Property Owner'} Project`}
              </span>
              <span className="badge badge-sponsored">
                <IconMap size={12} />{' '}
                {layout.mapMode === 'satellite' ? 'Satellite GeoJSON Map' : 'Schematic SVG Preview'}
              </span>
            </div>

            <h1 style={{ margin: '0.1rem 0' }}>{layout.title}</h1>

            <p className="property-location-line" style={{ margin: 0 }}>
              <IconMapPin size={15} />
              <span>
                <strong style={{ color: 'var(--dark)' }}>
                  {layout.locality}, {layout.city}
                </strong>
                {layout.exactAddress
                  ? ` · ${layout.exactAddress}`
                  : ' · Exact site coordinates protected'}
              </span>
            </p>

            {/* Key Project Metrics Grid */}
            <div className="project-kpi-strip">
              <div className="project-kpi-box">
                <small>Price Range</small>
                <strong>{priceRangeText}</strong>
              </div>
              <div className="project-kpi-box">
                <small>Plot Sizes</small>
                <strong>{areaRangeText}</strong>
              </div>
              <div className="project-kpi-box">
                <small>Inventory</small>
                <strong>
                  {layout.counts?.available ?? 0} / {layout.counts?.total || layout.estimatedPlots}{' '}
                  Available
                </strong>
              </div>
              <div className="project-kpi-box">
                <small>Plot Hold Window</small>
                <strong>{layout.holdHours || 24} Hours</strong>
              </div>
            </div>

            <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.6rem', paddingTop: '0.2rem' }}>
              <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                <span className="badge badge-approved">
                  {layout.counts?.available ?? 0} Available
                </span>
                <span className="badge badge-sponsored">
                  {layout.counts?.on_hold ?? 0} On Hold
                </span>
                {(layout.counts?.booked || layout.counts?.reserved) > 0 && (
                  <span className="badge badge-pending">
                    {(layout.counts?.booked || 0) + (layout.counts?.reserved || 0)} Reserved/Booked
                  </span>
                )}
                <span className="badge badge-draft">{layout.counts?.sold ?? 0} Sold</span>
              </div>
              <VerificationBadges badges={layout.verificationBadges} compact />
            </div>
          </div>
        </div>
      </section>

      {/* ORGANISED SINGLE-PAGE TABS (AVOIDS EXCESSIVE SCROLLING) */}
      <div className="card" style={{ padding: '0.35rem 1.25rem 1.25rem' }}>
        <div className="tab-bar" role="tablist" aria-label="Project details sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'map'}
            className={`tab-btn ${activeTab === 'map' ? 'active' : ''}`}
            onClick={() => setActiveTab('map')}
          >
            Interactive Plot Map ({layout.counts?.total || 0} Plots)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'overview'}
            className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            Project Overview &amp; Amenities
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'developer'}
            className={`tab-btn ${activeTab === 'developer' ? 'active' : ''}`}
            onClick={() => setActiveTab('developer')}
          >
            Provider, Verification &amp; Location Access
          </button>
        </div>

        {/* TAB 1: INTERACTIVE PLOT MAP + COMPACT FILTERS + SELECTED PLOT INSPECTOR */}
        {activeTab === 'map' && (
          <div className="stack" style={{ paddingTop: '1.1rem' }}>
            <div className="project-plot-filter-bar card-subtle">
              <div className="row-actions" style={{ flexWrap: 'wrap', flex: 1 }}>
                <strong style={{ fontSize: 'var(--text-sm)', marginRight: '0.25rem' }}>
                  Filter Plots ({filteredPlots.length}):
                </strong>
                <select
                  aria-label="Filter by plot status"
                  value={filters.status}
                  onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                >
                  <option value="">All Statuses</option>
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
                  <option value="">All Facings</option>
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
                  placeholder="Min sq ft"
                  value={filters.minSize}
                  onChange={(e) => setFilters({ ...filters, minSize: e.target.value })}
                />
                <input
                  type="number"
                  min="0"
                  aria-label="Maximum plot price"
                  placeholder="Max ₹"
                  value={filters.maxPrice}
                  onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value })}
                />
              </div>
              {(filters.status || filters.facing || filters.minSize || filters.maxPrice) && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() =>
                    setFilters({ status: '', facing: '', maxPrice: '', minSize: '' })
                  }
                >
                  Clear
                </button>
              )}
            </div>

            <div className="project-map-split">
              <div className="stack-tight">
                {layout.mapMode === 'satellite' && layout.coordinates ? (
                  <SatellitePlotMap
                    center={layout.coordinates}
                    plots={filteredPlots}
                    projectBoundary={layout.projectBoundary}
                    commonAreas={layout.commonAreas || []}
                    selectedPlotId={selectedPlot?.id}
                    onSelectPlot={(p) => setSelectedPlotId(p.id)}
                    projectBadge={layout.title}
                    quickActions={{
                      onInfo: () => setActiveTab('overview'),
                      onPhotos: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
                      brochureUrl: resolvedBrochureUrl || null,
                    }}
                    height="500px"
                  />
                ) : (
                  <PlainLayoutSvg
                    plots={filteredPlots}
                    selectedPlotId={selectedPlot?.id}
                    onSelectPlot={(p) => setSelectedPlotId(p.id)}
                  />
                )}
              </div>

              {/* SELECTED PLOT INSPECTOR */}
              <aside className="card-subtle stack-tight">
                <div className="row-between">
                  <span className="section-eyebrow" style={{ margin: 0 }}>
                    Selected Plot Details
                  </span>
                  {selectedPlot && (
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
                  )}
                </div>

                {!selectedPlot ? (
                  <EmptyState
                    title="Select a plot"
                    description="Click any plot polygon on the map to view size, facing, and pricing."
                  />
                ) : (
                  <>
                    <h3 style={{ margin: 0, fontSize: '1.3rem' }}>
                      Plot {selectedPlot.plotNumber}
                    </h3>

                    <div>
                      <p className="price price-lg" style={{ margin: 0 }}>
                        {formatPrice(selectedPlot.price, 'sale')}
                      </p>
                      <small className="text-muted">
                        {formatFullInr(selectedPlot.price, 'sale')}
                        {selectedPlot.sizeSqFt > 0
                          ? ` · ₹${Math.round(selectedPlot.price / selectedPlot.sizeSqFt).toLocaleString('en-IN')}/sq ft`
                          : ''}
                      </small>
                    </div>

                    <div className="specs-strip">
                      <div className="spec-cell">
                        <span>Plot Area</span>
                        <strong>
                          {Number(selectedPlot.sizeSqFt).toLocaleString('en-IN')} sq ft
                          {selectedPlot.areaUnit && selectedPlot.areaUnit !== 'sq_ft'
                            ? ` (${selectedPlot.areaValue} ${AREA_UNIT_SHORT[selectedPlot.areaUnit] || selectedPlot.areaUnit})`
                            : ''}
                        </strong>
                      </div>
                      <div className="spec-cell">
                        <span>Facing</span>
                        <strong>{selectedPlot.facing?.replace(/_/g, ' ') || 'Standard'}</strong>
                      </div>
                      {selectedPlot.dimensions && (
                        <div className="spec-cell">
                          <span>Dimensions</span>
                          <strong>{selectedPlot.dimensions}</strong>
                        </div>
                      )}
                      <div className="spec-cell">
                        <span>Hold Window</span>
                        <strong>{layout.holdHours || 24}h Timed Hold</strong>
                      </div>
                    </div>

                    {selectedPlot.notes && (
                      <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-xs)' }}>
                        {selectedPlot.notes}
                      </p>
                    )}

                    {selectedPlot.status === PLOT_STATUS.ON_HOLD &&
                      selectedPlot.hold?.expiresAt && (
                        <div className="alert alert-info">
                          Hold active until{' '}
                          <strong>
                            {new Date(selectedPlot.hold.expiresAt).toLocaleString()}
                          </strong>
                        </div>
                      )}

                    {!isDemo && !isClientPreview && layout.isOwnerView && (
                      <div className="stack-tight card" style={{ padding: '0.75rem' }}>
                        <strong style={{ fontSize: 'var(--text-xs)' }}>
                          Provider / Admin Hold Controls
                        </strong>
                        <div className="otp-row">
                          <input
                            type="number"
                            min="1"
                            max="168"
                            placeholder={`Hours (${layout.holdHours}h)`}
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
                              Release
                            </Button>
                          )}
                        </div>
                      </div>
                    )}

                    {!isDemo &&
                      !isClientPreview &&
                      !layout.isOwnerView &&
                      isVerifiedPublic &&
                      user &&
                      selectedPlot.status === PLOT_STATUS.AVAILABLE && (
                        <div className="stack-tight card" style={{ padding: '0.75rem' }}>
                          <strong style={{ fontSize: 'var(--text-xs)' }}>
                            Request {layout.holdHours}-Hour Plot Hold
                          </strong>
                          <div className="otp-row">
                            <input
                              placeholder="Optional note (no phone/email)"
                              value={holdNote}
                              onChange={(e) => setHoldNote(e.target.value)}
                            />
                            <Button
                              size="sm"
                              type="button"
                              disabled={busy}
                              onClick={handleRequestHold}
                            >
                              Request Hold
                            </Button>
                          </div>
                        </div>
                      )}

                    {isVerifiedPublic && !layout.isOwnerView && !isDemo && (
                      <Button
                        type="button"
                        variant="brand-outline"
                        size="sm"
                        block
                        onClick={scrollToEnquiry}
                      >
                        Enquire About Plot {selectedPlot.plotNumber} →
                      </Button>
                    )}
                  </>
                )}
              </aside>
            </div>

            {/* EXPANDABLE COMPACT PLOT INVENTORY SCHEDULE */}
            {filteredPlots.length > 0 && (
              <details className="card-subtle">
                <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                  View Complete Plot Price &amp; Area Schedule ({filteredPlots.length} Plots)
                </summary>
                <div className="table-wrap" style={{ marginTop: '0.75rem' }}>
                  <table className="table responsive-table">
                    <thead>
                      <tr>
                        <th>Plot #</th>
                        <th>Area</th>
                        <th>Dimensions</th>
                        <th>Facing</th>
                        <th>Price</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPlots.map((p) => (
                        <tr
                          key={p.id}
                          onClick={() => setSelectedPlotId(p.id)}
                          style={{
                            cursor: 'pointer',
                            background:
                              p.id === selectedPlot?.id ? 'var(--pending-soft)' : undefined,
                          }}
                        >
                          <td data-label="Plot #">
                            <strong>{p.plotNumber}</strong>
                          </td>
                          <td data-label="Area">
                            {Number(p.sizeSqFt).toLocaleString('en-IN')} sq ft
                          </td>
                          <td data-label="Dimensions">{p.dimensions || '—'}</td>
                          <td data-label="Facing">{p.facing?.replace(/_/g, ' ')}</td>
                          <td data-label="Price">{formatPrice(p.price, 'sale')}</td>
                          <td data-label="Status">
                            <span
                              className={`badge ${
                                p.status === 'available'
                                  ? 'badge-approved'
                                  : p.status === 'on_hold'
                                    ? 'badge-sponsored'
                                    : 'badge-draft'
                              }`}
                            >
                              {p.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </div>
        )}

        {/* TAB 2: OVERVIEW, CONFIGURATION & AMENITIES */}
        {activeTab === 'overview' && (
          <div className="stack" style={{ paddingTop: '1.1rem' }}>
            <div className="stack-tight">
              <h2 style={{ margin: 0 }}>About {layout.title}</h2>
              <p className="description" style={{ margin: 0, lineHeight: 1.65 }}>
                {layout.description ||
                  'Plotted residential layout with demarcated plots and internal road network.'}
              </p>
            </div>

            <div className="specs-strip">
              <div className="spec-cell">
                <span>Location</span>
                <strong>
                  {layout.locality}, {layout.city}
                </strong>
              </div>
              <div className="spec-cell">
                <span>Total Land Area</span>
                <strong>
                  {layout.totalAreaSqFt
                    ? `${Number(layout.totalAreaSqFt).toLocaleString('en-IN')} sq ft (${(layout.totalAreaSqFt / 43560).toFixed(2)} acres)`
                    : 'As per site plan'}
                </strong>
              </div>
              <div className="spec-cell">
                <span>Total Plots</span>
                <strong>{layout.counts?.total || layout.estimatedPlots} Plots</strong>
              </div>
              <div className="spec-cell">
                <span>Plot Configurations</span>
                <strong>{areaRangeText}</strong>
              </div>
            </div>

            {amenitiesList.length > 0 && (
              <div className="stack-tight">
                <h3 style={{ margin: 0 }}>Project Infrastructure &amp; Amenities</h3>
                <div className="amenities-check-grid">
                  {amenitiesList.map((am) => (
                    <div key={am} className="amenity-check-item">
                      <IconCheckCircle size={16} />
                      <span>{am}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: DEVELOPER / PROVIDER, VERIFICATION & LOCATION UNLOCK */}
        {activeTab === 'developer' && (
          <div className="stack" style={{ paddingTop: '1.1rem' }}>
            <div className="card-subtle row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
              <div className="row-actions">
                <span className="mp-trust-icon" aria-hidden="true">
                  <IconShield size={20} />
                </span>
                <div>
                  <h3 style={{ margin: 0 }}>
                    {layout.developerName ||
                      (layout.listedByRole === 'broker'
                        ? 'Authorized Real Estate Broker'
                        : 'Direct Property Owner / Developer')}
                  </h3>
                  <small className="text-muted">
                    {isVerifiedPublic
                      ? 'Verified by UniiHub Admin · Ownership documents & GeoJSON boundaries reviewed'
                      : 'Private draft layout · Not yet verified for public Marketplace publishing'}
                  </small>
                </div>
              </div>
              <VerificationBadges badges={layout.verificationBadges} showEmptyHint />
            </div>

            <details className="card-subtle" open>
              <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                How Whole-Project Unlock &amp; 24h Timed Holds Work
              </summary>
              <p
                className="text-muted"
                style={{ margin: '0.55rem 0 0', fontSize: 'var(--text-sm)', lineHeight: 1.6 }}
              >
                Public visitors can explore schematic plot numbers, sizes, prices, and send free
                enquiries at zero cost. A single one-time ₹199 project unlock reveals the exact
                site street address, interactive satellite GeoJSON map for every plot in the
                project, and direct verified provider contact details.
              </p>
            </details>
          </div>
        )}
      </div>

      {/* WHOLE-LAYOUT SATELLITE & CONTACT UNLOCK (ONLY ON LIVE REAL PROJECTS) */}
      {!isClientPreview && !isDemo && (
        <>
          {layout.contactUnlocked && layout.sellerContact ? (
            <section className="card stack-tight unlocked-card">
              <div className="row-between">
                <h2 style={{ margin: 0 }}>Unlocked Project Address &amp; Provider Contact</h2>
                <span className="badge badge-approved">✓ Whole-Project Unlock Active</span>
              </div>
              <p style={{ margin: 0 }}>
                <strong>Exact Site Address:</strong> {layout.exactAddress}
              </p>
              {layout.coordinates && (
                <p className="text-muted" style={{ margin: 0 }}>
                  <strong>GPS Coordinates:</strong> {layout.coordinates.lat},{' '}
                  {layout.coordinates.lng}
                </p>
              )}
              <p style={{ margin: 0 }}>
                <strong>
                  {layout.sellerContact.listedByRole === 'broker' ? 'Broker' : 'Owner'}:
                </strong>{' '}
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
              title="Unlock Satellite Plot Map, Exact Site Address & Provider Contact"
              subtitle={`One-time unlock covers all ${layout.counts.total} plots in "${layout.title}".`}
              onCompleted={(outcome) => {
                if (outcome?.granted) loadLayout();
              }}
            />
          ) : null}
        </>
      )}

      {/* ENQUIRY ACTION */}
      {!layout.isOwnerView && !isClientPreview && isVerifiedPublic && !isDemo && (
        <section ref={enquiryRef} className="card stack-tight">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <h2 style={{ margin: 0 }}>
                Enquire About {selectedPlot ? `Plot ${selectedPlot.plotNumber}` : layout.title}
              </h2>
              <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
                Send a free enquiry directly to the verified provider. Contact numbers remain
                protected.
              </p>
            </div>
          </div>

          {!user ? (
            <div>
              <Link to="/login" state={{ from: location }} className="btn btn-outline btn-sm">
                Log in to send a free project enquiry
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSendEnquiry} className="stack-tight">
              <ErrorMessage error={enquiryErr} />
              {enquirySent && <div className="alert alert-success">{enquirySent}</div>}
              <FormField
                as="textarea"
                rows={3}
                label="Your question for the provider"
                hint="Phone numbers, emails, and external links are blocked in free enquiries."
                value={enquiryMsg}
                onChange={(e) => setEnquiryMsg(e.target.value)}
                placeholder={
                  selectedPlot
                    ? `Hi, is Plot ${selectedPlot.plotNumber} (${selectedPlot.sizeSqFt} sq ft) available for a site visit this week?`
                    : 'Hi, please share road width and payment schedule details for this project.'
                }
              />
              <div>
                <Button type="submit" loading={busy}>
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
