/**
 * HeuristicAgent blocks (M7c, PRIOR_ART 7.2 heuristics 2 and 3, D-163). The candidate plans come from
 * `heuristic-blockplan.ts`; each is declared on a copy of the sample, the engine plays the combat out
 * (`heuristic-sim.ts`) and the position that results is scored with `evaluate` from the agent's seat.
 * The best plan wins. Ties go to the plan with fewer blockers, then to the lower tier, so a block must
 * be worth something to be made.
 *
 * When the attacker likely holds a combat trick it can pay for, each plan is also played out with the attacker
 * casting it (`heuristic-trick.ts`) and its cost is counted at that chance; so is the instant removal it likely
 * holds, cast on the agent's most valuable blocker (`heuristic-combat-removal.ts`). A commander that leaves the
 * battlefield costs its owner its tax on top of the board score (`taxLost`).
 *
 * With two players the best of them (and no block) are then played on to the start of the agent's next turn
 * (`heuristic-combat-look.ts`, issue 653 step 5) and chosen again by that position; the score of the combat alone
 * is the answer when the work budget cannot pay for it.
 *
 * Without a sample, or when the copy cannot be played, the answer is `defaultPlan` (the tiers with the
 * chump fill), which needs the view alone. The block tax of CR 509.1d is applied before a candidate is
 * simulated (`withinBlockBudget`), so a declaration that cannot be paid for is never asked.
 */
import type {
  Action,
  DeclareBlockersDecision,
  GameState,
  GameView,
  ObjectId,
  SeatId,
} from '@commander-arena/engine';
import { evaluate } from './evaluate';
import { type BlockPlan, blockPlans, defaultPlan } from './heuristic-blockplan';
import type { Budget } from './heuristic-budget';
import { Look, type LookRecord, lookSet, twoPlayers } from './heuristic-combat-look';
import { removalBlockPolicy, removalTerm } from './heuristic-combat-removal';
import type { SimAgents } from './heuristic-plan-sim';
import { applyOrNull, playOut, type SimPolicy, within } from './heuristic-sim';
import { opponentsOf } from './heuristic-threats';
import { blockTrickPolicy, taxLost, trickOf, trickTerm, turnOver } from './heuristic-trick';
import { withinBlockBudget } from './legal';
import type { Reason } from './reasons';
import type { AgentWeights } from './weights';

export interface BlockChoice {
  readonly action: Action;
  readonly reason: Reason;
  /** What the look-ahead did, when it ran. */
  readonly look?: LookRecord;
}

/** What the block choice needs: the budget of the decision, the sample (if any) and the weights. */
export interface BlockContext {
  readonly budget: Budget;
  readonly sample: GameState | undefined;
  readonly weights: AgentWeights;
  /** The inner agents of the combat look-ahead (`heuristic-combat-look.ts`); without them there is none. */
  readonly agents?: SimAgents;
}

const KIND_REASON: Readonly<Record<BlockPlan['kind'], Reason>> = {
  'no-block': 'no-block',
  'good-block': 'good-block',
  'trade-block': 'trade-block',
  'gang-block': 'gang-block',
  'chump-danger': 'chump-danger',
};

const asChoice = (d: DeclareBlockersDecision, plan: BlockPlan): BlockChoice => {
  const blocks = withinBlockBudget(d, plan.blocks);
  return {
    action: { kind: 'declareBlockers', blocks },
    reason: blocks.length === 0 ? 'no-block' : KIND_REASON[plan.kind],
  };
};

/** The state at the end of combat after `seat` declares `blocks` on the sample, or null when the copy cannot be played. */
export function simulateBlocks(
  sample: GameState,
  seat: SeatId,
  blocks: readonly { blocker: ObjectId; attacker: ObjectId }[],
  policy: SimPolicy = {},
  stop?: (s: GameState) => boolean,
): GameState | null {
  const declared = applyOrNull(sample, seat, { kind: 'declareBlockers', blocks }, policy.engine);
  return declared === null ? null : playOut(declared, seat, policy, stop);
}

