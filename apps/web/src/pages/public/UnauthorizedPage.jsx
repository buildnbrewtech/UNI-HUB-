import { Link } from 'react-router-dom';

export default function UnauthorizedPage() {
  return (
    <div className="center-box">
      <h1>Access denied</h1>
      <p>Your account does not have permission to view this page.</p>
      <Link to="/" className="btn">
        Go home
      </Link>
    </div>
  );
}
