/**
 * HeuristicAgent (M7c, SPEC 9, A10, A11, A31, D-163): the opponent. It plays combat by playing
 * candidate blocks and attacks out on a determinized sample of the game with the engine and scoring the
 * result with the evaluator, plans its mana (the set of spells that uses the most, the land that lets
 * the best of them be cast), aims removal with "do not waste it" filters, holds instant-speed plays for
 * a named window, and keeps or sends back its opening hand by land count and curve. Every decision kind
 * it does not take over is answered by the casual handlers (`createCasualHandlers`), so it handles every
 * kind and cannot deadlock. The module comments of the `heuristic-*.ts` files hold the rules.
 *
 * - Its main phase goes through the turn planner (`heuristic-plan.ts`, issue 624): at the first priority
 *   decision of a main phase it scores candidate lines of the whole turn on threat scenarios and follows
 *   the chosen plan while the board is the one it expected (reasons `plan` and `replan`); today's choice
 *   (`heuristic-main.ts`) is one of the lines and the answer whenever planning cannot run.
 * - It considers every candidate its generators produce (the Easy level of D-163 was removed, D-168).
 * - It owns a seeded PRNG (`seed`): tie-breaks of the casual handlers and the seeds of the samples. The
 *   game's PRNG is never read.
 * - Its searches are bounded by work, not time: every search of a decision draws from one budget of engine
 *   work and takes the best candidate so far when it runs out, so a decision is the same on any device
 *   (`heuristic-budget.ts`). It never reads a clock: `ctx.now` and `ctx.budgetMs` are only a safety cutoff
 *   (a search starts nothing past 60% of the time budget).
 * - Its tunable numbers (evaluator constants, margins, thresholds) come from `weights` (`weights.ts`),
 *   `DEFAULT_WEIGHTS` when none are given, and are handed down to every heuristic through `Think` or the
 *   combat contexts; nothing is read from module state.
 * - A throwing handler falls back to the first safe legal action and is recorded, as on the
 *   CasualAgent; every decision is recorded with its reason (`reasons.ts`).
 */

import {
  type Action,
  createRng,
  type DecisionHandlers,
  type GameState,
  type GameView,
  handleDecision,
  nextInt,
  type PendingDecision,
  type PriorityDecision,
  type RngState,
  type SeatId,
} from '@commander-arena/engine';
import { affordableAnswer } from './affordable-targets';
import type { DecideContext, FallbackRecord } from './agent';
import { createCasualHandlers } from './casual-agent';
import { isHelpfulSpell } from './casual-helpful';
import { hasNoTargetToChoose, noteChoice, withoutTried } from './casual-no-target';
import { chooseRingBearerWithEvasion } from './casual-ring';
import { chooseSecretRevealTarget } from './casual-secret-player';
import { findObject } from './casual-view';
import { controlledTurn } from './controlled-turn';
import { chooseForcedAttack } from './forced-attacks';
import { chooseBlocksForDefender } from './forced-blocks';
import { ownActivations, type RankedActivation, rankActivations } from './heuristic-activations';
import { chooseHeuristicAttack } from './heuristic-attacks';
import { chooseHeuristicBlocks } from './heuristic-blocks';
import {
  type Budget,
  innerBudget,
  NO_BUDGET,
  type SearchWork,
  startBudget,
  type Think,
} from './heuristic-budget';
import type { LookRecord } from './heuristic-combat-look';
import { choosePriorityHeuristic, type PriorityChoice, spareAbility } from './heuristic-main';
import { chooseModesByOutcome } from './heuristic-modes';
import { chooseHeuristicMulligan } from './heuristic-mulligan';
import {
  choosePlan,
  firstAction,
  followPlan,
  type Planning,
  type PlanRecord,
  type TurnPlan,
} from './heuristic-plan';
import { mainLines, windowLines } from './heuristic-plan-lines';
import { choosePlanOn } from './heuristic-plan-pool';
import { type Inner, type SimAgents, type Window, windowOf } from './heuristic-plan-sim';
import type { Line, PlayOutPool } from './heuristic-plan-types';
import type { PlanWork } from './heuristic-plan-work';
import {
  isProtectionSpell,
  payHolding,
  protectedTarget,
  protectionModes,
  protectionTargets,
} from './heuristic-protect';
import { reachAim, reachPlay } from './heuristic-reach';
import { chooseReplacementByOutcome } from './heuristic-replacement';
import { pickRemovalTargets } from './heuristic-response-look';
import { chooseSacrificeByOutcome } from './heuristic-sacrifice-choice';
import { creatureToHelp } from './heuristic-targets';
import { chooseVoteByOutcome } from './heuristic-vote';
import { firstSafeAction } from './legal';
import { MIN_KEEP_SIZE } from './random-agent';
import { type ExplainingAgent, type Reason, type ReasonRecord, summarizeAction } from './reasons';
import { type AgentWeights, DEFAULT_WEIGHTS } from './weights';

