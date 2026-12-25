import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  CONSENT_TERMS_VERSION,
  FACING_DIRECTIONS,
  FILE_CATEGORIES,
  FURNISHING_TYPES,
  LISTING_TYPES,
  PROPERTY_TYPES,
  validateProperty,
} from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { filesApi } from '../../lib/coreApi.js';
import { sellerBasePathFor } from '../../lib/dashboard.js';
import FormField from '../../components/FormField.jsx';
import Loader from '../../components/Loader.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import { propertyApi } from './api.js';

const EMPTY = {
  title: '',
  description: '',
  type: PROPERTY_TYPES[0],
  listingType: LISTING_TYPES[0],
  price: '',
  deposit: '',
  furnishing: FURNISHING_TYPES[0],
  availableFrom: '',
  city: '',
  locality: '',
  exactAddress: '',
  lat: '',
  lng: '',
  area: '',
  bedrooms: '',
  bathrooms: '',
  facing: '',
  consentAccepted: false,
};

function toPayload(form, { photos, brochure, ownershipDocs, asDraft, submit }) {
  const num = (v) => (v === '' || v === null || v === undefined ? undefined : Number(v));
  const hasCoords = form.lat !== '' && form.lng !== '';
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    type: form.type,
    listingType: form.listingType,
    price: num(form.price),
    deposit: num(form.deposit),
    furnishing: form.furnishing || undefined,
    availableFrom: form.availableFrom || undefined,
    city: form.city.trim(),
    locality: form.locality.trim(),
    exactAddress: form.exactAddress.trim(),
    ...(hasCoords && { coordinates: { lat: Number(form.lat), lng: Number(form.lng) } }),
    area: num(form.area),
    bedrooms: num(form.bedrooms),
    bathrooms: num(form.bathrooms),
    facing: form.facing || undefined,
    photoIds: photos.map((f) => f.id),
    brochureId: brochure ? brochure.id : null,
    ownershipDocIds: ownershipDocs.map((f) => f.id),
    consentAccepted: Boolean(form.consentAccepted),
    ...(asDraft && { asDraft: true }),
    ...(submit && { submit: true }),
  };
}

