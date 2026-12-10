/**
 * The Durable Object of one multiplayer table (SPEC 4.5, `wrangler.jsonc`): a thin shell over `TableRelay` (`relay.ts`), which
 * holds the rules. It uses the WebSocket Hibernation API, so an idle table costs no running time: the runtime keeps the sockets
 * open while the object sleeps, and wakes it for each message. Each socket carries its `PeerTag` as its attachment, which
 * survives the sleep.
 *
 * The Worker (`routes.ts`) calls it with four internal paths: `/init` (create, with the host's user id), `/ws` (a page's
 * WebSocket, already checked for its `Origin` and, for the host, its session), `/grant` (count one TURN credential) and `/status`
 * (whether the host is here and there is room, for a guest's page).
 *
 * The runtime types below are the few members this file uses, written out so the Worker needs no type package (as `store.ts` does
 * for D1). A plain class with `constructor(state, env)` is the Durable Object form that needs no import from `cloudflare:workers`.
 */
import { type PeerSocket, type PeerTag, type TableMeta, TableRelay } from './relay';

/** The runtime's server-side WebSocket, as far as this file uses it. */
export interface DoWebSocket {
  send(message: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}

export interface DurableObjectStorageLike {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(scheduledTime: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

export interface DurableObjectStateLike {
  readonly storage: DurableObjectStorageLike;
  acceptWebSocket(ws: DoWebSocket): void;
  getWebSockets(): DoWebSocket[];
}

/** `new WebSocketPair()` of the Workers runtime: two connected ends, the client's and the server's. */
declare const WebSocketPair: { new (): { 0: DoWebSocket; 1: DoWebSocket } };

/** The header the Worker sets to the signed-in host's user id; any copy the page sent is dropped first (`routes.ts`). */
export const USER_HEADER = 'x-commander-arena-user';

const META_KEY = 'meta';

function tagOf(ws: DoWebSocket): PeerTag {
  const value = ws.deserializeAttachment() as PeerTag | null;
  return value ?? { role: 'guest', peer: '' };
}

function wrap(ws: DoWebSocket): PeerSocket {
  return {
    tag: tagOf(ws),
    raw: ws,
    send: (text) => ws.send(text),
    close: (code, reason) => {
      try {
        ws.close(code, reason);
      } catch {
        // Already closed.
      }
    },
  };
}

const text = (status: number, message: string) =>
  new Response(JSON.stringify(message === '' ? { ok: true } : { error: message }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export class TableObject {
  private readonly relay: TableRelay;

  constructor(private readonly state: DurableObjectStateLike) {
    const storage = state.storage;
    this.relay = new TableRelay(
      {
        get: async () => (await storage.get<TableMeta>(META_KEY)) ?? null,
        put: (meta) => storage.put(META_KEY, meta),
        clear: async () => {
          await storage.deleteAlarm();
          await storage.deleteAll();
        },
        setAlarm: (at) => storage.setAlarm(at),
      },
      () => state.getWebSockets().map(wrap),
      () => Date.now(),
    );
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/init') {
      const userId = request.headers.get(USER_HEADER);
      if (userId === null) return text(403, 'not signed in');
      const verdict = await this.relay.init(userId);
      return verdict.ok ? text(201, '') : text(verdict.status, verdict.message);
    }
    if (url.pathname === '/grant') {
      const verdict = await this.relay.grant();
      return verdict.ok
        ? new Response(JSON.stringify({ hostUserId: verdict.hostUserId }), { status: 200 })
        : text(verdict.status, verdict.message);
    }
    if (url.pathname === '/status') {
      const status = await this.relay.status(url.searchParams.get('peer'));
      return status === null
        ? text(404, 'no such table')
        : new Response(JSON.stringify(status), {
            status: 200,
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': 'no-store',
            },
          });
    }
    if (url.pathname === '/ws') {
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
        return text(426, 'expected a WebSocket');
      }
      const role = url.searchParams.get('role') === 'host' ? 'host' : 'guest';
      const peer = url.searchParams.get('peer') ?? '';
      const verdict = await this.relay.admit(role, peer, request.headers.get(USER_HEADER));
      if (!verdict.ok) return text(verdict.status, verdict.message);
      const pair = new WebSocketPair();
      const server = pair[1];
      const tag: PeerTag = { role, peer };
      server.serializeAttachment(tag);
      this.state.acceptWebSocket(server);
      await this.relay.joined(wrap(server));
      return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
    }
    return text(404, 'unknown path');
  }

  async webSocketMessage(ws: DoWebSocket, message: string | ArrayBuffer): Promise<void> {
    await this.relay.message(wrap(ws), message);
  }

  async webSocketClose(ws: DoWebSocket): Promise<void> {
    await this.relay.left(wrap(ws));
  }

  async webSocketError(ws: DoWebSocket): Promise<void> {
    await this.relay.left(wrap(ws));
  }

  async alarm(): Promise<void> {
    await this.relay.alarm();
  }
}
