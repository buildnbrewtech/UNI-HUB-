import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PROPERTY_STATUS } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { sellerBasePathFor } from '../../lib/dashboard.js';
import Loader from '../../components/Loader.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import StatusBadge from './StatusBadge.jsx';
import { formatPrice } from './format.js';
import { propertyApi } from './api.js';

export default function PropertyDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [property, setProperty] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setProperty(null);
    setError(null);
    propertyApi.get(id).then(setProperty).catch(setError);
  }, [id, user]);

  if (error) return <ErrorMessage error={error} />;
  if (!property) return <Loader />;

  const isOwner = user && property.owner?.id === user.id;

  return (
    <article className="property-detail">
      <Link to="/properties" className="back-link">
        ← Back to properties
      </Link>

      {property.status !== PROPERTY_STATUS.APPROVED && (
        <div className="alert alert-info">
          This listing is <StatusBadge status={property.status} /> and is not visible to the public.
        </div>
      )}

      <div className="detail-gallery">
        {property.images?.length ? (
          property.images.map((src) => <img key={src} src={src} alt={property.title} />)
        ) : (
          <div className="property-image">
            <span>No images yet</span>
          </div>
        )}
      </div>

      <div className="page-header">
        <div>
          <h1>{property.title}</h1>
          <p className="text-muted">
            {property.address}, {property.city}
          </p>
        </div>
        <p className="price price-lg">{formatPrice(property.price, property.listingType)}</p>
      </div>

      <ul className="facts">
        <li>
          <strong>Type</strong>
          {property.type}
        </li>
        <li>
          <strong>For</strong>
          {property.listingType}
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
      </ul>

      <h2>Description</h2>
      <p className="description">{property.description}</p>

      <div className="card">
        <h3>Listed by</h3>
        <p>{property.owner?.name}</p>
        {isOwner && (
          <Link to={`${sellerBasePathFor(user)}/properties/${property.id}/edit`} className="btn btn-sm">
            Edit listing
          </Link>
        )}
      </div>
    </article>
  );
}
