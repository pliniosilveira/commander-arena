// The connection setup of a multiplayer table (worker/tables/relay.ts, SPEC 4.5, issue 753) with fake sockets and storage: who may
// open a socket, the guest cap, a peer replacing its own socket, the routing of signals between the host and each guest, the size
// and rate limits, the end of a table, and the cap of TURN credentials per table.
// SYNTHETIC: every id here is made up.
import { describe, expect, test } from 'vitest';
import {
  CLOSE_POLICY,
  CLOSE_TOO_BIG,
  HOST_GONE_MS,
  MAX_GUESTS,
  MAX_LIFETIME_MS,
  MAX_MESSAGE_BYTES,
  MAX_MESSAGES_PER_MINUTE,
  MAX_TURN_GRANTS_PER_TABLE,
  type PeerSocket,
  type PeerTag,
  type ServerMessage,
  type TableMeta,
  TableRelay,
  UNCLAIMED_MS,
} from '../worker/tables/relay';

const T0 = Date.UTC(2026, 11, 1);
const HOST_USER = 'user-host-1';
const peer = (n: number) => `peer-${String(n).padStart(12, '0')}`;

class FakeSocket implements PeerSocket {
  readonly raw = {};
  readonly sent: ServerMessage[] = [];
  closed: { code: number; reason: string } | null = null;
  constructor(readonly tag: PeerTag) {}
  send(text: string) {
    this.sent.push(JSON.parse(text) as ServerMessage);
  }
  close(code: number, reason: string) {
    this.closed = { code, reason };
  }
}

