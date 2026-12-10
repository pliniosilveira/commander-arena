/**
 * The host's end of a multiplayer table (SPEC 4.5, issue 753 steps 2 and 3), framework-free: the guests' connections, from the
 * first `hello` to the game and back. Before the game a guest says hello (versions checked) and sends its deck, which the host
 * prepares and checks with the import pipeline (`validateDeck` and full support, as every deck). Once the game starts each seated
 * guest gets a `SeatLink` of the game host (`GameHost.connect`, step 1) through a `SeatConnector`: its actions go to the link,
 * which refuses an action for another seat and answers a repeated `seq` without applying it again; its snapshots go back over the
 * connection.
 *
 * A guest whose connection drops is away and tries again by itself; when the same peer connects again and says hello, it gets a
 * new link and the whole game again (`started`). The table's socket tells when a guest's page is there at all (`socketJoined`,
 * `socketLeft`): a guest is "connecting" from its socket to its first hello, and "left" once its page is closed or it said
 * `leave`. Between games the host may remove a guest, whose peer is then refused for the rest of the table; after a game
 * `backToLobby` makes the table a lobby again with everyone still connected.
 */
import type { ReplayDeck } from '@commander-arena/cards';
import type { DeckConfig, SeatId } from '@commander-arena/engine';
import type { SeatLink, Snapshot } from '../game/protocol';
import type { Link } from './link';
import {
  type LinkPath,
  type LobbyInfo,
  parseGuestMessage,
  type RefusalCode,
  type SeatState,
  type TableSeat,
  type Versions,
  versionMismatch,
} from './wire';

/** The host's game as the table needs it: a link for a guest's seat. The page's is the game Worker (`GameClient.connectSeat`). */
export interface SeatConnector {
  connectSeat(seat: SeatId, push: (snapshot: Snapshot) => void): Promise<SeatLink>;
}

export type PreparedDeck =
  | { readonly ok: true; readonly deck: DeckConfig }
  | { readonly ok: false; readonly reason: string };

/** A guest as the host's lobby shows it. */
export interface GuestInfo {
  readonly peer: string;
  /** The guest's seat name in the lobby (`g1`, `g2`, …): what other pages see instead of the peer id. */
  readonly key: string;
  /** The name the guest gave, or null before its first hello. */
  readonly name: string | null;
  /** The name of the guest's deck once it was accepted, else null. */
  readonly deck: string | null;
  /** Why the guest's deck was refused, if it was. */
  readonly deckProblem: string | null;
  /** The guest pressed Ready (with an accepted deck, on this connection). The game starts only when every connected guest is. */
  readonly ready: boolean;
  readonly connected: boolean;
  readonly state: SeatState;
  readonly path: LinkPath | null;
  /** The last round trip the guest measured, in milliseconds. */
  readonly ping: number | null;
  readonly seat: SeatId | null;
}

/** A guest of a saved game, given back their place when the host's page resumes it (issue 753 step 4). */
export interface RestoredGuest {
  readonly peer: string;
  readonly key: string;
  readonly name: string;
  readonly seat: SeatId;
  /** The guest's deck as the game has it, so they can be ready for the next game without sending it again. */
  readonly replay: ReplayDeck | null;
  readonly deck: DeckConfig | null;
}

/** A guest ready to play: greeted and with an accepted deck. */
export interface ReadyGuest {
  readonly peer: string;
  readonly key: string;
  readonly name: string;
  readonly replay: ReplayDeck;
  readonly deck: DeckConfig;
}

export interface HostSessionOptions {
  readonly versions: Versions;
  readonly hostName: string;
  /** How many guests the table seats. */
  readonly maxGuests: number;
  readonly prepareDeck: (deck: ReplayDeck) => Promise<PreparedDeck>;
  /** Something the lobby shows changed. */
  readonly onChange?: () => void;
}