export default function PropertyFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { user } = useAuth();

  const [form, setForm] = useState(EMPTY);
  const [photos, setPhotos] = useState([]);
  const [brochure, setBrochure] = useState(null);
  const [ownershipDocs, setOwnershipDocs] = useState([]);
  const [uploading, setUploading] = useState('');
  const [loading, setLoading] = useState(isEdit);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isEdit) {
      setForm(EMPTY);
      return;
    }
    propertyApi
      .get(id)
      .then((p) => {
        setForm({
          title: p.title || '',
          description: p.description || '',
          type: p.type || PROPERTY_TYPES[0],
          listingType: p.listingType || LISTING_TYPES[0],
          price: String(p.price ?? ''),
          deposit: String(p.deposit ?? ''),
          furnishing: p.furnishing || '',
          availableFrom: p.availableFrom ? p.availableFrom.slice(0, 10) : '',
          city: p.city || '',
          locality: p.locality || '',
          exactAddress: p.exactAddress || '',
          lat: p.coordinates?.lat != null ? String(p.coordinates.lat) : '',
          lng: p.coordinates?.lng != null ? String(p.coordinates.lng) : '',
          area: String(p.area ?? ''),
          bedrooms: String(p.bedrooms ?? ''),
          bathrooms: String(p.bathrooms ?? ''),
          facing: p.facing || '',
          consentAccepted: Boolean(p.sellerConsent?.accepted && !p.isHiddenByConsent),
        });
        setPhotos(p.photos || []);
        setBrochure(p.brochure || null);
        setOwnershipDocs(p.ownershipDocs || []);
      })
      .catch(setServerError)
      .finally(() => setLoading(false));
  }, [id, isEdit]);

  const onChange = (e) => {
    const { name, type, checked, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };

  const handleFileUpload = async (e, category) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;

    setUploading(category);
    setServerError(null);
    try {
      for (const file of files) {
        const asset = await filesApi.upload(file, category);
        if (category === FILE_CATEGORIES.PHOTO) {
          setPhotos((prev) => [...prev, asset]);
        } else if (category === FILE_CATEGORIES.BROCHURE) {
          setBrochure(asset);
        } else if (category === FILE_CATEGORIES.OWNERSHIP_DOC) {
          setOwnershipDocs((prev) => [...prev, asset]);
        }
      }
    } catch (err) {
      setServerError(err);
    } finally {
      setUploading('');
    }
  };

  const openPrivateDoc = async (fileId) => {
    try {
      const res = await filesApi.getPrivateLink(fileId);
      window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setServerError(err);
    }
  };

  const saveListing = async ({ asDraft }) => {
    const payload = toPayload(form, {
      photos,
      brochure,
      ownershipDocs,
      asDraft,
      submit: !asDraft,
    });
    const fieldErrors = validateProperty(payload, {
      isDraft: asDraft,
      requireConsent: !asDraft,
    });
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) return;

    setSubmitting(true);
    setServerError(null);
    try {
      if (isEdit) await propertyApi.update(id, payload);
      else await propertyApi.create(payload);
      navigate(sellerBasePathFor(user));
    } catch (err) {
      if (err.details) setErrors(err.details);
      setServerError(err);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Loader />;

  return (
    <div className="stack">
      <div>
        <h1>{isEdit ? 'Edit property' : 'Add property'}</h1>
        <p className="text-muted">
          Important edits on live listings are re-checked by Admin. Do not put phone numbers,
          emails, or links inside the title or description.
        </p>
      </div>
      <ErrorMessage error={serverError} />

      <form
        className="card form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          saveListing({ asDraft: false });
        }}
        noValidate
      >
        <div className="span-2">
          <FormField
            label="Title"
            name="title"
            value={form.title}
            onChange={onChange}
            error={errors.title}
          />
        </div>
        <FormField
          as="select"
          label="Property type"
          name="type"
          value={form.type}
          onChange={onChange}
          error={errors.type}
        >
          {PROPERTY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </FormField>
        <FormField
          as="select"
          label="Listing for"
          name="listingType"
          value={form.listingType}
          onChange={onChange}
          error={errors.listingType}
        >
          {LISTING_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </FormField>
        <FormField
          label={form.listingType === 'rent' ? 'Monthly rent (₹)' : 'Sale price (₹)'}
          name="price"
          type="number"
          min="0"
          value={form.price}
          onChange={onChange}
          error={errors.price}
        />
        <FormField
          label="Security deposit / booking amount (₹, optional)"
          name="deposit"
          type="number"
          min="0"
          value={form.deposit}
          onChange={onChange}
          error={errors.deposit}
        />
        <FormField
          as="select"
          label="Furnishing"
          name="furnishing"
          value={form.furnishing}
          onChange={onChange}
          error={errors.furnishing}
        >
          <option value="">Select furnishing</option>
          {FURNISHING_TYPES.map((f) => (
            <option key={f} value={f}>
              {f.replace(/_/g, ' ')}
            </option>
          ))}
        </FormField>
        <FormField
          label="Available from"
          name="availableFrom"
          type="date"
          value={form.availableFrom}
          onChange={onChange}
          error={errors.availableFrom}
        />
        <FormField
          label="City (public)"
          name="city"
          value={form.city}
          onChange={onChange}
          error={errors.city}
        />
        <FormField
          label="Area / locality only (public — e.g. Baner, Kharadi)"
          name="locality"
          value={form.locality}
          onChange={onChange}
          error={errors.locality}
        />
        <div className="span-2">
          <FormField
            label="Exact building / street address (PRIVATE — hidden from public until paid unlock)"
            name="exactAddress"
            value={form.exactAddress}
            onChange={onChange}
            error={errors.exactAddress}
          />
        </div>
        <FormField
          label="Latitude (optional — private until paid unlock)"
          name="lat"
          type="number"
          step="any"
          value={form.lat}
          onChange={onChange}
          error={errors.coordinates}
        />
        <FormField
          label="Longitude (optional — private until paid unlock)"
          name="lng"
          type="number"
          step="any"
          value={form.lng}
          onChange={onChange}
        />
        <FormField
          label="Area (sq ft)"
          name="area"
          type="number"
          min="0"
          value={form.area}
          onChange={onChange}
          error={errors.area}
        />
        <FormField
          label="Bedrooms"
          name="bedrooms"
          type="number"
          min="0"
          value={form.bedrooms}
          onChange={onChange}
          error={errors.bedrooms}
        />
        <FormField
          label="Bathrooms"
          name="bathrooms"
          type="number"
          min="0"
          value={form.bathrooms}
          onChange={onChange}
          error={errors.bathrooms}
        />
        <FormField
          as="select"
          label="Facing"
          name="facing"
          value={form.facing}
          onChange={onChange}
          error={errors.facing}
        >
          <option value="">Any / not specified</option>
          {FACING_DIRECTIONS.map((d) => (
            <option key={d} value={d}>
              {d.replace(/_/g, ' ')}
            </option>
          ))}
        </FormField>

        <div className="span-2">
          <FormField
            as="textarea"
            rows={5}
            label="Description (no phone numbers, emails, or external links)"
            name="description"
            value={form.description}
            onChange={onChange}
            error={errors.description}
          />
        </div>

        {/* ---------- Uploads ---------- */}
        <div className="span-2 pref-section stack">
          <h3>Photos, Brochure & Private Ownership Documents</h3>

          <div className="field">
            <label>Property Photos (JPEG / PNG / WEBP, max 5 MB each — public after admin approval)</label>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              multiple
              disabled={Boolean(uploading)}
              onChange={(e) => handleFileUpload(e, FILE_CATEGORIES.PHOTO)}
            />
            {photos.length > 0 && (
              <div className="chip-group">
                {photos.map((p) => (
                  <span key={p.id} className="chip">
                    {p.originalName} ({p.moderationStatus || 'pending'})
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => setPhotos((list) => list.filter((x) => x.id !== p.id))}
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="field">
            <label>Property Brochure (PDF, max 10 MB — public after admin approval)</label>
            <input
              type="file"
              accept=".pdf,application/pdf"
              disabled={Boolean(uploading)}
              onChange={(e) => handleFileUpload(e, FILE_CATEGORIES.BROCHURE)}
            />
            {brochure && (
              <div className="chip-group">
                <span className="chip">
                  {brochure.originalName} ({brochure.moderationStatus || 'pending'})
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setBrochure(null)}
                  >
                    ✕
                  </button>
                </span>
              </div>
            )}
          </div>

          <div className="field">
            <label>
              Ownership Proof Documents (PDF / Image, max 10 MB — PRIVATE storage, visible only to you & Admin)
            </label>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              multiple
              disabled={Boolean(uploading)}
              onChange={(e) => handleFileUpload(e, FILE_CATEGORIES.OWNERSHIP_DOC)}
            />
            {ownershipDocs.length > 0 && (
              <div className="chip-group">
                {ownershipDocs.map((d) => (
                  <span key={d.id} className="chip">
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => openPrivateDoc(d.id)}
                    >
                      {d.originalName}
                    </button>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() =>
                        setOwnershipDocs((list) => list.filter((x) => x.id !== d.id))
                      }
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
          {uploading && <small className="text-muted">Uploading {uploading}…</small>}
        </div>

        {/* ---------- One-time Seller Consent ---------- */}
        <div className="span-2 pref-section">
          <label className="consent-box">
            <input
              type="checkbox"
              name="consentAccepted"
              checked={form.consentAccepted}
              onChange={onChange}
            />
            <span>
              I consent to share my contact details and exact property location automatically with
              verified users who complete a paid unlock on UniiHub (Terms{' '}
              <code>{CONSENT_TERMS_VERSION}</code>). I understand withdrawing consent later will
              hide this listing.
            </span>
          </label>
          {errors.consentAccepted && (
            <small className="field-error">{errors.consentAccepted}</small>
          )}
        </div>

        <div className="span-2 form-actions">
          <button type="button" className="btn btn-outline" onClick={() => navigate(-1)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-outline"
            disabled={submitting || Boolean(uploading)}
            onClick={() => saveListing({ asDraft: true })}
          >
            Save as draft
          </button>
          <button className="btn" disabled={submitting || Boolean(uploading)}>
            {submitting ? 'Saving…' : 'Submit for approval'}
          </button>
        </div>
      </form>
    </div>
  );
}
