/**
 * `PlannedAgent` (issue 624): an agent that follows a turn plan written by an outside advisor (the Claude
 * opponent of the web app) and hands every decision the plan does not cover to its executor, the HeuristicAgent.
 *
 * When it asks for a plan (`maybePlan`): at its first priority in its precombat main phase ("main"), in its
 * postcombat main phase ("postCombat"), at its first priority in another seat's turn ("defense": blocks,
 * responses, mana held up), and when a replan trigger fires (`plan-triggers.ts`: a hard one goes to the planner;
 * soft ones wait for a decision with a real choice and share one check, which is skipped in another seat's turn
 * when the seat has no response to make, `plan-batch.ts`). Plans and checks have their own caps a turn
 * (`MAX_PLANS_PER_TURN`, `MAX_CHECKS_PER_TURN`); a cap reached keeps the plan in force and shows as `limit`, not
 * as a failure. Every call and every soft trigger's fate is a note (`CallRecord`, `TriggerRecord`). Which model tier answers is the advisor's business; the
 * agent says which role it wants (`plan-escalation.ts` decides the escalation role).
 *
 * What it follows (`fromPlan`): in its own main phases with an empty stack, the next step (a land, a spell, an
 * ability; `holdMana` and a step to attack pass priority); the step's targets, modes and X while that step is
 * being cast; the attack step at the declare attackers decision; the plan's blocks; and a response whose
 * condition holds when an opponent's spell or ability is on top of the stack. Everything else, and anything
 * the plan names that is not legal now, goes to the executor: mana payment, trigger order, damage assignment,
 * plain priority passes, open targets. One exception at the declare attackers decision: when an attack wins the game
 * (`plan-win.ts`) and the plan's attack does not, the agent makes the winning attack. An advisor that fails (an error, a timeout, a refusal, an invalid plan)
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
  MulliganBottomDecision,
  MulliganDecision,
  ObjectId,
  PendingDecision,
  PriorityDecision,
  SeatId,
} from '@commander-arena/engine';
import type { Agent, DecideContext, FallbackRecord } from './agent';
import { bouncesItself } from './casual-priority';
import { controlledTurn } from './controlled-turn';
import { isForcedAttack } from './forced-attacks';
import { payHolding } from './heuristic-protect';
import { wastedCounter } from './heuristic-sets';
import {
  defenseTier,
  hasRealChoice,
  mainTier,
  postCombatTier,
  responseAvailable,
} from './plan-batch';
import { escalationFor } from './plan-escalation';
import { checkMana, laterCosts } from './plan-mana';
import {
  type CastRecord,
  planAttack,
  planBlocks,
  planModes,
  planTargets,
  planX,
  responseFires,
  stepAction,
  stepNow,
} from './plan-match';
import {
  type MulliganAnswer,
  type MulliganRules,
  mulliganRequest,
  parseMulligan,
} from './plan-mulligan';
import { namesIn, sameAction } from './plan-names';
import { applyPatch, parsePatch } from './plan-patch';
import { parsePlan } from './plan-schema';
import { type KnownDecklist, type PlanSummary, summarize, summaryIds } from './plan-summary';
import { type Baseline, baselineOf, replanTriggers, type Trigger } from './plan-triggers';
import type {
  AdjustRecord as Adjustment,
  AdvisorFailure,
  AdvisorStatus,
  CallRecord,
  CheckReply,
  ModelRole,
  MulliganReply,
  MulliganRequest,
  Plan,
  PlanAdvisor,
  PlanBlock,
  PlanNote,
  PlanReason,
  PlanReply,
  PlanResponse,
  PlanStep,
  PlanTarget,
  TriggerRecord,
} from './plan-types';
import { attackWins, winningAttack } from './plan-win';

type Failed = {
  ok: false;
  failure: AdvisorFailure;
  message: string;
  model: null;
  usage?: undefined;
};

/** Plan calls (plans and replans) a turn, at most. */
export const MAX_PLANS_PER_TURN = 8;
/** Checks a turn, at most: their own cap, so checks never use up the plans (issue 747). */
export const MAX_CHECKS_PER_TURN = 12;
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
  /** The caps of plans and checks a turn (`MAX_PLANS_PER_TURN`, `MAX_CHECKS_PER_TURN` by default; tests lower them). */
  readonly caps?: { readonly plans: number; readonly checks: number };
  /** The mulligan rules of the game the host read from it (`plan-mulligan.ts`); default: no free first mulligan. */
  readonly mulliganRules?: MulliganRules;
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
  readonly planStep: PlanStep | PlanResponse | readonly PlanBlock[] | MulliganAnswer;
  readonly rationale: string;
  /** The card names of the objects both actions and the plan step name, by id (visible objects only). */
  readonly names: Readonly<Record<string, string>>;
}

