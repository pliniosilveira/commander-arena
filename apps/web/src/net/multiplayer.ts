/**
 * The page's side of a multiplayer table (SPEC 4.5, issue 753 steps 2 and 3), between the screens and the transport: the host's
 * lobby (`HostMultiplayer`: make the table, watch the guests, choose the decks, the AI players and the turn order, start the game and
 * seat them, and come back for the next game) and a guest's join (`GuestMultiplayer`: check the table, pick a deck, connect, play,
 * leave; and what went wrong, for the join page to explain). The screens subscribe and read a plain view of it.
 */
import type { ReplayDeck } from '@commander-arena/cards';
import type { SeatId } from '@commander-arena/engine';
import type {
  GameClient,
  GameStarted,
  NewGameOptions,
  ResumedGame,
  SeatLink,
  Snapshot,
} from '../game/protocol';
import type { SavedTableGame, TableMeta, TableSaveStore } from '../game/table-save';
import { type GuestGame, GuestGameClient, type GuestStatus, LEAVE_CLOSE_MS } from './guest-client';
import { GuestTable } from './guest-table';
import {
  type GuestInfo,
  HostSession,
  type PreparedDeck,
  type ReadyGuest,
  type SeatConnector,
} from './host-session';
import {
  closeTableAt,
  createTable,
  HostTable,
  type HostTableStatus,
  inviteUrl,
} from './host-table';
import { IceServers } from './ice';
import { type LobbyAi, lobbyOf, moveKey, seatKeys, shuffledKeys } from './lobby';
import { type ClosedCode, checkTable, newPeerId, type TableCheck } from './signaling';
import {
  type LobbyInfo,
  type RefusalCode,
  seatLabelOf,
  type TableSeat,
  type Versions,
} from './wire';

/**
 * Calls a job once, right after the next game starts and before its first answer reaches the page: the host seats its guests there,
 * since a guest's link needs the game (`GameHost.connect`).
 */
export class NewGameHook {
  private next: ((started: GameStarted) => Promise<void>) | null = null;
  private table: TableMeta | null = null;

  /** `table`: the multiplayer table the next game is played at, saved with it so the host's page can resume it (step 4). */
  once(job: (started: GameStarted) => Promise<void>, table: TableMeta | null = null): void {
    this.next = job;
    this.table = table;
  }

  wrap(client: GameClient): GameClient {
    return {
      ...client,
      newGame: async (options: NewGameOptions) => {
        const table = this.table;
        this.table = null;
        const started = await client.newGame(table === null ? options : { ...options, table });
        const job = this.next;
        this.next = null;
        if (job !== null) await job(started);
        return started;
      },
      act: (action) => client.act(action),
      undo: () => client.undo(),
      gameRecord: () => client.gameRecord(),
      ...(client.resumeGame === undefined
        ? {}
        : { resumeGame: () => client.resumeGame?.() ?? Promise.resolve(null) }),
    };
  }
}

/**
 * A saved game of a table found when the host's page opened (issue 753 step 4): the menu offers to resume it while its table is
 * still there; once the table is gone (or the page is of another version), the game is over and the menu says so.
 */
export type SavedOffer =
  | { readonly kind: 'offer'; readonly table: TableMeta }
  | { readonly kind: 'resuming'; readonly table: TableMeta }
  | {
      readonly kind: 'ended';
      readonly table: TableMeta;
      /** Why: the table closed (`gone`), the app was updated (`version`), or the save could not be replayed (`broken`). */
      readonly reason: 'gone' | 'version' | 'broken';
    };

export interface HostView {
  readonly tableId: string | null;
  readonly invite: string | null;
  readonly status: HostTableStatus | 'creating' | 'failed';
  readonly problem: string | null;
  readonly guests: readonly GuestInfo[];
  /** The host's own deck, once chosen. */
  readonly hostDeck: { readonly id: string; readonly name: string } | null;
  readonly ais: readonly LobbyAi[];
  /** The turn order the host set: seat keys after the host's (`lobby.ts`). */
  readonly order: readonly string[];
  /** The table as every page shows it. */
  readonly lobby: LobbyInfo;
  /** A game of this table is on. */
  readonly inGame: boolean;
  /** A saved game of an earlier visit of this page, to resume or that ended (step 4); null when there is none. */
  readonly saved: SavedOffer | null;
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
  /** The saved game of a table (step 4), read when the page opens; the game Worker writes it. */
  readonly save?: Pick<TableSaveStore, 'loadTable' | 'load'>;
  /** A saved game that can no longer be resumed: the page keeps its record like any finished game's. */
  readonly onEnded?: (saved: SavedTableGame) => void;
}

