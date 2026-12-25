export default function FormField({ label, name, error, as = 'input', children, ...props }) {
  const Tag = as;
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <Tag id={name} name={name} className={error ? 'has-error' : ''} {...props}>
        {children}
      </Tag>
      {error && <small className="field-error">{error}</small>}
    </div>
  );
}
