import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PAYMENT_PURPOSES, PLANS, UNLOCK_TARGET_TYPES } from '@uniihub/shared';
import { useAuth } from '../app/AuthContext.jsx';
import { paymentsApi } from '../lib/coreApi.js';
import { launchCheckoutAndVerify } from '../lib/razorpayCheckout.js';
import Button from './Button.jsx';
import ErrorMessage from './ErrorMessage.jsx';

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
  const [pricingInfo, setPricingInfo] = useState(null);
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
        `Exact building / street address & GPS map coordinates${localityLabel ? ` in ${localityLabel}` : ''}`,
        `Instant automatic unlock — seller consent already recorded (Terms ${pricingInfo.termsVersion})`,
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
    <section className="card stack-tight checkout-box" aria-label="Payment and unlock details">
      <div className="row-between">
        <div>
          <span className="badge badge-sponsored">
            {isUnlock ? 'Direct Unlock' : '30-Day Plan'}
          </span>
          <h2 style={{ marginTop: '0.35rem', marginBottom: 0 }}>
            {title ||
              (isUnlock
                ? `Unlock Direct ${roleWord} Contact & Exact Location`
                : 'Activate UniiHub Premium (30 Days)')}
          </h2>
          {subtitle && (
            <p className="text-muted" style={{ fontSize: 'var(--text-sm)', marginTop: '0.2rem' }}>
              {subtitle}
            </p>
          )}
        </div>
        <div style={{ textAlign: 'right' }}>
          <p className="price price-lg">₹{price.totalInr.toFixed(0)}</p>
          <small className="text-muted">
            {price.gstRatePercent > 0 ? `Incl. ${price.gstRatePercent}% GST` : 'GST 0% · One-time'}
          </small>
        </div>
      </div>

      {/* 1. What the user gets */}
      <div className="card-subtle stack-tight">
        <strong style={{ fontSize: 'var(--text-sm)' }}>What you get immediately after capture:</strong>
        <ul className="unlock-benefits">
          {benefits.map((b) => (
            <li key={b}>
              <span className="unlock-tick" aria-hidden="true">✓</span>
              <span>{b}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* 2. Exact server-computed cost */}
      <div className="pricing-breakdown">
        <div className="row-between">
          <span>Base price</span>
          <strong>₹{price.baseInr.toFixed(2)}</strong>
        </div>
        <div className="row-between text-muted">
          <span>GST ({price.gstRatePercent}%)</span>
          <span>₹{price.gstInr.toFixed(2)}</span>
        </div>
        <div className="row-between pricing-total">
          <strong>Total payable</strong>
          <strong style={{ color: 'var(--primary-strong)' }}>₹{price.totalInr.toFixed(2)}</strong>
        </div>
      </div>

      {/* 3. Always-visible refund terms before payment */}
      <div className="refund-terms-box">
        <strong style={{ color: 'var(--dark)' }}>Refund &amp; Access Terms:</strong>
        <ul>
          {pricingInfo.refundTerms.map((term) => (
            <li key={term}>{term}</li>
          ))}
        </ul>
      </div>

      {isUnlock && user && (
        <label className="consent-box">
          <input
            type="checkbox"
            checked={buyerConsent}
            onChange={(e) => setBuyerConsent(e.target.checked)}
          />
          <span>
            I consent to share my name, verified mobile number, and email with this {roleWord.toLowerCase()}{' '}
            automatically upon captured payment (Terms <code>{pricingInfo.termsVersion}</code>).
          </span>
        </label>
      )}

      <ErrorMessage error={error} />
      {flaggedWarning && <div className="alert alert-error">{flaggedWarning}</div>}
      {resultMsg && <div className="alert alert-success">{resultMsg}</div>}

      {!user ? (
        <Link to="/login" className="btn btn-lg btn-block">
          Log in to Pay ₹{price.totalInr.toFixed(2)} &amp; Unlock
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
            {buttonLabel || `Pay ₹${price.totalInr.toFixed(2)} & Unlock Now`}
          </Button>
          {pricingInfo.providerMode === 'dev_simulator' && (
            <small className="text-muted" style={{ display: 'block', marginTop: '0.35rem' }}>
              Local dev test simulator active (add <code>RAZORPAY_KEY_ID</code> in <code>.env</code>{' '}
              for live Razorpay Test Checkout).
            </small>
          )}
        </div>
      )}
    </section>
  );
}
