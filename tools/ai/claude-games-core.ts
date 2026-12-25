// The core of tools/ai/claude-games.ts: whole games of a setup of the Claude opponent against the offline AI, counted and paid for.
//
// A SETUP is who plans: the web game's own agent (`createAgent(seed, 'claude', ...)`: a PlannedAgent with a HeuristicAgent as its
// executor and another as its shadow) with an advisor of that setup, or, for `offline`, a plain HeuristicAgent. Its opponent is
// always a HeuristicAgent. So a setup's score is what Claude adds to the offline AI, and `offline` scores exactly 50%.
//
// A PAIR is one seed on two different precons, played twice with the seats swapped (the decks stay with the seat), as `playMatch`
// pairs its games: the game seed fixes the shuffles and the agent seed goes with the seat, so every setup plays the same deals and
// the pairs of two setups differ only where a decision differs. The pair is the unit of every statistic (benchmark-stats.ts).
//
// What differs from the web game, the same for every setup: no person is on the other side (the opponent answers at once, so the
// prompt cache rarely expires between calls, where a slow player lets it), the host's watchdog is absent, games that run at the
// same time or one after another share the prompt cache where their prompts begin alike (the cost of a game is a little lower than
// that of the same game alone), and the wait on a call can include one decision of another game's thinking. The agents read a real
// clock for the wait on a call and the backoff after a failed one, with a budget so large that the HeuristicAgent's safety cutoff
// never fires: the offline AI plays as it does in the benchmark.
//
// SPENDING CAP. A pair starts only while the money spent, plus what the games in flight will probably still cost, is under the cap.
// Once the cap is reached no further call goes out: the advisor of a game in flight answers "unavailable" without a call, the game
// is marked `capped`, and its pair is left out of the statistics (a Claude that was cut off is not the setup under test).

import {
  type Agent,
  type CheckReply,
  HeuristicAgent,
  type KnownDecklist,
  MATCH_LIMITS,
  type MulliganReply,
  type PlanAdvisor,
  type PlannedAgent,
  type PlanReply,
  runGame,
} from '@commander-arena/ai';
import { createGame, type DeckConfig, firstMulliganFree } from '@commander-arena/engine';
import { createAgent } from '../../apps/web/src/game/agents.ts';
import { callCostUsd } from '../../apps/web/src/game/claude/prices.ts';
import { guardedAdvisor } from '../../apps/web/src/game/claude-host.ts';
import type { GameOutcome } from './benchmark-stats.ts';

/** Each seat's initial decklist, card names with counts (as the web host hands them to the agent). */
function decklistsOf(decks: readonly DeckConfig[]): KnownDecklist[] {
  return decks.map((deck, seat) => {
    const counts = new Map<string, number>();
    for (const card of deck.cards) counts.set(card.name, (counts.get(card.name) ?? 0) + 1);
    return { seat, cards: [...counts].map(([name, count]) => ({ name, count })) };
  });
}

