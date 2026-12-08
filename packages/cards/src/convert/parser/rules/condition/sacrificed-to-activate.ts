/**
 * Condition of Ashnod the Uncaring: "if one or more permanents were sacrificed to activate it" (CR 602.2b, 118.3, 701.21a, 603.4), the intervening "if" of "Whenever you activate an ability of an
 * artifact or creature that isn't a mana ability". It is about the activation itself (the sacrifice paid as a cost of the ability), so the lowering of the trigger turns it into a part of the
 * engine's `activatesAbility` event (`sacrificedAsCost`), read once as the ability is activated.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';

const ID = 'condition.sacrificed-to-activate';

/**
 * `condition.sacrificed-to-activate`: "one or more permanents were sacrificed to activate it". Only the whole phrase. Not read: another noun ("creatures"), "a permanent was sacrificed",
 * "to cast it", "to activate that ability", a join with another condition.
 */
export const CONDITION_SACRIFICED_TO_ACTIVATE = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['one'],
  cites: [
    'CR 602.2b (Activating Activated Abilities)',
    'CR 118.3 (Costs)',
    'CR 701.21a (Sacrifice)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: ['one or more permanents were sacrificed to activate it'],
  rejects: [
    'one or more creatures were sacrificed to activate it',
    'a permanent was sacrificed to activate it',
    'one or more permanents were sacrificed to cast it',
    'one or more permanents were sacrificed to activate that ability',
    'one or more permanents were sacrificed to activate it and',
    'one or more permanents were sacrificed this turn',
    'one or more permanents were sacrificed',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /one or more permanents were sacrificed to activate it(?![\p{L}\p{N}'’])(?! (?:and|or)\b)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'sacrificedToActivate' },
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const SACRIFICED_TO_ACTIVATE_CONDITION_RULES = [CONDITION_SACRIFICED_TO_ACTIVATE];