/** How many guests a table seats: the engine plays at most four seats, and the host is one. */
export const MAX_TABLE_GUESTS = 3;

/** Who plays which seat, for `HostMultiplayer.start`: each guest's peer by seat, and every seat's name and deck. */
export interface StartPlan {
  readonly seatOf: ReadonlyMap<string, SeatId>;
  readonly seats: readonly TableSeat[];
}

export class HostMultiplayer {
  private session: HostSession | null = null;
  private table: HostTable | null = null;
  private hostName = 'Host';
  private nextAi = 1;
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
    this.hostName = hostName;
    if (this.table !== null || this.view.status === 'creating') {
      this.set({});
      return;
    }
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
      now: this.deps.now,
      onStatus: (status, reason) =>
        this.set({ status, ...(reason === undefined ? {} : { problem: reason }) }),
    });
    this.set({
      tableId: created.id,
      invite: inviteUrl(location.origin, location.pathname, created.id),
    });
  }

  setHostDeck(id: string, name: string): void {
    this.set({ hostDeck: { id, name } });
  }

  addAi(id: string, name: string): void {
    const key = `a${this.nextAi}`;
    this.nextAi += 1;
    this.set({ ais: [...this.view.ais, { key, id, name }] });
  }

  changeAi(key: string, id: string, name: string): void {
    this.set({ ais: this.view.ais.map((ai) => (ai.key === key ? { key, id, name } : ai)) });
  }

  removeAi(key: string): void {
    this.set({ ais: this.view.ais.filter((ai) => ai.key !== key) });
  }

  /** Moves a seat one place earlier or later in the turn order. */
  move(key: string, delta: -1 | 1): void {
    this.set({ order: moveKey(seatKeys(this.view.lobby), key, delta) });
  }

  /** A random turn order for the seats after the host's. */
  shuffle(random: () => number = Math.random): void {
    this.set({ order: shuffledKeys(seatKeys(this.view.lobby), random) });
  }

  /** Removes a guest between games (`HostSession.remove`). */
  removeGuest(key: string): boolean {
    return this.session?.remove(key) ?? false;
  }

  ready(): ReadyGuest[] {
    return this.session?.ready() ?? [];
  }

  /**
   * Starts the game with `options` (`plan` says which seat each guest plays) through `startGame`, the page's store: right after the
   * game exists each guest gets its seat's link and the game.
   */
  async start(plan: StartPlan, startGame: () => Promise<void>): Promise<void> {
    const session = this.session;
    if (session === null) return;
    const connector = this.connector();
    const guests = session.guests();
    const table: TableMeta | null =
      this.view.tableId === null
        ? null
        : {
            tableId: this.view.tableId,
            hostName: this.hostName,
            versions: this.deps.versions,
            guests: [...plan.seatOf].flatMap(([peer, seat]) => {
              const guest = guests.find((g) => g.peer === peer);
              return guest === undefined
                ? []
                : [{ peer, key: guest.key, name: guest.name ?? 'Guest', seat }];
            }),
            seats: plan.seats,
            hostDeck: this.view.hostDeck,
            ais: this.view.ais,
            order: this.view.order,
          };
    this.deps.hook.once(() => session.seatGuests(connector, plan.seatOf, plan.seats), table);
    this.set({ inGame: true });
    await startGame();
  }

  private connector(): SeatConnector {
    const { worker, proxify } = this.deps;
    return {
      connectSeat: (seat: SeatId, push: (snapshot: Snapshot) => void): Promise<SeatLink> => {
        if (worker.connectSeat === undefined) throw new Error('This game cannot seat guests.');
        return worker.connectSeat(seat, proxify(push));
      },
    };
  }

  /**
   * Looks for the saved game of a table when the page opens (step 4): offered to resume while its table is still there; recorded
   * and forgotten once it is not.
   */
  async checkSaved(): Promise<void> {
    const table = await this.deps.save?.loadTable();
    if (table === undefined || table === null || this.session !== null) return;
    const { versions } = this.deps;
    if (
      table.versions.build !== versions.build ||
      table.versions.engine !== versions.engine ||
      table.versions.parser !== versions.parser
    ) {
      await this.endSaved(table, 'version');
      return;
    }
    const check = await checkTable(this.deps.fetch, table.tableId, newPeerId());
    if (this.session !== null) return;
    // A server that cannot be reached says nothing: the offer stands, and resuming tells.
    if (check.kind === 'gone') await this.endSaved(table, 'gone');
    else this.set({ saved: { kind: 'offer', table } });
  }

  /** The saved game cannot be resumed: its record is kept like any finished game's, and the save is forgotten. */
  private async endSaved(table: TableMeta, reason: 'gone' | 'version' | 'broken'): Promise<void> {
    const saved = await this.deps.save?.load();
    if (saved !== undefined && saved !== null) this.deps.onEnded?.(saved);
    await this.deps.worker.discardSave?.();
    this.set({ saved: { kind: 'ended', table, reason } });
  }

  /** The host does not want the saved game: it is forgotten. */
  async declineSaved(): Promise<void> {
    const saved = this.view.saved;
    if (saved === null || saved.kind === 'resuming') return;
    this.set({ saved: null });
    if (saved.kind !== 'offer') return;
    closeTableAt(this.deps.location, saved.table.tableId);
    await this.deps.worker.discardSave?.();
  }

  /**
   * Resumes the saved game with the friends (step 4): `resumeGame` replays it on the page (the store, through the game Worker); then
   * the guests get their seats back and the page opens the same table again, where their pages find it by themselves. False when
   * the game could not be resumed (then the menu says the game ended).
   */
  async resume(resumeGame: () => Promise<ResumedGame | null>): Promise<boolean> {
    const offer = this.view.saved;
    if (offer?.kind !== 'offer' || this.session !== null) return false;
    const table = offer.table;
    this.set({ saved: { kind: 'resuming', table } });
    const resumed = await resumeGame();
    if (resumed === null) {
      await this.endSaved(table, 'broken');
      return false;
    }
    this.hostName = table.hostName;
    const session = new HostSession({
      versions: this.deps.versions,
      hostName: table.hostName,
      maxGuests: MAX_TABLE_GUESTS,
      prepareDeck: this.deps.prepareDeck,
      onChange: () => this.set({ guests: session.guests() }),
    });
    this.session = session;
    const opponents = resumed.options.opponents ?? [];
    session.restore(
      table.guests.map((g) => ({
        ...g,
        replay: resumed.options.replayDecks?.[g.seat] ?? null,
        deck: opponents[g.seat - 1]?.cards ?? null,
      })),
      this.connector(),
      table.seats,
    );
    for (const ai of table.ais) {
      const number = Number(ai.key.slice(1));
      if (Number.isSafeInteger(number) && number >= this.nextAi) this.nextAi = number + 1;
    }
    const { location } = this.deps;
    this.table = new HostTable({
      tableId: table.tableId,
      session,
      ice: new IceServers(table.tableId, this.deps.fetch, this.deps.now),
      location,
      now: this.deps.now,
      onStatus: (status, reason) =>
        this.set({ status, ...(reason === undefined ? {} : { problem: reason }) }),
    });
    this.set({
      saved: null,
      tableId: table.tableId,
      invite: inviteUrl(location.origin, location.pathname, table.tableId),
      hostDeck: table.hostDeck,
      ais: table.ais,
      order: table.order,
      guests: session.guests(),
      inGame: true,
    });
    return true;
  }

  /** The game is over or the host left it: the table is a lobby again, with the same friends connected, for the next game. */
  backToLobby(): void {
    if (!this.view.inGame) return;
    // The game is over or left: nothing to resume any more.
    void this.deps.worker.discardSave?.();
    this.session?.backToLobby();
    this.set({ inGame: false });
  }

  /** Ends the table for everyone. */
  close(): void {
    if (this.view.inGame) void this.deps.worker.discardSave?.();
    this.table?.close();
    this.table = null;
    this.session = null;
    this.view = EMPTY_HOST;
    this.set({});
  }

  private set(patch: Partial<HostView>): void {
    const next = { ...this.view, ...patch };
    const input = {
      hostName: this.hostName,
      hostDeck: next.hostDeck?.name ?? null,
      guests: next.guests,
      ais: next.ais,
      order: next.order,
    };
    this.view = { ...next, lobby: lobbyOf(input) };
    // The guests see the lobby between games; during one, it would only be noise on the channel.
    if (!this.view.inGame) this.session?.sendLobby((you) => lobbyOf(input, you));
    for (const listener of this.listeners) listener();
  }
}

