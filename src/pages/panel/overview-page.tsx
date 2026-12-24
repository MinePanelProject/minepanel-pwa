import { useQuery } from '@tanstack/react-query';
import { getProbeErrorMessage } from '@/api/errors';
import { panelKeys } from '@/api/query-keys';
import { usePanelSession } from '@/auth/panel-session-context';
import type { ShellSession } from '@/auth/panel-session-context';
import { Alert } from '@/components/ui/alert';
import { MetricTile } from '@/components/ui/metric-tile';
import { PageHeading } from '@/components/ui/page-heading';
import { SectionCard } from '@/components/ui/section-card';
import { SystemMetricsPanel } from '@/components/system-metrics-panel';

export const OverviewPage = (): React.JSX.Element => {
  const session = usePanelSession();
  const panel = session.panel;
  const client = session.client;
  const infoQuery = useQuery({
    queryKey: panel ? panelKeys.info(panel) : ['panel-info', 'unavailable'],
    queryFn: () => {
      if (!client) {
        throw new Error('A selected panel is required to load its public information.');
      }

      return client.getInfo();
    },
    enabled: panel !== null && client !== null,
    initialData: session.info ?? undefined,
    staleTime: 5 * 60 * 1_000,
    gcTime: 30 * 60 * 1_000,
    retry: false,
    refetchInterval: false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
  const info = infoQuery.data ?? session.info;
  const admin = session.state.kind === 'authenticated' && session.state.profile.role === 'ADMIN';

  if (!panel) {
    return (
      <Alert kind="warning" title="No panel selected">
        Select a panel before viewing its overview.
      </Alert>
    );
  }

  const connection = connectionPresentation(session.state.kind, Boolean(info), infoQuery.isFetching);
  const infoError = infoQuery.error ?? session.infoError;

  return (
    <div className="pwa-page-stack" aria-labelledby="panel-overview-heading">
      <div className="pwa-overview-topline">
        <span className="pwa-breadcrumb">PANEL / OVERVIEW</span>
        <p className="pwa-connected-note" aria-live="polite">
          <span className={connection.className} aria-hidden="true" />
          {connection.label}
        </p>
      </div>

      <PageHeading
        id="panel-overview-heading"
        kicker="[ OVERVIEW ]"
        title={info?.name ?? panel.origin}
        description="Operator view for the selected backend. Profiles, access and lifecycle stay panel-scoped."
      />

      {infoError ? (
        <Alert kind="warning" title="Panel information unavailable">
          {getProbeErrorMessage(infoError)}
        </Alert>
      ) : null}

      {info ? (
        <div className="pwa-metric-grid pwa-metric-grid--three">
          <MetricTile
            tone="green"
            label="VERSION"
            value={info.version}
            detail="backend version"
          />
          <MetricTile
            tone="aqua"
            label="API PROTOCOL"
            value={`Protocol ${info.api.protocolVersion}`}
            detail="compatibility contract"
          />
          <MetricTile
            tone={info.capabilities.auth.partitionedCookies ? 'green' : 'yellow'}
            label="HOSTED COOKIES"
            value={info.capabilities.auth.partitionedCookies ? 'Available' : 'Unavailable'}
            detail="partitioned cookie capability"
          />
        </div>
      ) : (
        <p className="pwa-empty-inline">Loading public panel information…</p>
      )}

      <section className="pwa-sections-block" aria-labelledby="panel-sections-heading">
        <div className="pwa-block-head">
          <div>
            <p className="pwa-panel-kicker">[ PANEL SECTIONS ]</p>
            <h2 className="pwa-block-title" id="panel-sections-heading">
              Move through this panel
            </h2>
          </div>
        </div>
        <div className="pwa-section-grid">
          <SectionCard
            to={`/panel/${panel.id}/servers`}
            title="Servers"
            detail="View and manage servers you can access."
          />
          <SectionCard
            to={`/panel/${panel.id}/account`}
            title="Account"
            detail="Profile details and security for this panel."
          />
          {admin ? (
            <SectionCard
              to={`/panel/${panel.id}/admin/users`}
              title="Administration"
              detail="Manage users, approvals and MOD permissions."
            />
          ) : null}
        </div>
      </section>

      {admin ? <SystemMetricsPanel /> : null}
    </div>
  );
};

const connectionPresentation = (
  sessionKind: ShellSession['kind'],
  hasInfo: boolean,
  isFetching: boolean,
): { label: string; className: string } => {
  if (sessionKind === 'error') {
    return { label: 'Panel connection needs attention', className: 'status-dot status-dot--danger' };
  }
  if (hasInfo && !isFetching) {
    return { label: 'Panel connected', className: 'status-dot' };
  }
  return { label: 'Checking panel connection', className: 'status-dot status-dot--warning' };
};
