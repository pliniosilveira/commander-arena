/**
 * The worker side of parallel play-outs (issue 653, step 2c; see `heuristic-plan-trace.ts`): plays one line on
 * one scenario with the planner's own `playLine` and no budget, and answers the TRACE the planner settles.
 *
 * A `PlanRunner` holds the plain data of one planning (`PlanJobSpec`) and what its play-outs share, the
 * planning's memo (`PlanCounter`, bounded by `KEEP`), so lines that start alike are played once on a worker
 * too. A `PlanService` holds the runners of the plannings a worker has open: the one thing a worker script
 * has to do is route its messages to `open`, `run` and `close`. Pure code, no worker API: a test pool and the
 * planner's own fallback run it in process.
 */

import type { Action, ApplyResult, GameState, GameView, SeatId } from '@commander-arena/engine';
import { type Cut, callCost, DIRECT, type Engine, NO_BUDGET } from './heuristic-budget';
import { planScore } from './heuristic-plan-score';
import { playLine, type SimAgents } from './heuristic-plan-sim';
import type { PlanJobSpec, PlayOutTrace, SideCall, TraceMove } from './heuristic-plan-types';
import { keyOf, PlanCounter } from './heuristic-plan-work';
import type { AgentWeights } from './weights';

/** A move of the play-out being recorded (filled in as `playLine` takes its calls). */
interface OpenMove {
  seat: SeatId;
  cost: number;
  view: boolean;
  key: string | null;
  ok: boolean;
  side?: SideCall[];
}

/** `playLine`'s counter, which also writes down each step: the moves of the trace. */
class Recorder extends PlanCounter {
  moves: OpenMove[] = [];
  stopped: Cut | null = null;
  /** False while the end state is scored: that view is not a step of the play-out. */
  recording = true;

  constructor(engine: Engine) {
    super(engine);
  }

  override step(): void {
    super.step();
    this.moves.push({ seat: 0, cost: 0, view: false, key: null, ok: true });
  }

  override view(state: GameState, seat: SeatId): GameView {
    const move = this.moves[this.moves.length - 1];
    if (this.recording && move !== undefined) {
      move.view = true;
      move.seat = seat;
      move.cost = callCost(state);
    }
    return super.view(state, seat);
  }

  override apply(state: GameState, seat: SeatId, action: Action): ApplyResult {
    const move = this.moves[this.moves.length - 1];
    const result = super.apply(state, seat, action);
    if (move !== undefined) {
      move.seat = seat;
      move.cost = callCost(state);
      move.key = keyOf(seat, action);
      move.ok = result.ok;
    }
    return result;
  }

  /**
   * The engine of an opponent's search during this step: each call is written down in the step's `side`, with
   * the states it reads numbered as `SideCall` says, whether the memo kept them or not.
   */
  override inner(state: GameState): Engine {
    const ids = new Map<GameState, number>([[state, 0]]);
    let next = 1;
    const side = (): SideCall[] => {
      const move = this.moves[this.moves.length - 1] as OpenMove;
      move.side ??= [];
      return move.side;
    };
    const idOf = (s: GameState): number => {
      const known = ids.get(s);
      if (known !== undefined) return known;
      side().push({ op: 'fresh' });
      ids.set(s, next);
      next += 1;
      return next - 1;
    };
    return {
      view: (s, seat) => {
        side().push({ op: 'view', at: idOf(s), seat, cost: callCost(s) });
        return this.keptView(s, seat);
      },
      apply: (s, seat, action) => {
        const at = idOf(s);
        const result = this.keptApply(s, seat, action);
        side().push({
          op: 'apply',
          at,
          key: keyOf(seat, action),
          cost: callCost(s),
          ok: result.ok,
        });
        if (result.ok) {
          ids.set(result.state, next);
          next += 1;
        }
        return result;
      },
    };
  }

  override stop(why: Cut): void {
    super.stop(why);
    this.stopped = why;
  }
}

/** The play-outs of one planning, on the data the planner sent. */
export class PlanRunner {
  private readonly recorder: Recorder;
  private readonly spec: PlanJobSpec;
  private readonly agents: SimAgents;

  /** `engine` replaces the engine the play-outs call (tests: a smaller bound of the board, `bounded`). */
  constructor(spec: PlanJobSpec, agents: SimAgents, engine: Engine = DIRECT) {
    this.spec = spec;
    this.agents = agents;
    this.recorder = new Recorder(engine);
  }

  /**
   * Plays line `line` on scenario `scenario` to the start of the agent's `horizon`th next turn (1: its next
   * turn, 2: the one after, for the deepening phase) and answers the trace.
   */
  run(line: number, scenario: number, record: boolean, horizon = 1): PlayOutTrace {
    const { me, weights, lines, scenarios, answers } = this.spec;
    const rec = this.recorder;
    rec.moves = [];
    rec.stopped = null;
    rec.pastBound = false;
    rec.recording = true;
    const start = scenarios[scenario];
    const played = lines[line];
    if (start === undefined || played === undefined) return { outcome: 'dropped', moves: [] };
    const result = playLine(
      start,
      me,
      played,
      {
        agents: this.agents,
        budget: NO_BUDGET,
        weights,
        work: rec,
        answer: answers?.[scenario] ?? null,
      },
      record,
      horizon,
    );
    const moves: readonly TraceMove[] = rec.moves;
    if (result === null) {
      const outcome = rec.pastBound ? 'bound' : rec.stopped === 'work' ? 'maxsteps' : 'dropped';
      return { outcome, moves };
    }
    rec.recording = false;
    const score = planScore(rec.view(result.end, me), me, weights);
    return {
      outcome: 'end',
      moves,
      endCost: callCost(result.end),
      score,
      plan: result.steps,
    };
  }
}

/** The plannings a worker has open, by the id the pool gave them. */
export class PlanService {
  private readonly jobs = new Map<number, PlanRunner>();
  private readonly agentsOf: (weights: AgentWeights) => SimAgents;
  private readonly engine: Engine;

  /**
   * `agentsOf` builds the inner agents of a planning (`simAgentsOf`: it lives with the agent, which imports this);
   * `engine` replaces the engine of the play-outs (tests).
   */
  constructor(agentsOf: (weights: AgentWeights) => SimAgents, engine: Engine = DIRECT) {
    this.agentsOf = agentsOf;
    this.engine = engine;
  }

  open(id: number, spec: PlanJobSpec): void {
    this.jobs.set(id, new PlanRunner(spec, this.agentsOf(spec.weights), this.engine));
  }

  run(id: number, line: number, scenario: number, record: boolean, horizon = 1): PlayOutTrace {
    const runner = this.jobs.get(id);
    if (runner === undefined) throw new Error(`no planning ${id} is open`);
    return runner.run(line, scenario, record, horizon);
  }

  close(id: number): void {
    this.jobs.delete(id);
  }
}
