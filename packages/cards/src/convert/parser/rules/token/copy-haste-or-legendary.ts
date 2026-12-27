/**
 * Token copies with one plain exception (CR 707.9a, 707.9b): `token.copy-except-has-haste`, "a token that's a copy of target creature you control, except it has haste" (Kiki-Jiki,
 * Mirror Breaker), and `token.copy-except-legendary`, "..., except it's legendary" (Adagia, Windswept Bastion). The haste, or the supertype, is part of the copy's copiable values.
 */
import { map, type ParseContext, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { defineRule, family, node, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';

type Bare = Omit<IrToken, 'span' | 'rule'>;

/** What the copy is made of: one permanent the words name. */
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

/** The exception ends the instruction: no further one is read ("... and it isn't legendary", ", and it has flying"). */
const END = String.raw`(?![\p{L}\p{N}'’,])(?!\s+and(?![\p{L}\p{N}]))`;

function rule(id: string, words: RegExp, extra: Partial<Bare>, example: string) {
  return defineRule<IrToken>({
    id,
    family: 'token',
    leading: [],
    cites: [
      'CR 707.9a (Copying Objects)',
      'CR 707.9b (Copying Objects)',
      'CR 707.2 (Copying Objects)',
      'CR 205.4a (Supertypes)',
      'CR 111.4 (Tokens)',
    ],
    examples: [
      `a token that's a copy of target creature you control, ${example}`,
      `a token that’s a copy of target artifact or enchantment you control, ${example}`,
    ],
    rejects: [
      `two tokens that are copies of target creature you control, ${example}`,
      `a token that's a copy of those cards, ${example}`,
      `a token that's a copy of target creature you control, ${example} and it has flying`,
      `a token that's a copy of target creature you control, ${example}, and it has flying`,
      "a token that's a copy of target creature you control, except it has flying",
      "a token that's a copy of target creature you control, except it's not legendary",
      "a token that's a copy of target creature you control",
    ],
    parse: node<Bare, IrToken>(
      id,
      map(
        sequence(ONE, pattern(/token that['’]s a copy of /i), COPY_SOURCE, pattern(words)),
        ([count, , copyOf]): Bare => ({ kind: 'token', copyOf, count, ...extra }),
      ),
      (b) => b,
    ),
  });
}

export const TOKEN_COPY_EXCEPT_HAS_HASTE = rule(
  'token.copy-except-has-haste',
  new RegExp(`, except it has haste${END}`, 'iu'),
  { copyAddsTypes: { subtypes: [], cardTypes: [], keywords: ['haste'] } },
  'except it has haste',
);

export const TOKEN_COPY_EXCEPT_LEGENDARY = rule(
  'token.copy-except-legendary',
  new RegExp(`, except it['’]s legendary${END}`, 'iu'),
  { copyIsLegendary: true },
  "except it's legendary",
);

const HASTE_QUOTED_ID = 'token.copy-except-has-haste-and-quoted';

/**
 * `token.copy-except-has-haste-and-quoted`: "a token that's a copy of target creature you control, except it has haste and \"At the beginning of the end step, sacrifice this token.\""
 * (Electroduplicate; CR 707.9a, 707.9b): the haste and the quoted ability are part of the copy's copiable values, so a copy of the token has them too. Not read: a second quoted ability,
 * another keyword, several tokens.
 */
export const TOKEN_COPY_EXCEPT_HASTE_AND_QUOTED = defineRule<IrToken>({
  id: HASTE_QUOTED_ID,
  family: 'token',
  leading: [],
  cites: ['CR 707.9a (Copying Objects)', 'CR 707.9b (Copying Objects)', 'CR 111.4 (Tokens)'],
  examples: [
    'a token that\'s a copy of target creature you control, except it has haste and "At the beginning of the end step, sacrifice ~."',
  ],
  rejects: [
    "a token that's a copy of target creature you control, except it has haste",
    'a token that\'s a copy of target creature you control, except it has flying and "At the beginning of the end step, sacrifice ~."',
    'two tokens that are copies of target creature you control, except it has haste and "At the beginning of the end step, sacrifice ~."',
  ],
  parse: node<Bare, IrToken>(
    HASTE_QUOTED_ID,
    map(
      sequence(
        ONE,
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        pattern(/, except it has haste and /iu),
        (ctx: ParseContext, pos: number) => readQuotedAbility(ctx, pos, { mana: false }),
      ),
      ([count, , copyOf, , quoted]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyAddsTypes: { subtypes: [], cardTypes: [], keywords: ['haste'] },
        copyAbilities: [quoted],
      }),
    ),
    (b) => b,
  ),
});

export const COPY_HASTE_OR_LEGENDARY_TOKEN_RULES = [
  TOKEN_COPY_EXCEPT_HASTE_AND_QUOTED,
  TOKEN_COPY_EXCEPT_HAS_HASTE,
  TOKEN_COPY_EXCEPT_LEGENDARY,
];
