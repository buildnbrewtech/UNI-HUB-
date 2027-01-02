import { Link } from 'react-router-dom';
import { IconMapPin, IconShield } from '../../components/Icons.jsx';
import { resolveApiUrl } from '../../lib/apiClient.js';
import { formatPrice } from './format.js';

const CATEGORY_FALLBACKS = {
  apartment: '/images/apartment.jpg',
  villa: '/images/villa.jpg',
  house: '/images/house-1.jpg',
  commercial: '/images/commercial.jpg',
  plot: '/images/plot.jpg',
};

const TYPE_LABELS = {
  apartment: 'Apartment',
  villa: 'Villa',
  house: 'House',
  commercial: 'Commercial',
  plot: 'Plot / Land',
};

function deriveHighlights(property) {
  if (Array.isArray(property.highlights) && property.highlights.length > 0) {
    return property.highlights.slice(0, 2);
  }
  const list = [];
  if (property.facing) list.push(`${property.facing.replace(/_/g, ' ')} facing`);
  if (property.furnishing) list.push(property.furnishing.replace(/_/g, ' '));
  if (Array.isArray(property.amenities) && property.amenities[0]) list.push(property.amenities[0]);
  return list.slice(0, 2);
}

/**
 * Computes independent, truthful verification label strictly from actual passed verification checks.
 * Sponsored / Featured / Premium subscription status NEVER implies Verified.
 */
function resolveVerificationSummary(badges = {}) {
  const adminChecks = [
    badges.identity && 'ID',
    badges.documents && 'Docs',
    badges.siteVisit && 'Site',
  ].filter(Boolean);

  if (adminChecks.length >= 2) {
    return { verified: true, label: `Verified (${adminChecks.join(' · ')})` };
  }
  if (adminChecks.length === 1) {
    return { verified: true, label: `${adminChecks[0]} Verified` };
  }
  if (badges.mobile) {
    return { verified: false, label: 'Mobile Verified · KYC Pending' };
  }
  return { verified: false, label: 'Verification Pending' };
}

export default function PropertyCard({
  property,
  layout = 'grid',
  compareSelected = false,
  onToggleCompare,
}) {
  const photos = property.photos || [];
  const fallbackImg = CATEGORY_FALLBACKS[property.type] || '/images/apartment.jpg';
  const image = resolveApiUrl(photos[0]?.url) || fallbackImg;
  const sellerLabel = property.listedByRole === 'broker' ? 'Broker' : 'Owner';
  const typeLabel = TYPE_LABELS[property.type] || property.type;
  const txLabel = property.listingType === 'rent' ? 'Rent' : 'Buy';
  const detailPath = `/properties/${property.id}`;

  const isSponsored = Boolean(property.isSponsored);
  const isFeatured = Boolean(!isSponsored && property.isFeatured);
  const verif = resolveVerificationSummary(property.verificationBadges);

  const perSqFt =
    property.listingType === 'sale' && property.area > 0 && property.price > 0
      ? Math.round(property.price / property.area)
      : null;

  const highlights = deriveHighlights(property);

  const cardTierClass = isSponsored
    ? 'is-sponsored'
    : isFeatured
      ? 'is-featured'
      : '';

  return (
    <article
      className={`card property-card ${cardTierClass} ${layout === 'list' ? 'is-list' : ''}`
        .trim()
        .replace(/\s+/g, ' ')}
    >
      <Link to={detailPath} className="property-card-link">
        <div className="property-image">
          <img
            src={image}
            alt={property.title}
            loading="lazy"
            decoding="async"
            onError={(e) => {
              if (!e.currentTarget.dataset.fallbackApplied) {
                e.currentTarget.dataset.fallbackApplied = '1';
                e.currentTarget.src = fallbackImg;
              }
            }}
          />

          <div className="card-ribbon-top">
            {isSponsored && (
              <span className="promo-pill promo-pill-sponsored" title="Active paid sponsored placement">
                ★ Sponsored
              </span>
            )}
            {isFeatured && (
              <span className="promo-pill promo-pill-featured" title="Active featured promotion">
                Featured
              </span>
            )}
            {property.isDemoFallback && <span className="promo-pill promo-pill-dev">Dev</span>}
          </div>

          <span className="card-media-count">
            {txLabel}
            {photos.length > 1 ? ` · ${photos.length} Photos` : ''}
          </span>
        </div>

        <div className="property-body">
          <div className="property-price-row">
            <div className="property-price-group">
              <p className="price">{formatPrice(property.price, property.listingType)}</p>
              {perSqFt && (
                <small className="property-sqft-rate">
                  ₹{perSqFt.toLocaleString('en-IN')}/sq.ft
                </small>
              )}
            </div>
            <span className="role-tag">{sellerLabel}</span>
          </div>

          <h3 className="property-title">{property.title}</h3>

          <p className="property-location-line">
            <IconMapPin size={13} />
            <span>
              {property.locality ? `${property.locality}, ` : ''}
              {property.city}
            </span>
          </p>

          <div className="property-spec-pills">
            {property.bedrooms != null && property.bedrooms > 0 && (
              <span className="spec-pill">{property.bedrooms} BHK</span>
            )}
            <span className="spec-pill">{typeLabel}</span>
            {property.area != null && property.area > 0 && (
              <span className="spec-pill">
                {Number(property.area).toLocaleString('en-IN')} sq.ft
              </span>
            )}
          </div>

          {highlights.length > 0 && (
            <div className="property-highlights-row">
              {highlights.map((h) => (
                <span key={h} className="highlight-chip">
                  {h}
                </span>
              ))}
            </div>
          )}

          <div className="property-card-cta-row">
            <span
              className={`verif-status-chip ${verif.verified ? 'is-verified' : 'is-unverified'}`}
            >
              {verif.verified && <IconShield size={12} />}
              <span>{verif.label}</span>
            </span>
            <span className="property-view-cta">Details →</span>
          </div>
        </div>
      </Link>

      {onToggleCompare && (
        <div className="property-card-footer">
          <span className="tag">{isSponsored ? 'Promoted Placement' : 'Area-Protected'}</span>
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
