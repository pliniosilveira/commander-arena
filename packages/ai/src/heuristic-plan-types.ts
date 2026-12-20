/**
 * The plain types the turn planner shares with the code that plays its lines elsewhere (issue 653, step 2c;
 * `heuristic-plan-trace.ts`): a line, a plan step, the trace of a play-out and the pool a host offers. In a
 * leaf module of their own, because `agent.ts` names the pool and imports nothing of the planner.
 */
import type { Action, GameState, ObjectId, SeatId } from '@commander-arena/engine';
import type { BoardPrint } from './heuristic-plan-print';
import type { AgentWeights } from './weights';

/** The moments of a turn a plan has steps for. */
export type Window = 'main1' | 'attack' | 'afterBlocks' | 'main2' | 'theirEnd';

/** One way to play the turn (see `heuristic-plan-lines.ts`). */
export interface Line {
  readonly label: string;
  /** The agent's actions in each window, in order. */
  readonly acts: Partial<Record<Window, readonly Action[]>>;
  /** What the agent does in a window once its actions are used up: pass, or today's rules (the default). */
  readonly rest: Partial<Record<Window, 'pass' | 'today'>>;
  /** Removal held for an opponent's attack. */
  readonly holdRemoval: readonly ObjectId[];
  /** Mana kept payable when the line's casts are paid (`payHolding`). */
  readonly reserve: readonly string[] | null;
}

export interface PlanStep {
  readonly when: Window;
  readonly action: Action;
  readonly expect: BoardPrint;
  readonly reserve: readonly string[] | null;
}

/** One engine step of a play-out, as the accounting needs it. */
export interface TraceMove {
  /** The seat whose decision the step answered (the seat of its view and its action). */
  readonly seat: SeatId;
  /** What one engine call on the state of this step costs (`callCost`). */
  readonly cost: number;
  /** Whether the step built a view (a step that only passes does not). */
  readonly view: boolean;
  /** The key of the action it applied (`keyOf`), or null when it applied none. */
  readonly key: string | null;
  /** Whether the engine accepted the action. */
  readonly ok: boolean;
  /**
   * The engine calls of the combat search an opponent ran during this step (`SideCall`), in order: they come
   * after the step's view and before its action. Absent when it ran none.
   */
  readonly side?: readonly SideCall[];
}

/**
 * One engine call of a search inside a step of a play-out (`TraceMove.side`). The states it reads are numbered
 * within the step: 0 is the step's state, and each accepted `apply` and each `fresh` gives the next number to
 * the state it brings (a `fresh` state is one the search built itself, reached by no action from the step's).
 */
export type SideCall =
  | { readonly op: 'fresh' }
  | { readonly op: 'view'; readonly at: number; readonly seat: SeatId; readonly cost: number }
  | {
      readonly op: 'apply';
      readonly at: number;
      readonly key: string;
      readonly cost: number;
      readonly ok: boolean;
    };

/**
 * How a play-out ended: `end` (it reached the start of the agent's next turn, or the game's end), `dropped`
 * (the engine refused an action, or a handler failed), `maxsteps` (the step cap) or `bound` (its last action
 * refused because its board was past the bound of the search, `BOARD_BOUND`). The last two are cuts by the work.
 */
export type TraceOutcome = 'end' | 'dropped' | 'maxsteps' | 'bound';

export interface PlayOutTrace {
  readonly outcome: TraceOutcome;
  readonly moves: readonly TraceMove[];
  /** With `end`: what scoring the end state costs (`callCost` of it), its score, and the steps of the plan. */
  readonly endCost?: number;
  readonly score?: number;
  readonly plan?: readonly PlanStep[];
}

/**
 * What the planner asks its driver for: the start states of its scenarios, then one play-out at a time. A
 * play-out of `horizon` 2 belongs to the deepening phase (`heuristic-plan-deep.ts`): its driver plays it on
 * `Budget.deep` and settles it there. `ahead` only tells the driver which play-outs of the deepening phase it
 * is about to ask (a pool may start them; the answer is nothing).
 */
export type PlanRequest =
  | {
      readonly kind: 'open';
      readonly states: readonly GameState[];
      /** The answer each scenario put in an opponent's hand (`Scenario.answer`), null for none. */
      readonly answers: readonly (Answer | null)[];
    }
  | {
      readonly kind: 'play';
      readonly line: number;
      readonly scenario: number;
      /** Whether the play-out writes down its steps (the base scenario's: they become the plan). */
      readonly record: boolean;
      /** The turns of the agent the play-out goes through: 1, or 2 in the deepening phase. */
      readonly horizon: number;
    }
  | {
      readonly kind: 'ahead';
      /** The scenario the deepening phase is about to play the lines on, at horizon 2. */
      readonly scenario: number;
      readonly lines: readonly number[];
    };

/** What a settled play-out gives the planner: the score of its end and the steps it took. */
export interface PlayScore {
  readonly score: number;
  readonly steps: readonly PlanStep[];
}

/** What a worker needs to play the lines of one planning: plain data, so it can be sent to a worker. */
export interface PlanJobSpec {
  readonly me: SeatId;
  readonly weights: AgentWeights;
  readonly lines: readonly Line[];
  /** The start state of each threat scenario, in the planner's order. */
  readonly scenarios: readonly GameState[];
  /** The answer of each scenario (`Scenario.answer`), in the same order; absent: none. */
  readonly answers?: readonly (Answer | null)[];
}

/** The answer a threat scenario put in an opponent's hand: who holds it, its object, its category. */
export interface Answer {
  readonly seat: SeatId;
  readonly object: ObjectId;
  readonly kind: 'counter' | 'wipe' | 'removal' | 'trick' | 'flash' | 'threat' | 'late';
}

/** One planning's play-outs on a pool: `run` plays one line on one scenario and answers its trace. */
export interface PlayOutJob {
  /**
   * `group` says which play-outs share what a worker keeps of them (the same scenario and lines that start
   * with the same action): the pool gives a group to one worker while it can, so that worker's memo is used.
   */
  run(
    line: number,
    scenario: number,
    record: boolean,
    group: number,
    horizon: number,
  ): Promise<PlayOutTrace>;
  /**
   * The planner waits for this play-out now: the next worker that is free takes it before any other. Optional:
   * a pool without it serves the play-outs in its own order.
   */
  first?(line: number, scenario: number, horizon: number): void;
  /**
   * Resolves when the decision's clock (`DecideContext.now`) reaches `at`. The agent sets no timer of its own, so
   * a planner waiting for a play-out stops waiting there, as one thread stops a play-out at that time
   * (`Budget.deadline`). Optional: without it the planner waits for every answer it needs. `close` drops it.
   */
  until?(at: number): Promise<void>;
  /** The planning is over: play-outs not started are dropped and the workers' copies of the states freed. */
  close(): void;
}

/**
 * A pool of workers a host offers (`DecideContext.playOuts`). The agent uses it only when it holds two
 * or more, and plays on its own thread when a request fails, so a pool may be unreliable but never changes
 * a decision.
 */
export interface PlayOutPool {
  /** How many play-outs run at once. */
  readonly size: number;
  open(spec: PlanJobSpec): PlayOutJob;
  /** Starts the workers before the first planning needs them (a host calls it when a game with the AI begins). */
  warm?(): void;
}
