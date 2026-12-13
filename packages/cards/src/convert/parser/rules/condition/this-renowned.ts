/**
 * Condition of Honored Hierarch and Consul's Lieutenant: "~ is renowned" (CR 702.112b, 611.3a), read after "as long as" of a static ability and after the "if" of an intervening "if".
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

/**
 * `condition.this-renowned`: "~ is renowned" (CR 702.112b: a creature that became renowned has the renowned designation, CR 702.112a). The permanent the ability is on. The engine's
 * `thisRenowned`, read from the designation, which no layer changes. Not read: another permanent ("target creature is renowned"), "~ isn't renowned", "it is renowned" (what "it" is has
 * no antecedent here), "~ becomes renowned" (an event, not a state).
 */
export const CONDITION_THIS_RENOWNED = defineRule<IrCondition>({
  id: 'condition.this-renowned',
  family: 'condition',
  leading: ['~'],
  cites: ['CR 702.112b (Renown)', 'CR 611.3a (Continuous Effects)'],
  examples: ['~ is renowned'],
  rejects: [
    '~ is renowned.',
    "~ isn't renowned",
    '~ is not renowned',
    '~ becomes renowned',
    'it is renowned',
    'target creature is renowned',
    '~ is renowned and',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`~ is renowned${BOUNDARY}`, 'iu')))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'thisRenowned' },
        span: { start: pos, end: r.pos },
        rule: 'condition.this-renowned',
      },
      pos: r.pos,
    };
  },
});

export const THIS_RENOWNED_CONDITION_RULES = [CONDITION_THIS_RENOWNED];
