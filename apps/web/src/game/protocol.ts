/**
 * What crosses the Worker boundary (SPEC 10, D-016): plain, structured-cloneable data only.
 * The Worker owns the real `GameState`; a page only ever sees a `GameView` for its own human seat.
 * The same data will cross the data channel to a guest's page (issue 753, `SeatLink`).
 */
import type { AdvisorStatus, PlanAdvisor } from '@commander-arena/ai';
import type { GameRecord, ReplayDeck } from '@commander-arena/cards';
import type {
  Ability,
  Action,
  DeckConfig,
  GameEvent,
  GameView,
  ObjectId,
  SeatId,
} from '@commander-arena/engine';
import type { LookedCard } from './looked-cards';
import type { GameRecap } from './recap-types';
import type { RevealedCard } from './revealed-cards';
import type { PrintedTypes } from './type-changes';

/**
 * The seat of the page that runs the host: always a human, and in a game of one human the only one. Every
 * other seat (1 to 3) is an AI, or a human playing from another page when `OpponentOptions.human` says so
 * (issue 753).
 */
export const HOST_SEAT: SeatId = 0;
/** The first AI seat: the only one in a two-player game. */
export const FIRST_AI_SEAT: SeatId = 1;

/**
 * Which agent plays the opponent: `'normal'` is the `HeuristicAgent`, the only level there is (the
 * difficulty setting was removed, D-168); `'casual'` is the `CasualAgent` of M3, the opponent the tests
 * were written against (reachable from the player only through `?ai=casual`). `'claude'` is the Claude opponent
 * (issue 624): a `PlannedAgent` that follows Claude's plans and lets the `HeuristicAgent` decide the rest; Claude is
 * reached through the advisor the page hands the Worker (`GameClient.setAdvisor`, `game/claude/`).
 */
export type AiKind = 'casual' | 'normal' | 'claude';

export function isAiKind(value: unknown): value is AiKind {
  return value === 'casual' || value === 'normal' || value === 'claude';
}

/** One AI opponent: the same fields as the singular `ai*` options of `NewGameOptions`. */
export interface OpponentOptions {
  readonly deck: string;
  readonly cards?: DeckConfig;
  readonly preconName?: string;
  readonly emblems?: readonly { readonly text: string; readonly abilities: readonly Ability[] }[];
  /**
   * A human plays this seat from another page (issue 753), not an AI: no agent is made for it, and its actions come
   * through its `SeatLink`. `name` is what the other players' pages call them ("Waiting for Ana").
   */
  readonly human?: { readonly name?: string };
}

/**
 * A human seat of the table and the name its player goes by, when they gave one (issue 753). `away`: a guest whose
 * page has no link to the host right now (it dropped, or has not joined yet). `graceOver`: the game has waited on that
 * guest for `RECONNECT_GRACE_MS`, and the host may settle the seat (`GameClient.resolveAbsent`).
 */
export interface PlayerSeat {
  readonly seat: SeatId;
  readonly name?: string;
  readonly away?: true;
  readonly graceOver?: true;
}

/**
 * How long the game waits on a guest who dropped, counted from the moment it needs their decision, before the host may
 * settle the seat (issue 753). Until the host does, the game keeps waiting: a guest may come back at any time.
 */
export const RECONNECT_GRACE_MS = 120_000;

/** What the host may do with an absent guest's seat once the grace period is over: concede for them, or let the AI play it. */
export type AbsentOutcome = 'concede' | 'ai';

