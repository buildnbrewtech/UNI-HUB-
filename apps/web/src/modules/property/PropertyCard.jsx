import { Link } from 'react-router-dom';
import { formatPrice } from './format.js';

export default function PropertyCard({ property }) {
  const image = property.images?.[0];
  return (
    <Link to={`/properties/${property.id}`} className="card property-card">
      <div className="property-image">
        {image ? <img src={image} alt={property.title} loading="lazy" /> : <span>No image</span>}
      </div>
      <div className="property-body">
        <span className="tag">
          {property.type} · for {property.listingType}
        </span>
        <h3>{property.title}</h3>
        <p className="text-muted">{property.city}</p>
        <p className="price">{formatPrice(property.price, property.listingType)}</p>
      </div>
    </Link>
  );
}
