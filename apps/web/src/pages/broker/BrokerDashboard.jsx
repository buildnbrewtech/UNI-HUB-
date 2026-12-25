import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext.jsx';
import Loader from '../../components/Loader.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import { propertyApi, StatusBadge, formatPrice } from '../../modules/property/index.js';

export default function BrokerDashboard({ roleTitle = 'Broker', basePath = '/dashboard/broker' }) {
  const { user } = useAuth();
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    propertyApi.listMine().then(setItems).catch(setError);
  }, []);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{roleTitle} dashboard</h1>
          <p className="text-muted">Hello {user.name}. New and edited listings need admin approval.</p>
        </div>
        <Link to={`${basePath}/properties/new`} className="btn">
          + Add property
        </Link>
      </div>

      <ErrorMessage error={error} />
      {!items && !error && <Loader />}
      {items?.length === 0 && <p>You have no listings yet.</p>}

      {items?.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Title</th>
                <th>City</th>
                <th>Price</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link to={`/properties/${p.id}`}>{p.title}</Link>
                  </td>
                  <td>{p.city}</td>
                  <td>{formatPrice(p.price, p.listingType)}</td>
                  <td>
                    <StatusBadge status={p.status} />
                  </td>
                  <td>
                    <Link to={`${basePath}/properties/${p.id}/edit`} className="btn btn-sm btn-outline">
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
