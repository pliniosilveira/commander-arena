/**
 * Lowering of "Exile target creature if its power is less than or equal to the revealed card's power" (Titan's Presence; CR 208.1, 608.2c, 608.2h): the engine's `conditional` effect of
 * `powerAtMostAmount` on the target and the amount `revealedCard`, the power the card the additional cost revealed had as it was revealed.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { missingFeatures } from './features';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

const EXILE_IF_POWER_AT_MOST_REVEALED: Lowering<IrClause, Effects> = {
  head: 'exileIfPowerAtMostRevealedCard',
  id: 'lower.exile-if-power-at-most-revealed-card',
  needs: [
    'effect:exile',
    'effect:conditional',
    'condition:powerAtMostAmount',
    'amount:revealedCard',
  ],
  lower(clause, ctx) {
    const target = operand(clause, 'objects');
    if (target?.kind !== 'noun') return failure(clause);
    const selector = objectSelectorOf(target, ctx);
    if (!selector.ok) return selector;
    if (selector.value.kind !== 'target') return failure(clause);
    const blocked = missingFeatures(this.needs);
    if (blocked.length > 0) return failure(clause, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'conditional',
          condition: {
            kind: 'powerAtMostAmount',
            of: selector.value,
            amount: { kind: 'revealedCard', stat: 'power' },
          },
          effect: { kind: 'exile', objects: selector.value },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const REVEAL_COMPARE_LOWERINGS = [EXILE_IF_POWER_AT_MOST_REVEALED];
