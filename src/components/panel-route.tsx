import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { BackendClient } from '@/api/backend-client';
import { PanelSessionProvider } from '@/auth/panel-session-provider';
import { createDevMockFetch } from '@/dev/dev-mock-fetch';
import { DEV_MOCK_PANEL_ID, shouldUseDevMock } from '@/dev/dev-mock';
import { useInstanceRegistry } from '@/instances/use-instance-registry';
import { PanelShell } from './panel-shell';
import { Spinner } from './ui/spinner';
import { StateScreen } from './ui/state-screen';

/**
 * Loads the saved panel record for :instanceId, constructs the panel-scoped
 * BackendClient, and wraps every nested route in the session provider so one
 * panel identity owns all session state and query data.
 */
export const PanelRoute = (): React.JSX.Element => {
  const { instanceId } = useParams();
  const registry = useInstanceRegistry();
  const instanceQuery = useQuery({
    queryKey: ['instances', instanceId],
    queryFn: () => registry.get(instanceId ?? ''),
    enabled: Boolean(instanceId),
  });
  const instance = instanceQuery.data;
  const id = instance?.id;
  const origin = instance?.origin;
  const identity = useMemo(
    () => (id === undefined || origin === undefined ? null : { id, origin }),
    [id, origin],
  );
  const useMockBackend =
    identity !== null && shouldUseDevMock() && identity.id === DEV_MOCK_PANEL_ID;
  const client = useMemo(
    () =>
      identity === null
        ? null
        : new BackendClient(identity.origin, useMockBackend ? createDevMockFetch() : undefined),
    [identity, useMockBackend],
  );

  if (instanceQuery.isLoading) {
    return (
      <main className="grid min-h-64 place-items-center">
        <span className="flex items-center gap-3 text-ink-muted">
          <Spinner />Loading panel…
        </span>
      </main>
    );
  }

  if (!instance || identity === null || client === null) {
    return (
      <StateScreen kicker="[ PANEL ]" title="Panel not found">
        <p className="pwa-state-copy">This saved panel is no longer available on this device.</p>
        <div className="pwa-state-actions">
          <Link className="mp-button mp-button-primary inline-flex items-center px-4 py-2 no-underline" to="/">
            Return to saved panels
          </Link>
        </div>
      </StateScreen>
    );
  }

  // Hard remount contract (external-review Finding 2): React Router reuses the
  // same route component when /panel/A/<route> navigates to /panel/B/<route>,
  // so the provider + nested page subtrees MUST be keyed by the immutable
  // panel identity (saved id + canonical origin). A key change tears down the
  // entire panel-scoped tree — provider state, SessionController, auth-local
  // state (login/2FA/setup forms, Google credential refs), page-local state
  // (passwords, TOTP secrets, backup codes, admin temp passwords), queries and
  // the WebSocket — before Panel B renders anything.
  return (
    <PanelSessionProvider
      key={`${identity.id}:${identity.origin}`}
      panel={identity}
      client={client}
    >
      <PanelShell panelLabel={instance.label} />
    </PanelSessionProvider>
  );
};