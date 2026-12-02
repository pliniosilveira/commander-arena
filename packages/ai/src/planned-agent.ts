/**
 * `PlannedAgent` (issue 624): an agent that follows a turn plan written by an outside advisor (the Claude
 * opponent of the web app) and hands every decision the plan does not cover to its executor, the HeuristicAgent.
 *
 * When it asks for a plan (`maybePlan`): at its first priority in its precombat main phase ("main"), in its
 * postcombat main phase ("postCombat"), at its first priority in another seat's turn ("defense": blocks,
 * responses, mana held up), and when a replan trigger fires (`plan-triggers.ts`; a soft trigger asks the checker
 * first). At most `MAX_CALLS_PER_TURN` calls a turn. Which model tier answers is the advisor's business; the
 * agent says which role it wants (`plan-escalation.ts` decides the escalation role).
 *
 * What it follows (`fromPlan`): in its own main phases with an empty stack, the next step (a land, a spell, an
 * ability; `holdMana` and a step to attack pass priority); the step's targets, modes and X while that step is
 * being cast; the attack step at the declare attackers decision; the plan's blocks; and a response whose
 * condition holds when an opponent's spell or ability is on top of the stack. Everything else, and anything
 * the plan names that is not legal now, goes to the executor: mana payment, trigger order, damage assignment,
 * plain priority passes, open targets. An advisor that fails (an error, a timeout, a refusal, an invalid plan)
 * leaves the decision to the executor and is written down; the game never waits on it beyond the host's limit.
 *
 * Everything it returns is an ordinary action, so the action log replays without the advisor. The agent itself
 * uses no randomness; the executor has its own seeded PRNG.
 *
 * The shadow decision: at a decision the plan answered, the agent also asks `shadow` (a second HeuristicAgent with
 * its own PRNG, so the executor's sequence is untouched) what it would have done, when the time left in the
 * decision's budget allows (`SHADOW_MIN_SHARE`). A different answer is kept as a disagreement; an equal one is
 * only counted. The host attaches the record to the finished game (`ShadowEntry`).
 */
import type {
  Action,
  GameView,
  PendingDecision,
  PriorityDecision,
  SeatId,
} from '@commander-arena/engine';
import type { Agent, DecideContext, FallbackRecord } from './agent';
import { escalationFor } from './plan-escalation';
import {
  type CastRecord,
  planAttack,
  planBlocks,
  planModes,
  planTargets,
  planX,
  responseFires,
  stepAction,
} from './plan-match';
import { parsePlan } from './plan-schema';
import { type KnownDecklist, summarize, summaryIds } from './plan-summary';
import { type Baseline, baselineOf, replanTrigger, type Trigger } from './plan-triggers';
import type {
  AdvisorFailure,
  AdvisorStatus,
  CheckReply,
  ModelRole,
  Plan,
  PlanAdvisor,
  PlanBlock,
  PlanNote,
  PlanReason,
  PlanReply,
  PlanResponse,
  PlanStep,
  PlanTarget,
} from './plan-types';

/** Advisor calls (plans and checks) a turn, at most. */
export const MAX_CALLS_PER_TURN = 8;
/** Plan requests in one window before the executor takes over: the planner twice, then the escalation model. */
export const MAX_PLAN_ATTEMPTS = 3;
/** Failed calls (connection errors, timeouts) a turn, at most: after that the offline AI plays the turn out. */
export const MAX_FAILED_CALLS_PER_TURN = 2;
/** The wait before trying again after a failed connection, doubled for each failure in a row. */
export const BACKOFF_MS = 5000;
export const BACKOFF_MAX_MS = 60_000;
/** The shadow decision runs only while at least this share of the decision's budget is left. */
export const SHADOW_MIN_SHARE = 0.5;

export interface PlannedAgentOptions {
  readonly executor: Agent;
  /** The second HeuristicAgent of the shadow decisions; absent, none are made. */
  readonly shadow?: Agent;
  /** Absent: the agent is its executor (nothing is planned). */
  readonly advisor?: PlanAdvisor;
  /** The opponents' initial decklists (A31). */
  readonly decklists?: readonly KnownDecklist[];
  readonly name?: string;
}

