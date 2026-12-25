import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { OTP_PURPOSES, ROLES, validateRegister } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { homeDashboardFor, needsPreferenceOnboarding } from '../../lib/dashboard.js';
import FormField from '../../components/FormField.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import OtpVerifyBox from '../../components/OtpVerifyBox.jsx';

const ROLE_CARDS = [
  { value: ROLES.USER, label: 'Find property (Buyer / Tenant)' },
  { value: ROLES.OWNER, label: 'List my own property (Owner)' },
  { value: ROLES.BROKER, label: 'List as Broker / Agent' },
];

export default function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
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
    if (Object.keys(fieldErrors).length) return;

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
    <div className="auth-card card">
      <h1>Create account</h1>
      <p className="text-muted">Verify your mobile number once to create your UniiHub account.</p>
      <ErrorMessage error={serverError} />

      <form onSubmit={onSubmit} noValidate>
        <div className="field">
          <label>I am joining to</label>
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
          }}
          onResetVerification={() => setVerified({ phone: '', token: '' })}
          phoneError={errors.phone}
        />

        <FormField
          label="Full name"
          name="name"
          autoComplete="name"
          value={form.name}
          onChange={onChange}
          error={errors.name}
        />
        <FormField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={onChange}
          error={errors.email}
        />
        <FormField
          label="Password (min 8 characters)"
          name="password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={onChange}
          error={errors.password}
        />
        <button className="btn btn-block" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="auth-switch">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </div>
  );
}
