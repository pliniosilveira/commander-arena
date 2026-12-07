/**
 * The condition of a spell that reads its X for one value (Multiple Choice): "X is 2" (CR 107.3a, 608.2c), read after the "if" of a sentence of a spell. The lowering reads it
 * as the engine's X of at least that value and not of at least the next one, so the engine has no condition of its own for it.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `condition.x-exactly`: "X is 3" (a whole number of at least 1, no comparison word after it). Not read: "or more" and "or less" (other rules, or none), a word for the number, an
 * amount that is not X, zero, and the number followed by more words.
 */
export const CONDITION_X_EXACTLY = defineRule<IrCondition>({
  id: 'condition.x-exactly',
  family: 'condition',
  leading: ['x'],
  cites: ['CR 107.3a (Variables)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['X is 1', 'X is 3', 'x is 12'],
  rejects: [
    'X is 5 or more',
    'X is 5 or less',
    'X is three',
    'X is 0',
    'Y is 5',
    'X is 5.',
    'X is greater than 5',
    'X is 5 and you control a Forest',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/x is ([1-9]\d*)(?! or |[\p{L}\p{N}.]| and )/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'xExactly', value: Number(r.value[1]) },
        span: { start: pos, end: r.pos },
        rule: 'condition.x-exactly',
      },
      pos: r.pos,
    };
  },
});