interface Guest {
  readonly peer: string;
  readonly key: string;
  /** Null until the first hello. */
  name: string | null;
  link: Link | null;
  /** The page's socket to the table is open. */
  socket: boolean;
  /** A channel was open once: a guest without one is away, not still joining. */
  linkedBefore: boolean;
  /** The page is closed, or the player left. */
  left: boolean;
  path: LinkPath | null;
  ping: number | null;
  /** Counts the guest's connections, so the events of a replaced one are ignored. */
  generation: number;
  greeted: boolean;
  replay: ReplayDeck | null;
  deck: DeckConfig | null;
  deckProblem: string | null;
  ready: boolean;
  seat: SeatId | null;
  seatLink: SeatLink | null;
}

/** How long a refused page has to read the refusal before the host closes the channel (the guest closes it at once itself). */
export const REFUSAL_CLOSE_MS = 3000;

function refuse(link: Link, reason: string, code: RefusalCode): void {
  link.send({ type: 'refused', reason, code });
  setTimeout(() => link.close(), REFUSAL_CLOSE_MS);
}

/** Guests who left are kept in the lobby's list until a game starts; past this many entries the oldest who left go. */
const MAX_ENTRIES = 8;

export function stateOf(guest: {
  readonly link: unknown;
  readonly greeted: boolean;
  readonly left: boolean;
  readonly linkedBefore: boolean;
}): SeatState {
  if (guest.link !== null && guest.greeted) return 'connected';
  if (guest.left) return 'left';
  if (guest.linkedBefore && guest.link === null) return 'away';
  return 'connecting';
}

export class HostSession {
  private readonly guestsByPeer = new Map<string, Guest>();
  /** Peers the host removed: refused for the rest of the table. */
  private readonly banned = new Set<string>();
  private nextKey = 1;
  /** What each guest was last sent as the lobby, to send it only when it changed. */
  private readonly sentLobby = new Map<string, string>();
  private game: { readonly connector: SeatConnector; readonly seats: readonly TableSeat[] } | null =
    null;

  constructor(private readonly options: HostSessionOptions) {}

  private newGuest(peer: string): Guest {
    const guest: Guest = {
      peer,
      key: `g${this.nextKey}`,
      name: null,
      link: null,
      socket: false,
      linkedBefore: false,
      left: false,
      path: null,
      ping: null,
      generation: 0,
      greeted: false,
      replay: null,
      deck: null,
      deckProblem: null,
      ready: false,
      seat: null,
      seatLink: null,
    };
    this.nextKey += 1;
    this.guestsByPeer.set(peer, guest);
    this.prune();
    return guest;
  }

  /** Forgets the oldest guests who left, past `MAX_ENTRIES`. */
  private prune(): void {
    for (const guest of [...this.guestsByPeer.values()]) {
      if (this.guestsByPeer.size <= MAX_ENTRIES) return;
      if (guest.left && guest.link === null) this.guestsByPeer.delete(guest.peer);
    }
  }

  /** Guests other than `peer` who hold a place: everyone not gone. */
  private othersAtTable(peer: string): number {
    let count = 0;
    for (const g of this.guestsByPeer.values()) {
      if (g.peer !== peer && !g.left && (g.linkedBefore || g.link !== null || g.socket)) count += 1;
    }
    return count;
  }

  /** The table's socket says a guest's page is there: it shows as connecting until its channel opens. */
  socketJoined(peer: string): void {
    if (this.banned.has(peer)) return;
    let guest = this.guestsByPeer.get(peer);
    if (guest === undefined) {
      // A latecomer to a game in progress is refused when its channel opens; it gets no place in the list.
      if (this.game !== null) return;
      guest = this.newGuest(peer);
    }
    guest.socket = true;
    guest.left = false;
    this.changed();
  }

  /** The table's socket of a guest's page closed: the page is gone (closed or reloading). */
  socketLeft(peer: string): void {
    const guest = this.guestsByPeer.get(peer);
    if (guest === undefined) return;
    guest.socket = false;
    if (guest.link === null) {
      // Gone before it ever connected: nothing to show. Gone after: it left.
      if (!guest.linkedBefore && this.game === null) this.guestsByPeer.delete(peer);
      else guest.left = true;
    }
    this.changed();
  }

