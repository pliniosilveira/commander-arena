/**
 * The budget of one decision (issue 653, step 2): an amount of engine work, the same on every device, with the
 * decision's clock kept only as a safety cutoff.
 *
 * WORK. Every search of a decision plays its candidates out through the decision's `Engine`, which counts
 * each `getView` and `applyAction` it makes and weighs it by the board it reads (`Work`, `CALL_COST`): the
 * vetting of today's plays and the window plays (`heuristic-delta.ts`, `heuristic-main.ts`,
 * `heuristic-protect.ts`), the turn planner (`heuristic-plan.ts`, through its memo, so a step it kept costs
 * nothing), and the attack and block searches. They draw from one budget of `WORK_BUDGET` units in the order
 * the decision runs them: on a priority decision today's choice and its vetting first, then the planner; on a
 * combat decision the attack or the block search. A search starts its next candidate only when the work so
 * far plus what one of its own candidates has cost on average fits in `WORK_BUDGET`, and a play-out still
 * running at `WORK_LIMIT` is dropped. A decision therefore does the same work on a slow device as on a fast
 * one, and the benchmark (a logical clock) plays as the web app does, unless the clock cuts it.
 *
 * DEEPENING (step 4). A planning with two players may look one more turn ahead at its best lines
 * (`heuristic-plan-deep.ts`). That phase draws from the same budget with the work budget and limit stretched
 * `DEEP_FACTOR` times (`Budget.deep`) and its own shares of the clock. So a decision that deepens stops
 * searching at `DEEP_SEARCH_SHARE` of the time budget (5.5 s of 5 s) and drops a running play-out at
 * `DEEP_HARD_SHARE` of it (6.5 s), a full second inside the host's watchdog at 7.5 s (SPEC 9, A28).
 *
 * CLOCK. The agent never reads a clock itself: `ctx.now` is injected (SPEC 9, A28). It only guards the time
 * limit (SPEC 9: at most 5 s a decision, D-172), far above what a decision normally costs: a search starts no
 * candidate once `SEARCH_SHARE` of `ctx.budgetMs` is used (with the same projection, in time), and a running
 * play-out is dropped at `HARD_SHARE`. Only the largest plannings reach it, on a device too slow for the work
 * budget, and only there does a decision differ from the benchmark's; the arena report counts how often (`Cut`).
 */
import {
  type Action,
  type ApplyResult,
  applyAction,
  type DecisionKind,
  type GameState,
  type GameView,
  getView,
  type SeatId,
} from '@commander-arena/engine';
import type { DecideContext } from './agent';
import type { AgentWeights } from './weights';

/** What one decision may use: the budget, the sample (built once, on demand), the PRNG and the weights. */
export interface Think {
  readonly budget: Budget;
  /** The agent's tunable numbers (`weights.ts`). */
  readonly weights: AgentWeights;
  /** A number in [0, n) from the agent's own PRNG. */
  readonly draw: (n: number) => number;
  /** The determinized sample of this decision, or undefined when the host gives none. */
  readonly sample: () => GameState | undefined;
}

/**
 * What one engine call costs, in work units, beyond one unit per permanent on the battlefield of the state it
 * reads: the engine derives every permanent's characteristics, so a call on a board of 50 permanents takes
 * several times as long as one on an empty board (measured on the precons: about 0.5 ms plus 0.05 ms a
 * permanent). Weighed this way the work of a planning follows its time far better than a count of calls
 * does, and it stays a pure function of the states the search reads.
 */
export const CALL_COST = 10;

/**
 * The work units the searches of one decision may use before they stop (a bound of the search, not a weight).
 * Set on the precons (issue 653) so that a planning costs about what it cost when the clock bounded it: half
 * of the plannings use under 12,000 units, and about 6 in 100 reach the budget. At about 0.045 ms a unit on
 * the machine measured, a decision that used all of it would take some 3.5 s, so there the safety clock still
 * cuts the largest plannings; on a faster device the budget cuts them first. The pull request of step 2 has
 * the numbers.
 */
export const WORK_BUDGET = 80_000;

