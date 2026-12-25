import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PROPERTY_STATUS } from '@uniihub/shared';
import Loader from '../../components/Loader.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import { propertyApi, formatPrice } from '../../modules/property/index.js';

export default function AdminDashboard() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(() => {
    setError(null);
    propertyApi.listPending().then(setItems).catch(setError);
  }, []);

  useEffect(load, [load]);

  const review = async (id, status) => {
    setBusyId(id);
    try {
      await propertyApi.setStatus(id, status);
      setItems((list) => list.filter((p) => p.id !== id));
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <h1>Admin dashboard</h1>
      <p className="text-muted">Listings waiting for approval. Only approved listings are public.</p>

      <ErrorMessage error={error} />
      {!items && !error && <Loader />}
      {items?.length === 0 && <p>No pending listings. 🎉</p>}

      <div className="grid">
        {items?.map((p) => (
          <div key={p.id} className="card review-card">
            <div>
              <h3>
                <Link to={`/properties/${p.id}`}>{p.title}</Link>
              </h3>
              <p className="text-muted">
                {p.type} · {p.listingType} · {p.city} · {formatPrice(p.price, p.listingType)}
              </p>
              <p className="text-muted">By {p.owner?.name || 'Unknown'} ({p.owner?.email})</p>
            </div>
            <div className="review-actions">
              <button
                className="btn btn-sm btn-success"
                disabled={busyId === p.id}
                onClick={() => review(p.id, PROPERTY_STATUS.APPROVED)}
              >
                Approve
              </button>
              <button
                className="btn btn-sm btn-danger"
                disabled={busyId === p.id}
                onClick={() => review(p.id, PROPERTY_STATUS.REJECTED)}
              >
                Reject
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
