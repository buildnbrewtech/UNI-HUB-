import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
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
import { openPrivateFileUrl, resolveApiUrl } from '../../lib/apiClient.js';
import { filesApi } from '../../lib/coreApi.js';
import { sellerBasePathFor } from '../../lib/dashboard.js';
import Button from '../../components/Button.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import FormField from '../../components/FormField.jsx';
import Loader from '../../components/Loader.jsx';
import StepIndicator from '../../components/StepIndicator.jsx';
import { propertyApi } from './api.js';
import { formatPrice } from './format.js';

const STEPS = [
  'Basic Info',
  'Type & Transaction',
  'Price & Area',
  'Location',
  'Details & Specs',
  'Images & Docs',
  'Review & Submit',
];

const STEP_FIELDS = [
  ['title'],
  ['type', 'listingType'],
  ['price', 'deposit', 'area'],
  ['city', 'locality', 'exactAddress', 'coordinates'],
  ['bedrooms', 'bathrooms', 'facing', 'furnishing', 'availableFrom', 'description'],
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
  const latNum = form.lat !== '' ? Number(form.lat) : NaN;
  const lngNum = form.lng !== '' ? Number(form.lng) : NaN;
  const hasCoords = Number.isFinite(latNum) && Number.isFinite(lngNum);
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
    ...(hasCoords && { coordinates: { lat: latNum, lng: lngNum } }),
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
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submittedResult, setSubmittedResult] = useState(null);

  useEffect(() => {
    if (!isEdit) {
      setForm({
        ...EMPTY,
        ...(user?.preferences?.owner?.providerMode === 'rent' && { listingType: 'rent' }),
      });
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
          consentAccepted: Boolean(p.sellerConsent?.accepted),
        });
        setPhotos(p.photos || []);
        setBrochure(p.brochure || null);
        setOwnershipDocs(p.ownershipDocs || []);
      })
      .catch(setServerError)
      .finally(() => setLoading(false));
  }, [id, isEdit, user]);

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
        if (category === FILE_CATEGORIES.PHOTO) setPhotos((prev) => [...prev, asset]);
        else if (category === FILE_CATEGORIES.BROCHURE) setBrochure(asset);
        else if (category === FILE_CATEGORIES.OWNERSHIP_DOC) {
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
      await openPrivateFileUrl(res.url);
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

  const validateCurrentStep = () => {
    const payload = toPayload(form, { photos, brochure, ownershipDocs, asDraft: false, submit: true });
    const allErrs = validateProperty(payload, { isDraft: false, requireConsent: step === 6 });
    const stepKeys = STEP_FIELDS[step] || [];
    const currentErrs = {};
    for (const k of stepKeys) {
      if (allErrs[k]) currentErrs[k] = allErrs[k];
    }
    setErrors(currentErrs);
    return Object.keys(currentErrs).length === 0;
  };

  const saveListing = async ({ asDraft }) => {
    setConfirmOpen(false);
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
      const saved = isEdit
        ? await propertyApi.update(id, payload)
        : await propertyApi.create(payload);
      if (asDraft) {
        navigate(`${sellerBasePathFor(user)}/properties`);
      } else {
        setSubmittedResult(saved);
      }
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

  const basePath = sellerBasePathFor(user);

  if (submittedResult) {
    return (
      <div className="card stack" style={{ maxWidth: '680px', margin: '1rem auto' }}>
        <span className="badge badge-approved" style={{ alignSelf: 'flex-start' }}>
          Submitted for Verification
        </span>
        <h1 style={{ margin: 0 }}>Your property has been submitted!</h1>
        <p style={{ margin: 0 }}>
          Your property has been submitted successfully and is waiting for admin verification.
        </p>
        <div className="card-subtle stack-tight">
          <strong>What happens next?</strong>
          <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.25rem' }}>
            <li>UniiHub Admin verifies your listing details, photos, and ownership documents.</li>
            <li>You receive a notification as soon as it is approved (or if edits are needed).</li>
            <li>Approved listings appear publicly in the Marketplace with protected contacts.</li>
          </ul>
        </div>
        <div className="row-actions" style={{ flexWrap: 'wrap' }}>
          <Link to={`${basePath}/properties`} className="btn">
            View My Properties
          </Link>
          <Link to={basePath} className="btn btn-outline">
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>{isEdit ? 'Edit Property Listing' : 'Add Verified Property'}</h1>
          <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
            Step {step + 1} of {STEPS.length} — Important edits on live listings are re-verified by
            Admin. Keep public text free of phone numbers or external links.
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
          if (!validateCurrentStep()) return;
          if (step < STEPS.length - 1) setStep((s) => s + 1);
          else setConfirmOpen(true);
        }}
        noValidate
      >
        {/* STEP 1: BASIC INFORMATION */}
        {step === 0 && (
          <div className="stack">
            <h3 style={{ margin: 0 }}>1. Basic Information</h3>
            <FormField
              label="Listing Title *"
              hint="Clear, descriptive headline (4–140 characters). E.g. East-Facing 2 BHK Corner Flat near Metro"
              name="title"
              value={form.title}
              onChange={onChange}
              error={errors.title}
            />
          </div>
        )}

        {/* STEP 2: PROPERTY TYPE & TRANSACTION */}
        {step === 1 && (
          <div className="stack">
            <h3 style={{ margin: 0 }}>2. Property Type &amp; Transaction</h3>
            <div className="form-grid">
              <FormField
                as="select"
                label="Property Type *"
                name="type"
                value={form.type}
                onChange={onChange}
                error={errors.type}
              >
                {PROPERTY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </FormField>
              <FormField
                as="select"
                label="Transaction Type *"
                name="listingType"
                value={form.listingType}
                onChange={onChange}
                error={errors.listingType}
              >
                {LISTING_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t === 'sale' ? 'For Sale' : 'For Rent / Lease'}
                  </option>
                ))}
              </FormField>
            </div>
          </div>
        )}

        {/* STEP 3: PRICE & AREA */}
        {step === 2 && (
          <div className="stack">
            <h3 style={{ margin: 0 }}>3. Price &amp; Area</h3>
            <div className="form-grid">
              <FormField
                label={form.listingType === 'rent' ? 'Monthly Rent (₹) *' : 'Sale Price (₹) *'}
                name="price"
                type="number"
                min="1"
                value={form.price}
                onChange={onChange}
                error={errors.price}
              />
              <FormField
                label="Security Deposit / Booking Amount (₹, optional)"
                name="deposit"
                type="number"
                min="0"
                value={form.deposit}
                onChange={onChange}
                error={errors.deposit}
              />
              <FormField
                label="Built-up / Plot Area (sq ft) *"
                name="area"
                type="number"
                min="1"
                value={form.area}
                onChange={onChange}
                error={errors.area}
              />
            </div>
          </div>
        )}

        {/* STEP 4: LOCATION */}
        {step === 3 && (
          <div className="stack">
            <h3 style={{ margin: 0 }}>4. Location &amp; Address Protection</h3>
            <div className="form-grid">
              <FormField
                label="City (Public) *"
                name="city"
                placeholder="e.g. Nagpur, Pune"
                value={form.city}
                onChange={onChange}
                error={errors.city}
              />
              <FormField
                label="Locality / Area Only (Public) *"
                hint="Shown publicly before unlock — e.g. Wardha Road, Baner"
                name="locality"
                value={form.locality}
                onChange={onChange}
                error={errors.locality}
              />
              <div className="span-2">
                <FormField
                  label="Exact Building & Street Address (Protected) *"
                  hint="Kept private on UniiHub — revealed only after a buyer completes a paid unlock"
                  name="exactAddress"
                  value={form.exactAddress}
                  onChange={onChange}
                  error={errors.exactAddress}
                />
              </div>
              <FormField
                label="GPS Latitude (Optional — Protected)"
                name="lat"
                type="number"
                step="any"
                value={form.lat}
                onChange={onChange}
                error={errors.coordinates}
              />
              <FormField
                label="GPS Longitude (Optional — Protected)"
                name="lng"
                type="number"
                step="any"
                value={form.lng}
                onChange={onChange}
              />
            </div>
          </div>
        )}

        {/* STEP 5: PROPERTY DETAILS & SPECIFICATIONS */}
        {step === 4 && (
          <div className="stack">
            <h3 style={{ margin: 0 }}>5. Property Details &amp; Specifications</h3>
            <div className="form-grid">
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
                <option value="">Any / Not Specified</option>
                {FACING_DIRECTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d.replace(/_/g, ' ')}
                  </option>
                ))}
              </FormField>
              <FormField
                as="select"
                label="Furnishing"
                name="furnishing"
                value={form.furnishing}
                onChange={onChange}
                error={errors.furnishing}
              >
                <option value="">Select Furnishing</option>
                {FURNISHING_TYPES.map((f) => (
                  <option key={f} value={f}>
                    {f.replace(/_/g, ' ')}
                  </option>
                ))}
              </FormField>
              <FormField
                label="Available From"
                name="availableFrom"
                type="date"
                value={form.availableFrom}
                onChange={onChange}
                error={errors.availableFrom}
              />
              <div className="span-2">
                <FormField
                  as="textarea"
                  rows={5}
                  label="Property Description & Amenities *"
                  hint="Minimum 20 characters. Highlight amenities, parking, water supply, and nearby landmarks. Do not include phone numbers or emails."
                  name="description"
                  value={form.description}
                  onChange={onChange}
                  error={errors.description}
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 6: IMAGES & DOCUMENTS */}
        {step === 5 && (
          <div className="stack">
            <h3 style={{ margin: 0 }}>6. Images &amp; Verification Documents</h3>
            <div className="card-subtle stack-tight">
              <label style={{ fontWeight: 700 }}>
                1. Property Photos (JPG / PNG / WEBP · Max 5 MB each)
              </label>
              <small className="text-muted">
                Uploaded to Cloudinary and displayed publicly only after Admin approval.
              </small>
              <input
                type="file"
                accept=".jpg,.jpeg,.jfif,.png,.webp,image/jpeg,image/png,image/webp"
                multiple
                disabled={Boolean(uploading)}
                onChange={(e) => handleFileUpload(e, FILE_CATEGORIES.PHOTO)}
              />
              {photos.length > 0 && (
                <div className="grid grid-3" style={{ marginTop: '0.5rem' }}>
                  {photos.map((p) => (
                    <div key={p.id} className="card stack-tight" style={{ padding: '0.5rem' }}>
                      {p.url && (
                        <img
                          src={resolveApiUrl(p.url)}
                          alt={p.originalName}
                          style={{
                            width: '100%',
                            height: '110px',
                            objectFit: 'cover',
                            borderRadius: '8px',
                          }}
                        />
                      )}
                      <div className="row-between">
                        <small style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {p.originalName}
                        </small>
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => setPhotos((list) => list.filter((x) => x.id !== p.id))}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card-subtle stack-tight">
              <label style={{ fontWeight: 700 }}>
                2. Property Brochure / Floor Plan (PDF or Image · Max 10 MB)
              </label>
              <small className="text-muted">Optional floor plan or brochure PDF/image.</small>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.jfif,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                disabled={Boolean(uploading)}
                onChange={(e) => handleFileUpload(e, FILE_CATEGORIES.BROCHURE)}
              />
              {brochure && (
                <div className="chip-group">
                  <span className="chip">
                    {brochure.url ? (
                      <a
                        href={resolveApiUrl(brochure.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {brochure.originalName} ↗
                      </a>
                    ) : (
                      brochure.originalName
                    )}{' '}
                    <button type="button" className="link-btn" onClick={() => setBrochure(null)}>
                      ✕
                    </button>
                  </span>
                </div>
              )}
            </div>

            <div className="card-subtle stack-tight">
              <label style={{ fontWeight: 700 }}>
                3. Private Ownership / Authorisation Proof (PDF / Image · Max 10 MB)
              </label>
              <small className="text-muted">
                Stored in encrypted private storage — accessible only to you and UniiHub Admins via
                short-lived signed links.
              </small>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.jfif,.png,.webp"
                multiple
                disabled={Boolean(uploading)}
                onChange={(e) => handleFileUpload(e, FILE_CATEGORIES.OWNERSHIP_DOC)}
              />
              {ownershipDocs.length > 0 && (
                <div className="chip-group">
                  {ownershipDocs.map((d) => (
                    <span key={d.id} className="chip">
                      <button type="button" className="link-btn" onClick={() => openPrivateDoc(d.id)}>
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

            {uploading && <Loader text={`Uploading ${uploading.replace(/_/g, ' ')}…`} />}
          </div>
        )}

        {/* STEP 7: REVIEW & SUBMIT */}
        {step === 6 && (
          <div className="stack">
            <h3 style={{ margin: 0 }}>7. Review &amp; Submit for Verification</h3>
            <div className="card-subtle stack-tight">
              <div className="row-between">
                <strong>{form.title || 'Untitled Property'}</strong>
                <span className="badge badge-pending">
                  {form.type} · {form.listingType === 'rent' ? 'For Rent' : 'For Sale'}
                </span>
              </div>
              <p className="price" style={{ margin: 0 }}>
                {form.price ? formatPrice(form.price, form.listingType) : 'Price not set'}
              </p>
              <p className="text-muted" style={{ margin: 0 }}>
                Public Location: <strong>{form.locality || '—'}, {form.city || '—'}</strong> · Area:{' '}
                <strong>{form.area || '—'} sq ft</strong> · Photos: <strong>{photos.length}</strong>{' '}
                · Private Ownership Docs: <strong>{ownershipDocs.length}</strong>
              </p>
            </div>

            <div className="info-callout">
              <span className="info-callout-dot" aria-hidden="true">i</span>
              <span>
                Listings are never auto-published. After submission, UniiHub Admin verifies your
                details and documents before making the property live in the Marketplace.
              </span>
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
                  <code>{CONSENT_TERMS_VERSION}</code>).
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
              ← Back
            </Button>
          ) : (
            <Button variant="outline" type="button" onClick={() => navigate(-1)}>
              Cancel
            </Button>
          )}

          {step < STEPS.length - 1 ? (
            <Button type="submit">Continue →</Button>
          ) : (
            <Button
              type="submit"
              loading={submitting}
              loadingText="Submitting…"
              disabled={Boolean(uploading)}
            >
              Review &amp; Submit Listing
            </Button>
          )}
        </div>
      </form>

      <ConfirmDialog
        open={confirmOpen}
        title="Submit Property for Admin Verification?"
        message="Your property will enter Pending Review. UniiHub Admin will verify the details and documents before publishing it to the Marketplace."
        confirmLabel="Confirm & Submit"
        variant="primary"
        busy={submitting}
        onConfirm={() => saveListing({ asDraft: false })}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
