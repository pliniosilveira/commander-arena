/**
 * `noun.library-card-mana-value-result`: "a creature card with mana value equal to the result" as what a reveal looks for (Bag of Tricks, CR 701.20, 202.3, 706.2): one card of the library
 * phrase whose mana value is exactly the result of the die the text rolled before. Its own rule, read only where the reveal asks for it by id (`effect.reveal-until`), so the plain
 * library noun is unchanged. The lowering reads the flag as the engine's `manaValueAtMost` of `dieResult` with `manaValueExact`.
 */
import { map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { libraryPhrase } from './library';
import { BOUNDARY } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

export const NOUN_LIBRARY_CARD_MANA_VALUE_RESULT = defineRule<IrNoun>({
  id: 'noun.library-card-mana-value-result',
  family: 'noun',
  leading: ['a', 'an'],
  cites: ['CR 701.20 (Reveal)', 'CR 202.3 (Mana Value)', 'CR 706.2 (Rolling a Die)'],
  examples: [
    'a creature card with mana value equal to the result',
    'a card with mana value equal to the result',
    'a land card with mana value equal to the result',
  ],
  rejects: [
    'a creature card with mana value equal to the results',
    'a creature card with mana value equal to the other result',
    'a creature card with mana value 3',
    'a creature card with mana value X',
    'creature cards with mana value equal to the result',
    'a creature card',
    'a basic land with mana value equal to the result',
  ],
  parse: node<Bare, IrNoun>(
    'noun.library-card-mana-value-result',
    map(
      sequence(
        pattern(/an? /iu),
        libraryPhrase(false),
        pattern(new RegExp(` with mana value equal to the result${BOUNDARY}`, 'u')),
      ),
      ([, filter]): Bare => ({
        kind: 'noun',
        det: 'a',
        filter: { ...filter, manaValueIsDieResult: true },
        upTo: false,
        plural: false,
        other: false,
      }),
    ),
    (b) => b,
  ),
});
