/**
 * Replacement rule of the Emet-Selch deck (issue 1101): "If a card or token would be put into your graveyard from anywhere, exile it instead." (Hades, Sorcerer of Eld; CR 614.1a, 400.3,
 * 111.1: a replacement effect of the permanent for every card and token of its controller that would go to that player's graveyard).
 */
import { pattern } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { replacement } from './shared';

/**
 * `replacement.exile-instead-of-your-graveyard`: "If a card or token would be put into your graveyard from anywhere, exile it instead." (CR 614.1a, 400.3, 111.1, 614.12), or "a graveyard"
 * (Rest in Peace): the engine's `exileInsteadOfYourGraveyard`, with `everyGraveyard` for the latter. Not read: "a card" alone (tokens left out), "an opponent's graveyard", a zone other than anywhere, a counter, a missing end.
 */
export const REPLACEMENT_EXILE_INSTEAD_OF_YOUR_GRAVEYARD = defineRule<IrAbility>({
  id: 'replacement.exile-instead-of-your-graveyard',
  family: 'replacement',
  leading: ['if'],
  cites: ['CR 614.1a (Replacement Effects)', 'CR 400.3 (General)', 'CR 111.1 (Tokens)'],
  examples: [
    'If a card or token would be put into your graveyard from anywhere, exile it instead.',
    'If a card or token would be put into a graveyard from anywhere, exile it instead.',
  ],
  rejects: [
    'If a card or token would be put into your graveyard from anywhere, exile it instead',
    'If a card would be put into your graveyard from anywhere, exile it instead.',
    "If a card or token would be put into an opponent's graveyard from anywhere, exile it instead.",
    'If a card or token would be put into your graveyard from the battlefield, exile it instead.',
    'If a card or token would be put into your graveyard from anywhere, exile it instead with a void counter on it.',
    'If a card or token would be put into your graveyard from anywhere, exile it instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.exile-instead-of-your-graveyard';
    const r = spanned(
      pattern(
        /if a card or token would be put into (your|a) graveyard from anywhere, exile it instead\./iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const event: IrClause = {
      kind: 'clause',
      verb: 'wouldExileInsteadOfYourGraveyard',
      args:
        r.value.value[1]?.toLowerCase() === 'a'
          ? { everyGraveyard: { kind: 'flag', value: true, span, rule: id } }
          : {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const YOUR_GRAVEYARD_EXILE_REPLACEMENT_RULES = [
  REPLACEMENT_EXILE_INSTEAD_OF_YOUR_GRAVEYARD,
].map(quietly);
