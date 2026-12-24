import { useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { BackendApiError, getApiErrorMessage } from '@/api/errors';
import { panelKeys } from '@/api/query-keys';
import { usePanelSession } from '@/auth/panel-session-context';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { PageHeading } from '@/components/ui/page-heading';

export const AccountPage = (): React.JSX.Element => {
  const { panel, client, state, notifyProfileChanged } = usePanelSession();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState(state.kind === 'authenticated' ? state.profile.username : '');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (state.kind !== 'authenticated' || panel === null || client === null) {
    return <Alert kind="warning">Sign in to manage your account.</Alert>;
  }

  const submit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await client.updateProfile(username);
      setFeedback('Profile saved.');
    } catch (nextError) {
      if (nextError instanceof BackendApiError && nextError.status === 400) {
        setFeedback('No profile changes were needed.');
      } else {
        setError(getApiErrorMessage(nextError));
        return;
      }
    } finally {
      setBusy(false);
    }
    await queryClient.invalidateQueries({ queryKey: panelKeys.profile(panel) });
    await queryClient.invalidateQueries({ queryKey: panelKeys.userRoot(panel, state.profile.id) });
    notifyProfileChanged();
  };

  return (
    <section className="pwa-page-stack" aria-labelledby="account-heading">
      <div className="pwa-overview-head">
        <PageHeading
          id="account-heading"
          kicker="[ ACCOUNT ]"
          title="Account"
          description="Profile details for this panel."
        />
        <Link
          className="mp-button mp-button-secondary inline-flex w-fit items-center px-4 py-2 no-underline"
          to="security"
        >
          Security &amp; sessions
        </Link>
      </div>

      {error ? <Alert kind="error" role="alert">{error}</Alert> : null}
      {feedback ? <Alert kind="success" role="status">{feedback}</Alert> : null}

      <dl className="pwa-fact-grid">
        <div className="pwa-fact">
          <dt>Username</dt>
          <dd>{state.profile.username}</dd>
        </div>
        <div className="pwa-fact">
          <dt>Email</dt>
          <dd>This panel does not include email in its session profile.</dd>
        </div>
      </dl>

      <form className="pwa-add-panel max-w-xl" onSubmit={(event) => void submit(event)}>
        <div>
          <p className="pwa-panel-kicker">[ PROFILE ]</p>
          <h2 className="pwa-panel-title">Update this account</h2>
        </div>
        <Field
          id="account-username"
          label="Username"
          autoComplete="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          required
        />
        <Button className="w-fit" type="submit" loading={busy}>
          Save username
        </Button>
      </form>
    </section>
  );
};