/** The most plannings in one turn: the first plan, and replans after surprises (a bound, not a weight). */
const MAX_PLANS_PER_TURN = 4;

export interface HeuristicAgentOptions {
  readonly seed: number;
  readonly name?: string;
  /** Test seam, as on the CasualAgent: handlers that replace the defaults for the listed kinds. */
  readonly handlerOverrides?: Partial<DecisionHandlers<Action>>;
  /** The tunable numbers of the agent (`weights.ts`); `DEFAULT_WEIGHTS` when left out. */
  readonly weights?: AgentWeights;
}

/**
 * Inner HeuristicAgents for a planner's play-outs: the same rules and weights, no sample, so no planning. An
 * opponent's attacks and blocks are its searches on the play-out's state (`Inner`, issue 653).
 */
export function simAgentsOf(weights: AgentWeights): SimAgents {
  return {
    start: () => {
      const agents = new Map<SeatId, HeuristicAgent>();
      return (seat) => {
        let agent = agents.get(seat);
        if (agent === undefined) {
          agent = new HeuristicAgent({ seed: 7919 + seat, weights });
          agents.set(seat, agent);
        }
        const sim = agent;
        return (view, inner) => sim.decisionHandlers(view, undefined, undefined, inner);
      };
    },
  };
}

/**
 * The sample and budget of a combat search: the decision's (`think`), or, inside a play-out, the play-out's
 * state with a small budget of its own whose calls are counted in the play-out's (`innerBudget`). A search
 * inside a play-out gets no inner agents, so it has no look-ahead and starts no play-out itself.
 */
function combatOf(
  think: Think,
  inner: Inner | undefined,
  agents: SimAgents,
): { sample: GameState | undefined; budget: Budget; agents?: SimAgents } {
  if (inner === undefined) return { sample: think.sample(), budget: think.budget, agents };
  return { sample: inner.state, budget: innerBudget(inner.engine) };
}

/** What a priority decision asks of whoever drives it when it plans: the planning of `lines` in `when`. */
interface PlanQuery {
  readonly view: GameView;
  readonly when: Window;
  readonly lines: readonly Line[];
}

export class HeuristicAgent implements ExplainingAgent {
  readonly name: string;
  private rng: RngState;
  private readonly overrides: Partial<DecisionHandlers<Action>>;
  readonly weights: AgentWeights;
  private readonly fallbackList: FallbackRecord[] = [];
  private readonly reasonList: ReasonRecord[] = [];
  /** Prevention spells cast in the window they were cast in (casual-prevention.ts). */
  private readonly activations = new Set<string>();
  /** The mana the payment of the cast just chosen keeps open for a protection spell (`heuristic-protect.ts`). */
  private reserve: readonly string[] | null = null;
  /** The plan of the turn (`heuristic-plan.ts`); its end-step steps last into the opponents' turns. */
  private plan: TurnPlan | null = null;
  private readonly planList: PlanRecord[] = [];
  private readonly workList: PlanWork[] = [];
  private readonly searchList: SearchWork[] = [];
  /** The budget of the decision being answered (`decide`), read once it is answered. */
  private budget: Budget = NO_BUDGET;
  /** What the combat look-ahead of the decision being answered did (`heuristic-combat-look.ts`), if it ran. */
  private look: LookRecord | null = null;
  /** The plannings tried this turn (see `priorityChoice`). */
  private tries: { turn: number; count: number; failed: Set<Window> } = {
    turn: -1,
    count: 0,
    failed: new Set(),
  };

