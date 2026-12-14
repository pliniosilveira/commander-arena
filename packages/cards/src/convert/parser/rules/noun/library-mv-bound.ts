/**
 * `noun.library-card-mana-value-bound`: "a creature card with mana value 2 or less" and "... with mana value 6 or greater" as what a search looks for (Trinket Mage, Ranger-Captain of Eos;
 * CR 701.23a, 202.3): one card of the library phrase whose mana value is at most or at least the number. Its own rule, read only where the search asks for it by id (`effect.search`), so the
 * plain library noun is unchanged. The filter carries the bound as `manaValue` (`atMost` or `atLeast`).
 */
import { map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { libraryPhrase } from './library';
import { BOUNDARY } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

export const NOUN_LIBRARY_CARD_MANA_VALUE_BOUND = defineRule<IrNoun>({
  id: 'noun.library-card-mana-value-bound',
  family: 'noun',
  leading: ['a', 'an'],
  cites: ['CR 701.23a (Search)', 'CR 202.3 (Mana Value)'],
  examples: [
    'an artifact card with mana value 1 or less',
    'a creature card with mana value 6 or greater',
    'an instant or sorcery card with mana value 2 or less',
    'a card with mana value 4 or more',
  ],
  rejects: [
    'an artifact card with mana value 2',
    'an artifact card with mana value X or less',
    'an artifact card with mana value 2 or fewer',
    'an artifact card with mana value less than 2',
    'artifact cards with mana value 2 or less',
    'an artifact card',
    'a basic land with mana value 2 or less',
  ],
  parse: node<Bare, IrNoun>(
    'noun.library-card-mana-value-bound',
    map(
      sequence(
        pattern(/an? /iu),
        libraryPhrase(false),
        pattern(new RegExp(` with mana value (\\d+) or (less|greater|more)${BOUNDARY}`, 'u')),
      ),
      ([, filter, mv]): Bare => ({
        kind: 'noun',
        det: 'a',
        filter: {
          ...filter,
          manaValue: { cmp: mv[2] === 'less' ? 'atMost' : 'atLeast', value: Number(mv[1]) },
        },
        upTo: false,
        plural: false,
        other: false,
      }),
    ),
    (b) => b,
  ),
});
