/**
 * Effect rule of Springheart Nantuko's landfall ability: "pay {1}{G} if this permanent is attached to a creature you control. If you do, create a token that's a copy of that
 * creature. If you didn't create a token this way, create a 1/1 green Insect creature token." (CR 118.3, 608.2c, 707.2, 303.4b).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrClause, IrCost, IrToken } from '../../ir/types';
import { defineRule, family } from '../registry';
import type { Clauses } from './operands';

const RULE = 'effect.may-pay-if-attached-copy-else-token';

/**
 * `effect.may-pay-if-attached-copy-else-token` (CR 118.3, 608.2c, 707.2, 303.4b): the three sentences after "you may" (which makes the clause optional) (kept together by `splitSentences`) as one instruction. The payment is offered only
 * while the permanent with the ability is attached to a creature its controller controls; paying makes a token that's a copy of that creature, and otherwise (not attached, declined, or
 * unable to pay; the rulings) the other token is made. The engine's `conditional` on the attached permanent, whose branch is a `mayPay` with `otherwise`. Not read: a cost that is not mana,
 * another permanent attached to, another player's creature, a copy of something else, a rider after the last token.
 */
export const EFFECT_MAY_PAY_IF_ATTACHED_COPY_ELSE_TOKEN = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['pay'],
  cites: [
    'CR 118.3 (Costs)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 707.2 (Copying Objects)',
    'CR 303.4b (Auras)',
  ],
  examples: [
    "pay {1}{G} if ~ is attached to a creature you control. If you do, create a token that's a copy of that creature. If you didn't create a token this way, create a 1/1 green Insect creature token",
  ],
  rejects: [
    "pay 2 life if ~ is attached to a creature you control. If you do, create a token that's a copy of that creature. If you didn't create a token this way, create a 1/1 green Insect creature token",
    "pay {1}{G} if ~ is attached to a creature. If you do, create a token that's a copy of that creature. If you didn't create a token this way, create a 1/1 green Insect creature token",
    "pay {1}{G} if ~ is attached to a creature you control. If you do, create a token that's a copy of ~. If you didn't create a token this way, create a 1/1 green Insect creature token",
    "pay {1}{G} if ~ is attached to a creature you control. If you do, create a token that's a copy of that creature. If you didn't create a token this way, create a 1/1 green Insect creature token and draw a card",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('pay '),
      family<IrCost>('cost', { only: ['cost.mana'] }),
      pattern(
        / if ~ is attached to a creature you control\. if you do, create a token that['’]s a copy of that creature\. if you didn['’]t create a token this way, create /iu,
      ),
      family<IrToken>('token', { only: ['token.predefined', 'token.custom'] }),
    )(ctx, pos);
    if (!r.ok) return r;
    if (/^(?:,| and\b| then\b)/iu.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const [, cost, , token] = r.value;
    const span = { start: pos, end: r.pos };
    const clause: IrClause = {
      kind: 'clause',
      verb: 'mayPayIfAttachedCopyElseToken',
      args: { cost: { kind: 'costList', costs: [cost], span: cost.span, rule: RULE }, token },
      optional: false,
      span,
      rule: RULE,
    };
    return { ok: true, value: [clause], pos: r.pos };
  },
});

export const PAY_IF_ATTACHED_EFFECT_RULES = [EFFECT_MAY_PAY_IF_ATTACHED_COPY_ELSE_TOKEN];
