/**
 * The reduction by the two chosen colors (Seal of the Guildpact): "Each spell you cast costs {1} less to cast for each of the chosen colors it is." The colors are the ones the permanent's
 * controller chose as it entered (`replacement.as-enters-choose`, CR 607.2d).
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { statement } from './cost';

const RULE = 'static.chosen-color-cost-reduction';

/**
 * `static.chosen-color-cost-reduction`: a spell of both chosen colors costs twice the amount less, a spell of one of them once, any other spell the full cost (CR 105.2, 601.2f); only the
 * generic mana (CR 118.7a). Not read: the spells of another player, "spells you cast cost" for all of them together, one chosen color, colored mana.
 */
export const STATIC_CHOSEN_COLOR_COST_REDUCTION = defineRule<IrStatic>({
  id: RULE,
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 105.2 (Colors)',
    'CR 118.7a (Costs)',
    'CR 601.2f (Casting Spells)',
    'CR 607.2d (Linked Abilities)',
  ],
  examples: ['Each spell you cast costs {1} less to cast for each of the chosen colors it is.'],
  rejects: [
    'Each spell you cast costs {1} less to cast for each of the chosen colors it is',
    'Each spell you cast costs {1} less to cast for each of its colors.',
    'Each spell you cast costs {1} less to cast for each chosen color.',
    'Each spell costs {1} less to cast for each of the chosen colors it is.',
    'Each spell your opponents cast costs {1} less to cast for each of the chosen colors it is.',
    'Each spell you cast costs {W} less to cast for each of the chosen colors it is.',
    'Each spell you cast costs {1} more to cast for each of the chosen colors it is.',
    'Each creature spell you cast costs {1} less to cast for each of the chosen colors it is.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(pattern(/each spell/iu)),
      literal(' you cast costs '),
      spanned(pattern(/\{([1-9]\d*)\}/u)),
      literal(' less to cast for each of the chosen colors it is.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [spells, , generic] = r.value;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { raw: 'spell', controller: 'you' },
      upTo: false,
      plural: true,
      other: false,
      span: spells.span,
      rule: RULE,
    };
    const effect = {
      kind: 'costReduction' as const,
      amount: { kind: 'number' as const, value: Number(generic.value[1]), span: generic.span },
      perChosenColor: true as const,
    };
    return { ok: true, value: statement(RULE, subject, effect, pos, r.pos), pos: r.pos };
  },
});

export const CHOSEN_COLOR_COST_STATIC_RULES = [STATIC_CHOSEN_COLOR_COST_REDUCTION];
