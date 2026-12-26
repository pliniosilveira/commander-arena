/**
 * Token copies of the Mishra deck (group C): copies of an artifact with a name exception and the plain copy of "that artifact".
 *
 * - `token.copy-except-name-additive`: "a token that's a copy of target noncreature artifact you control, except its name is ~'s Warform and it's a 4/4 Construct artifact creature in addition to
 *   its other types" (Mishra, Eminent One; CR 707.9a: the name the exception gives is a copiable value; CR 707.9b: the final set of values of each characteristic is part of the copiable values
 *   of the copy; CR 707.9d: a characteristic-defining ability that defines the power and toughness the exception gives is not copied).
 * - `token.copy-that-artifact`: "a token that's a copy of that artifact" (Mirrorworks; CR 707.2, 111.4): the artifact the trigger is about.
 */
import { choice, literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { defineRule, family, node, spanned } from '../registry';

type Bare = Omit<IrToken, 'span' | 'rule'>;

const ONE = map(
  spanned(pattern(/an? /i)),
  ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
);

const COPY_SOURCE = satisfy(
  family<IrNoun>('noun', {
    only: ['noun.self', 'noun.target-permanent', 'noun.it', 'noun.that-card'],
  }),
  (noun) => !noun.plural,
);

/** The name the copy has: capitalized words, the card's own name written `~` (possibly with a possessive): "~’s Warform". */
const NAME = pattern(
  /(?:~|[A-Z][\p{L}'’-]*)(?:['’]s)?(?: [A-Z][\p{L}'’-]*)*(?=\s+and\s+it['’]s\s)/u,
);

/** Creature types as printed: capitalized words ("Construct", "Elf Warrior"). */
const SUBTYPES = map(pattern(/[A-Z][a-z]+(?: [A-Z][a-z]+)*(?![\p{L}\p{N}])/u), (m) =>
  m[0].split(' '),
);

/** The card types the copy has besides its own, as a type line writes them (the creature last). */
const ADDED_TYPES = choice(
  map(literal('artifact creature'), () => ['artifact', 'creature']),
  map(literal('enchantment creature'), () => ['enchantment', 'creature']),
  map(literal('creature'), () => ['creature']),
);

export const TOKEN_COPY_EXCEPT_NAME_ADDITIVE = defineRule<IrToken>({
  id: 'token.copy-except-name-additive',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 707.9d (Copying Objects)',
    'CR 111.4 (Tokens)',
  ],
  examples: [
    'a token that’s a copy of target noncreature artifact you control, except its name is ~’s Warform and it’s a 4/4 Construct artifact creature in addition to its other types',
    "a token that's a copy of target permanent, except its name is ~'s Warform and it's a 4/4 Construct artifact creature in addition to its other types",
    'a token that’s a copy of target artifact, except its name is Warform and it’s a 2/2 Elf Warrior creature in addition to its other types',
  ],
  rejects: [
    'a token that’s a copy of target artifact, except its name is ~’s Warform and it’s a 4/4 Construct artifact creature',
    'a token that’s a copy of target artifact, except its name is ~’s Warform and it’s a 4/4 Construct artifact creature in addition to its other types and has haste',
    'a token that’s a copy of target artifact, except its name is ~’s Warform and it’s a 4/4 construct artifact creature in addition to its other types',
    'a token that’s a copy of target artifact, except its name is ~’s Warform and it’s a Construct artifact creature in addition to its other types',
    'a token that’s a copy of target artifact, except its name is ~’s Warform',
    'a token that’s a copy of target artifact, except its name is and it’s a 4/4 Construct artifact creature in addition to its other types',
    'a token that’s a copy of target artifact, except its name is warform and it’s a 4/4 Construct artifact creature in addition to its other types',
    'two tokens that are copies of target artifact, except their name is ~’s Warform and they’re 4/4 Construct artifact creatures in addition to their other types',
    'a token that’s a copy of those cards, except its name is ~’s Warform and it’s a 4/4 Construct artifact creature in addition to its other types',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-except-name-additive',
    map(
      sequence(
        ONE,
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        literal(', except its name is '),
        NAME,
        pattern(/ and it['’]s an? (\d+)\/(\d+) /i),
        SUBTYPES,
        literal(' '),
        ADDED_TYPES,
        literal(' in addition to its other types'),
      ),
      ([count, , copyOf, , name, pt, subtypes, , cardTypes]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyName: name[0].replaceAll('’', "'"),
        copyExceptAdditive: {
          power: Number(pt[1]),
          toughness: Number(pt[2]),
          subtypes,
          cardTypes,
          keywords: [],
        },
      }),
    ),
    (b) => b,
  ),
});

/**
 * `token.copy-except-legendary-named`: "a token that's a copy of target creature, except it's a legendary Alien named Prisoner Zero" (The Eleventh Hour; CR 707.9b, 205.3,
 * 205.4a, 111.4). The copy is legendary, has the one subtype and no other, and has the name. Not read: a lower-case subtype word, more than one subtype, a second exception.
 */
export const TOKEN_COPY_EXCEPT_LEGENDARY_NAMED = defineRule<IrToken>({
  id: 'token.copy-except-legendary-named',
  family: 'token',
  leading: [],
  cites: ['CR 707.9b (Copying Objects)', 'CR 205.4a (Supertypes)', 'CR 111.4 (Tokens)'],
  examples: [
    "a token that's a copy of target creature, except it's a legendary Alien named Prisoner Zero",
  ],
  rejects: [
    "a token that's a copy of target creature, except it's a legendary Alien",
    "a token that's a copy of target creature, except it's an Alien named Prisoner Zero",
    "a token that's a copy of target creature, except it's a legendary Alien Warrior named Prisoner Zero",
  ],
  parse: node<Bare, IrToken>(
    'token.copy-except-legendary-named',
    map(
      sequence(
        ONE,
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        pattern(
          /, except it['’]s a legendary ([A-Z][a-z]+) named ([A-Z][A-Za-z]*(?: [A-Z][A-Za-z]*)*)(?![\p{L}\p{N}])/u,
        ),
      ),
      ([count, , copyOf, pt]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyLegendaryOnly: pt[1] ?? '',
        copyName: pt[2] ?? '',
      }),
    ),
    (b) => b,
  ),
});

/**
 * `token.copy-that-artifact`: "a token that's a copy of that artifact" (Mirrorworks; CR 707.2, 111.4: a token that is a copy has the copiable values of the artifact an earlier part of the ability
 * named; CR 603.7c is not involved: the binding pass makes "that artifact" the permanent the trigger is about). One token, counted with "a" or "an". Not read: another kind than artifact ("that
 * permanent", "that creature" is `token.copy-that-creature`), a rider or an exception after it, several tokens.
 */
export const TOKEN_COPY_THAT_ARTIFACT = defineRule<IrToken>({
  id: 'token.copy-that-artifact',
  family: 'token',
  leading: [],
  cites: ['CR 707.2 (Copying Objects)', 'CR 111.4 (Tokens)'],
  examples: ["a token that's a copy of that artifact", 'a token that’s a copy of that artifact'],
  rejects: [
    "a token that's a copy of that artifact, except it has haste",
    "a token that's a copy of that artifact and",
    'two tokens that are copies of that artifact',
    "a token that's a copy of that permanent",
    "a token that's a copy of that artifacts",
    "one token that's a copy of that artifact",
    "a token that's a copy of that artifact's controller",
  ],
  parse: node<Bare, IrToken>(
    'token.copy-that-artifact',
    map(
      sequence(
        ONE,
        pattern(/token that['’]s a copy of /i),
        satisfy(family<IrNoun>('noun', { only: ['noun.that-object'] }), (noun) =>
          /^that artifact$/iu.test(noun.filter.raw.trim()),
        ),
        pattern(/(?!,? except)(?! and)/iu),
      ),
      ([count, , copyOf]): Bare => ({ kind: 'token', copyOf, count }),
    ),
    (b) => b,
  ),
});

export const COPY_EXCEPT_NAME_TOKEN_RULES = [
  TOKEN_COPY_EXCEPT_LEGENDARY_NAMED,
  TOKEN_COPY_EXCEPT_NAME_ADDITIVE,
  TOKEN_COPY_THAT_ARTIFACT,
];