  /** A connection from a guest's page is open. The same peer coming back replaces its old connection. */
  attach(peer: string, link: Link): void {
    if (this.banned.has(peer)) {
      refuse(link, 'The host removed you from this table.', 'removed');
      return;
    }
    let guest = this.guestsByPeer.get(peer);
    const placeholder = guest !== undefined && !guest.linkedBefore && guest.link === null;
    if (guest === undefined || placeholder) {
      const refusal: [string, RefusalCode] | null =
        this.game !== null
          ? ['This game has already started.', 'started']
          : this.othersAtTable(peer) >= this.options.maxGuests
            ? ['The table is full.', 'full']
            : null;
      if (refusal !== null) {
        if (guest !== undefined) this.guestsByPeer.delete(peer);
        refuse(link, ...refusal);
        this.changed();
        return;
      }
      guest ??= this.newGuest(peer);
    }
    const old = guest.link;
    guest.linkedBefore = true;
    guest.left = false;
    guest.socket = true;
    guest.path = null;
    guest.generation += 1;
    guest.greeted = false;
    // A new connection starts not ready: the player presses Ready again.
    guest.ready = false;
    guest.link = link;
    old?.close();
    const box = guest;
    const generation = guest.generation;
    link.onmessage = (message) => {
      void this.handle(box, generation, message);
    };
    link.onclose = () => this.dropped(box, generation);
    this.changed();
  }

  /** The guests, in the order they came. */
  guests(): GuestInfo[] {
    return [...this.guestsByPeer.values()].map((g) => ({
      peer: g.peer,
      key: g.key,
      name: g.name,
      deck: g.replay?.name ?? null,
      deckProblem: g.deckProblem,
      ready: g.ready,
      connected: g.link !== null && g.greeted,
      state: stateOf(g),
      path: g.path,
      ping: g.ping,
      seat: g.seat,
    }));
  }

  /** The route the guest's connection took, once the browser knows it. */
  setPath(peer: string, path: LinkPath | null): void {
    const guest = this.guestsByPeer.get(peer);
    if (guest === undefined || guest.link === null || guest.path === path) return;
    guest.path = path;
    this.changed();
  }

  /**
   * Removes a guest between games: their page is told and their connection closed, and their peer is refused from then on.
   * False during a game (the seat is theirs until the game ends) or for a guest not at the table.
   */
  remove(key: string): boolean {
    if (this.game !== null) return false;
    const guest = [...this.guestsByPeer.values()].find((g) => g.key === key);
    if (guest === undefined) return false;
    this.banned.add(guest.peer);
    this.guestsByPeer.delete(guest.peer);
    this.sentLobby.delete(guest.peer);
    guest.generation += 1;
    if (guest.link !== null) refuse(guest.link, 'The host removed you from this table.', 'removed');
    this.changed();
    return true;
  }

  /**
   * Sends every connected guest the lobby as `lobbyFor` makes it for them (their own seat marked), when it changed since the
   * last time they were sent it.
   */
  sendLobby(lobbyFor: (key: string) => LobbyInfo): void {
    for (const g of this.guestsByPeer.values()) {
      if (g.link === null || !g.greeted) continue;
      const lobby = lobbyFor(g.key);
      const text = JSON.stringify(lobby);
      if (this.sentLobby.get(g.peer) === text) continue;
      this.sentLobby.set(g.peer, text);
      g.link.send({ type: 'lobby', lobby });
    }
  }

  /**
   * The game is over (or the host ended it): the table is a lobby again. Every guest keeps their place and deck, loses their
   * seat's link and must press Ready again; the connected ones are told.
   */
  backToLobby(): void {
    if (this.game === null) return;
    this.game = null;
    for (const g of this.guestsByPeer.values()) {
      g.seatLink?.close();
      g.seatLink = null;
      g.seat = null;
      g.ready = false;
      if (g.link !== null && g.greeted) g.link.send({ type: 'back-to-lobby' });
    }
    this.sentLobby.clear();
    this.changed();
  }