export interface ShadowCounts {
  readonly agreements: number;
  readonly skipped: number;
}

type Followed = {
  readonly action: Action;
  readonly from: ShadowEntry['planStep'];
  /** The rationale of the record, when it is not the plan's (a mulligan's reason). */
  readonly rationale?: string;
};

/** The parts of a step a cast in progress still needs (targets, modes, X), and the response's trigger. */
interface Active {
  readonly targets: readonly PlanTarget[];
  readonly modes: readonly number[];
  readonly x: number | null;
  readonly trigger: string | null;
  readonly from: ShadowEntry['planStep'];
}

const PLAY_ACTIONS = new Set(['playLand', 'cast', 'activate']);

/** The failures of an escalated call after which the planner is asked once (`requestPlan`). */
const RETRY_WITH_PLANNER: ReadonlySet<AdvisorFailure> = new Set(['timeout', 'error', 'refusal']);

/** Why a trigger in another seat's end step is not worth a call (the seat's own turn plan comes next). */
export const END_OF_TURN = "end of opponent's turn, turn plan follows";

/** The words that keep a plan asked in another seat's end step to the end-of-turn play. */
function endOfTurnScope(change: string, endOfTheirTurn: boolean): string {
  return endOfTheirTurn
    ? `${change} (it is the end of the opponent's turn: plan only the play to make before your turn; your turn plan follows)`
    : change;
}

/** Why a plan call went out, as the call log says it. */
function callReason(reason: PlanReason, rules: readonly string[]): string {
  if (reason === 'main' || reason === 'postCombat') return 'scheduled turn plan';
  if (reason === 'defense') return 'scheduled defensive plan';
  return `trigger: ${rules.length === 0 ? 'unknown' : rules.join(', ')}`;
}

export class PlannedAgent implements Agent {
  readonly name: string;
  private readonly executor: Agent;
  private readonly shadowAgent: Agent | undefined;
  private readonly advisor: PlanAdvisor | undefined;
  private readonly decklists: readonly KnownDecklist[];
  private readonly caps: { readonly plans: number; readonly checks: number };
  private readonly mulliganRules: MulliganRules;
  /** Claude's kept hand: the cards to put on the bottom when the engine asks, from the same answer. */
  private bottomPick: MulliganAnswer | null = null;
  /** A mulligan call started before its decision was asked (`prepare`), by the request it answers. */
  private prepared: { readonly key: string; readonly reply: Promise<MulliganReply> } | null = null;

  private plan: Plan | null = null;
  private planTurn = -1;
  private next = 0;
  private baseline: Baseline | null = null;
  private usedResponses = new Set<number>();
  private seenStack = new Set<string>();
  private readonly scheduled = new Set<string>();
  private calls = { turn: -1, plans: 0, checks: 0, failed: 0 };
  /** Soft triggers waiting for a decision with a real choice (`plan-batch.ts`). */
  private pending: Trigger[] = [];
  /** The model of the plan in force, for the limit status. */
  private planModel: string | null = null;
  private connectionFailures = 0;
  private retryAt = Number.NEGATIVE_INFINITY;
  private statusNow: AdvisorStatus = { mode: 'idle' };
  private cast = new Map<string, CastRecord>();
  private castTurn = -1;
  private active: Active | null = null;
  private failuresInARow = 0;
  /** The plan as the planner last made it, and the checker's patches applied to it since (issue 747). */
  private original: Plan | null = null;
  private adjustments: readonly Adjustment[] = [];
  private planningMs = 0;
  private notes: PlanNote[] = [];
  private shadowEntries: ShadowEntry[] = [];
  private agreements = 0;
  private followedNow: { readonly rationale: string } | null = null;
  private skipped = 0;

