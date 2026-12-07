/**
 * `noun.library-card-mana-value-below-power`: "a legendary permanent card with mana value less than ~'s power" as what a search looks for (Sisay, Weatherlight Captain, CR 701.23, 202.3,
 * 208.1): one card of the library phrase whose mana value is less than the power of the permanent with the ability, read as the search is carried out. Its own rule, read only where the
 * search asks for it by id (`effect.search`), so the plain library noun is unchanged. The lowering reads the flag as the engine's `manaValueBelow` of the power of `this`.
 */
import { map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { libraryPhrase } from './library';
import { BOUNDARY } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

export const NOUN_LIBRARY_CARD_MANA_VALUE_BELOW_POWER = defineRule<IrNoun>({
  id: 'noun.library-card-mana-value-below-power',
  family: 'noun',
  leading: ['a', 'an'],
  cites: ['CR 701.23a (Search)', 'CR 202.3 (Mana Value)', 'CR 208.1 (Power and Toughness)'],
  examples: [
    "a legendary permanent card with mana value less than ~'s power",
    "a creature card with mana value less than ~'s power",
    "a card with mana value less than ~'s power",
  ],
  rejects: [
    "a creature card with mana value less than the creature's power",
    "a creature card with mana value less than or equal to ~'s power",
    "a creature card with mana value less than ~'s toughness",
    "a creature card with mana value less than ~'s",
    "creature cards with mana value less than ~'s power",
    "up to two creature cards with mana value less than ~'s power",
    "a creature card with mana value more than ~'s power",
    'a creature card',
    "a basic land with mana value less than ~'s power",
  ],
  parse: node<Bare, IrNoun>(
    'noun.library-card-mana-value-below-power',
    map(
      sequence(
        pattern(/an? /iu),
        libraryPhrase(false),
        pattern(new RegExp(` with mana value less than ~['’]s power${BOUNDARY}`, 'u')),
      ),
      ([, filter]): Bare => ({
        kind: 'noun',
        det: 'a',
        filter: { ...filter, manaValueBelowSourcePower: true },
        upTo: false,
        plural: false,
        other: false,
      }),
    ),
    (b) => b,
  ),
});
