/**
 * Lowerings of group C of the Grand Larceny deck (issue 119): the delayed mana of Plasm Capture.
 */
import type { Cost } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerCost } from './costs';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

/**
 * "At the beginning of your next first main phase, add X mana in any combination of colors, where X is that spell's mana value" (CR 603.7, 603.7c, 106.1b, 202.3): the engine's
 * `delayedTrigger` at the controller's next precombat main phase whose effect is `addManaCombination` over the five colors, the amount the mana value of the spell the ability
 * targeted, fixed as the delayed ability is created.
 */
const DELAYED_MANA_COMBINATION: Lowering<IrClause, Effects> = {
  head: 'delayedManaCombination',
  id: 'lower.delayed-mana-combination',
  needs: ['effect:delayedTrigger', 'effect:addManaCombination', 'amount:manaValueOf'],
  lower(clause, ctx) {
    const spell = arg(clause, 'spell');
    if (spell?.kind !== 'noun') return failure(clause);
    const ref = objectRefOf(spell, ctx);
    if (!ref.ok) return ref;
    if (ref.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'main1', whose: 'you' },
          effect: {
            kind: 'addManaCombination',
            colors: ['W', 'U', 'B', 'R', 'G'],
            amount: { kind: 'manaValueOf', of: { kind: 'target', id: ref.value.id } },
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "At the beginning of your next main phase, add an amount of {C} equal to that spell's mana value" (Mana Drain, CR 603.7, 603.7c, 202.3): the engine's `delayedTrigger` at the
 * controller's next main phase whose effect adds fixed {C} a number of times equal to the mana value of the spell the ability targeted, fixed as the delayed ability is created.
 */
const DELAYED_MANA_VALUE: Lowering<IrClause, Effects> = {
  head: 'delayedManaValue',
  id: 'lower.delayed-mana-value',
  needs: ['effect:delayedTrigger', 'effect:addMana', 'amount:manaValueOf'],
  lower(clause, ctx) {
    const spell = arg(clause, 'spell');
    if (spell?.kind !== 'noun') return failure(clause);
    const ref = objectRefOf(spell, ctx);
    if (!ref.ok) return ref;
    if (ref.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'nextMain', whose: 'you' },
          effect: {
            kind: 'addMana',
            mana: {
              kind: 'fixed',
              mana: ['C'],
              times: { kind: 'manaValueOf', of: { kind: 'target', id: ref.value.id } },
            },
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "At the beginning of your next upkeep, pay {3}{U}{U}. If you don't, you lose the game." (Pact of Negation, CR 603.7, 118.12a, 104.3a): the engine's `delayedTrigger` at the upkeep of
 * the controller's next turn whose effect is an `unlessPays` by the controller of the mana, with `loseGame` when it is not paid.
 */
const DELAYED_PAY_OR_LOSE: Lowering<IrClause, Effects> = {
  head: 'delayedPayOrLose',
  id: 'lower.delayed-pay-or-lose',
  needs: ['effect:delayedTrigger', 'effect:unlessPays', 'effect:loseGame', 'cost:mana'],
  lower(clause) {
    const costs = arg(clause, 'cost');
    if (costs?.kind !== 'costList') return failure(clause);
    const cost: Cost[] = [];
    for (const item of costs.costs) {
      const lowered = lowerCost(item);
      if (!lowered.ok) return lowered;
      cost.push(lowered.value);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'upkeep', whose: 'you' },
          effect: {
            kind: 'unlessPays',
            player: { kind: 'you' },
            cost,
            effect: { kind: 'loseGame', player: { kind: 'you' } },
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const GRAND_LARCENY_C_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DELAYED_PAY_OR_LOSE,
  DELAYED_MANA_VALUE,
  DELAYED_MANA_COMBINATION,
];
