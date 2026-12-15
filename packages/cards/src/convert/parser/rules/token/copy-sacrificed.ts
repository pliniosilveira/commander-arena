/**
 * `token.copy-sacrificed`: "two tokens that are copies of the sacrificed creature" (Cleaver Skaab; CR 707.2: a token that is a copy has the copiable values of the permanent, not the
 * effects that changed it; CR 111.4; CR 602.2b, 601.2h: the cost is paid as the ability is activated; CR 113.7a, 608.2h: the permanent is read as it last existed on the battlefield). The
 * permanent is the one the cost of the ability sacrificed (the engine's `sacrificedCost`), or the one an earlier sacrifice of the same text did; `validateCard` refuses the text where
 * nothing was sacrificed. Not read: several permanents ("the sacrificed creatures"), an exception ("except ..."), "X tokens", a missing article, more words after it.
 */
import { choice, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { article, quantity } from '../amount/index';
import { defineRule, node, spanned } from '../registry';

type Bare = Omit<IrToken, 'span' | 'rule'>;

const SACRIFICED = map(
  spanned(pattern(/the sacrificed (creature|permanent|artifact|enchantment)(?![\p{L}\p{N}'’])/iu)),
  ({ value, span }): IrNoun => ({
    kind: 'noun',
    det: 'sacrificed',
    filter: { raw: value[0] },
    upTo: false,
    plural: false,
    other: false,
    span,
    rule: 'token.copy-sacrificed',
  }),
);

export const TOKEN_COPY_SACRIFICED = defineRule<IrToken>({
  id: 'token.copy-sacrificed',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 111.4 (Tokens)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 113.7a (Source of an Ability)',
  ],
  examples: [
    'two tokens that are copies of the sacrificed creature',
    'three tokens that are copies of the sacrificed creature',
    'a token that’s a copy of the sacrificed creature',
    "a token that's a copy of the sacrificed creature",
    'a token that’s a copy of the sacrificed permanent',
  ],
  rejects: [
    'two tokens that are copies of the sacrificed creatures',
    'one token that’s a copy of the sacrificed creature',
    'two tokens that are copies of the sacrificed creature, except they’re 1/1',
    'a token that are copies of the sacrificed creature',
    'two tokens that’s a copy of the sacrificed creature',
    'two tokens that are copies of sacrificed creature',
    'a token that’s a copy of the sacrificed creature and',
    'X tokens that are copies of the sacrificed creature',
    'a token that’s a copy of the sacrificed creature, except it’s black',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-sacrificed',
    choice<Bare>(
      map(
        sequence(
          map(spanned(article), ({ value, span }): IrAmount => ({ kind: 'number', value, span })),
          pattern(/ token that['’]s a copy of /i),
          SACRIFICED,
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
          SACRIFICED,
        ),
        ([count, , copyOf]): Bare => ({ kind: 'token', copyOf, count }),
      ),
    ),
    (b) => b,
  ),
});

export const COPY_SACRIFICED_TOKEN_RULES = [TOKEN_COPY_SACRIFICED];
