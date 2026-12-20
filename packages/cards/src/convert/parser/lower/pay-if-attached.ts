/**
 * Lowering of Springheart Nantuko's landfall instruction (`effect.may-pay-if-attached-copy-else-token`). Same contract as effects.ts: each declares the engine features it needs and is
 * checked before it runs.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerCost } from './costs';
import type { LowerContext, Lowering, LowerResult } from './types';

/**
 * "You may pay {1}{G} if this permanent is attached to a creature you control. If you do, create a token that's a copy of that creature. If you didn't create a token this way, create a
 * 1/1 green Insect creature token." (CR 118.3, 608.2c, 707.2, 303.4b): the engine's `conditional` on the permanent it is attached to (`attached`) being a creature its controller
 * controls; then a `mayPay` whose effect is a token copy of `attached` and whose `otherwise` is the other token; else only the other token (no offer is made, the rulings).
 */
export function payIfAttachedLowering(
  lowerToken: (clause: IrClause, ctx: LowerContext) => LowerResult<Effects>,
): Lowering<IrClause, Effects> {
  return {
    head: 'mayPayIfAttachedCopyElseToken',
    id: 'lower.may-pay-if-attached-copy-else-token',
    needs: [
      'effect:conditional',
      'effect:mayPay',
      'effect:createToken',
      'condition:objectMatches',
      'cost:mana',
      'selector:mayPayOtherwise',
    ],
    lower(clause, ctx) {
      const costs = arg(clause, 'cost');
      const token = arg(clause, 'token');
      // "You may" is what makes it an offer: `lowerLoneMay` (sentences.ts) says so with `offered`.
      const offered = arg(clause, 'offered');
      if (
        offered?.kind !== 'flag' ||
        !offered.value ||
        costs?.kind !== 'costList' ||
        token?.kind !== 'token'
      ) {
        return failure(clause);
      }
      const [only, ...more] = costs.costs;
      if (only === undefined || more.length > 0) return failure(clause);
      const cost = lowerCost(only, { hybrid: true });
      if (!cost.ok) return cost;
      const made = lowerToken({ ...clause, verb: 'createToken', args: { token } }, ctx);
      if (!made.ok) return made;
      const [other, ...rest] = made.value;
      if (other === undefined || rest.length > 0) return failure(clause);
      const copy: Effect = {
        kind: 'createToken',
        token: { kind: 'copyOf', object: { kind: 'attached' } },
        count: 1,
      };
      const effect: Effect = {
        kind: 'conditional',
        condition: {
          kind: 'objectMatches',
          of: { kind: 'attached' },
          filter: { types: ['creature'], controller: 'you' },
        },
        effect: { kind: 'mayPay', cost: [cost.value], effect: copy, otherwise: other },
        else: other,
      };
      return { ok: true, value: [effect], rule: clause.rule };
    },
  };
}
