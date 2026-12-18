/**
 * Effect rule of Prismatic Strands (the Mystic Intellect deck): "Prevent all damage that sources of the color of your choice would deal this turn." (CR 608.2d, 615.1, 609.7a, 611.2c).
 */
import { literal, optional, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';
import { ALL_TO, DAMAGE_WORDS, scopeNode, thisTurn } from './prevent';

const ID = 'effect.prevent-all-by-chosen-color';

/**
 * `effect.prevent-all-by-chosen-color`: "Prevent all damage that sources of the color of your choice would deal this turn." (CR 608.2d: the color is chosen as the spell resolves; CR 615.1,
 * 609.7a: a shield for the damage of each source of that color; CR 611.2c: the colors of the source are read as each damage event would happen, so a source that is that color then is covered,
 * a spell on the stack as well as a permanent). Two clauses, the engine's `chooseColor` and a `preventDamage` whose sources are "of the chosen color". The recipients, when the text names
 * them, are those of `effect.prevent-all`. Not read: a number ("the next 3"), another duration, "colors", a source of the player's choice ("a source of your choice").
 */
export const EFFECT_PREVENT_ALL_BY_CHOSEN_COLOR = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['prevent'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 615.1 (Prevention Effects)',
    'CR 609.7a (Damage)',
    'CR 611.2c (Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'Prevent all damage that sources of the color of your choice would deal this turn',
    'prevent all combat damage that sources of the color of your choice would deal this turn',
    'prevent all damage that sources of the color of your choice would deal to you this turn',
  ],
  rejects: [
    'prevent all damage that sources of the color of your choice would deal',
    'prevent all damage that sources of the color of your choice would deal until end of turn',
    'prevent all damage that sources of the colors of your choice would deal this turn',
    'prevent the next 3 damage that sources of the color of your choice would deal this turn',
    'prevent all damage that a source of your choice would deal this turn',
    'prevent all damage that sources of the color of your choice would deal this turn instead',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(sequence(literal('prevent all '), DAMAGE_WORDS)),
      spanned(literal(' that sources of the color of your choice would deal')),
      optional(sequence(literal(' to '), ALL_TO), null),
      thisTurn(ID),
    )(ctx, pos);
    if (!r.ok) return r;
    const [head, sources, to, duration] = r.value;
    const group: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { chosen: 'color', raw: 'sources of the color of your choice' },
      upTo: false,
      plural: true,
      other: false,
      span: sources.span,
      rule: ID,
    };
    const span = { start: pos, end: r.pos };
    const choose = makeClause(ID, 'chooseColor', {}, sources.span);
    const shield = makeClause(
      ID,
      'preventDamage',
      {
        scope: scopeNode(ID, head.span, head.value[1], 'all'),
        ...(to === null ? {} : { to: to[1] }),
        byFilter: group,
      },
      span,
    );
    return {
      ok: true,
      value: [
        { ...choose, connector: 'and' },
        { ...shield, duration },
      ],
      pos: r.pos,
    };
  },
});

export const PREVENT_CHOSEN_COLOR_EFFECT_RULES = [EFFECT_PREVENT_ALL_BY_CHOSEN_COLOR];
