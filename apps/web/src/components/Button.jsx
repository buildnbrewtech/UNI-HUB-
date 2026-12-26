export default function Button({
  variant = 'primary',
  size = 'md',
  block = false,
  loading = false,
  loadingText = 'Please wait…',
  className = '',
  disabled,
  children,
  ...props
}) {
  const variantClass =
    variant === 'outline'
      ? 'btn-outline'
      : variant === 'brand-outline'
        ? 'btn-brand-outline'
        : variant === 'success'
          ? 'btn-success'
          : variant === 'danger'
            ? 'btn-danger'
            : '';
  const sizeClass = size === 'sm' ? 'btn-sm' : size === 'lg' ? 'btn-lg' : '';
  const blockClass = block ? 'btn-block' : '';
  const classes = ['btn', variantClass, sizeClass, blockClass, className]
    .filter(Boolean)
    .join(' ');

  return (
    <button className={classes} disabled={disabled || loading} {...props}>
      {loading ? loadingText : children}
    </button>
  );
}