  constructor(options: PlannedAgentOptions) {
    this.executor = options.executor;
    this.shadowAgent = options.shadow;
    this.advisor = options.advisor;
    this.decklists = options.decklists ?? [];
    this.caps = options.caps ?? { plans: MAX_PLANS_PER_TURN, checks: MAX_CHECKS_PER_TURN };
    this.mulliganRules = options.mulliganRules ?? { freeFirst: false };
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

  /** Claude's rationale when the last decision followed its plan (or its mulligan answer); null when the built-in AI decided. */
  get lastFollowed(): { readonly rationale: string } | null {
    return this.followedNow;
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

  /** Starts the mulligan call of a decision that is not asked yet; `decide` uses it when its request is the same. */
  prepare(view: GameView, decision: PendingDecision, ctx: DecideContext): void {
    const advisor = this.advisor;
    if (decision.kind !== 'mulligan' || advisor?.mulligan === undefined) return;
    if (this.calls.failed >= MAX_FAILED_CALLS_PER_TURN || ctx.now() < this.retryAt) return;
    const request = mulliganRequest(view, decision, this.mulliganRules, this.decklists);
    // The promise never rejects, so a call nobody waits for yet cannot raise an unhandled rejection.
    this.prepared = { key: JSON.stringify(request), reply: askMulligan(advisor, request) };
  }

  async decide(view: GameView, decision: PendingDecision, ctx: DecideContext): Promise<Action> {
    this.followedNow = null;
    // CR 723.1: a controlled turn follows no plan.
    const held = controlledTurn(view, decision);
    if (held !== null) return this.executor.decide(view, decision, ctx);
    const started = ctx.now();
    this.planningMs = 0;
    if (view.turn !== this.castTurn) {
      this.cast = new Map();
      this.castTurn = view.turn;
    }
    if (decision.kind === 'priority') this.active = null;
    // CR 508.1: a declaration in which another player takes part (`attackingPlayer`, `chosenBy`) is not the agent's own attack: no plan is made for it and none is followed, and the
    // winning-attack net below does not read it as one (it would send a group of its own, or one that is not the fixed group).
    if (decision.kind === 'declareAttackers' && isForcedAttack(decision)) {
      return this.executor.decide(view, decision, ctx);
    }
    if (
      decision.kind === 'priority' ||
      decision.kind === 'declareAttackers' ||
      decision.kind === 'declareBlockers'
    ) {
      await this.maybePlan(view, decision, ctx);
    }
    const followed =
      decision.kind === 'mulligan'
        ? await this.mulliganFromClaude(view, decision, ctx)
        : decision.kind === 'mulliganBottom'
          ? this.bottomFromClaude(decision)
          : this.fromPlan(view, decision);
    if (decision.kind === 'declareAttackers') {
      // The safety net of `plan-win.ts`: an attack that wins the game is made, whatever the plan says.
      const win = winningAttack(view, decision);
      if (win !== null && (followed === null || !attackWins(view, followed.action))) {
        this.notes.push({ kind: 'win', planned: followed !== null });
        return win;
      }
    }
    if (followed === null) return this.executor.decide(view, decision, ctx);
    await this.shadowOf(view, decision, ctx, followed, started);
    this.followedNow = { rationale: this.rationaleOf(followed) };
    return followed.action;
  }

  // ---- planning ----

  /**
   * Whether a call of `kind` may go out now: `ok`; `limit` when the turn's cap of that kind is reached (plans and
   * checks each have their own); `backoff` after the turn's limit of failed calls, or during the wait after a failed
   * connection (`BACKOFF_MS`, doubled after each failure in a row up to `BACKOFF_MAX_MS`).
   */
  private gate(
    kind: 'plan' | 'check',
    turn: number,
    ctx: DecideContext,
  ): 'ok' | 'limit' | 'backoff' {
    if (this.calls.turn !== turn) this.calls = { turn, plans: 0, checks: 0, failed: 0 };
    if (this.calls.failed >= MAX_FAILED_CALLS_PER_TURN || ctx.now() < this.retryAt)
      return 'backoff';
    const used = kind === 'plan' ? this.calls.plans : this.calls.checks;
    return used < (kind === 'plan' ? this.caps.plans : this.caps.checks) ? 'ok' : 'limit';
  }

  /** A cap was reached: no failure; the plan in force stays (`AdvisorStatus` `limit`). */
  private limited(kind: 'plan' | 'check'): void {
    if (this.statusNow.mode === 'offline') return;
    this.setStatus({ mode: 'limit', kind, model: this.planModel });
  }

  private triggerNote(
    view: GameView,
    t: Trigger,
    outcome: TriggerRecord['outcome'],
    reason: string,
  ): void {
    this.notes.push({
      kind: 'trigger',
      trigger: { turn: view.turn, step: view.step, rule: t.rule, text: t.text, outcome, reason },
    });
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
      (prev.mode !== 'offline' || next.mode !== 'offline' || prev.failure === next.failure) &&
      (prev.mode !== 'limit' || next.mode !== 'limit' || prev.kind === next.kind);
    this.statusNow = next;
    if (!same) this.notes.push({ kind: 'status', from: prev, to: next });
  }

  /** Who decides for the seat now: Claude following a plan, or the offline AI after a failure (`AdvisorStatus`). */
  get status(): AdvisorStatus {
    return this.statusNow;
  }

  /**
   * Runs one advisor call, timed (so the shadow decision knows the time it took, and the call log its latency),
   * counted against its kind's cap, and never rejecting. `log` turns the reply into the call log's entry.
   */
  private async call<R extends PlanReply | CheckReply>(
    ctx: DecideContext,
    kind: 'plan' | 'check',
    run: () => Promise<R>,
    log: (reply: R | Failed, latencyMs: number) => CallRecord,
    push = true,
  ): Promise<{ reply: R | Failed; record: CallRecord }> {
    if (kind === 'plan') this.calls.plans += 1;
    else this.calls.checks += 1;
    const t0 = ctx.now();
    let reply: R | Failed;
    try {
      reply = await run();
    } catch (error) {
      reply = {
        ok: false,
        failure: 'error',
        message: error instanceof Error ? error.message : String(error),
        model: null,
      };
    }
    const latency = ctx.now() - t0;
    this.planningMs += latency;
    const record: CallRecord = { ...log(reply, latency), startedMs: t0 };
    if (push) this.notes.push({ kind: 'call', call: record });
    return { reply, record };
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

  private async maybePlan(view: GameView, d: PendingDecision, ctx: DecideContext) {
    if (this.plan !== null && this.planTurn !== view.turn) {
      this.dropPlan();
      for (const t of this.pending) this.triggerNote(view, t, 'skipped', 'the turn ended');
      this.pending = [];
    }
    if (this.advisor === undefined) return;
    const me = view.viewer;
    if (d.kind === 'priority') {
      let reason: PlanReason | null = null;
      if (view.activeSeat !== me) reason = 'defense';
      else if (view.step === 'precombatMain') reason = 'main';
      else if (view.step === 'postcombatMain') reason = 'postCombat';
      const key = `${view.turn}:${reason}`;
      if (reason === 'postCombat' && !this.scheduled.has(key) && !hasRealChoice(view, d)) {
        // Nothing to play after combat (no land drop, no spell or ability the seat can pay for): every such plan in
        // the game of issue 773 said "everything is tapped" and cost a quarter of the game. No call. With a spell or
        // a trigger on the stack the seat may still gain a play, so the plan stays due until the stack is empty.
        if (view.stack.length === 0) {
          this.scheduled.add(key);
          this.triggerNote(
            view,
            { rule: 'postcombat-plan', hard: false, text: 'the scheduled post-combat plan' },
            'skipped',
            'nothing to play: post-combat plan skipped',
          );
          this.dropPlan();
        }
        return;
      }
      if (reason !== null && !this.scheduled.has(key)) {
        this.scheduled.add(key);
        const tier =
          reason === 'defense'
            ? defenseTier(view, d)
            : reason === 'postCombat'
              ? postCombatTier(view, d)
              : mainTier(view, d);
        if (tier === 'skip') {
          // Nothing to plan: no call, no log line; the HeuristicAgent plays (blocks, in another seat's turn).
          this.triggerNote(
            view,
            reason === 'defense'
              ? { rule: 'defense-plan', hard: false, text: 'the scheduled defensive plan' }
              : { rule: 'main-plan', hard: false, text: 'the scheduled main-phase plan' },
            'skipped',
            reason === 'defense'
              ? 'no instant-speed play: defensive plan skipped'
              : 'nothing to play and no creature that can attack: main-phase plan skipped',
          );
          this.dropPlan();
          return;
        }
        // A new plan answers whatever was pending.
        for (const t of this.pending)
          this.triggerNote(view, t, 'skipped', `a ${reason} plan was asked`);
        this.pending = [];
        await this.requestPlan(view, d, ctx, reason, null, [], tier === 'simple');
        return;
      }
    }
    const plan = this.plan;
    const baseline = this.baseline;
    if (plan === null || baseline === null) return;
    const triggers = replanTriggers({
      view,
      plan: { ...plan, responses: plan.responses.filter((_, i) => !this.usedResponses.has(i)) },
      rest: plan.steps.slice(this.next),
      baseline,
      castNames: this.cast,
      stepIllegal: d.kind === 'priority' && this.nextStepIllegal(view, d),
      seenStack: this.seenStack,
    });
    const top = view.stack[view.stack.length - 1];
    if (top !== undefined) this.seenStack.add(top.id);
    const endOfTheirTurn =
      view.activeSeat !== me && (view.step === 'end' || view.step === 'cleanup');
    const hard = triggers.find((t) => t.hard);
    if (hard !== undefined) {
      // In another seat's end step, the seat's own turn plan comes next: a replan now is worth it only for an
      // instant-speed play it would make before its turn (`responseAvailable`).
      if (endOfTheirTurn && !responseAvailable(view, d, plan)) {
        this.triggerNote(view, hard, 'skipped', END_OF_TURN);
        this.dropPlan();
        return;
      }
      this.triggerNote(view, hard, 'replanned', 'a hard trigger goes straight to the planner');
      for (const t of this.pending) this.triggerNote(view, t, 'skipped', 'a replan was asked');
      this.pending = [];
      if (hard.rule === 'step-illegal') this.failuresInARow += 1;
      await this.requestPlan(view, d, ctx, 'replan', endOfTurnScope(hard.text, endOfTheirTurn), [
        hard.rule,
      ]);
      return;
    }
    if (triggers.length > 0) {
      // Taken as the new baseline at once: each change is counted once, then waits in `pending`.
      this.baseline = baselineOf(view);
      for (const t of triggers) {
        if (!this.pending.some((p) => p.text === t.text)) this.pending.push(t);
      }
    }
    if (this.pending.length === 0) return;
    // In another seat's turn a change the seat cannot answer is not worth a call: skipped at once.
    const answerable = view.activeSeat === me || responseAvailable(view, d, plan);
    if (answerable && !hasRealChoice(view, d)) return;
    const pending = this.pending;
    this.pending = [];
    const resolve = (outcome: TriggerRecord['outcome'], reason: string) => {
      for (const t of pending) this.triggerNote(view, t, outcome, reason);
    };
    if (!answerable) {
      resolve('skipped', endOfTheirTurn ? END_OF_TURN : 'no response available');
      return;
    }
    const change = endOfTurnScope(pending.map((t) => t.text).join('; '), endOfTheirTurn);
    const rules = [...new Set(pending.map((t) => t.rule))];
    const gate = this.gate('check', view.turn, ctx);
    if (gate !== 'ok') {
      if (gate === 'limit') this.limited('check');
      resolve(
        gate === 'limit' ? 'limit' : 'skipped',
        gate === 'limit' ? 'the turn’s checks are used up' : 'waiting after a failed call',
      );
      return;
    }
    resolve(
      'checked',
      pending.length === 1 ? 'one check' : `one check for ${pending.length} triggers`,
    );
    const verdict = await this.checkPlan(view, d, ctx, plan, change, rules);
    if (verdict === 'holds' || verdict === 'adjusted') {
      this.baseline = baselineOf(view);
      return;
    }
    await this.requestPlan(view, d, ctx, 'replan', change, rules);
  }

  /**
   * Asks the checker whether the plan survives the soft triggers in `change`: `holds`, `adjusted` (its patch was
   * applied, `plan-patch.ts`), or `update` (the planner is asked). A failed check, or a patch that is refused or
   * gives a plan that does not check, counts as `update`.
   */
  private async checkPlan(
    view: GameView,
    d: PendingDecision,
    ctx: DecideContext,
    plan: Plan,
    change: string,
    rules: readonly string[],
  ): Promise<'holds' | 'adjusted' | 'update'> {
    const advisor = this.advisor;
    if (advisor === undefined) return 'update';
    const summary = summarize(view, d, this.decklists);
    const { reply, record } = await this.call(
      ctx,
      'check',
      () =>
        advisor.check({
          role: 'checker',
          seat: view.viewer,
          summary,
          plan,
          change,
          original: this.original,
          adjustments: this.adjustments,
        }),
      (r, latencyMs) => ({
        turn: view.turn,
        step: view.step,
        kind: 'check',
        role: 'checker',
        reason: `check: ${rules.join(', ')}`,
        trigger: change,
        model: r.model,
        ...(r.ok && 'holds' in r
          ? {
              verdict: r.holds
                ? ('holds' as const)
                : r.patch != null
                  ? ('adjust' as const)
                  : ('update' as const),
              verdictReason: r.reason,
              ...(r.drift === undefined ? {} : { drift: r.drift }),
            }
          : {}),
        latencyMs,
        usage: r.usage ?? null,
        outcome: r.ok ? 'ok' : r.failure,
      }),
      false,
    );
    if (!reply.ok || !('holds' in reply)) {
      this.notes.push({ kind: 'call', call: record });
      if (!reply.ok) {
        this.fallback('checker', reply.model, reply.failure, `${reply.message}; replanning`);
      }
      return 'update';
    }
    this.connectionFailures = 0;
    this.notes.push({
      kind: 'check',
      model: reply.model,
      holds: reply.holds,
      reason: reply.reason,
      change,
    });
    if (reply.holds || reply.patch == null) {
      this.notes.push({ kind: 'call', call: record });
      return reply.holds ? 'holds' : 'update';
    }
    const patched = this.patched(plan, reply.patch, view, d, summary);
    this.notes.push({
      kind: 'call',
      call: {
        ...record,
        patch: reply.patch,
        patchOutcome: patched.ok ? 'applied' : 'refused',
        ...(patched.ok ? {} : { patchError: patched.error }),
      },
    });
    this.notes.push({
      kind: 'adjust',
      model: reply.model,
      reason: reply.reason,
      applied: patched.ok,
      error: patched.ok ? null : patched.error,
    });
    if (!patched.ok) return 'update';
    this.plan = patched.plan;
    this.adjustments = [
      ...this.adjustments,
      { trigger: change, patch: reply.patch, reason: reply.reason },
    ];
    return 'adjusted';
  }

  /** The plan after the checker's patch, checked like any plan; or why it is refused. */
  private patched(
    plan: Plan,
    raw: unknown,
    view: GameView,
    d: PendingDecision,
    summary: PlanSummary,
  ): { ok: true; plan: Plan } | { ok: false; error: string } {
    const ops = parsePatch(raw);
    if (!ops.ok) return ops;
    const applied = applyPatch(plan, this.next, ops.ops, view);
    if (!applied.ok) return applied;
    const parsed = parsePlan(applied.plan, summaryIds(summary));
    if (!parsed.ok) return parsed;
    // The next step must be playable now when the seat is in its own main phase.
    const nextStep = parsed.plan.steps[this.next];
    if (
      d.kind === 'priority' &&
      this.inOwnMain(view) &&
      nextStep !== undefined &&
      PLAY_ACTIONS.has(nextStep.action) &&
      stepAction(d, stepNow(nextStep, view, this.cast)) === null
    ) {
      return { ok: false, error: 'the next step of the patched plan matches no legal action' };
    }
    return { ok: true, plan: parsed.plan };
  }

  private async requestPlan(
    view: GameView,
    d: PendingDecision,
    ctx: DecideContext,
    reason: PlanReason,
    trigger: string | null,
    rules: readonly string[] = [],
    simple = false,
  ): Promise<void> {
    const advisor = this.advisor;
    if (advisor === undefined) return;
    const previous = this.plan;
    // After an escalated call that timed out, failed or was refused, the planner is asked once before the executor
    // takes over (the owner's three-player game: two Opus turn plans timed out and the seat went offline).
    let plannerAfterEscalation = false;
    for (let attempt = 0; attempt < MAX_PLAN_ATTEMPTS; attempt++) {
      const gate = this.gate('plan', view.turn, ctx);
      if (gate !== 'ok') {
        // The plan in force stays at a cap; during a backoff the status already says offline.
        if (gate === 'limit') this.limited('plan');
        return;
      }
      const escalation = escalationFor(this.failuresInARow, view);
      const role: ModelRole =
        escalation !== null && !plannerAfterEscalation
          ? 'escalation'
          : simple && escalation === null
            ? 'checker'
            : 'planner';
      const summary = summarize(view, d, this.decklists);
      const { reply, record } = await this.call(
        ctx,
        'plan',
        () =>
          advisor.plan({ role, seat: view.viewer, reason, trigger, escalation, summary, previous }),
        (r, latencyMs) => ({
          turn: view.turn,
          step: view.step,
          kind: reason === 'replan' ? 'replan' : 'plan',
          role,
          reason: callReason(reason, rules),
          trigger: trigger ?? escalation,
          model: r.model,
          latencyMs,
          usage: r.usage ?? null,
          outcome: r.ok ? 'ok' : r.failure,
        }),
        false,
      );
      // The call log keeps the plan's rationale (for after the game; it never shows in the game log).
      const rationale =
        reply.ok && 'plan' in reply && typeof reply.plan === 'object' && reply.plan !== null
          ? (reply.plan as { rationale?: unknown }).rationale
          : undefined;
      this.notes.push({
        kind: 'call',
        call: typeof rationale === 'string' ? { ...record, rationale } : record,
      });
      if (!reply.ok) {
        this.fallback(role, reply.model, reply.failure, reply.message);
        if (role === 'escalation' && RETRY_WITH_PLANNER.has(reply.failure)) {
          plannerAfterEscalation = true;
          continue;
        }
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
      const kept = this.payable(parsed.plan, view, d);
      this.plan = kept;
      this.planTurn = view.turn;
      this.next = 0;
      this.baseline = baselineOf(view);
      this.usedResponses = new Set();
      this.planModel = reply.model;
      // A plan of the planner starts the adjust history again (`CheckRequest.original`).
      this.original = kept;
      this.adjustments = [];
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

  /** The first step the seat takes now: after the plan's last attack in its post-combat main phase. */
  private firstStepNow(plan: Plan, view: GameView): number {
    return view.step === 'postcombatMain'
      ? plan.steps.findLastIndex((s) => s.action === 'attack') + 1
      : 0;
  }

  /** The plan without the spells the seat's mana cannot pay (`plan-mana.ts`), each dropped step in the record. */
  private payable(plan: Plan, view: GameView, d: PendingDecision): Plan {
    if (d.kind !== 'priority' || !this.inOwnMain(view)) return plan;
    const checked = checkMana(plan, view, d, this.firstStepNow(plan, view));
    const cards = view.seats.flatMap((s) => [...(s.hand ?? []), ...s.command, ...s.graveyard]);
    for (const i of checked.dropped) {
      const step = plan.steps[i];
      const name = cards.find((c) => c.id === step?.object)?.name ?? step?.object ?? '?';
      this.triggerNote(
        view,
        { rule: 'unpayable-step', hard: false, text: `step ${i + 1} of the plan: cast ${name}` },
        'skipped',
        'dropped when the plan arrived: the mana runs out before it',
      );
    }
    return checked.plan;
  }

  private firstStepUnmatched(plan: Plan, view: GameView, d: PendingDecision): boolean {
    if (d.kind !== 'priority' || !this.inOwnMain(view)) return false;
    const first = this.firstStepNow(plan, view);
    const step = plan.steps[first];
    return step !== undefined && PLAY_ACTIONS.has(step.action) && stepAction(d, step) === null;
  }

  /**
   * The ability index of an `activate` step on a permanent the plan cast or played: the plan wrote it before the
   * permanent existed (the summary listed no ability of the card in hand), so when the permanent offers exactly one
   * activated ability, that one is meant; with several, the step's index stands.
   */
  private withAbility(step: PlanStep, planned: string | null, d: PriorityDecision): PlanStep {
    if (step.action !== 'activate' || step.object === planned || step.ability === null) return step;
    const offered = d.options.filter((o) => o.kind === 'activate' && o.object === step.object);
    const only = offered.length === 1 ? offered[0] : undefined;
    return only?.kind === 'activate' ? { ...step, ability: only.abilityIndex } : step;
  }

  private nextStepIllegal(view: GameView, d: PriorityDecision): boolean {
    const plan = this.plan;
    if (plan === null || !this.inOwnMain(view)) return false;
    this.skipPastCombat(view, plan);
    const step = plan.steps[this.next];
    return (
      step !== undefined &&
      PLAY_ACTIONS.has(step.action) &&
      stepAction(d, this.withAbility(stepNow(step, view, this.cast), step.object, d)) === null
    );
  }

  // ---- the mulligan ----

  /**
   * Claude's answer to a mulligan decision of the seat: one planner call, which counts against no cap (it is not
   * a turn plan) but waits out a backoff like any call. Its keep also gives the cards for the bottom, answered at
   * the engine's next decision without a second call. Null (the executor decides) when there is no advisor or it
   * cannot answer, and when the answer does not check (`parseMulligan`).
   */
  private async mulliganFromClaude(
    view: GameView,
    d: MulliganDecision,
    ctx: DecideContext,
  ): Promise<Followed | null> {
    this.bottomPick = null;
    const advisor = this.advisor;
    if (advisor?.mulligan === undefined) return null;
    if (this.calls.failed >= MAX_FAILED_CALLS_PER_TURN || ctx.now() < this.retryAt) return null;
    const request = mulliganRequest(view, d, this.mulliganRules, this.decklists);
    const t0 = ctx.now();
    const prepared = this.prepared;
    this.prepared = null;
    const reply =
      prepared !== null && prepared.key === JSON.stringify(request)
        ? await prepared.reply
        : await askMulligan(advisor, request);
    const latencyMs = ctx.now() - t0;
    this.planningMs += latencyMs;
    this.notes.push({
      kind: 'call',
      call: {
        turn: view.turn,
        step: view.step,
        kind: 'mulligan',
        role: 'planner',
        reason: 'scheduled mulligan',
        trigger: null,
        model: reply.model,
        latencyMs,
        startedMs: t0,
        usage: reply.usage ?? null,
        outcome: reply.ok ? 'ok' : reply.failure,
        // Claude's raw answer, kept for after the game (the reason never shows in the game log).
        ...(reply.ok ? { answer: reply.answer } : {}),
      },
    });
    if (!reply.ok) {
      this.fallback('planner', reply.model, reply.failure, reply.message);
      this.failed(ctx, reply.failure, reply.message);
      return null;
    }
    this.connectionFailures = 0;
    const parsed = parseMulligan(reply.answer, d);
    if (!parsed.ok) {
      this.fallback('planner', reply.model, 'invalid', parsed.error);
      this.failed(ctx, 'invalid', parsed.error);
      return null;
    }
    const answer = parsed.answer;
    this.planModel = reply.model;
    this.setStatus({ mode: 'claude', role: 'planner', model: reply.model });
    this.notes.push({
      kind: 'mulligan',
      model: reply.model,
      decision: answer.decision,
      bottom: answer.bottom,
      reason: answer.reason,
    });
    if (answer.decision === 'keep' && answer.bottom.length > 0) this.bottomPick = answer;
    return {
      action: answer.decision === 'keep' ? { kind: 'keepHand' } : { kind: 'takeMulligan' },
      from: answer,
      rationale: answer.reason,
    };
  }

  /** The bottom cards of Claude's keep, when they still answer the engine's question. */
  private bottomFromClaude(d: MulliganBottomDecision): Followed | null {
    const pick = this.bottomPick;
    this.bottomPick = null;
    if (pick === null || pick.bottom.length !== d.count) return null;
    if (!pick.bottom.every((id) => (d.hand as readonly string[]).includes(id))) return null;
    return {
      action: { kind: 'chooseCards', objects: pick.bottom as ObjectId[] },
      from: pick,
      rationale: pick.reason,
    };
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
      case 'payMana': {
        // The spell of a plan step: paid with the sources that leave the plan's later spells payable (`plan-mana.ts`).
        const a = this.active;
        if (a === null || !('action' in a.from) || a.from.action !== 'cast') return null;
        const hold = laterCosts(plan, view, this.next);
        const action = hold.length === 0 ? null : payHolding(view, d, hold);
        return action === null ? null : { action, from: a.from };
      }
      case 'declareBlockers': {
        // CR 509.1a: another player's creatures are declared (`defender`): the plan names the agent's own blockers, so the executor answers.
        if (d.defender !== undefined) return null;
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
        // A response held back stays unused: it may still counter a later spell.
        const card = view.seats.flatMap((s) => s.hand ?? []).find((o) => o.id === r.object);
        if (action === null || (card !== undefined && wastedCounter(card, top))) continue;
        this.usedResponses.add(i);
        this.active = { targets: r.targets, modes: [], x: null, trigger: top.id, from: r };
        return { action, from: r };
      }
      return null;
    }
    if (!this.inOwnMain(view)) return null;
    this.skipPastCombat(view, plan);
    const planned = plan.steps[this.next];
    if (planned === undefined) return null;
    // A permanent the plan cast or played earlier has a new id now (CR 400.7).
    const step = this.withAbility(stepNow(planned, view, this.cast), planned.object, d);
    const pass = d.options.find((o) => o.kind === 'pass');
    if (step.action === 'holdMana' || step.action === 'attack') {
      // To combat for the attack step; hold the mana for a `holdMana` step.
      if (step.action === 'attack' && view.step !== 'precombatMain') return null;
      return pass === undefined ? null : { action: { kind: 'pass' }, from: step };
    }
    const action = stepAction(d, step);
    if (action === null) return null;
    if (step.action === 'playLand') {
      const land = view.seats.flatMap((s) => s.hand ?? []).find((o) => o.id === step.object);
      if (land !== undefined && bouncesItself(view, land)) return null;
    }
    this.next += 1;
    this.failuresInARow = 0;
    if ((step.action === 'cast' || step.action === 'playLand') && step.object !== null) {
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

  private rationaleOf(followed: Followed): string {
    return followed.rationale ?? this.plan?.rationale ?? '';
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
      rationale: this.rationaleOf(followed),
      names: namesIn(view, [followed.action, heuristic, followed.from]),
    });
  }
}

/** The advisor's mulligan answer; a thrown error becomes a failed reply, so the promise never rejects. */
async function askMulligan(advisor: PlanAdvisor, request: MulliganRequest): Promise<MulliganReply> {
  try {
    if (advisor.mulligan === undefined) throw new Error('the advisor has no mulligan call');
    return await advisor.mulligan(request);
  } catch (error) {
    return {
      ok: false,
      failure: 'error',
      message: error instanceof Error ? error.message : String(error),
      model: null,
    };
  }
}
