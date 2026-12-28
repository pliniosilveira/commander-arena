/**
 * Replacement rule for Deadpool, Trading Card: "As ~ enters, you may exchange his text box and another creature's." (CR 612.5, 614.12a). It is read as an `entersAsCopy` with
 * `exchangeText`: the permanent copies nothing, and it and the creature chosen exchange their rules text.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrNoun } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

/** `replacement.enters-exchange-text-box`: "As ~ enters, you may exchange his text box and another creature's." Not read: another kind of permanent, no "may". */
export const REPLACEMENT_ENTERS_EXCHANGE_TEXT_BOX = defineRule<IrAbility>({
  id: 'replacement.enters-exchange-text-box',
  family: 'replacement',
  leading: ['as'],
  cites: ['CR 612.5 (Text-Changing Effects)', 'CR 614.12a (Replacement Effects)'],
  examples: [
    "As ~ enters, you may exchange his text box and another creature's.",
    'As ~ enters, you may exchange its text box and another creature’s.',
  ],
  rejects: [
    "As ~ enters, you may exchange his text box and another creature's",
    "As ~ enters, exchange his text box and another creature's.",
    "As ~ enters, you may exchange his text box and target creature's.",
    "As ~ enters, you may exchange his text box and another artifact's.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-exchange-text-box';
    const r = sequence(
      literal('as ~ enters, you may exchange '),
      pattern(/(?:his|her|its) text box and another creature['’]s\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { types: ['creature'], raw: 'creature' },
      upTo: false,
      plural: false,
      other: true,
      span,
      rule: id,
    };
    const flag = { kind: 'flag' as const, value: true, span, rule: id };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: {
        what,
        duration: { kind: 'flag', value: false, span, rule: id },
        exchangeText: flag,
      },
      optional: true,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const EXCHANGE_TEXT_BOX_REPLACEMENT_RULES = [REPLACEMENT_ENTERS_EXCHANGE_TEXT_BOX].map(
  quietly,
);
