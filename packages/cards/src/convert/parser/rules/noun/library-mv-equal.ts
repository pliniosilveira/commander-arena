/**
 * `noun.library-card-mana-value-equal`: "a creature card with mana value equal to 1 plus the sacrificed creature's mana value" as what a search looks for (Birthing Pod, Neoform,
 * Magical Tinkering; CR 701.23, 202.3, 113.7a): one card of the library phrase whose mana value is exactly the amount the words after "equal to" make, worked out as the search begins.
 * Its own rule, read only where the search asks for it by id (`effect.search`), so the plain library noun is unchanged. The filter keeps the amount as `manaValueAtMostAmount` with
 * `manaValueExact`, which the search lowering reads as the engine's `manaValueAtMost` of that amount with `manaValueExact`.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule, family, node } from '../registry';
import { libraryPhrase } from './library';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

export const NOUN_LIBRARY_CARD_MANA_VALUE_EQUAL = defineRule<IrNoun>({
  id: 'noun.library-card-mana-value-equal',
  family: 'noun',
  leading: ['a', 'an'],
  cites: ['CR 701.23a (Search)', 'CR 202.3 (Mana Value)', 'CR 113.7a (Abilities)'],
  examples: [
    "a creature card with mana value equal to 1 plus the sacrificed creature's mana value",
    "an artifact card with mana value equal to 1 plus the sacrificed artifact's mana value",
    "a creature card with mana value equal to the sacrificed creature's mana value",
    'a creature card with mana value equal to the mana value of the sacrificed creature',
  ],
  rejects: [
    'a creature card with mana value equal to the result',
    'a creature card with mana value X or less',
    'a creature card with mana value 3',
    "creature cards with mana value equal to the sacrificed creature's mana value",
    "a creature card with mana value equal to 1 plus the sacrificed creature's",
    'a creature card with mana value equal to the moon',
    'a creature card',
    "a basic land with mana value equal to the sacrificed creature's mana value",
  ],
  parse: node<Bare, IrNoun>(
    'noun.library-card-mana-value-equal',
    (ctx, pos) => {
      const r = sequence(
        pattern(/an? /iu),
        libraryPhrase(false),
        literal(' with mana value '),
        family<IrAmount>('amount', { only: ['amount.equal-to'] }),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, filter, , amount] = r.value;
      // The search reads a sum or the mana value of what the cost sacrificed (the die result is `noun.library-card-mana-value-result`'s).
      if (amount.kind !== 'sum' && amount.kind !== 'manaValueOf') return fail(ctx, pos);
      const value: Bare = {
        kind: 'noun',
        det: 'a',
        filter: { ...filter, manaValueAtMostAmount: amount, manaValueExact: true },
        upTo: false,
        plural: false,
        other: false,
      };
      return { ok: true, value, pos: r.pos };
    },
    (b) => b,
  ),
});
