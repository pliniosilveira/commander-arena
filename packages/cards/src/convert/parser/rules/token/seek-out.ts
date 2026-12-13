/**
 * `token.copy-not-legendary-adds-types`: "a token that's a copy of another target creature you control, except it isn't legendary, it's an Illusion artifact in addition to its other
 * types, and it has haste" (Reg Barclay, Fidgety Fantasist; Federation Fleet deck, group A). A copy with exceptions to its supertypes, its types and its abilities (CR 707.9b: an
 * exception is part of the copiable values of the copy; CR 205.4a: legendary is a supertype; CR 707.9a: the abilities it has besides the copied ones). The engine's `createToken` of a
 * `copyOf` with `notLegendary`, `addSubtypes`, `addTypes` and `abilities`. Read apart from `token.copy-not-legendary` (a loyalty) and `token.copy-except-additive` (a power and toughness).
 */
import { choice, literal, map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { CREATURE_TYPES } from '../noun/creature-types';
import { defineRule, family, node, spanned } from '../registry';

type Bare = Omit<IrToken, 'span' | 'rule'>;

const COPY_SOURCES = ['noun.self', 'noun.target-permanent', 'noun.it', 'noun.that-card'] as const;
const COPY_SOURCE = satisfy(family<IrNoun>('noun', { only: COPY_SOURCES }), (noun) => !noun.plural);

const CARD_TYPE_WORD = pattern(/(artifact|enchantment|creature)(?![\p{L}\p{N}])/u);

export const TOKEN_COPY_NOT_LEGENDARY_ADDS_TYPES = defineRule<IrToken>({
  id: 'token.copy-not-legendary-adds-types',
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
    'a token that’s a copy of another target creature you control, except it isn’t legendary, it’s an Illusion artifact in addition to its other types, and it has haste',
    "a token that's a copy of target creature you control, except it isn't legendary, it's a Spirit artifact in addition to its other types, and it has flying and haste",
  ],
  rejects: [
    'a token that’s a copy of target creature you control, except it isn’t legendary',
    'a token that’s a copy of target creature you control, except it isn’t legendary, it’s an Illusion artifact in addition to its other types',
    'a token that’s a copy of target creature you control, except it isn’t legendary, it’s an Illusion artifact in addition to its other types, and it has',
    'a token that’s a copy of target creature you control, except it isn’t legendary, it’s an Illusion artifact in its other types, and it has haste',
    'a token that’s a copy of target creature you control, except it’s legendary, it’s an Illusion artifact in addition to its other types, and it has haste',
    'a token that’s a copy of target creature you control, except it isn’t legendary, it’s an illusion artifact in addition to its other types, and it has haste',
    'a token that’s a copy of target creature you control, except it isn’t legendary, it’s an Illusion land in addition to its other types, and it has haste',
    'a token that’s a copy of target creature you control, except it isn’t legendary, it’s an Illusion artifact in addition to its other types, and it has flash',
    'two tokens that are copies of target creature you control, except they aren’t legendary, they’re Illusion artifacts in addition to their other types, and they have haste',
    'a token that’s a copy of those creatures, except it isn’t legendary, it’s an Illusion artifact in addition to its other types, and it has haste',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-not-legendary-adds-types',
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        pattern(/, except it isn['’]t legendary, it['’]s an? /iu),
        pattern(/[A-Z][a-z]+(?: [A-Z][a-z]+)*(?![\p{L}\p{N}])/u),
        literal(' '),
        CARD_TYPE_WORD,
        literal(' in addition to its other types, and it has '),
        KEYWORD_WORDS,
      ),
      ([count, , copyOf, , subtypes, , cardType, , keywords]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyNotLegendary: true,
        copyAddsTypes: {
          subtypes: subtypes[0].split(' '),
          cardTypes: [cardType[1] ?? ''],
          keywords,
        },
      }),
    ),
    (b) => b,
  ),
});

/**
 * `token.copy-not-legendary-adds-subtype`: "a tapped and attacking token that's a copy of another target Villain you control, except it isn't legendary and it's an Illusion in addition to
 * its other types" (Loki, the Deceiver; CR 707.9b: an exception is part of the copiable values of the copy; CR 205.4a: legendary is a supertype; CR 205.3m: the creature types the copy has
 * besides the ones it copies; CR 508.4, 110.5b: tapped and attacking). The engine's `createToken` of a `copyOf` with `notLegendary` and `addSubtypes`. Not read: another exception, a word
 * that is not a creature type, no "in addition to its other types", several tokens.
 */
