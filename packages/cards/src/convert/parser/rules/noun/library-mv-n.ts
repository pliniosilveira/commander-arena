/**
 * `noun.library-card-mana-value-n`: "an artifact card with mana value 2" as what a search looks for (Tribute Mage, CR 701.23, 202.3): one card of the library phrase whose mana value is
 * exactly the number. Its own rule, read only where the search asks for it by id (`effect.search`), so the plain library noun is unchanged. The filter carries the number as `manaValue`.
 */
import { map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { libraryPhrase } from './library';
import { BOUNDARY } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

export const NOUN_LIBRARY_CARD_MANA_VALUE_N = defineRule<IrNoun>({
  id: 'noun.library-card-mana-value-n',
  family: 'noun',
  leading: ['a', 'an'],
  cites: ['CR 701.23a (Search)', 'CR 202.3 (Mana Value)'],
  examples: [
    'an artifact card with mana value 2',
    'a creature card with mana value 3',
    'a card with mana value 0',
  ],
  rejects: [
    'an artifact card with mana value 2 or less',
    'an artifact card with mana value 2 or greater',
    'an artifact card with mana value X',
    'artifact cards with mana value 2',
    'an artifact card',
    'a basic land with mana value 2',
  ],
  parse: node<Bare, IrNoun>(
    'noun.library-card-mana-value-n',
    map(
      sequence(
        pattern(/an? /iu),
        libraryPhrase(false),
        pattern(new RegExp(` with mana value (\\d+)(?! or )${BOUNDARY}`, 'u')),
      ),
      ([, filter, mv]): Bare => ({
        kind: 'noun',
        det: 'a',
        filter: { ...filter, manaValue: { cmp: 'equal', value: Number(mv[1]) } },
        upTo: false,
        plural: false,
        other: false,
      }),
    ),
    (b) => b,
  ),
});
