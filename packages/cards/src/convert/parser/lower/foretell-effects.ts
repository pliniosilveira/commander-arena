/**
 * Lowering of Ethereal Valkyrie's instruction: "exile a card from your hand face down. It becomes foretold. Its foretell cost is its mana cost reduced by {2}." (CR 702.143d, 116.2h).
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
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

export const FORETELL_EFFECT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_FROM_HAND_FORETOLD,
];
