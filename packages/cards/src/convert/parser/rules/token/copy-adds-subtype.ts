/**
 * `token.copy-adds-subtype`: "a tapped and attacking token that's a copy of the exiled card, except it's an Illusion in addition to its other types" (Phantom Steed; CR 707.9b: the creature
 * types the exception names are part of the copiable values of the copy, so a copy of the token has them too; CR 707.2: the copiable values of the original; CR 111.4: a token copy).
 * One exception only: creature types the copy has besides the ones it copies (the engine's `createToken` of a `copyOf` with `addSubtypes`). The copy is made of the permanent the words
 * name, "that creature", or (CR 607.2a, 610.3) "the exiled card": the card the permanent of the ability exiled with its linked ability (the engine's `linkedExile`). The token may be
 * tapped, or tapped and attacking (CR 110.5b, 508.4). Not read: a word that is not a creature type, a power and toughness, a color, a card type, a keyword, no "in addition to its other
 * types", several tokens, "the exiled cards".
 */
import { choice, literal, map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { defineRule, family, node, spanned } from '../registry';

type Bare = Omit<IrToken, 'span' | 'rule'>;

const ID = 'token.copy-adds-subtype';

/**
 * The exception, read as one piece so that a line it does not read stops where it did before: creature types as printed, capitalized words ("Illusion", "Elf Warrior"), each one a
 * creature type, "in addition to its other types", and nothing joined with "and" after it.
 */
const EXCEPTION = satisfy(
  map(
    pattern(
      /, except it['’]s an? ([A-Z][a-z]+(?: [A-Z][a-z]+)*) in addition to its other types(?![\p{L}\p{N}])(?!\s+and(?![\p{L}\p{N}]))/u,
    ),
    (m) => (m[1] ?? '').split(' '),
  ),
  (types) => types.every((t) => CREATURE_TYPES.has(t)),
);

/** "the exiled card" (CR 607.2a): the card the linked ability of the permanent exiled, the engine's `linkedExile`. */
const EXILED_CARD = map(
  spanned(pattern(/the exiled card(?![\p{L}\p{N}])/iu)),
  ({ span }): IrNoun => ({
    kind: 'noun',
    det: 'linkedExile',
    filter: { raw: 'the exiled card' },
    upTo: false,
    plural: false,
    other: false,
    span,
    rule: ID,
  }),
);

/** What the copy is made of. */
const COPY_SOURCE = choice(
  EXILED_CARD,
  satisfy(
    family<IrNoun>('noun', {
      only: ['noun.self', 'noun.target-permanent', 'noun.it', 'noun.that-card'],
    }),
    (noun) => !noun.plural,
  ),
  satisfy(family<IrNoun>('noun', { only: ['noun.that-object'] }), (noun) =>
    /^that creature$/iu.test(noun.filter.raw.trim()),
  ),
);

export const TOKEN_COPY_ADDS_SUBTYPE = defineRule<IrToken>({
  id: ID,
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9b (Copying Objects)',
    'CR 707.2 (Copying Objects)',
    'CR 111.4 (Tokens)',
    'CR 607.2a (Linked Abilities)',
    'CR 508.4 (Declare Attackers Step)',
  ],
  examples: [
    'a tapped and attacking token that’s a copy of the exiled card, except it’s an Illusion in addition to its other types',
    "a tapped and attacking token that's a copy of the exiled card, except it's an Illusion in addition to its other types",
    'a token that’s a copy of target creature you control, except it’s a Spirit in addition to its other types',
    'a tapped token that’s a copy of that creature, except it’s an Elf Warrior in addition to its other types',
  ],
  rejects: [
    'a tapped and attacking token that’s a copy of the exiled card',
    'a tapped and attacking token that’s a copy of the exiled card, except it’s an Illusion',
    'a tapped and attacking token that’s a copy of the exiled card, except it’s an illusion in addition to its other types',
    'a tapped and attacking token that’s a copy of the exiled card, except it’s an Equipment in addition to its other types',
    'a tapped and attacking token that’s a copy of the exiled card, except it’s an artifact in addition to its other types',
    'a tapped and attacking token that’s a copy of the exiled card, except it’s an Illusion in addition to its other types and has haste',
    'a tapped and attacking token that’s a copy of the exiled cards, except it’s an Illusion in addition to its other types',
    'two tokens that are copies of the exiled card, except they’re Illusions in addition to their other types',
    'a token that’s a copy of that creature, except it’s 1/1 and it’s a Nightmare in addition to its other types',
  ],
  parse: node<Bare, IrToken>(
    ID,
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        optional(choice(literal('tapped and attacking '), literal('tapped ')), null),
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        EXCEPTION,
      ),
      ([count, tapped, , copyOf, subtypes]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        ...(tapped === null
          ? {}
          : tapped === 'tapped and attacking '
            ? { tappedAndAttacking: true as const }
            : { tapped: true as const }),
        copyAddsSubtypes: subtypes,
      }),
    ),
    (b) => b,
  ),
});
