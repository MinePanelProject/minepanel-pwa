import type { Server, ServerProvider, ServerStatus } from '@/api/types';

type MockServer = Server;

const CREATED = '2026-01-01T00:00:00.000Z';

const panelInfo = {
  name: 'Stonepine Survival',
  version: '1.7.0',
  api: { protocolVersion: 1 },
  capabilities: {
    auth: { partitionedCookies: true, pkceAuthorizationCode: false, googleOAuth: false },
    realtime: { websocketTicket: false },
    servers: { requestableDiscovery: true },
  },
};

const profile = { id: 'dev-admin', username: 'Alex', role: 'ADMIN' };

const publicUser = {
  id: 'dev-admin',
  email: 'alex@example.test',
  username: 'Alex',
  googleId: null,
  githubId: null,
  role: 'ADMIN',
  status: 'ACTIVE',
  totpEnabled: false,
  tempPasswordExpiresAt: null,
  mustChangePassword: false,
  minecraftUUID: null,
  minecraftName: 'AlexCraft',
  minecraftVerified: false,
  createdAt: CREATED,
  updatedAt: CREATED,
};

const makeServer = (
  id: string,
  name: string,
  provider: ServerProvider,
  version: string,
  port: number,
  status: ServerStatus,
  memoryLimitMb: number,
): MockServer => ({
  id,
  name,
  provider,
  version,
  port,
  status,
  maxPlayers: 20,
  difficulty: 'NORMAL',
  gamemode: 'SURVIVAL',
  pvp: true,
  memoryLimitMb,
  motd: null,
  levelSeed: null,
  onlineMode: true,
  viewDistance: 8,
  allowFlight: false,
  ownerId: 'dev-admin',
  accessType: 'OPEN',
  createdAt: CREATED,
  updatedAt: CREATED,
});

const initialServers: MockServer[] = [
  makeServer('dev-server-1', 'Stonepine Survival', 'PAPER', '1.21.4', 25565, 'RUNNING', 4096),
  makeServer('dev-server-2', 'Emberfall Creative', 'FABRIC', '1.20.6', 25566, 'STOPPED', 6144),
  makeServer('dev-server-3', 'Test Basin', 'VANILLA', '1.21.4', 25567, 'CREATING', 2048),
];

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const failure = (status: number, code: string, error: string): Response =>
  json({ statusCode: status, code, error }, status);

const lifecycleStatus = (action: string): ServerStatus | null => {
  if (action === 'start') return 'RUNNING';
  if (action === 'stop') return 'STOPPED';
  if (action === 'restart') return 'RUNNING';
  return null;
};

/**
 * Dev-only in-browser fetch implementation for the pinned mock panel. It never
 * touches the network and is only wired by PanelRoute when the dev mock is
 * enabled.
 */
export const createDevMockFetch = (): typeof fetch => {
  const servers = initialServers.map((server) => ({ ...server }));
  let nextServerId = servers.length + 1;

  return async (input, init = {}) => {
    if (init.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const request = input instanceof Request ? input : null;
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(rawUrl);
    const method = (init.method ?? request?.method ?? 'GET').toUpperCase();
    const path = url.pathname;

    if (path === '/api/info' && method === 'GET') return json(panelInfo);
    if (path === '/api/setup/status' && method === 'GET') {
      return json({ initialAdminCreated: true, nextStep: 'complete' });
    }
    if (path === '/api/auth/profile' && method === 'GET') return json(profile);
    if (path === '/api/auth/profile' && method === 'PATCH') return json(publicUser);
    if (path === '/api/auth/sessions' && method === 'GET') {
      return json([
        {
          id: 'dev-session',
          userId: 'dev-admin',
          createdAt: CREATED,
          expiresAt: '2026-12-31T00:00:00.000Z',
        },
      ]);
    }
    if ((path === '/api/auth/logout' || path === '/api/auth/logout-all') && method === 'POST') {
      return new Response(null, { status: 204 });
    }
    if (path === '/api/auth/refresh' && method === 'POST') {
      return new Response(null, { status: 204 });
    }

    if (path === '/api/servers' && method === 'GET') {
      const limit = Number(url.searchParams.get('limit') ?? servers.length);
      const offset = Number(url.searchParams.get('offset') ?? 0);
      return json({ data: servers.slice(offset, offset + limit), total: servers.length });
    }
    if (path === '/api/servers' && method === 'POST') {
      const body = typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
      const server = makeServer(
        `dev-server-${nextServerId++}`,
        String(body.name ?? 'New server'),
        (body.provider ?? 'VANILLA') as ServerProvider,
        String(body.version ?? '1.21.4'),
        Number(body.port ?? 25568),
        'STOPPED',
        Number(body.memoryLimitMb ?? 4096),
      );
      servers.push(server);
      return json(server, 201);
    }
    if (path === '/api/servers/requestable' && method === 'GET') {
      return json({ data: [], total: 0 });
    }
    const serverMatch = /^\/api\/servers\/([^/]+)(?:\/(start|stop|restart|access-requests|my-access-request))?$/.exec(
      path,
    );
    if (serverMatch) {
      const [, serverId, action] = serverMatch;
      const server = servers.find((candidate) => candidate.id === serverId);
      if (!server) return failure(404, 'ServerNotFound', 'Server not found.');
      if (action === undefined && method === 'GET') return json(server);
      if (action === undefined && method === 'DELETE') {
        servers.splice(servers.indexOf(server), 1);
        return new Response(null, { status: 202 });
      }
      const nextStatus = action ? lifecycleStatus(action) : null;
      if (action && nextStatus && method === 'POST') {
        server.status = nextStatus;
        return json(server);
      }
      if (action === 'access-requests' && method === 'GET') return json([]);
      if (action === 'my-access-request' && method === 'GET') {
        return failure(404, 'AccessRequestNotFound', 'No access request.');
      }
    }

    if (path === '/api/admin/users' && method === 'GET') return json([publicUser]);
    if (/^\/api\/admin\/users\/[^/]+\/permissions$/.test(path) && method === 'GET') return json([]);

    return failure(404, 'NotFound', 'Not Found');
  };
};