/** The tokens of one call that reached the API (the web client's `CallUsage`). */
export interface CallTokens {
  readonly role: string;
  readonly model: string;
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

export interface Setup {
  readonly name: string;
  /** A new advisor for one game, which reports the tokens of each call. Null: the offline AI, a HeuristicAgent, no call. */
  readonly advisor: ((onUsage: (usage: CallTokens) => void) => PlanAdvisor) | null;
  /** A guess of what one game costs, before any game of the setup is finished (the spending cap's reserve, the dry run). */
  readonly guessUsd: number;
}

export const OFFLINE: Setup = { name: 'offline', advisor: null, guessUsd: 0 };

export interface Matchup {
  readonly index: number;
  readonly seed: number;
  /** `[seat 0, seat 1]`. */
  readonly decks: readonly [DeckConfig, DeckConfig];
  readonly names: readonly [string, string];
}

/**
 * Pair `i` plays seed `seed + i` on precon `i mod n` in seat 0 and another precon in seat 1: the next one in the first round of the
 * precons, the one after in the second, and so on, so the matchups differ for as long as there are new ones.
 */
export function schedule(
  decks: readonly { readonly name: string; readonly deck: DeckConfig }[],
  pairs: number,
  seed: number,
): Matchup[] {
  const n = decks.length;
  if (n < 2) throw new Error(`a game needs two different precons, ${n} can be played`);
  const out: Matchup[] = [];
  for (let i = 0; i < pairs; i += 1) {
    const a = decks[i % n];
    const b = decks[(i + 1 + (Math.floor(i / n) % (n - 1))) % n];
    if (a === undefined || b === undefined) continue;
    out.push({ index: i, seed: seed + i, decks: [a.deck, b.deck], names: [a.name, b.name] });
  }
  return out;
}

/** The tokens and the cost of the calls one model answered. */
export interface ModelUse {
  calls: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  costUsd: number;
}

export const emptyUse = (): ModelUse => ({
  calls: 0,
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  costUsd: 0,
});

export interface GameRecord {
  /** The seat the setup sat in. */
  readonly seat: 0 | 1;
  /** From the setup's side. */
  readonly outcome: GameOutcome;
  readonly end: string;
  readonly turns: number;
  /** Calls the agent made, by kind (`plan`, `replan`, `check`, `mulligan`), failed ones included. */
  readonly calls: Readonly<Record<string, number>>;
  /** Calls that gave nothing usable, by failure (`timeout`, `invalid`, `unavailable`, ...). */
  readonly failures: Readonly<Record<string, number>>;
  /** Times the seat went from Claude to the offline AI after a failure. */
  readonly wentOffline: number;
  /** Tokens and cost by the model that answered. */
  readonly models: Readonly<Record<string, ModelUse>>;
  readonly costUsd: number;
  /** The wait on all calls, in milliseconds, and the longest single wait. */
  readonly waitMs: number;
  readonly longestWaitMs: number;
  /** Decisions a plan made where the offline AI would have done the same, and where it would have done something else. */
  readonly agreed: number;
  readonly disagreed: number;
  /** The spending cap cut a call of this game: the pair is left out of the statistics. */
  readonly capped: boolean;
}

export interface PairResult {
  readonly setup: string;
  readonly index: number;
  readonly seed: number;
  readonly decks: readonly [string, string];
  /** The setup in seat 0, then in seat 1. */
  readonly games: readonly [GameRecord, GameRecord];
}

/** The money of a run: what is spent, the cap, and whether a call was refused because of it. */
export class Spending {
  spent = 0;
  readonly capUsd: number;
  constructor(capUsd: number) {
    this.capUsd = capUsd;
  }
  get reached(): boolean {
    return this.spent >= this.capUsd;
  }
}

type Failed = { ok: false; failure: 'unavailable'; message: string; model: null };

/** `inner`, but once the cap is reached no call goes out: the reply is a failure and `onCut` is told. */
function cappedAdvisor(inner: PlanAdvisor, spending: Spending, onCut: () => void): PlanAdvisor {
  const cut = (): Failed => {
    onCut();
    return {
      ok: false,
      failure: 'unavailable',
      message: 'the spending cap of the run is reached',
      model: null,
    };
  };
  const mulligan = inner.mulligan?.bind(inner);
  return {
    plan: async (request): Promise<PlanReply> => (spending.reached ? cut() : inner.plan(request)),
    check: async (request): Promise<CheckReply> =>
      spending.reached ? cut() : inner.check(request),
    ...(mulligan === undefined
      ? {}
      : {
          mulligan: async (request): Promise<MulliganReply> =>
            spending.reached ? cut() : mulligan(request),
        }),
  };
}

const isPlanned = (agent: Agent): agent is PlannedAgent =>
  typeof (agent as Partial<PlannedAgent>).drainNotes === 'function';

/**
 * `agent`, giving way to the event loop before every decision. A game of the offline AI alone never waits on anything, so without
 * this a game would hold the thread to its end while the answers of the other games' calls, and their time limits, wait behind it:
 * a call would look slow, or time out, because of another game's thinking.
 */
function yielding(agent: Agent): Agent {
  return {
    name: agent.name,
    get fallbacks() {
      return agent.fallbacks ?? [];
    },
    decide: async (view, decision, ctx) => {
      await new Promise<void>((resolve) => setImmediate(resolve));
      return agent.decide(view, decision, ctx);
    },
  };
}

/** A budget no decision reaches, so the HeuristicAgent's safety cutoff never fires (see the header). */
const BUDGET_MS = 3_600_000;

export interface PlayOptions {
  readonly spending: Spending;
  /** The clock of the waits and the backoff: a real one in a run, a fake one in a test. */
  readonly now: () => number;
  readonly limits?: { readonly maxTurns: number; readonly maxActions: number };
}

/** One game of `setup` in `seat` against the offline AI. */
export async function playGame(
  setup: Setup,
  matchup: Matchup,
  seat: 0 | 1,
  options: PlayOptions,
): Promise<GameRecord> {
  const decks = [matchup.decks[0], matchup.decks[1]];
  const config = { seed: matchup.seed, decks };
  // The seed goes with the seat, not with the agent (`playMatch`).
  const seatSeed = (s: 0 | 1): number => 2 * matchup.seed + 1 + s;
  const other = seat === 0 ? 1 : 0;
  const models: Record<string, ModelUse> = {};
  let costUsd = 0;
  let capped = false;
  const onUsage = (usage: CallTokens): void => {
    const cost = callCostUsd(usage.model, usage);
    const use = models[usage.model] ?? emptyUse();
    models[usage.model] = use;
    use.calls += 1;
    use.input += usage.input;
    use.output += usage.output;
    use.cacheRead += usage.cacheRead;
    use.cacheWrite += usage.cacheWrite;
    use.costUsd += cost;
    costUsd += cost;
    options.spending.spent += cost;
  };
  let candidate: Agent;
  if (setup.advisor === null) {
    candidate = new HeuristicAgent({ seed: seatSeed(seat) });
  } else {
    const inner = cappedAdvisor(setup.advisor(onUsage), options.spending, () => {
      capped = true;
    });
    candidate = createAgent(seatSeed(seat), 'claude', {
      // The host's guard: a time limit on every call, and no call rejects.
      advisor: guardedAdvisor(() => inner),
      decklists: decklistsOf(decks),
      mulliganRules: { freeFirst: firstMulliganFree(createGame(config).state) },
    });
  }
  const opponent = new HeuristicAgent({ seed: seatSeed(other) });
  const agents = (seat === 0 ? [candidate, opponent] : [opponent, candidate]).map(yielding);
  const game = await runGame(config, agents, {
    ...(options.limits ?? MATCH_LIMITS),
    budgetMs: BUDGET_MS,
    now: options.now,
  });

  const calls: Record<string, number> = {};
  const failures: Record<string, number> = {};
  let wentOffline = 0;
  let waitMs = 0;
  let longestWaitMs = 0;
  let agreed = 0;
  let disagreed = 0;
  if (isPlanned(candidate)) {
    for (const note of candidate.drainNotes()) {
      if (note.kind === 'status' && note.to.mode === 'offline') wentOffline += 1;
      if (note.kind !== 'call') continue;
      const call = note.call;
      calls[call.kind] = (calls[call.kind] ?? 0) + 1;
      if (call.outcome !== 'ok') failures[call.outcome] = (failures[call.outcome] ?? 0) + 1;
      waitMs += call.latencyMs;
      longestWaitMs = Math.max(longestWaitMs, call.latencyMs);
    }
    agreed = candidate.shadowCounts.agreements;
    disagreed = candidate.drainShadow().length;
  }
  const result = game.result;
  const outcome: GameOutcome =
    result?.kind === 'win'
      ? result.winner === seat
        ? 'win'
        : 'loss'
      : result?.kind === 'draw'
        ? 'draw'
        : 'unfinished';
  return {
    seat,
    outcome,
    end: game.reason,
    turns: game.state.turn.number,
    calls,
    failures,
    wentOffline,
    models,
    costUsd,
    waitMs,
    longestWaitMs,
    agreed,
    disagreed,
    capped,
  };
}

export interface RunOptions {
  /** Pairs played at the same time (games mostly wait on the API). */
  readonly parallel: number;
  readonly capUsd: number;
  readonly now: () => number;
  readonly limits?: { readonly maxTurns: number; readonly maxActions: number };
  /** Called after every finished pair, with everything finished so far (the command writes `--out` from it). */
  readonly onPair?: (pair: PairResult, all: readonly PairResult[], spentUsd: number) => void;
}

export interface RunResult {
  readonly pairs: readonly PairResult[];
  readonly spentUsd: number;
  /** Pairs that were not started because of the spending cap. */
  readonly notStarted: number;
}

/**
 * Every setup on every matchup: pair 0 of each setup, then pair 1, and so on, so a run that stops early has the same pairs of every
 * setup. A setup's two games of a pair are played one after the other.
 */
export async function runGames(
  setups: readonly Setup[],
  matchups: readonly Matchup[],
  options: RunOptions,
): Promise<RunResult> {
  const spending = new Spending(options.capUsd);
  const tasks = matchups.flatMap((matchup) => setups.map((setup) => ({ setup, matchup })));
  const done: PairResult[] = [];
  const inFlight = new Map<string, number>();
  let next = 0;
  let notStarted = 0;

  /** What a game of the setup costs: the mean of its finished games, or its guess before the first. */
  const gameCost = (setup: Setup): number => {
    const games = done.filter((p) => p.setup === setup.name).flatMap((p) => p.games);
    return games.length === 0
      ? setup.guessUsd
      : games.reduce((sum, g) => sum + g.costUsd, 0) / games.length;
  };
  const reserved = (): number =>
    setups.reduce((sum, s) => sum + (inFlight.get(s.name) ?? 0) * gameCost(s), 0);

  async function worker(): Promise<void> {
    for (;;) {
      const task = tasks[next];
      if (task === undefined) return;
      next += 1;
      const { setup, matchup } = task;
      const paid = setup.advisor !== null;
      if (paid && spending.spent + reserved() + 2 * gameCost(setup) > spending.capUsd) {
        notStarted += 1;
        continue;
      }
      inFlight.set(setup.name, (inFlight.get(setup.name) ?? 0) + 2);
      const games: GameRecord[] = [];
      for (const seat of [0, 1] as const) {
        games.push(
          await playGame(setup, matchup, seat, {
            spending,
            now: options.now,
            ...(options.limits === undefined ? {} : { limits: options.limits }),
          }),
        );
        inFlight.set(setup.name, (inFlight.get(setup.name) ?? 1) - 1);
      }
      const [first, second] = games;
      if (first === undefined || second === undefined) continue;
      const pair: PairResult = {
        setup: setup.name,
        index: matchup.index,
        seed: matchup.seed,
        decks: matchup.names,
        games: [first, second],
      };
      done.push(pair);
      options.onPair?.(pair, done, spending.spent);
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, options.parallel) }, () => worker()));
  const order = new Map(setups.map((s, i) => [s.name, i]));
  done.sort((a, b) => a.index - b.index || (order.get(a.setup) ?? 0) - (order.get(b.setup) ?? 0));
  return { pairs: done, spentUsd: spending.spent, notStarted };
}
