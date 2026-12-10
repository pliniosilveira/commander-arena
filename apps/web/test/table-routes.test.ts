// The multiplayer tables API of the Worker (worker/tables/routes.ts, SPEC 4.5, issue 753) over the real Durable Object class with
// fake storage, an in-memory accounts database and a fake TURN service: only a signed-in host makes a table, every route wants the
// site's Origin, the host's socket carries the host's id and nothing the page forged, and TURN credentials are issued only for a
// table that exists, within the caps per table and per account. Also the daily caps' SQL over SQLite.
// SYNTHETIC: every id, token and credential here is made up.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, test } from 'vitest';
import { sha256Hex } from '../worker/accounts/crypto';
import { SESSION_MS } from '../worker/accounts/http';
import { D1AccountDb } from '../worker/accounts/store';
import { MAX_TURN_GRANTS_PER_TABLE } from '../worker/tables/relay';
import { handleTables, isTableId, type TableNamespace } from '../worker/tables/routes';
import {
  type DurableObjectStateLike,
  TableObject,
  USER_HEADER,
} from '../worker/tables/table-object';
import { TURN_TTL_SECONDS } from '../worker/tables/turn';
import {
  D1UsageDb,
  MAX_TABLES_PER_DAY,
  MAX_TURN_PER_DAY,
  MemoryUsageDb,
} from '../worker/tables/usage';
import { d1Over, MemoryAccountDb, ORIGIN, testConfig } from './account-fakes';

const T0 = Date.UTC(2026, 11, 1);
const TOKEN = 'synthetic-session-token-0001';
const HOST_USER = 'user-host-1';
const ICE = [{ urls: 'turn:turn.example.test:3478', username: 'u', credential: 'c' }];

function fakeState(): DurableObjectStateLike {
  const data = new Map<string, unknown>();
  return {
    storage: {
      get: async <T>(key: string) => data.get(key) as T | undefined,
      put: async (key, value) => {
        data.set(key, value);
      },
      deleteAll: async () => data.clear(),
      setAlarm: async () => undefined,
      deleteAlarm: async () => undefined,
    },
    acceptWebSocket: () => undefined,
    getWebSockets: () => [],
  };
}

/** The tables' namespace: one real `TableObject` per id; a WebSocket request is recorded, not opened (Node has no `WebSocketPair`). */
function fakeNamespace() {
  const objects = new Map<string, TableObject>();
  const sockets: Request[] = [];
  const namespace: TableNamespace = {
    idFromName: (name) => name,
    get: (id) => ({
      fetch: async (request) => {
        if (new URL(request.url).pathname === '/ws') {
          sockets.push(request);
          return new Response('socket', { status: 200 });
        }
        const key = String(id);
        const object = objects.get(key) ?? new TableObject(fakeState());
        objects.set(key, object);
        return object.fetch(request);
      },
    }),
  };
  return { namespace, sockets };
}

async function setup(options: { turn?: boolean } = {}) {
  const db = new MemoryAccountDb();
  db.users.set(HOST_USER, { displayName: 'Bea', createdAt: T0 });
  db.identities.set('github/1', HOST_USER);
  await db.createSession(await sha256Hex(TOKEN), {
    userId: HOST_USER,
    expiresAt: T0 + SESSION_MS,
    createdAt: T0,
  });
  const turnCalls: { url: string; init: RequestInit }[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    turnCalls.push({ url, init });
    return new Response(JSON.stringify({ iceServers: ICE }), { status: 201 });
  };
  const usage = new MemoryUsageDb();
  const { namespace, sockets } = fakeNamespace();
  const config = {
    accounts: testConfig(db, fetch, () => T0),
    tables: namespace,
    usage,
    turnKey: options.turn === false ? null : { id: 'key-id-1', token: 'key-token-1' },
  };
  const call = (
    path: string,
    init: {
      method?: string;
      signedIn?: boolean;
      origin?: string | null;
      headers?: Record<string, string>;
    } = {},
  ) => {
    const headers = new Headers(init.headers);
    const origin = init.origin === undefined ? ORIGIN : init.origin;
    if (origin !== null) headers.set('origin', origin);
    if (init.signedIn) headers.set('cookie', `__Host-ca_session=${TOKEN}`);
    return handleTables(
      new Request(`${ORIGIN}${path}`, { method: init.method ?? 'GET', headers }),
      config,
    );
  };
  const create = async () => {
    const answer = await call('/api/tables', { method: 'POST', signedIn: true });
    expect(answer.status).toBe(201);
    return ((await answer.json()) as { id: string }).id;
  };
  return { call, create, usage, sockets, turnCalls };
}

