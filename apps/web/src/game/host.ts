/**
 * The game host: owns the real `GameState`, applies the humans' actions, then lets the AI answer
 * until a human is asked something or the game ends. Framework-free, so the Worker wraps it and
 * tests drive it in process (SPEC 4.1, 10, 17.6 A28).
 *
 * Several human seats (issue 753): the host's own page plays `HOST_SEAT` through `act`; a player on another page
 * plays a seat through the `SeatLink` that `connect` makes. Their actions run one at a time in the order they came
 * (`SerialQueue`), each seat may act only for itself, and each gets its own view and its own log, in which "you" is
 * that seat. A seat's snapshot holds what happened since its last one; the seats that did not ask are sent theirs
 * (`push`). Undo is off at such a table: another player has already seen the action.
 *
 * Short drops: a guest whose link closes is away. The game goes on until it needs their decision, then waits; after
 * `RECONNECT_GRACE_MS` of waiting the host may concede for them or hand the seat to the AI (`resolveAbsent`), and until
 * it does the game keeps waiting. A guest that comes back gets a new link and its whole snapshot again (`start`), and
 * a request it sends twice (the same `seq`) is applied once.
 */
import {
  type AdvisorStatus,
  type Agent,
  DEFAULT_BUDGET_MS,
  type DecideContext,
  firstAcceptedAction,
  firstSafeAction,
  type PlanAdvisor,
  PlannedAgent,
  type PlayOutPool,
} from '@commander-arena/ai';
import type { GameRecord } from '@commander-arena/cards';
import {
  type Action,
  applyAction,
  createGame,
  createRng,
  type DeckConfig,
  determinize,
  firstMulliganFree,
  type GameConfig,
  type GameEvent,
  type GameState,
  type GameView,
  getView,
  mulliganDecisionOf,
  type SeatId,
} from '@commander-arena/engine';
import { type AgentExtras, createAgent } from './agents';
import {
  ADVISOR_TIMEOUT_MS,
  ClaudeLog,
  decklistsOf,
  guardedAdvisor,
  noteLine,
} from './claude-host';
import { definedPtNotes } from './defined-pt';
import { describeEvents } from './describe';
import { isUnlessPurpose } from './describe-ward';
import { gameRecordOf } from './game-record';
import { lookedCards } from './looked-cards';
import {
  type AbsentOutcome,
  type AiKind,
  type AppliedStep,
  type GameClient,
  type GameStarted,
  HOST_SEAT,
  type HonestySummary,
  type LogEntry,
  type NewGameOptions,
  type OpponentOptions,
  type PlayerSeat,
  RECONNECT_GRACE_MS,
  type ResumedGame,
  type SeatLink,
  type SeatRequest,
  type Snapshot,
  type UnsupportedCard,
} from './protocol';
import { startTally, type Tally, tallyStep } from './recap';
import { recapFor } from './recap-report';
import { revealedCards } from './revealed-cards';
import { HumanSeat, SerialQueue, stepsForSeat } from './seats';
import { staticNotes } from './static-notes';
import type { JournalEntry, SavedTableGame, TableSaveStore } from './table-save';
import { roundOf } from './turn-label';
import { typeChangeNotes } from './type-changes';

export interface HostOptions {
  /** Injected clock in milliseconds; the Worker passes `performance.now`. */
  readonly clock: () => number;
  /** Budget for one AI decision (A28). */
  readonly aiBudgetMs?: number;
  /** How far over budget an answer may run before the watchdog replaces it. */
  readonly aiMarginMs?: number;
  /**
   * Test seam: build the AI agent from the game seed and the kind the options name (`NewGameOptions.ai`,
   * `'casual'` when absent). The default is `createAgent`: `HeuristicAgent`, or
   * `CasualAgent`.
   */
  readonly makeAgent?: (seed: number, kind: AiKind, extras?: AgentExtras) => Agent;
  /** The longest the host waits on one call of the Claude advisor (`claude-host.ts`). */
  readonly advisorTimeoutMs?: number;
  /**
   * Workers that play out the AI's plannings in parallel (`play-out-pool.ts`, issue 653 step 2c): handed to
   * the agent in each decision's context. The AI decides the same with and without them; they only make it
   * faster. The Worker builds the pool, a test may give its own.
   */
  readonly playOuts?: PlayOutPool;
  /** Test seam: a hard cap on AI answers per human action, so a stuck agent cannot hang the Worker. */
  readonly maxAiSteps?: number;
  /**
   * Where the game of a multiplayer table is saved (`table-save.ts`, issue 753 step 4), so the host's page can resume it after a
   * reload. Only a game whose options name its table (`NewGameOptions.table`) is saved.
   */
  readonly tableSave?: TableSaveStore;
}

/**
 * How far a resumed host's snapshot revisions jump past the saved one. A guest's page drops a snapshot whose revision is not above
 * the one it shows, and the pages may have seen a few snapshots made after the last save (the pushes of the job the page crashed
 * in): a job makes one per human seat, so this gap is far more than any job makes.
 */
export const RESUME_REVISION_GAP = 1000;

