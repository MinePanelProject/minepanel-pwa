import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { BackendApiError, getApiErrorMessage } from '@/api/errors';
import { panelKeys } from '@/api/query-keys';
import type { Server } from '@/api/types';
import { usePanelSession } from '@/auth/panel-session-context';
import { AccessSection } from './access-section';
import { createServerPoller } from './pollers';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { MetricTile } from '@/components/ui/metric-tile';
import { PageHeading } from '@/components/ui/page-heading';
import { ServerStatusChip } from '@/components/ui/server-status-chip';
import { Spinner } from '@/components/ui/spinner';

type LifecycleAction = 'start' | 'stop' | 'restart';

const unavailableCopy = 'This server was not found or is no longer available to you.';

const lifecycleErrorMessage = (error: unknown): string => {
  if (!(error instanceof BackendApiError)) return getApiErrorMessage(error);
  if (error.status === 403) return 'You do not have lifecycle permission for this server.';
  if (error.status === 404) return unavailableCopy;
  if (error.status === 409) return 'Server state changed. Status has been refreshed.';
  if (error.status === 503) return 'The host or server daemon is unavailable. Try again later.';
  if (error.status === 422 && error.code === 'InsufficientResources') {
    const details = error.details;
    if (details !== null && typeof details === 'object') {
      const values = details as { available?: unknown; required?: unknown; resource?: unknown };
      const available = typeof values.available === 'number' && Number.isFinite(values.available) ? values.available : null;
      const required = typeof values.required === 'number' && Number.isFinite(values.required) ? values.required : null;
      const resource = typeof values.resource === 'string' && /^[A-Za-z ]{1,32}$/.test(values.resource) ? values.resource : 'capacity';
      if (available !== null && required !== null) return `Insufficient ${resource}: ${available} available, ${required} required.`;
    }
    return 'Insufficient server resources are available for this action.';
  }
  if (error.status === 400) return 'No changes were needed.';
  return getApiErrorMessage(error);
};

const FieldValue = ({ label, value }: { label: string; value: string | number | boolean | null }): React.JSX.Element => (
  <div className="pwa-fact">
    <dt>{label}</dt>
    <dd>{value === null ? 'Not set' : String(value)}</dd>
  </div>
);

