/**
 * HeuristicAgent and the order of prevention and redirection effects on a damage event (CR 616.1, D-191, D-192, `purpose` 'replacement'): the agent is
 * the affected player, so it picks the effect to apply first whose result is best for it, read from what each choice leads to if the rest follow the
 * default order (`ReplacementChoice.outcome`): the least damage that lands where it ends (`outcome.to`: a point of damage to the agent's player is
 * life, and costs a full point, a point that a redirection puts on a permanent costs half, as the damage on a permanent is removed at the end of the turn
 * unless something says otherwise), then the most damage prevented, and on a tie the first option, which is the default order (prevention first, the
 * owner's decision). It reads the decision only, never engine internals, so it stays within the engine's public API and is deterministic. Every answer is
 * one of the options, so it is always legal. For the order of the replacement effects of the creation of tokens (D-221) it picks the choice that makes the most tokens. For
 * the order of a regeneration shield and Umbra armor on a permanent that would be destroyed (D-418) it picks the shield, which costs no Aura, else the first option. For
 * the damage a shield prevents when two or more sources would deal damage to the agent's player or permanent at once (CR 615.7) it picks the source whose prevented damage
 * costs it most.
 */
import type {
  Action,
  ChooseOptionDecision,
  ShieldSourceQuestion,
  ShieldSourceTrait,
} from '@commander-arena/engine';
import { chooseDrawOrder } from './draw-order';

/** What damage costs the agent where the outcome ends: a point on a player is life, a point on a permanent is worth half. */
const costOf = (outcome: { readonly to: { readonly kind: string }; readonly amount: number }) =>
  outcome.to.kind === 'player' ? outcome.amount : outcome.amount / 2;

/**
 * What a point of a source's damage costs the agent beyond the point itself (CR 615.7), so the shields go to the damage that hurts most: lifelink gives the opponent a
 * life, toxic and commander damage bring a loss nearer, infect is poison (ten lose the game, against a life total of forty), and on a creature deathtouch is death and
 * wither or infect a lasting -1/-1 counter.
 */
function shieldWeight(traits: readonly ShieldSourceTrait[], toObject: boolean): number {
  let weight = 1;
  if (traits.includes('lifelink')) weight += 1;
  if (!toObject && traits.includes('infect')) weight += 3;
  if (!toObject && (traits.includes('toxic') || traits.includes('commander'))) weight += 1;
  if (toObject && traits.includes('deathtouch')) weight += 4;
  if (toObject && (traits.includes('wither') || traits.includes('infect'))) weight += 1;
  return weight;
}

/**
 * What the shields save the agent if the damage of `first` goes first (CR 615.7): its prevented damage at its weight, then what the shields have left spent on the
 * other sources, the heaviest first (the order the agent would choose for them when asked again).
 */
function shieldValue(question: ShieldSourceQuestion, first: string): number {
  const toObject = question.shield.to.kind === 'object';
  const weighed = question.choices.map((c) => ({
    option: c.option,
    amount: c.outcome.amount,
    weight: shieldWeight(c.traits, toObject),
  }));
  const lead = weighed.find((c) => c.option === first);
  if (lead === undefined) return 0;
  const rest = weighed.filter((c) => c !== lead).sort((a, b) => b.weight - a.weight);
  let left = question.shield.amount;
  let value = 0;
  for (const c of [lead, ...rest]) {
    const prevented = Math.min(left, c.amount);
    value += prevented * c.weight;
    left -= prevented;
  }
  return value;
}

export function chooseReplacementByOutcome(d: ChooseOptionDecision): Action {
  // CR 616.1: the order of the replacement effects of a draw: the draw that keeps the agent in the game and gives it the most cards.
  const drawOrder = chooseDrawOrder(d);
  if (drawOrder !== null) return drawOrder;
  const first = d.options[0];
  if (first === undefined) throw new Error('a choice with no options');
  let best = first;
  let bestCost = Number.POSITIVE_INFINITY;
  let bestPrevented = -1;
  for (const choice of d.replacement?.choices ?? []) {
    if ('draws' in choice.outcome) continue;
    if (choice.kind === 'tokens') {
      // CR 616.1 (D-221): the order of the replacement effects of the creation of tokens: the order that makes the most tokens, the first on a tie (the engine
      // lists the order that makes the most tokens first).
      const made = -choice.outcome.total;
      if (made < bestCost) {
        best = choice.option;
        bestCost = made;
      }
      continue;
    }
    if ('aura' in choice.outcome) {
      // CR 616.1 (D-418): the order of a regeneration shield and the Umbra armor of the Auras on the permanent that would be destroyed: the effect that
      // costs no Aura first (the shield lasts only this turn), else the first, the oldest Aura, which is the default order the engine lists.
      if (choice.outcome.aura === null) return { kind: 'chooseOption', option: choice.option };
      continue;
    }
    if (choice.kind === 'shieldSource') {
      // CR 615.7: the damage the shields prevent first: the order whose prevented damage, weighed by what else it does (`shieldWeight`), is worth most.
      const question = d.replacement;
      if (question === undefined || !('shield' in question)) continue;
      const cost = -shieldValue(question, choice.option);
      if (cost < bestCost) {
        best = choice.option;
        bestCost = cost;
      }
      continue;
    }
    // CR 616.1: the order of the effects that change the life or the energy counters the player gets: the order that gets the most.
    if (choice.kind === 'lifeGain' || choice.kind === 'energy') {
      const cost = -choice.outcome.amount;
      if (cost < bestCost) {
        best = choice.option;
        bestCost = cost;
      }
      continue;
    }
    const cost = costOf(choice.outcome);
    const { prevented } = choice.outcome;
    if (cost < bestCost || (cost === bestCost && prevented > bestPrevented)) {
      best = choice.option;
      bestCost = cost;
      bestPrevented = prevented;
    }
  }
  return { kind: 'chooseOption', option: best };
}
