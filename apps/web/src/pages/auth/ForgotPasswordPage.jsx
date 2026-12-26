import { useState } from 'react';
import { Link } from 'react-router-dom';
import { OTP_PURPOSES, validatePasswordReset } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import AuthSplitShell from '../../components/AuthSplitShell.jsx';
import Button from '../../components/Button.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import FormField from '../../components/FormField.jsx';
import { IconCheckCircle } from '../../components/Icons.jsx';
import OtpVerifyBox from '../../components/OtpVerifyBox.jsx';
import StepIndicator from '../../components/StepIndicator.jsx';

const STEPS = ['Verify Mobile OTP', 'Set New Password'];

export default function ForgotPasswordPage() {
  const { resetPassword } = useAuth();
  const [step, setStep] = useState(0);
  const [phone, setPhone] = useState('');
  const [verified, setVerified] = useState({ phone: '', token: '' });
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [doneMessage, setDoneMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    const fieldErrors = validatePasswordReset({
      phone,
      verificationToken: verified.token,
      newPassword,
    });
    if (!fieldErrors.newPassword && newPassword !== confirmPassword) {
      fieldErrors.confirmPassword = 'Passwords do not match';
    }
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) {
      if (fieldErrors.phone || fieldErrors.otp) setStep(0);
      return;
    }

    setSubmitting(true);
    setServerError(null);
    try {
      const res = await resetPassword({
        phone,
        verificationToken: verified.token,
        newPassword,
      });
      setDoneMessage(res.message || 'Password updated. You can now sign in.');
    } catch (err) {
      setServerError(err);
    } finally {
      setSubmitting(false);
    }
  };

  if (doneMessage) {
    return (
      <AuthSplitShell visualTitle="Account Ready." visualAccent="Password Updated.">
        <div style={{ textAlign: 'center', padding: '1.5rem 0' }} className="stack-tight">
          <div style={{ color: 'var(--primary-strong)' }}>
            <IconCheckCircle size={54} />
          </div>
          <h1>Password Updated!</h1>
          <p className="text-muted">{doneMessage}</p>
          <Link to="/login" className="btn btn-lg btn-block">
            Go to Sign In →
          </Link>
        </div>
      </AuthSplitShell>
    );
  }

  return (
    <AuthSplitShell
      visualTitle="Instant Recovery."
      visualAccent="Verified by Mobile OTP."
    >
      <div>
        <h1 style={{ marginBottom: '0.2rem' }}>Reset your password</h1>
        <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
          Verify your registered mobile number with a one-time OTP.
        </p>
      </div>

      <StepIndicator
        steps={STEPS}
        currentStep={step}
        onStepSelect={(idx) => {
          if (idx === 0 || verified.token) setStep(idx);
        }}
      />

      <ErrorMessage error={serverError} />

      <form onSubmit={onSubmit} className="stack-tight" noValidate>
        {step === 0 && (
          <OtpVerifyBox
            purpose={OTP_PURPOSES.RESET_PASSWORD}
            phone={phone}
            onPhoneChange={(val) => {
              setPhone(val);
              setVerified({ phone: '', token: '' });
            }}
            verifiedPhone={verified.phone}
            onVerified={({ phone: p, verificationToken }) => {
              setPhone(p);
              setVerified({ phone: p, token: verificationToken });
              setErrors((prev) => ({ ...prev, phone: undefined, otp: undefined }));
              setStep(1);
            }}
            onResetVerification={() => setVerified({ phone: '', token: '' })}
            phoneError={errors.phone || errors.otp}
          />
        )}

        {step === 1 && (
          <>
            <div className="otp-verified-row">
              <span className="badge badge-approved">✓ Mobile +91 {verified.phone}</span>
              <button type="button" className="link-btn" onClick={() => setStep(0)}>
                Change number
              </button>
            </div>

            <FormField
              label="New Password"
              hint="Minimum 8 characters"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              error={errors.newPassword}
            />
            <FormField
              label="Confirm New Password"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={errors.confirmPassword}
            />

            <Button
              block
              size="lg"
              type="submit"
              disabled={!verified.token}
              loading={submitting}
              loadingText="Updating password…"
            >
              Save New Password →
            </Button>
          </>
        )}
      </form>

      <p className="auth-switch">
        Remembered your password? <Link to="/login">Back to Sign In</Link>
      </p>
    </AuthSplitShell>
  );
}