export function chooseHeuristicBlocks(
  view: Parameters<typeof blockPlans>[0],
  d: DeclareBlockersDecision,
  ctx: BlockContext,
): BlockChoice {
  const fallback = defaultPlan(view, d, ctx.weights, true);
  const sample = ctx.sample;
  if (sample === undefined || sample.pending?.kind !== 'declareBlockers') {
    return asChoice(d, fallback);
  }
  const seat = view.viewer;
  // Trim to what can be paid for first; plans that become the same declaration are scored once.
  const seen = new Set<string>();
  const trimmed: BlockPlan[] = [];
  for (const plan of blockPlans(view, d, ctx.weights)) {
    const blocks = withinBlockBudget(d, plan.blocks);
    const k = JSON.stringify(blocks.map((b) => [b.blocker, b.attacker]).sort());
    if (seen.has(k)) continue;
    seen.add(k);
    trimmed.push({ kind: blocks.length === 0 ? 'no-block' : plan.kind, blocks });
  }
  const dflt = trimmed.find((p) => JSON.stringify(p.blocks) === JSON.stringify(fallback.blocks));
  const ordered = [
    ...trimmed.filter((p) => p.kind === 'no-block'),
    ...(dflt === undefined || dflt.kind === 'no-block' ? [] : [dflt]),
    ...trimmed.filter((p) => p.kind !== 'no-block' && p !== dflt),
  ];
  const scored: { plan: BlockPlan; score: number; end: GameState; extra: number }[] = [];
  const search = ctx.budget.search();
  const engine = ctx.budget.engine;
  const w = ctx.weights;
  // The trick the attacker likely holds, when it can pay for one now (issue 1152, `heuristic-trick.ts`).
  const known = opponentsOf(view, sample, engine.view);
  const trick = trickOf(view, sample, known, view.activeSeat, w);
  const removal = trickOf(view, sample, known, view.activeSeat, w, 'removal');
  /** The score of a play-out's end: the board, and what a lost commander costs past its body (`taxLost`). */
  const scoreAt = (end: GameState): { score: number; tax: number; v: GameView } => {
    const v = engine.view(end, seat);
    const tax = taxLost(view, v, w);
    return { score: evaluate(v, seat, w).score + tax, tax, v };
  };
  for (const plan of ordered) {
    // Always look at the first two (no block and the default); the rest only while the budget lasts.
    if (scored.length >= 2 && search.expired(scored.length) !== null) break;
    const end = simulateBlocks(sample, seat, plan.blocks, within(ctx.budget));
    if (end === null) continue;
    const plain = scoreAt(end);
    let term = 0;
    if (trick !== null) {
      // Played to the end of the turn: a pump lasts until end of turn (CR 514.2).
      const policy = blockTrickPolicy(trick, within(ctx.budget), w);
      const tricked = simulateBlocks(trick.state, seat, plan.blocks, policy, turnOver(sample));
      if (tricked !== null) {
        const t = scoreAt(tricked);
        term = trickTerm(trick, plain.score, t.score, view, t.v, w);
      }
    }
    if (removal !== null && plan.blocks.length > 0) {
      const line = removalBlockPolicy(removal, within(ctx.budget), w);
      const removed = simulateBlocks(
        removal.state,
        seat,
        plan.blocks,
        line.policy,
        turnOver(sample),
      );
      if (removed !== null) {
        const r = scoreAt(removed);
        term += removalTerm(removal, plain.score, r.score, view, r.v, line.target(), w);
      }
    }
    scored.push({ plan, score: plain.score + term, end, extra: plain.tax + term });
  }
  // No candidate, or fewer than the two that are always compared because a play-out was dropped:
  // the rules-based plan answers (it handles danger and lethal on its own).
  if (scored.length === 0 || (scored.length < 2 && ctx.budget.over() !== null)) {
    return asChoice(d, fallback);
  }
  type Entry = (typeof scored)[number];
  /** The best of `pool` (no block unless another beats it by the margin; ties to fewer blockers, then the lower tier). */
  const choose = (pool: readonly Entry[]): Entry | undefined => {
    const baseline = pool.find((s) => s.plan.kind === 'no-block');
    const sorted = [...pool].sort(
      (x, y) =>
        y.score - x.score ||
        x.plan.blocks.length - y.plan.blocks.length ||
        (x.plan.kind < y.plan.kind ? -1 : 1),
    );
    const pick = sorted[0];
    if (pick === undefined) return undefined;
    // A block is made only when it beats not blocking by the margin.
    return baseline !== undefined &&
      pick.plan !== baseline.plan &&
      pick.score < baseline.score + ctx.weights.blocks.margin
      ? baseline
      : pick;
  };
  const first = choose(scored);
  if (first === undefined) return asChoice(d, fallback);
  // The look-ahead (two players): "no block" and the best other plans, played to the agent's next turn
  // (`heuristic-combat-look.ts`), and chosen among by what the board is worth then.
  const baseline = scored.find((s) => s.plan.kind === 'no-block');
  const agents = ctx.agents;
  if (agents !== undefined && baseline !== undefined && twoPlayers(view)) {
    const look = new Look(seat, agents, ctx.budget, ctx.weights);
    const ranked = [...scored].sort((x, y) => y.score - x.score);
    const set = lookSet(ranked, baseline, (e) => e.score, ctx.weights.blocks.lookMargin);
    const lookSearch = ctx.budget.search();
    const looked: Entry[] = [];
    for (const e of [...new Set([first, baseline, ...set])]) {
      if (lookSearch.expired(look.playOuts) !== null) break;
      const next = look.next(e.end);
      // The look scores the board of the next turn: the combat's tax and trick terms are added to it.
      if (next !== null) looked.push({ ...e, score: look.score(next) + e.extra });
    }
    const second = looked.some((e) => e.plan === baseline.plan) ? choose(looked) : undefined;
    if (second !== undefined && looked.length >= 2) {
      return {
        ...asChoice(d, second.plan),
        look: { playOuts: look.playOuts, changed: second.plan !== first.plan },
      };
    }
  }
  return asChoice(d, first.plan);
}
