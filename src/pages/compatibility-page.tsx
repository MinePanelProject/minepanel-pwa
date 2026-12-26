import { Link } from 'react-router';
import { PageHeading } from '@/components/ui/page-heading';

export const CompatibilityPage = (): React.JSX.Element => (
  <article className="pwa-workspace">
    <PageHeading
      kicker="[ HOSTED BROWSER REQUIREMENTS ]"
      title="MinePanel compatibility"
      description="MinePanel is a hosted PWA that connects your browser directly to a self-hosted panel. When those services are on different sites, the browser must provide secure cross-site session features."
    />

    <div className="pwa-info-grid">
      <section className="pwa-info-card" aria-labelledby="hosted-auth-heading">
        <p className="pwa-panel-kicker">[ COOKIES ]</p>
        <h2 className="pwa-block-title" id="hosted-auth-heading">
          How hosted sign-in stays safe
        </h2>
        <p className="pwa-prose">
          Sign-in and session cookies are <strong>HttpOnly</strong>, so application JavaScript cannot
          read session tokens. The backend marks hosted cookies as{' '}
          <strong>Secure; SameSite=None; Partitioned</strong>. The browser isolates those cookies to the
          MinePanel top-level site, allowing the dashboard to connect directly without relying on
          globally shared third-party cookies.
        </p>
      </section>

      <section className="pwa-info-card" aria-labelledby="locks-heading">
        <p className="pwa-panel-kicker">[ CROSS-TAB SAFETY ]</p>
        <h2 className="pwa-block-title" id="locks-heading">
          Why Web Locks are required
        </h2>
        <p className="pwa-prose">
          Multiple tabs can try to refresh the same rotating session at once. MinePanel uses the
          browser&apos;s Web Locks feature to coordinate those refreshes and prevent tabs from racing
          the same session authority.
        </p>
      </section>

      <section className="pwa-info-card" aria-labelledby="supported-heading">
        <p className="pwa-panel-kicker">[ SUPPORTED SETUP ]</p>
        <h2 className="pwa-block-title" id="supported-heading">
          What to use
        </h2>
        <ul className="pwa-info-list">
          <li>An up-to-date stable release of a major browser.</li>
          <li>The hosted PWA loaded over HTTPS.</li>
          <li>A browser-trusted public HTTPS origin for the panel.</li>
          <li>An updated MinePanel backend when its compatibility check fails.</li>
        </ul>
        <p className="pwa-prose">
          MinePanel cannot currently guarantee support for old browsers without these web-platform
          features, arbitrary embedded WebViews, browser-untrusted HTTP endpoints, or arbitrary
          private and LAN origins from the hosted app. The PWA can verify the backend&apos;s advertised
          protocol and hosted-auth capability, but it cannot independently prove an HttpOnly
          partitioned-cookie exchange for every backend origin.
        </p>
      </section>

      <section className="pwa-info-card" aria-labelledby="privacy-heading">
        <p className="pwa-panel-kicker">[ PRIVACY ]</p>
        <h2 className="pwa-block-title" id="privacy-heading">
          Privacy and security
        </h2>
        <p className="pwa-prose">
          MinePanel intentionally keeps normal web session tokens in HttpOnly cookies instead of
          exposing them to application JavaScript. There is currently no alternate token-based
          hosted-auth fallback for an unsupported browser environment.
        </p>
      </section>
    </div>

    <nav className="pwa-state-actions" aria-label="Compatibility navigation">
      <Link className="mp-button mp-button-primary inline-flex items-center px-4 py-2 no-underline" to="/">
        Back to panels
      </Link>
      <a
        className="mp-button mp-button-secondary inline-flex items-center px-4 py-2 no-underline"
        href="https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Set-Cookie#partitioned_cookie"
        target="_blank"
        rel="noreferrer"
      >
        CHIPS reference
      </a>
      <a
        className="mp-button mp-button-secondary inline-flex items-center px-4 py-2 no-underline"
        href="https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API"
        target="_blank"
        rel="noreferrer"
      >
        Web Locks reference
      </a>
    </nav>
  </article>
);
