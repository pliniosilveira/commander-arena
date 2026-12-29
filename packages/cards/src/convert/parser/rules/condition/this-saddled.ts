/**
 * Condition of the Mounts of Outlaws of Thunder Junction: "saddled" (CR 702.171b), read after the "while" of "Whenever ~ attacks while saddled".
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

/**
 * `condition.this-saddled`: "saddled" (CR 702.171b: a permanent that a Saddle ability made saddled has the saddled designation until the end of the turn). The permanent the ability is on;
 * the lowering reads it only of the creature itself. The engine's `thisSaddled`. Not read: "unsaddled", "saddled" with more words after it, "this creature is saddled" (a state said of
 * another sentence), "not saddled".
 */
export const CONDITION_THIS_SADDLED = defineRule<IrCondition>({
  id: 'condition.this-saddled',
  family: 'condition',
  leading: ['saddled'],
  cites: ['CR 702.171b (Saddle)'],
  examples: ['saddled'],
  rejects: ['saddled.', 'unsaddled', 'not saddled', 'saddled and', 'this creature is saddled'],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`saddled${BOUNDARY}`, 'iu')))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'thisSaddled' },
        span: { start: pos, end: r.pos },
        rule: 'condition.this-saddled',
      },
      pos: r.pos,
    };
  },
});

export const THIS_SADDLED_CONDITION_RULES = [CONDITION_THIS_SADDLED];
