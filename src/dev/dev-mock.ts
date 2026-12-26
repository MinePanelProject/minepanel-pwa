import type { SystemStats } from '@/api/types';
import type { PanelInstance } from '@/instances/instance-registry';

export const DEV_MOCK_PANEL_ID = 'dev-mock-panel';

export const DEV_MOCK_STATS: SystemStats = {
  totalRamMb: 16_384,
  usedRamMb: 6_553,
  freeDiskMb: 186_368,
  cpuCount: 8,
};

export const shouldUseDevMock = (): boolean =>
  import.meta.env.DEV && import.meta.env.MODE !== 'test';

const devMockOrigin = (): string => {
  const port = typeof window !== 'undefined' && window.location.port ? `:${window.location.port}` : '';
  return `http://localhost${port}`;
};

export const getDevMockInstance = (): PanelInstance => ({
  id: DEV_MOCK_PANEL_ID,
  origin: devMockOrigin(),
  label: 'Stonepine Survival',
  createdAt: '2026-01-01T00:00:00.000Z',
  lastUsedAt: '2026-01-01T00:00:00.000Z',
});
