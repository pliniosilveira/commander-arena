/**
 * `token.copy-except`: "a tapped token that's a copy of that card, except it's a 4/4 black Zombie" (Hashaton, Scarab's Fist; Hashaton deck group 5, D-382, provisional number).
 * A copy with an exception that gives the characteristics a value (CR 707.9b: the final set of values is part of the copiable values of the copy; CR 707.9d: a
 * characteristic-defining ability of the original that defines a characteristic the exception gives a value to is not copied). The engine's `createToken` of a `copyOf` with
 * `setPt`, `setColors` and `setCreatureTypes`, tapped when the words say it (CR 110.5b).
 */
import {
  choice,
  literal,
  map,
  optional,
  pattern,
  satisfy,
  separatedBy1,
  sequence,
} from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { quantity } from '../amount/index';
import { KEYWORD_WORD, KEYWORD_WORDS, keywordWordsOf } from '../keyword/list';
import { defineRule, family, node, spanned } from '../registry';

type Bare = Omit<IrToken, 'span' | 'rule'>;

const COPY_SOURCES = ['noun.self', 'noun.target-permanent', 'noun.it', 'noun.that-card'] as const;

const COPY_SOURCE = satisfy(family<IrNoun>('noun', { only: COPY_SOURCES }), (noun) => !noun.plural);

const COLOR_WORD = pattern(/(white|blue|black|red|green)(?![\p{L}\p{N}])/iu);

/** One or more colors, joined by commas and "and" ("black", "white and blue"); "colorless" is no color. */
const COLORS = choice<string[]>(
  map(pattern(/colorless(?![\p{L}\p{N}])/iu), (): string[] => []),
  satisfy(
    separatedBy1(
      map(COLOR_WORD, (m) => (m[1] ?? '').toLowerCase()),
      choice(literal(', and '), literal(', '), literal(' and ')),
    ),
    (colors) => new Set(colors).size === colors.length,
  ),
);

/** Creature types as printed: capitalized words ("Zombie", "Elf Warrior"). */
const SUBTYPES = map(pattern(/[A-Z][a-z]+(?: [A-Z][a-z]+)*(?![\p{L}\p{N}])/u), (m) =>
  m[0].split(' '),
);

export const TOKEN_COPY_EXCEPT = defineRule<IrToken>({
  id: 'token.copy-except',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9b (Copying Objects)',
    'CR 707.9d (Copying Objects)',
    'CR 707.2 (Copying Objects)',
    'CR 111.4 (Tokens)',
    'CR 110.5b (Permanent Status)',
  ],
  examples: [
    'a tapped token that’s a copy of that card, except it’s a 4/4 black Zombie',
    'a token that’s a copy of that card, except it’s a 4/4 black Zombie',
    'a token that’s a copy of target creature, except it’s a 1/1 white Spirit',
    'a tapped token that’s a copy of ~, except it’s a 2/2 blue and red Elf Wizard',
    // Sauron, the Necromancer: tapped and attacking, with a keyword.
    'a tapped and attacking token that’s a copy of that card, except it’s a 3/3 black Wraith with menace',
    'a token that’s a copy of that card, except it’s a 3/3 black Wraith with menace',
  ],
  rejects: [
    'a token that’s a copy of that card',
    'a token that’s a copy of that card, except it’s a 4/4',
    'a token that’s a copy of target creature, except it’s a 1/1',
    'a token that’s a copy of that card, except it’s black',
    'a token that’s a copy of that card, except it’s a 4/4 black Zombie in addition to its other types',
    'a token that’s a copy of that card, except it’s a 4/4 black zombie',
    'a token that’s a copy of that card, except it’s a 4/4 black Zombie and has haste',
    'a token that’s a copy of that card, except it has haste',
    'two tokens that are copies of that card, except they’re 4/4 black Zombies',
    'a tapped tapped token that’s a copy of that card, except it’s a 4/4 black Zombie',
    'a token that’s a copy of those cards, except it’s a 4/4 black Zombie',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-except',
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        // "tapped" or, since Sauron, the Necromancer, "tapped and attacking" (CR 508.4, 110.5b).
        optional(
          map(choice(literal('tapped and attacking '), literal('tapped ')), (w) => w),
          null,
        ),
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        pattern(/, except it['’]s an? (\d+)\/(\d+) /i),
        COLORS,
        literal(' '),
        SUBTYPES,
        optional(
          map(literal(' creature'), () => true as const),
          null,
        ),
        // Sauron, the Necromancer: "..., except it's a 3/3 black Wraith with menace".
        optional(
          map(sequence(literal(' with '), KEYWORD_WORDS), ([, words]) => words),
          null,
        ),
      ),
      ([count, tapped, , copyOf, pt, colors, , subtypes, , keywords]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        ...(tapped === null
          ? {}
          : tapped === 'tapped and attacking '
            ? { tappedAndAttacking: true as const }
            : { tapped: true as const }),
        copyExcept: {
          power: Number(pt[1]),
          toughness: Number(pt[2]),
          colors,
          subtypes,
          ...(keywords === null ? {} : { keywords }),
        },
      }),
    ),
    (b) => b,
  ),
});