/**
 * Undo (D-050). Only these actions may be taken back: they change nothing the opponent has seen
 * or the game's randomness has touched. Everything else (a pass, a mulligan, a declaration,
 * anything that lets the AI act or draws, shuffles or ends a step) clears the undo history.
 *
 * Triggered abilities (M5 S2): `orderTriggers` is undoable. It happens inside the priority window
 * of the action that made the abilities trigger, puts them on the stack and resolves nothing, so
 * taking it back just asks the question again. `choosePermanents`, `acceptOptional` and
 * `declineOptional` answer a question asked while an object resolves. The pass that started the
 * resolution already ended the undo window, and what follows (a sacrifice, a draw, tokens, more
 * triggers) is the game moving on, so these three clear the history like any other action.
 *
 * `activate` (an activated ability that is not a mana ability, D-075) is treated exactly like
 * `castSpell`: undoable, and the point taken before it is a cast start, so cancelling the
 * activation (during targets, payment or a sacrifice cost) returns to where it began and drops the
 * points taken inside it. The ability goes on the stack and resolves nothing, and a Cycling
 * discard is public, so taking it back reveals nothing. Once the autopilot passes and the ability
 * resolves, the AI has acted and the history clears like it does for a spell. The sacrifice that
 * pays an activation cost is a `choosePermanents` answer, which clears the history (above).
 *
 * The kicker question (CR 601.2b, `confirmOptional` with `purpose: 'kicker'`) is part of the cast
 * like the targets step: `acceptOptional` or `declineOptional` answering it is undoable, which
 * takes back to the question, and Cancel at it makes the engine rewind the whole cast (the cast
 * start point and everything after it are dropped). The answer emits no event and puts nothing
 * on the stack. Every other `confirmOptional` question answers something asked while an object
 * resolves and clears the history (above). A flashback cast (`castSpell` with `alternative`) is
 * a plain `castSpell` for all of this.
 *
 * Ward (CR 702.21a), "counter target spell unless its controller pays" (D-092) and the general
 * "[do something] unless [that player] pays" (`purpose: 'unlessPays'`, D-111, CR 118.12a) ask while the
 * ability or spell resolves, so every answer to them is a mid-resolution answer and clears the
 * history: `acceptOptional` or `declineOptional` at the question (`confirmOptional` with
 * `purpose: 'ward'` or `'counterUnlessPays'`; declining counters the spell, accepting pays life and
 * moves on to the mana) and `payAuto`, `payManual` or `cancel` at the payment (`payMana` with the
 * same purposes; `cancel` there means "do not pay" and counters the spell, it rewinds nothing,
 * so it must not drop history back to a cast start as a cancelled cast does). The pass that started
 * the resolution already ended the undo window. The legend rule's `choosePermanents` (CR 704.5j) is
 * the same kind of answer and is not in `UNDOABLE_ACTIONS`; a legendary land played into the rule
 * leaves its `playLand` point until that answer clears it.
 *
 * The "may search" question (`confirmOptional` with `purpose: 'search'`, asked of the searching
 * player, who may not be the caster) and `choosePermanents` for an effect (`purpose: 'effect'`)
 * answer something asked mid-resolution too, and are not in `UNDOABLE_ACTIONS`.
 *
 * `chooseOption` ("As this enters, choose a creature type / a color", D-100) is asked as a card is
 * played or a spell resolves and cannot be taken back: it is not in `UNDOABLE_ACTIONS`, so answering
 * it clears the history.
 *
 * `chooseCards` (a library search or a discard, M5) is the same: it answers a question asked while
 * a spell or ability resolves, and the search shuffles, reveals and moves cards, so it clears the
 * history too (it is not in `UNDOABLE_ACTIONS`).
 */
const UNDOABLE_ACTIONS: ReadonlySet<Action['kind']> = new Set([
  'playLand',
  'castSpell',
  'activate',
  'activateAbility',
  'chooseTargets',
  'payAuto',
  'payManual',
  'orderTriggers',
]);

/** True for the answer to the kicker question or to the splice question: undoable like the targets step of the same cast. */
export function answersKicker(action: Action, pending: GameState['pending']): boolean {
  // CR 702.47a, 601.2b: the cards spliced onto the Arcane spell are chosen as it is cast, so the answer is a step of the cast that Undo takes back.
  if (action.kind === 'chooseCards' && pending?.kind === 'chooseCards') {
    return pending.purpose === 'splice';
  }
  return (
    (action.kind === 'acceptOptional' || action.kind === 'declineOptional') &&
    pending?.kind === 'confirmOptional' &&
    (pending.purpose === 'kicker' ||
      pending.purpose === 'buyback' ||
      pending.purpose === 'offspring' ||
      pending.purpose === 'payLifeColorReduction' ||
      pending.purpose === 'conspire')
  );
}

/**
 * True for an answer to the question or the payment of a "counter it unless its controller pays"
 * ability, Ward's or a counterspell's (see above): never undoable, and a `cancel` at the payment is
 * not the rewind of a cast.
 */
function answersUnlessPays(action: Action, pending: GameState['pending']): boolean {
  if (pending?.kind === 'confirmOptional' && isUnlessPurpose(pending.purpose)) {
    return action.kind === 'acceptOptional' || action.kind === 'declineOptional';
  }
  return pending?.kind === 'payMana' && isUnlessPurpose(pending.purpose);
}

const NO_UNDO_EVENTS: ReadonlySet<GameEvent['kind']> = new Set([
  'cardDrawn',
  'drewFromEmptyLibrary',
  'libraryShuffled',
  // D-271: a die roll is random like a shuffle: an undo past it would let the player roll again.
  'dieRolled',
  // CR 705.2: a coin flip is random too.
  'coinFlipped',
  'mulliganTaken',
  'handKept',
  'turnBegan',
  'stepBegan',
  'gameEnded',
  'conceded',
]);
const MAX_UNDO = 40;

interface UndoPoint {
  /** The state, the action count and the log length before the action was applied. */
  readonly state: GameState;
  readonly actions: number;
  readonly log: number;
  /** What the recap had counted before the action. */
  readonly tally: Tally | null;
  /** True for the point taken before a cast began; cancelling the cast returns to it. */
  readonly castStart: boolean;
}

/**
 * The deck of a hidden test deck id. The decks are test fixtures (SPEC 17.6 A27) and live in a
 * chunk of their own (`game/precons.ts`) that loads only when a game starts from one, so the
 * production bundle does not carry them; `?autostart=<id>` still reaches them in every build.
 */
let hiddenDecks: Promise<typeof import('./precons')> | undefined;

async function hiddenDeck(id: string): Promise<DeckConfig> {
  hiddenDecks ??= import('./precons');
  const { deckFor, preconById } = await hiddenDecks;
  return deckFor(preconById(id));
}

/**
 * How far past the budget an AI answer may arrive before the watchdog replaces it (A28, D-172): half
 * the budget, as before the budget went from 1000 ms to 5000 ms (500 ms over 1000 ms). An answer is
 * kept up to `DEFAULT_BUDGET_MS + DEFAULT_MARGIN_MS` = 7500 ms.
 */