export interface NewGameOptions {
  readonly seed: number;
  /**
   * A hidden test deck id (`game/precons.ts`), or the id or name of a real precon or imported deck
   * when `humanCards` (or `aiCards`) is set: then it only labels that deck.
   */
  readonly humanDeck: string;
  readonly aiDeck: string;
  /**
   * An imported deck for the human seat: the engine definitions and the commander indices.
   * When present it replaces the test deck named by `humanDeck`, which then only labels it.
   */
  readonly humanCards?: DeckConfig;
  /**
   * The opponent's deck when it is a real precon (D-137): the engine definitions and the commander
   * indices, prepared by the page. When present it replaces the test deck named by `aiDeck`.
   */
  readonly aiCards?: DeckConfig;
  /** The name of the precon the opponent plays, when it is a shipped precon (not a saved deck). */
  readonly aiPreconName?: string;
  /** The same for the human seat's deck. */
  readonly humanPreconName?: string;
  /** Show the versus screen before the opening hand (the menu sets it; `?autostart` games skip it). */
  readonly intro?: boolean;
  /**
   * The first mulligan is free: after it you keep seven cards, with the London bottoming starting
   * from the second (Commander's usual rule; a house rule in two-player games, CR 103.5c).
   * Defaults to true.
   */
  readonly freeMulligan?: boolean;
  /**
   * Which agent plays the opponent (D-164). The page always sets it: `'normal'` from the menu and the
   * import screen, or `'casual'` for `?autostart` unless `&ai=` says otherwise. Absent means `'casual'`,
   * the host's default, so a host built without it behaves as before M7d.
   */
  readonly ai?: AiKind;
  /** Emblems the opponent owns from the start (the Medium and Hard levels of the challenges): the engine's abilities and the text the emblem shows. */
  readonly aiEmblems?: readonly { readonly text: string; readonly abilities: readonly Ability[] }[];
  /**
   * The AI opponents in seat order, seats 1 to N (at most three). When absent, `aiDeck`, `aiCards`,
   * `aiPreconName` and `aiEmblems` describe the one opponent of a two-player game.
   */
  readonly opponents?: readonly OpponentOptions[];
  /**
   * How each seat's deck was built, in seat order (the human first), for the replay of an AI report (issue 627): a shipped
   * precon's id, or the decklist and the card data the repository does not hold. Absent, a seat without cards is a hidden
   * test deck and a seat with cards cannot be replayed.
   */
  readonly replayDecks?: readonly ReplayDeck[];
  /**
   * The pick and the list of the player's own deck, for the record of the deck (`src/records/`), where `humanDeck` and `replayDecks`
   * do not hold them: on a guest's page. Read by the page only.
   */
  readonly ownDeck?: { readonly pick: string; readonly decklist: string };
  /** The name of the host's own player, for the other humans' pages (issue 753). Unused at a table of one human. */
  readonly hostName?: string;
  /**
   * What the page calls each seat, in seat order, at a multiplayer table (issue 753): a player by their name, an AI by its deck with
   * "(AI)" after it (`seatLabelOf`). Absent, a seat is called after its deck. Read by the page only.
   */
  readonly seatLabels?: readonly string[];
  /**
   * The multiplayer table this game is played at (issue 753 step 4): set, the host saves the game after every change, so the host's
   * page can resume it after a reload (`table-save.ts`). The host keeps it as it is.
   */
  readonly table?: TableMeta;
}

/** A guest of the table and the seat they play. */
export interface SavedGuest {
  readonly peer: string;
  /** The guest's opaque seat name in the lobby (`g1`). */
  readonly key: string;
  readonly name: string;
  readonly seat: SeatId;
}

/**
 * The page's table, saved with its game so the host's page can open it again (issue 753 step 4, `table-save.ts`): the game host
 * keeps it as it is. `seats` and `ais`
 * have the shapes of `TableSeat` and `LobbyAi` of the net code.
 */
export interface TableMeta {
  readonly tableId: string;
  readonly hostName: string;
  /** The build, engine and parser of the page that played: a page of another version cannot replay the game. */
  readonly versions: { readonly build: string; readonly engine: number; readonly parser: number };
  readonly guests: readonly SavedGuest[];
  readonly seats: readonly {
    readonly name: string;
    readonly deck: string;
    readonly human: boolean;
  }[];
  readonly hostDeck: { readonly id: string; readonly name: string } | null;
  readonly ais: readonly { readonly key: string; readonly id: string; readonly name: string }[];
  readonly order: readonly string[];
}

/** A saved game of a multiplayer table, replayed by the host (`GameClient.resumeGame`): the game, its options and its table. */
export interface ResumedGame {
  readonly started: GameStarted;
  readonly options: NewGameOptions;
  readonly table: TableMeta;
}

export type LogLevel = 'major' | 'detail';

export interface LogEntry {
  readonly id: number;
  readonly turn: number;
  /**
   * The seat whose turn it was and the round it was in when the line was written (D-153), so a turn
   * heading in the log can read "Your turn 5". Absent in a log made before they were recorded.
   */
  readonly activeSeat?: SeatId;
  readonly round?: number;
  /** The seat whose action caused the entry, or null for the game itself. */
  readonly seat: SeatId | null;
  readonly level: LogLevel;
  readonly text: string;
  /** Objects mentioned, so the page can show a card in the preview panel while it still exists. */
  readonly objects: readonly ObjectId[];
  /** Comprehensive Rules reference, shown when the log is set to show them. */
  readonly rule: string | null;
  /**
   * Set when the line is an activated ability going on the stack: the stack object, so the stack
   * panel can call it an activated ability (the view does not tell triggered from activated).
   */
  readonly activation?: ObjectId;
  /** The action that wrote the line: its index in the game's action log and the seat that took it. Absent for a line of the game itself. */
  readonly action?: { readonly index: number; readonly seat: SeatId };
}

