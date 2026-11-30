/**
 * The work of one planning of the turn planner (issue 653). Every view the planner builds (the decisions of
 * its play-outs, the scores of their ends, the opponents' pools) and every action it applies goes through one
 * `PlanCounter`, so the planning's record says what it cost in engine calls and what ended its search: the
 * safety clock, or the work (the decision's budget, `heuristic-budget.ts`, or a bound of the search).
 *
 * The counter also keeps what it built, for the planning (step 1). A state never changes (every change of
 * the game makes a new state) and `applyAction` and `getView` are pure functions of their arguments, so the
 * same action applied to the same state, or the same state viewed by the same seat, gives what it gave the
 * first time. Lines that start alike (the land drop, the same first spell, a whole turn that only an ability
 * at the opponent's end step tells apart) play the same steps on the same scenario, and those steps are
 * then taken once. What it has not kept it asks of the decision's engine, which counts the call against the
 * decision's work budget: a step taken again from what was kept costs no budget.
 *
 * What is kept holds its states alive, and with them the engine's caches of what it derived on each, until
 * the counter goes at the end of the planning: 70 to 80 KB a step on mid-game precon boards, measured. So a
 * planning keeps the first `KEEP` results and views it builds and no more (about 80 MB at most): the first
 * play-outs, today's line on every scenario, are the ones later lines share most, and a bigger planning
 * still finds what was kept.
 */
import type { Action, ApplyResult, GameState, GameView, SeatId } from '@commander-arena/engine';
import type { Cut, Engine } from './heuristic-budget';

/**
 * The most engine results, and the most views, one planning keeps (a bound of its memory, not a weight): nine
 * plannings in ten of heuristic self-play on the precons build fewer, the largest about 2,800 of each.
 */
export const KEEP = 1000;

/** What one planning cost, whether or not it ended in a plan. */
export interface PlanWork {
  /** Whether the planning ended in a plan (false: today's line could not be scored, or no planning ran). */
  readonly planned: boolean;
  /** How many play-outs were started (a deepening's are counted apart, in `deepPlayOuts`). */
  readonly playOuts: number;
  /** How many play-outs of the deepening phase (one turn further, `heuristic-plan-deep.ts`) were started. */
  readonly deepPlayOuts: number;
  /** The work units the deepening phase used (`Budget.used`), 0 when it did not run. */
  readonly deepUnits: number;
  /** The engine steps of all its play-outs (a step taken again from what was kept counts as a step). */
  readonly steps: number;
  /** The views it built (`getView`); a view it already had is not built again. */
  readonly views: number;
  /** The actions the engine applied (`applyAction`), refused ones included; one it already had is not. */
  readonly applies: number;
  /**
   * What dropped a play-out or stopped the search before every line was scored, or null when nothing did
   * (a refused play-out is not a cut): the safety clock, or the work (the decision's budget, the most
   * play-outs, a play-out's step cap). The clock wins over the work when both did.
   */
  readonly cut: Cut | null;
  /** The milliseconds of the decision's clock the planning used (0 on a logical clock). */
  readonly ms: number;
}

/**
 * The key of an action for one seat: its JSON, with a field that is present but undefined kept apart from a
 * missing one, and a number JSON cannot write kept apart from null, so two different actions never share it.
 */
export function keyOf(seat: SeatId, action: Action): string {
  const text = JSON.stringify(action, (_, value: unknown) =>
    value === undefined
      ? '\u0000undefined'
      : typeof value === 'number' && !Number.isFinite(value)
        ? `\u0000${value}`
        : value,
  );
  return `${seat}:${text}`;
}

/** The running counts of one planning, and the engine calls that keep them (see the module comment). */
export class PlanCounter {
  steps = 0;
  views = 0;
  applies = 0;
  playOuts = 0;
  deepPlayOuts = 0;
  deepUnits = 0;
  cut: Cut | null = null;
  /**
   * Whether a play-out was dropped because its board passed the bound of the search (`BOARD_BOUND`,
   * `heuristic-budget.ts`): a cut by the work that also ends the planning's search, which keeps what it scored.
   */
  pastBound = false;
  /** The decision's engine: what the planning has not kept it asks of it, counted there. */
  private readonly engine: Engine;
  private readonly viewed = new WeakMap<GameState, Map<SeatId, GameView>>();
  private readonly applied = new WeakMap<GameState, Map<string, ApplyResult>>();

  constructor(engine: Engine) {
    this.engine = engine;
  }

  /** One engine step of a play-out begins (`playLine`). */
  step(): void {
    this.steps += 1;
  }

  /** The view of `state` for `seat`: the one kept before, or a new one, counted (and kept, up to `KEEP`). */
  view(state: GameState, seat: SeatId): GameView {
    return this.keptView(state, seat);
  }

  /**
   * `applyAction`: the result kept before for this state, seat and action, or a new one, counted (and kept, up
   * to `KEEP`).
   */
  apply(state: GameState, seat: SeatId, action: Action): ApplyResult {
    return this.keptApply(state, seat, action);
  }

  /**
   * The engine of a search that an inner agent runs during one step of a play-out, from the step's `state` (an
   * opponent's attack or block search, `heuristic-plan-sim.ts`): the same memo and the same counts as the
   * play-out's own calls. A worker's counter writes these calls down apart (`heuristic-plan-runner.ts`).
   */
  inner(_state: GameState): Engine {
    return {
      view: (s, seat) => this.keptView(s, seat),
      apply: (s, seat, action) => this.keptApply(s, seat, action),
    };
  }

  /** `view`, for this class and its subclasses. */
  protected keptView(state: GameState, seat: SeatId): GameView {
    const kept = this.viewed.get(state)?.get(seat);
    if (kept !== undefined) return kept;
    this.views += 1;
    const view = this.engine.view(state, seat);
    if (this.views <= KEEP) {
      const bySeat = this.viewed.get(state) ?? new Map<SeatId, GameView>();
      bySeat.set(seat, view);
      this.viewed.set(state, bySeat);
    }
    return view;
  }

  /** `apply`, for this class and its subclasses. */
  protected keptApply(state: GameState, seat: SeatId, action: Action): ApplyResult {
    const key = keyOf(seat, action);
    const kept = this.applied.get(state)?.get(key);
    if (kept !== undefined) return kept;
    this.applies += 1;
    const result = this.engine.apply(state, seat, action);
    if (this.applies <= KEEP) {
      const byAction = this.applied.get(state) ?? new Map<string, ApplyResult>();
      byAction.set(key, result);
      this.applied.set(state, byAction);
    }
    return result;
  }

  /** A play-out was dropped at the bound of the board (`pastBound`): a cut by the work. */
  bound(): void {
    this.pastBound = true;
    this.stop('work');
  }

  /** Notes what cut the search; the clock is kept once it has cut. */
  stop(why: Cut): void {
    if (this.cut !== 'clock') this.cut = why;
  }

  /** The record of the planning. */
  done(planned: boolean, ms: number): PlanWork {
    return {
      planned,
      playOuts: this.playOuts,
      deepPlayOuts: this.deepPlayOuts,
      deepUnits: this.deepUnits,
      steps: this.steps,
      views: this.views,
      applies: this.applies,
      cut: this.cut,
      ms,
    };
  }
}
