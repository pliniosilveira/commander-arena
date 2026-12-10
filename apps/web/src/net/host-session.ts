/**
 * The host's end of a multiplayer table (SPEC 4.5, issue 753 step 2), framework-free: the guests' connections, from the first
 * `hello` to the game. Before the game a guest says hello (versions checked) and sends its deck, which the host prepares and checks
 * with the import pipeline (`validateDeck` and full support, as every deck). Once the game starts each seated guest gets a
 * `SeatLink` of the game host (`GameHost.connect`, step 1) through a `SeatConnector`: its actions go to the link, which refuses an
 * action for another seat and answers a repeated `seq` without applying it again; its snapshots go back over the connection.
 *
 * A guest whose connection drops is away (step 1 waits on them); when the same peer connects again and says hello, it gets a new
 * link and the whole game again (`started`).
 */
import type { ReplayDeck } from '@commander-arena/cards';
import type { DeckConfig, SeatId } from '@commander-arena/engine';
import type { SeatLink, Snapshot } from '../game/protocol';
import type { Link } from './link';
import { parseGuestMessage, type TableSeat, type Versions, versionMismatch } from './wire';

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
  readonly name: string;
  /** The name of the guest's deck once it was accepted, else null. */
  readonly deck: string | null;
  /** Why the guest's deck was refused, if it was. */
  readonly deckProblem: string | null;
  /** The guest pressed Ready (with an accepted deck, on this connection). The game starts only when every connected guest is. */
  readonly ready: boolean;
  readonly connected: boolean;
  readonly seat: SeatId | null;
}

/** A guest ready to play: greeted and with an accepted deck. */
export interface ReadyGuest {
  readonly peer: string;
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
  name: string;
  link: Link | null;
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

function refuse(link: Link, reason: string): void {
  link.send({ type: 'refused', reason });
  setTimeout(() => link.close(), REFUSAL_CLOSE_MS);
}

export class HostSession {
  private readonly guestsByPeer = new Map<string, Guest>();
  private game: { readonly connector: SeatConnector; readonly seats: readonly TableSeat[] } | null =
    null;

  constructor(private readonly options: HostSessionOptions) {}

  /** A connection from a guest's page is open. The same peer coming back replaces its old connection. */
  attach(peer: string, link: Link): void {
    let guest = this.guestsByPeer.get(peer);
    if (guest === undefined) {
      const refusal =
        this.game !== null
          ? 'This game has already started.'
          : this.guestsByPeer.size >= this.options.maxGuests
            ? 'The table is full.'
            : null;
      if (refusal !== null) {
        refuse(link, refusal);
        return;
      }
      guest = {
        peer,
        name: 'Guest',
        link: null,
        generation: 0,
        greeted: false,
        replay: null,
        deck: null,
        deckProblem: null,
        ready: false,
        seat: null,
        seatLink: null,
      };
      this.guestsByPeer.set(peer, guest);
    }
    const old = guest.link;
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
      name: g.name,
      deck: g.replay?.name ?? null,
      deckProblem: g.deckProblem,
      ready: g.ready,
      connected: g.link !== null,
      seat: g.seat,
    }));
  }

  /** The guests who pressed Ready: connected, greeted, with an accepted deck. */
  ready(): ReadyGuest[] {
    const out: ReadyGuest[] = [];
    for (const g of this.guestsByPeer.values()) {
      if (g.link !== null && g.greeted && g.ready && g.replay !== null && g.deck !== null) {
        out.push({ peer: g.peer, name: g.name, replay: g.replay, deck: g.deck });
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
        if (guest.link !== null) refuse(guest.link, 'The game started without you.');
        this.guestsByPeer.delete(guest.peer);
        continue;
      }
      guest.seat = seat;
      if (guest.link !== null && guest.greeted) jobs.push(this.reseat(guest, guest.generation));
    }
    await Promise.all(jobs);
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
  }

  private async handle(guest: Guest, generation: number, raw: unknown): Promise<void> {
    if (generation !== guest.generation || guest.link === null) return;
    const link = guest.link;
    const message = parseGuestMessage(raw);
    if (message === null) return;
    if (message.type === 'ping') {
      link.send({ type: 'pong', at: message.at });
      return;
    }
    if (message.type === 'hello') {
      const problem = versionMismatch(this.options.versions, message.versions);
      if (problem !== null) {
        refuse(link, problem);
        return;
      }
      guest.greeted = true;
      if (this.game === null || guest.seat === null) guest.name = message.name;
      link.send({ type: 'welcome', hostName: this.options.hostName });
      this.changed();
      if (this.game !== null && guest.seat !== null) await this.reseat(guest, generation);
      return;
    }
    if (!guest.greeted) return;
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
    const link = await game.connector.connectSeat(seat, (snapshot) => {
      if (generation === guest.generation) guest.link?.send({ type: 'snapshot', snapshot });
    });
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
    // Before the game a guest who leaves frees the seat; once seated, the seat waits for them.
    if (this.game === null) this.guestsByPeer.delete(guest.peer);
    this.changed();
  }

  private changed(): void {
    this.options.onChange?.();
  }
}