  /** The guests who pressed Ready: connected, greeted, with an accepted deck. */
  ready(): ReadyGuest[] {
    const out: ReadyGuest[] = [];
    for (const g of this.guestsByPeer.values()) {
      if (g.link !== null && g.greeted && g.ready && g.replay !== null && g.deck !== null) {
        out.push({
          peer: g.peer,
          key: g.key,
          name: g.name ?? 'Guest',
          replay: g.replay,
          deck: g.deck,
        });
      }
    }
    return out;
  }

  get started(): boolean {
    return this.game !== null;
  }

  /**
   * The game has started: each guest of `seatOf` plays that seat from now on, and gets its link and the game. A guest left out
   * is told the game started without them.
   */
  async seatGuests(
    connector: SeatConnector,
    seatOf: ReadonlyMap<string, SeatId>,
    seats: readonly TableSeat[],
  ): Promise<void> {
    this.game = { connector, seats };
    const jobs: Promise<void>[] = [];
    for (const guest of [...this.guestsByPeer.values()]) {
      const seat = seatOf.get(guest.peer);
      if (seat === undefined) {
        if (guest.link !== null) refuse(guest.link, 'The game started without you.', 'started');
        this.guestsByPeer.delete(guest.peer);
        continue;
      }
      guest.seat = seat;
      if (guest.link !== null && guest.greeted) jobs.push(this.reseat(guest, guest.generation));
    }
    await Promise.all(jobs);
    this.changed();
  }

  /** The host's heartbeat (`heartbeat.ts`): a ping to every open connection, which the guest answers at once. */
  pingAll(at: number): void {
    for (const guest of this.guestsByPeer.values()) guest.link?.send({ type: 'ping', at });
  }

  /**
   * The host's page reloaded during a game and resumes it (issue 753 step 4): the guests of the saved game get their places and
   * seats back, away until their pages connect again; each gets the whole game again when it says hello.
   */
  restore(
    guests: readonly RestoredGuest[],
    connector: SeatConnector,
    seats: readonly TableSeat[],
  ): void {
    this.game = { connector, seats };
    for (const g of guests) {
      this.guestsByPeer.set(g.peer, {
        peer: g.peer,
        key: g.key,
        name: g.name,
        link: null,
        socket: false,
        linkedBefore: true,
        left: false,
        path: null,
        ping: null,
        generation: 0,
        greeted: false,
        replay: g.replay,
        deck: g.deck,
        deckProblem: null,
        ready: false,
        seat: g.seat,
        seatLink: null,
      });
      const number = Number(g.key.slice(1));
      if (Number.isSafeInteger(number) && number >= this.nextKey) this.nextKey = number + 1;
    }
    this.changed();
  }

  /** Every connection closes; the game's links too. */
  close(): void {
    for (const guest of this.guestsByPeer.values()) {
      guest.generation += 1;
      guest.seatLink?.close();
      guest.link?.close();
    }
    this.guestsByPeer.clear();
    this.sentLobby.clear();
  }

