import { useEffect, useState } from 'react';
import { normalizePhone } from '@uniihub/shared';
import { useAuth } from '../app/AuthContext.jsx';
import Button from './Button.jsx';
import FormField from './FormField.jsx';
import ErrorMessage from './ErrorMessage.jsx';

/**
 * Reusable mobile OTP verification box with +91 Indian prefix pill.
 */
export default function OtpVerifyBox({
  purpose,
  phone,
  email = '',
  onPhoneChange,
  verifiedPhone,
  onVerified,
  onResetVerification,
  phoneError,
  label = 'Mobile Number',
}) {
  const { sendOtp, verifyOtp } = useAuth();
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devOtp, setDevOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const isVerified = Boolean(verifiedPhone && normalizePhone(phone) === verifiedPhone);

  const handleSend = async () => {
    const clean = normalizePhone(phone);
    if (!clean) {
      setError('Enter a valid 10-digit Indian mobile number');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const cleanEmail = String(email || '').trim();
      const res = await sendOtp({
        phone: clean,
        purpose,
        ...(cleanEmail ? { email: cleanEmail } : {}),
      });
      onPhoneChange(clean);
      setOtpSent(true);
      setOtp('');
      setDevOtp(res.devOtp || '');
      setCooldown(30);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async () => {
    const clean = normalizePhone(phone);
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Enter the 6-digit OTP');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await verifyOtp({ phone: clean, purpose, otp: otp.trim() });
      setDevOtp('');
      onVerified({ phone: res.phone, verificationToken: res.verificationToken });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleChangeNumber = () => {
    setOtpSent(false);
    setOtp('');
    setDevOtp('');
    setError(null);
    onResetVerification?.();
  };

  if (isVerified) {
    return (
      <div className="field">
        <label>{label}</label>
        <div className="otp-verified-row">
          <span className="badge badge-approved">✓ Verified: +91 {verifiedPhone}</span>
          <Button type="button" variant="outline" size="sm" onClick={handleChangeNumber}>
            Change
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="otp-box">
      <div className="otp-row">
        <div className="field">
          <label htmlFor={`otp-phone-${purpose}`}>{label}</label>
          <div className={`phone-input-group ${phoneError ? 'has-error' : ''}`}>
            <span className="phone-prefix">+91</span>
            <input
              id={`otp-phone-${purpose}`}
              name="phone"
              type="tel"
              inputMode="numeric"
              placeholder="98765 43210"
              value={phone}
              disabled={otpSent && busy}
              onChange={(e) => {
                onPhoneChange(e.target.value);
                if (otpSent) setOtpSent(false);
              }}
            />
          </div>
          {phoneError && <small className="field-error">{phoneError}</small>}
        </div>

        <Button
          type="button"
          variant="brand-outline"
          size="sm"
          className="otp-action-btn"
          disabled={busy || cooldown > 0}
          onClick={handleSend}
        >
          {cooldown > 0 ? `Resend (${cooldown}s)` : otpSent ? 'Resend OTP' : 'Send OTP'}
        </Button>
      </div>

      {devOtp && (
        <div className="alert alert-info otp-dev-hint">
          <span>
            Dev mode OTP: <strong>{devOtp}</strong>
          </span>
          <button type="button" className="link-btn" onClick={() => setOtp(devOtp)}>
            Auto-fill OTP
          </button>
        </div>
      )}

      {otpSent && (
        <div className="otp-row" style={{ marginTop: '0.55rem' }}>
          <FormField
            label="Enter 6-digit OTP"
            name="otp"
            type="text"
            inputMode="numeric"
            maxLength={6}
            placeholder="123456"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
          />
          <Button
            type="button"
            size="sm"
            className="otp-action-btn"
            loading={busy}
            loadingText="Verifying…"
            onClick={handleVerify}
          >
            Verify OTP
          </Button>
        </div>
      )}

      <ErrorMessage error={error} />
    </div>
  );
}
