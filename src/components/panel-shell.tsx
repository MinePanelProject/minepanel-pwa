import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, matchPath, NavLink, Outlet, useLocation } from 'react-router';
import { getProbeErrorMessage } from '@/api/errors';
import { usePanelSession, type SessionProblem } from '@/auth/panel-session-context';
import { PasswordChangePage } from '@/pages/panel/password-change-page';
import { SignInPage } from '@/pages/panel/sign-in-page';
import { TwoFactorPage } from '@/pages/panel/two-factor-page';
import { Brand } from './ui/brand';
import { Alert } from './ui/alert';
import { Button } from './ui/button';
import { Spinner } from './ui/spinner';
import { StateScreen } from './ui/state-screen';

type PanelShellProps = { children?: ReactNode; panelLabel?: string };

type NavigationProps = { admin: boolean; onNavigate?: () => void };

const Navigation = ({ admin, onNavigate }: NavigationProps): React.JSX.Element => (
  <nav aria-label="Panel navigation" className="pwa-nav">
    <SideNavItem to="." end onNavigate={onNavigate}>
      Overview
    </SideNavItem>
    <SideNavItem to="servers" onNavigate={onNavigate}>
      Servers
    </SideNavItem>
    <SideNavItem to="account" onNavigate={onNavigate}>
      Account
    </SideNavItem>
    {admin ? (
      <SideNavItem to="administration" onNavigate={onNavigate}>
        Administration
      </SideNavItem>
    ) : null}
  </nav>
);

const SideNavItem = ({
  to,
  end,
  onNavigate,
  children,
}: {
  to: string;
  end?: boolean;
  onNavigate?: () => void;
  children: ReactNode;
}): React.JSX.Element => (
  <NavLink
    end={end}
    className={({ isActive }) => `pwa-nav-item ${isActive ? 'is-active' : ''}`}
    to={to}
    onClick={onNavigate}
  >
    <span className="pwa-nav-marker" aria-hidden="true" />
    {children}
  </NavLink>
);

const BottomNavLink = ({
  to,
  end,
  icon,
  children,
}: {
  to: string;
  end?: boolean;
  icon: ReactNode;
  children: ReactNode;
}): React.JSX.Element => (
  <NavLink end={end} className={({ isActive }) => `pwa-bottom-item ${isActive ? 'is-active' : ''}`} to={to}>
    {icon}
    <span>{children}</span>
  </NavLink>
);

const OverviewIcon = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
    <path d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z" />
  </svg>
);

const ServersIcon = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
    <path d="M2 2h12v3H2zM2 6h12v3H2zM2 10h12v3H2z" />
  </svg>
);

const AccountIcon = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
    <path d="M8 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM2 14c0-3 2.4-5 6-5s6 2 6 5z" />
  </svg>
);

const MenuIcon = (): React.JSX.Element => (
  <svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor" aria-hidden="true">
    <rect x="2" y="3" width="16" height="3" />
    <rect x="2" y="9" width="16" height="3" />
    <rect x="2" y="15" width="16" height="3" />
  </svg>
);

const CloseIcon = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
    <path d="M2 2h3v2h2v2h2V4h2V2h3v3h-2v2h-2v2h2v2h2v3h-3v-2H9v-2H7v2H5v2H2v-3h2V9h2V7H4V5H2z" />
  </svg>
);

const BlockedScreen = ({
  title,
  children,
  onReturn,
}: {
  title: string;
  children: ReactNode;
  onReturn: () => void;
}): React.JSX.Element => (
  <StateScreen kicker="[ ACCOUNT ]" title={title}>
    <div className="pwa-state-copy">{children}</div>
    <div className="pwa-state-actions">
      <Button onClick={onReturn}>Return to sign in</Button>
    </div>
  </StateScreen>
);

