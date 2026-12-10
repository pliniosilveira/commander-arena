/**
 * The connection setup of one multiplayer table (SPEC 4.5, issue 753): framework-free, so the Durable Object (`table-object.ts`)
 * wraps it and the tests drive it with fakes.
 *
 * The host's page and each guest's page hold a WebSocket to the table. Before two browsers can talk directly, they must swap a
 * WebRTC offer, an answer and their network addresses (ICE candidates, sent one by one as each is found: "trickle ICE"). The
 * table passes these between the host and each guest, and nothing else: no game traffic, which goes browser to browser. Guests
 * never hear of each other.
 *
 * Limits: one host socket (a new one replaces the old), at most `MAX_GUESTS` guest sockets, `MAX_MESSAGE_BYTES` per message and
 * `MAX_MESSAGES_PER_MINUTE` per socket. The table ends when the host closes it, `HOST_GONE_MS` after the host's socket closed
 * with no new one, `UNCLAIMED_MS` after creation if the host never came, and in any case `MAX_LIFETIME_MS` after creation.
 */

/** Who a socket is: the host or a guest, and its peer id, which the page chose (`isPeerId`) and keeps across reconnects. */
export interface PeerTag {
  readonly role: 'host' | 'guest';
  readonly peer: string;
}

/** One open WebSocket of the table. `raw` is the runtime's socket object, to tell two wrappers of the same socket apart. */
export interface PeerSocket {
  readonly tag: PeerTag;
  readonly raw: unknown;
  send(text: string): void;
  close(code: number, reason: string): void;
}

/** What the table keeps between events (the Durable Object's storage). */
export interface TableMeta {
  readonly hostUserId: string;
  readonly createdAt: number;
  /** TURN credentials issued for this table so far (`grant`). */
  readonly turnGrants: number;
}

export interface TableStore {
  get(): Promise<TableMeta | null>;
  put(meta: TableMeta): Promise<void>;
  /** Forgets the table: a later event finds no table. */
  clear(): Promise<void>;
  setAlarm(at: number): Promise<void>;
}

/** The answer to a request made before a socket is accepted, or to an internal call. */
export type Verdict =
  | { readonly ok: true }
  | { readonly ok: false; readonly status: number; readonly message: string };

/** Messages a page sends. */
export type ClientMessage =
  | { readonly type: 'signal'; readonly to?: string; readonly data: unknown }
  | { readonly type: 'close' };

/** Messages the table sends. */
export type ServerMessage =
  | {
      readonly type: 'welcome';
      readonly peer: string;
      readonly role: PeerTag['role'];
      readonly hostOnline: boolean;
    }
  | { readonly type: 'peer-joined'; readonly peer: string }
  | { readonly type: 'peer-left'; readonly peer: string }
  | { readonly type: 'host-online' }
  | { readonly type: 'host-offline' }
  | { readonly type: 'signal'; readonly from: string; readonly data: unknown }
  | { readonly type: 'error'; readonly message: string }
  | { readonly type: 'closed'; readonly reason: string; readonly code: ClosedCode };

/** Why a table ended, for the guest's page to explain: the host closed it, its time ran out, or its host was gone too long. */
export type ClosedCode = 'host-closed' | 'expired' | 'host-gone';

/** A table as a guest's page asks about it before and while joining (`POST /api/tables/<id>/status`). */
export interface TableStatus {
  readonly hostOnline: boolean;
  /** No room for another guest's socket (the asking page's own socket does not count). */
  readonly full: boolean;
}

/** Guest sockets at once: three invited seats (the engine plays at most four). */
export const MAX_GUESTS = 3;
/** A WebRTC offer or answer of a data channel is about 1 to 3 KB, a candidate a few hundred bytes. */
export const MAX_MESSAGE_BYTES = 16 * 1024;
/** Trickle ICE sends some tens of messages per connection; reconnects send more. */
export const MAX_MESSAGES_PER_MINUTE = 240;
/** TURN credentials per table: a few for each page, with room for reconnects. */
export const MAX_TURN_GRANTS_PER_TABLE = 24;
export const HOST_GONE_MS = 10 * 60_000;
export const UNCLAIMED_MS = 30 * 60_000;
export const MAX_LIFETIME_MS = 24 * 60 * 60_000;

/** WebSocket close codes (RFC 6455): normal, policy violation, message too big. */
export const CLOSE_NORMAL = 1000;
export const CLOSE_POLICY = 1008;
export const CLOSE_TOO_BIG = 1009;

