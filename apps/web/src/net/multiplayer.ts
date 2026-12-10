/**
 * The page's side of a multiplayer table (SPEC 4.5, issue 753 step 2), between the screens and the transport: the host's lobby
 * (`HostMultiplayer`: make the table, watch the guests, start the game and seat them) and a guest's join (`GuestMultiplayer`: pick a
 * deck, connect, play). The screens subscribe and read a plain view of it.
 */
import type { ReplayDeck } from '@commander-arena/cards';
import type { SeatId } from '@commander-arena/engine';
import type { GameClient, GameStarted, NewGameOptions, SeatLink, Snapshot } from '../game/protocol';
import { type GuestGame, GuestGameClient, type GuestStatus } from './guest-client';
import { GuestTable } from './guest-table';
import {
  type GuestInfo,
  HostSession,
  type PreparedDeck,
  type ReadyGuest,
  type SeatConnector,
} from './host-session';
import { createTable, HostTable, type HostTableStatus, inviteUrl } from './host-table';
import { IceServers } from './ice';
import { newPeerId } from './signaling';
import { seatLabelOf, type TableSeat, type Versions } from './wire';

/**
 * Calls a job once, right after the next game starts and before its first answer reaches the page: the host seats its guests there,
 * since a guest's link needs the game (`GameHost.connect`).
 */
export class NewGameHook {
  private next: ((started: GameStarted) => Promise<void>) | null = null;

  once(job: (started: GameStarted) => Promise<void>): void {
    this.next = job;
  }

  wrap(client: GameClient): GameClient {
    return {
      ...client,
      newGame: async (options: NewGameOptions) => {
        const started = await client.newGame(options);
        const job = this.next;
        this.next = null;
        if (job !== null) await job(started);
        return started;
      },
      act: (action) => client.act(action),
      undo: () => client.undo(),
      gameRecord: () => client.gameRecord(),
    };
  }
}

export interface HostView {
  readonly tableId: string | null;
  readonly invite: string | null;
  readonly status: HostTableStatus | 'creating' | 'failed';
  readonly problem: string | null;
  readonly guests: readonly GuestInfo[];
  readonly started: boolean;
}

export interface HostDeps {
  /** The game Worker, which makes the guests' links. */
  readonly worker: GameClient;
  /** Wraps a page function for the Worker (Comlink's `proxy`); the identity in tests. */
  readonly proxify: <T extends (...args: never[]) => unknown>(fn: T) => T;
  readonly hook: NewGameHook;
  readonly versions: Versions;
  readonly prepareDeck: (deck: ReplayDeck) => Promise<PreparedDeck>;
  readonly fetch: (url: string, init: RequestInit) => Promise<Response>;
  readonly location: {
    readonly protocol: string;
    readonly host: string;
    readonly origin: string;
    readonly pathname: string;
  };
  readonly now: () => number;
}

/** How many guests a table seats: the engine plays at most four seats, and the host is one. */
export const MAX_TABLE_GUESTS = 3;

export class HostMultiplayer {
  private session: HostSession | null = null;
  private table: HostTable | null = null;
  private view: HostView = EMPTY_HOST;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly deps: HostDeps) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly snapshot = (): HostView => this.view;

  /** Makes the table (once) and opens it to guests. */
  async open(hostName: string): Promise<void> {
    if (this.table !== null || this.view.status === 'creating') return;
    this.set({ status: 'creating', problem: null });
    const created = await createTable(this.deps.fetch);
    if (!created.ok) {
      this.set({ status: 'failed', problem: created.reason });
      return;
    }
    const session = new HostSession({
      versions: this.deps.versions,
      hostName,
      maxGuests: MAX_TABLE_GUESTS,
      prepareDeck: this.deps.prepareDeck,
      onChange: () => this.set({ guests: session.guests() }),
    });
    this.session = session;
    const { location } = this.deps;
    this.table = new HostTable({
      tableId: created.id,
      session,
      ice: new IceServers(created.id, this.deps.fetch, this.deps.now),
      location,
      onStatus: (status, reason) =>
        this.set({ status, ...(reason === undefined ? {} : { problem: reason }) }),
    });
    this.set({
      tableId: created.id,
      invite: inviteUrl(location.origin, location.pathname, created.id),
    });
  }

  ready(): ReadyGuest[] {
    return this.session?.ready() ?? [];
  }

  /**
   * Starts the game with `options` (seats 1 to N are `guests`, in order) through `startGame`, the page's store: right after the game
   * exists each guest gets its seat's link and the game.
   */
  async start(
    guests: readonly ReadyGuest[],
    seats: readonly TableSeat[],
    startGame: () => Promise<void>,
  ): Promise<void> {
    const session = this.session;
    if (session === null) return;
    const seatOf = new Map<string, SeatId>(guests.map((g, index) => [g.peer, index + 1]));
    const { worker, proxify } = this.deps;
    const connector: SeatConnector = {
      connectSeat: (seat: SeatId, push: (snapshot: Snapshot) => void): Promise<SeatLink> => {
        if (worker.connectSeat === undefined) throw new Error('This game cannot seat guests.');
        return worker.connectSeat(seat, proxify(push));
      },
    };
    this.deps.hook.once(() => session.seatGuests(connector, seatOf, seats));
    this.set({ started: true });
    await startGame();
  }

  /** Ends the table for everyone. */
  close(): void {
    this.table?.close();
    this.table = null;
    this.session = null;
    this.set(EMPTY_HOST);
  }

  private set(patch: Partial<HostView>): void {
    this.view = { ...this.view, ...patch };
    for (const listener of this.listeners) listener();
  }
}