/** The work units at which a play-out that is still running is dropped (7/6 of the budget, as the shares). */
export const WORK_LIMIT = 93_000;

/** The share of the time budget after which a search starts no candidate (the safety cutoff). */
export const SEARCH_SHARE = 0.6;

/**
 * The share of the time budget after which a play-out that is still running is dropped (D-164): a
 * play-out checks it before each engine step, so it overruns by at most one step.
 */
export const HARD_SHARE = 0.7;

/**
 * How many times the work bounds are stretched for the deepening phase of a planning (a bound of the
 * search, not a weight).
 */
export const DEEP_FACTOR = 2;

/**
 * The shares of the time budget at which the deepening phase starts no candidate and drops a running
 * play-out: 5.5 s and 6.5 s of the 5 s budget, so a decision that is cut still has a second before the
 * host's watchdog at 7.5 s replaces its answer (SPEC 9).
 */
export const DEEP_SEARCH_SHARE = 1.1;
export const DEEP_HARD_SHARE = 1.3;

/** What stops a search or drops a play-out: the safety clock, or the work budget. */
export type Cut = 'clock' | 'work';

/** What one decision that searched cost: its engine calls and work, its time and what cut a search. */
export interface SearchWork {
  readonly kind: DecisionKind;
  /** The engine calls of all its searches. */
  readonly calls: number;
  /** Their work units (`Budget.used`). */
  readonly units: number;
  /** The first cut a search met (`Budget.cut`), or null when every search ran to its end. */
  readonly cut: Cut | null;
  /** The milliseconds of the decision's clock it used (0 on a logical clock). */
  readonly ms: number;
  /** For a combat decision whose look-ahead ran (`heuristic-combat-look.ts`): its play-outs and whether it changed the choice. */
  readonly look?: { readonly playOuts: number; readonly changed: boolean };
}

/** The two engine calls of a search: `getView` and `applyAction`. */
export interface Engine {
  readonly view: (state: GameState, seat: SeatId) => GameView;
  readonly apply: (state: GameState, seat: SeatId, action: Action) => ApplyResult;
}

/** What one engine call on `state` costs in work units (`CALL_COST` and a unit per permanent). */
export const callCost = (state: GameState): number => CALL_COST + state.battlefield.length;

/**
 * The most permanents on the battlefield of a state a search may apply an action to (a bound of the search,
 * not a weight): the engine is not asked to apply one to a state with more (`bounded`). The work units of a
 * call (`callCost`) follow its time on ordinary boards, but a call that makes many permanents at once takes
 * about 35 microseconds for each one it makes times the permanents on the board (measured on a precon game
 * whose token copies doubled with every attack trigger: 80 made on 115 permanents took 0.55 s, 160 on 195
 * took 1.3 s, 320 on 355 took 5.4 s, 640 on 675 took 27 s), so its work units say nothing of its time and the
 * checks between calls come too late: in AI benchmark game seed 102 one play-out reached 5,155 permanents and
 * a single call ran for hours (issue 624). At 200, a call that doubles the largest board that can still be
 * acted on takes about 1.3 s, and the bound is well above what precon games reach (in 128 greedy mirror games,
 * one a precon and seed, the largest board was 125 permanents and 99 in 100 stayed under 110).
 */
export const MAX_BOARD = 200;

/** The error of an action a search's engine did not apply because its state holds more than `MAX_BOARD` permanents. */
export const BOARD_BOUND = 'the board of the search is past its bound (MAX_BOARD)';

/**
 * `base` refusing, without calling it, every action on a state with more than `max` permanents (`BOARD_BOUND`):
 * every search drops a candidate the engine refuses, and the planner's play-out ends as a cut by the work
 * (`heuristic-plan-sim.ts`). A pure function of the state, so a worker that plays a line
 * (`heuristic-plan-runner.ts`) refuses exactly what the agent's own thread does. Views are not bounded: a
 * search only views a state it reached by an action, from a state within the bound, or the real game's board.
 */
