import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CONSENT_TERMS_VERSION,
  FILE_CATEGORIES,
  PLANS,
  PLOT_HOLD_REQUEST_STATUS,
  validateLayoutRequest,
} from '@uniihub/shared';
import { filesApi } from '../../../lib/coreApi.js';
import Button from '../../../components/Button.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import ErrorMessage from '../../../components/ErrorMessage.jsx';
import FormField from '../../../components/FormField.jsx';
import Loader from '../../../components/Loader.jsx';
import { plotMapApi } from './api.js';

export default function SellerLayoutSection({ isPremium, layoutUsedAt, onRefreshParent }) {
  const [layouts, setLayouts] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState('');
  const [copiedSlug, setCopiedSlug] = useState('');

  const [form, setForm] = useState({
    title: '',
    description: '',
    city: '',
    locality: '',
    exactAddress: '',
    lat: '',
    lng: '',
    totalAreaSqFt: '',
    estimatedPlots: '12',
    consentAccepted: false,
  });
  const [brochure, setBrochure] = useState(null);
  const [ownershipDocs, setOwnershipDocs] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});

  const loadMine = useCallback(() => {
    setError(null);
    plotMapApi
      .listMine()
      .then((res) => setLayouts(res.layouts || []))
      .catch(setError);
  }, []);

  useEffect(loadMine, [loadMine]);

  const handleUpload = async (e, category) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setUploading(category);
    setError(null);
    try {
      for (const file of files) {
        const asset = await filesApi.upload(file, category);
        if (category === FILE_CATEGORIES.BROCHURE) setBrochure(asset);
        else setOwnershipDocs((prev) => [...prev, asset]);
      }
    } catch (err) {
      setError(err);
    } finally {
      setUploading('');
    }
  };

  const submitRequest = async (e) => {
    e.preventDefault();
    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      city: form.city.trim(),
      locality: form.locality.trim(),
      exactAddress: form.exactAddress.trim(),
      coordinates:
        form.lat !== '' && form.lng !== ''
          ? { lat: Number(form.lat), lng: Number(form.lng) }
          : undefined,
      totalAreaSqFt: form.totalAreaSqFt ? Number(form.totalAreaSqFt) : undefined,
      estimatedPlots: Number(form.estimatedPlots),
      brochureId: brochure ? brochure.id : null,
      ownershipDocIds: ownershipDocs.map((d) => d.id),
      consentAccepted: Boolean(form.consentAccepted),
    };

    const errs = validateLayoutRequest(payload);
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;

    setBusy(true);
    setError(null);
    try {
      await plotMapApi.requestLayout(payload);
      loadMine();
      onRefreshParent?.();
    } catch (err) {
      if (err.details) setFieldErrors(err.details);
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const copyShare = async (slug) => {
    await navigator.clipboard?.writeText(`${window.location.origin}/l/${slug}`);
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(''), 2000);
  };

  const handleHoldAction = async (layoutId, plotId, approve) => {
    setBusy(true);
    setError(null);
    try {
      if (approve) await plotMapApi.placeHold(layoutId, plotId, {});
      else await plotMapApi.releaseHold(layoutId, plotId);
      loadMine();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleWithdrawConsent = async (layoutId) => {
    setBusy(true);
    setError(null);
    try {
      await plotMapApi.withdrawConsent(layoutId);
      loadMine();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <ErrorMessage error={error} />
      {!layouts && !error && <Loader cards={2} text="Loading your plot layouts…" />}

      {/* Existing Seller Layouts */}
      {layouts?.map((l) => {
        const pendingHolds = (l.plots || []).filter(
          (p) => p.hold?.status === PLOT_HOLD_REQUEST_STATUS.REQUESTED,
        );
        return (
          <div key={l.id} className="card stack-tight">
            <div className="row-between">
              <div>
                <div className="row-actions" style={{ marginBottom: '0.25rem' }}>
                  <span className="badge badge-approved">{l.status}</span>
                  <span className="badge badge-sponsored">
                    {l.counts.total} / {PLANS.premium.maxPlotsPerLayout} Plots Drawn
                  </span>
                  {l.isHiddenByConsent && (
                    <span className="badge badge-draft">Hidden (Consent Withdrawn)</span>
                  )}
                </div>
                <h3 style={{ margin: 0 }}>
                  <Link to={`/layouts/${l.id}`}>{l.title}</Link>
                </h3>
                <small className="text-muted">
                  {l.locality}, {l.city} · Exact site: {l.exactAddress}
                </small>
              </div>
              <div className="row-actions">
                <Link to={`/layouts/${l.id}`} className="btn btn-sm btn-outline">
                  Open Map
                </Link>
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => copyShare(l.shareSlug)}
                >
                  {copiedSlug === l.shareSlug ? '✓ Link Copied' : 'Share Link'}
                </Button>
                {l.sellerConsent?.accepted && !l.isHiddenByConsent && (
                  <Button
                    variant="danger"
                    size="sm"
                    type="button"
                    disabled={busy}
                    onClick={() => handleWithdrawConsent(l.id)}
                  >
                    Withdraw Consent
                  </Button>
                )}
              </div>
            </div>

            {l.rejectionReason && (
              <div className="alert alert-error">
                <strong>Admin note:</strong> {l.rejectionReason}
              </div>
            )}

            {pendingHolds.length > 0 && (
              <div className="card-subtle stack-tight">
                <strong>Incoming 24h Plot Hold Requests ({pendingHolds.length})</strong>
                {pendingHolds.map((p) => (
                  <div key={p.id} className="row-between">
                    <span>
                      Plot <strong>{p.plotNumber}</strong> ({p.sizeSqFt} sq ft)
                      {p.hold?.requestNote ? ` — "${p.hold.requestNote}"` : ''}
                    </span>
                    <div className="row-actions">
                      <Button
                        variant="success"
                        size="sm"
                        type="button"
                        disabled={busy}
                        onClick={() => handleHoldAction(l.id, p.id, true)}
                      >
                        Approve 24h Hold
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        type="button"
                        disabled={busy}
                        onClick={() => handleHoldAction(l.id, p.id, false)}
                      >
                        Decline
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {/* Request Form (1 layout max 100 plots once per Premium account) */}
      {layouts && layouts.length === 0 && !layoutUsedAt && (
        <>
          {!isPremium ? (
            <EmptyState
              title="Interactive Plot Map requires Premium"
              description={`Premium includes ${PLANS.premium.maxLifetimeLayouts} plot layout drawn by UniiHub Admin (up to ${PLANS.premium.maxPlotsPerLayout} plots) once per account.`}
            />
          ) : (
            <form className="card stack" onSubmit={submitRequest} noValidate>
              <div>
                <h2>Request Your Plot Map Layout (1-Time Premium Benefit)</h2>
                <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
                  Submit your layout details, private site coordinates, and ownership proof.
                  UniiHub Admin will verify and draw up to {PLANS.premium.maxPlotsPerLayout} plots
                  on the satellite map.
                </p>
              </div>

              <div className="form-grid">
                <div className="span-2">
                  <FormField
                    label="Project / Layout Title"
                    name="title"
                    placeholder="e.g. Sahyadri Greens Phase I Plotted Enclave"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    error={fieldErrors.title}
                  />
                </div>
                <FormField
                  label="City (public)"
                  name="city"
                  placeholder="Pune"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  error={fieldErrors.city}
                />
                <FormField
                  label="Locality / Area (public)"
                  name="locality"
                  placeholder="Bavdhan"
                  value={form.locality}
                  onChange={(e) => setForm({ ...form, locality: e.target.value })}
                  error={fieldErrors.locality}
                />
                <div className="span-2">
                  <FormField
                    label="Exact Site Address (PRIVATE until paid unlock)"
                    name="exactAddress"
                    placeholder="Survey No. 48/2, Paud Road, Bavdhan, Pune 411021"
                    value={form.exactAddress}
                    onChange={(e) => setForm({ ...form, exactAddress: e.target.value })}
                    error={fieldErrors.exactAddress}
                  />
                </div>
                <FormField
                  label="Site Center Latitude (for Admin satellite drawing)"
                  name="lat"
                  type="number"
                  step="any"
                  placeholder="18.5142"
                  value={form.lat}
                  onChange={(e) => setForm({ ...form, lat: e.target.value })}
                  error={fieldErrors.coordinates}
                />
                <FormField
                  label="Site Center Longitude"
                  name="lng"
                  type="number"
                  step="any"
                  placeholder="73.7785"
                  value={form.lng}
                  onChange={(e) => setForm({ ...form, lng: e.target.value })}
                />
                <FormField
                  label={`Estimated Plots (1 to ${PLANS.premium.maxPlotsPerLayout})`}
                  name="estimatedPlots"
                  type="number"
                  min="1"
                  max={PLANS.premium.maxPlotsPerLayout}
                  value={form.estimatedPlots}
                  onChange={(e) => setForm({ ...form, estimatedPlots: e.target.value })}
                  error={fieldErrors.estimatedPlots}
                />
                <FormField
                  label="Total Layout Area (sq ft, optional)"
                  name="totalAreaSqFt"
                  type="number"
                  min="1"
                  value={form.totalAreaSqFt}
                  onChange={(e) => setForm({ ...form, totalAreaSqFt: e.target.value })}
                  error={fieldErrors.totalAreaSqFt}
                />
                <div className="span-2">
                  <FormField
                    as="textarea"
                    rows={3}
                    label="Layout Description"
                    hint="No phone numbers, emails, or external URLs."
                    name="description"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    error={fieldErrors.description}
                  />
                </div>
              </div>

              <div className="form-grid">
                <div className="card-subtle stack-tight">
                  <label style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                    Layout Brochure (PDF, optional)
                  </label>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    disabled={Boolean(uploading)}
                    onChange={(e) => handleUpload(e, FILE_CATEGORIES.BROCHURE)}
                  />
                  {brochure && <small className="text-muted">✓ {brochure.originalName}</small>}
                </div>

                <div className="card-subtle stack-tight">
                  <label style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                    Private Ownership / NA Approval Docs
                  </label>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    multiple
                    disabled={Boolean(uploading)}
                    onChange={(e) => handleUpload(e, FILE_CATEGORIES.OWNERSHIP_DOC)}
                  />
                  {ownershipDocs.length > 0 && (
                    <small className="text-muted">
                      ✓ {ownershipDocs.length} private file(s) attached
                    </small>
                  )}
                </div>
              </div>

              <div>
                <label className="consent-box">
                  <input
                    type="checkbox"
                    checked={form.consentAccepted}
                    onChange={(e) => setForm({ ...form, consentAccepted: e.target.checked })}
                  />
                  <span>
                    I consent to sharing my verified contact details and full satellite plot map
                    automatically with buyers who complete a paid layout unlock (Terms{' '}
                    <code>{CONSENT_TERMS_VERSION}</code>).
                  </span>
                </label>
                {fieldErrors.consentAccepted && (
                  <small className="field-error">{fieldErrors.consentAccepted}</small>
                )}
              </div>

              <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
                <Button type="submit" loading={busy} loadingText="Submitting request…">
                  Submit Layout Request
                </Button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}