function setup() {
  let now = T0;
  let meta: TableMeta | null = null;
  const alarms: number[] = [];
  let open: FakeSocket[] = [];
  const store = {
    get: async () => meta,
    put: async (m: TableMeta) => {
      meta = m;
    },
    clear: async () => {
      meta = null;
    },
    setAlarm: async (at: number) => {
      alarms.push(at);
    },
  };
  const relay = new TableRelay(
    store,
    () => open.filter((s) => s.closed === null),
    () => now,
  );
  /** A page's socket: admitted, accepted, then greeted, as the Durable Object does it. */
  async function connect(role: PeerTag['role'], id: string, userId: string | null = null) {
    const verdict = await relay.admit(role, id, userId);
    if (!verdict.ok) return verdict;
    const socket = new FakeSocket({ role, peer: id });
    open.push(socket);
    await relay.joined(socket);
    return socket;
  }
  async function drop(socket: FakeSocket) {
    socket.closed = { code: 1006, reason: 'gone' };
    open = open.filter((s) => s !== socket);
    await relay.left(socket);
  }
  return {
    relay,
    connect,
    drop,
    alarms,
    meta: () => meta,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

async function socketOf(
  value: Awaited<ReturnType<ReturnType<typeof setup>['connect']>>,
): Promise<FakeSocket> {
  if (!(value instanceof FakeSocket)) throw new Error(`refused: ${JSON.stringify(value)}`);
  return value;
}

describe('opening a table and its sockets', () => {
  test('a table exists once, for the host who made it, and ends if the host never comes', async () => {
    const t = setup();
    expect(await t.relay.admit('guest', peer(1), null)).toMatchObject({ ok: false, status: 404 });
    expect(await t.relay.init(HOST_USER)).toEqual({ ok: true });
    expect(await t.relay.init('someone-else')).toMatchObject({ ok: false, status: 409 });
    expect(t.alarms).toEqual([T0 + UNCLAIMED_MS]);
    t.advance(UNCLAIMED_MS);
    await t.relay.alarm();
    expect(t.meta()).toBeNull();
  });

  test('only the account that made the table opens its host socket', async () => {
    const t = setup();
    await t.relay.init(HOST_USER);
    expect(await t.relay.admit('host', peer(1), null)).toMatchObject({ ok: false, status: 403 });
    expect(await t.relay.admit('host', peer(1), 'user-other')).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(await t.relay.admit('host', peer(1), HOST_USER)).toEqual({ ok: true });
    expect(await t.relay.admit('guest', 'short', null)).toMatchObject({ ok: false, status: 400 });
  });

  test('at most MAX_GUESTS guests, but a guest may replace its own socket', async () => {
    const t = setup();
    await t.relay.init(HOST_USER);
    const guests = [];
    for (let i = 1; i <= MAX_GUESTS; i++)
      guests.push(await socketOf(await t.connect('guest', peer(i))));
    expect(await t.relay.admit('guest', peer(99), null)).toMatchObject({ ok: false, status: 429 });
    // The first guest reloads its page: the new socket is let in and the old one closed.
    const again = await socketOf(await t.connect('guest', peer(1)));
    expect(guests[0]?.closed?.reason).toBe('replaced');
    expect(again.closed).toBeNull();
  });

  test('host and guests learn of each other; guests never of other guests', async () => {
    const t = setup();
    await t.relay.init(HOST_USER);
    const ana = await socketOf(await t.connect('guest', peer(1)));
    expect(ana.sent).toEqual([
      { type: 'welcome', peer: peer(1), role: 'guest', hostOnline: false },
    ]);
    const host = await socketOf(await t.connect('host', peer(50), HOST_USER));
    expect(host.sent).toEqual([
      { type: 'welcome', peer: peer(50), role: 'host', hostOnline: true },
      { type: 'peer-joined', peer: peer(1) },
    ]);
    expect(ana.sent.at(-1)).toEqual({ type: 'host-online' });
    const bo = await socketOf(await t.connect('guest', peer(2)));
    expect(host.sent.at(-1)).toEqual({ type: 'peer-joined', peer: peer(2) });
    expect(ana.sent.some((m) => JSON.stringify(m).includes(peer(2)))).toBe(false);
    await t.drop(bo);
    expect(host.sent.at(-1)).toEqual({ type: 'peer-left', peer: peer(2) });
  });
});

describe('passing signals', () => {
  async function table() {
    const t = setup();
    await t.relay.init(HOST_USER);
    const host = await socketOf(await t.connect('host', peer(50), HOST_USER));
    const ana = await socketOf(await t.connect('guest', peer(1)));
    const bo = await socketOf(await t.connect('guest', peer(2)));
    return { ...t, host, ana, bo };
  }

  test('a guest signals the host only; the host signals the guest it names', async () => {
    const t = await table();
    await t.relay.message(
      t.ana,
      JSON.stringify({ type: 'signal', to: peer(2), data: { sdp: 'x' } }),
    );
    expect(t.host.sent.at(-1)).toEqual({ type: 'signal', from: peer(1), data: { sdp: 'x' } });
    expect(t.bo.sent.some((m) => m.type === 'signal')).toBe(false);
    await t.relay.message(t.host, JSON.stringify({ type: 'signal', to: peer(2), data: 'y' }));
    expect(t.bo.sent.at(-1)).toEqual({ type: 'signal', from: peer(50), data: 'y' });
    expect(t.ana.sent.some((m) => m.type === 'signal')).toBe(false);
    await t.relay.message(t.host, JSON.stringify({ type: 'signal', to: peer(77), data: 'z' }));
    expect(t.host.sent.at(-1)).toEqual({ type: 'error', message: 'no such guest' });
  });

  test('unreadable, binary, oversized and too many messages', async () => {
    const t = await table();
    await t.relay.message(t.ana, 'not json');
    expect(t.ana.sent.at(-1)).toEqual({ type: 'error', message: 'unreadable message' });
    await t.relay.message(t.ana, new ArrayBuffer(4));
    expect(t.ana.closed?.code).toBe(CLOSE_POLICY);
    await t.relay.message(
      t.bo,
      JSON.stringify({ type: 'signal', data: 'x'.repeat(MAX_MESSAGE_BYTES) }),
    );
    expect(t.bo.closed?.code).toBe(CLOSE_TOO_BIG);
    const signal = JSON.stringify({ type: 'signal', to: peer(1), data: 1 });
    for (let i = 0; i < MAX_MESSAGES_PER_MINUTE; i++) await t.relay.message(t.host, signal);
    expect(t.host.closed).toBeNull();
    await t.relay.message(t.host, signal);
    expect(t.host.closed?.code).toBe(CLOSE_POLICY);
  });

  test('only the host closes the table, and every page is told', async () => {
    const t = await table();
    await t.relay.message(t.ana, JSON.stringify({ type: 'close' }));
    expect(t.meta()).not.toBeNull();
    await t.relay.message(t.host, JSON.stringify({ type: 'close' }));
    expect(t.meta()).toBeNull();
    for (const s of [t.host, t.ana, t.bo]) {
      expect(s.sent.at(-1)).toEqual({
        type: 'closed',
        reason: 'the host closed the table',
        code: 'host-closed',
      });
      expect(s.closed).not.toBeNull();
    }
  });
});

describe('the end of a table', () => {
  test('the table waits HOST_GONE_MS for its host, and goes on if the host comes back', async () => {
    const t = setup();
    await t.relay.init(HOST_USER);
    const host = await socketOf(await t.connect('host', peer(50), HOST_USER));
    const ana = await socketOf(await t.connect('guest', peer(1)));
    await t.drop(host);
    expect(ana.sent.at(-1)).toEqual({ type: 'host-offline' });
    expect(t.alarms.at(-1)).toBe(T0 + HOST_GONE_MS);
    await socketOf(await t.connect('host', peer(50), HOST_USER));
    t.advance(HOST_GONE_MS);
    await t.relay.alarm();
    expect(t.meta()).not.toBeNull();
    expect(t.alarms.at(-1)).toBe(T0 + MAX_LIFETIME_MS);
  });

  test('a host gone for good ends the table; so does the lifetime limit', async () => {
    const t = setup();
    await t.relay.init(HOST_USER);
    const host = await socketOf(await t.connect('host', peer(50), HOST_USER));
    await t.drop(host);
    t.advance(HOST_GONE_MS);
    await t.relay.alarm();
    expect(t.meta()).toBeNull();

    const u = setup();
    await u.relay.init(HOST_USER);
    const ana = await socketOf(await u.connect('guest', peer(1)));
    await socketOf(await u.connect('host', peer(50), HOST_USER));
    u.advance(MAX_LIFETIME_MS);
    await u.relay.alarm();
    expect(u.meta()).toBeNull();
    expect(ana.sent.at(-1)).toEqual({
      type: 'closed',
      reason: 'the table is over (time limit)',
      code: 'expired',
    });
  });
});

test('TURN credentials: at most MAX_TURN_GRANTS_PER_TABLE for one table, none for a missing one', async () => {
  const t = setup();
  expect(await t.relay.grant()).toMatchObject({ ok: false, status: 404 });
  await t.relay.init(HOST_USER);
  for (let i = 0; i < MAX_TURN_GRANTS_PER_TABLE; i++) {
    expect(await t.relay.grant()).toEqual({ ok: true, hostUserId: HOST_USER });
  }
  expect(await t.relay.grant()).toMatchObject({ ok: false, status: 429 });
});

describe('what a guest page asks before joining', () => {
  test('whether the table is there, its host is here and there is room (its own socket not counted)', async () => {
    const t = setup();
    expect(await t.relay.status(peer(1))).toBeNull();
    await t.relay.init(HOST_USER);
    expect(await t.relay.status(peer(1))).toEqual({ hostOnline: false, full: false });
    await socketOf(await t.connect('host', peer(50), HOST_USER));
    for (let n = 1; n <= MAX_GUESTS; n++) await socketOf(await t.connect('guest', peer(n)));
    expect(await t.relay.status(peer(9))).toEqual({ hostOnline: true, full: true });
    // A page already at the table (a reload keeps its peer id) still has its place.
    expect(await t.relay.status(peer(1))).toEqual({ hostOnline: true, full: false });
    t.advance(MAX_LIFETIME_MS);
    expect(await t.relay.status(peer(9))).toBeNull();
  });
});
