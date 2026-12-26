import { InstanceRegistry, type PanelInstance } from '@/instances/instance-registry';
import { DEV_MOCK_PANEL_ID, getDevMockInstance } from './dev-mock';

/** Keeps the dev mock first and never persists it in the real IndexedDB registry. */
export class DevMockRegistry extends InstanceRegistry {
  async list(): Promise<PanelInstance[]> {
    const real = await super.list();
    return [getDevMockInstance(), ...real];
  }

  async get(id: string): Promise<PanelInstance | undefined> {
    if (id === DEV_MOCK_PANEL_ID) {
      return getDevMockInstance();
    }
    return super.get(id);
  }

  async markUsed(id: string): Promise<PanelInstance> {
    if (id === DEV_MOCK_PANEL_ID) {
      return getDevMockInstance();
    }
    return super.markUsed(id);
  }

  async remove(id: string): Promise<void> {
    if (id === DEV_MOCK_PANEL_ID) {
      return;
    }
    await super.remove(id);
  }
}
