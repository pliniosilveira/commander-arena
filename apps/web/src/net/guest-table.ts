/**
 * A guest's page at a multiplayer table (SPEC 4.5, issue 753 step 2): keeps its socket to the table's Durable Object, offers a
 * WebRTC connection to the host whenever the host is there and no connection is open, and hands each data channel that opens to
 * the `GuestGameClient`. When the channel drops, or an attempt fails or takes too long, it tries again with a new connection: the
 * host then sends the whole game again (step 1's rejoin).
 *
 * Before a game it gives up after `MAX_RELAY_FAILURES` attempts through the relay failed (or with no relay to be had), and says
 * so (`onFailed`); `retry` starts again. During a game it never gives up. When its socket to the table cannot open, it asks the
 * server about the table (`check`): a table that is gone ends the page's attempts, a full one is reported (the page joins by itself
 * if a place frees up).
 */
import type { GuestGameClient } from './guest-client';
import { HEARTBEAT_MS } from './heartbeat';
import { type IceServers, STUN_ONLY } from './ice';
import { framedLink, rtcChannel } from './link';
import { OfferingPeer, parseSignal } from './rtc';
import {
  type ClosedCode,
  newPeerId,
  SignalingSocket,
  type TableCheck,
  type TableEvent,
  tableSocketUrl,
} from './signaling';
import { MAX_HOST_MESSAGE_CHARS } from './wire';

/** An attempt that has not opened a channel by then is given up and tried again. */
export const ATTEMPT_MS = 20_000;
/** The pause between two attempts. */
export const RETRY_MS = 1500;
/** Attempts through the relay that may fail before a page that is not in a game gives up and asks the player. */
export const MAX_RELAY_FAILURES = 2;
/**
 * During a game, how long a page may have no connection to the host before it stops and says so (issue 753 step 4). Longer than
 * the table's own wait for its host (10 minutes), so a host who is gone ends the table first, with the clearer reason.
 */
export const GIVE_UP_MS = 11 * 60_000;

export interface GuestTableOptions {
  readonly tableId: string;
  /** This page's peer id for the table, kept across reconnects (the host knows the guest by it). */
  readonly peer: string;
  readonly client: GuestGameClient;
  readonly ice: IceServers;
  readonly location: { readonly protocol: string; readonly host: string };
  readonly now: () => number;
  /** The table ended (the host closed it, or it timed out), or it is not there any more (`gone`). */
  readonly onClosed?: (reason: string, code: ClosedCode | 'gone') => void;
  /** The host's socket is there or not: a guest can connect only while it is. */
  readonly onHost?: (online: boolean) => void;
  /** Asks the server about the table, when the socket cannot open. */
  readonly check?: () => Promise<TableCheck>;
  /** The table has no room for this page right now (its socket was refused). */
  readonly onFull?: (full: boolean) => void;
  /** The connection gave up: the last attempts failed through the relay (`relay` true) or with no relay to be had. */
  readonly onFailed?: (relay: boolean) => void;
}

export class GuestTable {
  private readonly signaling: SignalingSocket;
  private peer: OfferingPeer | null = null;
  private connected = false;
  private hostOnline = false;
  private ended = false;
  /** A direct attempt failed: from then on this page's attempts use the TURN relay (SPEC 4.5: credentials only when needed). */
  private needsRelay = false;
  /** Attempts through the relay (or meant to be) that failed in a row. */
  private relayFailures = 0;
  /** Gave up until `retry`. */
  private stopped = false;
  private attemptTimer: ReturnType<typeof setTimeout> | null = null;
  /** The running attempt was meant to use the relay. */
  private attemptRelay = false;
  private readonly pinger: ReturnType<typeof setInterval>;
  /** Since when (the page's clock) a page in a game has had no connection; null while it has one. */
  private downSince: number | null = null;

  constructor(private readonly options: GuestTableOptions) {
    this.signaling = new SignalingSocket({
      url: tableSocketUrl(options.location, options.tableId, 'guest', options.peer),
      onEvent: (event) => this.onEvent(event),
      onOpen: (open) => {
        if (open) options.onFull?.(false);
        else void this.checkTable();
      },
    });
    this.pinger = setInterval(() => {
      if (this.connected) options.client.ping(options.now());
      else this.checkGiveUp();
    }, HEARTBEAT_MS);
  }

  /** Ends this page's attempts and its socket; `closeClient` false leaves the client alone (it closed itself, or is reused). */
  close(closeClient = true): void {
    this.ended = true;
    clearInterval(this.pinger);
    if (this.attemptTimer !== null) clearTimeout(this.attemptTimer);
    this.peer?.close();
    this.peer = null;
    this.signaling.close();
    if (closeClient) this.options.client.close();
  }