describe('making a table', () => {
  test('a signed-in host gets an id; nobody else does', async () => {
    const t = await setup();
    expect((await t.call('/api/tables', { method: 'POST' })).status).toBe(401);
    expect(
      (await t.call('/api/tables', { method: 'POST', signedIn: true, origin: 'https://evil.test' }))
        .status,
    ).toBe(403);
    expect(
      (await t.call('/api/tables', { method: 'POST', signedIn: true, origin: null })).status,
    ).toBe(403);
    expect(isTableId(await t.create())).toBe(true);
  });

  test('at most MAX_TABLES_PER_DAY tables a day per account', async () => {
    const t = await setup();
    t.usage.counts.set(`${HOST_USER}/table/${Math.floor(T0 / 86_400_000)}`, MAX_TABLES_PER_DAY);
    expect((await t.call('/api/tables', { method: 'POST', signedIn: true })).status).toBe(429);
  });

  test('no tables on another host', async () => {
    const t = await setup();
    const answer = await handleTables(new Request('https://preview.example.test/api/tables'), null);
    expect(answer.status).toBe(404);
    expect((await t.call('/api/tables/short/ws')).status).toBe(404);
  });
});

describe('a page’s socket', () => {
  const ws = { upgrade: 'websocket' };
  const peer = 'peer-000000000001';

  test('a guest needs no account; the host needs its session; the Origin is checked', async () => {
    const t = await setup();
    const id = await t.create();
    expect((await t.call(`/api/tables/${id}/ws?role=guest&peer=${peer}`)).status).toBe(426);
    expect(
      (
        await t.call(`/api/tables/${id}/ws?role=guest&peer=${peer}`, {
          headers: ws,
          origin: 'https://evil.test',
        })
      ).status,
    ).toBe(403);
    expect(
      (await t.call(`/api/tables/${id}/ws?role=host&peer=${peer}`, { headers: ws })).status,
    ).toBe(401);
    expect(
      (await t.call(`/api/tables/${id}/ws?role=king&peer=${peer}`, { headers: ws })).status,
    ).toBe(400);
    expect(
      (await t.call(`/api/tables/${id}/ws?role=guest&peer=${peer}`, { headers: ws })).status,
    ).toBe(200);
    expect(t.sockets).toHaveLength(1);
  });

  test('the object hears the host’s id from the Worker only, never the page’s copy or the cookie', async () => {
    const t = await setup();
    const id = await t.create();
    await t.call(`/api/tables/${id}/ws?role=guest&peer=${peer}`, {
      headers: { ...ws, [USER_HEADER]: HOST_USER },
      signedIn: true,
    });
    await t.call(`/api/tables/${id}/ws?role=host&peer=${peer}`, {
      headers: { ...ws, [USER_HEADER]: 'forged' },
      signedIn: true,
    });
    const [guest, host] = t.sockets;
    expect(guest?.headers.get(USER_HEADER)).toBeNull();
    expect(guest?.headers.get('cookie')).toBeNull();
    expect(host?.headers.get(USER_HEADER)).toBe(HOST_USER);
    expect(host?.headers.get('cookie')).toBeNull();
    expect(new URL(host?.url ?? '').search).toBe(`?role=host&peer=${peer}`);
  });
});

