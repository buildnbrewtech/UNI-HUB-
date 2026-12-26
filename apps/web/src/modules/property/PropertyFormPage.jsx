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
import Button from '../../components/Button.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import FormField from '../../components/FormField.jsx';
import Loader from '../../components/Loader.jsx';
import StepIndicator from '../../components/StepIndicator.jsx';
import { propertyApi } from './api.js';
import { formatPrice } from './format.js';

const STEPS = ['Basics & Price', 'Location & Description', 'Photos & Documents', 'Consent & Submit'];

const STEP_FIELDS = [
  ['title', 'type', 'listingType', 'price', 'deposit', 'furnishing', 'availableFrom', 'area', 'bedrooms', 'bathrooms', 'facing'],
  ['city', 'locality', 'exactAddress', 'coordinates', 'description'],
  ['photoIds', 'ownershipDocIds'],
  ['consentAccepted'],
];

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

  const [step, setStep] = useState(0);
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

  const jumpToFirstErrorStep = (fieldErrors) => {
    const errKeys = Object.keys(fieldErrors);
    for (let idx = 0; idx < STEP_FIELDS.length; idx += 1) {
      if (STEP_FIELDS[idx].some((f) => errKeys.includes(f))) {
        setStep(idx);
        return;
      }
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
    if (Object.keys(fieldErrors).length) {
      jumpToFirstErrorStep(fieldErrors);
      return;
    }

    setSubmitting(true);
    setServerError(null);
    try {
      if (isEdit) await propertyApi.update(id, payload);
      else await propertyApi.create(payload);
      navigate(sellerBasePathFor(user));
    } catch (err) {
      if (err.details) {
        setErrors(err.details);
        jumpToFirstErrorStep(err.details);
      }
      setServerError(err);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Loader text="Loading property details…" />;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>{isEdit ? 'Edit Property Listing' : 'Add Verified Property'}</h1>
          <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
            Important edits on live listings are re-verified by Admin. Do not place phone numbers,
            emails, or links in public text.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          type="button"
          disabled={submitting || Boolean(uploading)}
          onClick={() => saveListing({ asDraft: true })}
        >
          Save Draft
        </Button>
      </div>

      <StepIndicator steps={STEPS} currentStep={step} onStepSelect={setStep} />
      <ErrorMessage error={serverError} />

      <form
        className="card stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (step < STEPS.length - 1) setStep((s) => s + 1);
          else saveListing({ asDraft: false });
        }}
        noValidate
      >
        {/* STEP 1: BASICS & PRICE */}
        {step === 0 && (
          <div className="form-grid">
            <div className="span-2">
              <FormField
                label="Listing title"
                hint="e.g. East-Facing 2 BHK Corner Flat near Metro"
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
                  {t === 'sale' ? 'Sale' : 'Rent'}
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
              label="Built-up / Plot size (sq ft)"
              name="area"
              type="number"
              min="0"
              value={form.area}
              onChange={onChange}
              error={errors.area}
            />
            <FormField
              label="Bedrooms (BHK)"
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
          </div>
        )}

        {/* STEP 2: LOCATION & DESCRIPTION */}
        {step === 1 && (
          <div className="form-grid">
            <FormField
              label="City (public)"
              name="city"
              placeholder="e.g. Pune"
              value={form.city}
              onChange={onChange}
              error={errors.city}
            />
            <FormField
              label="Locality / Area only (public)"
              hint="Shown before unlock — e.g. Baner, Kharadi"
              name="locality"
              value={form.locality}
              onChange={onChange}
              error={errors.locality}
            />
            <div className="span-2">
              <FormField
                label="Exact building & street address (PRIVATE)"
                hint="Never shown publicly — revealed only after a buyer completes a paid unlock"
                name="exactAddress"
                value={form.exactAddress}
                onChange={onChange}
                error={errors.exactAddress}
              />
            </div>
            <FormField
              label="GPS Latitude (optional — private until unlock)"
              name="lat"
              type="number"
              step="any"
              value={form.lat}
              onChange={onChange}
              error={errors.coordinates}
            />
            <FormField
              label="GPS Longitude (optional — private until unlock)"
              name="lng"
              type="number"
              step="any"
              value={form.lng}
              onChange={onChange}
            />
            <div className="span-2">
              <FormField
                as="textarea"
                rows={5}
                label="Property description"
                hint="Minimum 20 characters. Phone numbers, emails, and external URLs are blocked."
                name="description"
                value={form.description}
                onChange={onChange}
                error={errors.description}
              />
            </div>
          </div>
        )}

        {/* STEP 3: PHOTOS, BROCHURE & PRIVATE DOCS */}
        {step === 2 && (
          <div className="stack">
            <div className="card-subtle stack-tight">
              <label style={{ fontWeight: 700 }}>
                1. Property Photos (JPEG / PNG / WEBP, max 5 MB each)
              </label>
              <small className="text-muted">
                Uploaded to Cloudinary and shown publicly only after Admin approval.
              </small>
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
                        aria-label={`Remove ${p.originalName}`}
                        onClick={() => setPhotos((list) => list.filter((x) => x.id !== p.id))}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="card-subtle stack-tight">
              <label style={{ fontWeight: 700 }}>2. Property Brochure (PDF, max 10 MB)</label>
              <small className="text-muted">Publicly downloadable after Admin review.</small>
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

            <div className="card-subtle stack-tight">
              <label style={{ fontWeight: 700 }}>
                3. Private Ownership Proof Documents (PDF / Image, max 10 MB)
              </label>
              <small className="text-muted">
                Stored in private authenticated storage — accessible only to you and UniiHub Admins
                via short-lived signed links.
              </small>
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

            {uploading && <Loader text={`Uploading ${uploading}…`} />}
          </div>
        )}

        {/* STEP 4: REVIEW, CONSENT & SUBMIT */}
        {step === 3 && (
          <div className="stack">
            <div className="card-subtle stack-tight">
              <h3>Review Summary</h3>
              <p>
                <strong>{form.title || 'Untitled property'}</strong> · {form.type} for{' '}
                {form.listingType}
              </p>
              <p className="price">
                {form.price ? formatPrice(form.price, form.listingType) : 'Price not set'}
              </p>
              <p className="text-muted">
                Public Area: <strong>{form.locality || '—'}, {form.city || '—'}</strong> · Photos:{' '}
                {photos.length} · Private Deeds: {ownershipDocs.length}
              </p>
            </div>

            <div>
              <label className="consent-box">
                <input
                  type="checkbox"
                  name="consentAccepted"
                  checked={form.consentAccepted}
                  onChange={onChange}
                />
                <span>
                  I consent to share my verified contact details and exact property location
                  automatically with buyers who complete a paid unlock on UniiHub (Terms{' '}
                  <code>{CONSENT_TERMS_VERSION}</code>). I understand withdrawing consent later will
                  hide this listing and block new unlocks.
                </span>
              </label>
              {errors.consentAccepted && (
                <small className="field-error" role="alert">
                  {errors.consentAccepted}
                </small>
              )}
            </div>
          </div>
        )}

        <div className="form-actions">
          {step > 0 ? (
            <Button variant="outline" type="button" onClick={() => setStep((s) => s - 1)}>
              ← Previous Step
            </Button>
          ) : (
            <Button variant="outline" type="button" onClick={() => navigate(-1)}>
              Cancel
            </Button>
          )}

          {step < STEPS.length - 1 ? (
            <Button type="submit">Next Step →</Button>
          ) : (
            <Button
              type="submit"
              loading={submitting}
              loadingText="Submitting…"
              disabled={Boolean(uploading)}
            >
              Submit for Admin Approval
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
