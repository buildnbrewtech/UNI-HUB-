import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PROPERTY_TYPES, LISTING_TYPES, validateProperty } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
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
  city: '',
  address: '',
  area: '',
  bedrooms: '',
  imagesText: '',
};

// Converts form state to the API payload.
function toPayload(form) {
  const num = (v) => (v === '' ? undefined : Number(v));
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    type: form.type,
    listingType: form.listingType,
    price: num(form.price),
    city: form.city.trim(),
    address: form.address.trim(),
    area: num(form.area),
    bedrooms: num(form.bedrooms),
    images: form.imagesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

export default function PropertyFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { user } = useAuth();

  const [form, setForm] = useState(EMPTY);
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
      .then((p) =>
        setForm({
          ...EMPTY,
          ...p,
          price: String(p.price ?? ''),
          area: String(p.area ?? ''),
          bedrooms: String(p.bedrooms ?? ''),
          imagesText: (p.images || []).join('\n'),
        }),
      )
      .catch(setServerError)
      .finally(() => setLoading(false));
  }, [id, isEdit]);

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const onSubmit = async (e) => {
    e.preventDefault();
    const payload = toPayload(form);
    const fieldErrors = validateProperty(payload);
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
    <>
      <h1>{isEdit ? 'Edit property' : 'Add property'}</h1>
      <p className="text-muted">
        {isEdit
          ? 'Saving changes sends the listing back for admin approval.'
          : 'Your listing will be public after an admin approves it.'}
      </p>
      <ErrorMessage error={serverError} />

      <form className="card form-grid" onSubmit={onSubmit} noValidate>
        <FormField label="Title" name="title" value={form.title} onChange={onChange} error={errors.title} />
        <FormField as="select" label="Property type" name="type" value={form.type} onChange={onChange} error={errors.type}>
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
          label={form.listingType === 'rent' ? 'Rent per month (₹)' : 'Price (₹)'}
          name="price"
          type="number"
          min="0"
          value={form.price}
          onChange={onChange}
          error={errors.price}
        />
        <FormField label="City" name="city" value={form.city} onChange={onChange} error={errors.city} />
        <FormField label="Address" name="address" value={form.address} onChange={onChange} error={errors.address} />
        <FormField label="Area (sq ft)" name="area" type="number" min="0" value={form.area} onChange={onChange} error={errors.area} />
        <FormField label="Bedrooms" name="bedrooms" type="number" min="0" value={form.bedrooms} onChange={onChange} error={errors.bedrooms} />
        <div className="span-2">
          <FormField
            as="textarea"
            rows={5}
            label="Description"
            name="description"
            value={form.description}
            onChange={onChange}
            error={errors.description}
          />
        </div>
        <div className="span-2">
          <FormField
            as="textarea"
            rows={3}
            label="Image URLs (one per line – uploads coming soon)"
            name="imagesText"
            value={form.imagesText}
            onChange={onChange}
            error={errors.images}
          />
        </div>
        <div className="span-2 form-actions">
          <button type="button" className="btn btn-outline" onClick={() => navigate(-1)}>
            Cancel
          </button>
          <button className="btn" disabled={submitting}>
            {submitting ? 'Saving…' : isEdit ? 'Save changes' : 'Submit for approval'}
          </button>
        </div>
      </form>
    </>
  );
}