/** A decision where the plan and the shadow HeuristicAgent disagreed. */
export interface ShadowEntry {
  readonly seat: SeatId;
  readonly turn: number;
  readonly step: string;
  readonly decision: PendingDecision['kind'];
  readonly claude: Action;
  readonly heuristic: Action;
  /** The part of the plan the action came from: a step, a response or the blocks. */
  readonly planStep: PlanStep | PlanResponse | readonly PlanBlock[];
  readonly rationale: string;
}

export interface ShadowCounts {
  readonly agreements: number;
  readonly skipped: number;
}

type Followed = { readonly action: Action; readonly from: ShadowEntry['planStep'] };

/** The parts of a step a cast in progress still needs (targets, modes, X), and the response's trigger. */
interface Active {
  readonly targets: readonly PlanTarget[];
  readonly modes: readonly number[];
  readonly x: number | null;
  readonly trigger: string | null;
  readonly from: ShadowEntry['planStep'];
}

const PLAY_ACTIONS = new Set(['playLand', 'cast', 'activate']);

/** Actions compared as canonical JSON (keys sorted), so field order does not matter. */
export function sameAction(a: Action, b: Action): boolean {
  const canon = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(canon);
    if (typeof v === 'object' && v !== null) {
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, canon((v as Record<string, unknown>)[k])]),
      );
    }
    return v;
  };
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}

export class PlannedAgent implements Agent {
  readonly name: string;
  private readonly executor: Agent;
  private readonly shadowAgent: Agent | undefined;
  private readonly advisor: PlanAdvisor | undefined;
  private readonly decklists: readonly KnownDecklist[];

  private plan: Plan | null = null;
  private planTurn = -1;
  private next = 0;
  private baseline: Baseline | null = null;
  private usedResponses = new Set<number>();
  private seenStack = new Set<string>();
  private readonly scheduled = new Set<string>();
  private calls = { turn: -1, count: 0, failed: 0 };
  private connectionFailures = 0;
  private retryAt = Number.NEGATIVE_INFINITY;
  private statusNow: AdvisorStatus = { mode: 'idle' };
  private cast = new Map<string, CastRecord>();
  private castTurn = -1;
  private active: Active | null = null;
  private failuresInARow = 0;
  private planningMs = 0;
  private notes: PlanNote[] = [];
  private shadowEntries: ShadowEntry[] = [];
  private agreements = 0;
  private skipped = 0;

  constructor(options: PlannedAgentOptions) {
    this.executor = options.executor;
    this.shadowAgent = options.shadow;
    this.advisor = options.advisor;
    this.decklists = options.decklists ?? [];
    this.name = options.name ?? `planned(${options.executor.name})`;
  }

  get fallbacks(): readonly FallbackRecord[] {
    return this.executor.fallbacks ?? [];
  }

  /** The plan in force, if any (tests). */
  get currentPlan(): Plan | null {
    return this.plan;
  }

  /** The notes written since the last call, oldest first (the host writes them in the game log). */
  drainNotes(): PlanNote[] {
    const out = this.notes;
    this.notes = [];
    return out;
  }

  /** The disagreements recorded since the last call (the host stamps each with its action index). */
  drainShadow(): ShadowEntry[] {
    const out = this.shadowEntries;
    this.shadowEntries = [];
    return out;
  }

  /**
   * The time the last decision spent waiting on the advisor, by the context's clock: the host leaves it out of its
   * watchdog (A28), which times the agent's own thinking, not the network.
   */
  get planningTime(): number {
    return this.planningMs;
  }

  get shadowCounts(): ShadowCounts {
    return { agreements: this.agreements, skipped: this.skipped };
  }

  async decide(view: GameView, decision: PendingDecision, ctx: DecideContext): Promise<Action> {
    const started = ctx.now();
    this.planningMs = 0;
    if (view.turn !== this.castTurn) {
      this.cast = new Map();
      this.castTurn = view.turn;
    }
    if (decision.kind === 'priority') {
      this.active = null;
      await this.maybePlan(view, decision, ctx);
    }
    const followed = this.fromPlan(view, decision);
    if (followed === null) return this.executor.decide(view, decision, ctx);
    await this.shadowOf(view, decision, ctx, followed, started);
    return followed.action;
  }

  // ---- planning ----

  /**
   * Whether a call may go out now: under the turn's cap, under the turn's limit of failed calls, and past the
   * backoff of the last failed connection (`BACKOFF_MS`, doubled after each failure in a row up to `BACKOFF_MAX_MS`).
   */
  private mayCall(turn: number, ctx: DecideContext): boolean {
    if (this.calls.turn !== turn) this.calls = { turn, count: 0, failed: 0 };
    return (
      this.calls.count < MAX_CALLS_PER_TURN &&
      this.calls.failed < MAX_FAILED_CALLS_PER_TURN &&
      ctx.now() >= this.retryAt
    );
  }