export const DEFAULT_MARGIN_MS = 2500;
const DEFAULT_MAX_AI_STEPS = 5000;

/** The opponents of a game in seat order: `opponents`, or the one the singular `ai*` fields describe. */
function opponentsOf(options: NewGameOptions): readonly OpponentOptions[] {
  if (options.opponents !== undefined && options.opponents.length > 0) return options.opponents;
  return [
    {
      deck: options.aiDeck,
      ...(options.aiCards === undefined ? {} : { cards: options.aiCards }),
      ...(options.aiPreconName === undefined ? {} : { preconName: options.aiPreconName }),
      ...(options.aiEmblems === undefined ? {} : { emblems: options.aiEmblems }),
    },
  ];
}

/** True once `seat` has lost: its player's session ends then, even if two or more other seats are still alive. */
function hasLost(state: GameState, seat: SeatId): boolean {
  return state.seats[seat]?.hasLost === true;
}

/**
 * When a human has lost while the engine's game goes on, their page sees the game as over (the owner's
 * decision, as in a two-player game): a loss for them, with the first seat still alive as the
 * winner the result type needs. The engine's own state is untouched.
 */
function endedFor(state: GameState, view: GameView, seat: SeatId): GameView {
  if (state.result !== null || !hasLost(state, seat)) return view;
  const winner = state.seats.find((s) => s.id !== seat && !s.hasLost)?.id;
  if (winner === undefined) return view;
  return { ...view, result: { kind: 'win', winner }, pending: null, decidingSeat: null };
}

/** Seat 1 plays from `seed ^ 0x5eed` as in v1; a later seat mixes its number in. */
function agentSeed(seed: number, seat: number): number {
  const base = seed ^ 0x5eed;
  return seat === 1 ? base : (base ^ Math.imul(seat, 0x9e3779b1)) >>> 0;
}

function honestySummary(config: GameConfig): HonestySummary {
  const unsupported: UnsupportedCard[] = [];
  config.decks.forEach((deck, seat) => {
    const counts = new Map<string, number>();
    for (const card of deck.cards) {
      if (card.support === 'unsupported') counts.set(card.name, (counts.get(card.name) ?? 0) + 1);
    }
    for (const [name, count] of counts) unsupported.push({ seat, name, count });
  });
  return { unsupported };
}

export class GameHost implements GameClient {
  private readonly clock: () => number;
  private readonly budgetMs: number;
  private readonly playOuts: PlayOutPool | undefined;
  private readonly marginMs: number;
  private readonly makeAgent: (seed: number, kind: AiKind, extras?: AgentExtras) => Agent;
  private readonly advisorTimeoutMs: number;
  /** The page's advisor of the Claude opponent (`setAdvisor`), or null. */
  private advisor: PlanAdvisor | null = null;
  private claudeLog = new ClaudeLog();
  private readonly maxAiSteps: number;
  /** The page's listener of `setDecidingListener`, or null. */
  private decidingListener: ((seat: SeatId) => void) | null = null;

  /** The page's listener of `setSnapshotListener`, or null. */
  private hostListener: ((snapshot: Snapshot) => void) | null = null;
  /** The actions of every page, applied one at a time. */
  private readonly queue = new SerialQueue();

  private state: GameState | null = null;
  private agents = new Map<number, Agent>();
  /** One outbox per human seat, the host's first; a seat with none is an AI's. */
  private outboxes = new Map<SeatId, HumanSeat>([[HOST_SEAT, new HumanSeat(true)]]);
  /** The human seats and their names; empty at a table of one human. */
  private players: readonly PlayerSeat[] = [];
  private summary: HonestySummary = { unsupported: [] };
  /** How this game's agents are made, for a seat the AI takes over (`resolveAbsent`). */
  private agentKind: AiKind = 'casual';
  private agentExtras: AgentExtras = {};
  private actions: { seat: number; action: Action }[] = [];
  private revision = 0;
  private logId = 0;
  private aiFallbacks = new Map<number, number>();
  private undoStack: UndoPoint[] = [];
  /** What the recap of the game counts (`recap.ts`, issue 1222); null before a game. */
  private tally: Tally | null = null;
  /** The AI players were asked to finish the game without the humans (`playOn`). */
  private playedOn = false;
  private started: { options: NewGameOptions; opponents: readonly OpponentOptions[] } | null = null;
  private readonly tableSave: TableSaveStore | undefined;
  /** The changes not saved yet, of a game that is saved (`NewGameOptions.table`); null when this game is not saved. */
  private journal: JournalEntry[] | null = null;
  /** The guests' last `seq`s as last saved, to save them again only when one changed. */
  private savedSeqs = '';
  /** True while a saved game is replayed: nothing is journaled again. */
  private replaying = false;

  constructor(options: HostOptions) {
    this.clock = options.clock;
    this.budgetMs = options.aiBudgetMs ?? DEFAULT_BUDGET_MS;
    this.playOuts = options.playOuts;
    this.marginMs = options.aiMarginMs ?? DEFAULT_MARGIN_MS;
    this.makeAgent = options.makeAgent ?? createAgent;
    this.advisorTimeoutMs = options.advisorTimeoutMs ?? ADVISOR_TIMEOUT_MS;
    this.maxAiSteps = options.maxAiSteps ?? DEFAULT_MAX_AI_STEPS;
    this.tableSave = options.tableSave;
  }

  /** Runs a job of the queue, then saves what it changed (a saved game only), before its answer goes out. */
  private job<T>(work: () => Promise<T>): Promise<T> {
    return this.queue.run(async () => {
      try {
        return await work();
      } finally {
        await this.flushSave();
      }
    });
  }

  async newGame(options: NewGameOptions): Promise<GameStarted> {
    return this.job(() => this.startGame(options));
  }

