/**
 * Token rule of Tempestra, Dame of Games: `token.copy-it-not-legendary`, "a token that's a copy of another target creature you control, except it isn't legendary" (CR 707.9b, 205.4a):
 * the same copy as `token.copy-token-not-legendary` ("..., except the token isn't legendary"), said of "it".
 */
import { map, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { defineRule, family, node, spanned } from '../registry';

type Bare = Omit<IrToken, 'span' | 'rule'>;

const ONE = map(
  spanned(pattern(/an? /i)),
  ({ span }): IrAmount => ({
    kind: 'number',
    value: 1,
    span,
  }),
);

export const TOKEN_COPY_IT_NOT_LEGENDARY = defineRule<IrToken>({
  id: 'token.copy-it-not-legendary',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9b (Copying Objects)',
    'CR 707.2 (Copying Objects)',
    'CR 205.4a (Supertypes)',
    'CR 111.4 (Tokens)',
  ],
  examples: [
    'a token that’s a copy of another target creature you control, except it isn’t legendary',
    "a token that's a copy of another target creature you control, except it isn't legendary",
    "a token that's a copy of target creature you control, except it isn't legendary",
    "a token that's a copy of it, except it isn't legendary",
  ],
  rejects: [
    "a token that's a copy of another target creature you control",
    "a token that's a copy of another target creature you control, except it's not legendary",
    "a token that's a copy of another target creature you control, except it is legendary",
    "a token that's a copy of another target creature you control, except it isn't legendary and has haste",
    "a token that's a copy of another target creature you control, except it isn't legendary and it's a Robot artifact in addition to its other types",
    "a token that's a copy of another target creature you control, except it isn't legendary, it's an Illusion artifact in addition to its other types",
    "a token that's a copy of another target creature you control, except it isn't legendary.",
    "two tokens that are copies of another target creature you control, except they aren't legendary",
    "a tapped token that's a copy of another target creature you control, except it isn't legendary",
  ],
  parse: node<Bare, IrToken>(
    'token.copy-it-not-legendary',
    map(
      sequence(
        ONE,
        pattern(/token that['’]s a copy of /i),
        family<IrNoun>('noun', { only: ['noun.self', 'noun.target-permanent', 'noun.it'] }),
        pattern(/, except it isn['’]t legendary(?![\p{L}\p{N}'’,])(?!\s+and(?![\p{L}\p{N}]))/iu),
      ),
      ([count, , copyOf]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyNotLegendary: true,
      }),
    ),
    (b) => b,
  ),
});

export const COPY_IT_NOT_LEGENDARY_TOKEN_RULES = [TOKEN_COPY_IT_NOT_LEGENDARY];