  /** A call that failed: offline, and the backoff for the connection failures. */
  private failed(ctx: DecideContext, failure: AdvisorFailure, detail: string): void {
    if (failure === 'error' || failure === 'timeout' || failure === 'unavailable') {
      this.calls.failed += 1;
      this.connectionFailures += 1;
      const wait = Math.min(BACKOFF_MAX_MS, BACKOFF_MS * 2 ** (this.connectionFailures - 1));
      this.retryAt = ctx.now() + wait;
    }
    this.setStatus({ mode: 'offline', failure, detail });
  }

  private setStatus(next: AdvisorStatus): void {
    const prev = this.statusNow;
    const same =
      prev.mode === next.mode &&
      (prev.mode !== 'claude' || next.mode !== 'claude' || prev.model === next.model) &&
      (prev.mode !== 'offline' || next.mode !== 'offline' || prev.failure === next.failure);
    this.statusNow = next;
    if (!same) this.notes.push({ kind: 'status', from: prev, to: next });
  }

  /** Who decides for the seat now: Claude following a plan, or the offline AI after a failure (`AdvisorStatus`). */
  get status(): AdvisorStatus {
    return this.statusNow;
  }

  /** Runs one advisor call, timed (so the shadow decision knows the time it took) and never rejecting. */
  private async call<R extends PlanReply | CheckReply>(
    ctx: DecideContext,
    run: () => Promise<R>,
  ): Promise<R | { ok: false; failure: AdvisorFailure; message: string; model: null }> {
    this.calls.count += 1;
    const t0 = ctx.now();
    try {
      return await run();
    } catch (error) {
      return {
        ok: false,
        failure: 'error',
        message: error instanceof Error ? error.message : String(error),
        model: null,
      };
    } finally {
      this.planningMs += ctx.now() - t0;
    }
  }

  private fallback(
    role: ModelRole,
    model: string | null,
    failure: AdvisorFailure,
    message: string,
  ) {
    this.notes.push({ kind: 'fallback', role, model, failure, message });
  }

  private dropPlan(): void {
    this.plan = null;
    this.baseline = null;
    this.next = 0;
    this.usedResponses = new Set();
  }

  private async maybePlan(view: GameView, d: PriorityDecision, ctx: DecideContext) {
    if (this.plan !== null && this.planTurn !== view.turn) this.dropPlan();
    if (this.advisor === undefined) return;
    const me = view.viewer;
    let reason: PlanReason | null = null;
    if (view.activeSeat !== me) reason = 'defense';
    else if (view.step === 'precombatMain') reason = 'main';
    else if (view.step === 'postcombatMain') reason = 'postCombat';
    const key = `${view.turn}:${reason}`;
    if (reason !== null && !this.scheduled.has(key)) {
      this.scheduled.add(key);
      await this.requestPlan(view, d, ctx, reason, null);
      return;
    }
    const plan = this.plan;
    const baseline = this.baseline;
    if (plan === null || baseline === null) return;
    const trigger = replanTrigger({
      view,
      plan: { ...plan, responses: plan.responses.filter((_, i) => !this.usedResponses.has(i)) },
      rest: plan.steps.slice(this.next),
      baseline,
      castNames: this.cast,
      stepIllegal: this.nextStepIllegal(view, d),
      seenStack: this.seenStack,
    });
    if (trigger === null) return;
    const top = view.stack[view.stack.length - 1];
    if (top !== undefined) this.seenStack.add(top.id);
    if (!this.mayCall(view.turn, ctx)) return;
    if (!trigger.hard && (await this.checkHolds(view, d, ctx, plan, trigger))) {
      this.baseline = baselineOf(view);
      return;
    }
    if (trigger.rule === 'step-illegal') this.failuresInARow += 1;
    await this.requestPlan(view, d, ctx, 'replan', trigger.text);
  }

