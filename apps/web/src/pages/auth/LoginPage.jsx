import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { validateLogin } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { homeDashboardFor } from '../../lib/dashboard.js';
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

  if (user) return <Navigate to={homeDashboardFor(user)} replace />;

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
      navigate(from || homeDashboardFor(loggedIn), { replace: true });
    } catch (err) {
      setServerError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-card card stack-tight">
      <div>
        <h1>Log in to UniiHub</h1>
        <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
          Use your registered email address or 10-digit mobile number.
        </p>
      </div>
      <ErrorMessage error={serverError} />
      <form onSubmit={onSubmit} noValidate>
        <FormField
          label="Email or 10-digit mobile"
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
          autoComplete="current-password"
          value={form.password}
          onChange={onChange}
          error={errors.password}
        />
        <div className="auth-forgot-row">
          <Link to="/forgot-password">Forgot password? Reset via OTP</Link>
        </div>
        <Button block type="submit" loading={submitting} loadingText="Logging in…">
          Log in
        </Button>
      </form>
      <p className="auth-switch">
        New to UniiHub? <Link to="/register">Create a verified account</Link>
      </p>
    </div>
  );
}
