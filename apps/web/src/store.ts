/**
 * The page's state (SPEC 10): the latest snapshot from the Worker, the accumulated log, the stop
 * settings and the autopilot that sends `pass` and `payAuto` on the player's behalf (A18). A plain
 * zustand vanilla store, so tests drive it without React.
 */
import type { GameRecord } from '@commander-arena/cards';
import type {
  Action,
  GameResult,
  GameView,
  ObjectId,
  SeatId,
  StepId,
} from '@commander-arena/engine';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { BattleResult } from './campaign/schema';
import {
  type GameClient,
  type GameStarted,
  HOST_SEAT,
  type HonestySummary,
  type LogEntry,
  type NewGameOptions,
  type ResumedGame,
  type Snapshot,
} from './game/protocol';
import type { RevealedCard } from './game/revealed-cards';
import { setDeckSeatNames } from './game/seat-name';
import type { AnimationGate } from './policy/animation-gate';
import { pointlessSearchAnswer } from './policy/pointless-search';
import {
  canPassTurn,
  DEFAULT_STOPS,
  passTurnVerdict,
  type StopSettings,
  shouldStop,
} from './policy/should-stop';

/**
 * `lobby`: the host's invite page of a multiplayer table; `join`: a guest's page from an invite link (SPEC 4.5, issue 753).
 * `campaign`: the story campaigns with Claude as Dungeon Master (issue 1175).
 */
export type Screen =
  | 'menu'
  | 'import'
  | 'claude'
  | 'campaign'
  | 'settings'
  | 'loading'
  | 'table'
  | 'lobby'
  | 'join';

/**
 * The decks of a game with more than one opponent (the "more opponents" project), for the versus
 * screen before the opening hand. Set when such a game starts, cleared by `backToMenu`.
 */
export interface TableSetup {
  readonly humanDeck: string;
  /** One deck per opponent, in seat order. */
  readonly opponentDecks: readonly string[];
}

/** A campaign battle being played (issue 1175): the game-over screen sends its result back to the story. */
export interface CampaignBattle {
  readonly campaignId: string;
  readonly title: string;
  readonly boss: boolean;
}

/** A campaign battle that ended, waiting for the campaign screen to save it: its result and what Claude cost playing it. */
export interface BattleOver {
  readonly campaignId: string;
  readonly result: BattleResult;
  readonly costUsd: number;
}

/** The sections of the import screen (M4): the importer and saved decks. */
export type ImportTab = 'import' | 'build' | 'decks' | 'precons';

export interface PreviewState {
  /** The object under the pointer (after the hover delay), shown in the fixed preview panel. */
  readonly hovered: ObjectId | null;
  /** The top of the stack the player tapped away: its preview stays closed, a new top shows again. */
  readonly dismissedStack?: ObjectId | null;
  /**
   * The cards a reveal showed (CR 701.20), read in the preview panel when nothing is hovered. The
   * latest reveal replaces them; a player action, a new turn or a new game clears them.
   */
  readonly revealed: readonly RevealedCard[];
}

/** A mana ability the player used and the undo depth after it (see `AppState.manaTaps`). */
export interface ManaTap {
  readonly source: ObjectId;
  readonly depth: number;
}

/**
 * The permanents whose mana can be taken back by clicking them again: the taps of `manaTaps` while the
 * history still ends at the last of them (any other action or a pass has cleared or moved it) and
 * the game is waiting for the player's priority.
 */
export function untappableSources(
  taps: readonly ManaTap[],
  undoDepth: number,
  view: GameView | null,
): ReadonlySet<ObjectId> {
  const last = taps[taps.length - 1];
  if (last === undefined || last.depth !== undoDepth) return new Set();
  if (view?.pending?.kind !== 'priority') return new Set();
  return new Set(taps.map((t) => t.source));
}

