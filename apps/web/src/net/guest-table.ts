/**
 * A guest's page at a multiplayer table (SPEC 4.5, issue 753 step 2): keeps its socket to the table's Durable Object, offers a
 * WebRTC connection to the host whenever the host is there and no connection is open, and hands each data channel that opens to
 * the `GuestGameClient`. When the channel drops, or an attempt fails or takes too long, it tries again with a new connection: the
 * host then sends the whole game again (step 1's rejoin).
 */
import type { GuestGameClient } from './guest-client';
import { type IceServers, STUN_ONLY } from './ice';
import { framedLink, rtcChannel } from './link';
import { OfferingPeer, parseSignal } from './rtc';
import { newPeerId, SignalingSocket, type TableEvent, tableSocketUrl } from './signaling';
import { MAX_HOST_MESSAGE_CHARS } from './wire';

/** An attempt that has not opened a channel by then is given up and tried again. */
export const ATTEMPT_MS = 20_000;
/** The pause between two attempts. */
export const RETRY_MS = 1500;
/** How often the guest pings the host while connected. */
export const PING_MS = 5000;

export interface GuestTableOptions {
  readonly tableId: string;
  /** This page's peer id for the table, kept across reconnects (the host knows the guest by it). */
  readonly peer: string;
  readonly client: GuestGameClient;
  readonly ice: IceServers;
  readonly location: { readonly protocol: string; readonly host: string };
  readonly now: () => number;
  /** The table ended (the host closed it, or it timed out). */
  readonly onClosed?: (reason: string) => void;
  /** The host's socket is there or not: a guest can connect only while it is. */
  readonly onHost?: (online: boolean) => void;
}

export class GuestTable {
  private readonly signaling: SignalingSocket;
  private peer: OfferingPeer | null = null;
  private connected = false;
  private hostOnline = false;
  private ended = false;
  /** A direct attempt failed: from then on this page's attempts use the TURN relay (SPEC 4.5: credentials only when needed). */
  private needsRelay = false;
  private attemptTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly pinger: ReturnType<typeof setInterval>;

  constructor(private readonly options: GuestTableOptions) {
    this.signaling = new SignalingSocket({
      url: tableSocketUrl(options.location, options.tableId, 'guest', options.peer),
      onEvent: (event) => this.onEvent(event),
    });
    this.pinger = setInterval(() => {
      if (this.connected) options.client.ping(options.now());
    }, PING_MS);
  }

  close(): void {
    this.ended = true;
    clearInterval(this.pinger);
    if (this.attemptTimer !== null) clearTimeout(this.attemptTimer);
    this.peer?.close();
    this.peer = null;
    this.signaling.close();
    this.options.client.close();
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
        this.options.onClosed?.(event.reason);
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
    if (this.ended || this.connected || this.peer !== null || !this.hostOnline) return;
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
            const link = framedLink(rtcChannel(channel), MAX_HOST_MESSAGE_CHARS);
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
      this.attemptTimer = setTimeout(() => {
        if (this.peer === peer && !this.connected) this.lost(peer);
      }, ATTEMPT_MS);
    });
  }

  /** The connection of `peer` is gone: a new attempt follows shortly, through the relay if this one never opened. */
  private lost(peer: OfferingPeer): void {
    if (this.peer !== peer) return;
    if (!this.connected) this.needsRelay = true;
    this.clearAttempt();
    peer.close();
    this.peer = null;
    this.connected = false;
    if (this.ended) return;
    setTimeout(() => this.connect(), RETRY_MS);
  }

  private clearAttempt(): void {
    if (this.attemptTimer !== null) clearTimeout(this.attemptTimer);
    this.attemptTimer = null;
  }
}