  /** Asks the checker whether the plan survives a soft trigger. A failed check counts as "update". */
  private async checkHolds(
    view: GameView,
    d: PriorityDecision,
    ctx: DecideContext,
    plan: Plan,
    trigger: Trigger,
  ): Promise<boolean> {
    const advisor = this.advisor;
    if (advisor === undefined) return false;
    const summary = summarize(view, d, this.decklists);
    const reply = await this.call(ctx, () =>
      advisor.check({ role: 'checker', seat: view.viewer, summary, plan, change: trigger.text }),
    );
    if (!reply.ok) {
      this.fallback('checker', reply.model, reply.failure, `${reply.message}; replanning`);
      return false;
    }
    this.connectionFailures = 0;
    if (!('holds' in reply)) return false;
    this.notes.push({
      kind: 'check',
      model: reply.model,
      holds: reply.holds,
      reason: reply.reason,
      change: trigger.text,
    });
    return reply.holds;
  }

  private async requestPlan(
    view: GameView,
    d: PriorityDecision,
    ctx: DecideContext,
    reason: PlanReason,
    trigger: string | null,
  ): Promise<void> {
    const advisor = this.advisor;
    if (advisor === undefined) return;
    const previous = this.plan;
    for (let attempt = 0; attempt < MAX_PLAN_ATTEMPTS; attempt++) {
      if (!this.mayCall(view.turn, ctx)) {
        if (this.statusNow.mode !== 'offline') {
          this.setStatus({
            mode: 'offline',
            failure: 'limit',
            detail: 'no more calls to Claude this turn',
          });
        }
        break;
      }
      const escalation = escalationFor(this.failuresInARow, view);
      const role = escalation === null ? 'planner' : 'escalation';
      const summary = summarize(view, d, this.decklists);
      const reply = await this.call(ctx, () =>
        advisor.plan({ role, seat: view.viewer, reason, trigger, escalation, summary, previous }),
      );
      if (!reply.ok) {
        this.fallback(role, reply.model, reply.failure, reply.message);
        this.failed(ctx, reply.failure, reply.message);
        break;
      }
      this.connectionFailures = 0;
      if (!('plan' in reply)) break;
      const parsed = parsePlan(reply.plan, summaryIds(summary));
      if (!parsed.ok) {
        this.failuresInARow += 1;
        this.fallback(role, reply.model, 'invalid', parsed.error);
        this.failed(ctx, 'invalid', parsed.error);
        continue;
      }
      if (this.firstStepUnmatched(parsed.plan, view, d)) {
        this.failuresInARow += 1;
        this.fallback(role, reply.model, 'no-match', 'the first step matches no legal action');
        this.failed(ctx, 'no-match', 'the first step of the plan matches no legal action');
        continue;
      }
      this.plan = parsed.plan;
      this.planTurn = view.turn;
      this.next = 0;
      this.baseline = baselineOf(view);
      this.usedResponses = new Set();
      this.setStatus({ mode: 'claude', role, model: reply.model });
      this.notes.push({
        kind: 'plan',
        role,
        model: reply.model,
        reason,
        trigger,
        escalation,
        rationale: parsed.plan.rationale,
      });
      return;
    }
    this.dropPlan();
  }

  private inOwnMain(view: GameView): boolean {
    return (
      view.activeSeat === view.viewer &&
      view.stack.length === 0 &&
      (view.step === 'precombatMain' || view.step === 'postcombatMain')
    );
  }

  /** Skips the steps that belong before combat once combat is over. */
  private skipPastCombat(view: GameView, plan: Plan): void {
    if (view.step !== 'postcombatMain') return;
    const lastAttack = plan.steps.findLastIndex((s) => s.action === 'attack');
    if (lastAttack >= this.next) this.next = lastAttack + 1;
  }

  private firstStepUnmatched(plan: Plan, view: GameView, d: PriorityDecision): boolean {
    if (!this.inOwnMain(view)) return false;
    let first = 0;
    if (view.step === 'postcombatMain') {
      first = plan.steps.findLastIndex((s) => s.action === 'attack') + 1;
    }
    const step = plan.steps[first];
    return step !== undefined && PLAY_ACTIONS.has(step.action) && stepAction(d, step) === null;
  }

  private nextStepIllegal(view: GameView, d: PriorityDecision): boolean {
    const plan = this.plan;
    if (plan === null || !this.inOwnMain(view)) return false;
    this.skipPastCombat(view, plan);
    const step = plan.steps[this.next];
    return step !== undefined && PLAY_ACTIONS.has(step.action) && stepAction(d, step) === null;
  }

  // ---- following ----