  private async startGame(options: NewGameOptions): Promise<GameStarted> {
    const created = await this.setUp(options, true);
    // A game of a multiplayer table is saved from its first change on; any other game stops the saving of an earlier one.
    this.journal = null;
    if (options.table !== undefined && this.tableSave !== undefined) {
      const { table, ...rest } = options;
      await this.tableSave.begin(table, rest);
      this.journal = [];
      this.savedSeqs = '';
    }
    this.logFor(created.state, created.state, created.events);
    this.addStep({ seat: HOST_SEAT, action: { kind: 'pass' }, events: created.events });
    // The opening decision may belong to the AI; settle it before the first snapshot.
    await this.runAi();
    this.noteWaits();
    return { snapshot: this.snapshot(HOST_SEAT, null), summary: this.summary };
  }

  /**
   * Makes the game of `options` and everything around it (the seats, the agents, the summary), without letting the AI act.
   * `prepare`: the AI seats start thinking about their first mulligan (not for a replay, where that is long decided).
   */
  private async setUp(
    options: NewGameOptions,
    prepare: boolean,
  ): Promise<ReturnType<typeof createGame>> {
    const opponents = opponentsOf(options);
    this.started = { options, opponents };
    const decks: DeckConfig[] = [options.humanCards ?? (await hiddenDeck(options.humanDeck))];
    for (const opponent of opponents) {
      decks.push(opponent.cards ?? (await hiddenDeck(opponent.deck)));
    }
    const startingEmblems = opponents.flatMap((opponent, i) =>
      (opponent.emblems ?? []).map((e) => ({ ...e, seat: i + 1 })),
    );
    const config: GameConfig = {
      seed: options.seed,
      decks,
      settings: { freeFirstMulligan: options.freeMulligan ?? true },
      ...(startingEmblems.length === 0 ? {} : { startingEmblems }),
    };
    this.actions = [];
    this.aiFallbacks = new Map();
    this.undoStack = [];
    this.tally = null;
    this.playedOn = false;
    // The host's seat, then each seat a human plays from another page. A link of the previous game is closed by this.
    const guests = opponents.flatMap((o, i) => (o.human === undefined ? [] : [i + 1]));
    this.outboxes = new Map([
      [HOST_SEAT, new HumanSeat(true)],
      ...guests.map((seat): [SeatId, HumanSeat] => [seat, new HumanSeat(false)]),
    ]);
    this.players =
      guests.length === 0
        ? []
        : [
            {
              seat: HOST_SEAT,
              ...(options.hostName === undefined ? {} : { name: options.hostName }),
            },
            ...guests.map((seat) => {
              const name = opponents[seat - 1]?.human?.name;
              return { seat, ...(name === undefined ? {} : { name }) };
            }),
          ];
    // Seat 1 keeps the seed of the two-player game, so a 1v1 game plays as it always did; the other
    // seats derive theirs from the seat.
    this.agents = new Map();
    this.claudeLog = new ClaudeLog();
    const kind = options.ai ?? 'casual';
    const created = createGame(config);
    // The Claude opponent asks the page's advisor through a guard (a time limit, no rejection), and knows the
    // other seats' decklists (A31). The key stays on the page.
    const extras: AgentExtras =
      kind === 'claude'
        ? {
            advisor: guardedAdvisor(() => this.advisor, this.advisorTimeoutMs),
            decklists: decklistsOf(decks),
            // The mulligan rules of this game, from the engine (CR 103.5c), for Claude's mulligan.
            mulliganRules: { freeFirst: firstMulliganFree(created.state) },
          }
        : {};
    this.agentKind = kind;
    this.agentExtras = extras;
    for (let seat = 1; seat <= opponents.length; seat++) {
      if (this.outboxes.has(seat)) continue;
      this.agents.set(seat, this.makeAgent(agentSeed(options.seed, seat), kind, extras));
    }
    // The AI seats' first mulligan decisions start now, in parallel, while the player looks at the opening hand:
    // their hands are dealt and nothing the player does changes them (a later mulligan is asked in turn as usual).
    // CR 903.4b: with a color of a commander to choose first, no hand is dealt yet and there is nothing to start.
    const dealt = created.state.pending?.kind === 'mulligan';
    for (const [seat, agent] of this.agents) {
      if (!prepare || !dealt || agent.prepare === undefined) continue;
      const decision = mulliganDecisionOf(created.state, seat);
      const view = getView({ ...created.state, pending: decision }, seat);
      agent.prepare(view, decision, this.decideContext(created.state, seat));
    }
    // The play-out workers load their code while the player looks at the opening hand.
    if (kind === 'normal' || kind === 'claude') this.playOuts?.warm?.();
    this.state = created.state;
    this.tally = startTally(created.state);
    this.summary = honestySummary(config);
    return created;
  }

  async act(action: Action): Promise<Snapshot> {
    return this.job(() => this.submit(HOST_SEAT, action));
  }

  /**
   * The saved game of a multiplayer table, replayed (issue 753 step 4): the host's page reloaded and resumes it. Every guest is
   * away until their page connects again; each guest's last `seq` is kept, so a request they send again is not applied twice.
   * Null when nothing is saved, or the save cannot be replayed (then it is left as it is, for the page to record and discard).
   */
  async resumeGame(): Promise<ResumedGame | null> {
    return this.job(async () => {
      const saved = await this.tableSave?.load();
      if (saved === undefined || saved === null) return null;
      try {
        const started = await this.replay(saved);
        return { started, options: { ...saved.options, table: saved.table }, table: saved.table };
      } catch {
        this.state = null;
        this.journal = null;
        return null;
      }
    });
  }

  /** Forgets the saved game of the table (the game ended, or the host left it or declined to resume it). */
  async discardSave(): Promise<void> {
    return this.queue.run(async () => {
      this.journal = null;
      await this.tableSave?.clear();
    });
  }

  /** Rebuilds the saved game through the same code that played it, so the state and every seat's log come out the same. */
  private async replay(saved: SavedTableGame): Promise<GameStarted> {
    this.journal = null;
    const created = await this.setUp({ ...saved.options, table: saved.table }, false);
    this.logFor(created.state, created.state, created.events);
    this.replaying = true;
    try {
      for (const entry of saved.entries) this.replayEntry(entry);
    } finally {
      this.replaying = false;
    }
    for (const [seat, seq] of Object.entries(saved.progress.lastSeq)) {
      const box = this.outboxes.get(Number(seat));
      if (box !== undefined && seat !== String(HOST_SEAT)) box.lastSeq = seq;
    }
    this.revision = Math.max(this.revision, saved.progress.revision) + RESUME_REVISION_GAP;
    // What the replay wrote is not news to anyone: every page gets the whole log instead.
    for (const box of this.outboxes.values()) box.take();
    this.journal = [];
    this.savedSeqs = JSON.stringify(this.guestSeqs());
    // The page may have closed while the AI was answering: it goes on from where the save stopped.
    await this.runAi();
    this.noteWaits();
    const host = this.hostOutbox();
    return { snapshot: this.snapshot(HOST_SEAT, null, [...host.logAll]), summary: this.summary };
  }