const CompatibilityScreen = ({
  problem,
  onRetry,
}: {
  problem: Extract<SessionProblem, { kind: 'incompatible' }>;
  onRetry: () => void;
}): React.JSX.Element => {
  const copy =
    problem.subject === 'browser' && problem.reason === 'insecure-context'
      ? 'MinePanel hosted authentication requires a secure HTTPS browser context.'
      : problem.subject === 'browser'
        ? 'This browser does not provide the cross-tab locking MinePanel uses to keep session refreshes safe.'
        : problem.reason === 'unsupported-protocol'
          ? 'This panel reports a MinePanel protocol version that this dashboard does not support. Update the panel to a compatible backend version.'
          : 'This panel does not advertise the partitioned-cookie hosted authentication capability required by the hosted dashboard. Update or verify the backend deployment.';

  return (
    <StateScreen
      kicker={problem.subject === 'browser' ? '[ BROWSER COMPATIBILITY ]' : '[ PANEL COMPATIBILITY ]'}
      title={problem.subject === 'browser' ? 'Browser not supported' : 'Panel not compatible'}
      description="The hosted dashboard stopped before any authenticated request was made."
    >
      <Alert kind="warning">{copy}</Alert>
      <div className="pwa-state-actions">
        <Link className="mp-button mp-button-secondary inline-flex items-center px-4 py-2 no-underline" to="/compatibility">
          Learn more
        </Link>
        <Button variant="secondary" onClick={onRetry}>
          Retry
        </Button>
        <Link className="mp-button mp-button-secondary inline-flex items-center px-4 py-2 no-underline" to="/">
          Back to panels
        </Link>
      </div>
    </StateScreen>
  );
};

