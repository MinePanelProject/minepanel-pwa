import { Link } from 'react-router';
import type { Server, ServerStatus } from '@/api/types';
import { ServerStatusChip } from './server-status-chip';

const toneByStatus: Record<ServerStatus, 'live' | 'neutral' | 'planned' | 'danger'> = {
  STOPPED: 'neutral',
  CREATING: 'planned',
  STARTING: 'planned',
  RUNNING: 'live',
  STOPPING: 'planned',
  ERROR: 'danger',
};

type ServerRowProps = {
  server: Server;
  detailPath: string;
};

/** Compact server summary row linking to the full server detail view. */
export const ServerRow = ({ server, detailPath }: ServerRowProps): React.JSX.Element => (
  <Link className="pwa-server-row" data-tone={toneByStatus[server.status]} to={detailPath}>
    <span className="pwa-server-glyph" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor">
        <path d="M2 2h12v3H2zM2 6h12v3H2zM2 10h12v3H2zM4 3h2v1H4zM4 7h2v1H4zM4 11h2v1H4z" />
      </svg>
    </span>
    <span className="pwa-server-main">
      <span className="pwa-server-name">{server.name}</span>
      <span className="pwa-server-version">
        {server.provider} {server.version}
      </span>
    </span>
    <span className="pwa-server-detail">
      Port {server.port} · {server.memoryLimitMb} MB
    </span>
    <ServerStatusChip status={server.status} />
    <svg
      className="pwa-server-chevron"
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="square"
      aria-hidden="true"
    >
      <path d="M6 3l5 5-5 5" />
    </svg>
  </Link>
);
