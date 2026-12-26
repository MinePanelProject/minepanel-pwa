import { AddPanelForm } from '@/components/add-panel-form';
import { PageHeading } from '@/components/ui/page-heading';

export const AddPanelPage = (): React.JSX.Element => (
  <section className="mx-auto max-w-2xl">
    <PageHeading
      kicker="[ ADD BACKEND ]"
      title="Connect a panel"
      description="Enter a browser-trusted public HTTPS origin. MinePanel probes its public panel-info endpoint before saving non-secret connection metadata on this device."
    />
    <div className="pwa-add-panel pwa-add-panel--page mt-8">
      <AddPanelForm />
    </div>
  </section>
);
