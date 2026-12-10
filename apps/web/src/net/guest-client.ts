/**
 * The guest's end of a multiplayer table (SPEC 4.5, issue 753 step 2): a `GameClient` whose game is on the host's page, so the
 * guest page's store and screens work as they do against the game Worker. It holds no game state: it sends the player's actions
 * (`act`, numbered by `seq` from 1, across reconnects) and hands on the snapshots the host sends.
 *
 * Framework-free: `attach` gives it each new connection to the host (the first and every one after a drop); `guest-table.ts` makes
 * them. On every connection it says hello with its versions, sends its deck until the game has started, and once the game is on
 * sends again the actions the host has not answered (the host applies a `seq` only once).
 *
 * Between games (issue 753 step 3) it holds the lobby the host sends, and the round trip of its pings; after a game the host goes
 * back to the lobby and the next `started` is a new game (`onGame` is called for each).
 */
import type { ReplayDeck } from '@commander-arena/cards';
import type { Action, SeatId } from '@commander-arena/engine';
import type { GameClient, GameStarted, NewGameOptions, Snapshot } from '../game/protocol';
import type { Link } from './link';
import {
  type LobbyInfo,
  MAX_RTT_MS,
  parseHostMessage,
  type RefusalCode,
  type TableSeat,
  type Versions,
} from './wire';

export type GuestStatus =
  | { readonly kind: 'connecting' }
  /** Greeted by the host; `deck` is whether the host accepted the deck. */
  | {
      readonly kind: 'lobby';
      readonly hostName: string;
      readonly deck: 'checking' | 'ok';
      /** The host counts this page as ready to start. */
      readonly ready: boolean;
    }
  | { readonly kind: 'deck-refused'; readonly reason: string }
  | { readonly kind: 'playing' }
  | { readonly kind: 'reconnecting' }
  /** The host refused this page for good (versions, a full table, a game that started without it, removed). */
  | { readonly kind: 'refused'; readonly reason: string; readonly code: RefusalCode | null };

/** The game as the host started it for this page: the seat, who sits where, and the first snapshot. */
export interface GuestGame {
  readonly seat: SeatId;
  readonly seats: readonly TableSeat[];
  readonly started: GameStarted;
}

export interface GuestClientOptions {
  readonly versions: Versions;
  /** The player's name and deck; `setPlayer` gives them later, when the page chose them. */
  readonly name?: string;
  readonly deck?: ReplayDeck;
  readonly onStatus?: (status: GuestStatus) => void;
  /** The game started (called once, with the first `started`). */
  readonly onGame?: (game: GuestGame) => void;
  /**
   * Where the last `seq` is kept across a reload of the page (the session's storage): a page that comes back must go on counting,
   * or the host would take its next actions for repeats.
   */
  readonly seqStore?: { load(): number; save(seq: number): void };
  /** The clock of the pings' round trip; without it no round trip is measured. */
  readonly now?: () => number;
}

const UNDO_OFF = 'Undo is off at a table of several players.';
const GAME_OVER = 'That game is over.';
/** How long a leaving page keeps its channel open after saying `leave`. */
export const LEAVE_CLOSE_MS = 300;

export class GuestGameClient implements GameClient {
  private link: Link | null = null;
  private seq = 0;
  /** The actions sent and not answered yet, by `seq`. */
  private readonly pending = new Map<
    number,
    { readonly action: Action; readonly resolve: (s: Snapshot) => void }
  >();
  private game: GuestGame | null = null;
  private last: Snapshot | null = null;
  private listener: ((snapshot: Snapshot) => void) | null = null;
  /** Snapshots pushed before the page set its listener. */
  private early: Snapshot[] = [];
  private gameWaiters: ((game: GuestGame) => void)[] = [];
  private status: GuestStatus = { kind: 'connecting' };
  private refused = false;
  private player: { readonly name: string; readonly deck: ReplayDeck } | null;
  private hostName = '';
  private lobbyInfo: LobbyInfo | null = null;
  private lastRtt: number | null = null;
  private readonly statusListeners = new Set<(status: GuestStatus) => void>();
  private readonly gameListeners = new Set<(game: GuestGame) => void>();
  private readonly lobbyListeners = new Set<() => void>();

  constructor(private readonly options: GuestClientOptions) {
    this.player =
      options.name !== undefined && options.deck !== undefined
        ? { name: options.name, deck: options.deck }
        : null;
    this.seq = options.seqStore?.load() ?? 0;
  }

  /** The player's name and deck, before the first connection. */
  setPlayer(name: string, deck: ReplayDeck): void {
    this.player = { name, deck };
  }

