/**
 * What crosses the Worker boundary (SPEC 10, D-016): plain, structured-cloneable data only.
 * The Worker owns the real `GameState`; the page only ever sees a `GameView` for the human seat.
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
import type { RevealedCard } from './revealed-cards';
import type { PrintedTypes } from './type-changes';

/** The human is always seat 0; every other seat (1 to 3) is an AI. */
export const HUMAN: SeatId = 0;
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
}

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

/** One action the engine accepted, with the events it produced (SPEC 12: replays are exact). */
export interface AppliedStep {
  readonly seat: SeatId;
  readonly action: Action;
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
  /** Everything applied since the previous snapshot: the human's action, then the AI's. */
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
  /** How many human actions may be taken back right now (D-050). Zero when none. */
  readonly undoDepth: number;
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

/** Everything the page may ask the Worker. Implemented by the Worker and by an in-process host. */
export interface GameClient {
  newGame(options: NewGameOptions): Promise<GameStarted>;
  act(action: Action): Promise<Snapshot>;
  /** Takes back the human's last small action, if the rules of D-050 allow it. */
  undo(): Promise<Snapshot>;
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
}
