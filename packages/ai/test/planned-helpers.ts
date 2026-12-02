// Helpers of the PlannedAgent tests (issue 624): a fake advisor that answers from queues and records every
// request, a stub executor that records the decisions it was handed, and a driver that lets the agent play one
// seat of a scenario while the other seat passes.
import type { Action, GameView, PendingDecision } from '@commander-arena/engine';
import type { ScenarioGame } from '@commander-arena/engine/testing';
import type { Agent, DecideContext } from '../src/agent';
import { firstSafeAction } from '../src/legal';
import type {
  CheckReply,
  CheckRequest,
  Plan,
  PlanAdvisor,
  PlanReply,
  PlanRequest,
  PlanStep,
} from '../src/plan-types';

export const CTX: DecideContext = { budgetMs: 5000, now: () => 0 };

/** A step with every field filled. */
export function step(partial: Partial<PlanStep> & Pick<PlanStep, 'action'>): PlanStep {
  return {
    object: null,
    ability: null,
    targets: [],
    modes: [],
    x: null,
    attacks: [],
    ...partial,
  };
}

export function plan(partial: Partial<Plan> = {}): Plan {
  return { rationale: 'test plan', steps: [], responses: [], blocks: [], ...partial };
}

type PlanAnswer = PlanReply | ((request: PlanRequest) => PlanReply) | Error;
type CheckAnswer = CheckReply | ((request: CheckRequest) => CheckReply) | Error;

/** An advisor whose answers are queued; past the queue it repeats the last plan answer, or holds the plan. */
export class FakeAdvisor implements PlanAdvisor {
  readonly plans: PlanRequest[] = [];
  readonly checks: CheckRequest[] = [];
  constructor(
    private readonly planAnswers: PlanAnswer[] = [],
    private readonly checkAnswers: CheckAnswer[] = [],
  ) {}

  async plan(request: PlanRequest): Promise<PlanReply> {
    this.plans.push(request);
    const answer = this.planAnswers.length > 1 ? this.planAnswers.shift() : this.planAnswers[0];
    if (answer === undefined) return { ok: true, plan: plan(), model: 'fake-planner' };
    if (answer instanceof Error) throw answer;
    return typeof answer === 'function' ? answer(request) : answer;
  }

  async check(request: CheckRequest): Promise<CheckReply> {
    this.checks.push(request);
    const answer = this.checkAnswers.shift();
    if (answer === undefined)
      return { ok: true, holds: true, reason: 'fine', model: 'fake-checker' };
    if (answer instanceof Error) throw answer;
    return typeof answer === 'function' ? answer(request) : answer;
  }
}

export const planned = (p: Plan, model = 'fake-planner'): PlanReply => ({
  ok: true,
  plan: p,
  model,
});

/** Passes at priority, pays automatically, else the first safe action; records what it was asked. */
export class StubExecutor implements Agent {
  readonly name = 'stub';
  readonly asked: PendingDecision['kind'][] = [];
  async decide(_view: GameView, d: PendingDecision): Promise<Action> {
    this.asked.push(d.kind);
    if (d.kind === 'priority') return { kind: 'pass' };
    if (d.kind === 'payMana') return { kind: 'payAuto' };
    if (d.kind === 'declareBlockers') return { kind: 'declareBlockers', blocks: [] };
    if (d.kind === 'declareAttackers') return { kind: 'declareAttackers', attacks: [] };
    return firstSafeAction(d);
  }
}

/** An agent that always answers `action` (the shadow tests). */
export function fixedAgent(answer: (d: PendingDecision) => Action): Agent {
  return { name: 'fixed', decide: async (_v, d) => answer(d) };
}

/**
 * Lets `agent` answer every decision of `seat` and passes (or answers safely) for the other seats, until
 * `stop` holds or `max` actions were applied. Returns the actions the agent took.
 */
export async function drive(
  g: ScenarioGame,
  agent: Agent,
  stop: (g: ScenarioGame) => boolean,
  seat = 0,
  max = 60,
): Promise<Action[]> {
  const taken: Action[] = [];
  const other = new StubExecutor();
  for (let i = 0; i < max && !stop(g) && g.state.result === null; i++) {
    const deciding = g.deciding;
    const view = g.view(deciding);
    const pending = view.pending;
    if (pending === null) break;
    const action =
      deciding === seat
        ? await agent.decide(view, pending, CTX)
        : await other.decide(view, pending);
    if (deciding === seat) taken.push(action);
    g.choose(deciding, action);
  }
  return taken;
}