  /** Calls `listener` on every status change; returns the unsubscribe. */
  subscribe(listener: (status: GuestStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  /** Calls `listener` when a game starts (at once when one is on), and for every game after it; returns the unsubscribe. */
  onGame(listener: (game: GuestGame) => void): () => void {
    if (this.game !== null) listener(this.game);
    this.gameListeners.add(listener);
    return () => this.gameListeners.delete(listener);
  }

  /** Calls `listener` when the lobby the host sent or the measured round trip changes; returns the unsubscribe. */
  onLobby(listener: () => void): () => void {
    this.lobbyListeners.add(listener);
    return () => this.lobbyListeners.delete(listener);
  }

  get currentStatus(): GuestStatus {
    return this.status;
  }

  /** The table as the host last sent it (null before the first). */
  get lobby(): LobbyInfo | null {
    return this.lobbyInfo;
  }

  /** The last round trip to the host, in milliseconds. */
  get rtt(): number | null {
    return this.lastRtt;
  }

  /** A game is on for this page. */
  get inGame(): boolean {
    return this.game !== null;
  }

  /** False once the host refused this page for good: then no reconnect is tried. */
  get wantsConnection(): boolean {
    return !this.refused;
  }

  /** A new open connection to the host. */
  attach(link: Link): void {
    const old = this.link;
    this.link = link;
    old?.close();
    link.onmessage = (raw) => {
      if (this.link === link) this.handle(link, raw);
    };
    link.onclose = () => {
      if (this.link !== link) return;
      this.link = null;
      if (!this.refused)
        this.setStatus({ kind: this.game === null ? 'connecting' : 'reconnecting' });
    };
    link.send({ type: 'hello', versions: this.options.versions, name: this.player?.name ?? '' });
  }

  /** The connection was lost before it opened, or a reconnect started. */
  noteReconnecting(): void {
    if (!this.refused && this.link === null) {
      this.setStatus({ kind: this.game === null ? 'connecting' : 'reconnecting' });
    }
  }

  private handle(link: Link, raw: unknown): void {
    const message = parseHostMessage(raw);
    if (message === null) return;
    switch (message.type) {
      case 'welcome':
        this.hostName = message.hostName;
        // The host has no game for this page any more: the one it held ended while it was away.
        if (this.game !== null && message.inGame === false) this.endGame();
        if (this.game === null) {
          this.setStatus({
            kind: 'lobby',
            hostName: message.hostName,
            deck: 'checking',
            ready: false,
          });
          if (this.player !== null) link.send({ type: 'deck', deck: this.player.deck });
        }
        return;
      case 'refused':
        this.refused = true;
        this.setStatus({ kind: 'refused', reason: message.reason, code: message.code ?? null });
        link.close();
        return;
      case 'deck-ok':
        if (this.status.kind === 'lobby') {
          this.setStatus({ ...this.status, deck: 'ok', ready: false });
        }
        return;
      case 'ready':
        if (this.status.kind === 'lobby') this.setStatus({ ...this.status, ready: message.ready });
        return;
      case 'deck-refused':
        this.setStatus({ kind: 'deck-refused', reason: message.reason });
        return;
      case 'started': {
        const first = this.game === null;
        this.game = { seat: message.seat, seats: message.seats, started: message.started };
        this.setStatus({ kind: 'playing' });
        if (first) {
          this.last = message.started.snapshot;
          this.options.onGame?.(this.game);
          for (const listener of this.gameListeners) listener(this.game);
          for (const waiter of this.gameWaiters.splice(0)) waiter(this.game);
        } else {
          // Back after a drop: the whole game again, whose `logReset` replaces the page's log.
          this.deliver(message.started.snapshot);
        }
        // The actions the host may not have seen: it applies each `seq` once.
        for (const [seq, entry] of this.pending) {
          link.send({ type: 'act', seat: message.seat, seq, action: entry.action });
        }
        return;
      }
      case 'snapshot':
        this.deliver(message.snapshot);
        return;
      case 'answer': {
        const entry = this.pending.get(message.seq);
        if (entry === undefined) return;
        this.pending.delete(message.seq);
        if (message.snapshot.error === null) this.last = message.snapshot;
        entry.resolve(message.snapshot);
        return;
      }
      case 'pong': {
        const now = this.options.now;
        if (now === undefined) return;
        const rtt = Math.min(Math.max(0, Math.round(now() - message.at)), MAX_RTT_MS);
        if (rtt !== this.lastRtt) {
          this.lastRtt = rtt;
          this.lobbyChanged();
        }
        return;
      }
      case 'ping':
        // The host's heartbeat: answered from here, not from a timer, so a background tab answers in time too.
        link.send({ type: 'pong', at: message.at });
        return;
      case 'lobby':
        this.lobbyInfo = message.lobby;
        this.lobbyChanged();
        return;
      case 'back-to-lobby':
        this.endGame();
        return;
    }
  }

  /**
   * The game this page played is over at the host: the table is a lobby again. The host kept the deck; the player presses Ready
   * for the next game. Actions still waiting get the last view back with a note.
   */
  private endGame(): void {
    if (this.game === null) return;
    this.game = null;
    const last = this.last;
    for (const entry of this.pending.values()) {
      if (last !== null) {
        entry.resolve({ ...last, steps: [], log: [], logReset: null, error: GAME_OVER });
      }
    }
    this.pending.clear();
    this.early = [];
    this.setStatus({ kind: 'lobby', hostName: this.hostName, deck: 'ok', ready: false });
  }

  private lobbyChanged(): void {
    for (const listener of this.lobbyListeners) listener();
  }

  private deliver(snapshot: Snapshot): void {
    this.last = snapshot;
    if (this.listener === null) this.early.push(snapshot);
    else this.listener(snapshot);
  }

  private setStatus(status: GuestStatus): void {
    this.status = status;
    this.options.onStatus?.(status);
    for (const listener of this.statusListeners) listener(status);
  }

  /** Tells the host whether this player is ready to start; the host's answer sets the status. */
  setReady(ready: boolean): void {
    this.link?.send({ type: 'ready', ready });
  }

  /** The game the host started: waits for it. The options are the host's to choose, so they are not used. */
  newGame(_options: NewGameOptions): Promise<GameStarted> {
    return this.gameStarted().then((game) => game.started);
  }

  gameStarted(): Promise<GuestGame> {
    const game = this.game;
    if (game !== null) return Promise.resolve(game);
    return new Promise((resolve) => this.gameWaiters.push(resolve));
  }

  act(action: Action): Promise<Snapshot> {
    const game = this.game;
    if (game === null) return Promise.reject(new Error('The game has not started.'));
    this.seq += 1;
    const seq = this.seq;
    this.options.seqStore?.save(seq);
    return new Promise((resolve) => {
      this.pending.set(seq, { action, resolve });
      // Without a connection the action waits: it is sent when the host has the guest back.
      this.link?.send({ type: 'act', seat: game.seat, seq, action });
    });
  }

  async undo(): Promise<Snapshot> {
    const last = this.last;
    if (last === null) throw new Error('The game has not started.');
    return { ...last, steps: [], log: [], logReset: null, error: UNDO_OFF };
  }

  async gameRecord(): Promise<null> {
    // The record is the host's: a guest's page cannot replay the game.
    return null;
  }

  async setSnapshotListener(listener: ((snapshot: Snapshot) => void) | null): Promise<void> {
    this.listener = listener;
    if (listener !== null) for (const snapshot of this.early.splice(0)) listener(snapshot);
  }

  /** Sends a ping, with the round trip of the last one; the host answers with a pong. */
  ping(at: number): void {
    this.link?.send(
      this.lastRtt === null ? { type: 'ping', at } : { type: 'ping', at, rtt: this.lastRtt },
    );
  }

  /** A new deck, chosen in the lobby: the host checks it again, and the player presses Ready again. */
  changeDeck(deck: ReplayDeck): void {
    if (this.player === null) return;
    this.player = { name: this.player.name, deck };
    if (this.game !== null) return;
    if (this.status.kind === 'lobby' || this.status.kind === 'deck-refused') {
      this.setStatus({ kind: 'lobby', hostName: this.hostName, deck: 'checking', ready: false });
    }
    this.link?.send({ type: 'deck', deck });
  }

  /** The player leaves the table: the host is told, then the connection closes and no reconnect is tried. */
  leave(): void {
    const link = this.link;
    this.refused = true;
    this.link = null;
    if (link === null) return;
    link.send({ type: 'leave' });
    // A moment for the message to go out before the channel closes.
    setTimeout(() => link.close(), LEAVE_CLOSE_MS);
  }

  /** After leaving, or after the connection gave up: this page may connect again. */
  reopen(): void {
    this.refused = false;
    this.lobbyInfo = null;
    this.setStatus({ kind: this.game === null ? 'connecting' : 'reconnecting' });
  }

  close(): void {
    this.refused = true;
    const link = this.link;
    this.link = null;
    link?.close();
  }
}
