import { Link, Outlet } from 'react-router';
import { Brand } from './ui/brand';

/** Registry-level frame for saved panels, add-panel and compatibility routes. */
export const AppFrame = (): React.JSX.Element => (
  <div className="min-h-screen">
    <header className="pwa-app-header">
      <div className="pwa-header-inner">
        <div className="pwa-header-brand">
          <Brand />
        </div>
        <div className="pwa-header-actions">
          <Link className="pwa-header-link" to="/compatibility">
            Compatibility
          </Link>
          <Link className="mp-button mp-button-primary pwa-header-add" to="/add">
            Add panel
          </Link>
        </div>
      </div>
    </header>
    <main className="pwa-registry-main">
      <Outlet />
    </main>
  </div>
);