/** A peer id: 16 to 64 characters of base64url, chosen at random by the page. */
export function isPeerId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(value);
}

const encoder = new TextEncoder();

function parseClient(text: string): ClientMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const message = value as Record<string, unknown>;
  if (message.type === 'close') return { type: 'close' };
  if (message.type !== 'signal' || !('data' in message)) return null;
  if (message.to !== undefined && !isPeerId(message.to)) return null;
  return message.to === undefined
    ? { type: 'signal', data: message.data }
    : { type: 'signal', to: message.to, data: message.data };
}

export class TableRelay {
  private meta: TableMeta | null | undefined;
  /** Messages per socket in the current minute; lost when the object sleeps, which only forgives a little. */
  private readonly counts = new Map<unknown, { minute: number; count: number }>();

  constructor(
    private readonly store: TableStore,
    private readonly sockets: () => readonly PeerSocket[],
    private readonly now: () => number,
  ) {}

  private async load(): Promise<TableMeta | null> {
    if (this.meta === undefined) this.meta = await this.store.get();
    return this.meta;
  }

  /** Creates the table for a signed-in host. Refused when this id is already a table. */
  async init(hostUserId: string): Promise<Verdict> {
    if ((await this.load()) !== null) return { ok: false, status: 409, message: 'table exists' };
    const meta: TableMeta = { hostUserId, createdAt: this.now(), turnGrants: 0 };
    this.meta = meta;
    await this.store.put(meta);
    await this.store.setAlarm(meta.createdAt + UNCLAIMED_MS);
    return { ok: true };
  }

  /**
   * May this socket join? A host socket only for the user who created the table (`userId`, from the session cookie the Worker
   * checked); a guest's while there is room or when it replaces its own earlier socket.
   */
  async admit(role: PeerTag['role'], peer: string, userId: string | null): Promise<Verdict> {
    const meta = await this.load();
    if (meta === null) return { ok: false, status: 404, message: 'no such table' };
    if (!isPeerId(peer)) return { ok: false, status: 400, message: 'bad peer id' };
    if (role === 'host') {
      return userId !== null && userId === meta.hostUserId
        ? { ok: true }
        : { ok: false, status: 403, message: 'only the host may open this' };
    }
    const guests = this.sockets().filter((s) => s.tag.role === 'guest' && s.tag.peer !== peer);
    return guests.length >= MAX_GUESTS
      ? { ok: false, status: 429, message: 'the table is full' }
      : { ok: true };
  }

  /** A socket was accepted: an older socket of the same peer is closed, the page is greeted, and the other side told. */
  async joined(socket: PeerSocket): Promise<void> {
    const { role, peer } = socket.tag;
    for (const old of this.sockets()) {
      if (
        old.raw !== socket.raw &&
        old.tag.role === role &&
        (role === 'host' || old.tag.peer === peer)
      ) {
        old.close(CLOSE_NORMAL, 'replaced');
      }
    }
    const host = this.hostSocket(socket);
    send(socket, { type: 'welcome', peer, role, hostOnline: role === 'host' || host !== null });
    if (role === 'host') {
      for (const guest of this.guestSockets(socket)) {
        send(socket, { type: 'peer-joined', peer: guest.tag.peer });
        send(guest, { type: 'host-online' });
      }
      const meta = await this.load();
      if (meta !== null) await this.store.setAlarm(meta.createdAt + MAX_LIFETIME_MS);
    } else if (host !== null) {
      send(host, { type: 'peer-joined', peer });
    }
  }

  async message(socket: PeerSocket, text: string | ArrayBuffer): Promise<void> {
    if (typeof text !== 'string') {
      socket.close(CLOSE_POLICY, 'text only');
      return;
    }
    if (encoder.encode(text).length > MAX_MESSAGE_BYTES) {
      socket.close(CLOSE_TOO_BIG, 'message too big');
      return;
    }
    if (!this.withinRate(socket)) {
      socket.close(CLOSE_POLICY, 'too many messages');
      return;
    }
    const message = parseClient(text);
    if (message === null) {
      send(socket, { type: 'error', message: 'unreadable message' });
      return;
    }
    if (message.type === 'close') {
      if (socket.tag.role === 'host') await this.end('the host closed the table', 'host-closed');
      return;
    }
    if (socket.tag.role === 'guest') {
      const host = this.hostSocket(socket);
      if (host === null) send(socket, { type: 'error', message: 'the host is not here' });
      else send(host, { type: 'signal', from: socket.tag.peer, data: message.data });
      return;
    }
    const target = this.guestSockets(socket).find((g) => g.tag.peer === message.to);
    if (target === undefined) send(socket, { type: 'error', message: 'no such guest' });
    else send(target, { type: 'signal', from: socket.tag.peer, data: message.data });
  }