/**
 * `token.copy-except-additive`: "a token that's a copy of target permanent, except it's a 4/4 Dragon creature with flying in addition to its other types" (Will of the Temur, issue 103; CR 707.9b:
 * the final set of values of each characteristic is part of the copiable values of the copy; CR 707.9d: a characteristic-defining ability of the original that defines the power
 * and toughness the exception gives is not copied, but one that defines a type "in addition to its other types" is). The copy has the power and toughness, the creature types
 * and the card type besides the ones it copies, and the keywords besides its abilities. The engine's `createToken` of a `copyOf` with `setPt`, `addSubtypes`, `addTypes`
 * and `abilities`. Read apart from `token.copy-except`, which says what the copy is instead of what it copies.
 */
export const TOKEN_COPY_EXCEPT_ADDITIVE = defineRule<IrToken>({
  id: 'token.copy-except-additive',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9b (Copying Objects)',
    'CR 707.9d (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 111.4 (Tokens)',
  ],
  examples: [
    'a token that’s a copy of target permanent, except it’s a 4/4 Dragon creature with flying in addition to its other types',
    'a token that’s a copy of ~, except it’s a 2/2 Elf Wizard creature in addition to its other types',
    'a token that’s a copy of that card, except it’s a 1/1 Spirit creature with flying and haste in addition to its other types',
  ],
  rejects: [
    'a token that’s a copy of target permanent, except it’s a 4/4 Dragon creature with flying',
    'a token that’s a copy of target permanent, except it’s a 4/4 Dragon with flying in addition to its other types',
    'a token that’s a copy of target permanent, except it’s a 4/4 black Dragon creature in addition to its other types',
    'a token that’s a copy of target permanent, except it’s a Dragon creature in addition to its other types',
    'a token that’s a copy of target permanent, except it’s a 4/4 dragon creature in addition to its other types',
    'a token that’s a copy of target permanent, except it’s a 4/4 Dragon creature with flash in addition to its other types',
    'a token that’s a copy of target permanent, except it’s a 4/4 Dragon creature with flying in addition to its other types and it has haste',
    'a token that’s a copy of those cards, except it’s a 4/4 Dragon creature in addition to its other types',
    'two tokens that are copies of target permanent, except they’re 4/4 Dragon creatures in addition to their other types',
    'a tapped tapped token that’s a copy of target permanent, except it’s a 4/4 Dragon creature in addition to its other types',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-except-additive',
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        optional(
          map(literal('tapped '), () => true as const),
          null,
        ),
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        pattern(/, except it['’]s an? (\d+)\/(\d+) /i),
        SUBTYPES,
        literal(' creature'),
        optional(
          map(sequence(literal(' with '), keywordWordsOf(KEYWORD_WORD)), ([, words]) => words),
          null,
        ),
        literal(' in addition to its other types'),
      ),
      ([count, tapped, , copyOf, pt, subtypes, , keywords]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        ...(tapped === null ? {} : { tapped }),
        copyExceptAdditive: {
          power: Number(pt[1]),
          toughness: Number(pt[2]),
          subtypes,
          cardTypes: ['creature'],
          keywords: keywords ?? [],
        },
      }),
    ),
    (b) => b,
  ),
});