/**
 * One action the engine accepted, with the events it produced (SPEC 12: replays are exact). At a table of several
 * humans each page gets the steps as `stepsForSeat` leaves them (issue 753): another seat's action is null (a secret
 * choice is an action too) and only the events the page draws are kept, since the raw events name cards that are hidden.
 */
export interface AppliedStep {
  readonly seat: SeatId;
  readonly action: Action | null;
  readonly events: readonly GameEvent[];
}

/**
 * A card whose face prints `*` for power or toughness (D-109, CR 208.2a, 604.3): which of the two, and
 * the words of the ability that defines it ("Defined by an ability: equal to the number of cards in
 * your hand"). The engine's view carries the derived number only, so the host sends this beside it.
 */
export interface DefinedPtNote {
  readonly power: boolean;
  readonly toughness: boolean;
  readonly text: string;
}

export interface Snapshot {
  /** Increases by one on every snapshot, so the page can drop a stale reply. */
  readonly revision: number;
  readonly view: GameView;
  /** The visible cards whose face prints `*` for power or toughness, by object id. Absent when none. */
  readonly definedPt?: Readonly<Record<string, DefinedPtNote>>;
  /**
   * The words of the play-rule static abilities (extra land drops, the top card of the library, the cost of
   * attacking, the optional untap; D-125) of the visible permanents, by object id. Absent when none.
   */
  readonly staticNotes?: Readonly<Record<string, readonly string[]>>;
  /**
   * The printed type line of the visible permanents whose types an effect changed ("an Angel in addition to its other types", issue 838,
   * `type-changes.ts`), by object id. Absent when none.
   */
  readonly typeChanges?: Readonly<Record<string, PrintedTypes>>;
  /**
   * The cards the human looked at for their own "look at the top N cards ... you may reveal" question that cannot be
   * taken (D-139, `looked-cards.ts`); absent otherwise. Never the opponent's.
   */
  readonly lookedCards?: readonly LookedCard[];
  /**
   * The cards revealed since the previous snapshot (the latest reveal; `revealed-cards.ts`). Public to both
   * players. Absent when nothing was revealed.
   */
  readonly revealed?: readonly RevealedCard[];
  /** The story of the game, once it is over for this seat (issue 1222): its own, since it holds the seat's hand. */
  readonly recap?: GameRecap;
  /**
   * The game after every human left it: it is over for them, and the AI players can finish it (`GameClient.playOn`). `offered`:
   * nobody asked them to yet; `running`: they played on, and are not done; `finished`: they are. Absent in any other game.
   */
  readonly playOn?: 'offered' | 'running' | 'finished';
  /** Everything applied since this seat's previous snapshot: its own action, then the other seats'. */
  readonly steps: readonly AppliedStep[];
  readonly log: readonly LogEntry[];
  /** Actions applied since the game began. */
  readonly actionCount: number;
  /** The same count for each AI seat that needed a fallback (absent when none did). */
  readonly aiFallbacksBySeat?: Readonly<Record<number, number>>;
  /** Decisions the AI watchdog replaced with the safe fallback (A28), over all AI seats. */
  readonly aiFallbacks: number;
  /** The engine refused the action; the snapshot is unchanged. */
  readonly error: string | null;
  /**
   * In a game against the Claude opponent: who decides for each AI seat, by seat (`AdvisorStatus`: Claude following a
   * plan, or the offline AI after a failure). Absent in other games.
   */
  readonly claudeStatus?: Readonly<Record<number, AdvisorStatus>>;
  /** How many human actions may be taken back right now (D-050). Zero when none, and always at a table of several humans. */
  readonly undoDepth: number;
  /** The human seats of the table and their names (issue 753). Absent at a table of one human, the host's. */
  readonly players?: readonly PlayerSeat[];
  /**
   * After an undo: the whole log as it stands, replacing what the page holds. Null otherwise, when
   * `log` is only the new lines.
   */
  readonly logReset: readonly LogEntry[] | null;
}

export interface UnsupportedCard {
  readonly seat: SeatId;
  readonly name: string;
  readonly count: number;
}

/** A28: shown before the first turn. */
export interface HonestySummary {
  readonly unsupported: readonly UnsupportedCard[];
}

export interface GameStarted {
  readonly snapshot: Snapshot;
  readonly summary: HonestySummary;
}

/** The human seats of a snapshot's table: its `players`, else the host's seat alone. */
export function humanSeatsOf(snapshot: Pick<Snapshot, 'players'> | null): ReadonlySet<SeatId> {
  const players = snapshot?.players;
  return new Set(players === undefined ? [HOST_SEAT] : players.map((p) => p.seat));
}