export function bounded(base: Engine, max: number = MAX_BOARD): Engine {
  return {
    view: base.view,
    apply: (state, seat, action) =>
      state.battlefield.length > max
        ? { ok: false, error: BOARD_BOUND }
        : base.apply(state, seat, action),
  };
}

/** The engine itself, uncounted and bounded (`bounded`): for a play-out outside any decision's budget (a vote, a test). */
export const DIRECT: Engine = bounded({ view: getView, apply: applyAction });

/**
 * The engine calls of one decision, counted (`calls`) and weighed (`units`, see `CALL_COST`). `base` makes the
 * calls: the engine itself, or the counted engine of a play-out for a search inside it (`innerBudget`).
 */
export class Work implements Engine {
  /** The `getView` and `applyAction` calls made so far. */
  calls = 0;
  /** Their work units. */
  units = 0;
  private readonly base: Engine;

  constructor(base: Engine = DIRECT) {
    this.base = base;
  }

  private count(state: GameState): void {
    this.charge(callCost(state));
  }

  /** One engine call of `units` work that was made elsewhere (a play-out a worker ran: `heuristic-plan-trace.ts`). */
  charge(units: number): void {
    this.calls += 1;
    this.units += units;
  }

  readonly view = (state: GameState, seat: SeatId): GameView => {
    this.count(state);
    return this.base.view(state, seat);
  };

  readonly apply = (state: GameState, seat: SeatId, action: Action): ApplyResult => {
    this.count(state);
    return this.base.apply(state, seat, action);
  };
}

/** One search of a decision: its candidates draw from the decision's budget. */
export interface Search {
  /**
   * What stops the search before its next candidate, or null to go on. `done` is how many candidates this
   * search has played so far: the next one is expected to cost what they cost on average (its own work, or
   * the decision's time so far over `done`, as before), and it is started only when that fits (D-164). The
   * clock is named when both would stop it.
   */
  readonly expired: (done: number) => Cut | null;
}

export interface Budget {
  /** The engine of the decision: every play-out of its searches goes through it. */
  readonly engine: Engine;
  /** Counts one engine call of `units` work made elsewhere, as if the decision's engine had made it. */
  readonly charge: (units: number) => void;
  /** The work units used so far. */
  readonly used: () => number;
  /** The engine calls made so far. */
  readonly calls: () => number;
  /** The work units left before searches start no candidate (negative past it; unbounded without a bound). */
  readonly left: () => number;
  /** A search that starts now (it reads no clock: its first check does). */
  readonly search: () => Search;
  /** What drops a running play-out now (`WORK_LIMIT`, or `HARD_SHARE` of the clock), or null. */
  readonly over: () => Cut | null;
  /** The milliseconds of the decision's clock used so far (a read of the clock). */
  readonly elapsed: () => number;
  /**
   * The milliseconds of the decision's clock at its last read, without reading it again: a host measures the
   * decision on the same clock, so the budget reads it no more often than the searches need.
   */
  readonly seen: () => number;
  /**
   * The time on the decision's clock (`DecideContext.now`, not the milliseconds since it began) at which a running
   * play-out is dropped (`HARD_SHARE`, or `DEEP_HARD_SHARE` on the deep budget), read without reading the clock:
   * a planner that waits on a pool of workers stops waiting there (`heuristic-plan-pool.ts`).
   */
  readonly deadline: () => number;
  /** The first cut any search of the decision met, the clock first when both did; null when none did. */
  readonly cut: () => Cut | null;
  /**
   * The same decision's budget (the same work, clock and cut) with every bound `DEEP_FACTOR` times as large,
   * for a planning's deepening phase (see the module comment). A budget that is already deep returns itself.
   */
  readonly deep: () => Budget;
}

/** The bounds of the work of one decision, in work units. */
export interface WorkBounds {
  /** Searches start no candidate past it (`WORK_BUDGET`). */
  readonly budget: number;
  /** A running play-out is dropped at it (`WORK_LIMIT`). */
  readonly limit: number;
}

export const WORK_BOUNDS: WorkBounds = { budget: WORK_BUDGET, limit: WORK_LIMIT };

