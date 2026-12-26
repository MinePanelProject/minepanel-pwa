import { type ReactNode, useState } from 'react';
import { DevMockRegistry } from '@/dev/dev-mock-registry';
import { shouldUseDevMock } from '@/dev/dev-mock';
import { InstanceRegistry } from './instance-registry';
import { InstanceRegistryContext } from './instance-registry-context';

type InstanceProviderProps = {
  children: ReactNode;
};

export const InstanceProvider = ({ children }: InstanceProviderProps): ReactNode => {
  const [registry] = useState(() =>
    shouldUseDevMock() ? new DevMockRegistry() : new InstanceRegistry(),
  );

  return <InstanceRegistryContext.Provider value={registry}>{children}</InstanceRegistryContext.Provider>;
};