  /** One saved change, applied again as the host first applied it. */
  private replayEntry(entry: JournalEntry): void {
    const state = this.requireState();
    if (entry.kind === 'line') {
      this.gameLine(state, entry.seat, entry.text, entry.level);
      return;
    }
    if (entry.kind === 'ai-seat') {
      this.takeOver(state, entry.seat);
      return;
    }
    if (this.humansOut(state)) this.playedOn = true;
    const applied = applyAction(state, entry.seat, entry.action);
    if (!applied.ok) throw new Error(`The saved game does not replay: ${applied.error}`);
    this.state = applied.state;
    this.actions.push({ seat: entry.seat, action: entry.action });
    this.addStep({ seat: entry.seat, action: entry.action, events: applied.events });
    const at = { index: this.actions.length - 1, seat: entry.seat };
    this.logFor(state, applied.state, applied.events, entry.action, at);
  }

  /** The highest `seq` handled for each guest's seat. */
  private guestSeqs(): Record<number, number> {
    const out: Record<number, number> = {};
    for (const [seat, box] of this.outboxes) if (seat !== HOST_SEAT) out[seat] = box.lastSeq;
    return out;
  }

  /** Notes a change of a saved game, to be saved at the end of the job. */
  private record(entry: JournalEntry): void {
    if (this.journal !== null && !this.replaying) this.journal.push(entry);
  }

  /**
   * Saves the changes of the job that just ran (a saved game only), before its answer goes out: a request whose answer a page saw
   * is in the save. A game that ended is not kept: there is nothing to resume.
   */
  private async flushSave(): Promise<void> {
    const save = this.tableSave;
    const journal = this.journal;
    const state = this.state;
    if (save === undefined || journal === null || state === null) return;
    if (state.result !== null) {
      this.journal = null;
      await save.clear();
      return;
    }
    const lastSeq = this.guestSeqs();
    const seqs = JSON.stringify(lastSeq);
    if (journal.length === 0 && seqs === this.savedSeqs) return;
    this.journal = [];
    this.savedSeqs = seqs;
    await save.append(journal, { lastSeq, revision: this.revision, turn: state.turn.number });
  }

  /**
   * The line of a guest's seat (issue 753): its actions join the same queue as everyone's, and the snapshots it did
   * not ask for go to `push`. A new link for the seat replaces the old one, which can then no longer act; so does a new
   * game. Throws for the host's seat or an AI's.
   */
  connect(seat: SeatId, push: (snapshot: Snapshot) => void): SeatLink {
    const box = this.outboxes.get(seat);
    if (box === undefined || seat === HOST_SEAT) {
      throw new Error(`Seat ${seat} is not a seat a guest plays.`);
    }
    box.generation += 1;
    box.push = push;
    const generation = box.generation;
    const live = () => this.outboxes.get(seat) === box && box.generation === generation;
    const closed = () => new Error('This link to the game is closed.');
    // Back (or here for the first time): the others' pages stop saying "reconnecting".
    void this.queue.run(async () => {
      if (!live() || box.connected) return;
      box.connected = true;
      this.noteWaits();
      this.pushOthers(seat, true);
    });
    return {
      seat,
      start: () =>
        this.queue.run(async () => {
          if (!live()) throw closed();
          box.connected = true;
          this.noteWaits();
          // The whole log, so a page that comes back replaces what it held.
          const snapshot = this.snapshot(seat, null, [...box.logAll]);
          return { snapshot, summary: this.summary };
        }),
      act: (request: SeatRequest) =>
        this.job(async () => {
          if (!live()) throw closed();
          // The transport cannot be trusted to say whose action it is: a page acts only for its own seat.
          if (request.seat !== seat)
            return this.snapshot(seat, 'You can act only for your own seat.');
          // A request seen before (its answer was lost with the connection) is answered, never applied again.
          if (!Number.isSafeInteger(request.seq) || request.seq <= box.lastSeq) {
            return this.snapshot(seat, null);
          }
          box.lastSeq = request.seq;
          return this.submit(seat, request.action);
        }),
      close: () => {
        if (!live()) return;
        box.generation += 1;
        box.push = null;
        void this.queue.run(async () => {
          // A newer link may have come in meanwhile: then the seat is not away.
          if (box.push !== null || this.outboxes.get(seat) !== box) return;
          box.connected = false;
          this.noteWaits();
          this.pushOthers(seat, true);
        });
      },
    };
  }

  async connectSeat(seat: SeatId, push: (snapshot: Snapshot) => void): Promise<SeatLink> {
    return this.connect(seat, push);
  }

  async resolveAbsent(seat: SeatId, outcome: AbsentOutcome): Promise<Snapshot> {
    return this.job(async () => {
      const state = this.requireState();
      const box = this.outboxes.get(seat);
      if (box === undefined || seat === HOST_SEAT) {
        return this.snapshot(HOST_SEAT, `Seat ${seat} is not a guest's seat.`);
      }
      if (box.connected) return this.snapshot(HOST_SEAT, 'That player is connected.');
      if (box.waitSince === null || state.pending?.seat !== seat) {
        return this.snapshot(HOST_SEAT, 'The game is not waiting for that player.');
      }
      if (this.clock() - box.waitSince < RECONNECT_GRACE_MS) {
        return this.snapshot(HOST_SEAT, 'That player may still come back: the wait is not over.');
      }
      if (outcome === 'concede') {
        // CR 104.3a: a player may concede at any time; the host does it for the absent one, as an ordinary action.
        const action: Action = { kind: 'concede' };
        const applied = applyAction(state, seat, action);
        if (!applied.ok) return this.snapshot(HOST_SEAT, applied.error);
        this.state = applied.state;
        this.actions.push({ seat, action });
        this.record({ kind: 'action', seat, action });
        const at = { index: this.actions.length - 1, seat };
        this.logFor(state, applied.state, applied.events, action, at);
        this.addStep({ seat, action, events: applied.events });
      } else {
        this.takeOver(state, seat);
        this.record({ kind: 'ai-seat', seat });
      }
      await this.runAi();
      this.noteWaits();
      const answer = this.snapshot(HOST_SEAT, null);
      this.pushOthers(HOST_SEAT);
      return answer;
    });
  }

