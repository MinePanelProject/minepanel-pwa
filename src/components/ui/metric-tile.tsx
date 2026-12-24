type MetricTone = 'green' | 'yellow' | 'aqua';

type MetricTileProps = {
  label: string;
  value: string;
  detail: string;
  tone?: MetricTone;
};

/** Read-only metric tile for host telemetry and panel facts. */
export const MetricTile = ({
  label,
  value,
  detail,
  tone = 'green',
}: MetricTileProps): React.JSX.Element => (
  <div className="pwa-metric-tile" data-tone={tone}>
    <p className="pwa-metric-label">{label}</p>
    <p className="pwa-metric-value">{value}</p>
    <p className="pwa-metric-detail">{detail}</p>
  </div>
);
