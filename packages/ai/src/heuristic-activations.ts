/**
 * The activated abilities of the HeuristicAgent's own permanents, ranked (issue 624). The turn planner can
 * score only a few ability lines within a decision's work budget (`heuristic-plan-lines.ts`), so which
 * abilities get a line decides whether the agent ever uses them. Every ability the engine lists now is
 * activated once on the determinized sample and played out to the start of the agent's next turn (`scoreCast`,
 * the cheap measure the vetting of today's plays uses, here with combats); its GAIN is that score less passing's.
 * The planner then tries the best first, and the commander's abilities always.
 *
 * Both play-outs, passing's and each ability's, fight the same combats (`rankingCombat`), and the opponents cast by
 * the same fixed rule in their main phases (`theirCasts`, `heuristic-their-casts.ts`: a wipe when behind, removal
 * at the agent's best creature, else a creature, from their hands on the sample); the agent casts nothing and no
 * other ability is activated. Every seat attacks by the rule the agent's own seat follows in the planner's play-outs
 * (`chooseHeuristicAttack` without a sample: the lethal check, else the attackers that survive any block, less those
 * needed at home), the opponents block as the attack search assumes they do (`defaultPlan`), and the agent blocks
 * by its rule without a sample (`defaultPlan` with the threat on). So an Equipment moved onto the creature that can
 * attack, a pump that can be used only now, or evasion against the only blocker is worth the damage it deals, and a
 * game it wins; and a creature tapped for an ability, or sent to attack, is missing as a blocker when the opponent
 * attacks back, which can lose the game; and a pump or an Equipment on the creature the opponent's removal in hand
 * will kill is worth less than a token that stays.

 * Order: the scored abilities by gain (best first), then the ones the budget did not reach; ties, and
 * everything without a sample, go by the order the objects were created in and the ability's index, never by
 * the text of the id ("o105" before "o23"). The measure is honest about what it misses: a pump or a tapper
 * matters after blockers are declared, which the play-out does not use them in, so a low gain only ranks an
 * ability later, it never drops it.
 *
 * The board score cannot show a scry or surveil (it only reorders the library), so `unseenGain` adds the worth of
 * one to the gain (`selectionValue` in `evaluate.ts`): a free look is no longer worth exactly nothing.
 *
 * When nothing else is played, at the opponent's end step before the agent's turn or in its main phases, the
 * best ability whose gain beats `main.trickMargin` is today's choice (`heuristic-main.ts`): spare mana is used
 * even when no planning runs, or when the planning is cut before it reaches the ability lines.
 */
import type { Action, GameView, ObjectId, PriorityDecision } from '@commander-arena/engine';
import { proliferateHelps } from './casual-counters';
import { selectionValue } from './evaluate';
import { chooseHeuristicAttack } from './heuristic-attacks';
import { defaultPlan } from './heuristic-blockplan';
import { NO_BUDGET, type Think } from './heuristic-budget';
import { type Answer, type SimCombat, scoreCast } from './heuristic-delta';
import { theirCasts } from './heuristic-their-casts';
import { withinBlockBudget } from './legal';
import type { AgentWeights } from './weights';

export type Activation = Extract<Action, { kind: 'activate' }>;

export interface RankedActivation {
  readonly action: Activation;
  /** The score of activating it on the sample less passing's; null when it was not scored. */
  readonly gain: number | null;
  /** Whether it is an ability of one of the agent's commanders. */
  readonly commander: boolean;
}

/** Creation order of two object ids (`o<number>`): the shorter number is the older object. */
export const idOrder = (a: ObjectId, b: ObjectId): number =>
  a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

const byKey = (a: Activation, b: Activation): number =>
  idOrder(a.object, b.object) || a.abilityIndex - b.abilityIndex;

const abilityOf = (view: GameView, a: Activation) =>
  view.battlefield
    .find((o) => o.id === a.object)
    ?.activated?.find((x) => x.abilityIndex === a.abilityIndex)?.ability;

/**
 * Whether activating `a` now changes nothing but its cost: an ability whose whole effect is "Untap this permanent" (CR 701.26b) on a
 * permanent that is untapped (Leyline Dowser's "Tap an untapped legendary creature you control: Untap this artifact" with the artifact
 * untapped). Its play-out differs from passing's only by the cost and by chance, and in the AI pilot games the chance won: the agent
 * tapped its two blockers to untap an untapped artifact. And "Proliferate" (CR 701.34a) when no counter is one the agent would add to (`proliferateHelps`):
 * in a precon game the agent paid 3 life to Staff of Compleation with +1/+1 counters on the opponent's creatures only, and then chose nothing.
 */
