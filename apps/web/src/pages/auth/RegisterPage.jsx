import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { OTP_PURPOSES, ROLES, validateRegister } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { homeDashboardFor, needsPreferenceOnboarding } from '../../lib/dashboard.js';
import AuthSplitShell from '../../components/AuthSplitShell.jsx';
import Button from '../../components/Button.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import FormField from '../../components/FormField.jsx';
import { IconHome, IconShield, IconUsers } from '../../components/Icons.jsx';
import OtpVerifyBox from '../../components/OtpVerifyBox.jsx';
import StepIndicator from '../../components/StepIndicator.jsx';

const ROLE_TILES = [
  {
    value: ROLES.USER,
    title: 'Buyer / Tenant',
    subtitle: 'Search, shortlist & unlock homes',
    icon: IconHome,
  },
  {
    value: ROLES.OWNER,
    title: 'Property Owner',
    subtitle: 'List my own flat, house or plot',
    icon: IconShield,
  },
  {
    value: ROLES.BROKER,
    title: 'Verified Broker',
    subtitle: 'Manage client inventory & leads',
    icon: IconUsers,
  },
];

const STEPS = ['Select Role & OTP', 'Account Details'];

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
    <AuthSplitShell
      visualTitle="Verified Listings."
      visualAccent="Stronger Trust."
    >
      <div>
        <h1 style={{ marginBottom: '0.2rem' }}>Create your account</h1>
        <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
          Start browsing or listing verified Indian properties in minutes.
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
              <label>Choose your primary role</label>
              <div className="select-tile-grid">
                {ROLE_TILES.map((opt) => {
                  const IconComp = opt.icon;
                  const active = form.role === opt.value;
                  return (
                    <label
                      key={opt.value}
                      className={`select-tile ${active ? 'active' : ''}`}
                    >
                      <input
                        type="radio"
                        name="role"
                        value={opt.value}
                        checked={active}
                        onChange={onChange}
                      />
                      <span className="select-tile-head">
                        <span className="select-tile-icon">
                          <IconComp size={17} />
                        </span>
                        <span className="select-tile-check" aria-hidden="true">
                          ✓
                        </span>
                      </span>
                      <strong>{opt.title}</strong>
                      <small>{opt.subtitle}</small>
                    </label>
                  );
                })}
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

            <div className="info-callout">
              <span className="info-callout-dot" aria-hidden="true">
                i
              </span>
              <span>
                Your mobile number is never shown on public listings. It unlocks only after
                captured payment &amp; mutual consent.
              </span>
            </div>

            {verified.token && (
              <Button block type="button" onClick={() => setStep(1)}>
                Continue →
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
              label="Full Name"
              name="name"
              placeholder="Rohan Kulkarni"
              autoComplete="name"
              value={form.name}
              onChange={onChange}
              error={errors.name}
            />
            <FormField
              label="Email"
              name="email"
              type="email"
              placeholder="rohan@skylinepune.in"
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
              placeholder="••••••••"
              autoComplete="new-password"
              value={form.password}
              onChange={onChange}
              error={errors.password}
            />
            <Button
              block
              size="lg"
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
        Already have an account? <Link to="/login">Sign In</Link>
      </p>
    </AuthSplitShell>
  );
}
