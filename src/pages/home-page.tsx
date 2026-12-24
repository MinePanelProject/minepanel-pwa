import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { AddPanelForm } from '@/components/add-panel-form';
import { PageHeading } from '@/components/ui/page-heading';
import { RegistryEmptyState } from '@/components/ui/registry-empty-state';
import { SavedPanelCard } from '@/components/ui/saved-panel-card';
import { Spinner } from '@/components/ui/spinner';
import { DEV_MOCK_PANEL_ID, shouldUseDevMock } from '@/dev/dev-mock';
import { useInstanceRegistry } from '@/instances/use-instance-registry';

export const HomePage = (): React.JSX.Element => {
  const registry = useInstanceRegistry();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: instances = [], isLoading } = useQuery({
    queryKey: ['instances'],
    queryFn: () => registry.list(),
  });
  const devMockEnabled = shouldUseDevMock();
  const savedCount = instances.filter((instance) => instance.id !== DEV_MOCK_PANEL_ID).length;
  const workspaceMeta = isLoading
    ? 'LOADING LOCAL REGISTRY'
    : `${savedCount} LOCAL RECORD${savedCount === 1 ? '' : 'S'} · CONNECTION METADATA ONLY${devMockEnabled ? ' · 1 DEV MOCK' : ''}`;

  const removeInstance = async (id: string): Promise<void> => {
    await registry.remove(id);
    await queryClient.invalidateQueries({ queryKey: ['instances'] });
  };

  const openInstance = async (id: string): Promise<void> => {
    await registry.markUsed(id);
    await queryClient.invalidateQueries({ queryKey: ['instances'] });
    await navigate(`/panel/${id}`);
  };

  return (
    <div className="pwa-workspace">
      <header className="pwa-workspace-head">
        <PageHeading kicker="[ PANELS ]" title="Saved backends" />
        <p className="pwa-workspace-meta" aria-live="polite">
          {workspaceMeta}
        </p>
      </header>

      <div className="pwa-workspace-grid">
        <section className="pwa-saved-column" aria-labelledby="saved-panels-heading">
          <div className="pwa-list-head">
            <h2 className="pwa-list-title" id="saved-panels-heading">
              Your panels
            </h2>
            <span className="pwa-list-summary">Open or remove a saved origin</span>
          </div>
          {isLoading ? (
            <p className="pwa-loading-row">
              <Spinner /> Loading saved panels…
            </p>
          ) : instances.length === 0 ? (
            <RegistryEmptyState />
          ) : (
            <ul className="pwa-saved-list" aria-label="Saved MinePanel backends">
              {instances.map((instance) => (
                <li key={instance.id}>
                  <SavedPanelCard
                    instance={instance}
                    devMock={devMockEnabled && instance.id === DEV_MOCK_PANEL_ID}
                    onOpen={(id) => void openInstance(id)}
                    onRemove={(id) => void removeInstance(id)}
                  />
                </li>
              ))}
            </ul>
          )}
          <p className="pwa-local-note">
            Records are stored in IndexedDB on this device. Removing a record does not revoke backend
            sessions.
          </p>
        </section>

        <aside className="pwa-add-panel" aria-labelledby="add-panel-heading">
          <div>
            <p className="pwa-panel-kicker">[ ADD BACKEND ]</p>
            <h2 className="pwa-panel-title" id="add-panel-heading">
              Connect a panel
            </h2>
          </div>
          <p className="pwa-panel-description">
            Enter a browser-trusted public HTTPS origin. MinePanel probes its public panel-info
            endpoint before saving connection metadata on this device.
          </p>
          <AddPanelForm />
          <p className="pwa-panel-foot">
            Localhost is available only in development builds. The panel must advertise protocol 1
            and partitioned cookies.
          </p>
        </aside>
      </div>
    </div>
  );
};
