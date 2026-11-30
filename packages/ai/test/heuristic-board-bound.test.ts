// The bound of the board of a search (issue 624): a search never asks the engine to apply an action to a state
// with more than `MAX_BOARD` permanents. A call that makes many permanents at once takes time that grows with
// what it makes times the board, which the work units of a call do not follow (in AI benchmark game seed 102 a
// play-out whose token copies doubled with every attack reached 5,155 permanents and one call ran for hours).
// The engine of every search refuses such an action without calling the engine (`bounded`), the planner's
// play-out ends there as a cut by the work, and the planning keeps the lines it scored.
import {
  type Action,
  applyAction,
  createRng,
  determinize,
  type GameState,
  type GameView,
  getView,
  handleDecision,
  type PendingDecision,
  type PriorityDecision,
  type SeatId,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import {
  BOARD_BOUND,
  bounded,
  DIRECT,
  type Engine,
  MAX_BOARD,
  startBudget,
  type Think,
  Work,
} from '../src/heuristic-budget';
import { choosePriorityHeuristic } from '../src/heuristic-main';
import { choosePlan } from '../src/heuristic-plan';
import { mainLines } from '../src/heuristic-plan-lines';
import { playLine } from '../src/heuristic-plan-sim';
import { PlanCounter } from '../src/heuristic-plan-work';
import { HeuristicAgent, simAgentsOf } from '../src/index';
import { DEFAULT_WEIGHTS } from '../src/weights';

const V2 = 'SYNTHETIC Vanilla 2/2';
const V3 = 'SYNTHETIC Vanilla 3/3';
const FORESTS = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest'];

/** The engine itself, counting its calls and the largest board it was asked to apply an action to. */
class Counting implements Engine {
  views = 0;
  applies = 0;
  largest = 0;
  readonly view = (state: GameState, seat: SeatId): GameView => {
    this.views += 1;
    return getView(state, seat);
  };
  readonly apply = (state: GameState, seat: SeatId, action: Action) => {
    this.applies += 1;
    this.largest = Math.max(this.largest, state.battlefield.length);
    return applyAction(state, seat, action);
  };
}

/** Seat 0 in its first main phase with a draw spell and two creatures; the opponent casts bears on its turn. */
const position = (): ScenarioGame =>
  scenario()
    .seat(0)
    .hand('Divination', V2, 'Grizzly Bears')
    .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Island', 'Island')
    .landsPlayed(1)
    .library('Island', { count: 10 })
    .seat(1)
    .battlefield('Forest', 'Forest')
    .hand('Grizzly Bears')
    .library('Grizzly Bears', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build();

/** What a priority decision of seat 0 in `g` needs to plan with `engine` under the decision's budget. */
function decisionOf(g: ScenarioGame, engine: Engine) {
  const view = g.view(0);
  const d = view.pending as PriorityDecision;
  const sample = determinize(g.state, 0, createRng(1));
  const budget = startBudget({ budgetMs: 5000, now: () => 0 }, { budget: 1e9, limit: 1e9 }, engine);
  const think: Think = { budget, weights: DEFAULT_WEIGHTS, draw: () => 0, sample: () => sample };
  const helper = new HeuristicAgent({ seed: 1 });
  const answer = (v: GameView, pending: PendingDecision): Action =>
    handleDecision(pending, helper.decisionHandlers(v));
  const today = choosePriorityHeuristic(view, d, think, new Set(), answer);
  const lines = mainLines(view, d, 'main1', today, new Set(), DEFAULT_WEIGHTS);
  return { view, sample, think, lines };
}

describe('the bound of the board of a search', () => {
  test('an action on a state past the bound is refused without calling the engine; others are applied', () => {
    const g = position();
    const size = g.state.battlefield.length;
    const engine = new Counting();
    const tight = bounded(engine, size - 1);
    const refused = tight.apply(g.state, 0, { kind: 'pass' });
    expect(refused).toEqual({ ok: false, error: BOARD_BOUND });
    expect(engine.applies).toBe(0);
    // A view is not bounded, and a board at the bound is acted on.
    expect(tight.view(g.state, 0).viewer).toBe(0);
    expect(engine.views).toBe(1);
    expect(bounded(engine, size).apply(g.state, 0, { kind: 'pass' }).ok).toBe(true);
    expect(engine.applies).toBe(1);
    // The decision's engine is bounded at MAX_BOARD, far above a precon board.
    expect(DIRECT.apply(g.state, 0, { kind: 'pass' }).ok).toBe(true);
    expect(MAX_BOARD).toBeGreaterThan(100);
  });

  test('a play-out on a board past the bound is dropped as a cut by the work, with no engine action', () => {
    const g = position();
    const engine = new Counting();
    const { sample, lines } = decisionOf(g, DIRECT);
    const work = new PlanCounter(new Work(bounded(engine, g.state.battlefield.length - 1)));
    const budget = startBudget({ budgetMs: 5000, now: () => 0 }, { budget: 1e9, limit: 1e9 });
    const ctx = { agents: simAgentsOf(DEFAULT_WEIGHTS), budget, weights: DEFAULT_WEIGHTS, work };
    expect(playLine(sample, 0, lines[0] as (typeof lines)[number], ctx, true)).toBeNull();
    expect(work.cut).toBe('work');
    expect(work.pastBound).toBe(true);
    expect(engine.applies).toBe(0);
  });

  test('a board that grows past the bound in a play-out is never acted on again', () => {
    const g = position();
    const size = g.state.battlefield.length;
    const { sample, lines } = decisionOf(g, DIRECT);
    // Today's line casts a creature; the opponent's turn adds a land and bears: the board passes size + 1.
    const engine = new Counting();
    const work = new PlanCounter(new Work(bounded(engine, size + 1)));
    const budget = startBudget({ budgetMs: 5000, now: () => 0 }, { budget: 1e9, limit: 1e9 });
    const ctx = { agents: simAgentsOf(DEFAULT_WEIGHTS), budget, weights: DEFAULT_WEIGHTS, work };
    expect(playLine(sample, 0, lines[0] as (typeof lines)[number], ctx, true)).toBeNull();
    expect(work.pastBound).toBe(true);
    expect(engine.applies).toBeGreaterThan(0);
    expect(engine.largest).toBeLessThanOrEqual(size + 1);
    // Without the bound the same play-out reaches the agent's next turn.
    const free = new PlanCounter(new Work());
    const played = playLine(
      sample,
      0,
      lines[0] as (typeof lines)[number],
      { ...ctx, work: free },
      true,
    );
    expect(played?.end.battlefield.length).toBeGreaterThan(size + 1);
    expect(free.cut).toBeNull();
  });

  test('a planning whose later line passes the bound keeps the lines it scored and returns a plan', () => {
    const agents = simAgentsOf(DEFAULT_WEIGHTS);
    const free = decisionOf(position(), DIRECT);
    const unbounded = choosePlan(free.view, 'main1', free.lines, free.think, agents);
    expect(unbounded.work.cut).toBeNull();
    expect(unbounded.work.playOuts).toBe(free.lines.length);
    // Two more permanents: today's line and the next fit, the third line's play-out passes the bound.
    const max = position().state.battlefield.length + 2;
    const engine = new Counting();
    const d = decisionOf(position(), bounded(engine, max));
    const planning = choosePlan(d.view, 'main1', d.lines, d.think, agents);
    expect(engine.largest).toBeLessThanOrEqual(max);
    expect(planning.work.cut).toBe('work');
    // The search ended at that play-out: no later line, no deepening.
    expect(planning.work.playOuts).toBe(3);
    expect(planning.work.playOuts).toBeLessThan(unbounded.work.playOuts);
    expect(planning.work.deepPlayOuts).toBe(0);
    // It kept the two lines it scored and chose among them: today's plan.
    expect(planning.planned?.record.scored).toBe(2);
    expect(planning.planned?.index).toBe(0);
  });

  test('on a real board past the bound the agent still answers, from its rules, with no fallback', async () => {
    const g = scenario()
      .seat(0)
      .hand(V2)
      .battlefield(...FORESTS, 'Grizzly Bears')
      .battlefield('Plains', { count: MAX_BOARD })
      .landsPlayed(1)
      .library('Island', { count: 10 })
      .seat(1)
      .battlefield(V3)
      .library('Island', { count: 10 })
      .at('precombatMain', { active: 0 })
      .build();
    expect(g.state.battlefield.length).toBeGreaterThan(MAX_BOARD);
    const agents = [new HeuristicAgent({ seed: 1 }), new HeuristicAgent({ seed: 2 })];
    for (let i = 0; i < 12 && g.state.pending !== null && g.state.result === null; i += 1) {
      const seat = g.deciding;
      const view = g.view(seat);
      if (view.pending === null) break;
      const state: GameState = g.state;
      const action = await (agents[seat] as HeuristicAgent).decide(view, view.pending, {
        budgetMs: 5000,
        now: () => 0,
        sample: (seed) => determinize(state, seat, createRng(seed)),
      });
      g.choose(action);
    }
    expect(agents.flatMap((a) => a.fallbacks)).toEqual([]);
  });
});