/**
 * `token.copy-except-additive-colored`: "a token that's a copy of that card, except it's a 3/3 black Zombie creature in addition to its other types" (Anikthea, Hand of Erebos; CR 707.9b: the
 * final set of values of each characteristic is part of the copiable values of the copy; CR 707.9d: a characteristic-defining ability that defines the power and toughness or the color
 * the exception gives is not copied). `token.copy-except-additive` with a color: the copy is exactly that color, instead of its other colors, and has the power and toughness, the creature
 * types and the card type besides the ones it copies. The engine's `createToken` of a `copyOf` with `setPt`, `setColors`, `addSubtypes` and `addTypes`.
 */
export const TOKEN_COPY_EXCEPT_ADDITIVE_COLORED = defineRule<IrToken>({
  id: 'token.copy-except-additive-colored',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9b (Copying Objects)',
    'CR 707.9d (Copying Objects)',
    'CR 111.4 (Tokens)',
    'CR 105.1 (Colors)',
  ],
  examples: [
    'a token that’s a copy of that card, except it’s a 3/3 black Zombie creature in addition to its other types',
    'a token that’s a copy of target permanent, except it’s a 2/2 white and blue Elf Wizard creature in addition to its other types',
  ],
  rejects: [
    'a token that’s a copy of that card, except it’s a 3/3 black Zombie creature',
    'a token that’s a copy of that card, except it’s a 3/3 black Zombie in addition to its other types',
    'a token that’s a copy of that card, except it’s a 3/3 Zombie creature in addition to its other types',
    'a token that’s a copy of that card, except it’s a 3/3 black zombie creature in addition to its other types',
    'a token that’s a copy of that card, except it’s a 3/3 black Zombie creature in addition to its other types and has haste',
    'a token that’s a copy of those cards, except it’s a 3/3 black Zombie creature in addition to its other types',
    'two tokens that are copies of that card, except they’re 3/3 black Zombie creatures in addition to their other types',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-except-additive-colored',
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        pattern(/, except it['’]s an? (\d+)\/(\d+) /i),
        COLORS,
        literal(' '),
        SUBTYPES,
        literal(' creature in addition to its other types'),
      ),
      ([count, , copyOf, pt, colors, , subtypes]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyExceptAdditive: {
          power: Number(pt[1]),
          toughness: Number(pt[2]),
          subtypes,
          cardTypes: ['creature'],
          keywords: [],
          colors,
        },
      }),
    ),
    (b) => b,
  ),
});

/**
 * `token.copy-not-legendary-adds-color`: "a token that's a copy of that creature, except it's not legendary and it's a 2/2 black Zombie in addition to its other colors and types"
 * (Ratadrabik of Urborg; CR 707.9b, 205.4a, 205.1b). The engine's `createToken` of a `copyOf` with `notLegendary`, `setPt`, `addColors` and `addSubtypes`. Not read: several tokens,
 * another exception, no color, no "colors and types".
 */
