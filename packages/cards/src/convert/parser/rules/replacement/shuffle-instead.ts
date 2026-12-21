/**
 * `replacement.shuffle-into-library-instead-of-own-graveyard`: "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead."
 * (Blightsteel Colossus; CR 614.1a, 614.6, 701.20a, 701.24, 400.3): the replacement effect of the object itself, for the card going to a graveyard from any zone: its controller
 * reveals it and it is put into its owner's library, which is shuffled. The engine's `shuffleIntoLibraryInsteadOfGraveyard`. Not read: another object ("a creature", "a card"), a
 * zone other than anywhere, no reveal, another place in the library, another result than the shuffle, a missing end.
 */
import { pattern } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { replacement } from './shared';

export const REPLACEMENT_SHUFFLE_INTO_LIBRARY_INSTEAD_OF_OWN_GRAVEYARD = defineRule<IrAbility>({
  id: 'replacement.shuffle-into-library-instead-of-own-graveyard',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 614.6 (Replacement Effects)',
    'CR 701.20a (Reveal)',
    'CR 701.24a (Shuffle)',
  ],
  examples: [
    "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead.",
    'If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner’s library instead.',
  ],
  rejects: [
    "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead",
    "If ~ would be put into a graveyard from anywhere, shuffle it into its owner's library instead.",
    "If ~ would be put into a graveyard from the battlefield, reveal ~ and shuffle it into its owner's library instead.",
    "If ~ would be put into a graveyard from anywhere, reveal ~ and put it on top of its owner's library instead.",
    'If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into your library instead.',
    "If a creature would be put into a graveyard from anywhere, reveal it and shuffle it into its owner's library instead.",
    "If ~ would be put into your graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead.",
    "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead and draw a card.",
    "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.shuffle-into-library-instead-of-own-graveyard';
    const r = spanned(
      pattern(
        /if ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner['’]s library instead\./iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const event: IrClause = {
      kind: 'clause',
      verb: 'wouldShuffleSelfIntoLibraryInsteadOfGraveyard',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const SHUFFLE_INSTEAD_REPLACEMENT_RULES = [
  REPLACEMENT_SHUFFLE_INTO_LIBRARY_INSTEAD_OF_OWN_GRAVEYARD,
].map(quietly);
