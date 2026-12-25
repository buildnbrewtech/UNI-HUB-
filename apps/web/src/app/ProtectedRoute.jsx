import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import Loader from '../components/Loader.jsx';

/**
 * Protects nested routes.
 * <ProtectedRoute roles={['broker']} />  -> must be logged in AND have one of the roles.
 * Note: the backend always re-checks permissions; this only controls what the UI shows.
 */
export default function ProtectedRoute({ roles }) {
  const { user, loading, hasRole } = useAuth();
  const location = useLocation();

  if (loading) return <Loader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles?.length && !hasRole(...roles)) return <Navigate to="/unauthorized" replace />;

  return <Outlet />;
}