export function doesNothing(view: GameView, a: Activation): boolean {
  const effect = abilityOf(view, a)?.effect;
  // CR 701.64a: harnessing a harnessed permanent does nothing.
  if (effect?.kind === 'harness') {
    return view.battlefield.find((o) => o.id === a.object)?.harnessed === true;
  }
  if (effect?.kind === 'proliferate') return !proliferateHelps(view);
  if (effect?.kind !== 'untap' || effect.objects.kind !== 'this') return false;
  return view.battlefield.find((o) => o.id === a.object)?.tapped === false;
}

/** The activated abilities of the agent's own permanents that the engine lists now, in creation order, less those that would do nothing (`doesNothing`). */
export function ownActivations(view: GameView, d: PriorityDecision): Activation[] {
  return d.options
    .filter((o): o is Activation => o.kind === 'activate')
    .filter((o) => view.battlefield.some((p) => p.id === o.object && p.controller === view.viewer))
    .map((o) => ({ kind: 'activate' as const, object: o.object, abilityIndex: o.abilityIndex }))
    .filter((a) => !doesNothing(view, a))
    .sort(byKey);
}

/** What activating `a` gains that the board score of its play-out cannot show: its scries and surveils. */
export const unseenGain = (view: GameView, a: Activation, weights: AgentWeights): number =>
  selectionValue(abilityOf(view, a)?.effect, weights);

/** Whether an ability taps its permanent (it can be activated once until the permanent untaps). */
export const taps = (view: GameView, a: Activation): boolean =>
  abilityOf(view, a)?.cost.some((c) => c.kind === 'tap') === true;

/** CR 602.5d, 606.3: an ability activated only at sorcery timing ("Activate only as a sorcery", loyalty). */
export const sorceryOnly = (view: GameView, a: Activation): boolean => {
  const ability = abilityOf(view, a);
  return ability?.timing === 'sorcery' || ability?.cost.some((c) => c.kind === 'loyalty') === true;
};

const isCommanderAbility = (view: GameView, a: Activation): boolean =>
  view.battlefield.some((o) => o.id === a.object && o.isCommander === true);

/** The own activations unscored, in creation order (no sample, or a host that gives none). */
export function unranked(view: GameView, d: PriorityDecision): RankedActivation[] {
  return ownActivations(view, d).map((action) => ({
    action,
    gain: null,
    commander: isCommanderAbility(view, action),
  }));
}

/** How the play-outs of the ranking fight their combats, to the start of the agent's next turn (see the module comment). */
export function rankingCombat(weights: AgentWeights): SimCombat {
  const attack = (v: GameView, d: Parameters<typeof chooseHeuristicAttack>[1]): Action =>
    chooseHeuristicAttack(v, d, { sample: undefined, budget: NO_BUDGET, weights }).action;
  return {
    attacks: attack,
    theirAttacks: attack,
    blocks: (v, d) => ({
      kind: 'declareBlockers',
      blocks: withinBlockBudget(d, defaultPlan(v, d, weights).blocks),
    }),
    ownBlocks: (v, d) => ({
      kind: 'declareBlockers',
      blocks: withinBlockBudget(d, defaultPlan(v, d, weights, true).blocks),
    }),
    untilOwnTurn: true,
  };
}

/** The own activations ranked by their gain on the sample (see the module comment). */
export function rankActivations(
  view: GameView,
  d: PriorityDecision,
  think: Think,
  answer: Answer,
): RankedActivation[] {
  const all = unranked(view, d);
  if (all.length === 0) return all;
  const sample = think.sample();
  if (sample === undefined || sample.pending?.kind !== 'priority') return all;
  if (sample.pending.seat !== view.viewer) return all;
  const search = think.budget.search();
  // Passing and every ability fight the same combat and meet the same casting rule (a paired comparison).
  const combat = { ...rankingCombat(think.weights), theirChoices: theirCasts(think.weights) };
  const base = scoreCast(sample, view.viewer, null, answer, think, combat);
  if (base === null) return all;
  const scored = all.map((r, i) => {
    if (search.expired(i + 1) !== null) return r;
    const score = scoreCast(sample, view.viewer, r.action, answer, think, combat);
    return score === null
      ? r
      : { ...r, gain: score - base + unseenGain(view, r.action, think.weights) };
  });
  return scored.sort(
    (a, b) =>
      (a.gain === null ? 1 : 0) - (b.gain === null ? 1 : 0) ||
      (b.gain ?? 0) - (a.gain ?? 0) ||
      byKey(a.action, b.action),
  );
}

/** The first `n` of a ranking, and every commander ability after them (the commander's are always kept). */
export function keepTop(ranked: readonly RankedActivation[], n: number): RankedActivation[] {
  return ranked.filter((r, i) => i < n || r.commander);
}