  /** During a game, a page with no connection for `GIVE_UP_MS` stops trying and tells the player (`onFailed`). */
  private checkGiveUp(): void {
    if (this.connected || this.ended || this.stopped || !this.options.client.inGame) {
      this.downSince = null;
      return;
    }
    const now = this.options.now();
    this.downSince ??= now;
    if (now - this.downSince < GIVE_UP_MS) return;
    this.stopped = true;
    this.clearAttempt();
    this.peer?.close();
    this.peer = null;
    this.options.onFailed?.(this.options.ice.relay);
  }

  /** After giving up: tries again from a direct attempt. */
  retry(): void {
    this.downSince = null;
    this.stopped = false;
    this.relayFailures = 0;
    this.needsRelay = false;
    this.connect();
  }

  /** The socket closed or could not open: is the table still there, and is there room? */
  private async checkTable(): Promise<void> {
    if (this.ended || this.options.check === undefined) return;
    const answer = await this.options.check();
    if (this.ended) return;
    if (answer.kind === 'gone') {
      this.ended = true;
      this.signaling.close();
      this.peer?.close();
      this.peer = null;
      this.options.onClosed?.('the table is not there any more', 'gone');
    } else if (answer.kind === 'open') {
      this.options.onFull?.(answer.full);
    }
  }

  private onEvent(event: TableEvent): void {
    switch (event.type) {
      case 'welcome':
        this.setHost(event.hostOnline);
        return;
      case 'host-online':
        this.setHost(true);
        return;
      case 'host-offline':
        this.setHost(false);
        return;
      case 'signal': {
        const signal = parseSignal(event.data);
        if (signal !== null) void this.peer?.handle(signal);
        return;
      }
      case 'closed':
        this.ended = true;
        this.peer?.close();
        this.peer = null;
        this.options.onClosed?.(event.reason, event.code ?? 'host-closed');
        return;
      default:
        return;
    }
  }

  private setHost(online: boolean): void {
    this.hostOnline = online;
    this.options.onHost?.(online);
    if (online) this.connect();
  }

  /** Starts an attempt unless one is running, a channel is open, or there is no host to connect to. */
  private connect(): void {
    if (this.ended || this.stopped || this.connected || this.peer !== null || !this.hostOnline) {
      return;
    }
    if (!this.options.client.wantsConnection) return;
    this.options.client.noteReconnecting();
    const cid = newPeerId();
    const relay = this.needsRelay;
    const iceServers = relay ? this.options.ice.get() : Promise.resolve(STUN_ONLY);
    void iceServers.then((servers) => {
      if (this.ended || this.peer !== null || this.connected) return;
      const peer: OfferingPeer = new OfferingPeer(
        cid,
        servers,
        {
          send: (signal) => {
            this.signaling.send({ type: 'signal', data: signal });
          },
          onChannel: (channel) => {
            if (this.peer !== peer) return;
            this.clearAttempt();
            this.connected = true;
            this.downSince = null;
            this.relayFailures = 0;
            // A connection that goes silent is closed after a few seconds (`heartbeat.ts`), and a new attempt follows.
            const link = framedLink(rtcChannel(channel), MAX_HOST_MESSAGE_CHARS, {
              now: this.options.now,
            });
            this.options.client.attach(link);
            const onclose = link.onclose;
            link.onclose = () => {
              onclose?.();
              this.lost(peer);
            };
          },
          onFailed: () => this.lost(peer),
        },
        relay,
      );
      this.peer = peer;
      this.attemptRelay = relay;
      this.attemptTimer = setTimeout(() => {
        if (this.peer === peer && !this.connected) this.lost(peer);
      }, ATTEMPT_MS);
    });
  }

  /** The connection of `peer` is gone: a new attempt follows shortly, through the relay if this one never opened. */
  private lost(peer: OfferingPeer): void {
    if (this.peer !== peer) return;
    if (!this.connected) {
      this.needsRelay = true;
      if (this.attemptRelay) this.relayFailures += 1;
    }
    this.clearAttempt();
    peer.close();
    this.peer = null;
    this.connected = false;
    if (this.ended) return;
    // Before a game, a page that cannot get through even with the relay stops and tells the player what to try.
    if (this.relayFailures >= MAX_RELAY_FAILURES && !this.options.client.inGame) {
      this.stopped = true;
      this.options.onFailed?.(this.options.ice.relay);
      return;
    }
    setTimeout(() => this.connect(), RETRY_MS);
  }

  private clearAttempt(): void {
    if (this.attemptTimer !== null) clearTimeout(this.attemptTimer);
    this.attemptTimer = null;
  }
}