/**
 * A guest's action as it crosses the connection. `seq` counts the guest's requests from 1 up, across reconnects: a page
 * that lost the answer sends the same request again, and the host, which has seen that `seq`, does not apply it twice.
 */
export interface SeatRequest {
  readonly seat: SeatId;
  readonly seq: number;
  readonly action: Action;
}

/**
 * One human seat's line to the host (issue 753), for a player on another page. The host makes one per connection of a
 * guest seat (`GameHost.connect`); the transport of step 2 holds it at the host's end of the connection, hands it each
 * `act` message and sends back what it answers, sends the guest every snapshot the host pushes, and closes it when the
 * connection is lost. A guest that comes back gets a new link, and `start` again.
 */
export interface SeatLink {
  readonly seat: SeatId;
  /**
   * The game as this seat sees it now, and the honesty summary: the guest's first message, and the first again after a
   * reconnect. `logReset` is the seat's whole log, which replaces what the page holds.
   */
  start(): Promise<GameStarted>;
  /**
   * Applies the action after every action queued before it, from any seat, then lets the AIs answer. The answer is this
   * seat's snapshot. An action for any seat but the link's own is refused; a repeated `seq` is answered and not applied.
   */
  act(request: SeatRequest): Promise<Snapshot>;
  /** The connection is gone: the pushes stop, a later `act` is refused, and the seat is away until a new link. */
  close(): void;
}

/** Everything the page may ask the Worker. Implemented by the Worker and by an in-process host. */
export interface GameClient {
  newGame(options: NewGameOptions): Promise<GameStarted>;
  /** Acts for the host's seat (`HOST_SEAT`). */
  act(action: Action): Promise<Snapshot>;
  /** Takes back the human's last small action, if the rules of D-050 allow it. Off at a table of several humans. */
  undo(): Promise<Snapshot>;
  /**
   * Lets the AI players go on after every human left the game, up to their next action that is not a pass or the next turn; the
   * page asks again until `Snapshot.playOn` is `finished`. Refused while a human is still in the game.
   */
  playOn?(): Promise<Snapshot>;
  /**
   * The game as a replay (issue 627): the seed, the settings, how each deck was built and every action applied so far. Null
   * before a game, or when a deck's origin is not known (then the game cannot be replayed elsewhere).
   */
  gameRecord(): Promise<GameRecord | null>;
  /**
   * The advisor of the Claude opponent (issue 624), or null: the page holds the API key and calls Claude; the Worker
   * only asks the advisor (through Comlink, a proxy of the page's object), so the key never enters the Worker or the
   * game. Set before `newGame`; a game against `'claude'` without one plays with the offline AI and says so.
   */
  setAdvisor?(advisor: PlanAdvisor | null): Promise<void>;
  /**
   * Who the page is waiting on: the host calls `listener` with an AI seat each time that seat's agent starts a
   * decision, while `act` runs (the Worker answers only once, after the AI's whole run). The action bar names that seat
   * ("Waiting for Opponent 2…"). Only a notice: the page never acts on it. Null removes the listener.
   */
  setDecidingListener?(listener: ((seat: SeatId) => void) | null): Promise<void>;
  /**
   * The snapshots of the host's seat that no `act` asked for (issue 753): another human seat acted, and the game moved
   * on. Only at a table of several humans; null removes the listener. Until one is set they wait for the next answer.
   */
  setSnapshotListener?(listener: ((snapshot: Snapshot) => void) | null): Promise<void>;
  /**
   * Settles the seat of a guest who is away once the game has waited on them for `RECONNECT_GRACE_MS` (issue 753):
   * concede for them, or let the AI play the seat from now on. Refused before that; the default is to keep waiting.
   */
  resolveAbsent?(seat: SeatId, outcome: AbsentOutcome): Promise<Snapshot>;
  /**
   * A guest's `SeatLink` (`GameHost.connect`), for the transport of issue 753 step 2: the page holds the guest's data channel and
   * the Worker holds the game, so the link crosses the Worker boundary (the Worker returns it as a Comlink proxy, and `push` is a
   * proxy of the page's function).
   */
  connectSeat?(seat: SeatId, push: (snapshot: Snapshot) => void): Promise<SeatLink>;
  /**
   * Replays the saved game of a multiplayer table (issue 753 step 4: the host's page reloaded), or null when there is none or it
   * cannot be replayed.
   */
  resumeGame?(): Promise<ResumedGame | null>;
  /** Forgets the saved game of a multiplayer table: it ended, the host left it, or the host declined to resume it. */
  discardSave?(): Promise<void>;
}
