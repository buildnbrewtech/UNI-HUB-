import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PAYMENT_PURPOSES, UNLOCK_TARGET_TYPES } from '@uniihub/shared';
import { useAuth } from '../app/AuthContext.jsx';
import { paymentsApi } from '../lib/coreApi.js';
import { launchCheckoutAndVerify } from '../lib/razorpayCheckout.js';
import ErrorMessage from './ErrorMessage.jsx';

export default function PaymentCheckoutBox({
  purpose,
  targetType = UNLOCK_TARGET_TYPES.PROPERTY,
  targetId = '',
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

  const handlePay = async () => {
    if (isUnlock && !buyerConsent) {
      setError('Please accept contact-sharing consent before proceeding to payment.');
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
            'Listing became unavailable during payment. Contacts were not revealed and a full refund has been flagged.',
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
    <div className="card stack-tight checkout-box">
      <div>
        <h3>
          {title ||
            (isUnlock
              ? 'Unlock Direct Seller Contact & Exact Location'
              : 'Upgrade to UniiHub Premium (30 Days)')}
        </h3>
        {subtitle && <p className="text-muted">{subtitle}</p>}
      </div>

      <div className="pricing-breakdown">
        <div className="row-between">
          <span>Base amount</span>
          <strong>₹{price.baseInr.toFixed(2)}</strong>
        </div>
        <div className="row-between text-muted">
          <span>GST ({price.gstRatePercent}%)</span>
          <span>₹{price.gstInr.toFixed(2)}</span>
        </div>
        <div className="row-between pricing-total">
          <strong>Total payable</strong>
          <strong>₹{price.totalInr.toFixed(2)}</strong>
        </div>
      </div>

      <details className="refund-terms">
        <summary>Price, access & refund terms (read before paying)</summary>
        <ul>
          {pricingInfo.refundTerms.map((term) => (
            <li key={term}>{term}</li>
          ))}
        </ul>
      </details>

      {isUnlock && user && (
        <label className="consent-box">
          <input
            type="checkbox"
            checked={buyerConsent}
            onChange={(e) => setBuyerConsent(e.target.checked)}
          />
          <span>
            I consent to share my name, verified mobile number, and email with the property seller
            automatically once payment is captured (Terms <code>{pricingInfo.termsVersion}</code>).
          </span>
        </label>
      )}

      <ErrorMessage error={error} />
      {flaggedWarning && <div className="alert alert-error">{flaggedWarning}</div>}
      {resultMsg && <div className="alert alert-success">{resultMsg}</div>}

      {!user ? (
        <Link to="/login" className="btn btn-sm">
          Log in to unlock (₹{price.totalInr.toFixed(2)})
        </Link>
      ) : (
        <div>
          <button type="button" className="btn" disabled={busy} onClick={handlePay}>
            {busy
              ? 'Processing payment…'
              : buttonLabel || `Pay ₹${price.totalInr.toFixed(2)} via Razorpay`}
          </button>
          {pricingInfo.providerMode === 'dev_simulator' && (
            <small className="text-muted" style={{ display: 'block', marginTop: '0.35rem' }}>
              Dev test simulator active (set <code>RAZORPAY_KEY_ID</code> in <code>.env</code> for
              live Razorpay Test Checkout).
            </small>
          )}
        </div>
      )}
    </div>
  );
}