export const ServerDetailPage = (): React.JSX.Element => {
  const { instanceId, serverId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { panel, client, state } = usePanelSession();
  const authenticated = state.kind === 'authenticated' && panel !== null && client !== null && Boolean(serverId);
  const profile = state.kind === 'authenticated' ? state.profile : null;
  const poller = useRef(createServerPoller()).current;
  const [deleteOpen, setDeleteOpen] = useState(false);
  // Identity-generation guard: a mutation that settles after the session
  // boundary (logout/panel switch) must not re-create the removed query scope.
  const authenticatedRef = useRef(state.kind);
  authenticatedRef.current = state.kind;
  const [feedback, setFeedback] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: authenticated && profile && serverId ? panelKeys.server(panel, profile.id, serverId) : ['server-detail-disabled'],
    queryFn: ({ signal }) => {
      if (!client || !serverId) throw new Error('No server is selected.');
      return client.getServer(serverId, signal);
    },
    enabled: authenticated,
    refetchInterval: (query) => poller.nextInterval((query.state.data as Server | undefined)?.status),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: false,
    gcTime: 300_000,
  });

  const invalidateServerViews = async (): Promise<void> => {
    if (!panel || !profile) return;
    await queryClient.invalidateQueries({ queryKey: panelKeys.userRoot(panel, profile.id) });
  };

  const lifecycleMutation = useMutation({
    mutationFn: async (action: LifecycleAction) => {
      if (!client || !serverId) throw new Error('No server is selected.');
      if (action === 'start') return client.startServer(serverId);
      if (action === 'stop') return client.stopServer(serverId);
      return client.restartServer(serverId);
    },
    onSuccess: async (server) => {
      if (!panel || !profile || !serverId || authenticatedRef.current !== 'authenticated') return;
      queryClient.setQueryData(panelKeys.server(panel, profile.id, serverId), server);
      setFeedback(`Server ${server.status}.`);
      await Promise.all([
        invalidateServerViews(),
        queryClient.invalidateQueries({ queryKey: panelKeys.systemStats(panel, profile.id) }),
      ]);
    },
    onError: async (error) => {
      setFeedback(lifecycleErrorMessage(error));
      if (error instanceof BackendApiError && error.status === 409) await invalidateServerViews();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!client || !serverId) throw new Error('No server is selected.');
      await client.deleteServer(serverId);
    },
    onSuccess: async () => {
      if (!panel || !profile || !serverId) return;
      queryClient.removeQueries({ queryKey: panelKeys.server(panel, profile.id, serverId) });
      await invalidateServerViews();
      setDeleteOpen(false);
      navigate(`/panel/${instanceId ?? panel.id}/servers`);
    },
    onError: (error) =>
      setFeedback(error instanceof BackendApiError && error.status === 404 ? unavailableCopy : getApiErrorMessage(error)),
  });

  if (!authenticated || !profile || !panel) return <Alert kind="info">Sign in to view this server.</Alert>;
  if (detailQuery.isLoading) {
    return (
      <p className="pwa-loading-row">
        <Spinner /> Loading server…
      </p>
    );
  }
  if (detailQuery.isError) {
    return (
      <Alert kind="error" title="Server unavailable">
        {detailQuery.error instanceof BackendApiError && detailQuery.error.status === 404
          ? unavailableCopy
          : getApiErrorMessage(detailQuery.error)}
      </Alert>
    );
  }
  if (!detailQuery.data) return <Alert kind="error">{unavailableCopy}</Alert>;

  const server = detailQuery.data;
  const isAdmin = profile.role === 'ADMIN';
  const canAttemptLifecycle = isAdmin || profile.role === 'MOD';
  const lifecyclePending = lifecycleMutation.isPending;
  const startDisabled = lifecyclePending || server.status !== 'STOPPED';
  const runningDisabled = lifecyclePending || server.status !== 'RUNNING';
  const serverListPath = `/panel/${instanceId ?? panel.id}/servers`;

  return (
    <section aria-labelledby="server-heading" className="pwa-page-stack">
      <Link className="pwa-back-link" to={serverListPath}>
        ← All servers
      </Link>

      <div className="pwa-overview-head">
        <PageHeading
          id="server-heading"
          kicker="[ SERVER ]"
          title={server.name}
          description={`${server.provider} ${server.version} · Port ${server.port} · ${server.accessType} access`}
        />
        <ServerStatusChip status={server.status} />
      </div>

      <div className="pwa-metric-grid pwa-metric-grid--three">
        <MetricTile tone="green" label="MEMORY LIMIT" value={`${server.memoryLimitMb} MB`} detail="server allocation" />
        <MetricTile tone="yellow" label="MAX PLAYERS" value={String(server.maxPlayers)} detail="configured capacity" />
        <MetricTile tone="aqua" label="ACCESS TYPE" value={server.accessType} detail="visibility policy" />
      </div>

      <section className="pwa-detail-panel" aria-labelledby="configuration-heading">
        <div className="pwa-block-head">
          <div>
            <p className="pwa-panel-kicker">[ CONFIGURATION ]</p>
            <h2 className="pwa-block-title" id="configuration-heading">
              Server details
            </h2>
          </div>
        </div>
        <dl className="pwa-fact-grid">
          <FieldValue label="Provider" value={server.provider} />
          <FieldValue label="Version" value={server.version} />
          <FieldValue label="Port" value={server.port} />
          <FieldValue label="Memory limit" value={`${server.memoryLimitMb} MB`} />
          <FieldValue label="Maximum players" value={server.maxPlayers} />
          <FieldValue label="Difficulty" value={server.difficulty} />
          <FieldValue label="Game mode" value={server.gamemode} />
          <FieldValue label="PVP" value={server.pvp} />
          <FieldValue label="Online mode" value={server.onlineMode} />
          <FieldValue label="View distance" value={server.viewDistance} />
          <FieldValue label="Allow flight" value={server.allowFlight} />
          <FieldValue label="Access type" value={server.accessType} />
          <FieldValue label="MOTD" value={server.motd} />
          <FieldValue label="Level seed" value={server.levelSeed} />
          <FieldValue label="Owner ID" value={server.ownerId} />
          <FieldValue label="Created" value={server.createdAt} />
          <FieldValue label="Last updated" value={server.updatedAt} />
        </dl>
      </section>

      {canAttemptLifecycle ? (
        <section className="pwa-detail-panel" aria-labelledby="lifecycle-heading">
          <div className="pwa-block-head">
            <div>
              <p className="pwa-panel-kicker">[ LIFECYCLE ]</p>
              <h2 className="pwa-block-title" id="lifecycle-heading">
                Server controls
              </h2>
            </div>
          </div>
          {profile.role === 'MOD' ? (
            <p className="pwa-panel-description">
              Your granted permissions determine whether a lifecycle action is accepted.
            </p>
          ) : null}
          <div className="pwa-state-actions">
            <Button
              disabled={startDisabled}
              loading={lifecyclePending && lifecycleMutation.variables === 'start'}
              onClick={() => lifecycleMutation.mutate('start')}
            >
              Start
            </Button>
            <Button
              variant="secondary"
              disabled={runningDisabled}
              loading={lifecyclePending && lifecycleMutation.variables === 'stop'}
              onClick={() => lifecycleMutation.mutate('stop')}
            >
              Stop
            </Button>
            <Button
              variant="secondary"
              disabled={runningDisabled}
              loading={lifecyclePending && lifecycleMutation.variables === 'restart'}
              onClick={() => lifecycleMutation.mutate('restart')}
            >
              Restart
            </Button>
            <Button variant="ghost" onClick={() => void detailQuery.refetch()} disabled={detailQuery.isFetching}>
              Refresh status
            </Button>
          </div>
          {poller.exhausted() ? (
            <p className="pwa-panel-description text-warning" role="status">
              State not confirmed. Refresh status.
            </p>
          ) : null}
        </section>
      ) : null}

      {isAdmin ? (
        <section className="pwa-detail-panel" aria-labelledby="danger-heading">
          <div className="pwa-block-head">
            <div>
              <p className="pwa-panel-kicker text-gold">[ DANGER ZONE ]</p>
              <h2 className="pwa-block-title" id="danger-heading">
                Remove this server
              </h2>
            </div>
          </div>
          <p className="pwa-panel-description">Delete this server only when it is no longer needed.</p>
          <div className="pwa-state-actions">
            <Button variant="danger" onClick={() => setDeleteOpen(true)}>
              Delete server
            </Button>
          </div>
        </section>
      ) : null}

      <AccessSection serverId={server.id} accessType={server.accessType} />
      {feedback ? (
        <Alert kind="info" role="status" title="Server update">
          {feedback}
        </Alert>
      ) : null}
      <ConfirmDialog
        open={deleteOpen}
        title="Delete this server?"
        confirmLabel="Delete server"
        danger
        busy={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate()}
        onCancel={() => setDeleteOpen(false)}
      >
        <p>
          <strong>{server.name}</strong> will be deleted. Deletion is synchronous despite the 202
          response: the panel has completed container and database deletion before responding.
        </p>
        <p className="mt-3">The world data directory is retained on the host.</p>
      </ConfirmDialog>
    </section>
  );
};