  /** The seat is an AI's from now on: no outbox, no name among the players, a link of it is dead. */
  private takeOver(state: GameState, seat: SeatId): void {
    const box = this.outboxes.get(seat);
    if (box !== undefined) {
      box.generation += 1;
      box.push = null;
    }
    this.outboxes.delete(seat);
    this.players = this.players.filter((p) => p.seat !== seat);
    const agent = this.makeAgent(
      agentSeed(this.started?.options.seed ?? 0, seat),
      this.agentKind,
      this.agentExtras,
    );
    this.agents.set(seat, agent);
    this.writeLine(state, seat, 'The built-in AI plays this seat from now on.', 'major');
  }

  /** Starts or stops the grace clock of each guest: it runs while the game waits on a guest who is away. */
  private noteWaits(): void {
    const deciding = this.state?.pending?.seat;
    for (const [seat, box] of this.outboxes) {
      if (seat === HOST_SEAT) continue;
      box.waitSince = !box.connected && seat === deciding ? (box.waitSince ?? this.clock()) : null;
    }
  }

  /** Applies `seat`'s action, lets the AIs answer, answers `seat` and sends the other human seats theirs. */
  private async submit(seat: SeatId, action: Action): Promise<Snapshot> {
    const state = this.requireState();
    if (state.result !== null || hasLost(state, seat)) {
      return this.snapshot(seat, 'The game is over.');
    }
    if (state.pending?.seat !== seat) return this.snapshot(seat, 'It is not your decision.');
    const applied = applyAction(state, seat, action);
    if (!applied.ok) return this.snapshot(seat, applied.error);
    const point: UndoPoint = {
      state,
      actions: this.actions.length,
      log: this.hostOutbox().logAll.length,
      tally: this.tally,
      castStart: action.kind === 'castSpell' || action.kind === 'activate',
    };
    this.state = applied.state;
    this.actions.push({ seat, action });
    this.record({ kind: 'action', seat, action });
    this.logFor(state, applied.state, applied.events, action, {
      index: this.actions.length - 1,
      seat,
    });
    this.addStep({ seat, action, events: applied.events });
    const aiSteps = await this.runAi();
    this.recordUndo(action, applied.events, aiSteps, point, state.pending);
    this.noteWaits();
    const answer = this.snapshot(seat, null);
    this.pushOthers(seat);
    return answer;
  }

  async playOn(): Promise<Snapshot> {
    return this.job(async () => {
      const state = this.requireState();
      if (state.result !== null || !this.humansOut(state)) {
        return this.snapshot(
          HOST_SEAT,
          'The AI players finish a game only once every human has left it.',
        );
      }
      this.playedOn = true;
      this.undoStack = [];
      const steps = await this.runAi(true);
      const answer = this.snapshot(
        HOST_SEAT,
        steps === 0 ? 'The AI players cannot go on with this game.' : null,
      );
      this.pushOthers(HOST_SEAT);
      return answer;
    });
  }

  /**
   * Sends each other human seat with something new its snapshot, if its page listens (else it waits in the outbox).
   * `always`: also when nothing happened, because who is away changed.
   */
  private pushOthers(from: SeatId, always = false): void {
    for (const [seat, box] of this.outboxes) {
      if (seat === from || !(always || box.waiting)) continue;
      const push = seat === HOST_SEAT ? this.hostListener : box.push;
      if (push === null) continue;
      const snapshot = this.snapshot(seat, null);
      try {
        // Through Comlink or a data channel the call may return a promise; nothing waits on it.
        void Promise.resolve(push(snapshot)).catch(() => undefined);
      } catch {
        // A listener that throws loses only its own snapshot.
      }
    }
  }

  /** The human seats with who is away and whose grace period is over, as of now. */
  private playersNow(): PlayerSeat[] {
    return this.players.map((player) => {
      const box = this.outboxes.get(player.seat);
      if (box === undefined || box.connected) return player;
      const over = box.waitSince !== null && this.clock() - box.waitSince >= RECONNECT_GRACE_MS;
      return { ...player, away: true, ...(over ? { graceOver: true } : {}) };
    });
  }

  /** Every human seat is told of a step: each gets it in its outbox. */
  private addStep(step: AppliedStep): void {
    for (const box of this.outboxes.values()) box.steps.push(step);
  }

  /** True once every human seat has lost: nobody is left to play against the AIs. */
  private humansOut(state: GameState): boolean {
    for (const seat of this.outboxes.keys()) if (!hasLost(state, seat)) return false;
    return true;
  }

  private hostOutbox(): HumanSeat {
    const box = this.outboxes.get(HOST_SEAT);
    if (box === undefined) throw new Error('The host seat has no outbox');
    return box;
  }

  async gameRecord(): Promise<GameRecord | null> {
    if (this.started === null || this.state === null) return null;
    const record = gameRecordOf(this.started.options, this.started.opponents, this.actions);
    if (record === null || this.started.options.ai !== 'claude') return record;
    const counts = { agreements: 0, skipped: 0 };
    for (const agent of this.agents.values()) {
      if (!(agent instanceof PlannedAgent)) continue;
      counts.agreements += agent.shadowCounts.agreements;
      counts.skipped += agent.shadowCounts.skipped;
    }
    return { ...record, claude: this.claudeLog.record(counts, this.actions.length) };
  }

  async setAdvisor(advisor: PlanAdvisor | null): Promise<void> {
    this.advisor = advisor;
  }

