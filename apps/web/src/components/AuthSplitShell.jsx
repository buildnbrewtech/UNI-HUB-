import { Link } from 'react-router-dom';
import { UniiHubLogo } from './Icons.jsx';

/**
 * Shared split-screen container for Login, Register, and Forgot Password (matches Panel 2).
 */
export default function AuthSplitShell({
  visualTitle = 'Verified Property.',
  visualAccent = 'Zero Number-Leak Spam.',
  children,
}) {
  return (
    <div className="auth-split-shell">
      <div className="auth-split-form">
        <div>
          <Link to="/" className="brand">
            <UniiHubLogo size={32} subtitle="Verified Property & Plot Maps" />
          </Link>
        </div>
        {children}
      </div>

      <aside className="auth-split-visual" aria-label="UniiHub verification highlights">
        <div className="auth-visual-top">
          <h2>
            {visualTitle}
            <span>{visualAccent}</span>
          </h2>
          <p style={{ color: 'rgba(253, 252, 247, 0.78)', fontSize: 'var(--text-sm)' }}>
            Every seller on UniiHub passes mobile OTP, private KYC &amp; deed checks, and 15-day
            listing reconfirmation across Indian cities.
          </p>

          <ul className="auth-visual-checks">
            <li>
              <span className="badge badge-sponsored">✓</span>
              <span>Locality shown publicly · exact address protected</span>
            </li>
            <li>
              <span className="badge badge-sponsored">✓</span>
              <span>Direct owner &amp; verified broker contact unlock (₹199)</span>
            </li>
            <li>
              <span className="badge badge-sponsored">✓</span>
              <span>Private encrypted storage for Aadhaar, PAN &amp; sale deeds</span>
            </li>
          </ul>
        </div>

        {/* Subtle mountain/architectural silhouette */}
        <svg
          className="auth-visual-hills"
          viewBox="0 0 500 220"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 175 L95 108 L185 152 L290 68 L395 132 L500 84 L500 220 L0 220 Z"
            fill="#A96F24"
            fillOpacity="0.34"
          />
          <path
            d="M0 195 L130 135 L235 176 L355 112 L500 158 L500 220 L0 220 Z"
            fill="#0D0D0C"
            fillOpacity="0.65"
          />
        </svg>

        <blockquote className="auth-quote-card">
          &ldquo;UniiHub verified our Baner deed once in private storage and connected us only with
          serious buyers — not a single spam broker call.&rdquo;
          <strong>— Kulkarni &amp; Deshmukh Families · Pune, Maharashtra</strong>
        </blockquote>
      </aside>
    </div>
  );
}