export const TOKEN_COPY_NOT_LEGENDARY_ADDS_SUBTYPE = defineRule<IrToken>({
  id: 'token.copy-not-legendary-adds-subtype',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9b (Copying Objects)',
    'CR 707.2 (Copying Objects)',
    'CR 205.4a (Supertypes)',
    'CR 111.4 (Tokens)',
    'CR 508.4 (Declare Attackers Step)',
  ],
  examples: [
    'a tapped and attacking token that’s a copy of another target Villain you control, except it isn’t legendary and it’s an Illusion in addition to its other types',
    "a token that's a copy of target creature you control, except it isn't legendary and it's a Spirit in addition to its other types",
    'a tapped token that’s a copy of ~, except it isn’t legendary and it’s an Elf Warrior in addition to its other types',
  ],
  rejects: [
    'a tapped and attacking token that’s a copy of another target Villain you control, except it isn’t legendary',
    'a tapped and attacking token that’s a copy of another target Villain you control, except it isn’t legendary and it’s an Illusion',
    'a tapped and attacking token that’s a copy of another target Villain you control, except it’s legendary and it’s an Illusion in addition to its other types',
    'a tapped and attacking token that’s a copy of another target Villain you control, except it isn’t legendary and it’s an illusion in addition to its other types',
    'a tapped and attacking token that’s a copy of another target Villain you control, except it isn’t legendary and it’s an artifact in addition to its other types',
    'a tapped and attacking token that’s a copy of another target Villain you control, except it isn’t legendary and it’s an Illusion in addition to its other types and has haste',
    'two tapped and attacking tokens that are copies of another target Villain you control, except they aren’t legendary and they’re Illusions in addition to their other types',
    'a tapped and attacking token that’s a copy of those creatures, except it isn’t legendary and it’s an Illusion in addition to its other types',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-not-legendary-adds-subtype',
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        optional(choice(literal('tapped and attacking '), literal('tapped ')), null),
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        satisfy(
          map(
            pattern(
              /, except it isn['’]t legendary and it['’]s an? ([A-Z][a-z]+(?: [A-Z][a-z]+)*) in addition to its other types(?![\p{L}\p{N}])(?!\s+and(?![\p{L}\p{N}]))/u,
            ),
            (m) => (m[1] ?? '').split(' '),
          ),
          (types) => types.every((t) => CREATURE_TYPES.has(t)),
        ),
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
        copyNotLegendary: true,
        copyAddsSubtypes: subtypes,
      }),
    ),
    (b) => b,
  ),
});

/**
 * `token.copy-is-not-legendary-adds-types`: "a tapped and attacking token that's a copy of target attacking legendary creature you control other than ~, except it's not legendary and it's a
 * Synth artifact creature in addition to its other types" (Shaun, Father of Synths; CR 707.9b: an exception is part of the copiable values of the copy; CR 205.4a: legendary is a
 * supertype; CR 205.3m, 205.1b: the creature type and the card types the copy has besides the ones it copies; CR 508.4, 110.5b: tapped and attacking). The engine's `createToken` of a
 * `copyOf` with `notLegendary`, `addSubtypes` and `addTypes`. Not read: another exception, a word that is not a creature type, a card type besides artifact, enchantment and creature,
 * "isn't legendary" (`token.copy-not-legendary-adds-subtype`), no "in addition to its other types", several tokens.
 */
export const TOKEN_COPY_IS_NOT_LEGENDARY_ADDS_TYPES = defineRule<IrToken>({
  id: 'token.copy-is-not-legendary-adds-types',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9b (Copying Objects)',
    'CR 707.2 (Copying Objects)',
    'CR 205.4a (Supertypes)',
    'CR 205.1b (Type Line)',
    'CR 111.4 (Tokens)',
    'CR 508.4 (Declare Attackers Step)',
  ],
  examples: [
    "a tapped and attacking token that's a copy of target attacking legendary creature you control other than ~, except it's not legendary and it's a Synth artifact creature in addition to its other types",
    'a tapped and attacking token that’s a copy of another target creature you control, except it’s not legendary and it’s a Synth artifact creature in addition to its other types',
  ],
  rejects: [
    "a tapped and attacking token that's a copy of another target creature you control, except it's not legendary",
    "a tapped and attacking token that's a copy of another target creature you control, except it's not legendary and it's a Synth artifact creature",
    "a tapped and attacking token that's a copy of another target creature you control, except it's legendary and it's a Synth artifact creature in addition to its other types",
    "a tapped and attacking token that's a copy of another target creature you control, except it's not legendary and it's a synth artifact creature in addition to its other types",
    "a tapped and attacking token that's a copy of another target creature you control, except it's not legendary and it's a Banana artifact creature in addition to its other types",
    "a tapped and attacking token that's a copy of another target creature you control, except it's not legendary and it's a Synth land creature in addition to its other types",
    "a tapped and attacking token that's a copy of another target creature you control, except it's not legendary and it's a Synth artifact creature in addition to its other types and has haste",
    "a tapped and attacking token that's a copy of another target creature you control, except it isn't legendary and it's a Synth artifact creature in addition to its other types",
    "two tapped and attacking tokens that are copies of another target creature you control, except they're not legendary and they're Synth artifact creatures in addition to their other types",
  ],
  parse: node<Bare, IrToken>(
    'token.copy-is-not-legendary-adds-types',
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        optional(choice(literal('tapped and attacking '), literal('tapped ')), null),
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        satisfy(
          map(
            pattern(
              /, except it['’]s not legendary and it['’]s an? ([A-Z][a-z]+(?: [A-Z][a-z]+)*) ((?:artifact|enchantment)(?: creature)?|creature) in addition to its other types(?![\p{L}\p{N}])(?!\s+and(?![\p{L}\p{N}]))/u,
            ),
            (m) => ({ subtypes: (m[1] ?? '').split(' '), cardTypes: (m[2] ?? '').split(' ') }),
          ),
          ({ subtypes }) => subtypes.every((t) => CREATURE_TYPES.has(t)),
        ),
      ),
      ([count, tapped, , copyOf, added]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        ...(tapped === null
          ? {}
          : tapped === 'tapped and attacking '
            ? { tappedAndAttacking: true as const }
            : { tapped: true as const }),
        copyNotLegendary: true,
        copyAddsTypes: { subtypes: added.subtypes, cardTypes: added.cardTypes, keywords: [] },
      }),
    ),
    (b) => b,
  ),
});

export const SEEK_OUT_TOKEN_RULES = [
  TOKEN_COPY_NOT_LEGENDARY_ADDS_TYPES,
  TOKEN_COPY_NOT_LEGENDARY_ADDS_SUBTYPE,
  TOKEN_COPY_IS_NOT_LEGENDARY_ADDS_TYPES,
];
