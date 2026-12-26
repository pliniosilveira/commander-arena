/** Condition of Carpet of Flowers: "you haven't added mana with this ability this turn" (CR 603.4). */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';

/** `condition.not-added-mana-with-this`: "you haven't added mana with this ability this turn". Not read: "you have added", "with ~", "this game". */
export const CONDITION_NOT_ADDED_MANA_WITH_THIS = defineRule<IrCondition>({
  id: 'condition.not-added-mana-with-this',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    "you haven't added mana with this ability this turn",
    'you haven’t added mana with this ability this turn',
  ],
  rejects: [
    "you've added mana with this ability this turn",
    "you haven't added mana with ~ this turn",
    "you haven't added mana with this ability this game",
    "you haven't added mana this turn",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`you haven['’]t added mana with this ability this turn${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'notAddedManaWithThisAbility' },
        span: { start: pos, end: r.pos },
        rule: 'condition.not-added-mana-with-this',
      },
      pos: r.pos,
    };
  },
});

export const ADDED_MANA_CONDITION_RULES = [CONDITION_NOT_ADDED_MANA_WITH_THIS];
