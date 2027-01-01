import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { validateLogin } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { nextOnboardingPath } from '../../lib/dashboard.js';
import AuthSplitShell from '../../components/AuthSplitShell.jsx';
import Button from '../../components/Button.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import FormField from '../../components/FormField.jsx';

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ identifier: '', password: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={location.state?.from?.pathname || nextOnboardingPath(user)} replace />;
  }

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const onSubmit = async (e) => {
    e.preventDefault();
    const fieldErrors = validateLogin(form);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) return;

    setSubmitting(true);
    setServerError(null);
    try {
      const loggedIn = await login(form);
      const from = location.state?.from?.pathname;
      navigate(from || nextOnboardingPath(loggedIn), { replace: true });
    } catch (err) {
      setServerError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitShell
      visualTitle="Welcome Back."
      visualAccent="Manage Verified Properties."
    >
      <div>
        <h1 style={{ marginBottom: '0.2rem' }}>Sign in to UniiHub</h1>
        <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
          Enter your registered email address or 10-digit Indian mobile number.
        </p>
      </div>

      <ErrorMessage error={serverError} />

      <form onSubmit={onSubmit} className="stack-tight" noValidate>
        <FormField
          label="Email or 10-Digit Mobile"
          name="identifier"
          type="text"
          autoComplete="username"
          placeholder="you@example.com or 9876543210"
          value={form.identifier}
          onChange={onChange}
          error={errors.identifier}
        />
        <FormField
          label="Password"
          name="password"
          type="password"
          placeholder="••••••••"
          autoComplete="current-password"
          value={form.password}
          onChange={onChange}
          error={errors.password}
        />
        <div className="auth-forgot-row">
          <Link to="/forgot-password">Forgot password? Reset via OTP</Link>
        </div>
        <Button block size="lg" type="submit" loading={submitting} loadingText="Signing in…">
          Sign In →
        </Button>
      </form>

      <p className="auth-switch">
        New to UniiHub?{' '}
        <Link to="/register" state={location.state}>
          Create Account
        </Link>
      </p>
    </AuthSplitShell>
  );
}
