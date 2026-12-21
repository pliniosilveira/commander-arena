/**
 * Token rule of Irenicus's Vile Duplication: `token.copy-token-has-and-not-legendary`, "a token that's a copy of target creature you control, except the token has flying and it isn't
 * legendary" (CR 707.9b, 707.9a, 205.4a): a copy that is not legendary and has keywords besides the abilities it copies, the keywords part of its copiable values.
 */
import { literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { KEYWORD_WORD, keywordWordsOf } from '../keyword/list';
import { defineRule, family, node, spanned } from '../registry';

type Bare = Omit<IrToken, 'span' | 'rule'>;

/** What the copy is made of: one permanent the words name ("~", "target creature you control", "it"). */
const COPY_SOURCE = satisfy(
  family<IrNoun>('noun', {
    only: ['noun.self', 'noun.target-permanent', 'noun.it', 'noun.that-card'],
  }),
  (noun) => !noun.plural,
);

const ONE = map(
  spanned(pattern(/an? /i)),
  ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
);

export const TOKEN_COPY_HAS_AND_NOT_LEGENDARY = defineRule<IrToken>({
  id: 'token.copy-token-has-and-not-legendary',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9b (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.2 (Copying Objects)',
    'CR 205.4a (Supertypes)',
    'CR 111.4 (Tokens)',
  ],
  examples: [
    'a token that’s a copy of target creature you control, except the token has flying and it isn’t legendary',
    "a token that's a copy of target creature you control, except the token has flying and it isn't legendary",
    "a token that's a copy of target creature you control, except the token has haste and it isn't legendary",
    "a token that's a copy of target creature you control, except the token has flying and haste and it isn't legendary",
  ],
  rejects: [
    "a token that's a copy of target creature you control, except the token has flying",
    "a token that's a copy of target creature you control, except the token has flying and it is legendary",
    "a token that's a copy of target creature you control, except the token has flying and it's not legendary",
    "a token that's a copy of target creature you control, except it has flying and it isn't legendary",
    "a token that's a copy of target creature you control, except the token has flash and it isn't legendary",
    "a token that's a copy of target creature you control, except the token has flying and it isn't legendary and has haste",
    "a token that's a copy of target creature you control, except the token has flying and it isn't legendary.",
    "a tapped token that's a copy of target creature you control, except the token has flying and it isn't legendary",
    "two tokens that are copies of target creature you control, except the tokens have flying and they aren't legendary",
    "a token that's a copy of those cards, except the token has flying and it isn't legendary",
  ],
  parse: node<Bare, IrToken>(
    'token.copy-token-has-and-not-legendary',
    map(
      sequence(
        ONE,
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        literal(', except the token has '),
        keywordWordsOf(KEYWORD_WORD),
        pattern(/ and it isn['’]t legendary(?![\p{L}\p{N}'’,])(?!\s+and(?![\p{L}\p{N}]))/iu),
      ),
      ([count, , copyOf, , keywords]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyNotLegendary: true,
        copyAddsTypes: { subtypes: [], cardTypes: [], keywords },
      }),
    ),
    (b) => b,
  ),
});

export const COPY_HAS_AND_NOT_LEGENDARY_TOKEN_RULES = [TOKEN_COPY_HAS_AND_NOT_LEGENDARY];