export interface AppState {
  readonly screen: Screen;
  /** The decks of a game with several opponents, while that game is on screen. */
  readonly table: TableSetup | null;
  /** Which section the import screen opens on. */
  readonly importTab: ImportTab;
  /** The campaign battle on screen, if the game is one. */
  readonly battle: CampaignBattle | null;
  /** A campaign battle that ended and is not saved yet. */
  readonly battleOver: BattleOver | null;
  readonly options: NewGameOptions | null;
  readonly snapshot: Snapshot | null;
  readonly summary: HonestySummary | null;
  readonly log: readonly LogEntry[];
  /** The line the log is open at (`showInLog`), or null. */
  readonly logLine: number | null;
  /** The AI players are finishing a game the humans left: at a pace to watch, or as fast as they decide. Null when they are not. */
  readonly watching: 'watch' | 'skip' | null;
  /** This page can ask the AI players to finish the game (a guest's cannot: the host's page does). */
  readonly canPlayOn: boolean;
  readonly settings: StopSettings;
  /** Manual mana tapping is a mode the player enters; auto-pay is the default (A18). */
  readonly manualPay: boolean;
  /** True while the autopilot is about to send a pass; the player may click to seize priority. */
  readonly passing: boolean;
  /**
   * The turn number of a running "Pass turn" (issue 46): the autopilot passes the player's priority
   * through the rest of that turn, and the policy (`passTurnVerdict`) says when it is over. Null when
   * no yield runs. Transient: never saved, cleared by the turn changing, an interrupt, a click, an
   * undo, Esc (`cancelPassTurn`) and every way the autopilot stops.
   */
  readonly yieldTurn: number | null;
  /**
   * True while a request to the Worker or the autopilot is in flight, so the view on screen is not
   * yet the one the game is waiting on. The page shows it as `data-settled` on the app root, which
   * the Playwright tests wait for before every click: a click made while the autopilot is passing
   * seizes it, and where that happens depends on timing.
   */
  readonly busy: boolean;
  /**
   * The number of the Worker call in flight that can run the AI (`client.act`: the player's action or
   * an automatic pass, and the AI's answers after it), or null when none is. The page shows "Opponent
   * is thinking" when one has lasted long (`ui/decisions/thinking.ts`, D-174); each call gets a new
   * number, so two calls in a row are two calls even when the page renders only once between them.
   * Not the same as `busy`, which also covers the pause before an automatic pass and the undo.
   */
  readonly hostCall: number | null;
  /**
   * The AI seat whose agent is deciding during the Worker call in flight, as the host reported it
   * (`GameClient.setDecidingListener`, `noteDeciding`); null when no call is in flight or no seat was
   * reported yet. The action bar names it ("Waiting for Opponent 2…").
   */
  readonly deciding: SeatId | null;
  readonly preview: PreviewState;
  /**
   * The mana abilities the player used one after another with nothing else in between (issue 19):
   * the permanent and the size of the undo history right after each. Clicking one of these lands
   * again takes the taps back down to it, as many undos as it takes (D-050).
   */
  readonly manaTaps: readonly ManaTap[];
  /** The last error from the Worker or the engine, shown briefly. */
  readonly error: string | null;
  /** Counters for the A18 end-to-end test and for the settings panel. */
  readonly stats: { readonly humanActions: number; readonly autoPasses: number };
}