const EMPTY_HOST: HostView = {
  tableId: null,
  invite: null,
  status: 'connecting',
  problem: null,
  guests: [],
  hostDeck: null,
  ais: [],
  order: [],
  lobby: { seats: [], others: [] },
  inGame: false,
  saved: null,
};

/** What went wrong for a guest's page, for the join page to explain (`join-model.ts`). */
export type GuestProblem =
  /** The table is not there: closed, expired, or a wrong link. */
  | { readonly kind: 'gone' }
  /** The table ended while this page was at it. */
  | { readonly kind: 'closed'; readonly code: ClosedCode }
  /** No room for this page right now. */
  | { readonly kind: 'full' }
  /** The host turned this page away for good. */
  | { readonly kind: 'refused'; readonly code: RefusalCode | null; readonly reason: string }
  /**
   * The connection gave up even through the relay (or with no relay to be had); `inGame`: during a game, after the page had no
   * connection for `GIVE_UP_MS`.
   */
  | { readonly kind: 'failed'; readonly relay: boolean; readonly inGame?: boolean };

export interface GuestView {
  readonly status:
    | GuestStatus
    | { readonly kind: 'idle' }
    | { readonly kind: 'closed'; readonly reason: string }
    /** The player left the table. */
    | { readonly kind: 'left' };
  readonly hostOnline: boolean;
  /** What the server said about the table when the page opened (null while asking). */
  readonly check: TableCheck | null;
  readonly problem: GuestProblem | null;
  readonly lobby: LobbyInfo | null;
  /** The last round trip to the host, in milliseconds. */
  readonly ping: number | null;
  /** The host ended the game this page was playing before it was over. */
  readonly endedEarly: boolean;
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
  private player: {
    readonly name: string;
    readonly deck: ReplayDeck;
    readonly pick: string;
  } | null = null;
  private view: GuestView = {
    status: { kind: 'idle' },
    hostOnline: false,
    check: null,
    problem: null,
    lobby: null,
    ping: null,
    endedEarly: false,
  };
  private readonly listeners = new Set<() => void>();
  private readonly peer: string;

