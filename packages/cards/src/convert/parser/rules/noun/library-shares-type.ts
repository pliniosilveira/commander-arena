/**
 * `noun.library-card-shares-type-with-that-permanent`: "a card that shares a card type with that permanent" as what a reveal looks for (Reality Scramble, CR 701.20, 205.2a, 608.2h): one
 * card of the library that has at least one card type the permanent an earlier instruction of the text put away (the one target of the ability) had, as it last existed on the
 * battlefield (CR 608.2h, 113.7a). Its own rule, read only where the reveal asks for it by id (`effect.reveal-until`), so the library noun of a search is unchanged. The lowering reads the
 * flag as the engine's `sharesCardTypeWith` of `target`, and refuses it unless the text has exactly one target.
 */
import { map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { libraryPhrase } from './library';
import { BOUNDARY } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

export const NOUN_LIBRARY_CARD_SHARES_TYPE_WITH_THAT_PERMANENT = defineRule<IrNoun>({
  id: 'noun.library-card-shares-type-with-that-permanent',
  family: 'noun',
  leading: ['a', 'an'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 205.2a (Card Types)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: [
    'a card that shares a card type with that permanent',
    'a creature card that shares a card type with that permanent',
  ],
  rejects: [
    'a card',
    'a card that shares a card type with it',
    'a card that shares a card type with that creature',
    'a card that shares a card type with those permanents',
    'a card that shares a creature type with that permanent',
    'cards that share a card type with that permanent',
    'a card that shares a card type with that permanent you own',
  ],
  parse: node<Bare, IrNoun>(
    'noun.library-card-shares-type-with-that-permanent',
    map(
      sequence(
        pattern(/an? /iu),
        libraryPhrase(false),
        pattern(new RegExp(` that shares a card type with that permanent${BOUNDARY}`, 'u')),
      ),
      ([, filter]): Bare => ({
        kind: 'noun',
        det: 'a',
        filter: { ...filter, sharesCardTypeWithTarget: true },
        upTo: false,
        plural: false,
        other: false,
      }),
    ),
    (b) => b,
  ),
});