export const PanelShell = ({ children, panelLabel }: PanelShellProps): React.JSX.Element => {
  const { panel, info, state, signOut, retryRestore, infoError } = usePanelSession();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerFocusRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();

  useEffect(() => {
    if (drawerOpen) {
      drawerFocusRef.current?.focus();
    }
  }, [drawerOpen]);

  const isSetupRoute = matchPath({ path: '/panel/:instanceId/setup' }, location.pathname) !== null;
  const content = children ?? <Outlet />;

  if (state.kind === 'loading') {
    return (
      <main className="grid min-h-64 place-items-center">
        <span className="flex items-center gap-3 text-ink-muted">
          <Spinner />
          Restoring panel session
        </span>
      </main>
    );
  }
  if (state.kind === 'anonymous') {
    return <main className="p-4 sm:p-8">{isSetupRoute ? <Outlet /> : <SignInPage />}</main>;
  }
  if (state.kind === 'two-factor-pending') {
    return (
      <main className="p-4 sm:p-8">
        <TwoFactorPage />
      </main>
    );
  }
  if (state.kind === 'password-change-required') {
    return (
      <main className="p-4 sm:p-8">
        <PasswordChangePage />
      </main>
    );
  }
  if (state.kind === 'account-pending') {
    return (
      <BlockedScreen title="Approval required" onReturn={() => void signOut()}>
        Your account is awaiting administrator approval. Return to sign in after an administrator approves it.
      </BlockedScreen>
    );
  }
  if (state.kind === 'account-banned') {
    return (
      <BlockedScreen title="Account unavailable" onReturn={() => void signOut()}>
        This account cannot access the panel. Contact the panel administrator if you need help.
      </BlockedScreen>
    );
  }
  if (state.kind === 'error') {
    if (state.problem.kind === 'incompatible') {
      return <CompatibilityScreen problem={state.problem} onRetry={retryRestore} />;
    }
    const expired = state.problem.kind === 'expired';
    const message =
      state.problem.kind === 'offline'
        ? getProbeErrorMessage(infoError)
        : expired
          ? 'Your browser session is no longer valid. Sign in again.'
          : state.problem.kind === 'hosted-origin-forbidden'
            ? 'This panel rejected the hosted dashboard origin. Verify its public HTTPS and CORS configuration.'
            : 'This saved panel did not return a compatible MinePanel response.';
    return (
      <StateScreen kicker="[ SESSION ]" title={expired ? 'Session expired' : 'Panel unavailable'}>
        <Alert kind="error">{message}</Alert>
        <div className="pwa-state-actions">
          <Button onClick={retryRestore}>{expired ? 'Try sign in again' : 'Retry connection'}</Button>
        </div>
      </StateScreen>
    );
  }

  const admin = state.profile.role === 'ADMIN';
  const label =
    panelLabel?.trim() || info?.name.trim() || (panel ? new URL(panel.origin).hostname : 'Selected panel');

  return (
    <div className="pwa-panel-app">
      <aside className="pwa-sidebar">
        <div className="pwa-sidebar-brand">
          <Brand />
        </div>
        <div className="pwa-sidebar-panel">
          <p className="pwa-sidebar-panel-label">{label}</p>
          <p className="pwa-sidebar-origin">{panel?.origin}</p>
        </div>
        <Navigation admin={admin} />
        <div className="pwa-sidebar-foot">
          <p className="pwa-sidebar-user">{state.profile.username}</p>
          <p className="pwa-sidebar-role">{state.profile.role}</p>
          <Button variant="secondary" className="w-full" onClick={() => void signOut()}>
            Sign out
          </Button>
          <Link className="pwa-sidebar-back" to="/">
            Back to panels
          </Link>
        </div>
      </aside>

      <div className="pwa-panel-content">
        <header className="pwa-mobile-header">
          <div className="pwa-mobile-brand">
            <Brand compact />
          </div>
          <Button
            variant="secondary"
            className="pwa-menu-button"
            onClick={() => setDrawerOpen(true)}
            aria-expanded={drawerOpen}
            aria-controls="panel-mobile-navigation"
            aria-label="Open navigation"
          >
            <MenuIcon />
          </Button>
          <div className="pwa-mobile-context">
            <span className="pwa-mobile-panel">{label}</span>
            <span className="pwa-mobile-origin">{panel?.origin}</span>
          </div>
        </header>

        {drawerOpen ? (
          <div
            className="pwa-mobile-drawer"
            id="panel-mobile-navigation"
            role="dialog"
            aria-modal="true"
            aria-label="Panel navigation"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setDrawerOpen(false);
              }
            }}
          >
            <div className="pwa-mobile-drawer-head">
              <Brand />
              <Button
                variant="secondary"
                ref={drawerFocusRef}
                className="pwa-menu-button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation"
              >
                <CloseIcon />
              </Button>
            </div>
            <div className="pwa-sidebar-panel">
              <p className="pwa-sidebar-panel-label">{label}</p>
              <p className="pwa-sidebar-origin">{panel?.origin}</p>
            </div>
            <div className="pwa-mobile-drawer-nav">
              <Navigation admin={admin} onNavigate={() => setDrawerOpen(false)} />
            </div>
            <div className="pwa-sidebar-foot">
              <p className="pwa-sidebar-user">{state.profile.username}</p>
              <p className="pwa-sidebar-role">{state.profile.role}</p>
              <Button variant="secondary" className="w-full" onClick={() => void signOut()}>
                Sign out
              </Button>
              <Link className="pwa-sidebar-back" to="/" onClick={() => setDrawerOpen(false)}>
                Back to panels
              </Link>
            </div>
          </div>
        ) : null}

        <main className="pwa-panel-main">{content}</main>

        <nav className="pwa-bottom-nav" aria-label="Quick panel navigation">
          <BottomNavLink to="." end icon={<OverviewIcon />}>
            Overview
          </BottomNavLink>
          <BottomNavLink to="servers" icon={<ServersIcon />}>
            Servers
          </BottomNavLink>
          <BottomNavLink to="account" icon={<AccountIcon />}>
            Account
          </BottomNavLink>
        </nav>
      </div>
    </div>
  );
};
