/**
 * Effect rules of "manifest dread" (CR 701.62a, Duskmourn): "Look at the top two cards of your library. Manifest one of them, then put the cards you looked at that were not manifested
 * this way into your graveyard." The lowering is in `lower/manifest-dread.ts`.
 */
import { choice, literal, map, pattern, sequence } from '../../combinators';
import { NUMBER_OF_ANY_COUNTERS } from '../amount/value';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.manifest-dread';

/**
 * `effect.manifest-dread`: "manifest dread" and "manifest dread twice" with no subject: you do it (CR 701.62a, 701.40a). The engine's `lookAtTop` of the top two cards with `take.to`
 * `manifest` and the rest in the graveyard; "twice" does it two times, one after the other (CR 701.40e). Not read: another player manifesting dread, "manifest dread" more than twice.
 */
export const EFFECT_MANIFEST_DREAD = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['manifest'],
  cites: ['CR 701.62a (Manifest Dread)', 'CR 701.40a (Manifest)'],
  examples: ['manifest dread', 'Manifest dread', 'manifest dread twice'],
  rejects: [
    'manifests dread',
    'manifest dreadful',
    'manifest dread three times',
    'manifest the top card of your library',
    'manifest dread twice more',
    'dread',
  ],
  parse: single(
    RULE,
    choice(
      map(pattern(/manifest dread twice(?![\p{L}\p{N}])/iu), () => 'manifestDreadTwice'),
      map(pattern(/manifest dread(?![\p{L}\p{N}])/iu), () => 'manifestDread'),
    ),
    (verb) => ({ verb, args: {} }),
  ),
});

/**
 * `effect.manifest-from-hand`: "Manifest a card from your hand." (Scroll of Fate; CR 701.40a): the player chooses a card of their hand and puts it onto the battlefield face down as a
 * manifested 2/2 creature. The engine's `moveToZone` of a `choose` from the hand with `faceDownAs` `manifest`. Not read: another player's hand, "a creature card", "two cards", "up to one".
 */
export const EFFECT_MANIFEST_FROM_HAND = defineRule<Clauses>({
  id: 'effect.manifest-from-hand',
  family: 'effect',
  leading: ['manifest'],
  cites: ['CR 701.40a (Manifest)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: ['manifest a card from your hand', 'Manifest a card from your hand'],
  rejects: [
    'manifests a card from your hand',
    'manifest a card from their hand',
    'manifest a creature card from your hand',
    'manifest two cards from your hand',
    'manifest a card from your graveyard',
    'manifest a card from your hand and draw a card',
    'manifest a card',
  ],
  parse: single(
    'effect.manifest-from-hand',
    pattern(/manifest a card from your hand(?![\p{L}\p{N}])/iu),
    () => ({ verb: 'manifestFromHand', args: {} }),
  ),
});

/**
 * `effect.manifest-counted`: "manifest a number of cards from the top of your library equal to the number of counters on it" (Omarthis, Ghostfire Initiate; CR 701.40a, 701.40d, 122.1,
 * 603.10a: the number is read as the ability resolves, of the object as it last existed when it has left the battlefield; the cards are manifested one at a time). The engine's `repeat`
 * of a `manifest` of your own library. Not read: another library, another amount, a number word, "manifest the top card" (`effect.manifest`), no amount.
 */
export const EFFECT_MANIFEST_COUNTED = defineRule<Clauses>({
  id: 'effect.manifest-counted',
  family: 'effect',
  leading: ['manifest'],
  cites: [
    'CR 701.40a (Manifest)',
    'CR 122.1 (Counters)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: [
    'manifest a number of cards from the top of your library equal to the number of counters on it',
    'manifest a number of cards from the top of your library equal to the number of counters on ~',
  ],
  rejects: [
    'manifest a number of cards from the top of your library',
    'manifest a number of cards from the top of their library equal to the number of counters on it',
    'manifest a number of cards from your hand equal to the number of counters on it',
    'manifest a number of cards from the top of your library equal to the number of cards in your hand',
    'manifest a number of cards from the top of your library equal to the number of +1/+1 counters on it',
    'manifests a number of cards from the top of your library equal to the number of counters on it',
    'manifest two cards from the top of your library equal to the number of counters on it',
  ],
  parse: single(
    'effect.manifest-counted',
    sequence(
      literal('manifest a number of cards from the top of your library equal to '),
      NUMBER_OF_ANY_COUNTERS('effect.manifest-counted'),
    ),
    ([, count]) => ({ verb: 'manifestCounted', args: { count } }),
  ),
});

export const MANIFEST_DREAD_EFFECT_RULES = [
  EFFECT_MANIFEST_DREAD,
  EFFECT_MANIFEST_FROM_HAND,
  EFFECT_MANIFEST_COUNTED,
] as const;
