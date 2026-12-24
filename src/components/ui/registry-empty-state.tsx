import { Link } from 'react-router';

/** Empty registry state shown when the device has no saved real panels. */
export const RegistryEmptyState = (): React.JSX.Element => (
  <div className="pwa-empty-state">
    <span className="pwa-empty-glyph" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor">
        <path d="M2 2h12v4H2zM2 7h12v4H2zM2 12h12v2H2z" />
      </svg>
    </span>
    <div className="pwa-empty-copy">
      <p className="pwa-panel-kicker">[ EMPTY REGISTRY ]</p>
      <h3 className="pwa-empty-title">No saved panels yet</h3>
      <p className="pwa-empty-description">
        Add a public HTTPS backend origin to probe /api/info and keep its connection metadata on
        this device.
      </p>
    </div>
    <Link className="mp-button mp-button-primary pwa-empty-action" to="/add">
      Add a backend
    </Link>
  </div>
);
