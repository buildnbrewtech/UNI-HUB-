import { useState } from 'react';
import { Link } from 'react-router-dom';
import { OTP_PURPOSES, validatePasswordReset } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import Button from '../../components/Button.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import FormField from '../../components/FormField.jsx';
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
      setDoneMessage(res.message || 'Password updated. You can now log in.');
    } catch (err) {
      setServerError(err);
    } finally {
      setSubmitting(false);
    }
  };

  if (doneMessage) {
    return (
      <div className="auth-card card stack-tight">
        <h1>Password updated</h1>
        <div className="alert alert-success">{doneMessage}</div>
        <Link to="/login" className="btn btn-block">
          Go to Log in
        </Link>
      </div>
    );
  }

  return (
    <div className="auth-card card stack-tight">
      <div>
        <h1>Reset password via OTP</h1>
        <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
          Verify your registered mobile number to set a new password.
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
              label="New password"
              hint="Minimum 8 characters"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              error={errors.newPassword}
            />
            <FormField
              label="Confirm new password"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={errors.confirmPassword}
            />

            <Button
              block
              type="submit"
              disabled={!verified.token}
              loading={submitting}
              loadingText="Updating password…"
            >
              Save New Password
            </Button>
          </>
        )}
      </form>

      <p className="auth-switch">
        Remembered your password? <Link to="/login">Back to log in</Link>
      </p>
    </div>
  );
}
