import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { OTP_PURPOSES, ROLES, validateRegister } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { homeDashboardFor, needsPreferenceOnboarding } from '../../lib/dashboard.js';
import Button from '../../components/Button.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import FormField from '../../components/FormField.jsx';
import OtpVerifyBox from '../../components/OtpVerifyBox.jsx';
import StepIndicator from '../../components/StepIndicator.jsx';

const ROLE_CARDS = [
  { value: ROLES.USER, label: 'Buy or Rent Property (Buyer / Tenant)' },
  { value: ROLES.OWNER, label: 'List My Own Property (Direct Owner)' },
  { value: ROLES.BROKER, label: 'List Properties as Broker / Agent' },
];

const STEPS = ['Role & Mobile OTP', 'Account Details'];

export default function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    role: ROLES.USER,
  });
  const [verified, setVerified] = useState({ phone: '', token: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    const dest = needsPreferenceOnboarding(user)
      ? '/dashboard/profile?onboarding=1'
      : homeDashboardFor(user);
    return <Navigate to={dest} replace />;
  }

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const onSubmit = async (e) => {
    e.preventDefault();
    const payload = {
      ...form,
      phoneVerificationToken: verified.token,
    };
    const fieldErrors = validateRegister(payload);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) {
      if (fieldErrors.phone || fieldErrors.role) setStep(0);
      return;
    }

    setSubmitting(true);
    setServerError(null);
    try {
      await register(payload);
      navigate('/dashboard/profile?onboarding=1', { replace: true });
    } catch (err) {
      if (err.details) setErrors(err.details);
      setServerError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-card card stack-tight">
      <div>
        <h1>Create verified account</h1>
        <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
          One-time mobile OTP keeps UniiHub free of fake listings and spam.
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
          <>
            <div className="field">
              <label>I am joining UniiHub to</label>
              <div className="role-options role-options-stack">
                {ROLE_CARDS.map((opt) => (
                  <label
                    key={opt.value}
                    className={`role-option ${form.role === opt.value ? 'active' : ''}`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value={opt.value}
                      checked={form.role === opt.value}
                      onChange={onChange}
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
              {errors.role && <small className="field-error">{errors.role}</small>}
            </div>

            <OtpVerifyBox
              purpose={OTP_PURPOSES.REGISTER}
              phone={form.phone}
              onPhoneChange={(val) => {
                setForm((f) => ({ ...f, phone: val }));
                setVerified({ phone: '', token: '' });
              }}
              verifiedPhone={verified.phone}
              onVerified={({ phone, verificationToken }) => {
                setForm((f) => ({ ...f, phone }));
                setVerified({ phone, token: verificationToken });
                setErrors((prev) => ({ ...prev, phone: undefined }));
                setStep(1);
              }}
              onResetVerification={() => setVerified({ phone: '', token: '' })}
              phoneError={errors.phone}
            />

            {verified.token && (
              <Button block type="button" onClick={() => setStep(1)}>
                Continue to Account Details →
              </Button>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <div className="otp-verified-row">
              <span className="badge badge-approved">✓ Mobile +91 {verified.phone}</span>
              <button type="button" className="link-btn" onClick={() => setStep(0)}>
                Change role / mobile
              </button>
            </div>

            <FormField
              label="Full name"
              name="name"
              autoComplete="name"
              value={form.name}
              onChange={onChange}
              error={errors.name}
            />
            <FormField
              label="Email address"
              name="email"
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={onChange}
              error={errors.email}
            />
            <FormField
              label="Password"
              hint="Minimum 8 characters"
              name="password"
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={onChange}
              error={errors.password}
            />
            <Button
              block
              type="submit"
              loading={submitting}
              loadingText="Creating account…"
            >
              Create Account
            </Button>
          </>
        )}
      </form>

      <p className="auth-switch">
        Already registered? <Link to="/login">Log in</Link>
      </p>
    </div>
  );
}
