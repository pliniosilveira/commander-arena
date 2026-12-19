/**
 * Lowering of Ethereal Valkyrie's instruction: "exile a card from your hand face down. It becomes foretold. Its foretell cost is its mana cost reduced by {2}." (CR 702.143d, 116.2h).
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

/**
 * The engine's `moveToZone` of a card the controller chooses from their hand into exile, then `becomeForetold` of the card that moved, its foretell cost the mana cost less `reduce`
 * generic mana (`costReduction`). The card is face down in exile as a foretold card always is (CR 702.143c).
 */
const EXILE_FROM_HAND_FORETOLD: Lowering<IrClause, Effects> = {
  head: 'exileFromHandForetold',
  id: 'lower.exile-from-hand-foretold',
  needs: ['effect:moveToZone', 'effect:becomeForetold'],
  lower(clause) {
    const reduce = clause.args.reduce;
    if (reduce?.kind !== 'number' || !Number.isInteger(reduce.value) || reduce.value < 1) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: { kind: 'choose', filter: { zone: 'hand', controller: 'you' } },
          to: 'exile',
        },
        { kind: 'becomeForetold', objects: { kind: 'moved' }, costReduction: reduce.value },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Whenever this creature deals damage, exile it face down. It becomes foretold." (The Foretold Soldier, CR 702.143d, 406.3, 400.7): the engine's `exile` of the permanent with the ability,
 * then `becomeForetold` of the card that moved, with no foretell cost given. Only for "it" or `~` naming the permanent itself, in an ability of a permanent that is still there as the effect
 * starts (not a trigger about it leaving): a permanent that left meanwhile is a new object and nothing is exiled (CR 400.7). A token that is exiled ceases to exist and becomes nothing.
 */
const EXILE_IT_FORETOLD: Lowering<IrClause, Effects> = {
  head: 'exileItForetold',
  id: 'lower.exile-it-foretold',
  needs: ['effect:exile', 'effect:becomeForetold', 'selector:this'],
  lower(clause, ctx) {
    const host = operand(clause, 'host');
    if (host?.kind !== 'noun' || ctx.owner !== 'ability' || ctx.selfGone) return failure(clause);
    const ref = objectRefOf(host, ctx);
    if (!ref.ok) return ref;
    if (ref.value.kind !== 'this') return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'exile', objects: { kind: 'this' } },
        { kind: 'becomeForetold', objects: { kind: 'moved' } },
      ],
      rule: clause.rule,
    };
  },
};

export const FORETELL_EFFECT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_FROM_HAND_FORETOLD,
  EXILE_IT_FORETOLD,
];