  async setDecidingListener(listener: ((seat: SeatId) => void) | null): Promise<void> {
    this.decidingListener = listener;
  }

  async setSnapshotListener(listener: ((snapshot: Snapshot) => void) | null): Promise<void> {
    this.hostListener = listener;
  }

  /** Tells the page which seat decides now. A notice only: a listener that throws or rejects changes nothing here. */
  private noteDeciding(seat: SeatId): void {
    const listener = this.decidingListener;
    if (listener === null) return;
    try {
      // Through Comlink the call returns a promise; nothing waits on it.
      void Promise.resolve(listener(seat)).catch(() => undefined);
    } catch {
      // A local listener that throws is ignored the same way.
    }
  }

  async undo(): Promise<Snapshot> {
    return this.queue.run(async () => {
      this.requireState();
      if (this.players.length > 0) {
        return this.snapshot(HOST_SEAT, 'Undo is off when several people play.');
      }
      const point = this.undoStack.pop();
      if (point === undefined) return this.snapshot(HOST_SEAT, 'Nothing to undo.');
      const log = this.hostOutbox().logAll;
      this.state = point.state;
      this.actions.length = point.actions;
      this.tally = point.tally;
      log.length = point.log;
      return this.snapshot(HOST_SEAT, null, [...log]);
    });
  }

  /** Keeps `point` for undo when the action just applied is small and left no trace (D-050). */
  private recordUndo(
    action: Action,
    events: readonly GameEvent[],
    aiSteps: number,
    point: UndoPoint,
    asked: GameState['pending'],
  ): void {
    // Another player has seen the action: nothing is taken back at a table of several humans.
    if (this.players.length > 0) return;
    if (answersUnlessPays(action, asked)) {
      this.undoStack = [];
      return;
    }
    // The cost of attacking (CR 508.1h, D-125) is asked after the attackers were declared, which cleared
    // the history. Paying it declares them, and cancelling it only asks for the attackers again: neither
    // is a cast to take back, so neither may leave a point or drop one.
    // The cost of blocking (CR 509.1d, D-149) is the same: asked after the blockers were declared, paid to declare them.
    if (
      asked?.kind === 'payMana' &&
      (asked.purpose === 'attackTax' || asked.purpose === 'blockTax')
    ) {
      if (action.kind !== 'cancel') this.undoStack = [];
      return;
    }
    // Suspend and Foretell (D-128) are special actions, not casts: opening the payment changes nothing,
    // cancelling it changes nothing, and paying it is not a step to take back (the card was exiled).
    if (
      asked?.kind === 'payMana' &&
      (asked.purpose === 'suspend' ||
        asked.purpose === 'foretell' ||
        asked.purpose === 'plot' ||
        asked.purpose === 'ignoreSearchLock')
    ) {
      if (action.kind !== 'cancel') this.undoStack = [];
      return;
    }
    if (
      (action.kind === 'suspend' ||
        action.kind === 'foretell' ||
        action.kind === 'plot' ||
        action.kind === 'ignoreSearchLock') &&
      events.length === 0
    )
      return;
    if (action.kind === 'cancel') {
      // The engine restored the state from before the cast: drop the cast's own point and every
      // point taken inside it, because the game is back exactly where the cast began.
      const start = this.undoStack.findLastIndex((p) => p.castStart);
      this.undoStack = start === -1 ? [] : this.undoStack.slice(0, start);
      return;
    }
    const keeps =
      (UNDOABLE_ACTIONS.has(action.kind) || answersKicker(action, asked)) &&
      aiSteps === 0 &&
      !events.some((e) => NO_UNDO_EVENTS.has(e.kind));
    if (!keeps) {
      this.undoStack = [];
      return;
    }
    this.undoStack.push(point);
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
  }

  private requireState(): GameState {
    if (this.state === null) throw new Error('No game has been started');
    return this.state;
  }

  private decideContext(before: GameState, seat: SeatId): DecideContext {
    return {
      budgetMs: this.budgetMs,
      now: this.clock,
      // Built only when the agent asks (A31, D-161): the host holds the real state, the agent gets a sample.
      sample: (seed) => determinize(before, seat, createRng(seed)),
      ...(this.playOuts === undefined ? {} : { playOuts: this.playOuts }),
    };
  }

  /**
   * Lets the AI answer while it is the one being asked; the number of AI actions applied. It stops once every human has lost;
   * `alone` (`playOn`): it goes on without them, up to its next action that is not a pass or the next turn.
   */
  private async runAi(alone = false): Promise<number> {
    let steps = 0;
    let guard = 0;
    while (
      this.state !== null &&
      this.state.result === null &&
      (alone || !this.humansOut(this.state)) &&
      this.state.pending !== null &&
      !this.outboxes.has(this.state.pending.seat) &&
      guard < this.maxAiSteps
    ) {
      const seat = this.state.pending.seat;
      const agent = this.agents.get(seat);
      if (agent === undefined) break;
      guard += 1;
      const before = this.state;
      const view = getView(before, seat);
      const decision = view.pending;
      if (decision === null) break;
      this.noteDeciding(seat);
      const started = this.clock();
      let action: Action;
      try {
        action = await agent.decide(view, decision, this.decideContext(before, seat));
      } catch {
        this.countFallback(seat);
        action = firstSafeAction(decision);
      }
      // The watchdog (A28): an answer that arrives far past its budget is replaced and counted. The time a Claude
      // opponent waited on its advisor is not the agent's thinking: the advisor has its own limit (`claude-host.ts`).
      const waited = agent instanceof PlannedAgent ? agent.planningTime : 0;
      const planned = action;
      if (this.clock() - started - waited > this.budgetMs + this.marginMs) {
        this.countFallback(seat);
        action = firstSafeAction(decision);
      }
      let applied = applyAction(before, seat, action);
      if (!applied.ok) {
        this.countFallback(seat);
        // Every legal action is tried until one is accepted (plays, then cancel, then concede).
        const fallback = firstAcceptedAction(decision, (a) => {
          const tried = applyAction(before, seat, a);
          return tried.ok ? tried : null;
        });
        if (fallback === null) break;
        action = fallback.action;
        applied = fallback.value;
      }
      if (agent instanceof PlannedAgent) {
        this.claudeNotes(agent, seat, before, action === planned);
      }
      this.state = applied.state;
      this.actions.push({ seat, action });
      this.record({ kind: 'action', seat, action });
      steps += 1;
      this.addStep({ seat, action, events: applied.events });
      const at = { index: this.actions.length - 1, seat };
      this.logFor(before, applied.state, applied.events, action, at);
      const turned = applied.state.turn.number !== before.turn.number;
      if (alone && (action.kind !== 'pass' || turned)) break;
    }
    return steps;
  }

