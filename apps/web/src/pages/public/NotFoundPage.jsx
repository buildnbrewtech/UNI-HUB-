import { Link } from 'react-router-dom';
import EmptyState from '../../components/EmptyState.jsx';

export default function NotFoundPage() {
  return (
    <EmptyState
      title="Page not found"
      description="The listing or page you are looking for may have moved or does not exist."
      action={
        <Link to="/" className="btn">
          Browse verified homes
        </Link>
      }
    />
  );
}