  constructor(private readonly deps: GuestDeps) {
    const key = `ca-table-${deps.tableId}`;
    const stored = safeGet(deps.storage, `${key}-peer`);
    this.peer = stored !== null && /^[A-Za-z0-9_-]{16,64}$/.test(stored) ? stored : newPeerId();
    safeSet(deps.storage, `${key}-peer`, this.peer);
    this.client = new GuestGameClient({
      versions: deps.versions,
      now: deps.now,
      seqStore: {
        load: () => Number(safeGet(deps.storage, `${key}-seq`) ?? 0) || 0,
        save: (seq) => safeSet(deps.storage, `${key}-seq`, String(seq)),
      },
    });
    this.client.subscribe((status) => this.onStatus(status));
    this.client.onLobby(() => this.set({ lobby: this.client.lobby, ping: this.client.rtt }));
    // Before the player picks a deck: is the table there, and is there room?
    void checkTable(deps.fetch, deps.tableId, this.peer).then((check) => {
      const early: GuestProblem | null =
        this.table !== null ? null : check.kind === 'gone' ? { kind: 'gone' } : null;
      this.set({
        check,
        ...(early === null ? {} : { problem: early }),
        ...(check.kind === 'open' ? { hostOnline: check.hostOnline } : {}),
      });
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly snapshot = (): GuestView => this.view;

  /** Joins with this name and deck; `pick` is the deck's id in this browser, which the table is not told. */
  join(name: string, deck: ReplayDeck, pick: string): void {
    if (this.table !== null) return;
    this.player = { name, deck, pick };
    this.client.setPlayer(name, deck);
    this.set({ status: { kind: 'connecting' }, problem: null });
    const { tableId, location, now } = this.deps;
    this.table = new GuestTable({
      tableId,
      peer: this.peer,
      client: this.client,
      ice: new IceServers(tableId, this.deps.fetch, now),
      location,
      now,
      check: () => checkTable(this.deps.fetch, tableId, this.peer),
      onClosed: (reason, code) =>
        this.set({
          status: { kind: 'closed', reason },
          problem: code === 'gone' ? { kind: 'gone' } : { kind: 'closed', code },
        }),
      onHost: (hostOnline) => this.set({ hostOnline }),
      onFull: (full) => {
        if (full) this.set({ problem: { kind: 'full' } });
        else if (this.view.problem?.kind === 'full') this.set({ problem: null });
      },
      onFailed: (relay) =>
        this.set({ problem: { kind: 'failed', relay, inGame: this.client.inGame } }),
    });
  }

  /** The player is ready to start (or no longer); the host's answer shows in the status. */
  ready(on: boolean): void {
    this.client.setReady(on);
  }

  /** Another deck, chosen in the lobby: the host checks it again. */
  changeDeck(deck: ReplayDeck, pick: string): void {
    if (this.player !== null) this.player = { name: this.player.name, deck, pick };
    this.client.changeDeck(deck);
  }

  /** After the connection gave up: tries again. */
  retry(): void {
    if (this.view.problem?.kind !== 'failed') return;
    this.set({ problem: null });
    this.table?.retry();
  }

  /** The player leaves the table: the host is told and the page stops connecting. */
  leave(): void {
    const table = this.table;
    this.table = null;
    this.client.leave();
    // The client closes its own channel once `leave` went out; the table's socket and peer go after it. A quick "Join again"
    // reuses the client, so this close must not touch it.
    setTimeout(() => table?.close(false), LEAVE_CLOSE_MS);
    this.set({ status: { kind: 'left' }, lobby: null, problem: null });
  }

  /**
   * The options of a game the host started, with this player's own deck for its record. A page that was reloaded may have joined with
   * another deck than the one the game goes on with: then it is not known which deck to count.
   */
  optionsOf(game: GuestGame): NewGameOptions {
    const options = guestOptions(game);
    const { deck, pick } = this.player ?? {};
    if (pick === undefined || deck?.decklist === undefined) return options;
    if (game.seats[game.seat]?.deck !== deck.name) return options;
    return { ...options, ownDeck: { pick, decklist: deck.decklist } };
  }

  /** After leaving: joins again with the same name and deck. */
  rejoin(): void {
    const player = this.player;
    if (player === null || this.table !== null) return;
    this.client.reopen();
    this.join(player.name, player.deck, player.pick);
  }

  /**
   * The player leaves the game screen: the table's lobby page comes back. A game still going on is conceded first, so the others
   * do not wait on this seat.
   */
  leaveGame(over: boolean): void {
    if (this.client.inGame && !over) void this.client.act({ kind: 'concede' });
  }

  private onStatus(status: GuestStatus): void {
    const wasPlaying = this.view.status.kind === 'playing';
    if (status.kind === 'refused') {
      // Turned away for good: the table's socket goes too, which frees the place.
      const table = this.table;
      this.table = null;
      queueMicrotask(() => table?.close());
      this.set({ status, problem: { kind: 'refused', code: status.code, reason: status.reason } });
      return;
    }
    const endedEarly =
      status.kind === 'playing'
        ? false
        : wasPlaying && status.kind === 'lobby'
          ? !this.lastGameOver
          : this.view.endedEarly;
    this.set({ status, endedEarly });
  }

  /** Whether the last game this page saw had a result: set by the page (`noteGameOver`). */
  private lastGameOver = false;

  /** The page's store saw the game end (or start again). */
  noteGameOver(over: boolean): void {
    this.lastGameOver = over;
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