  private async handle(guest: Guest, generation: number, raw: unknown): Promise<void> {
    if (generation !== guest.generation || guest.link === null) return;
    const link = guest.link;
    const message = parseGuestMessage(raw);
    if (message === null) return;
    if (message.type === 'ping') {
      link.send({ type: 'pong', at: message.at });
      if (message.rtt !== undefined && message.rtt !== guest.ping) {
        guest.ping = message.rtt;
        this.changed();
      }
      return;
    }
    // The answer to the host's heartbeat: hearing it was the point (`framedLink` counts every frame).
    if (message.type === 'pong') return;
    if (message.type === 'hello') {
      const problem = versionMismatch(this.options.versions, message.versions);
      if (problem !== null) {
        // Turned away for good: the page shows why and does not come back, so it gets no place in the list.
        guest.generation += 1;
        if (guest.seat === null) this.guestsByPeer.delete(guest.peer);
        else guest.link = null;
        refuse(link, problem, 'version');
        this.changed();
        return;
      }
      guest.greeted = true;
      if (this.game === null || guest.seat === null || guest.name === null)
        guest.name = message.name;
      this.sentLobby.delete(guest.peer);
      link.send({
        type: 'welcome',
        hostName: this.options.hostName,
        inGame: this.game !== null && guest.seat !== null,
      });
      this.changed();
      if (this.game !== null && guest.seat !== null) await this.reseat(guest, generation);
      return;
    }
    if (!guest.greeted) return;
    if (message.type === 'leave') {
      // The player left on purpose: their place shows as left, and the seat of a game in progress waits as for any drop.
      guest.generation += 1;
      guest.link = null;
      guest.greeted = false;
      guest.left = true;
      guest.ready = false;
      guest.seatLink?.close();
      guest.seatLink = null;
      this.sentLobby.delete(guest.peer);
      link.close();
      this.changed();
      return;
    }
    if (message.type === 'ready') {
      if (this.game !== null) return;
      // Only a guest with an accepted deck can be ready.
      guest.ready = message.ready && guest.deck !== null;
      link.send({ type: 'ready', ready: guest.ready });
      this.changed();
      return;
    }
    if (message.type === 'deck') {
      if (this.game !== null) return;
      // A new deck is a new thing to check: the player says Ready again.
      guest.ready = false;
      const prepared = await this.options.prepareDeck(message.deck);
      if (generation !== guest.generation || this.game !== null) return;
      guest.ready = false;
      if (prepared.ok) {
        guest.replay = message.deck;
        guest.deck = prepared.deck;
        guest.deckProblem = null;
        link.send({ type: 'deck-ok' });
      } else {
        guest.replay = null;
        guest.deck = null;
        guest.deckProblem = prepared.reason;
        link.send({ type: 'deck-refused', reason: prepared.reason });
      }
      this.changed();
      return;
    }
    // An action: only through the seat's link, which refuses another seat's action and a repeated `seq` (step 1). Before the
    // link exists the action is dropped; the guest sends it again once the game reaches it (`started`).
    const seatLink = guest.seatLink;
    if (seatLink === null) return;
    try {
      const snapshot = await seatLink.act({
        seat: message.seat,
        seq: message.seq,
        action: message.action,
      });
      if (generation === guest.generation)
        link.send({ type: 'answer', seq: message.seq, snapshot });
    } catch {
      // The link closed meanwhile: the guest sends the action again after reconnecting.
    }
  }

  /** The guest (back) at its seat: a new link of the game, and the whole game sent again. */
  private async reseat(guest: Guest, generation: number): Promise<void> {
    const game = this.game;
    const seat = guest.seat;
    if (game === null || seat === null) return;
    guest.seatLink?.close();
    guest.seatLink = null;
    let link: SeatLink;
    try {
      link = await game.connector.connectSeat(seat, (snapshot) => {
        if (generation === guest.generation) guest.link?.send({ type: 'snapshot', snapshot });
      });
    } catch {
      // The seat is not a guest's any more: the host handed it to the AI while the guest was away.
      if (generation === guest.generation && guest.link !== null) {
        guest.generation += 1;
        refuse(guest.link, 'The host handed your seat to the AI while you were away.', 'replaced');
        guest.link = null;
        guest.left = true;
        this.changed();
      }
      return;
    }
    if (generation !== guest.generation) {
      link.close();
      return;
    }
    guest.seatLink = link;
    const started = await link.start();
    if (generation !== guest.generation) return;
    guest.link?.send({ type: 'started', seat, seats: game.seats, started });
  }

  private dropped(guest: Guest, generation: number): void {
    if (generation !== guest.generation) return;
    guest.generation += 1;
    guest.link = null;
    guest.greeted = false;
    guest.seatLink?.close();
    guest.seatLink = null;
    guest.ready = false;
    guest.path = null;
    this.sentLobby.delete(guest.peer);
    // A dropped page tries again by itself (away); a page whose socket is gone too was closed (left).
    if (!guest.socket) guest.left = true;
    this.changed();
  }

  private changed(): void {
    this.options.onChange?.();
  }
}
