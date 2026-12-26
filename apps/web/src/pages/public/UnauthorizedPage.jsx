import { Link } from 'react-router-dom';
import EmptyState from '../../components/EmptyState.jsx';

export default function UnauthorizedPage() {
  return (
    <EmptyState
      title="Access restricted"
      description="Your account role does not have permission to open this dashboard or page."
      action={
        <Link to="/" className="btn">
          Return to UniiHub Home
        </Link>
      }
    />
  );
}
