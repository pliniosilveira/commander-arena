/**
 * The condition of the Traps of the Arcane Maelstrom deck (group 5): "an opponent had two or more creatures enter the battlefield under their control this turn" (Whiplash Trap; CR
 * 400.7, 110.2, 102.2, 118.9, 601.2b), read after the "if" of the alternative cost of a spell.
 */
import { fail, pattern, satisfy, sequence } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { quantity } from '../amount/index';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { kindOf } from './dragons';

/**
 * `condition.opponent-had-entered`: "an opponent had two or more creatures enter the battlefield under their control this turn". ONE opponent alone had that many permanents of the kind enter
 * under their control this turn, counting those that have left since (CR 400.7, 110.2); the entries of several opponents are not added together (CR 102.2: in a multiplayer game every other
 * player is an opponent). The engine's `enteredThisTurn` with `opponent` and `perOpponent`. A count of two or more and the kinds the turn log tells apart (card types, "non" types, subtypes,
 * tokens). Not read: a count of one ("an opponent had a creature enter ..."), "each opponent", "your opponents", "you had", "entered" for "enter", a place other than the battlefield, "this
 * combat", a quality of the creatures the turn log does not keep ("red creatures").
 */
export const CONDITION_OPPONENT_HAD_ENTERED = defineRule<IrCondition>({
  id: 'condition.opponent-had-entered',
  family: 'condition',
  leading: ['an'],
  cites: [
    'CR 400.7 (General)',
    'CR 110.2 (Permanent Characteristics)',
    'CR 102.2 (Players)',
    'CR 601.2b (Casting Spells)',
  ],
  examples: [
    'an opponent had two or more creatures enter the battlefield under their control this turn',
    'an opponent had three or more creatures enter the battlefield under their control this turn',
    'an opponent had two or more nonland permanents enter the battlefield under their control this turn',
    'an opponent had two or more creature tokens enter the battlefield under their control this turn',
  ],
  rejects: [
    'an opponent had two or more creatures enter the battlefield under their control this turn.',
    'an opponent had two or more creatures enter the battlefield under their control',
    'an opponent had two or more creatures enter the battlefield this turn',
    'an opponent had two or more creatures enter under their control this turn',
    'an opponent had two or more creatures entered the battlefield under their control this turn',
    'an opponent had a creature enter the battlefield under their control this turn',
    'an opponent had one or more creatures enter the battlefield under their control this turn',
    'an opponent had two creatures enter the battlefield under their control this turn',
    'an opponent had two or more creature enter the battlefield under their control this turn',
    'each opponent had two or more creatures enter the battlefield under their control this turn',
    'you had two or more creatures enter the battlefield under your control this turn',
    'an opponent had two or more red creatures enter the battlefield under their control this turn',
    'an opponent had two or more creatures enter the battlefield under your control this turn',
    'an opponent had two or more creatures enter the battlefield under their control this combat',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/an opponent had /iu),
      spanned(satisfy(quantity, (n) => n >= 2)),
      pattern(/ or more /iu),
      kindOf(true),
      pattern(new RegExp(` enter the battlefield under their control this turn${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count, , filter] = r.value;
    // What the engine reads of a permanent that entered: its card types, the types it is not, its subtypes and whether it is a token. Nothing else.
    if (
      Object.keys(filter).some(
        (key) => !['types', 'notTypes', 'subtypes', 'token', 'raw'].includes(key),
      )
    ) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'enteredThisTurn',
          count: count.value,
          ...(filter.types === undefined ? {} : { types: filter.types }),
          ...(filter.notTypes === undefined ? {} : { notTypes: filter.notTypes }),
          ...(filter.subtypes === undefined ? {} : { subtypes: filter.subtypes }),
          ...(filter.token === undefined ? {} : { token: filter.token }),
          opponent: true,
          perOpponent: true,
        },
        span: { start: pos, end: r.pos },
        rule: 'condition.opponent-had-entered',
      },
      pos: r.pos,
    };
  },
});

export const OPPONENT_ENTERED_CONDITION_RULES = [CONDITION_OPPONENT_HAD_ENTERED].map(quietly);