  constructor(options: HeuristicAgentOptions) {
    this.name = options.name ?? `heuristic#${options.seed}`;
    this.rng = createRng(options.seed);
    this.overrides = options.handlerOverrides ?? {};
    this.weights = options.weights ?? DEFAULT_WEIGHTS;
    this.simAgents = simAgentsOf(this.weights);
  }

  get fallbacks(): readonly FallbackRecord[] {
    return this.fallbackList;
  }

  get reasons(): readonly ReasonRecord[] {
    return this.reasonList;
  }

  /** Every planning the agent did, oldest first (lines, scenarios, the line chosen). */
  get plans(): readonly PlanRecord[] {
    return this.planList;
  }

  /** What every planning cost, oldest first: the ones that ended in a plan and the ones that did not. */
  get plannings(): readonly PlanWork[] {
    return this.workList;
  }

  /** What every decision that searched cost (engine calls, work units, what cut it), oldest first. */
  get searches(): readonly SearchWork[] {
    return this.searchList;
  }

  /** Inner agents for the planner's play-outs (`simAgentsOf`). */
  private readonly simAgents: SimAgents;

  /**
   * The priority choice: a step of the plan, a new plan, or today's choice (see `heuristic-plan.ts`).
   * `planning` is false without a sample (the inner agents of a play-out, a host that gives none).
   */
  private *priorityChoice(
    view: GameView,
    d: PriorityDecision,
    think: Think,
    answer: (v: GameView, pending: PendingDecision) => Action,
    planning: boolean,
  ): Generator<PlanQuery, PriorityChoice, Planning> {
    if (this.plan !== null && view.activeSeat === view.viewer && view.turn > this.plan.turn) {
      this.plan = null;
    }
    // CR 104.3a, 120.3: burn abilities whose repeated activations kill an opponent now come before any plan.
    if (planning) {
      const kill = reachPlay(view, d, think, answer);
      if (kill !== null) return { action: kill, reason: 'reach' };
    }
    const when = planning ? windowOf(view, d) : null;
    // The own activations ranked on the sample (`heuristic-activations.ts`), once a decision and only when
    // a window asks for them: today's spare-mana rule and the planner's ability lines read the same ranking.
    let ranking: readonly RankedActivation[] | null = null;
    const ranked = (): readonly RankedActivation[] => {
      ranking ??= rankActivations(view, d, think, answer);
      return ranking;
    };
    if (when !== null) {
      const step = followPlan(this.plan, view, d, when);
      if (step !== null) {
        // The plan's last pass of a main phase: its play-out never used an ability (the agents inside a
        // play-out have no sample to rank them on), so spare mana goes to one that gains, as today's rule does.
        const spare =
          step.action.kind === 'pass' && (when === 'main1' || when === 'main2')
            ? spareAbility(view, d, ranked, this.weights)
            : null;
        if (spare !== null) return { action: spare, reason: 'ability' };
        return {
          action: step.action,
          reason: 'plan',
          ...(step.reserve === null ? {} : { reserve: step.reserve }),
        };
      }
    }
    const today = choosePriorityHeuristic(
      view,
      d,
      think,
      this.activations,
      answer,
      planning ? this.simAgents : undefined,
      when === null ? undefined : ranked,
    );
    if (when === null || when === 'attack') return today;
    // At most MAX_PLANS_PER_TURN plannings a turn, and none again in a window where one failed (no time,
    // a refused play-out): on a huge board every decision of the window would otherwise use the budget.
    // Checked before the lines are built, whose ability ranking costs play-outs of its own.
    if (this.tries.turn !== view.turn)
      this.tries = { turn: view.turn, count: 0, failed: new Set() };
    if (this.tries.count >= MAX_PLANS_PER_TURN || this.tries.failed.has(when)) return today;
    let lines: ReturnType<typeof mainLines>;
    if (when === 'main1' || when === 'main2') {
      if (today.action.kind === 'playLand') return today;
      lines = mainLines(view, d, when, today, this.activations, this.weights, ranked());
    } else {
      const quiet = today.action.kind === 'pass' || today.action.kind === 'activate';
      if (!quiet || ownActivations(view, d).length === 0) return today;
      lines = windowLines(view, d, when, today.action, ranked());
    }
    if (lines.length < 2) return today;
    this.tries.count += 1;
    const { planned, work } = yield { view, when, lines };
    this.workList.push(work);
    if (planned === null) {
      this.tries.failed.add(when);
      return today;
    }
    const replan = this.plan !== null;
    this.plan = planned.plan;
    this.planList.push(planned.record);
    if (planned.index === 0) return replan ? { ...today, reason: 'replan' } : today;
    const reserve = planned.plan.steps[0]?.reserve ?? null;
    return {
      action: firstAction(planned),
      reason: replan ? 'replan' : 'plan',
      ...(reserve === null ? {} : { reserve }),
    };
  }

