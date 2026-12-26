import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { getApiErrorMessage } from '@/api/errors';
import { panelKeys } from '@/api/query-keys';
import { usePanelSession } from '@/auth/panel-session-context';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeading } from '@/components/ui/page-heading';
import { ServerRow } from '@/components/ui/server-row';
import { Spinner } from '@/components/ui/spinner';
import { RequestableServersSection } from './requestable-servers-section';

const PAGE_SIZE = 20;

export const ServerListPage = (): React.JSX.Element => {
  const { instanceId } = useParams();
  const { panel, client, state } = usePanelSession();
  const authenticated = state.kind === 'authenticated' && panel !== null && client !== null;
  const profile = state.kind === 'authenticated' ? state.profile : null;
  const [offset, setOffset] = useState(0);
  const page = { limit: PAGE_SIZE, offset };
  const query = useQuery({
    queryKey: panel && profile ? panelKeys.servers(panel, profile.id, page) : ['server-list-disabled'],
    queryFn: ({ signal }) => {
      if (!client) throw new Error('No panel client is available.');
      return client.listServers(page, signal);
    },
    enabled: authenticated,
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: false,
    gcTime: 300_000,
  });

  if (!authenticated || !profile || !panel) {
    return <Alert kind="info">Sign in to view servers.</Alert>;
  }

  const basePath = `/panel/${instanceId ?? panel.id}/servers`;
  const canCreate = profile.role === 'ADMIN';

  return (
    <section aria-labelledby="servers-heading" className="pwa-page-stack">
      <div className="pwa-overview-head">
        <PageHeading kicker="[ SERVER MANAGEMENT ]" title="Servers" id="servers-heading" />
        {canCreate ? (
          <Link className="mp-button mp-button-primary inline-flex items-center px-4 py-2 no-underline" to={`${basePath}/new`}>
            Create server
          </Link>
        ) : null}
      </div>

      {query.isLoading ? (
        <div className="flex items-center gap-3 text-ink-muted">
          <Spinner /> Loading servers…
        </div>
      ) : null}
      {query.isError ? (
        <Alert kind="error" title="Servers unavailable">
          {getApiErrorMessage(query.error)}
        </Alert>
      ) : null}
      {query.data && query.data.data.length === 0 ? (
        <EmptyState
          title="No servers available"
          description={
            canCreate ? 'Create the first server for this panel.' : 'You do not currently have access to any servers.'
          }
          action={
            canCreate ? (
              <Link className="mp-button mp-button-primary inline-flex items-center px-4 py-2 no-underline" to={`${basePath}/new`}>
                Create server
              </Link>
            ) : undefined
          }
        />
      ) : null}
      {query.data && query.data.data.length > 0 ? (
        <>
          <p className="pwa-list-summary" aria-live="polite">
            {query.data.total} server{query.data.total === 1 ? '' : 's'} available
          </p>
          <ul className="pwa-server-list" aria-label="Servers">
            {query.data.data.map((server) => (
              <li key={server.id}>
                <ServerRow server={server} detailPath={`${basePath}/${server.id}`} />
              </li>
            ))}
          </ul>
          {query.data.total > PAGE_SIZE ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="secondary"
                disabled={offset === 0 || query.isFetching}
                onClick={() => setOffset((current) => Math.max(0, current - PAGE_SIZE))}
              >
                Previous page
              </Button>
              <span className="pwa-list-summary" aria-live="polite">
                Showing {offset + 1}–{Math.min(offset + query.data.data.length, query.data.total)} of{' '}
                {query.data.total}
              </span>
              <Button
                variant="secondary"
                disabled={offset + PAGE_SIZE >= query.data.total || query.isFetching}
                onClick={() => setOffset((current) => current + PAGE_SIZE)}
              >
                Next page
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
      <Button className="w-fit" variant="secondary" onClick={() => void query.refetch()} disabled={query.isFetching}>
        Refresh servers
      </Button>

      <RequestableServersSection />
    </section>
  );
};
