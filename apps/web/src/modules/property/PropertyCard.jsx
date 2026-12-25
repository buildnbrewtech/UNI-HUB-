import { Link } from 'react-router-dom';
import { formatPrice } from './format.js';

export default function PropertyCard({ property, compareSelected = false, onToggleCompare }) {
  const image = property.photos?.[0]?.url;
  const badges = property.verificationBadges || {};

  return (
    <div className="card property-card">
      <Link to={`/properties/${property.id}`} className="property-card-link">
        <div className="property-image">
          {image ? <img src={image} alt={property.title} loading="lazy" /> : <span>No photo</span>}
        </div>
        <div className="property-body">
          <div className="property-meta-top row-between">
            <span className="tag">
              {property.type} · for {property.listingType} · by {property.listedByRole}
            </span>
            {property.isSponsored && <span className="badge badge-sponsored">Sponsored</span>}
          </div>
          <h3>{property.title}</h3>
          <p className="text-muted">
            {property.locality ? `${property.locality}, ` : ''}
            {property.city}
          </p>
          <p className="price">{formatPrice(property.price, property.listingType)}</p>
          {property.furnishing && (
            <small className="text-muted">{property.furnishing.replace(/_/g, ' ')}</small>
          )}
          <div className="verify-pills">
            {badges.identity && <span className="badge badge-approved">ID Verified</span>}
            {badges.documents && <span className="badge badge-approved">Docs Verified</span>}
            {badges.siteVisit && <span className="badge badge-approved">Site Visited</span>}
          </div>
        </div>
      </Link>
      {onToggleCompare && (
        <div className="property-card-footer">
          <label className="compare-check">
            <input
              type="checkbox"
              checked={compareSelected}
              onChange={() => onToggleCompare(property.id)}
            />
            Compare
          </label>
        </div>
      )}
    </div>
  );
}