  /** A priority decision's answer, as a generator that asks for its planning (see `PlanQuery`). */
  private *prioritize(
    view: GameView,
    d: PriorityDecision,
    think: Think,
    answer: (v: GameView, pending: PendingDecision) => Action,
    note: (reason: Reason) => void,
    planning: boolean,
  ): Generator<PlanQuery, Action, Planning> {
    this.reserve = null;
    const open = withoutTried(view, d, this.activations);
    const choice = yield* this.priorityChoice(view, open, think, answer, planning);
    noteChoice(view, choice.action, this.activations);
    this.reserve = choice.action.kind === 'castSpell' ? (choice.reserve ?? null) : null;
    this.look = choice.look ?? null;
    note(choice.reason);
    return choice.action;
  }

  /**
   * The same decision with its planning played by the context's pool of workers (`heuristic-plan-pool.ts`):
   * the answer is the one `decisionHandlers` gives, for the planning is the same on a pool.
   */
  private async prioritizeOn(
    view: GameView,
    d: PriorityDecision,
    ctx: DecideContext & { readonly playOuts: PlayOutPool },
    note: (reason: Reason) => void,
  ): Promise<Action> {
    const think = this.think(ctx);
    const run = this.prioritize(view, d, think, this.answerWith, note, true);
    let step = run.next();
    while (!step.done) {
      const q = step.value;
      step = run.next(
        await choosePlanOn(q.view, q.when, q.lines, think, this.simAgents, ctx.playOuts),
      );
    }
    return step.value;
  }

  /** What a simulated cast asks after the cast has started (targets, payment): the same handlers. */
  private readonly answerWith = (v: GameView, pending: PendingDecision): Action =>
    handleDecision(pending, this.decisionHandlers(v));

  private draw(maxExclusive: number): number {
    const [value, next] = nextInt(this.rng, maxExclusive);
    this.rng = next;
    return value;
  }

  /**
   * `choose`, with the agent's random numbers left where they were: a check that ends in the answer the agent gives
   * without it must not change the samples, and so the decisions, of the rest of the game.
   */
  private keepingDraws<T>(choose: () => T): T {
    const before = this.rng;
    const chosen = choose();
    this.rng = before;
    return chosen;
  }

  /** What a decision may think with, for a context (the sample is built at most once). */
  private think(ctx: DecideContext | undefined): Think {
    let sample: GameState | undefined;
    let built = false;
    const budget = ctx === undefined ? NO_BUDGET : startBudget(ctx);
    if (ctx !== undefined) this.budget = budget;
    return {
      budget,
      weights: this.weights,
      draw: (n) => this.draw(n),
      sample: () => {
        if (!built) {
          built = true;
          sample = ctx?.sample?.(this.draw(0x7fffffff));
        }
        return sample;
      },
    };
  }

