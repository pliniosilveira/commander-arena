/**
 * Lowerings of the Nature of the Beast deck (issue 240).
 */

import type { IrClause } from '../ir/types';
import { amountArg, type Effects, failure, operand } from './clauses';
import type { FeatureRef } from './features';
import { recipientOf } from './nouns';
import type { Lowering } from './types';

/**
 * "~ deals X damage divided evenly, rounded down, among any number of targets" (Fireball; CR 608.2b, 107.1a): the slot of any number of any targets and the engine's `dealDamage` to it
 * with `dividedEvenly`.
 */
const DEAL_DAMAGE_EVENLY: Lowering<IrClause, Effects> = {
  head: 'dealDamageEvenly',
  id: 'lower.deal-damage-evenly',
  needs: ['effect:dealDamage', 'selector:target'],
  lower(clause, ctx) {
    const to = operand(clause, 'to');
    if (to?.kind !== 'noun' || to.det !== 'target' || to.anyNumber !== true) return failure(clause);
    const amount = amountArg(clause, 'amount', ctx);
    if (!amount.ok) return amount;
    const recipient = recipientOf(to, ctx);
    if (!recipient.ok) return recipient;
    if (recipient.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'dealDamage', amount: amount.value, to: recipient.value, dividedEvenly: true },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Each player reveals the top card of their library. ~ enters with X +1/+1 counters on it, where X is the total mana value of all cards revealed this way." (Naya Soulbeast; CR 701.20a,
 * 614.1c): the engine's `revealTopCard` of every player, then `spellEntersWithCounters` on the spell the cast trigger is about, of the total mana value of the cards revealed (`moved`).
 */
const REVEAL_TOP_ENTERS_WITH_TOTAL_MANA_VALUE: Lowering<IrClause, Effects> = {
  head: 'revealTopEntersWithTotalManaValue',
  id: 'lower.reveal-top-enters-with-total-mana-value',
  needs: ['effect:revealTopCard', 'effect:spellEntersWithCounters'],
  lower(clause) {
    return {
      ok: true,
      value: [
        { kind: 'revealTopCard', player: { kind: 'eachPlayer' } },
        {
          kind: 'spellEntersWithCounters',
          counter: '+1/+1',
          count: { kind: 'manaValueOf', of: { kind: 'moved' }, total: true },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "For each land destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield. Then each player who searched their library this way
 * shuffles." (From the Ashes; CR 701.23, 608.2c): the engine's `search` of every player with `perDestroyedLand`, after the `destroy` of the sentence before it.
 */
const EACH_DESTROYED_LAND_CONTROLLER_SEARCHES: Lowering<IrClause, Effects> = {
  head: 'eachDestroyedLandControllerSearches',
  id: 'lower.each-destroyed-land-controller-searches',
  needs: ['effect:search'],
  lower(clause, ctx) {
    // Only after an instruction that destroyed the lands it counts.
    if (ctx.lastEffectKind !== 'destroy') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'search',
          player: { kind: 'eachPlayer' },
          optional: true,
          filter: { types: ['land'], supertypes: ['basic'] },
          max: 1,
          perDestroyedLand: true,
          destinations: [{ zone: 'battlefield', count: 'rest' }],
          reveal: false,
          shuffle: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/** Features the lowerings of this file can name, for the dimension test. */
export const NATURE_BEAST_NEEDS: readonly FeatureRef[] = [
  'effect:dealDamage',
  'selector:target',
  'effect:revealTopCard',
  'effect:spellEntersWithCounters',
  'effect:search',
];

export const NATURE_BEAST_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DEAL_DAMAGE_EVENLY,
  REVEAL_TOP_ENTERS_WITH_TOTAL_MANA_VALUE,
  EACH_DESTROYED_LAND_CONTROLLER_SEARCHES,
];