export const TOKEN_COPY_NOT_LEGENDARY_ADDS_COLOR = defineRule<IrToken>({
  id: 'token.copy-not-legendary-adds-color',
  family: 'token',
  leading: [],
  cites: ['CR 707.9b (Copying Objects)', 'CR 707.9d (Copying Objects)', 'CR 205.4a (Supertypes)'],
  examples: [
    'a token that’s a copy of that creature, except it’s not legendary and it’s a 2/2 black Zombie in addition to its other colors and types',
  ],
  rejects: [
    'a token that’s a copy of that creature, except it’s a 2/2 black Zombie in addition to its other colors and types',
    'a token that’s a copy of that creature, except it’s not legendary and it’s a 2/2 black Zombie in addition to its other types',
    'a token that’s a copy of that creature, except it’s not legendary and it’s a 2/2 Zombie in addition to its other colors and types',
    'two tokens that are copies of that creature, except they’re not legendary and they’re 2/2 black Zombies in addition to their other colors and types',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-not-legendary-adds-color',
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        pattern(/token that['’]s a copy of /i),
        satisfy(
          family<IrNoun>('noun', { only: ['noun.that-object', 'noun.target-permanent'] }),
          (noun) => !noun.plural,
        ),
        pattern(/, except it(?:['’]s not| isn['’]t) legendary and it['’]s an? (\d+)\/(\d+) /i),
        COLORS,
        literal(' '),
        SUBTYPES,
        literal(' in addition to its other colors and types'),
      ),
      ([count, , copyOf, pt, colors, , subtypes]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyNotLegendary: true,
        copyExceptAdditive: {
          power: Number(pt[1]),
          toughness: Number(pt[2]),
          subtypes,
          cardTypes: [],
          keywords: [],
          addColors: colors,
        },
      }),
    ),
    (b) => b,
  ),
});

/**
 * `token.copies-except-additive`: "two tokens that are copies of target noncreature permanent, except they're 3/3 Dragon creatures in addition to their other types, and they have flying"
 * (Astral Dragon; CR 707.9b: the final set of values of each characteristic is part of the copiable values of the copies; CR 111.4: the tokens). The plural of
 * `token.copy-except-additive`: the same engine reading (`createToken` of a `copyOf` with `setPt`, `addSubtypes`, `addTypes` and `abilities`), for two or more tokens, the keywords after
 * the types as their own clause. Not read: one token, no keywords, keywords before the types, another number word than a count of two or more.
 */
export const TOKEN_COPIES_EXCEPT_ADDITIVE = defineRule<IrToken>({
  id: 'token.copies-except-additive',
  family: 'token',
  leading: [],
  cites: ['CR 707.9b (Copying Objects)', 'CR 707.9d (Copying Objects)', 'CR 111.4 (Tokens)'],
  examples: [
    'two tokens that are copies of target permanent, except they’re 3/3 Dragon creatures in addition to their other types, and they have flying',
    'two tokens that are copies of ~, except they’re 2/2 Elf Wizard creatures in addition to their other types, and they have flying and haste',
  ],
  rejects: [
    'a token that are copies of target permanent, except they’re 3/3 Dragon creatures in addition to their other types, and they have flying',
    'two tokens that are copies of target permanent, except they’re 3/3 Dragon creatures in addition to their other types',
    'two tokens that are copies of target permanent, except they’re 3/3 Dragon creatures, and they have flying',
    'two tokens that are copies of target permanent, except they’re 3/3 Dragon creatures in addition to their other types, and they have flash',
    'two tokens that are copies of target permanent, except they’re 3/3 dragon creatures in addition to their other types, and they have flying',
    'two tokens that are copies of those cards, except they’re 3/3 Dragon creatures in addition to their other types, and they have flying',
    'two tokens that are copies of target permanent, except they’re 3/3 Dragon creatures in addition to their other types, and they have flying and',
  ],
  parse: node<Bare, IrToken>(
    'token.copies-except-additive',
    map(
      sequence(
        map(
          spanned(satisfy(quantity, (n) => n >= 2)),
          ({ value, span }): IrAmount => ({ kind: 'number', value, span }),
        ),
        pattern(/ tokens that are copies of /i),
        COPY_SOURCE,
        pattern(/, except they['’]re (\d+)\/(\d+) /i),
        SUBTYPES,
        literal(' creatures in addition to their other types, and they have '),
        keywordWordsOf(KEYWORD_WORD),
      ),
      ([count, , copyOf, pt, subtypes, , keywords]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyExceptAdditive: {
          power: Number(pt[1]),
          toughness: Number(pt[2]),
          subtypes,
          cardTypes: ['creature'],
          keywords,
        },
      }),
    ),
    (b) => b,
  ),
});

/**
 * `token.copies-half-pt`: "two tokens that are copies of that creature, except their power is half that creature's power and their toughness is half that creature's toughness. Round up each
 * time" (Saw in Half; CR 707.9b: an exception of a copy; CR 107.1a: rounded up; CR 608.2h: the numbers the creature had as it last was). The tokens copy the creature an earlier instruction of
 * the text named ("that creature", resolved by the binding pass). The engine's `copyOf` with `halfPt`. Not read: one token, another creature than "that creature", only the power or only
 * the toughness, "round down", no rounding words, another exception.
 */
export const TOKEN_COPIES_HALF_PT = defineRule<IrToken>({
  id: 'token.copies-half-pt',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9b (Copying Objects)',
    'CR 107.1a (Numbers and Symbols)',
    'CR 608.2h (Resolving Spells and Abilities)',
    'CR 111.4 (Tokens)',
  ],
  examples: [
    "two tokens that are copies of that creature, except their power is half that creature's power and their toughness is half that creature's toughness. Round up each time",
  ],
  rejects: [
    "a token that's a copy of that creature, except its power is half that creature's power and its toughness is half that creature's toughness. Round up each time",
    "two tokens that are copies of that creature, except their power is half that creature's power. Round up each time",
    "two tokens that are copies of that creature, except their power is half that creature's power and their toughness is half that creature's toughness. Round down each time",
    "two tokens that are copies of that creature, except their power is half that creature's power and their toughness is half that creature's toughness",
    "two tokens that are copies of target creature, except their power is half that creature's power and their toughness is half that creature's toughness. Round up each time",
    "two tokens that are copies of that creature, except their power is half that creature's toughness and their toughness is half that creature's power. Round up each time",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      map(
        spanned(satisfy(quantity, (n) => n >= 2)),
        ({ value, span }): IrAmount => ({ kind: 'number', value, span }),
      ),
      pattern(/ tokens that are copies of /iu),
      family<IrNoun>('noun', { only: ['noun.that-object'] }),
      pattern(
        /, except their power is half that creature['’]s power and their toughness is half that creature['’]s toughness\. Round up each time(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [count, , copyOf] = r.value;
    const token: IrToken = {
      kind: 'token',
      copyOf,
      copyHalfPt: true,
      count,
      span: { start: pos, end: r.pos },
      rule: 'token.copies-half-pt',
    };
    return { ok: true, value: token, pos: r.pos };
  },
});

/**
 * `token.copy-except-added-colors`: "a token that's a copy of another target creature you control, except it's a 1/1 red Balloon creature in addition to its other colors and types and
 * it has flying and haste" (The Jolly Balloon Man; CR 707.9b, 707.9d, 111.4): the copy keeps its colors and types and gets these besides, has this power and toughness and these
 * keywords. The engine's `createToken` of a `copyOf` with `setPt`, `addColors`, `addSubtypes`, `addTypes` and `abilities`. Not read: no color, "and types" alone, no keywords.
 */
export const TOKEN_COPY_EXCEPT_ADDED_COLORS = defineRule<IrToken>({
  id: 'token.copy-except-added-colors',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9b (Copying Objects)',
    'CR 707.9d (Copying Objects)',
    'CR 111.4 (Tokens)',
    'CR 105.1 (Colors)',
  ],
  examples: [
    'a token that’s a copy of another target creature you control, except it’s a 1/1 red Balloon creature in addition to its other colors and types and it has flying and haste',
  ],
  rejects: [
    'a token that’s a copy of another target creature you control, except it’s a 1/1 red Balloon creature in addition to its other types and it has flying and haste',
    'a token that’s a copy of another target creature you control, except it’s a 1/1 Balloon creature in addition to its other colors and types and it has flying',
    'a token that’s a copy of another target creature you control, except it’s a 1/1 colorless Balloon creature in addition to its other colors and types and it has flying',
    'a token that’s a copy of another target creature you control, except it’s a 1/1 red Balloon creature in addition to its other colors and types',
    'two tokens that are copies of another target creature you control, except they’re 1/1 red Balloon creatures in addition to their other colors and types and they have flying',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-except-added-colors',
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        pattern(/, except it['’]s an? (\d+)\/(\d+) /i),
        satisfy(COLORS, (colors) => colors.length > 0),
        literal(' '),
        SUBTYPES,
        literal(' creature in addition to its other colors and types and it has '),
        keywordWordsOf(KEYWORD_WORD),
      ),
      ([count, , copyOf, pt, colors, , subtypes, , keywords]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyExceptAdditive: {
          power: Number(pt[1]),
          toughness: Number(pt[2]),
          subtypes,
          cardTypes: ['creature'],
          keywords,
          addColors: colors,
        },
      }),
    ),
    (b) => b,
  ),
});