  /**
   * The handler per decision kind: the casual ones, with the decisions this agent plays itself replaced. `inner`
   * is given to an inner agent at an opponent's decision in a play-out (`simAgentsOf`).
   */
  decisionHandlers(
    view: GameView,
    note: (reason: Reason) => void = () => undefined,
    ctx?: DecideContext,
    inner?: Inner,
  ): DecisionHandlers<Action> {
    const think = this.think(ctx);
    const casual = createCasualHandlers(view, think.draw, this.activations);
    const answer = this.answerWith;
    return {
      ...casual,
      priority: (d) => {
        const run = this.prioritize(view, d, think, answer, note, ctx?.sample !== undefined);
        let step = run.next();
        while (!step.done) {
          const q = step.value;
          step = run.next(choosePlan(q.view, q.when, q.lines, think, this.simAgents));
        }
        return step.value;
      },
      payMana: (d) => {
        const hold = this.reserve;
        this.reserve = null;
        return (hold === null ? null : payHolding(view, d, hold)) ?? casual.payMana(d);
      },
      mulligan: (d) => {
        const choice = chooseHeuristicMulligan(view, d, MIN_KEEP_SIZE, this.weights);
        note(choice.reason);
        return choice.action;
      },
      targets: (d) => {
        // The exile of the reveal ability of a permanent that chose a player secretly: the attacker of that player, not the removal pick.
        const secretTarget = chooseSecretRevealTarget(view, d);
        if (secretTarget !== null) return secretTarget;
        // Nothing can be chosen: the casual answer cancels and remembers the activation (`casual-no-target.ts`).
        if (hasNoTargetToChoose(d)) return casual.targets(d);
        const source = findObject(view, d.source);
        const plain = d.forTrigger !== true && d.forCopy !== true && d.forChange !== true;
        const simple = d.specs.every((s) => s.mode === undefined && s.divide === undefined);
        // A burn ability whose activations this turn kill an opponent goes at that opponent (`heuristic-reach.ts`).
        const aim = reachAim(view, d);
        if (aim !== null) return { kind: 'chooseTargets', targets: [aim] };
        if (source !== undefined && plain && simple) {
          const picked = pickRemovalTargets(
            view,
            d,
            source,
            think,
            ctx?.sample === undefined ? undefined : this.simAgents,
            answer,
          );
          if (picked !== null) {
            this.look = picked.look;
            note(picked.pick.reason);
            return { kind: 'chooseTargets', targets: picked.pick.targets };
          }
          const [spec] = d.specs;
          if (
            isHelpfulSpell(source) &&
            d.specs.length === 1 &&
            spec !== undefined &&
            spec.max === 1
          ) {
            const target =
              (isProtectionSpell(source)
                ? protectedTarget(view, spec.legal, this.weights)
                : null) ?? creatureToHelp(view, spec.legal, this.weights);
            if (target !== null) return { kind: 'chooseTargets', targets: [target] };
          }
        }
        // A protect mode of a modal spell, or a protection spell of several targets (`heuristic-protect.ts`).
        const shielded = protectionTargets(view, d, this.weights);
        if (shielded !== null) return { kind: 'chooseTargets', targets: shielded };
        return casual.targets(d);
      },
      // A modal protection spell cast in response to an opponent's object takes its protect modes; a mode whose text the
      // casual rule cannot read is judged by what it does on the sample (`heuristic-modes.ts`).
      chooseModes: (d) =>
        protectionModes(view, d) ??
        this.keepingDraws(() =>
          chooseModesByOutcome(
            think.sample(),
            d,
            casual.chooseModes(d),
            think.budget.engine,
            this.weights,
            () => think.budget.over() !== null,
          ),
        ),
      // The attack is not taken from the plan: the plan's play-out chose it from the view alone, and the
      // attack search on the sample (`heuristic-attacks.ts`) is the stronger rule and costs little.
      declareAttackers: (d) => {
        // CR 508.1: another player takes part in the declaration (`attackingPlayer`, `chosenBy`): the attack search would answer for the wrong player, or drop a creature of a fixed group.
        const forced = chooseForcedAttack(view, d);
        if (forced !== null) return forced;
        const choice = chooseHeuristicAttack(view, d, {
          ...combatOf(think, inner, this.simAgents),
          weights: this.weights,
        });
        this.look = choice.look ?? null;
        note(choice.reason);
        return choice.action;
      },
      declareBlockers: (d) => {
        // CR 509.1a: another player's creatures are declared (`defender`): the blocks are chosen against them.
        if (d.defender !== undefined) return chooseBlocksForDefender(view, d);
        const choice = chooseHeuristicBlocks(view, d, {
          ...combatOf(think, inner, this.simAgents),
          weights: this.weights,
        });
        this.look = choice.look ?? null;
        note(choice.reason);
        return choice.action;
      },
      // CR 701.54a (D-196): the Ring-bearer, the creature the designation helps most; the other permanents are chosen as the casual agent does.
      // A sacrifice takes the creatures about to die first, or one whose death pays back more (`heuristic-sacrifice-choice.ts`).
      choosePermanent: (d) =>
        d.purpose === 'ringBearer'
          ? chooseRingBearerWithEvasion(view, d)
          : (this.keepingDraws(() => chooseSacrificeByOutcome(view, d, think, this.answerWith)) ??
            casual.choosePermanent(d)),
      // CR 616.1 (D-191): the order of prevention effects on a damage event, chosen by what each leads to; the other options are the casual ones.
      // CR 701.38a (D-194): a vote, by playing each option out on a sample.
      chooseOption: (d) =>
        d.purpose === 'replacement'
          ? chooseReplacementByOutcome(d)
          : d.purpose === 'vote'
            ? chooseVoteByOutcome(d, think.sample(), casual.chooseOption(d), this.weights)
            : casual.chooseOption(d),
      ...this.overrides,
    };
  }

