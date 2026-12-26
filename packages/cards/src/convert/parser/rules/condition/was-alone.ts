/**
 * Condition of Thijarian Witness: "it was attacking or blocking alone" (CR 506.5, 603.10a, 603.4): the permanent the trigger is about was the only attacking or the only blocking
 * creature as it left the battlefield.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';

/** `condition.it-was-alone`: "it was attacking or blocking alone". Not read: "it was attacking alone", "it's attacking alone", "blocking or attacking", "that creature was". */
export const CONDITION_IT_WAS_ALONE = defineRule<IrCondition>({
  id: 'condition.it-was-alone',
  family: 'condition',
  leading: ['it'],
  cites: ['CR 506.5 (Combat Phase)', 'CR 603.10a (Handling Triggered Abilities)'],
  examples: ['it was attacking or blocking alone'],
  rejects: [
    'it was attacking alone',
    'it was blocking or attacking alone',
    "it's attacking or blocking alone",
    'it was attacking or blocking',
    'that creature was attacking or blocking alone',
    'it was not attacking or blocking alone',
  ],
  parse: (ctx, pos) => {
    const r = pattern(new RegExp(`it was attacking or blocking alone${BOUNDARY}`, 'iu'))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'wasAloneInCombat' },
        span: { start: pos, end: r.pos },
        rule: 'condition.it-was-alone',
      },
      pos: r.pos,
    };
  },
});

export const WAS_ALONE_CONDITION_RULES = [CONDITION_IT_WAS_ALONE];