  /** A socket closed: the other side is told; when the host left, the table waits `HOST_GONE_MS` for it. */
  async left(socket: PeerSocket): Promise<void> {
    this.counts.delete(socket.raw);
    if (socket.tag.role === 'guest') {
      const sameGuest = this.guestSockets(socket).some((g) => g.tag.peer === socket.tag.peer);
      const host = this.hostSocket(socket);
      if (!sameGuest && host !== null) send(host, { type: 'peer-left', peer: socket.tag.peer });
      return;
    }
    if (this.hostSocket(socket) !== null) return;
    for (const guest of this.guestSockets(socket)) send(guest, { type: 'host-offline' });
    const meta = await this.load();
    if (meta === null) return;
    await this.store.setAlarm(
      Math.min(this.now() + HOST_GONE_MS, meta.createdAt + MAX_LIFETIME_MS),
    );
  }

  /** The alarm: the table ends unless its host is here and its lifetime is not over; then it checks again at the end of it. */
  async alarm(): Promise<void> {
    const meta = await this.load();
    if (meta === null) return;
    const end = meta.createdAt + MAX_LIFETIME_MS;
    if (this.now() >= end) {
      await this.end('the table is over (time limit)', 'expired');
      return;
    }
    if (this.hostSocket(null) === null) {
      await this.end('the host is gone', 'host-gone');
      return;
    }
    await this.store.setAlarm(end);
  }

  /**
   * One TURN credential for this table (`turn.ts`): refused when the table does not exist or has had `MAX_TURN_GRANTS_PER_TABLE`.
   * The answer names the host, whose account cap the Worker checks next.
   */
  async grant(): Promise<
    | { readonly ok: true; readonly hostUserId: string }
    | { readonly ok: false; readonly status: number; readonly message: string }
  > {
    const meta = await this.load();
    if (meta === null) return { ok: false, status: 404, message: 'no such table' };
    if (meta.turnGrants >= MAX_TURN_GRANTS_PER_TABLE) {
      return { ok: false, status: 429, message: 'this table has used its relay credentials' };
    }
    const next = { ...meta, turnGrants: meta.turnGrants + 1 };
    this.meta = next;
    await this.store.put(next);
    return { ok: true, hostUserId: meta.hostUserId };
  }

  /**
   * The table as a guest's page sees it: whether the host is here and whether there is room for `peer` (whose own earlier socket
   * does not count). Null when there is no such table, or its time is over.
   */
  async status(peer: string | null): Promise<TableStatus | null> {
    const meta = await this.load();
    if (meta === null || this.now() >= meta.createdAt + MAX_LIFETIME_MS) return null;
    const guests = this.sockets().filter((s) => s.tag.role === 'guest' && s.tag.peer !== peer);
    return { hostOnline: this.hostSocket(null) !== null, full: guests.length >= MAX_GUESTS };
  }

  /** Ends the table: every page is told and its socket closed, and the storage is cleared. */
  async end(reason: string, code: ClosedCode): Promise<void> {
    for (const socket of this.sockets()) {
      send(socket, { type: 'closed', reason, code });
      socket.close(CLOSE_NORMAL, 'table closed');
    }
    this.meta = null;
    await this.store.clear();
  }

  private withinRate(socket: PeerSocket): boolean {
    const minute = Math.floor(this.now() / 60_000);
    const entry = this.counts.get(socket.raw);
    if (entry === undefined || entry.minute !== minute) {
      this.counts.set(socket.raw, { minute, count: 1 });
      return true;
    }
    entry.count += 1;
    return entry.count <= MAX_MESSAGES_PER_MINUTE;
  }

  /** The host's open socket other than `except` (a socket that is closing), or null. */
  private hostSocket(except: PeerSocket | null): PeerSocket | null {
    return this.sockets().find((s) => s.tag.role === 'host' && s.raw !== except?.raw) ?? null;
  }

  private guestSockets(except: PeerSocket): PeerSocket[] {
    return this.sockets().filter((s) => s.tag.role === 'guest' && s.raw !== except.raw);
  }
}

function send(socket: PeerSocket, message: ServerMessage): void {
  try {
    socket.send(JSON.stringify(message));
  } catch {
    // The socket is closing: the page reconnects and starts over.
  }
}
