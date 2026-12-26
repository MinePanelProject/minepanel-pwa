import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { BackendClient } from '@/api/backend-client';
import { getProbeErrorMessage } from '@/api/errors';
import { OriginValidationError, validatePanelOrigin } from '@/instances/origin-validation';
import { useInstanceRegistry } from '@/instances/use-instance-registry';
import type { PanelInstance } from '@/instances/instance-registry';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';

/** Shared probe-and-save form used by the registry workspace and /add. */
export const AddPanelForm = (): React.JSX.Element => {
  const registry = useInstanceRegistry();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [origin, setOrigin] = useState('');
  const [error, setError] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submitPanel = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError(undefined);

    let canonicalOrigin: string;

    try {
      canonicalOrigin = validatePanelOrigin(origin);
    } catch (validationError) {
      setError(
        validationError instanceof OriginValidationError
          ? validationError.message
          : 'Enter a valid MinePanel origin.',
      );
      return;
    }

    setIsSubmitting(true);

    try {
      try {
        const client = new BackendClient(canonicalOrigin);
        await client.getInfo();
      } catch (probeError) {
        setError(getProbeErrorMessage(probeError));
        return;
      }

      let instance: PanelInstance;
      try {
        instance = await registry.add({ origin: canonicalOrigin });
      } catch (saveError) {
        setError(
          saveError instanceof Error && saveError.message === 'This panel is already saved.'
            ? saveError.message
            : 'The panel responded correctly, but it could not be saved on this device.',
        );
        return;
      }

      try {
        await queryClient.invalidateQueries({ queryKey: ['instances'] });
        await navigate(`/panel/${instance.id}`);
      } catch {
        setError('The panel was saved, but it could not be opened. Refresh this page to continue.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form className="pwa-add-form" onSubmit={(event) => void submitPanel(event)}>
      <Field
        id="panel-origin"
        name="panel-origin"
        label="Panel origin"
        placeholder="https://panel.example.com"
        value={origin}
        autoComplete="url"
        inputMode="url"
        onChange={(event) => setOrigin(event.target.value)}
        hint="Public HTTPS host only. No path, query, credentials or literal IP."
        error={error}
      />
      <Button className="w-full" disabled={isSubmitting} type="submit">
        {isSubmitting ? 'Checking panel…' : 'Check and save panel'}
      </Button>
    </form>
  );
};
