import { usePanelSession } from '@/auth/panel-session-context';
import { Button } from '@/components/ui/button';
import { MetricTile } from '@/components/ui/metric-tile';
import { useSystemStats } from '@/realtime/system-stats';

const formatStorage = (valueMb: number): string => {
  if (valueMb >= 1024) {
    return `${(valueMb / 1024).toFixed(1)} GiB`;
  }

  return `${Math.round(valueMb)} MiB`;
};

const connectionCopy = {
  idle: 'Metrics inactive',
  connecting: 'Connecting to live metrics',
  connected: 'Live metrics connected',
  unavailable: 'Live metrics unavailable',
} as const;

const connectionClass = {
  idle: 'status-dot status-dot--neutral',
  connecting: 'status-dot status-dot--warning',
  connected: 'status-dot',
  unavailable: 'status-dot status-dot--danger',
} as const;

/** Admin telemetry only. Socket values are intentionally display-only. */
export const SystemMetricsPanel = (): React.JSX.Element | null => {
  const session = usePanelSession();
  const metrics = useSystemStats();
  const isAdmin = session.state.kind === 'authenticated' && session.state.profile.role === 'ADMIN';

  if (!isAdmin) {
    return null;
  }

  return (
    <section className="pwa-telemetry-block" aria-labelledby="system-metrics-heading">
      <div className="pwa-block-head">
        <div>
          <p className="pwa-panel-kicker">[ HOST TELEMETRY ]</p>
          <h2 className="pwa-block-title" id="system-metrics-heading">
            Host metrics
          </h2>
          <p className="pwa-panel-description">Display telemetry only; it does not authorize actions.</p>
        </div>
        <p className="pwa-connection-note" aria-live="polite">
          <span className={connectionClass[metrics.connection]} aria-hidden="true" />
          {connectionCopy[metrics.connection]}
        </p>
      </div>

      {metrics.stats ? (
        <div className="pwa-metric-grid" aria-live="polite">
          <MetricTile
            tone="green"
            label="TOTAL RAM"
            value={formatStorage(metrics.stats.totalRamMb)}
            detail="host memory capacity"
          />
          <MetricTile
            tone="yellow"
            label="USED RAM"
            value={formatStorage(metrics.stats.usedRamMb)}
            detail="across active servers"
          />
          <MetricTile
            tone="aqua"
            label="FREE DISK"
            value={formatStorage(metrics.stats.freeDiskMb)}
            detail="on the host volume"
          />
          <MetricTile
            tone="green"
            label="CPU COUNT"
            value={String(metrics.stats.cpuCount)}
            detail="available to the panel"
          />
        </div>
      ) : (
        <p className="pwa-empty-inline" aria-live="polite">
          No live metrics are available yet.
        </p>
      )}

      <div className="pwa-telemetry-foot">
        <p>
          Last updated:{' '}
          {metrics.lastUpdatedAt > 0 ? (
            <time dateTime={new Date(metrics.lastUpdatedAt).toISOString()}>
              {new Date(metrics.lastUpdatedAt).toLocaleTimeString()}
            </time>
          ) : (
            'Not received'
          )}
        </p>
        {metrics.connection === 'unavailable' ? (
          <Button variant="secondary" onClick={metrics.reconnect}>
            Reconnect metrics
          </Button>
        ) : null}
      </div>
    </section>
  );
};
