/**
 * Condition of Fleecemane Lion: "~ is monstrous" (CR 701.37b, 611.3a), read after "as long as" of a static ability and after the "if" of an intervening "if".
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

/**
 * `condition.this-monstrous`: "~ is monstrous" (CR 701.37b: a permanent that became monstrous has the monstrous designation, CR 701.37a). The permanent the ability is on. The engine's
 * `thisMonstrous`, read from the designation, which no layer changes. Not read: another permanent ("target creature is monstrous"), "~ isn't monstrous", "it is monstrous" (what "it"
 * is has no antecedent here), "~ becomes monstrous" (an event, not a state).
 */
export const CONDITION_THIS_MONSTROUS = defineRule<IrCondition>({
  id: 'condition.this-monstrous',
  family: 'condition',
  leading: ['~'],
  cites: ['CR 701.37b (Monstrosity)', 'CR 611.3a (Continuous Effects)'],
  examples: ['~ is monstrous'],
  rejects: [
    '~ is monstrous.',
    "~ isn't monstrous",
    '~ is not monstrous',
    '~ becomes monstrous',
    'it is monstrous',
    'target creature is monstrous',
    '~ is monstrous and',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`~ is monstrous${BOUNDARY}`, 'iu')))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'thisMonstrous' },
        span: { start: pos, end: r.pos },
        rule: 'condition.this-monstrous',
      },
      pos: r.pos,
    };
  },
});

export const THIS_MONSTROUS_CONDITION_RULES = [CONDITION_THIS_MONSTROUS];
