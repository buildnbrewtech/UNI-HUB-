import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  LEAD_KINDS,
  PAYMENT_PURPOSES,
  PROPERTY_STATUS,
  REPORT_REASONS,
  UNLOCK_TARGET_TYPES,
  VISIT_SLOTS,
  validateLeadInput,
  validateReportInput,
} from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { openPrivateFileUrl, resolveApiUrl } from '../../lib/apiClient.js';
import { filesApi } from '../../lib/coreApi.js';
import { sellerBasePathFor } from '../../lib/dashboard.js';
import Button from '../../components/Button.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import FormField from '../../components/FormField.jsx';
import Loader from '../../components/Loader.jsx';
import PaymentCheckoutBox from '../../components/PaymentCheckoutBox.jsx';
import { IconCheckCircle, IconMapPin, IconShield } from '../../components/Icons.jsx';
import VerificationBadges from '../../components/VerificationBadges.jsx';
import StatusBadge from './StatusBadge.jsx';
import PropertyCard from './PropertyCard.jsx';
import { DEV_DEMO_PROPERTIES, IS_DEV_MODE } from './demoFallback.js';
import { formatFullInr, formatPrice } from './format.js';
import { propertyApi } from './api.js';

const CATEGORY_FALLBACKS = {
  apartment: '/images/apartment.jpg',
  villa: '/images/villa.jpg',
  house: '/images/house-1.jpg',
  commercial: '/images/commercial.jpg',
  plot: '/images/plot.jpg',
};