/**
 * The budget of one decision of `ctx`; `bounds` replaces the work bounds (tests), `base` the engine its calls
 * go to (`innerBudget`).
 */
export function startBudget(
  ctx: Pick<DecideContext, 'budgetMs' | 'now'>,
  bounds: WorkBounds = WORK_BOUNDS,
  base: Engine = DIRECT,
): Budget {
  const start = ctx.now();
  const work = new Work(base);
  // The clock is read only where the searches check it, as before the work budget: a host measures the
  // decision on the same clock, and a slow one moves with every read.
  let last = 0;
  const read = (): number => {
    last = ctx.now() - start;
    return last;
  };
  let first: Cut | null = null;
  const note = (why: Cut | null): Cut | null => {
    if (why !== null && first !== 'clock') first = why;
    return why;
  };
  // One budget over the shared work and clock; `scale` stretches its work bounds (1, or `DEEP_FACTOR`),
  // `shares` are the shares of the time budget of its two clock cutoffs.
  const make = (scale: number, shares: readonly [number, number]): Budget => {
    const searchMs = shares[0] * ctx.budgetMs;
    const hardMs = shares[1] * ctx.budgetMs;
    const budgetUnits = scale * bounds.budget;
    const limitUnits = scale * bounds.limit;
    return {
      engine: work,
      charge: (units) => work.charge(units),
      used: () => work.units,
      calls: () => work.calls,
      left: () => budgetUnits - work.units,
      search: () => {
        const since = work.units;
        return {
          expired: (done) => {
            const ms = read();
            if (ms + (done > 0 ? ms / done : 0) >= searchMs) return note('clock');
            const next = done > 0 ? (work.units - since) / done : 0;
            const full = work.units >= budgetUnits || work.units + next > budgetUnits;
            return note(full ? 'work' : null);
          },
        };
      },
      over: () => {
        if (read() >= hardMs) return note('clock');
        return note(work.units >= limitUnits ? 'work' : null);
      },
      elapsed: read,
      seen: () => last,
      deadline: () => start + hardMs,
      cut: () => first,
      deep: () => deeper,
    };
  };
  const deeper = make(DEEP_FACTOR, [DEEP_SEARCH_SHARE, DEEP_HARD_SHARE]);
  return make(1, [SEARCH_SHARE, HARD_SHARE]);
}

/**
 * The work bounds of one combat search of an opponent inside a play-out (issue 653): the attack or block search
 * of `heuristic-attacks.ts` and `heuristic-blocks.ts`, run by an inner agent on the play-out's state
 * (`innerBudget`). A bound of the search, not a weight: it lets the search score its first candidates and
 * keeps one search a small part of a play-out's share of the decision's `WORK_BUDGET`.
 */
export const INNER_BOUNDS: WorkBounds = { budget: 4_000, limit: 5_000 };

/**
 * The budget of a combat search that an inner agent runs inside a play-out (`heuristic-plan-sim.ts`): its calls
 * go to `engine`, the play-out's counted engine, so they are paid from the decision's budget, and it stops on
 * its own `bounds` of work, counted on every call it makes, kept or not. It reads no clock: what it decides is a
 * pure function of the play-out's state, the same on one thread and on a worker (`heuristic-plan-trace.ts`). The
 * decision's own limits are checked by the play-out between its steps.
 */
export function innerBudget(engine: Engine, bounds: WorkBounds = INNER_BOUNDS): Budget {
  return startBudget({ budgetMs: Number.POSITIVE_INFINITY, now: () => 0 }, bounds, engine);
}

/** A budget that never runs out and counts nothing (a decision answered from the view alone). */
export const NO_BUDGET: Budget = {
  engine: DIRECT,
  charge: () => undefined,
  used: () => 0,
  calls: () => 0,
  left: () => Number.POSITIVE_INFINITY,
  search: () => ({ expired: () => null }),
  over: () => null,
  elapsed: () => 0,
  seen: () => 0,
  deadline: () => Number.POSITIVE_INFINITY,
  cut: () => null,
  deep: () => NO_BUDGET,
};
