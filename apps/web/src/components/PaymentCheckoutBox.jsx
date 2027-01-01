import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { PAYMENT_PURPOSES, PLANS, UNLOCK_TARGET_TYPES } from '@uniihub/shared';
import { useAuth } from '../app/AuthContext.jsx';
import { paymentsApi } from '../lib/coreApi.js';
import { launchCheckoutAndVerify } from '../lib/razorpayCheckout.js';
import Button from './Button.jsx';
import ErrorMessage from './ErrorMessage.jsx';

const PAYMENT_METHODS = [
  { id: 'card', code: 'CARD', name: 'Card', sub: 'Visa, Mastercard, RuPay' },
  { id: 'upi', code: 'UPI', name: 'UPI', sub: 'GPay, PhonePe, Paytm, BHIM' },
  { id: 'netbanking', code: 'BANK', name: 'Net Banking', sub: 'All major Indian banks' },
  { id: 'wallet', code: 'WLT', name: 'Wallet', sub: 'Paytm, Amazon Pay' },
];

export default function PaymentCheckoutBox({
  purpose,
  targetType = UNLOCK_TARGET_TYPES.PROPERTY,
  targetId = '',
  sellerRole = 'owner',
  localityLabel = '',
  buttonLabel,
  title,
  subtitle,
  onCompleted,
}) {
  const { user } = useAuth();
  const location = useLocation();
  const [pricingInfo, setPricingInfo] = useState(null);
  const [selectedMethod, setSelectedMethod] = useState('upi');
  const [buyerConsent, setBuyerConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [resultMsg, setResultMsg] = useState('');
  const [flaggedWarning, setFlaggedWarning] = useState('');

  useEffect(() => {
    paymentsApi.getPricing().then(setPricingInfo).catch(setError);
  }, []);

  if (!pricingInfo) return null;

  const isUnlock = purpose === PAYMENT_PURPOSES.CONTACT_UNLOCK;
  const price = isUnlock ? pricingInfo.contactUnlock : pricingInfo.premiumPlan;
  const roleWord = sellerRole === 'broker' ? 'Broker' : 'Owner';

  const benefits = isUnlock
    ? [
        `Verified ${roleWord} phone number & direct WhatsApp link (mutual reveal on capture)`,
        `Exact building / street address & GPS coordinates${localityLabel ? ` in ${localityLabel}` : ''}`,
        `Instant automatic unlock — seller consent recorded (Terms ${pricingInfo.termsVersion})`,
      ]
    : [
        `Up to ${PLANS.premium.maxActiveListings} active listings (vs ${PLANS.free.maxActiveListings} on Free)`,
        `"Sponsored" priority badge & top placement in search and matches`,
        `Full listing Analytics, CRM access & ${PLANS.premium.maxLifetimeLayouts} Plot Layout request (max ${PLANS.premium.maxPlotsPerLayout} plots, once/account)`,
      ];

  const handlePay = async () => {
    if (isUnlock && !buyerConsent) {
      setError('Please tick the contact-sharing consent box before proceeding to payment.');
      return;
    }

    setBusy(true);
    setError(null);
    setResultMsg('');
    setFlaggedWarning('');

    try {
      const orderResp = await paymentsApi.createOrder({
        purpose,
        ...(isUnlock && {
          targetType,
          targetId,
          buyerConsent: true,
        }),
      });

      const outcome = await launchCheckoutAndVerify({
        orderResponse: orderResp,
        user,
        description: isUnlock
          ? 'Property Contact & Exact Location Unlock'
          : 'UniiHub Premium Plan (30 Days)',
      });

      if (outcome.refundFlagged) {
        setFlaggedWarning(
          outcome.reason ||
            'Listing became unavailable during payment. Contacts remained locked and a 100% refund has been flagged.',
        );
      } else {
        setResultMsg(
          isUnlock
            ? 'Payment captured! Seller contact details and exact location are now unlocked.'
            : outcome.wasEarlyRenewal
              ? 'Payment captured! 30 days have been added to your Premium expiry.'
              : 'Payment captured! Your 30-day Premium plan is now active.',
        );
      }
      onCompleted?.(outcome);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rzp-checkout-card" aria-label="Payment and unlock details">
      <div className="row-between">
        <div>
          <span className="badge badge-sponsored">
            {isUnlock ? 'Direct Contact & Map Unlock' : '30-Day Seller Upgrade'}
          </span>
          <h2 style={{ marginTop: '0.35rem', marginBottom: '0.15rem' }}>
            {title ||
              (isUnlock
                ? `Complete Your Unlock — Direct ${roleWord} & Exact Address`
                : 'Complete Your Payment — UniiHub Premium')}
          </h2>
          <p className="text-muted" style={{ fontSize: 'var(--text-sm)', margin: 0 }}>
            {subtitle || 'Secure and signature-verified checkout powered by Razorpay.'}
          </p>
        </div>
      </div>

      <div className="rzp-checkout-grid">
        {/* LEFT COLUMN: ORDER SUMMARY, BENEFITS & REFUND TERMS */}
        <div className="rzp-summary-pane">
          <div className="pricing-breakdown">
            <strong style={{ fontSize: 'var(--text-sm)', marginBottom: '0.2rem' }}>
              Order Summary
            </strong>
            <div className="row-between">
              <span className="text-muted">
                {isUnlock ? `${roleWord} Contact & Exact Location` : 'Premium Plan (30 Days)'}
              </span>
              <strong>₹{price.baseInr.toFixed(2)}</strong>
            </div>
            <div className="row-between text-muted">
              <span>GST ({price.gstRatePercent}%)</span>
              <span>₹{price.gstInr.toFixed(2)}</span>
            </div>
            <div className="row-between pricing-total">
              <strong>Total</strong>
              <strong style={{ color: 'var(--primary-strong)', fontSize: '1.15rem' }}>
                ₹{price.totalInr.toFixed(2)}
                {!isUnlock && ' / 30 days'}
              </strong>
            </div>
          </div>

          <div className="card-subtle stack-tight">
            <strong style={{ fontSize: 'var(--text-xs)', textTransform: 'uppercase' }}>
              What You Get on Capture
            </strong>
            <ul className="unlock-benefits">
              {benefits.map((b) => (
                <li key={b}>
                  <span className="unlock-tick" aria-hidden="true">
                    ✓
                  </span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rzp-trust-checks">
            <span>
              <span className="rzp-trust-dot" aria-hidden="true">
                ✓
              </span>
              HMAC Verified
            </span>
            <span>
              <span className="rzp-trust-dot" aria-hidden="true">
                ✓
              </span>
              SSL Encrypted
            </span>
            <span>
              <span className="rzp-trust-dot" aria-hidden="true">
                ✓
              </span>
              Instant Activation
            </span>
          </div>

          <div className="refund-terms-box">
            <strong style={{ color: 'var(--dark)' }}>Refund &amp; Access Terms:</strong>
            <ul>
              {pricingInfo.refundTerms.map((term) => (
                <li key={term}>{term}</li>
              ))}
            </ul>
          </div>
        </div>

        {/* RIGHT COLUMN: RAZORPAY PAYMENT METHODS & PAY CTA */}
        <div className="rzp-methods-pane">
          <div className="stack-tight">
            <div className="rzp-brand-bar">
              <span className="rzp-wordmark">◆ Razorpay</span>
              <span className="badge badge-pending">
                {pricingInfo.providerMode === 'dev_simulator'
                  ? 'Test payment (Dev Simulator)'
                  : 'Razorpay Test Mode'}
              </span>
            </div>

            <div className="rzp-method-list" role="radiogroup" aria-label="Preferred payment method">
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={selectedMethod === m.id}
                  className={`rzp-method-row ${selectedMethod === m.id ? 'selected' : ''}`}
                  onClick={() => setSelectedMethod(m.id)}
                >
                  <span className="rzp-method-left">
                    <span className="rzp-method-badge">{m.code}</span>
                    <span>
                      <strong>{m.name}</strong>
                      <small>{m.sub}</small>
                    </span>
                  </span>
                  <span className="text-muted" aria-hidden="true">
                    ›
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="stack-tight">
            {isUnlock && user && (
              <label className="consent-box">
                <input
                  type="checkbox"
                  checked={buyerConsent}
                  onChange={(e) => setBuyerConsent(e.target.checked)}
                />
                <span>
                  I consent to share my verified contact details with this {roleWord.toLowerCase()}{' '}
                  upon captured payment (Terms <code>{pricingInfo.termsVersion}</code>).
                </span>
              </label>
            )}

            <ErrorMessage error={error} />
            {flaggedWarning && <div className="alert alert-error">{flaggedWarning}</div>}
            {resultMsg && <div className="alert alert-success">{resultMsg}</div>}

            {!user ? (
              <Link to="/login" state={{ from: location }} className="btn btn-lg btn-block">
                Sign In to Pay ₹{price.totalInr.toFixed(0)}
              </Link>
            ) : (
              <div>
                <Button
                  size="lg"
                  block
                  type="button"
                  loading={busy}
                  loadingText="Verifying payment…"
                  onClick={handlePay}
                >
                  {buttonLabel ||
                    (pricingInfo.providerMode === 'dev_simulator'
                      ? `Pay ₹${price.totalInr.toFixed(0)} (Test payment)`
                      : `Pay ₹${price.totalInr.toFixed(0)}`)}
                </Button>
                {pricingInfo.providerMode === 'dev_simulator' && (
                  <small className="text-muted" style={{ display: 'block', marginTop: '0.35rem' }}>
                    <strong>Test payment</strong> mode active (dev simulator). No real money is
                    charged.
                  </small>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
