/**
 * `token.copy-except-pt-added-subtype`: "a token that's a copy of that card, except it's 1/1, it's a Spirit in addition to its other types, and it has flying" (Haunting Imitation;
 * CR 707.9b: the final set of values of each characteristic is part of the copiable values of the copy; CR 707.9d: a characteristic-defining ability that defines the power and toughness
 * the exception gives is not copied; CR 205.3: a creature type added to the others). The engine's `createToken` of a `copyOf` with `setPt`, `addSubtypes` and `abilities`. Not read: a
 * color, a card type, a keyword that cannot be granted, another order of the three exceptions, more than one creature type.
 */
import { map, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { KEYWORD_WORD, keywordWordsOf } from '../keyword/list';
import { defineRule, family, node, spanned } from '../registry';

type Bare = Omit<IrToken, 'span' | 'rule'>;

export const TOKEN_COPY_EXCEPT_PT_ADDED_SUBTYPE = defineRule<IrToken>({
  id: 'token.copy-except-pt-added-subtype',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9b (Copying Objects)',
    'CR 707.9d (Copying Objects)',
    'CR 205.3 (Subtypes)',
    'CR 111.4 (Tokens)',
  ],
  examples: [
    'a token that’s a copy of that card, except it’s 1/1, it’s a Spirit in addition to its other types, and it has flying',
    'a token that’s a copy of that card, except it’s 2/2, it’s a Zombie in addition to its other types, and it has haste',
  ],
  rejects: [
    'a token that’s a copy of that card, except it’s 1/1',
    'a token that’s a copy of that card, except it’s 1/1, it’s a Spirit in addition to its other types',
    'a token that’s a copy of that card, except it’s 1/1, it’s a spirit in addition to its other types, and it has flying',
    'a token that’s a copy of that card, except it’s a 1/1, it’s a Spirit in addition to its other types, and it has flying',
    'a token that’s a copy of that card, except it’s 1/1, it’s a Spirit in addition to its other types, and it has flash',
    'a token that’s a copy of target creature, except it’s 1/1, it’s a Spirit in addition to its other types, and it has flying',
    'two tokens that are copies of that card, except they’re 1/1, they’re Spirits in addition to their other types, and they have flying',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-except-pt-added-subtype',
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        pattern(/token that['’]s a copy of /i),
        family<IrNoun>('noun', { only: ['noun.that-card'] }),
        pattern(
          /, except it['’]s (\d+)\/(\d+), it['’]s an? ([A-Z][a-z]+) in addition to its other types, and it has /,
        ),
        keywordWordsOf(KEYWORD_WORD),
      ),
      ([count, , copyOf, head, keywords]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyExceptAdditive: {
          power: Number(head[1]),
          toughness: Number(head[2]),
          subtypes: [head[3] ?? ''],
          cardTypes: [],
          keywords,
        },
      }),
    ),
    (b) => b,
  ),
});