  /**
   * Writes the game-log lines of what a Claude opponent did with its advisor in the decision just answered, and keeps
   * its status switches, the plan's moves and the shadow disagreements for the game's record. A move or a
   * disagreement is kept only when the host applied the plan's action (`kept`), which is then the next action of the log.
   */
  private claudeNotes(agent: PlannedAgent, seat: number, state: GameState, kept: boolean): void {
    const index = this.actions.length;
    for (const note of agent.drainNotes()) {
      this.claudeLog.status(note, seat, state.turn.number, index);
      this.claudeLog.note(note, seat, index);
      const line = noteLine(note);
      if (line === null) continue;
      this.gameLine(state, seat, line.text, line.major ? 'major' : 'detail');
    }
    for (const entry of agent.drainShadow()) {
      if (kept) this.claudeLog.disagreement(entry, index);
    }
    const followed = agent.lastFollowed;
    if (kept && followed !== null) this.claudeLog.followed(followed.rationale, seat, index);
  }

  /** A line of the log written by the host itself (not by an event), saved with the game: the same words for every human seat. */
  private gameLine(state: GameState, seat: number, text: string, level: LogEntry['level']): void {
    this.record({ kind: 'line', seat, text, level });
    this.writeLine(state, seat, text, level);
  }

  private writeLine(state: GameState, seat: number, text: string, level: LogEntry['level']): void {
    for (const box of this.outboxes.values()) {
      box.add([
        {
          id: this.logId++,
          turn: state.turn.number,
          activeSeat: state.turn.activeSeat,
          round: roundOf(state.turn.number, state.seats.length, state.extraTurnsTaken),
          seat,
          level,
          text,
          objects: [],
          rule: null,
        },
      ]);
    }
  }

  /** Who decides for each Claude seat (the badge), or null when the game is not against Claude. */
  private claudeStatus(): Record<number, AdvisorStatus> | null {
    if (this.started?.options.ai !== 'claude') return null;
    const out: Record<number, AdvisorStatus> = {};
    for (const [seat, agent] of this.agents) {
      if (agent instanceof PlannedAgent) out[seat] = agent.status;
    }
    return out;
  }

  private countFallback(seat: number): void {
    this.aiFallbacks.set(seat, (this.aiFallbacks.get(seat) ?? 0) + 1);
  }

  /** Writes the log lines of `events` for each human seat, in its own words ("you" is that seat), and counts an action for the recap. */
  private logFor(
    before: GameState,
    after: GameState,
    events: readonly GameEvent[],
    action?: Action,
    actionAt?: LogEntry['action'],
  ): void {
    if (this.tally !== null && action !== undefined && actionAt !== undefined) {
      const step = { before, after, events, action, index: actionAt.index };
      this.tally = tallyStep(this.tally, step);
    }
    for (const [seat, box] of this.outboxes) {
      box.add(
        describeEvents(events, before, after, seat, action).map((described) => ({
          id: this.logId++,
          turn: after.turn.number,
          activeSeat: after.turn.activeSeat,
          round: roundOf(after.turn.number, after.seats.length, after.extraTurnsTaken),
          ...described,
          ...(actionAt === undefined ? {} : { action: actionAt }),
        })),
      );
    }
  }

  /** `seat`'s snapshot: its view, and what its outbox held, which is now sent. */
  private snapshot(
    seat: SeatId,
    error: string | null,
    logReset: readonly LogEntry[] | null = null,
  ): Snapshot {
    const state = this.requireState();
    const box = this.outboxes.get(seat);
    if (box === undefined) throw new Error(`Seat ${seat} is not a human seat`);
    const { steps, log } = box.take();
    const shared = this.players.length > 0;
    this.revision += 1;
    const view = endedFor(state, getView(state, seat), seat);
    const definedPt = definedPtNotes(state, view);
    const statics = staticNotes(state, view);
    const typeChanges = typeChangeNotes(state, view);
    const looked = lookedCards(state, seat);
    const claude = this.claudeStatus();
    const recap = this.tally === null ? null : recapFor(this.tally, state, seat, this.playedOn);
    const playOn = this.playedOn
      ? state.result === null
        ? 'running'
        : 'finished'
      : state.result === null && this.humansOut(state)
        ? 'offered'
        : null;
    const revealed = revealedCards(
      state,
      steps.flatMap((step) => step.events),
    );
    return {
      revision: this.revision,
      view,
      ...(Object.keys(definedPt).length === 0 ? {} : { definedPt }),
      ...(Object.keys(statics).length === 0 ? {} : { staticNotes: statics }),
      ...(Object.keys(typeChanges).length === 0 ? {} : { typeChanges }),
      ...(looked.length === 0 ? {} : { lookedCards: looked }),
      ...(revealed.length === 0 ? {} : { revealed }),
      ...(recap === null ? {} : { recap }),
      ...(playOn === null ? {} : { playOn }),
      steps: shared ? stepsForSeat(steps, seat) : steps,
      log,
      actionCount: this.actions.length,
      aiFallbacks: [...this.aiFallbacks.values()].reduce((a, b) => a + b, 0),
      ...(this.aiFallbacks.size === 0
        ? {}
        : { aiFallbacksBySeat: Object.fromEntries(this.aiFallbacks) }),
      error,
      ...(claude === null ? {} : { claudeStatus: claude }),
      undoDepth: this.undoStack.length,
      ...(shared ? { players: this.playersNow() } : {}),
      logReset,
    };
  }
}