export interface AppActions {
  startGame(options: NewGameOptions): Promise<void>;
  /**
   * Shows the saved game of a multiplayer table, replayed by the host (issue 753 step 4: the host's page reloaded). Resolves once
   * the game is on screen, with what the host resumed, or null (and the menu again) when there was nothing to resume.
   */
  resumeGame(): Promise<ResumedGame | null>;
  /** Opens the empty board of a game with several opponents (no game is played yet). */
  /** An explicit player action (a click). */
  act(action: Action): Promise<void>;
  /** Takes back the last small action when the Worker allows it (D-050). */
  undo(): Promise<void>;
  /** The game as a replay, for the "That was a dumb move" report (issue 627); null when it cannot be replayed. */
  gameRecord(): Promise<GameRecord | null>;
  /**
   * Clicking a permanent tapped for mana whose mana is unspent: takes back the mana abilities used since
   * then, down to this one (a shortcut for Undo, issue 19). Does nothing unless the engine allows it.
   */
  untapMana(source: ObjectId): Promise<void>;
  /** Stops the autopilot before its next pass (the "Passing…" indicator was clicked). */
  seize(): void;
  /**
   * "Pass turn" (issue 46): passes now and keeps passing the player's priority until their turn ends,
   * stopping for what `passTurnVerdict` says. Does nothing unless the player holds priority in one of
   * their own main phases with an empty stack.
   */
  passTurn(): Promise<void>;
  /** Cancels a running "Pass turn" (Esc, the Cancel button); the autopilot stops before its next pass. */
  cancelPassTurn(): void;
  backToMenu(): void;
  /** Opens the deck import screen (M4) on the given section. */
  openImport(tab?: ImportTab): void;
  /** Opens the Claude opponent's page (issue 624): the API key, the models, how to get a key. */
  openClaude(): void;
  /** Opens the Settings screen: mulligan, opponent, account, theme and seed. */
  openSettings(): void;
  /** Opens the story campaigns (issue 1175). */
  openCampaigns(): void;
  /** Starts a campaign battle: a game like any other, whose end goes back to the story. */
  startBattle(options: NewGameOptions, battle: CampaignBattle): Promise<void>;
  /** Leaves an ended battle for the story, with the result for the campaign screen to save. */
  finishBattle(result: BattleResult, costUsd: number): void;
  /** The ended battle's result, handed over once. */
  takeBattleOver(): BattleOver | null;
  setSettings(patch: Partial<StopSettings>): void;
  toggleStop(side: 'mine' | 'opponent', step: StepId): void;
  toggleThisTurn(step: StepId): void;
  setManualPay(on: boolean): void;
  hover(id: ObjectId | null): void;
  /** Closes the preview of the object on top of the stack until another one is on top. */
  dismissStackPreview(id: ObjectId): void;
  /** Closes the cards a reveal showed (a tap on the preview); a player action, a new turn or a new game clears them too. */
  dismissReveal(): void;
  clearError(): void;
  /** Shows a message from the page itself (not from the engine), like a refused action's error. */
  fail(message: string): void;
  /** The host's notice that `seat` decides now (`GameClient.setDecidingListener`); ignored when no call is in flight. */
  noteDeciding(seat: SeatId): void;
  /**
   * A snapshot no action of this page asked for (`GameClient.setSnapshotListener`, issue 753): another human acted and the game
   * moved on. Applied in order; then the autopilot runs if the game now waits on this page.
   */
  receive(snapshot: Snapshot): void;
  /** Opens the log at the line with this id, or lets go of the line (null). */
  showInLog(line: number | null): void;
  /** Lets the AI players finish a game that every human left, until its end or `stopWatching`; also changes the pace while they do. */
  playOn(pace: 'watch' | 'skip'): Promise<void>;
  stopWatching(): void;
  /** Opens the host's invite page of a multiplayer table (issue 753). */
  openLobby(): void;
}

export type AppStore = StoreApi<AppState & AppActions>;

/**
 * True while the page waits on the game for an answer to something the player did: their action, an
 * undo or the automatic payment and questions after it, with the autopilot not passing and no "Pass
 * turn" running (those have their own lines in the bar). The view on screen is then the one the player
 * answered, so its buttons are locked and a click on it is dropped (`act`): a second click on Resolve
 * must not send a second action.
 */
export function awaitingReply(
  state: Pick<AppState, 'busy' | 'passing' | 'yieldTurn' | 'snapshot'>,
): boolean {
  return (
    state.busy &&
    !state.passing &&
    state.yieldTurn === null &&
    state.snapshot !== null &&
    state.snapshot.view.result === null
  );
}

