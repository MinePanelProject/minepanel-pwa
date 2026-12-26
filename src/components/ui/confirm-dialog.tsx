import { type ReactNode, useEffect, useRef } from 'react';
import { Button } from './button';

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  /** Body copy; callers provide sanitized text only. */
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Accessible confirmation dialog built on the native `<dialog>` element
 * (focus trap, Escape handling, and top-layer semantics come from the
 * browser). Destructive actions MUST route through this component with an
 * explicit identification of the target in `children`.
 */
export const ConfirmDialog = ({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps): React.JSX.Element => {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="pwa-dialog"
      data-tone={danger ? 'danger' : 'default'}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClose={onCancel}
    >
      <div className="pwa-dialog-panel">
        <div className="pwa-dialog-head">
          <p className="pwa-panel-kicker">[ CONFIRM ]</p>
          <span className="pwa-dialog-tag">{danger ? 'DESTRUCTIVE' : 'ACTION'}</span>
        </div>
        <h2 className="pwa-dialog-title">{title}</h2>
        <div className="pwa-dialog-body">{children}</div>
        <div className="pwa-dialog-actions">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={busy} type="submit">
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
};
