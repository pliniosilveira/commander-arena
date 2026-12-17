/**
 * The "unless" of a permanent cast without mana of a color (Patagia Viper, Plaxmanta): "sacrifice it unless {U} was spent to cast it" (CR 601.2h, 400.7d). The sentence rules attach it
 * to the one clause it follows (`IrClause.condition`); the clause applies when no mana of that color was spent on the spell the permanent came from, so the node is `not` of the test.
 * The lowering of a triggered ability moves it to the ability's intervening "if" (CR 603.4), as it does "unless it escaped": what was spent never changes, so checking it as the
 * event happens and again on resolution is the same as checking it once. A permanent that was not cast spent no mana and is sacrificed (the cards' rulings).
 */
import { fail, pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';

const ID = 'condition.unless-mana-color-spent';
const COLOR_OF: Readonly<Record<string, 'W' | 'U' | 'B' | 'R' | 'G'>> = {
  w: 'W',
  u: 'U',
  b: 'B',
  r: 'R',
  g: 'G',
};

/**
 * `condition.unless-mana-color-spent`: "unless {U} was spent to cast it", one colored mana symbol of the five. Only the pronoun "it" is read (the real wording); "this spell", "~",
 * a hybrid or generic symbol and two symbols are not, so the condition is never a guess about which object or which mana.
 */
export const CONDITION_UNLESS_MANA_COLOR_SPENT = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['unless'],
  cites: [
    'CR 601.2h (Casting Spells)',
    'CR 400.7d (General)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: [
    'unless {U} was spent to cast it',
    'unless {G} was spent to cast it',
    'unless {W} was spent to cast it',
  ],
  rejects: [
    'unless {U} was spent to cast this spell',
    'unless {U} was spent to cast ~',
    'unless {2} was spent to cast it',
    'unless {C} was spent to cast it',
    'unless {U/G} was spent to cast it',
    'unless {U}{U} was spent to cast it',
    'unless {U} was spent to cast its',
    'if {U} was spent to cast it',
    'unless {U} was spent',
  ],
  parse: (ctx, pos) => {
    const r = pattern(new RegExp(`unless \\{([WUBRG])\\} was spent to cast it${BOUNDARY}`, 'iu'))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const color = COLOR_OF[r.value[1]?.toLowerCase() ?? ''];
    if (color === undefined) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const spent: IrCondition = {
      kind: 'condition',
      test: { kind: 'manaColorSpent', color },
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: { kind: 'condition', test: { kind: 'not', term: spent }, span, rule: ID },
      pos: r.pos,
    };
  },
});
