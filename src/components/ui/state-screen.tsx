import type { ReactNode } from 'react';
import { PageHeading } from './page-heading';

type StateScreenProps = {
  kicker: string;
  title: string;
  description?: string;
  children: ReactNode;
};

/** Centered full-page state used for compatibility, session and panel errors. */
export const StateScreen = ({ kicker, title, description, children }: StateScreenProps): React.JSX.Element => (
  <main className="pwa-state-page">
    <section className="pwa-state-card">
      <PageHeading kicker={kicker} title={title} description={description} />
      <div className="pwa-state-body">{children}</div>
    </section>
  </main>
);
