/**
 * Token rule `token.copies-of-self-tapped`: "two tapped tokens that are copies of ~" (Skyclave Relic; CR 707.2, 111.4, 110.5b). The tokens have the copiable values of the permanent
 * itself (as its last-known information if it left, CR 608.2h) and enter tapped. The engine's `createToken` of a `copyOf` `this` with `tapped`. Not read: one token (the singular
 * wording is another rule's), no count word, untapped tokens, another permanent than the tilde, an exception ("except ...").
 */
import { map, pattern } from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { defineRule, node } from '../registry';

type Bare = Omit<IrToken, 'span' | 'rule'>;

const ID = 'token.copies-of-self-tapped';

const COUNTS: Readonly<Record<string, number>> = { two: 2, three: 3, four: 4, five: 5 };

export const TOKEN_COPIES_OF_SELF_TAPPED = defineRule<IrToken>({
  id: ID,
  family: 'token',
  leading: [],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 111.4 (Tokens)',
    'CR 110.5b (Permanent Status)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: ['two tapped tokens that are copies of ~', 'three tapped tokens that are copies of ~'],
  rejects: [
    'two tokens that are copies of ~',
    'a tapped token that’s a copy of ~',
    'two tapped tokens that are copies of target creature',
    'two tapped tokens that are copies of ~, except they have haste',
    'two tapped tokens that are copies of this artifact',
    'tapped tokens that are copies of ~',
    'two tapped tokens that are copies of ~ and',
  ],
  parse: node<Bare, IrToken>(
    ID,
    map(
      pattern(
        /(two|three|four|five) tapped tokens that are copies of ~(?![\p{L}\p{N}'’~])(?!,|\s+and(?![\p{L}\p{N}]))/iu,
      ),
      (m): Bare => {
        const span = { start: 0, end: 0 };
        const copyOf: IrNoun = {
          kind: 'noun',
          det: 'self',
          filter: { raw: '~' },
          upTo: false,
          plural: false,
          other: false,
          span,
          rule: ID,
        };
        const count: IrAmount = {
          kind: 'number',
          value: COUNTS[(m[1] ?? '').toLowerCase()] ?? 2,
          span,
        };
        return { kind: 'token', copyOf, count, tapped: true };
      },
    ),
    (b) => b,
  ),
});

export const COPIES_OF_SELF_TAPPED_TOKEN_RULES = [TOKEN_COPIES_OF_SELF_TAPPED];
