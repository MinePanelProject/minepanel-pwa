import type { ReactNode } from 'react';

type AlertKind = 'error' | 'warning' | 'info' | 'success';

type AlertProps = {
  kind?: AlertKind;
  /** Use `role="status"` for success feedback; errors default to `alert`. */
  role?: 'alert' | 'status';
  title?: string;
  children: ReactNode;
};

/**
 * Inline feedback block. Never renders raw backend payloads: callers pass
 * already-sanitized copy (see `getApiErrorMessage`).
 */
export const Alert = ({ kind = 'info', role, title, children }: AlertProps): React.JSX.Element => {
  const effectiveRole = role ?? (kind === 'error' ? 'alert' : 'status');

  return (
    <div className="pwa-alert" data-kind={kind} role={effectiveRole}>
      {title ? <p className="pwa-alert-title">{title}</p> : null}
      <div className="pwa-alert-body">{children}</div>
    </div>
  );
};
