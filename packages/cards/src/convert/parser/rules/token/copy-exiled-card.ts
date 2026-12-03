/**
 * `token.copy-exiled-card`: "two tokens that are copies of the exiled card" (Osgir, the Reconstructor; CR 707.2: a token that is a copy has the copiable values of the card, CR 111.4,
 * CR 400.7: the card the cost exiled is a new object in exile, which the effect reads as it last was there). The card is the one the cost of the ability exiled from the graveyard
 * (the engine's `moved`); `validateCard` refuses the text where the cost exiled nothing. CR text unverified (absent).
 */
import { choice, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { article, quantity } from '../amount/index';
import { defineRule, node, spanned } from '../registry';

type Bare = Omit<IrToken, 'span' | 'rule'>;

const EXILED_CARD = map(
  spanned(pattern(/the exiled card(?![\p{L}\p{N}'’])/iu)),
  ({ span }): IrNoun => ({
    kind: 'noun',
    det: 'exiledAsCost',
    filter: { raw: 'the exiled card' },
    upTo: false,
    plural: false,
    other: false,
    span,
    rule: 'token.copy-exiled-card',
  }),
);

export const TOKEN_COPY_EXILED_CARD = defineRule<IrToken>({
  id: 'token.copy-exiled-card',
  family: 'token',
  leading: [],
  cites: ['CR 707.2 (Copying Objects)', 'CR 111.4 (Tokens)', 'CR 400.7 (Zone Changes)'],
  examples: [
    'two tokens that are copies of the exiled card',
    'three tokens that are copies of the exiled card',
    'a token that’s a copy of the exiled card',
    "a token that's a copy of the exiled card",
  ],
  rejects: [
    'two tokens that are copies of the exiled cards',
    'one token that’s a copy of the exiled card',
    'two tokens that are copies of the exiled card, except they’re artifacts',
    'a token that are copies of the exiled card',
    'two tokens that’s a copy of the exiled card',
    'two tokens that are copies of exiled card',
    'a token that’s a copy of the exiled card and',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-exiled-card',
    choice<Bare>(
      map(
        sequence(
          map(spanned(article), ({ value, span }): IrAmount => ({ kind: 'number', value, span })),
          pattern(/ token that['’]s a copy of /i),
          EXILED_CARD,
        ),
        ([count, , copyOf]): Bare => ({ kind: 'token', copyOf, count }),
      ),
      map(
        sequence(
          map(
            spanned(satisfy(quantity, (n) => n >= 2)),
            ({ value, span }): IrAmount => ({ kind: 'number', value, span }),
          ),
          pattern(/ tokens that are copies of /i),
          EXILED_CARD,
        ),
        ([count, , copyOf]): Bare => ({ kind: 'token', copyOf, count }),
      ),
    ),
    (b) => b,
  ),
});
