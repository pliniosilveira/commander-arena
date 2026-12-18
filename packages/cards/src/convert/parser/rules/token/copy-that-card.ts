/**
 * `token.copy-that-card`: "a token that's a copy of that card" (Arcane Artisan; CR 707.2: a token that is a copy has the copiable values of the card, CR 111.4, CR 400.7j: the card an
 * earlier instruction exiled is a new object in exile, which the effect reads as it is there). One token, and nothing after the card: the exceptions ("..., except it's a 4/4 black
 * Zombie") belong to the rules that read them, which a copy of "that card" must leave alone. The card is the one the instruction before it moved (the engine's `moved`); the lowering
 * refuses it where no instruction before it exiled a card. Gyrus, Waker of Corpses (CR 508.4, 110.5b): " and that's tapped and attacking" after the card, as `token.copy` reads it after a
 * permanent. Not read: several tokens, an exception, another noun, more words joined with "and" other than that one.
 */
import { map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { article } from '../amount/index';
import { defineRule, family, node, spanned } from '../registry';

type Bare = Omit<IrToken, 'span' | 'rule'>;

export const TOKEN_COPY_THAT_CARD = defineRule<IrToken>({
  id: 'token.copy-that-card',
  family: 'token',
  leading: [],
  cites: ['CR 707.2 (Copying Objects)', 'CR 111.4 (Tokens)', 'CR 400.7 (Zone Changes)'],
  examples: [
    "a token that's a copy of that card",
    'a token that’s a copy of that card',
    // Gyrus, Waker of Corpses (CR 508.4, 110.5b).
    "a token that's a copy of that card and that's tapped and attacking",
  ],
  rejects: [
    "a token that's a copy of that card and that's attacking",
    "a token that's a copy of that card and that's tapped",
    "a token that's a copy of that card and that's tapped and attacking a player",
    "a token that's a copy of that card and that's tapped and attacking and",
    "a token that's a copy of that card and that's untapped and attacking",
    "a token that's a copy of that card, except it's a 4/4 black Zombie",
    "a token that's a copy of that card and",
    "a token that's a copy of those cards",
    'two tokens that are copies of that card',
    "one token that's a copy of that card",
    "a token that's a copy of that creature",
    "a token that's a copy of that card's controller",
    "a token that's a copy of that cards",
  ],
  parse: node<Bare, IrToken>(
    'token.copy-that-card',
    map(
      sequence(
        map(spanned(article), ({ value, span }): IrAmount => ({ kind: 'number', value, span })),
        pattern(/ token that['’]s a copy of /i),
        satisfy(
          family<IrNoun>('noun', { only: ['noun.that-card'] }),
          (noun) => !noun.plural && /^that card$/iu.test(noun.filter.raw.trim()),
        ),
        optional(
          pattern(
            / and that['’]s tapped and attacking(?![\p{L}\p{N}'’]|\s+(?:a|that|and|or)(?![\p{L}\p{N}]))/iu,
          ),
          null,
        ),
        pattern(/(?!,? except)(?! and)(?!['’])/iu),
      ),
      ([count, , copyOf, attacking]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        ...(attacking === null ? {} : { tappedAndAttacking: true as const }),
      }),
    ),
    (b) => b,
  ),
});