describe('TURN credentials', () => {
  test('issued for a table that exists, with the key in the header and a short life', async () => {
    const t = await setup();
    const id = await t.create();
    expect((await t.call(`/api/tables/${id}/turn`)).status).toBe(405);
    expect((await t.call(`/api/tables/AAAAAAAAAAAAAAAA/turn`, { method: 'POST' })).status).toBe(
      404,
    );
    expect(t.turnCalls).toHaveLength(0);
    const answer = await t.call(`/api/tables/${id}/turn`, { method: 'POST' });
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ iceServers: ICE });
    const [made] = t.turnCalls;
    expect(made?.url).toBe(
      'https://rtc.live.cloudflare.com/v1/turn/keys/key-id-1/credentials/generate-ice-servers',
    );
    expect(new Headers(made?.init.headers).get('authorization')).toBe('Bearer key-token-1');
    expect(JSON.parse(String(made?.init.body))).toEqual({ ttl: TURN_TTL_SECONDS });
  });

  test('the cap per table, then the cap per account', async () => {
    const t = await setup();
    const id = await t.create();
    for (let i = 0; i < MAX_TURN_GRANTS_PER_TABLE; i++) {
      expect((await t.call(`/api/tables/${id}/turn`, { method: 'POST' })).status).toBe(200);
    }
    expect((await t.call(`/api/tables/${id}/turn`, { method: 'POST' })).status).toBe(429);

    const other = await t.create();
    t.usage.counts.set(`${HOST_USER}/turn/${Math.floor(T0 / 86_400_000)}`, MAX_TURN_PER_DAY);
    expect((await t.call(`/api/tables/${other}/turn`, { method: 'POST' })).status).toBe(429);
  });

  test('no relay without the two secrets', async () => {
    const t = await setup({ turn: false });
    const id = await t.create();
    expect((await t.call(`/api/tables/${id}/turn`, { method: 'POST' })).status).toBe(503);
    expect(t.turnCalls).toHaveLength(0);
  });
});

describe('a table’s status', () => {
  test('a POST from the site: 404 for no table, else whether the host is here and there is room', async () => {
    const t = await setup();
    const id = await t.create();
    expect((await t.call(`/api/tables/${id}/status`)).status).toBe(405);
    expect(
      (await t.call(`/api/tables/${id}/status`, { method: 'POST', origin: null })).status,
    ).toBe(403);
    expect((await t.call('/api/tables/AAAAAAAAAAAAAAAA/status', { method: 'POST' })).status).toBe(
      404,
    );
    const answer = await t.call(`/api/tables/${id}/status?peer=peer-000000000001`, {
      method: 'POST',
    });
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ hostOnline: false, full: false });
  });
});

test('the daily caps in D1: counted per user, kind and day, refused at the cap, deleted with the account', async () => {
  const d1 = d1Over(new DatabaseSync(':memory:'));
  const accounts = new D1AccountDb(d1);
  await accounts.createUser(
    { id: HOST_USER, displayName: 'Bea', createdAt: T0 },
    { provider: 'github', providerUserId: '1' },
  );
  const usage = new D1UsageDb(d1);
  expect(await usage.take(HOST_USER, 'table', 1, 2)).toBe(true);
  expect(await usage.take(HOST_USER, 'table', 1, 2)).toBe(true);
  expect(await usage.take(HOST_USER, 'table', 1, 2)).toBe(false);
  expect(await usage.take(HOST_USER, 'turn', 1, 2)).toBe(true);
  expect(await usage.take(HOST_USER, 'table', 2, 2)).toBe(true);
  await accounts.deleteUser(HOST_USER);
  const rows = await d1.prepare('SELECT COUNT(*) AS n FROM usage').first<{ n: number }>();
  expect(rows?.n).toBe(0);
});
