import type { ServerStatus } from '@/api/types';

const statusDotClass: Record<ServerStatus, string> = {
  STOPPED: 'status-dot--neutral',
  CREATING: 'status-dot--warning',
  STARTING: 'status-dot--warning',
  RUNNING: '',
  STOPPING: 'status-dot--warning',
  ERROR: 'status-dot--danger',
};

/** Explicit textual server status with paired secondary color marker. */
export const ServerStatusChip = ({ status }: { status: ServerStatus }): React.JSX.Element => (
  <span className="pwa-server-state">
    <span className={`status-dot ${statusDotClass[status]}`} aria-hidden="true" />
    {status}
  </span>
);