export interface StoreOptions {
  readonly client: GameClient;
  /** Pause before an automatic pass, so the "Passing…" indicator can be clicked. */
  readonly autoPassDelayMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
  /** Pause before each action of the AI players while the player watches them finish a game (`playOn`). */
  readonly watchDelayMs?: number;
  /**
   * The animation gate (D-228): before each automatic pass the autopilot waits until the combat
   * effects of the last snapshot have played (never more than `MAX_WAIT_MS`). Absent: no wait.
   */
  readonly animationGate?: AnimationGate;
  /**
   * Called once when a game ends, with its replay and how it ended (the local game history, `game/game-history.ts`). Not called
   * for a game the host cannot replay. An error in it never reaches the game.
   */
  readonly onGameEnd?: (record: GameRecord, result: GameResult, turns: number) => void;
  /**
   * Called once when a game is over for the player, with its options and the first snapshot that says so (the record of the deck,
   * `src/records/`). Not for a campaign battle, which is played with the story's own copy of the deck.
   */
  readonly onGameOver?: (options: NewGameOptions, snapshot: Snapshot) => void;
  /** The first screen: the menu, or a guest's join page when the page was opened from an invite link. */
  readonly initialScreen?: Screen;
  /**
   * Where "Back to menu" leads instead of the menu, or null for the menu: at a multiplayer table (issue 753), the table's lobby
   * (the host's, or a guest's page). Called as the player leaves, so it may end the table's game first.
   */
  readonly leaveGame?: () => Screen | null;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createAppStore(options: StoreOptions): AppStore {
  const { client } = options;
  const delay = options.autoPassDelayMs ?? 0;
  const sleep = options.sleep ?? wait;
  const gate = options.animationGate;
  let busy = false;
  let seized = false;
  /** A click made while the autopilot was busy: it runs as soon as the autopilot stops. */
  let queued: { readonly action: Action; readonly done: () => void } | null = null;
  let generation = 0;
  let callSeq = 0;
  /** The `generation` whose AI players are finishing the game now (`playOn`), or null. */
  let playingOn: number | null = null;
  /** Snapshots pushed while a game was starting (`receive`), applied right after its first one. */
  const early: Snapshot[] = [];

  const store: AppStore = createStore<AppState & AppActions>((set, get) => {
    /** Sets the in-flight flag the closure and the state both keep (the page shows the state's). */
    function setBusy(on: boolean): void {
      busy = on;
      set({ busy: on });
    }

    /** `client.act`, with `hostCall` set for as long as the Worker takes to answer. */
    async function callAct(action: Action): Promise<Snapshot> {
      callSeq += 1;
      const call = callSeq;
      set({ hostCall: call, deciding: null });
      try {
        return await client.act(action);
      } finally {
        if (get().hostCall === call) set({ hostCall: null, deciding: null });
      }
    }

    function apply(snapshot: Snapshot): void {
      // A refused action leaves the game as it was; keep the old snapshot and show the error.
      if (snapshot.error !== null) {
        set({ error: snapshot.error });
        return;
      }
      const result = snapshot.view.result;
      if (result !== null && (get().snapshot?.view.result ?? null) === null) {
        noteGameEnd(result, snapshot.view.turn);
        const { options: played, battle } = get();
        if (played !== null && battle === null) options.onGameOver?.(played, snapshot);
      }
      set((s) => {
        // Issue 82: an object that newly lands on top of the stack takes the preview panel, so it is
        // read without moving the pointer. The hover is dropped ; the pointer
        // staying on another card does not bring that card back until it enters another one.
        const topBefore = s.snapshot?.view.stack.at(-1)?.id;
        const topNow = snapshot.view.stack.at(-1)?.id;
        const grab = topNow !== undefined && topNow !== topBefore && s.preview.hovered !== null;
        // A reveal takes the panel the same way; a new turn ends the old reveal.
        const revealed = snapshot.revealed;
        const newTurn = s.snapshot !== null && s.snapshot.view.turn !== snapshot.view.turn;
        const preview: PreviewState = {
          ...s.preview,
          ...(grab || revealed !== undefined ? { hovered: null } : {}),
          ...(revealed !== undefined ? { revealed } : newTurn ? { revealed: [] } : {}),
        };
        return {
          snapshot,
          // After an undo the Worker sends the whole log, because lines were taken back.
          log: snapshot.logReset ?? [...s.log, ...snapshot.log],
          error: null,
          preview,
        };
      });
    }

    /** Hands the finished game to `onGameEnd`, if any; a failure there is dropped. */
    function noteGameEnd(result: GameResult, turns: number): void {
      const onGameEnd = options.onGameEnd;
      if (onGameEnd === undefined) return;
      void client.gameRecord().then(
        (record) => {
          if (record !== null) onGameEnd(record, result, turns);
        },
        () => undefined,
      );
    }

    /** Keeps the run of mana taps going when the action was one and the history grew by it, else ends it. */
    function noteManaTap(action: Action, reply: Snapshot, depthBefore: number): void {
      if (reply.error !== null) return;
      if (action.kind !== 'activateAbility' || reply.undoDepth !== depthBefore + 1) {
        set({ manaTaps: [] });
        return;
      }
      // A run continues only from the tap the history ended at; after a pass it starts over.
      set((s) => {
        const last = s.manaTaps[s.manaTaps.length - 1];
        const run = last !== undefined && last.depth === depthBefore ? s.manaTaps : [];
        return { manaTaps: [...run, { source: action.source, depth: reply.undoDepth }] };
      });
    }

    /** Runs the click that arrived while the autopilot was busy, now that it has stopped. */
    function flushQueued(): void {
      const next = queued;
      queued = null;
      if (next !== null) void get().act(next.action).then(next.done);
    }

    /** Sends passes and automatic payments until the player has a real decision. */
    async function drive(gen: number): Promise<void> {
      for (;;) {
        const { snapshot, settings, manualPay } = get();
        if (gen !== generation || snapshot === null) return;
        // The player clicked while the autopilot was busy: stop here so that click runs next.
        if (queued !== null) {
          set({ passing: false });
          return;
        }
        const view: GameView = snapshot.view;
        const pending = view.pending;
        if (view.result !== null || pending === null) return;
        // At a table of several humans the game may wait on another player (issue 753): nothing to send for them.
        if (pending.seat !== view.viewer) {
          set({ passing: false });
          return;
        }
        let action: Action | null = null;
        // A running "Pass turn" decides first; once it says `end`, the normal policy takes over.
        const yielding = get().yieldTurn;
        const verdict = yielding === null ? 'end' : passTurnVerdict(view, settings, yielding);
        if (yielding !== null && verdict === 'end' && pending.kind !== 'payMana') {
          set({ yieldTurn: null });
        }
        const pointless = pointlessSearchAnswer(view, settings.fullControl);
        if (pending.kind === 'payMana' && !manualPay) {
          action = { kind: 'payAuto' };
        } else if (pointless !== null) {
          // A question whose answer cannot matter (`pointless-search.ts`): answered, not asked.
          action = pointless;
        } else if (
          verdict !== 'end' ||
          (pending.kind === 'priority' && !shouldStop(view, settings))
        ) {
          // "Skip combat" declares no attackers; every other automatic move is a pass.
          action =
            verdict === 'declareNoAttack'
              ? { kind: 'declareAttackers', attacks: [] }
              : { kind: 'pass' };
          set({ passing: true });
          // The effects of the last snapshot play before the next step starts. Only here: a
          // decision of the player, a payment and the Worker's own loop never wait for a picture.
          if (gate !== undefined) await gate.wait();
          if (gen === generation && !seized && delay > 0) await sleep(delay);
          if (gen !== generation || seized) {
            set({ passing: false });
            return;
          }
        }
        if (action === null) {
          set({ passing: false });
          return;
        }
        const reply = await callAct(action);
        if (gen !== generation) return;
        apply(reply);
        if (reply.error !== null) {
          set({ passing: false });
          return;
        }
        if (action.kind === 'pass')
          set((s) => ({ stats: { ...s.stats, autoPasses: s.stats.autoPasses + 1 } }));
      }
    }

    /** Runs the autopilot, and whatever way it stops, no yield outlives it. */
    /** The page's state for a game of `opts` about to start: the seat names, the loading screen, nothing of the last game. */
    function prepareFor(opts: NewGameOptions): void {
      const opponents = opts.opponents ?? [];
      // A hidden test deck has no real name: its seat keeps "Opponent".
      const deckNameOf = (seat: number, fallback: string | undefined) => {
        const replay = opts.replayDecks?.[seat];
        return replay === undefined || replay.hidden !== undefined ? fallback : replay.name;
      };
      setDeckSeatNames(
        opts.seatLabels ?? [
          deckNameOf(HOST_SEAT, opts.humanPreconName),
          ...(opponents.length > 0
            ? opponents.map((o, i) => deckNameOf(i + 1, o.preconName))
            : [deckNameOf(1, opts.aiPreconName)]),
        ],
      );
      set({
        screen: 'loading',
        table:
          opponents.length > 1
            ? { humanDeck: opts.humanDeck, opponentDecks: opponents.map((o) => o.deck) }
            : null,
        options: opts,
        snapshot: null,
        log: [],
        logLine: null,
        watching: null,
        error: null,
        stats: { humanActions: 0, autoPasses: 0 },
        passing: false,
        yieldTurn: null,
        manaTaps: [],
      });
    }

    /**
     * Puts a game on screen and drives it: a new one (`known` are its options), or a resumed one, whose options come with it
     * (issue 753 step 4). `shown` is called once its first snapshot is on screen, or when `start` found no game.
     */
    async function begin(
      known: NewGameOptions | null,
      start: () => Promise<{
        readonly started: GameStarted;
        readonly options: NewGameOptions;
      } | null>,
      shown: () => void = () => undefined,
    ): Promise<void> {
      generation += 1;
      early.length = 0;
      gate?.release();
      const gen = generation;
      seized = false;
      if (known !== null) prepareFor(known);
      else set({ screen: 'loading', snapshot: null, log: [], error: null });
      const begun = await start();
      if (begun === null || gen !== generation) {
        shown();
        return;
      }
      if (known === null) prepareFor(begun.options);
      const started = begun.started;
      set({ screen: 'table', summary: started.summary });
      apply(started.snapshot);
      // What another player's page did while this one was starting (issue 753), in order.
      for (const pushed of early.splice(0)) {
        if (pushed.revision > (get().snapshot?.revision ?? 0)) apply(pushed);
      }
      shown();
      setBusy(true);
      try {
        await driveAndEnd(gen);
      } finally {
        setBusy(false);
        flushQueued();
      }
    }

    async function driveAndEnd(gen: number): Promise<void> {
      try {
        await drive(gen);
      } finally {
        if (gen === generation) set({ yieldTurn: null });
      }
    }

    /**
     * An explicit action of the player and the autopilot after it. `startYield` is the one action
     * that starts a "Pass turn"; any other click ends a running one.
     */
    async function runAct(action: Action, startYield: boolean): Promise<void> {
      // The game has not answered the player's last action yet: the screen still shows the question
      // they answered, so this click (a second click on the same button) is dropped. Conceding is
      // never dropped: it is queued like a click made while the autopilot passes.
      if (awaitingReply(get()) && action.kind !== 'concede') return;
      // Any action of the player closes the preview: the hover, a reveal and the stack's top card.
      set((s) => ({
        preview: {
          hovered: null,
          revealed: [],
          dismissedStack: s.snapshot?.view.stack.at(-1)?.id ?? null,
        },
      }));
      if (busy) {
        // The autopilot is still passing: do not drop the click. Hold the autopilot at its next
        // step and run this action right after (a later click replaces an earlier queued one).
        seized = true;
        gate?.release();
        set({ passing: false, yieldTurn: null });
        await new Promise<void>((resolve) => {
          queued?.done();
          queued = { action, done: resolve };
        });
        return;
      }
      setBusy(true);
      seized = false;
      const gen = generation;
      if (!startYield) set({ yieldTurn: null });
      try {
        set((s) => ({
          stats: { ...s.stats, humanActions: s.stats.humanActions + 1 },
          error: null,
        }));
        const depthBefore = get().snapshot?.undoDepth ?? 0;
        const reply = await callAct(action);
        if (gen !== generation) return;
        apply(reply);
        noteManaTap(action, reply, depthBefore);
        if (reply.error === null) await driveAndEnd(gen);
        else set({ yieldTurn: null });
      } finally {
        setBusy(false);
        flushQueued();
      }
    }

    return {
      screen: options.initialScreen ?? 'menu',
      table: null,
      importTab: 'import',
      battle: null,
      battleOver: null,
      options: null,
      snapshot: null,
      summary: null,
      log: [],
      logLine: null,
      watching: null,
      canPlayOn: client.playOn !== undefined,
      settings: DEFAULT_STOPS,
      manualPay: false,
      passing: false,
      yieldTurn: null,
      busy: false,
      hostCall: null,
      deciding: null,
      preview: { hovered: null, revealed: [] },
      manaTaps: [],
      error: null,
      stats: { humanActions: 0, autoPasses: 0 },

      async startGame(opts) {
        await begin(opts, async () => ({ started: await client.newGame(opts), options: opts }));
      },

      async resumeGame() {
        if (client.resumeGame === undefined) return null;
        let resumed: ResumedGame | null = null;
        let shown: () => void = () => undefined;
        const onScreen = new Promise<void>((resolve) => {
          shown = resolve;
        });
        const run = begin(
          null,
          async () => {
            resumed = (await client.resumeGame?.()) ?? null;
            if (resumed === null) set({ screen: 'menu', options: null });
            return resumed;
          },
          shown,
        );
        void run.catch(() => {
          set({ screen: 'menu', options: null });
          shown();
        });
        await onScreen;
        return resumed;
      },

      async act(action) {
        return runAct(action, false);
      },

      async passTurn() {
        const view = get().snapshot?.view;
        if (busy || view === undefined || view.pending?.kind !== 'priority') return;
        if (!canPassTurn(view)) return;
        set({ yieldTurn: view.turn });
        return runAct({ kind: 'pass' }, true);
      },

      cancelPassTurn() {
        if (get().yieldTurn === null) return;
        seized = true;
        gate?.release();
        set({ yieldTurn: null, passing: false });
      },

      gameRecord() {
        return client.gameRecord();
      },

      async undo() {
        if (busy) return;
        setBusy(true);
        // After taking something back the player is where they were; the autopilot waits for them.
        seized = true;
        gate?.release();
        const gen = generation;
        try {
          const reply = await client.undo();
          if (gen !== generation) return;
          set((s) => ({ passing: false, manaTaps: s.manaTaps.slice(0, -1) }));
          apply(reply);
        } finally {
          setBusy(false);
          flushQueued();
        }
      },

      async untapMana(source) {
        if (busy) return;
        const { manaTaps, snapshot } = get();
        if (
          !untappableSources(manaTaps, snapshot?.undoDepth ?? 0, snapshot?.view ?? null).has(source)
        ) {
          return;
        }
        // The taps from this permanent's first one on are taken back, newest first.
        const first = manaTaps.findIndex((t) => t.source === source);
        const count = manaTaps.length - first;
        setBusy(true);
        seized = true;
        gate?.release();
        const gen = generation;
        try {
          for (let i = 0; i < count; i += 1) {
            const reply = await client.undo();
            if (gen !== generation) return;
            set((s) => ({ passing: false, manaTaps: s.manaTaps.slice(0, -1) }));
            apply(reply);
            if (reply.error !== null) break;
          }
        } finally {
          setBusy(false);
          flushQueued();
        }
      },

      seize() {
        seized = true;
        gate?.release();
        set({ passing: false });
      },

      backToMenu() {
        const screen = options.leaveGame?.() ?? 'menu';
        generation += 1;
        gate?.release();
        set({
          screen,
          table: null,
          battle: null,
          snapshot: null,
          log: [],
          passing: false,
          watching: null,
          error: null,
        });
      },

      openClaude() {
        generation += 1;
        gate?.release();
        set({ screen: 'claude', snapshot: null, log: [], passing: false, error: null });
      },

      openSettings() {
        generation += 1;
        gate?.release();
        set({ screen: 'settings', snapshot: null, log: [], passing: false, error: null });
      },

      openCampaigns() {
        generation += 1;
        gate?.release();
        set({ screen: 'campaign', snapshot: null, log: [], passing: false, error: null });
      },

      async startBattle(opts, battle) {
        set({ battle, battleOver: null });
        await get().startGame(opts);
      },

      finishBattle(result, costUsd) {
        const battle = get().battle;
        generation += 1;
        gate?.release();
        set({
          screen: 'campaign',
          battle: null,
          battleOver: battle === null ? null : { campaignId: battle.campaignId, result, costUsd },
          snapshot: null,
          log: [],
          passing: false,
          error: null,
        });
      },

      takeBattleOver() {
        const over = get().battleOver;
        if (over !== null) set({ battleOver: null });
        return over;
      },

      openImport(tab = 'import') {
        generation += 1;
        gate?.release();
        set({
          screen: 'import',
          importTab: tab,
          snapshot: null,
          log: [],
          passing: false,
          error: null,
        });
      },

      showInLog(line) {
        set({ logLine: line });
      },

      async playOn(pace) {
        // Also after a stop whose last AI action is still being decided: the same run goes on.
        if (playingOn === generation) {
          set({ watching: pace });
          if (pace === 'skip') gate?.release();
          return;
        }
        if (busy || client.playOn === undefined) return;
        const goesOn = () => ['offered', 'running'].includes(get().snapshot?.playOn ?? '');
        setBusy(true);
        set({ watching: pace, error: null });
        const gen = generation;
        playingOn = gen;
        const on = () => gen === generation && get().watching !== null && goesOn();
        try {
          while (on()) {
            if (get().watching === 'watch') {
              if (gate !== undefined) await gate.wait();
              await sleep(options.watchDelayMs ?? 0);
              if (!on()) break;
            }
            const reply = await client.playOn();
            if (gen !== generation) return;
            apply(reply);
            if (reply.error !== null) break;
          }
        } finally {
          playingOn = null;
          if (gen === generation) set({ watching: null });
          setBusy(false);
          flushQueued();
        }
      },

      stopWatching() {
        if (get().watching === null) return;
        set({ watching: null });
        gate?.release();
      },

      setSettings(patch) {
        set((s) => ({ settings: { ...s.settings, ...patch } }));
      },

      toggleStop(side, step) {
        set((s) => {
          const key = side === 'mine' ? 'myTurnStops' : 'opponentTurnStops';
          const current = s.settings[key];
          const next = current.includes(step)
            ? current.filter((x) => x !== step)
            : [...current, step];
          return { settings: { ...s.settings, [key]: next } };
        });
      },

      toggleThisTurn(step) {
        set((s) => {
          const turn = s.snapshot?.view.turn ?? 0;
          const once = s.settings.thisTurn;
          const steps = once !== null && once.turn === turn ? once.steps : [];
          const next = steps.includes(step) ? steps.filter((x) => x !== step) : [...steps, step];
          return { settings: { ...s.settings, thisTurn: { turn, steps: next } } };
        });
      },

      setManualPay(on) {
        set({ manualPay: on });
      },

      hover(id) {
        set((s) => ({ preview: { ...s.preview, hovered: id } }));
      },

      dismissStackPreview(id) {
        set((s) => ({ preview: { ...s.preview, dismissedStack: id } }));
      },

      dismissReveal() {
        set((s) => ({ preview: { ...s.preview, revealed: [] } }));
      },

      clearError() {
        set({ error: null });
      },

      fail(message) {
        set({ error: message });
      },

      noteDeciding(seat) {
        if (get().hostCall !== null) set({ deciding: seat });
      },

      receive(snapshot) {
        const current = get().snapshot;
        // A snapshot pushed while the game is still starting waits for the first one (`startGame`).
        if (current === null) {
          if (get().screen === 'loading') early.push(snapshot);
          return;
        }
        // Never an older snapshot than the one shown.
        if (snapshot.revision <= current.revision) return;
        apply(snapshot);
        if (busy) return;
        const gen = generation;
        setBusy(true);
        void driveAndEnd(gen).finally(() => {
          setBusy(false);
          flushQueued();
        });
      },

      openLobby() {
        generation += 1;
        gate?.release();
        set({ screen: 'lobby', snapshot: null, log: [], passing: false, error: null });
      },
    };
  });
  return store;
}
