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
import FormField from '../../components/FormField.jsx';
import Loader from '../../components/Loader.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import PaymentCheckoutBox from '../../components/PaymentCheckoutBox.jsx';
import StatusBadge from './StatusBadge.jsx';
import { formatPrice } from './format.js';
import { propertyApi } from './api.js';

export default function PropertyDetailPage() {
  const { id, slug } = useParams();
  const { user } = useAuth();
  const [property, setProperty] = useState(null);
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
  if (!property) return <Loader />;

  const isOwnerView = Boolean(property.isOwnerView);
  const badges = property.verificationBadges || {};
  const shareUrl = `${window.location.origin}/s/${property.shareSlug}`;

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
      setReportSent('Thank you. Our admin team will investigate this listing.');
      setShowReport(false);
    } catch (err) {
      setReportServerErr(err);
    }
  };

  return (
    <article className="property-detail stack">
      <div className="page-header">
        <Link to="/properties" className="back-link">
          ← Back to properties
        </Link>
        <div className="row-actions">
          <button type="button" className="btn btn-sm btn-outline" onClick={copyShareLink}>
            {copied ? 'Link copied!' : 'Copy share link'}
          </button>
          {user && !isOwnerView && property.status === PROPERTY_STATUS.LIVE && (
            <button type="button" className="btn btn-sm btn-outline" onClick={toggleShortlist}>
              {shortlisted ? '★ Shortlisted' : '☆ Shortlist'}
            </button>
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
          Status: <StatusBadge status={property.status} /> — visible only to you and UniiHub admins.
          {property.rejectionReason && (
            <div>
              <strong>Admin feedback:</strong> {property.rejectionReason}
            </div>
          )}
        </div>
      )}

      <div className="detail-gallery">
        {property.photos?.length ? (
          property.photos.map((photo) => (
            <div key={photo.id} className="gallery-item">
              <img src={photo.url} alt={property.title} />
              {photo.moderationStatus && photo.moderationStatus !== 'approved' && (
                <small className="badge badge-pending">{photo.moderationStatus}</small>
              )}
            </div>
          ))
        ) : (
          <div className="property-image">
            <span>No approved photos yet</span>
          </div>
        )}
      </div>

      <div className="page-header">
        <div>
          <h1>
            {property.title}{' '}
            {property.isSponsored && <span className="badge badge-sponsored">Sponsored</span>}
          </h1>
          <p className="text-muted">
            Area: {property.locality}, {property.city} · Listed by verified {property.listedByRole}
          </p>
          <div className="verify-pills">
            {badges.mobile && <span className="badge badge-approved">Mobile Verified</span>}
            {badges.identity && <span className="badge badge-approved">Identity Verified</span>}
            {badges.documents && <span className="badge badge-approved">Ownership Docs Verified</span>}
            {badges.siteVisit && <span className="badge badge-approved">Site Visit Verified</span>}
          </div>
        </div>
        <div>
          <p className="price price-lg">{formatPrice(property.price, property.listingType)}</p>
          {property.deposit != null && (
            <small className="text-muted">
              Security deposit: {formatPrice(property.deposit, 'sale')}
            </small>
          )}
        </div>
      </div>

      <ul className="facts">
        <li>
          <strong>Type</strong>
          {property.type}
        </li>
        <li>
          <strong>Listing For</strong>
          {property.listingType}
        </li>
        {property.furnishing && (
          <li>
            <strong>Furnishing</strong>
            {property.furnishing.replace(/_/g, ' ')}
          </li>
        )}
        <li>
          <strong>Available From</strong>
          {property.availableFrom
            ? new Date(property.availableFrom).toLocaleDateString()
            : 'Immediate'}
        </li>
        {property.area != null && (
          <li>
            <strong>Area</strong>
            {property.area} sq ft
          </li>
        )}
        {property.bedrooms != null && (
          <li>
            <strong>Bedrooms</strong>
            {property.bedrooms}
          </li>
        )}
        {property.bathrooms != null && (
          <li>
            <strong>Bathrooms</strong>
            {property.bathrooms}
          </li>
        )}
        {property.facing && (
          <li>
            <strong>Facing</strong>
            {property.facing.replace(/_/g, ' ')}
          </li>
        )}
      </ul>

      {property.brochure && (
        <div className="card row-between">
          <div>
            <strong>Property Brochure</strong>
            <p className="text-muted">{property.brochure.originalName}</p>
          </div>
          <a
            href={property.brochure.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-sm btn-outline"
          >
            View / Download PDF
          </a>
        </div>
      )}

      <div className="card">
        <h2>Description</h2>
        <p className="description">{property.description}</p>
      </div>

      {property.contactUnlocked ? (
        <div className="card stack-tight unlocked-card">
          <div className="row-between">
            <h3>Unlocked Exact Location & Seller Contact</h3>
            <span className="badge badge-approved">Paid Unlock Active</span>
          </div>
          <p>
            <strong>Exact Address:</strong> {property.exactAddress}
          </p>
          {property.coordinates && (
            <p className="text-muted">
              <strong>Coordinates:</strong> {property.coordinates.lat}, {property.coordinates.lng}{' '}
              ·{' '}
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
                <strong>Seller ({property.sellerContact.listedByRole}):</strong>{' '}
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
        </div>
      ) : property.exactAddress ? (
        <div className="card">
          <h3>Private Seller / Admin Details</h3>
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
            <div>
              <strong>Private Ownership Documents:</strong>
              <div className="row-actions" style={{ marginTop: '0.5rem' }}>
                {property.ownershipDocs.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={() => openPrivateDoc(doc.id)}
                  >
                    Open {doc.originalName} (short-lived link)
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : property.unlockEligible ? (
        <PaymentCheckoutBox
          purpose={PAYMENT_PURPOSES.CONTACT_UNLOCK}
          targetType={UNLOCK_TARGET_TYPES.PROPERTY}
          targetId={property.id}
          subtitle={`Public view shows area only (${property.locality}, ${property.city}). Unlock exact street address, map coordinates, and mutual direct contact details.`}
          onCompleted={(outcome) => {
            if (outcome?.granted) reloadProperty();
          }}
        />
      ) : (
        <div className="card">
          <h3>Location & Contact Protection</h3>
          <p className="text-muted">
            Contact unlock is unavailable because this listing is currently not live.
          </p>
        </div>
      )}

      {!isOwnerView && property.status === PROPERTY_STATUS.LIVE && (
        <div className="card stack">
          <h2>Send free enquiry or request a site visit</h2>
          {!user ? (
            <p>
              <Link to="/login">Log in</Link> to send a free enquiry, request a site visit, or
              shortlist this property.
            </p>
          ) : (
            <form onSubmit={submitLead} className="stack" noValidate>
              <ErrorMessage error={leadServerErr} />
              {leadSent && <div className="alert alert-success">{leadSent}</div>}
              <div className="role-options">
                <label
                  className={`role-option ${leadForm.kind === LEAD_KINDS.ENQUIRY ? 'active' : ''}`}
                >
                  <input
                    type="radio"
                    name="kind"
                    checked={leadForm.kind === LEAD_KINDS.ENQUIRY}
                    onChange={() => setLeadForm({ ...leadForm, kind: LEAD_KINDS.ENQUIRY })}
                  />
                  Free enquiry
                </label>
                <label
                  className={`role-option ${leadForm.kind === LEAD_KINDS.SITE_VISIT ? 'active' : ''}`}
                >
                  <input
                    type="radio"
                    name="kind"
                    checked={leadForm.kind === LEAD_KINDS.SITE_VISIT}
                    onChange={() => setLeadForm({ ...leadForm, kind: LEAD_KINDS.SITE_VISIT })}
                  />
                  Request site visit
                </label>
              </div>

              {leadForm.kind === LEAD_KINDS.SITE_VISIT && (
                <div className="form-grid">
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
                        {s}
                      </option>
                    ))}
                  </FormField>
                </div>
              )}

              <FormField
                as="textarea"
                rows={3}
                label="Message (do not include phone numbers, emails, or external links)"
                name="message"
                value={leadForm.message}
                onChange={(e) => setLeadForm({ ...leadForm, message: e.target.value })}
                error={leadErrors.message}
              />
              <div>
                <button className="btn" disabled={sendingLead}>
                  {sendingLead ? 'Sending…' : 'Send to seller'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {user && !isOwnerView && (
        <div className="card">
          {reportSent ? (
            <div className="alert alert-success">{reportSent}</div>
          ) : !showReport ? (
            <button
              type="button"
              className="link-btn"
              onClick={() => setShowReport(true)}
            >
              Report a fake or inaccurate listing
            </button>
          ) : (
            <form onSubmit={submitReport} className="stack" noValidate>
              <h3>Report listing</h3>
              <ErrorMessage error={reportServerErr} />
              <FormField
                as="select"
                label="Reason"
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
                label="Details"
                name="details"
                value={reportForm.details}
                onChange={(e) => setReportForm({ ...reportForm, details: e.target.value })}
                error={reportErrors.details}
              />
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() => setShowReport(false)}
                >
                  Cancel
                </button>
                <button className="btn btn-sm btn-danger">Submit report</button>
              </div>
            </form>
          )}
        </div>
      )}
    </article>
  );
}
