import { useEffect } from 'react';
import Button from './Button.jsx';

/**
 * Accessible confirmation modal for destructive or irreversible actions.
 */
export default function ConfirmDialog({
  open,
  title = 'Confirm action',
  message = 'Are you sure you want to proceed?',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !busy) onCancel?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="modal-card stack-tight">
        <h3 id="confirm-dialog-title" style={{ margin: 0 }}>
          {title}
        </h3>
        <p className="text-muted" style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
          {message}
        </p>
        <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: '0.5rem' }}>
          <Button variant="outline" size="sm" type="button" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant={variant} size="sm" type="button" loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