  async decide(view: GameView, decision: PendingDecision, ctx: DecideContext): Promise<Action> {
    // CR 723.1: a controlled turn is answered without searching: the sample would be of the agent's own seat.
    const held = controlledTurn(view, decision);
    if (held !== null) {
      const plain = { budgetMs: ctx.budgetMs, now: ctx.now };
      return held.action ?? this.decide(held.view, held.decision, plain);
    }
    let reason: Reason = 'delegated';
    try {
      const note = (r: Reason): void => {
        reason = r;
      };
      const pool = ctx.playOuts;
      // A priority decision plans on the context's pool of workers when it has two or more.
      const chosen =
        decision.kind === 'priority' &&
        pool !== undefined &&
        pool.size >= 2 &&
        ctx.sample !== undefined &&
        this.overrides.priority === undefined
          ? await this.prioritizeOn(view, decision, { ...ctx, playOuts: pool }, note)
          : handleDecision(decision, this.decisionHandlers(view, note, ctx));
      // CR 601.2h: the targets are chosen by value; an answer the spell cannot be paid for with is changed as little as it takes.
      const action = decision.kind === 'targets' ? affordableAnswer(decision, chosen) : chosen;
      const budget = this.budget;
      this.budget = NO_BUDGET;
      const look = this.look;
      this.look = null;
      if (budget.calls() > 0) {
        this.searchList.push({
          kind: decision.kind,
          calls: budget.calls(),
          units: budget.used(),
          cut: budget.cut(),
          // The clock as the searches last read it: one more read would make the decision longer on a host
          // whose clock moves with every read.
          ms: budget.seen(),
          ...(look === null ? {} : { look }),
        });
      }
      this.reasonList.push({
        decisionKind: decision.kind,
        action: summarizeAction(view, action),
        reason,
      });
      return Promise.resolve(action);
    } catch (error) {
      this.budget = NO_BUDGET;
      this.look = null;
      this.fallbackList.push({
        decisionKind: decision.kind,
        message: error instanceof Error ? error.message : String(error),
      });
      const action = firstSafeAction(decision);
      this.reasonList.push({
        decisionKind: decision.kind,
        action: summarizeAction(view, action),
        reason: 'delegated',
      });
      return Promise.resolve(action);
    }
  }
}
