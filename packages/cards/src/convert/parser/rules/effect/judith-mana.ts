/**
 * Effect rules of the mana group of the Judith deck (issue 948).
 *
 * - `effect.colored-spells-you-cast-this-turn-cost-less`: "Spells you cast this turn that are black and/or red cost {X} less to cast, where X is the amount of life you lost this turn."
 *   (Rowan, Scion of War, CR 601.2f, 118.7a, 611.2a, 514.2). The engine's `playerSpellsCostLess` for the controller until end of turn, with the amount read once as the effect resolves.
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrAmount, IrTypeList } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';
const COLOR = '(?:white|blue|black|red|green)';

/**
 * `effect.colored-spells-you-cast-this-turn-cost-less`: "Spells you cast this turn that are black and/or red cost {X} less to cast, where X is the amount of life you lost this turn"
 * (CR 601.2f, 118.7a, 611.2a, 514.2; Rowan, Scion of War). Every spell of the controller that has at least one of the colors listed costs that much generic mana less for the rest of the
 * turn, the amount worked out once as the effect resolves (the engine's `playerSpellsCostLess` with an amount). Not read: another player than "you", "the next", a duration other than
 * "this turn", a fixed or colored reduction, "more", a color named twice, a list that mixes "and/or" and "or", "to cast" left out, no ", where X is" amount, an instruction after it.
 */
export const EFFECT_COLORED_SPELLS_YOU_CAST_THIS_TURN_COST_LESS = defineRule<Clauses>({
  id: 'effect.colored-spells-you-cast-this-turn-cost-less',
  family: 'effect',
  leading: ['spells'],
  cites: [
    'CR 601.2f (Casting Spells)',
    'CR 118.7a (Costs)',
    'CR 611.2a (Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'Spells you cast this turn that are black and/or red cost {X} less to cast, where X is the amount of life you lost this turn',
    'spells you cast this turn that are black and/or red cost {X} less to cast, where X is the amount of life you lost this turn',
    'Spells you cast this turn that are red cost {X} less to cast, where X is the amount of life you lost this turn',
    'Spells you cast this turn that are white, blue, and/or green cost {X} less to cast, where X is the amount of life you lost this turn',
  ],
  rejects: [
    'Spells you cast this turn cost {X} less to cast, where X is the amount of life you lost this turn',
    'Spells you cast this turn that are black and/or black cost {X} less to cast, where X is the amount of life you lost this turn',
    'Spells you cast this turn that are black and/or red cost {1} less to cast',
    'Spells you cast this turn that are black and/or red cost {X} more to cast, where X is the amount of life you lost this turn',
    'Spells you cast this turn that are black and/or red cost {X} less, where X is the amount of life you lost this turn',
    'Spells you cast this turn that are black and/or red cost {X} less to cast',
    'Spells your opponents cast this turn that are black and/or red cost {X} less to cast, where X is the amount of life you lost this turn',
    'Spells you cast that are black and/or red cost {X} less to cast, where X is the amount of life you lost this turn',
    'Spells you cast this turn that are black or red and/or green cost {X} less to cast, where X is the amount of life you lost this turn',
    'Spells you cast this turn that are black and/or red cost {X} less to cast, where X is the amount of life you lost this turn and draw a card',
    'Spells you cast this turn that are black and/or red cost {X} less to cast, where X is the number of cards in your hand and draw a card',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.colored-spells-you-cast-this-turn-cost-less';
    const head = sequence(
      pattern(/spells you cast this turn that are /iu),
      spanned(
        pattern(
          new RegExp(
            `(${COLOR}(?:(?:, ${COLOR})*,? and/or ${COLOR}|(?:, ${COLOR})*,? or ${COLOR})?)${BOUNDARY}`,
            'iu',
          ),
        ),
      ),
      pattern(/ cost \{X\} less to cast, /iu),
      family<IrAmount>('amount', { only: ['amount.where-x'] }),
    )(ctx, pos);
    if (!head.ok) return head;
    const [, listed, , amount] = head.value;
    const colors = (listed.value[1] ?? '').toLowerCase().match(new RegExp(COLOR, 'gu')) ?? [];
    if (colors.length === 0 || new Set(colors).size !== colors.length) return fail(ctx, pos);
    // The sentence ends here: a further instruction ("and draw a card") belongs to another rule.
    if (/^\s*(?:and|then)\b/iu.test(ctx.text.slice(head.pos))) return fail(ctx, pos);
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: [],
      colors,
      span: listed.span,
      rule,
    };
    const clause = makeClause(
      rule,
      'coloredSpellsYouCastCostLessThisTurn',
      { spells: typeList, amount },
      { start: pos, end: head.pos },
    );
    return { ok: true, value: [clause], pos: head.pos };
  },
});

export const JUDITH_MANA_EFFECT_RULES = [EFFECT_COLORED_SPELLS_YOU_CAST_THIS_TURN_COST_LESS];
