import { Link } from 'react-router-dom';
import VerificationBadges from '../../components/VerificationBadges.jsx';
import { formatPrice } from './format.js';

function PropertyPhotoPlaceholder({ type }) {
  return (
    <svg
      viewBox="0 0 400 250"
      width="100%"
      height="100%"
      aria-hidden="true"
      style={{ display: 'block' }}
    >
      <rect width="400" height="250" fill="#EFECE2" />
      {type === 'plot' ? (
        <>
          <path
            d="M42 56 L358 56 L332 204 L62 204 Z"
            fill="#EBF0E8"
            stroke="#53644D"
            strokeWidth="2.5"
          />
          <line x1="150" y1="56" x2="144" y2="204" stroke="#53644D" strokeDasharray="5 4" />
          <line x1="255" y1="56" x2="248" y2="204" stroke="#53644D" strokeDasharray="5 4" />
          <line x1="52" y1="130" x2="345" y2="130" stroke="#FDFCF7" strokeWidth="7" />
        </>
      ) : (
        <>
          <rect x="0" y="205" width="400" height="45" fill="#DFD9C8" />
          <rect
            x="78"
            y="54"
            width="150"
            height="151"
            rx="4"
            fill="#FDFCF7"
            stroke="#C9BFA9"
            strokeWidth="2"
          />
          <rect x="96" y="74" width="48" height="32" rx="2" fill="#E3DAC8" />
          <rect
            x="160"
            y="74"
            width="50"
            height="32"
            rx="2"
            fill="#F0DAB8"
            stroke="#A96F24"
            strokeWidth="1"
          />
          <rect x="96" y="122" width="48" height="32" rx="2" fill="#E3DAC8" />
          <rect x="160" y="122" width="50" height="32" rx="2" fill="#E3DAC8" />
          <rect
            x="228"
            y="96"
            width="96"
            height="109"
            rx="4"
            fill="#FAF7EE"
            stroke="#C9BFA9"
            strokeWidth="2"
          />
          <rect x="246" y="116" width="60" height="36" rx="2" fill="#E3DAC8" />
        </>
      )}
    </svg>
  );
}

export default function PropertyCard({ property, compareSelected = false, onToggleCompare }) {
  const photos = property.photos || [];
  const image = photos[0]?.url;
  const sellerLabel = property.listedByRole === 'broker' ? 'Broker' : 'Owner';

  const sizeParts = [
    property.area != null ? `${Number(property.area).toLocaleString('en-IN')} sq ft` : 'Size N/A',
    property.bedrooms != null ? `${property.bedrooms} BHK` : null,
    property.furnishing ? property.furnishing.replace(/_/g, ' ') : null,
  ].filter(Boolean);

  const mediaNotes = [
    photos.length > 0 ? `${photos.length} Photo${photos.length > 1 ? 's' : ''}` : null,
    property.brochure ? 'PDF Brochure' : null,
  ].filter(Boolean);

  return (
    <article className="card property-card">
      <Link to={`/properties/${property.id}`} className="property-card-link">
        <div className="property-image">
          {image ? (
            <img src={image} alt={property.title} loading="lazy" decoding="async" />
          ) : (
            <PropertyPhotoPlaceholder type={property.type} />
          )}

          <div className="card-ribbon-top">
            {property.isSponsored && <span className="badge badge-sponsored">Sponsored</span>}
          </div>

          {mediaNotes.length > 0 && (
            <span className="card-media-count">{mediaNotes.join(' · ')}</span>
          )}
        </div>

        <div className="property-body">
          <div className="row-between">
            <p className="price">{formatPrice(property.price, property.listingType)}</p>
            <span className="role-tag">{sellerLabel}</span>
          </div>

          <h3 className="property-title">{property.title}</h3>

          <p className="property-submeta">
            <strong>
              {property.locality ? `${property.locality}, ` : ''}
              {property.city}
            </strong>{' '}
            · {property.type} for {property.listingType}
          </p>

          <p className="property-submeta">{sizeParts.join(' · ')}</p>

          <VerificationBadges
            badges={property.verificationBadges}
            compact
            showEmptyHint
          />
        </div>
      </Link>

      {onToggleCompare && (
        <div className="property-card-footer">
          <span className="tag">Area-verified</span>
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
    </article>
  );
}
