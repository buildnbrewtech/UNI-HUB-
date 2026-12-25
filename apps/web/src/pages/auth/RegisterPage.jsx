import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ROLES, validateRegister } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { homeDashboardFor } from '../../lib/dashboard.js';
import FormField from '../../components/FormField.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';

export default function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: ROLES.USER });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to={homeDashboardFor(user)} replace />;

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const onSubmit = async (e) => {
    e.preventDefault();
    const fieldErrors = validateRegister(form);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) return;

    setSubmitting(true);
    setServerError(null);
    try {
      const created = await register(form);
      navigate(homeDashboardFor(created), { replace: true });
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
      <ErrorMessage error={serverError} />
      <form onSubmit={onSubmit} noValidate>
        <div className="field">
          <label>I want to</label>
          <div className="role-options">
            <label className={`role-option ${form.role === ROLES.USER ? 'active' : ''}`}>
              <input
                type="radio"
                name="role"
                value={ROLES.USER}
                checked={form.role === ROLES.USER}
                onChange={onChange}
              />
              Find property
            </label>
            <label className={`role-option ${form.role === ROLES.BROKER ? 'active' : ''}`}>
              <input
                type="radio"
                name="role"
                value={ROLES.BROKER}
                checked={form.role === ROLES.BROKER}
                onChange={onChange}
              />
              List property (broker)
            </label>
          </div>
          {errors.role && <small className="field-error">{errors.role}</small>}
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
