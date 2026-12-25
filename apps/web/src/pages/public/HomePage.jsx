import { Link } from 'react-router-dom';

export default function HomePage() {
  return (
    <>
      <section className="hero">
        <h1>Find verified providers, all in one place</h1>
        <p>
          UniiHub connects you with verified brokers and service providers. Start with property –
          more sectors are coming soon.
        </p>
        <div className="hero-actions">
          <Link to="/properties" className="btn">
            Browse properties
          </Link>
          <Link to="/register" className="btn btn-outline">
            Join as a broker
          </Link>
        </div>
      </section>

      <section className="grid grid-3">
        <div className="card">
          <h3>Property</h3>
          <p>Buy or rent homes, plots and commercial spaces from verified brokers.</p>
        </div>
        <div className="card muted">
          <h3>Events</h3>
          <p>Coming soon.</p>
        </div>
        <div className="card muted">
          <h3>Supply</h3>
          <p>Coming soon.</p>
        </div>
      </section>
    </>
  );
}
