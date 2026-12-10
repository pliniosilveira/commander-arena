/**
 * The host's page at a multiplayer table (SPEC 4.5, issue 753 step 2): creates the table (`POST /api/tables`, signed in), keeps
 * its socket to the table's Durable Object, answers each guest's WebRTC offer, and hands every data channel that opens to the
 * `HostSession`, which runs the lobby and the guests' seats. A guest's new offer (a reconnect) replaces its old connection.
 */
import { HEARTBEAT_MS } from './heartbeat';
import type { HostSession } from './host-session';
import { type IceServers, STUN_ONLY } from './ice';
import { framedLink, rtcChannel } from './link';
import { AnsweringPeer, parseSignal } from './rtc';
import { newPeerId, SignalingSocket, type TableEvent, tableSocketUrl } from './signaling';
import { MAX_GUEST_MESSAGE_CHARS } from './wire';

export type HostTableStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface HostTableOptions {
  readonly tableId: string;
  readonly session: HostSession;
  readonly ice: IceServers;
  readonly location: { readonly protocol: string; readonly host: string };
  /** The page's clock, for the heartbeat of the guests' connections. */
  readonly now: () => number;
  readonly onStatus?: (status: HostTableStatus, reason?: string) => void;
}

/** Creates a table for the signed-in player: its id, or the reason it could not be made. */
export async function createTable(
  fetchFn: (url: string, init: RequestInit) => Promise<Response>,
): Promise<
  { readonly ok: true; readonly id: string } | { readonly ok: false; readonly reason: string }
> {
  try {
    const response = await fetchFn('/api/tables', { method: 'POST', credentials: 'same-origin' });
    const body = (await response.json()) as { id?: string; error?: string };
    if (response.ok && typeof body.id === 'string') return { ok: true, id: body.id };
    return { ok: false, reason: body.error ?? `the server answered ${response.status}` };
  } catch {
    return { ok: false, reason: 'the server could not be reached' };
  }
}

/** The link a guest opens: the page's own address with `?join=<table id>`. */
export function inviteUrl(origin: string, path: string, tableId: string): string {
  return `${origin}${path}?join=${encodeURIComponent(tableId)}`;
}

/**
 * Ends a table the page no longer holds (issue 753 step 4: the host declined to resume its saved game): opens the host's socket
 * once and says `close`, so the friends' pages learn at once instead of after the table's 10-minute wait.
 */
export function closeTableAt(
  location: { readonly protocol: string; readonly host: string },
  tableId: string,
): void {
  const socket: SignalingSocket = new SignalingSocket({
    url: tableSocketUrl(location, tableId, 'host', newPeerId()),
    onEvent: () => undefined,
    onOpen: (open) => {
      if (!open) return;
      socket.send({ type: 'close' });
      socket.close();
    },
  });
  // A table that is not there refuses the socket: stop trying after a while.
  setTimeout(() => socket.close(), 15_000);
}

export class HostTable {
  private readonly peers = new Map<string, AnsweringPeer>();
  /** The signals of each guest are handled one after another: a candidate waits for the answer to its offer. */
  private readonly chains = new Map<string, Promise<void>>();
  private readonly signaling: SignalingSocket;
  private ended = false;
  private readonly pinger: ReturnType<typeof setInterval>;

  constructor(private readonly options: HostTableOptions) {
    options.onStatus?.('connecting');
    this.pinger = setInterval(() => options.session.pingAll(options.now()), HEARTBEAT_MS);
    this.signaling = new SignalingSocket({
      url: tableSocketUrl(options.location, options.tableId, 'host', newPeerId()),
      onEvent: (event) => this.onEvent(event),
      onOpen: (open) => {
        if (!this.ended) options.onStatus?.(open ? 'open' : 'reconnecting');
      },
    });
  }

  get tableId(): string {
    return this.options.tableId;
  }

  /** Ends the table: the Durable Object closes every socket and forgets it; the guests' channels close. */
  close(): void {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.pinger);
    this.signaling.send({ type: 'close' });
    this.signaling.close();
    for (const peer of this.peers.values()) peer.close();
    this.peers.clear();
    this.options.session.close();
    this.options.onStatus?.('closed');
  }

  private onEvent(event: TableEvent): void {
    if (event.type === 'closed') {
      this.ended = true;
      clearInterval(this.pinger);
      this.options.onStatus?.('closed', event.reason);
      return;
    }
    // Whether a guest's page is at the table at all: the lobby shows it joining, and gone when it closes.
    if (event.type === 'peer-joined') {
      this.options.session.socketJoined(event.peer);
      return;
    }
    if (event.type === 'peer-left') {
      this.options.session.socketLeft(event.peer);
      return;
    }
    if (event.type !== 'signal') return;
    const from = event.from;
    const signal = parseSignal(event.data);
    if (signal === null) return;
    const before = this.chains.get(from) ?? Promise.resolve();
    const next = before.then(async () => {
      if (signal.kind === 'offer') {
        this.peers.get(from)?.close();
        // The relay only when the guest's direct attempt failed (SPEC 4.5: credentials only when needed).
        const servers = signal.relay === true ? await this.options.ice.get() : STUN_ONLY;
        const peer: AnsweringPeer = new AnsweringPeer(signal.cid, signal.sdp ?? '', servers, {
          send: (out) => {
            this.signaling.send({ type: 'signal', to: from, data: out });
          },
          onChannel: (channel) => {
            if (this.peers.get(from) !== peer) return;
            // When the connection dies the channel closes, and with it the link: the session marks the guest away.
            this.options.session.attach(
              from,
              framedLink(rtcChannel(channel), MAX_GUEST_MESSAGE_CHARS, { now: this.options.now }),
            );
            // Direct or through the relay, for the lobby: the browser knows once the pair is chosen, which it is by now.
            void peer.path().then((path) => {
              if (this.peers.get(from) === peer && path !== 'unknown') {
                this.options.session.setPath(from, path);
              }
            });
          },
          onFailed: () => {
            if (this.peers.get(from) === peer) this.peers.delete(from);
          },
        });
        this.peers.set(from, peer);
      } else {
        await this.peers.get(from)?.handle(signal);
      }
    });
    this.chains.set(
      from,
      next.catch(() => undefined),
    );
  }
}
