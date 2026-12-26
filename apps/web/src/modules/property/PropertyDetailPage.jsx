import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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
import { filesApi } from '../../lib/coreApi.js';
import { sellerBasePathFor } from '../../lib/dashboard.js';
import Button from '../../components/Button.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import FormField from '../../components/FormField.jsx';
import Loader from '../../components/Loader.jsx';
import PaymentCheckoutBox from '../../components/PaymentCheckoutBox.jsx';
import VerificationBadges from '../../components/VerificationBadges.jsx';
import StatusBadge from './StatusBadge.jsx';
import { formatFullInr, formatPrice } from './format.js';
import { propertyApi } from './api.js';

export default function PropertyDetailPage() {
  const { id, slug } = useParams();
  const { user } = useAuth();
  const [property, setProperty] = useState(null);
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
    const req = slug ? propertyApi.getByShareSlug(slug) : propertyApi.get(id);
    req.then(setProperty).catch(setError);
  };

  useEffect(() => {
    setProperty(null);
    setActivePhotoIdx(0);
    setError(null);
    const req = slug ? propertyApi.getByShareSlug(slug) : propertyApi.get(id);
    req.then(setProperty).catch(setError);
  }, [id, slug, user]);

  useEffect(() => {
    if (!user || !property?.id) return;
    propertyApi
      .listShortlist()
      .then((list) => setShortlisted(list.some((p) => p.id === property.id)))
      .catch(() => {});
  }, [user, property?.id]);

  if (error) return <ErrorMessage error={error} />;
  if (!property) return <Loader cards={2} text="Loading property details…" />;

  const isOwnerView = Boolean(property.isOwnerView);
  const photos = property.photos || [];
  const activePhoto = photos[activePhotoIdx] || photos[0] || null;
  const shareUrl = `${window.location.origin}/s/${property.shareSlug}`;
  const perSqFt =
    property.listingType === 'sale' && property.area > 0
      ? Math.round(property.price / property.area)
      : null;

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
      window.open(link.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      alert(err.message);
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
      <div className="row-between">
        <Link to="/properties" className="back-link">
          ← Back to verified listings
        </Link>
        <div className="row-actions">
          <Button variant="outline" size="sm" type="button" onClick={copyShareLink}>
            {copied ? '✓ Link copied' : 'Share link'}
          </Button>
          {user && !isOwnerView && property.status === PROPERTY_STATUS.LIVE && (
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

      {/* 1. PHOTOS + SUMMARY CARD */}
      <section className="gallery-stage">
        <div className="gallery-hero">
          {activePhoto ? (
            <img
              src={activePhoto.url}
              alt={`${property.title} — photo ${activePhotoIdx + 1}`}
              decoding="async"
            />
          ) : (
            <div className="property-image" style={{ height: '100%' }}>
              <span>No approved photos uploaded yet</span>
            </div>
          )}
          <div className="card-ribbon-top">
            {property.isSponsored && <span className="badge badge-sponsored">Sponsored</span>}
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
                <img src={ph.url} alt="" loading="lazy" decoding="async" />
              </button>
            ))}
          </div>
        )}

        <div className="stack-tight" style={{ padding: 'var(--sp-5)' }}>
          <div className="page-header">
            <div>
              <div className="row-actions" style={{ marginBottom: '0.35rem' }}>
                <span className="role-tag">
                  {property.type} · For {property.listingType}
                </span>
                <span className="role-tag">
                  Listed by {property.listedByRole === 'broker' ? 'Broker' : 'Owner'}
                </span>
              </div>
              <h1>{property.title}</h1>
              <p className="text-muted" style={{ margin: 0 }}>
                Area: <strong style={{ color: 'var(--dark)' }}>{property.locality}, {property.city}</strong>
                {property.contactProtected && ' (Exact building address protected)'}
              </p>
            </div>

            <div style={{ textAlign: 'right' }}>
              <p className="price price-lg">{formatPrice(property.price, property.listingType)}</p>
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
          </div>

          {/* Key Specs Strip */}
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
        </div>
      </section>

      {property.brochure && (
        <div className="card row-between">
          <div>
            <strong>Reviewed Property Brochure (PDF)</strong>
            <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-xs)' }}>
              {property.brochure.originalName}
            </p>
          </div>
          <a
            href={property.brochure.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-brand-outline btn-sm"
          >
            Download PDF Brochure ↗
          </a>
        </div>
      )}

      {/* 2. UNLOCK BOX / UNLOCKED CONTACT CARD / OWNER PRIVATE VIEW */}
      {property.contactUnlocked ? (
        <section className="card stack-tight unlocked-card">
          <div className="row-between">
            <h2>Unlocked Exact Location &amp; Seller Contact</h2>
            <span className="badge badge-approved">✓ Paid Unlock Active</span>
          </div>
          <p>
            <strong>Exact Address:</strong> {property.exactAddress}
          </p>
          {property.coordinates && (
            <p className="text-muted">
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
              <p>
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
      ) : property.exactAddress ? (
        <section className="card stack-tight">
          <h3>Private Seller / Admin Record</h3>
          <p>
            <strong>Exact Address (hidden from public):</strong> {property.exactAddress}
          </p>
          {property.coordinates && (
            <p className="text-muted">
              Coordinates: {property.coordinates.lat}, {property.coordinates.lng}
            </p>
          )}
          {property.expiresAt && (
            <p className="text-muted">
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
      ) : property.unlockEligible ? (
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

      {/* 3. DESCRIPTION */}
      <section className="card stack-tight">
        <h2>About this property</h2>
        <p className="description">{property.description}</p>
      </section>

      {/* 4. FREE ENQUIRY & SITE VISIT REQUEST */}
      {!isOwnerView && property.status === PROPERTY_STATUS.LIVE && (
        <section className="card stack-tight">
          <div>
            <h2>Have a question? Send a free enquiry or visit request</h2>
            <p className="text-muted" style={{ fontSize: 'var(--text-sm)', margin: 0 }}>
              Free messages keep both sides&apos; phone numbers private until a paid unlock.
            </p>
          </div>

          {!user ? (
            <div>
              <Link to="/login" className="btn btn-outline btn-sm">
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
    </article>
  );
}