  private fromPlan(view: GameView, d: PendingDecision): Followed | null {
    const plan = this.plan;
    if (plan === null) return null;
    switch (d.kind) {
      case 'priority':
        return this.priorityFromPlan(view, d, plan);
      case 'targets': {
        const a = this.active;
        if (a === null || d.forTrigger === true || d.forCopy === true || d.forChange === true) {
          return null;
        }
        const targets = planTargets(d, a.targets, a.trigger);
        return targets === null
          ? null
          : { action: { kind: 'chooseTargets', targets }, from: a.from };
      }
      case 'chooseModes': {
        const a = this.active;
        if (a === null || d.forTrigger === true) return null;
        const action = planModes(d, a.modes);
        return action === null ? null : { action, from: a.from };
      }
      case 'chooseX': {
        const a = this.active;
        const action = a === null ? null : planX(d, a.x);
        return action === null || a === null ? null : { action, from: a.from };
      }
      case 'declareAttackers': {
        const index = plan.steps.findIndex((s, i) => i >= this.next && s.action === 'attack');
        const step = plan.steps[index];
        if (step === undefined) return null;
        this.next = index + 1;
        const action = planAttack(d, view, step, this.cast);
        if (action === null) return null;
        this.failuresInARow = 0;
        return { action, from: step };
      }
      case 'declareBlockers': {
        const action = planBlocks(d, view, plan.blocks);
        return action === null ? null : { action, from: plan.blocks };
      }
      default:
        return null;
    }
  }

  private priorityFromPlan(view: GameView, d: PriorityDecision, plan: Plan): Followed | null {
    const me = view.viewer;
    const top = view.stack[view.stack.length - 1];
    if (top !== undefined) {
      if (top.controller === me) return null;
      for (const [i, r] of plan.responses.entries()) {
        if (this.usedResponses.has(i) || !responseFires(r, top, view)) continue;
        const action = stepAction(d, { action: r.action, object: r.object, ability: r.ability });
        if (action === null) continue;
        this.usedResponses.add(i);
        this.active = { targets: r.targets, modes: [], x: null, trigger: top.id, from: r };
        return { action, from: r };
      }
      return null;
    }
    if (!this.inOwnMain(view)) return null;
    this.skipPastCombat(view, plan);
    const step = plan.steps[this.next];
    if (step === undefined) return null;
    const pass = d.options.find((o) => o.kind === 'pass');
    if (step.action === 'holdMana' || step.action === 'attack') {
      // To combat for the attack step; hold the mana for a `holdMana` step.
      if (step.action === 'attack' && view.step !== 'precombatMain') return null;
      return pass === undefined ? null : { action: { kind: 'pass' }, from: step };
    }
    const action = stepAction(d, step);
    if (action === null) return null;
    this.next += 1;
    this.failuresInARow = 0;
    if (step.action === 'cast' && step.object !== null) {
      const card = view.seats.flatMap((s) => [...(s.hand ?? []), ...s.command, ...s.graveyard]);
      const name = card.find((o) => o.id === step.object)?.name;
      if (name !== undefined) {
        this.cast.set(step.object, { name, before: new Set(view.battlefield.map((o) => o.id)) });
      }
    }
    this.active = {
      targets: step.targets,
      modes: step.modes,
      x: step.x,
      trigger: null,
      from: step,
    };
    return { action, from: step };
  }

  // ---- shadow ----

  private async shadowOf(
    view: GameView,
    d: PendingDecision,
    ctx: DecideContext,
    followed: Followed,
    started: number,
  ): Promise<void> {
    const shadow = this.shadowAgent;
    if (shadow === undefined) return;
    const used = ctx.now() - started - this.planningMs;
    const left = ctx.budgetMs - used;
    if (left < ctx.budgetMs * SHADOW_MIN_SHARE) {
      this.skipped += 1;
      return;
    }
    let heuristic: Action;
    try {
      heuristic = await shadow.decide(view, d, { ...ctx, budgetMs: left });
    } catch {
      this.skipped += 1;
      return;
    }
    if (sameAction(heuristic, followed.action)) {
      this.agreements += 1;
      return;
    }
    this.shadowEntries.push({
      seat: view.viewer,
      turn: view.turn,
      step: view.step,
      decision: d.kind,
      claude: followed.action,
      heuristic,
      planStep: followed.from,
      rationale: this.plan?.rationale ?? '',
    });
  }
}
