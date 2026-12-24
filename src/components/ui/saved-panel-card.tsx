import type { PanelInstance } from '@/instances/instance-registry';

type SavedPanelCardProps = {
  instance: PanelInstance;
  devMock?: boolean;
  onOpen: (id: string) => void;
  onRemove: (id: string) => void;
};

const openMeta = (instance: PanelInstance): string => {
  const opened = new Date(instance.lastUsedAt);
  if (Number.isNaN(opened.getTime())) {
    return 'Not opened yet';
  }
  return `Last opened ${opened.toLocaleDateString()}`;
};

/** Saved backend row in the local registry workspace. */
export const SavedPanelCard = ({
  instance,
  devMock = false,
  onOpen,
  onRemove,
}: SavedPanelCardProps): React.JSX.Element => {
  const label = instance.label?.trim();
  const title = label || instance.origin;
  const transport = instance.origin.startsWith('https://') ? 'HTTPS' : 'Development';

  return (
    <article className="pwa-saved-panel">
      <div className="pwa-saved-top">
        <div className="pwa-saved-identity">
          <span className="pwa-panel-glyph" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor">
              <path d="M2 2h12v4H2zM2 7h12v4H2zM2 12h12v2H2z" />
            </svg>
          </span>
          <div className="pwa-saved-copy">
            <h2 className="pwa-saved-name">{title}</h2>
            {label ? <p className="pwa-saved-origin">{instance.origin}</p> : null}
          </div>
        </div>
        <span className="pwa-local-tag">{devMock ? 'DEV MOCK' : 'SAVED'}</span>
      </div>
      <p className="pwa-saved-meta">{devMock ? 'In-memory dev mock backend' : openMeta(instance)}</p>
      <div className="pwa-saved-foot">
        <span className="pwa-saved-detail">Protocol 1 · {transport}</span>
        <div className="pwa-saved-actions">
          <button
            className="pwa-open-link"
            type="button"
            onClick={() => onOpen(instance.id)}
            aria-label={`Open ${title}`}
          >
            Open panel
            <svg
              viewBox="0 0 16 16"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="square"
              aria-hidden="true"
            >
              <path d="M2 8h12M9 3l5 5-5 5" />
            </svg>
          </button>
          {devMock ? null : (
            <button
              className="pwa-remove-button"
              type="button"
              onClick={() => onRemove(instance.id)}
              aria-label={`Remove ${title}`}
            >
              Remove
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