const EMPTY_HOST: HostView = {
  tableId: null,
  invite: null,
  status: 'connecting',
  problem: null,
  guests: [],
  started: false,
};

export interface GuestView {
  readonly status:
    | GuestStatus
    | { readonly kind: 'idle' }
    | { readonly kind: 'closed'; readonly reason: string };
  readonly hostOnline: boolean;
}

export interface GuestDeps {
  readonly tableId: string;
  readonly versions: Versions;
  readonly fetch: (url: string, init: RequestInit) => Promise<Response>;
  readonly location: { readonly protocol: string; readonly host: string };
  readonly now: () => number;
  /** The page's session storage, or null: keeps the peer id and the last `seq` across a reload. */
  readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
}

/** The game options a guest's page starts its store with: its seat's deck as the human's, the others' as opponents. */
export function guestOptions(game: GuestGame): NewGameOptions {
  const mine = game.seats[game.seat];
  const others = game.seats.filter((_, seat) => seat !== game.seat);
  return {
    seed: 0,
    humanDeck: mine?.deck ?? '',
    aiDeck: others[0]?.deck ?? '',
    // Names by seat for the page's labels: every seat's deck, in seat order.
    opponents: others.map((s) => ({ deck: s.deck })),
    replayDecks: game.seats.map((s) => ({ name: s.deck })),
    seatLabels: game.seats.map(seatLabelOf),
  };
}

export class GuestMultiplayer {
  readonly client: GuestGameClient;
  private table: GuestTable | null = null;
  private view: GuestView = { status: { kind: 'idle' }, hostOnline: false };
  private readonly listeners = new Set<() => void>();
  private readonly peer: string;

  constructor(private readonly deps: GuestDeps) {
    const key = `ca-table-${deps.tableId}`;
    const stored = safeGet(deps.storage, `${key}-peer`);
    this.peer = stored !== null && /^[A-Za-z0-9_-]{16,64}$/.test(stored) ? stored : newPeerId();
    safeSet(deps.storage, `${key}-peer`, this.peer);
    this.client = new GuestGameClient({
      versions: deps.versions,
      seqStore: {
        load: () => Number(safeGet(deps.storage, `${key}-seq`) ?? 0) || 0,
        save: (seq) => safeSet(deps.storage, `${key}-seq`, String(seq)),
      },
    });
    this.client.subscribe((status) => this.set({ status }));
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly snapshot = (): GuestView => this.view;

  /** Joins with this name and deck. */
  join(name: string, deck: ReplayDeck): void {
    if (this.table !== null) return;
    this.client.setPlayer(name, deck);
    this.set({ status: { kind: 'connecting' } });
    const { tableId, location, now } = this.deps;
    this.table = new GuestTable({
      tableId,
      peer: this.peer,
      client: this.client,
      ice: new IceServers(tableId, this.deps.fetch, now),
      location,
      now,
      onClosed: (reason) => this.set({ status: { kind: 'closed', reason } }),
      onHost: (hostOnline) => this.set({ hostOnline }),
    });
  }

  /** The player is ready to start (or no longer); the host's answer shows in the status. */
  ready(on: boolean): void {
    this.client.setReady(on);
  }

  leave(): void {
    this.table?.close();
    this.table = null;
  }

  private set(patch: Partial<GuestView>): void {
    this.view = { ...this.view, ...patch };
    for (const listener of this.listeners) listener();
  }
}

function safeGet(storage: GuestDeps['storage'], key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeSet(storage: GuestDeps['storage'], key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // No storage: a reload starts as a new guest.
  }
}
