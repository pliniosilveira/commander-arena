/**
 * `condition.self-on-battlefield`: "~ is on the battlefield" (Frenetic Sliver; CR 400.7, 608.2c): the permanent the ability belongs to is still on the battlefield as the ability
 * resolves. The engine's `thisOnBattlefield`; the lowering reads it only as a leading condition of an effect (not an intervening "if" of a trigger, which "it's on the battlefield" covers).
 * Not read: another zone, a negation, more words.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';

export const CONDITION_SELF_ON_BATTLEFIELD = defineRule<IrCondition>({
  id: 'condition.self-on-battlefield',
  family: 'condition',
  leading: ['~', 'this'],
  cites: ['CR 400.7 (General)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['~ is on the battlefield'],
  rejects: [
    '~ is on the stack',
    '~ is in a graveyard',
    '~ is not on the battlefield',
    '~ is on the battlefield and untapped',
    "it's on the battlefield",
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/~ is on the battlefield(?![\p{L}\p{N}])(?!\s+(?:and|or)\b)/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'selfOnBattlefield' },
        span: r.value.span,
        rule: 'condition.self-on-battlefield',
      },
      pos: r.pos,
    };
  },
});

export const SELF_ON_BATTLEFIELD_CONDITION_RULES = [CONDITION_SELF_ON_BATTLEFIELD].map(quietly);
