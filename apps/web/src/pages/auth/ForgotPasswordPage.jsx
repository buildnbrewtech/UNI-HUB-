import { useState } from 'react';
import { Link } from 'react-router-dom';
import { OTP_PURPOSES, validatePasswordReset } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import FormField from '../../components/FormField.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import OtpVerifyBox from '../../components/OtpVerifyBox.jsx';

export default function ForgotPasswordPage() {
  const { resetPassword } = useAuth();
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
    if (Object.keys(fieldErrors).length) return;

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
      <div className="auth-card card">
        <h1>Password reset</h1>
        <div className="alert alert-success">{doneMessage}</div>
        <Link to="/login" className="btn btn-block">
          Go to login
        </Link>
      </div>
    );
  }

  return (
    <div className="auth-card card">
      <h1>Forgot password</h1>
      <p className="text-muted">Verify your registered mobile number with OTP to set a new password.</p>
      <ErrorMessage error={serverError} />

      <form onSubmit={onSubmit} noValidate>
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
          }}
          onResetVerification={() => setVerified({ phone: '', token: '' })}
          phoneError={errors.phone || errors.otp}
        />

        <FormField
          label="New password (min 8 characters)"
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

        <button className="btn btn-block" disabled={submitting || !verified.token}>
          {submitting ? 'Updating password…' : 'Reset password'}
        </button>
      </form>

      <p className="auth-switch">
        Remembered your password? <Link to="/login">Back to login</Link>
      </p>
    </div>
  );
}