export default function PropertyDetailPage() {
  const { id, slug } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const [property, setProperty] = useState(null);
  const [similar, setSimilar] = useState([]);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [error, setError] = useState(null);
  const [shortlisted, setShortlisted] = useState(false);
  const [copied, setCopied] = useState(false);

  const [leadForm, setLeadForm] = useState({
    kind: LEAD_KINDS.ENQUIRY,
    message: '',
    preferredVisitDate: '',
    preferredVisitSlot: VISIT_SLOTS[0],
  });
  const [leadErrors, setLeadErrors] = useState({});
  const [leadServerErr, setLeadServerErr] = useState(null);
  const [leadSent, setLeadSent] = useState('');
  const [sendingLead, setSendingLead] = useState(false);

  const [showReport, setShowReport] = useState(false);
  const [reportForm, setReportForm] = useState({ reason: REPORT_REASONS[0], details: '' });
  const [reportErrors, setReportErrors] = useState({});
  const [reportServerErr, setReportServerErr] = useState(null);
  const [reportSent, setReportSent] = useState('');

  const reloadProperty = () => {
    setError(null);
    if (import.meta.env.DEV && id && id.startsWith('demo-')) {
      const demo = DEV_DEMO_PROPERTIES.find((p) => p.id === id || p.shareSlug === id);
      if (demo) {
        setProperty(demo);
        setSimilar(
          DEV_DEMO_PROPERTIES.filter((p) => p.id !== demo.id && p.type === demo.type).slice(0, 3),
        );
        return;
      }
    }
    const req = slug ? propertyApi.getByShareSlug(slug) : propertyApi.get(id);
    req.then(setProperty).catch(setError);
  };

  useEffect(() => {
    setProperty(null);
    setSimilar([]);
    setActivePhotoIdx(0);
    setError(null);
    if (import.meta.env.DEV && id && id.startsWith('demo-')) {
      const demo = DEV_DEMO_PROPERTIES.find((p) => p.id === id || p.shareSlug === id);
      if (demo) {
        setProperty(demo);
        setSimilar(
          DEV_DEMO_PROPERTIES.filter((p) => p.id !== demo.id && p.type === demo.type).slice(0, 3),
        );
        return;
      }
    }
    const req = slug ? propertyApi.getByShareSlug(slug) : propertyApi.get(id);
    req.then(setProperty).catch(setError);
  }, [id, slug, user]);

  useEffect(() => {
    if (!property?.id) return;
    try {
      const raw = localStorage.getItem('uniihub_recently_viewed');
      const prev = raw ? JSON.parse(raw) : [];
      const next = [
        {
          id: property.id,
          title: property.title,
          locality: property.locality,
          city: property.city,
          price: property.price,
          listingType: property.listingType,
        },
        ...prev.filter((x) => x.id !== property.id),
      ].slice(0, 6);
      localStorage.setItem('uniihub_recently_viewed', JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, [property]);

  useEffect(() => {
    if (!property?.id || property.status !== PROPERTY_STATUS.LIVE || property.isDemoFallback) return;
    propertyApi
      .list({ city: property.city, type: property.type, limit: 4 })
      .then((res) => {
        const items = (res.items || []).filter((item) => item.id !== property.id).slice(0, 3);
        setSimilar(items);
      })
      .catch(() => setSimilar([]));
  }, [property?.id, property?.city, property?.type, property?.status, property?.isDemoFallback]);

  useEffect(() => {
    if (!user || !property?.id) return;
    propertyApi
      .listShortlist()
      .then((list) => setShortlisted(list.some((p) => p.id === property.id)))
      .catch(() => {});
  }, [user, property?.id]);

  if (error) {
    return (
      <div className="stack-tight">
        <ErrorMessage error={error} />
        <div>
          <Button type="button" variant="outline" size="sm" onClick={reloadProperty}>
            Retry
          </Button>
        </div>
      </div>
    );
  }
  if (!property) return <Loader cards={2} text="Loading property details…" />;

  const isOwnerView = Boolean(property.isOwnerView);
  const fallbackImg = CATEGORY_FALLBACKS[property.type] || '/images/apartment.jpg';
  const photos =
    property.photos?.length > 0
      ? property.photos
      : [{ id: 'fallback-cover', url: fallbackImg, isFallback: true }];
  const activePhoto = photos[activePhotoIdx] || photos[0] || null;
  const shareUrl = `${window.location.origin}/s/${property.shareSlug}`;
  const perSqFt =
    property.listingType === 'sale' && property.area > 0
      ? Math.round(property.price / property.area)
      : null;
  const amenitiesList = Array.isArray(property.amenities) ? property.amenities : [];
  const highlightsList = Array.isArray(property.highlights) ? property.highlights : [];

  const toggleShortlist = async () => {
    if (!user) return;
    if (shortlisted) {
      await propertyApi.removeShortlist(property.id);
      setShortlisted(false);
    } else {
      await propertyApi.addShortlist(property.id);
      setShortlisted(true);
    }
  };

  const copyShareLink = async () => {
    await navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const openPrivateDoc = async (fileId) => {
    try {
      const link = await filesApi.getPrivateLink(fileId);
      await openPrivateFileUrl(link.url);
    } catch (err) {
      setError(err);
    }
  };

  const submitLead = async (e) => {
    e.preventDefault();
    const errs = validateLeadInput(leadForm);
    setLeadErrors(errs);
    if (Object.keys(errs).length) return;

    setSendingLead(true);
    setLeadServerErr(null);
    setLeadSent('');
    try {
      await propertyApi.sendEnquiry(property.id, leadForm);
      setLeadSent(
        leadForm.kind === LEAD_KINDS.SITE_VISIT
          ? 'Site visit request sent to the seller.'
          : 'Enquiry sent to the seller.',
      );
      setLeadForm({ ...leadForm, message: '' });
    } catch (err) {
      if (err.details) setLeadErrors(err.details);
      setLeadServerErr(err);
    } finally {
      setSendingLead(false);
    }
  };

  const submitReport = async (e) => {
    e.preventDefault();
    const errs = validateReportInput(reportForm);
    setReportErrors(errs);
    if (Object.keys(errs).length) return;

    setReportServerErr(null);
    try {
      await propertyApi.reportListing(property.id, reportForm);
      setReportSent('Thank you. Our admin team will review this listing.');
      setShowReport(false);
    } catch (err) {
      setReportServerErr(err);
    }
  };

  return (
    <article className="property-detail stack">
      {/* Top Breadcrumb & Quick Actions */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
        <div className="row-actions" style={{ fontSize: 'var(--text-sm)' }}>
          <Link to="/marketplace" className="link-btn">
            Marketplace
          </Link>
          <span className="text-muted">/</span>
          <Link to="/properties" className="link-btn">
            Properties
          </Link>
          <span className="text-muted">/</span>
          <span className="text-muted">{property.locality || property.city}</span>
        </div>
        <div className="row-actions">
          <Button variant="outline" size="sm" type="button" onClick={copyShareLink}>
            {copied ? '✓ Link copied' : 'Share link'}
          </Button>
          {!user && property.status === PROPERTY_STATUS.LIVE && !property.isDemoFallback && (
            <Link to="/login" state={{ from: location }} className="btn btn-outline btn-sm">
              ☆ Save
            </Link>
          )}
          {user && !isOwnerView && property.status === PROPERTY_STATUS.LIVE && !property.isDemoFallback && (
            <Button variant="outline" size="sm" type="button" onClick={toggleShortlist}>
              {shortlisted ? '★ Shortlisted' : '☆ Shortlist'}
            </Button>
          )}
          {isOwnerView && (
            <Link
              to={`${sellerBasePathFor(user)}/properties/${property.id}/edit`}
              className="btn btn-sm"
            >
              Edit listing
            </Link>
          )}
        </div>
      </div>

      {property.isDemoFallback && (
        <div className="alert alert-info">
          <strong>Development Demo Sample:</strong> This preview uses local development fallback
          data because the live API was unavailable.
        </div>
      )}

      {property.status !== PROPERTY_STATUS.LIVE && (
        <div className="alert alert-info">
          Listing status: <StatusBadge status={property.status} /> — visible only to you and UniiHub
          admins.
          {property.rejectionReason && (
            <div style={{ marginTop: '0.25rem' }}>
              <strong>Admin note:</strong> {property.rejectionReason}
            </div>
          )}
        </div>
      )}

      {/* TWO-COLUMN DESKTOP LAYOUT: GALLERY & INFO LEFT, SUMMARY & UNLOCK RIGHT */}
      <div className="property-detail-grid">
        <div className="property-detail-main stack">
          {/* 1. PHOTOS + THUMBNAILS */}
          <section className="gallery-stage">
            <div className="gallery-hero">
              {activePhoto ? (
                <img
                  key={activePhoto.id}
                  src={resolveApiUrl(activePhoto.url)}
                  alt={`${property.title} — photo ${activePhotoIdx + 1}`}
                  decoding="async"
                  onError={(e) => {
                    if (!e.currentTarget.dataset.fallbackApplied) {
                      e.currentTarget.dataset.fallbackApplied = '1';
                      e.currentTarget.src = fallbackImg;
                    }
                  }}
                />
              ) : (
                <div className="property-image" style={{ height: '100%' }}>
                  <span>No approved photos uploaded yet</span>
                </div>
              )}
              <div className="card-ribbon-top">
                {property.isSponsored && (
                  <span className="promo-pill promo-pill-sponsored">★ Sponsored</span>
                )}
                {!property.isSponsored && property.isFeatured && (
                  <span className="promo-pill promo-pill-featured">Featured</span>
                )}
                {property.isDemoFallback && <span className="badge badge-pending">Demo Sample</span>}
                {activePhoto?.moderationStatus && activePhoto.moderationStatus !== 'approved' && (
                  <span className="badge badge-pending">{activePhoto.moderationStatus}</span>
                )}
              </div>
              {photos.length > 0 && (
                <span className="card-media-count">
                  Photo {activePhotoIdx + 1} / {photos.length}
                </span>
              )}
            </div>

            {photos.length > 1 && (
              <div className="gallery-thumbs" role="tablist" aria-label="Property photos">
                {photos.map((ph, idx) => (
                  <button
                    key={ph.id}
                    type="button"
                    className={`gallery-thumb-btn ${idx === activePhotoIdx ? 'active' : ''}`}
                    aria-label={`View photo ${idx + 1}`}
                    onClick={() => setActivePhotoIdx(idx)}
                  >
                    <img
                      src={resolveApiUrl(ph.url)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        if (!e.currentTarget.dataset.fallbackApplied) {
                          e.currentTarget.dataset.fallbackApplied = '1';
                          e.currentTarget.src = fallbackImg;
                        }
                      }}
                    />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* 2. DESCRIPTION, HIGHLIGHTS & AMENITIES */}
          <section className="card stack">
            <div className="stack-tight">
              <h2>Property Overview</h2>
              {highlightsList.length > 0 && (
                <div className="property-highlights-row">
                  {highlightsList.map((h) => (
                    <span key={h} className="highlight-chip">
                      {h}
                    </span>
                  ))}
                </div>
              )}
              <p className="description" style={{ margin: 0, lineHeight: 1.65 }}>
                {property.description}
              </p>
            </div>

            {amenitiesList.length > 0 && (
              <div className="stack-tight" style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
                <h3 style={{ margin: 0 }}>Amenities &amp; Features</h3>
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
          </section>

          {/* PROVIDER & VERIFICATION TRUST CARD */}
          <section className="card stack-tight">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <div className="row-actions">
                <span className="mp-trust-icon" aria-hidden="true">
                  <IconShield size={19} />
                </span>
                <div>
                  <h3 style={{ margin: 0 }}>
                    {property.listedByRole === 'broker'
                      ? 'Verified Property Broker'
                      : 'Verified Property Owner'}
                  </h3>
                  <small className="text-muted">
                    Identity &amp; documents verified privately · Contact protected until unlock
                  </small>
                </div>
              </div>
              <span className="badge badge-approved">15-Day Active Verification</span>
            </div>
            <VerificationBadges badges={property.verificationBadges} showEmptyHint />
          </section>

          {property.brochure && (
            <div className="card row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <strong>
                  {property.brochure.mimeType === 'application/pdf'
                    ? 'Property Brochure / Floor Plan (PDF)'
                    : 'Property Brochure / Floor Plan'}
                </strong>
                <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-xs)' }}>
                  {property.brochure.originalName}
                  {property.brochure.moderationStatus &&
                  property.brochure.moderationStatus !== 'approved'
                    ? ` · ${property.brochure.moderationStatus}`
                    : ''}
                </p>
              </div>
              <a
                href={resolveApiUrl(property.brochure.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-brand-outline btn-sm"
              >
                View / Download Brochure ↗
              </a>
            </div>
          )}

          {property.type === 'plot' && (
            <div className="alert alert-info row-between">
              <span>
                Looking for plotted layouts with interactive plot numbers, holds &amp; satellite
                view?
              </span>
              <Link to="/layouts" className="btn btn-outline btn-sm">
                Browse Plot Layouts →
              </Link>
            </div>
          )}

          {/* 3. FREE ENQUIRY & SITE VISIT REQUEST */}
          {!isOwnerView && property.status === PROPERTY_STATUS.LIVE && !property.isDemoFallback && (
            <section className="card stack-tight">
              <div>
                <h2>Have a question? Send a free enquiry or visit request</h2>
                <p className="text-muted" style={{ fontSize: 'var(--text-sm)', margin: 0 }}>
                  Free messages keep both sides&apos; phone numbers private until a paid unlock.
                </p>
              </div>

              {!user ? (
                <div>
                  <Link to="/login" state={{ from: location }} className="btn btn-outline btn-sm">
                    Log in to send a free enquiry or site visit request
                  </Link>
                </div>
              ) : (
                <form onSubmit={submitLead} className="stack-tight" noValidate>
                  <ErrorMessage error={leadServerErr} />
                  {leadSent && <div className="alert alert-success">{leadSent}</div>}

                  <div className="segmented-toggle" role="group" aria-label="Enquiry type">
                    <button
                      type="button"
                      className={`segmented-btn ${leadForm.kind === LEAD_KINDS.ENQUIRY ? 'active' : ''}`}
                      onClick={() => setLeadForm({ ...leadForm, kind: LEAD_KINDS.ENQUIRY })}
                    >
                      Free Question
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn ${leadForm.kind === LEAD_KINDS.SITE_VISIT ? 'active' : ''}`}
                      onClick={() => setLeadForm({ ...leadForm, kind: LEAD_KINDS.SITE_VISIT })}
                    >
                      Request Site Visit
                    </button>
                  </div>

                  {leadForm.kind === LEAD_KINDS.SITE_VISIT && (
                    <div className="form-grid" style={{ marginTop: '0.25rem' }}>
                      <FormField
                        label="Preferred visit date"
                        name="preferredVisitDate"
                        type="date"
                        value={leadForm.preferredVisitDate}
                        onChange={(e) =>
                          setLeadForm({ ...leadForm, preferredVisitDate: e.target.value })
                        }
                        error={leadErrors.preferredVisitDate}
                      />
                      <FormField
                        as="select"
                        label="Preferred time slot"
                        name="preferredVisitSlot"
                        value={leadForm.preferredVisitSlot}
                        onChange={(e) =>
                          setLeadForm({ ...leadForm, preferredVisitSlot: e.target.value })
                        }
                        error={leadErrors.preferredVisitSlot}
                      >
                        {VISIT_SLOTS.map((s) => (
                          <option key={s} value={s}>
                            {s.charAt(0).toUpperCase() + s.slice(1)}
                          </option>
                        ))}
                      </FormField>
                    </div>
                  )}

                  <FormField
                    as="textarea"
                    rows={3}
                    label="Your message"
                    hint="Phone numbers, emails, and external links are blocked in free enquiries."
                    name="message"
                    value={leadForm.message}
                    onChange={(e) => setLeadForm({ ...leadForm, message: e.target.value })}
                    error={leadErrors.message}
                  />
                  <div>
                    <Button type="submit" loading={sendingLead} loadingText="Sending…">
                      {leadForm.kind === LEAD_KINDS.SITE_VISIT
                        ? 'Send Site Visit Request'
                        : 'Send Free Enquiry'}
                    </Button>
                  </div>
                </form>
              )}
            </section>
          )}
        </div>

        <aside className="property-detail-aside stack">
          {/* SUMMARY & KEY FACTS */}
          <section className="card stack-tight">
            <div className="row-actions" style={{ flexWrap: 'wrap' }}>
              <span className="role-tag">
                {property.type} · For {property.listingType}
              </span>
              <span className="role-tag">
                Listed by {property.listedByRole === 'broker' ? 'Broker' : 'Owner'}
              </span>
            </div>

            <h1 style={{ margin: 0, fontSize: 'clamp(1.3rem, 2.2vw, 1.65rem)' }}>
              {property.title}
            </h1>

            <p className="property-location-line" style={{ margin: 0 }}>
              <IconMapPin size={15} />
              <span>
                <strong style={{ color: 'var(--dark)' }}>
                  {property.locality}, {property.city}
                </strong>
                {property.contactProtected && ' · Approximate locality (exact street protected)'}
              </span>
            </p>

            <div
              style={{
                padding: '0.75rem 0.9rem',
                borderRadius: 'var(--radius)',
                background: 'var(--cream-warm)',
                border: '1px solid var(--border)',
              }}
            >
              <p className="price price-lg" style={{ margin: 0 }}>
                {formatPrice(property.price, property.listingType)}
              </p>
              <small className="text-muted" style={{ display: 'block' }}>
                {formatFullInr(property.price, property.listingType)}
                {perSqFt ? ` · ₹${perSqFt.toLocaleString('en-IN')}/sq ft` : ''}
              </small>
              {property.deposit != null && (
                <small className="text-muted" style={{ display: 'block' }}>
                  Deposit: {formatPrice(property.deposit, 'sale')}
                </small>
              )}
            </div>

            <div className="specs-strip">
              <div className="spec-cell">
                <span>Built-up / Plot Size</span>
                <strong>
                  {property.area != null
                    ? `${Number(property.area).toLocaleString('en-IN')} sq ft`
                    : 'Not specified'}
                </strong>
              </div>
              <div className="spec-cell">
                <span>Configuration</span>
                <strong>
                  {property.bedrooms != null ? `${property.bedrooms} BHK` : '—'}
                  {property.bathrooms != null ? ` · ${property.bathrooms} Bath` : ''}
                </strong>
              </div>
              <div className="spec-cell">
                <span>Furnishing</span>
                <strong>
                  {property.furnishing ? property.furnishing.replace(/_/g, ' ') : 'Standard'}
                </strong>
              </div>
              <div className="spec-cell">
                <span>Available From</span>
                <strong>
                  {property.availableFrom
                    ? new Date(property.availableFrom).toLocaleDateString()
                    : 'Immediate'}
                </strong>
              </div>
              {property.facing && (
                <div className="spec-cell">
                  <span>Facing</span>
                  <strong>{property.facing.replace(/_/g, ' ')}</strong>
                </div>
              )}
            </div>

            <VerificationBadges badges={property.verificationBadges} showEmptyHint />
          </section>

          {/* PROTECTED CONTACT / UNLOCK BOX */}
          {property.contactUnlocked ? (
            <section className="card stack-tight unlocked-card">
              <div className="row-between">
                <h2 style={{ margin: 0 }}>Unlocked Location &amp; Contact</h2>
                <span className="badge badge-approved">✓ Paid Unlock Active</span>
              </div>
              <p style={{ margin: 0 }}>
                <strong>Exact Address:</strong> {property.exactAddress}
              </p>
              {property.coordinates && (
                <p className="text-muted" style={{ margin: 0 }}>
                  <strong>GPS Coordinates:</strong> {property.coordinates.lat},{' '}
                  {property.coordinates.lng} ·{' '}
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${property.coordinates.lat}&mlon=${property.coordinates.lng}#map=17/${property.coordinates.lat}/${property.coordinates.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open exact map pin ↗
                  </a>
                </p>
              )}
              {property.sellerContact && (
                <div className="stack-tight">
                  <p style={{ margin: 0 }}>
                    <strong>
                      {property.sellerContact.listedByRole === 'broker' ? 'Broker' : 'Owner'}:
                    </strong>{' '}
                    {property.sellerContact.name} ·{' '}
                    {property.sellerContact.phone && `+91 ${property.sellerContact.phone}`} ·{' '}
                    {property.sellerContact.email}
                  </p>
                  {property.sellerContact.phone && (
                    <div className="row-actions">
                      <a href={`tel:+91${property.sellerContact.phone}`} className="btn btn-sm">
                        Call +91 {property.sellerContact.phone}
                      </a>
                      <a
                        href={`https://wa.me/91${property.sellerContact.phone}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-sm btn-success"
                      >
                        WhatsApp Seller
                      </a>
                    </div>
                  )}
                </div>
              )}
            </section>
          ) : isOwnerView || property.exactAddress || property.ownershipDocs?.length > 0 ? (
            <section className="card stack-tight">
              <h3>Private Seller / Admin Record</h3>
              {property.exactAddress && (
                <p style={{ margin: 0 }}>
                  <strong>Exact Address (hidden from public):</strong> {property.exactAddress}
                </p>
              )}
              {property.coordinates && (
                <p className="text-muted" style={{ margin: 0 }}>
                  Coordinates: {property.coordinates.lat}, {property.coordinates.lng}
                </p>
              )}
              {property.expiresAt && (
                <p className="text-muted" style={{ margin: 0 }}>
                  15-day confirmation valid until: {new Date(property.expiresAt).toLocaleDateString()}
                </p>
              )}
              {property.ownershipDocs?.length > 0 && (
                <div className="stack-tight">
                  <strong>Private Ownership Documents (short-lived signed access):</strong>
                  <div className="row-actions">
                    {property.ownershipDocs.map((doc) => (
                      <Button
                        key={doc.id}
                        variant="outline"
                        size="sm"
                        type="button"
                        onClick={() => openPrivateDoc(doc.id)}
                      >
                        Open {doc.originalName}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          ) : property.unlockEligible && !property.isDemoFallback ? (
            <PaymentCheckoutBox
              purpose={PAYMENT_PURPOSES.CONTACT_UNLOCK}
              targetType={UNLOCK_TARGET_TYPES.PROPERTY}
              targetId={property.id}
              sellerRole={property.listedByRole}
              localityLabel={`${property.locality}, ${property.city}`}
              subtitle={`Public view shows ${property.locality}, ${property.city} only. Pay once to unlock direct contact and exact map location.`}
              onCompleted={(outcome) => {
                if (outcome?.granted) reloadProperty();
              }}
            />
          ) : (
            <div className="card">
              <h3>Location &amp; Contact Protection</h3>
              <p className="text-muted" style={{ margin: 0 }}>
                Paid contact unlock is disabled because this listing is currently not live.
              </p>
            </div>
          )}
        </aside>
      </div>

      {/* 5. REPORT FAKE LISTING */}
      {user && !isOwnerView && (
        <div className="card">
          {reportSent ? (
            <div className="alert alert-success">{reportSent}</div>
          ) : !showReport ? (
            <div className="row-between">
              <span className="text-muted" style={{ fontSize: 'var(--text-sm)' }}>
                Spot wrong details, duplicate photos, or broker posing as owner?
              </span>
              <button type="button" className="link-btn" onClick={() => setShowReport(true)}>
                Report listing
              </button>
            </div>
          ) : (
            <form onSubmit={submitReport} className="stack-tight" noValidate>
              <h3>Report this listing</h3>
              <ErrorMessage error={reportServerErr} />
              <FormField
                as="select"
                label="Issue category"
                name="reason"
                value={reportForm.reason}
                onChange={(e) => setReportForm({ ...reportForm, reason: e.target.value })}
                error={reportErrors.reason}
              >
                {REPORT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r.replace(/_/g, ' ')}
                  </option>
                ))}
              </FormField>
              <FormField
                as="textarea"
                rows={3}
                label="What looks wrong?"
                name="details"
                value={reportForm.details}
                onChange={(e) => setReportForm({ ...reportForm, details: e.target.value })}
                error={reportErrors.details}
              />
              <div className="row-actions">
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => setShowReport(false)}
                >
                  Cancel
                </Button>
                <Button variant="danger" size="sm" type="submit">
                  Submit Report
                </Button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 6. SIMILAR PROPERTIES */}
      {similar.length > 0 && (
        <section className="stack-tight">
          <div className="row-between">
            <h2 style={{ margin: 0 }}>Similar Verified Properties</h2>
            <Link
              to={`/properties?city=${encodeURIComponent(property.city)}&type=${encodeURIComponent(property.type)}`}
              className="link-btn"
            >
              View all →
            </Link>
          </div>
          <div className="grid grid-3">
            {similar.map((item) => (
              <PropertyCard key={item.id} property={item} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
