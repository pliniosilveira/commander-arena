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

/** Features the lowerings of this file can name, for the dimension test. */
export const NATURE_BEAST_NEEDS: readonly FeatureRef[] = ['effect:dealDamage', 'selector:target'];

export const NATURE_BEAST_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [DEAL_DAMAGE_EVENLY];
