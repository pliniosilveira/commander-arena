/**
 * Replacement rule of the Emet-Selch deck (issue 1101): "If an opponent would mill one or more cards, they mill that many cards plus four instead." (The Water Crystal; CR 701.17a,
 * 614.1a: a replacement effect of the permanent that makes every mill of an opponent of its controller larger).
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, quietly, spanned } from '../registry';
import { replacement } from './shared';

/**
 * `replacement.mill-plus`: "If an opponent would mill one or more cards, they mill that many cards plus four instead." (CR 701.17a, 614.1a, 614.5: each applies once to one mill), or
 * "they mill twice that many cards instead." (Bruvac the Grandiloquent). The number is one or more. Not read: "you" or "a player", "plus X", a missing "instead", more after the sentence.
 */
export const REPLACEMENT_MILL_PLUS = defineRule<IrAbility>({
  id: 'replacement.mill-plus',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 701.17a (Mill)',
    'CR 614.1a (Replacement Effects)',
    'CR 614.5 (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If an opponent would mill one or more cards, they mill that many cards plus four instead.',
    'If an opponent would mill one or more cards, they mill that many cards plus one instead.',
    'If an opponent would mill one or more cards, they mill twice that many cards instead.',
  ],
  rejects: [
    'If an opponent would mill one or more cards, they mill that many cards plus four instead',
    'If an opponent would mill one or more cards, they mill that many cards plus four.',
    'If an opponent would mill one or more cards, they mill that many cards plus X instead.',
    'If an opponent would mill one or more cards, they mill that many cards plus zero instead.',
    'If an opponent would mill one or more cards, they mill three times that many cards instead.',
    'If you would mill one or more cards, you mill that many cards plus four instead.',
    'If a player would mill one or more cards, they mill that many cards plus four instead.',
    'If an opponent would mill one or more cards, they mill that many cards plus four instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.mill-plus';
    const twice = spanned(
      pattern(
        /if an opponent would mill one or more cards, they mill twice that many cards instead\./iu,
      ),
    )(ctx, pos);
    if (twice.ok) {
      const doubled: IrClause = {
        kind: 'clause',
        verb: 'millPlus',
        args: { twice: { kind: 'flag', value: true, span: twice.value.span, rule: id } },
        optional: false,
        span: twice.value.span,
        rule: id,
      };
      return { ok: true, value: replacement(id, twice.value.span, doubled), pos: twice.pos };
    }
    const r = sequence(
      literal('if an opponent would mill one or more cards, they mill that many cards plus '),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(/ instead\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, amount] = r.value;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'millPlus',
      args: { amount: { kind: 'number', value: amount.value, span: amount.span } },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const MILL_PLUS_REPLACEMENT_RULES = [REPLACEMENT_MILL_PLUS].map(quietly);
