import { Link } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext.jsx';

export default function UserDashboard() {
  const { user } = useAuth();
  return (
    <>
      <h1>Welcome, {user.name}</h1>
      <p className="text-muted">This is your dashboard. More features are coming soon.</p>
      <div className="grid grid-3">
        <div className="card">
          <h3>Browse properties</h3>
          <p>See approved listings from verified brokers.</p>
          <Link to="/properties" className="btn btn-sm">
            Browse
          </Link>
        </div>
        <div className="card muted">
          <h3>Saved properties</h3>
          <p>Coming soon.</p>
        </div>
        <div className="card muted">
          <h3>My enquiries</h3>
          <p>Coming soon.</p>
        </div>
      </div>
    </>
  );
}
