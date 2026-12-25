/**
 * Token copies of the Aetherdrift energy deck (issue 105): "a token that's a copy of target permanent you control, except it's a 5/5 artifact creature in addition to its other types and has
 * haste" (Saheeli, Radiant Creator; CR 707.9b: the final set of values of each characteristic is part of the copiable values of the copy; CR 707.9d: a characteristic-defining ability that
 * defines the power and toughness the exception gives is not copied). The same engine reading as `token.copy-except-additive`, with card types and no creature type of its own.
 */
import { isNonCreatureSubtype, subtypeFitsTypes } from '@commander-arena/engine';
import { choice, literal, map, type Parser, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrQuotedAbility, IrToken } from '../../ir/types';
import { KEYWORD_WORD, keywordWordsOf } from '../keyword/list';
import { defineRule, family, node, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';

type Bare = Omit<IrToken, 'span' | 'rule'>;

const COPY_SOURCE = satisfy(
  family<IrNoun>('noun', {
    only: ['noun.self', 'noun.target-permanent', 'noun.it', 'noun.that-card'],
  }),
  (noun) => !noun.plural,
);

/** The card types the copy has besides its own: "artifact creature" (the creature last, as a card's type line writes them). */
const ADDED_TYPES = choice(
  map(literal('artifact creature'), () => ['artifact', 'creature']),
  map(literal('enchantment creature'), () => ['enchantment', 'creature']),
);

/** A creature card (any card) of your graveyard, which the copy rules above do not name (Feldon of the Third Path). */
const GRAVEYARD_COPY_SOURCE = satisfy(
  family<IrNoun>('noun', { only: ['noun.target-cards-in-your-graveyard'] }),
  (noun) => !noun.plural,
);

export const TOKEN_COPY_EXCEPT_ADDITIVE_TYPES = defineRule<IrToken>({
  id: 'token.copy-except-additive-types',
  family: 'token',
  leading: [],
  cites: ['CR 707.9b (Copying Objects)', 'CR 707.9d (Copying Objects)', 'CR 111.4 (Tokens)'],
  examples: [
    'a token that’s a copy of target permanent, except it’s a 5/5 artifact creature in addition to its other types',
    'a token that’s a copy of target permanent, except it’s a 5/5 artifact creature in addition to its other types and has haste',
    'a token that’s a copy of ~, except it’s a 2/2 enchantment creature in addition to its other types and has flying',
  ],
  rejects: [
    'a token that’s a copy of target permanent, except it’s a 5/5 artifact creature',
    'a token that’s a copy of target permanent, except it’s a 5/5 artifact creature in addition to its other types and has flash',
    'a token that’s a copy of target permanent, except it’s a 5/5 artifact in addition to its other types',
    'a token that’s a copy of target permanent, except it’s a 5/5 Dragon creature in addition to its other types',
    'a token that’s a copy of target permanent, except it’s a 5/5 artifact creature in addition to its other types and it has haste',
    'two tokens that are copies of target permanent, except they’re 5/5 artifact creatures in addition to their other types',
    'a token that’s a copy of those cards, except it’s a 5/5 artifact creature in addition to its other types',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-except-additive-types',
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        pattern(/, except it['’]s an? (\d+)\/(\d+) /i),
        ADDED_TYPES,
        literal(' in addition to its other types'),
        choice(
          map(sequence(literal(' and has '), keywordWordsOf(KEYWORD_WORD)), ([, words]) => words),
          map(literal(''), (): string[] => []),
        ),
      ),
      ([count, , copyOf, pt, cardTypes, , keywords]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyExceptAdditive: {
          power: Number(pt[1]),
          toughness: Number(pt[2]),
          subtypes: [],
          cardTypes,
          keywords,
        },
      }),
    ),
    (b) => b,
  ),
});

/**
 * `token.copy-except-set-types`: "a token that's a copy of that card, except it's an artifact and it loses all other card types" (Espers to Magicite; CR 707.9b: the final set of values of each
 * characteristic is part of the copiable values of the copy). The copy has the one card type the words name and none of the ones it copies. The engine's `createToken` of a `copyOf` with
 * `setTypes`. Not read: a power and toughness, a color, a creature type, "in addition to its other types" (the additive rules), more than one type, a keyword, another rider.
 */
export const TOKEN_COPY_EXCEPT_SET_TYPES = defineRule<IrToken>({
  id: 'token.copy-except-set-types',
  family: 'token',
  leading: [],
  cites: ['CR 707.9b (Copying Objects)', 'CR 111.4 (Tokens)'],
  examples: [
    'a token that’s a copy of that card, except it’s an artifact and it loses all other card types',
    'a token that’s a copy of that card, except it’s an enchantment and it loses all other card types',
  ],
  rejects: [
    'a token that’s a copy of that card, except it’s an artifact',
    'a token that’s a copy of that card, except it’s an artifact in addition to its other types',
    'a token that’s a copy of that card, except it’s an artifact and it loses all other card types and has haste',
    'a token that’s a copy of that card, except it’s an artifact creature and it loses all other card types',
    'a token that’s a copy of that card, except it’s a 4/4 artifact and it loses all other card types',
    'a token that’s a copy of that card, except it’s an artifact and it loses all other creature types',
    'two tokens that are copies of that card, except they’re artifacts and they lose all other card types',
    'a token that’s a copy of those cards, except it’s an artifact and it loses all other card types',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-except-set-types',
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        pattern(/token that['’]s a copy of /i),
        COPY_SOURCE,
        pattern(
          /, except it['’]s an? (artifact|enchantment) and it loses all other card types(?![\p{L}\p{N}])/iu,
        ),
      ),
      ([count, , copyOf, type]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copySetTypes: [(type[1] ?? '').toLowerCase()],
      }),
    ),
    (b) => b,
  ),
});

/** What the copy is made of: "that creature" of the trigger (the binding pass resolves it as it does "it"), or one permanent the words name. */
const THAT_CREATURE_OR_SOURCE = choice(
  COPY_SOURCE,
  satisfy(family<IrNoun>('noun', { only: ['noun.that-object'] }), (noun) =>
    /^that creature$/iu.test(noun.filter.raw.trim()),
  ),
);

/**
 * `token.copy-except-adds-card-type`: "a token that's a copy of target creature card in your graveyard, except it's an artifact in addition to its other types" (Feldon of the Third Path; CR 707.9b:
 * an exception is part of the copiable values of the copy; CR 707.2: the copiable values of a card in a graveyard are the ones it has as printed; CR 205.1b: a card type added to the others).
 * The engine's `createToken` of a `copyOf` with `addTypes`: no power and toughness, creature type, keyword or other rider of its own. The source is a permanent or a card of the controller's graveyard, or
 * "that creature" of the trigger, after which the comma may be missing ("a copy of that creature except it's an artifact ...", Faerie Artisans).
 */
export const TOKEN_COPY_EXCEPT_ADDS_CARD_TYPE = defineRule<IrToken>({
  id: 'token.copy-except-adds-card-type',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9b (Copying Objects)',
    'CR 707.2 (Copying Objects)',
    'CR 205.1b (Card Types)',
    'CR 111.4 (Tokens)',
  ],
  examples: [
    'a token that’s a copy of target creature card in your graveyard, except it’s an artifact in addition to its other types',
    "a token that's a copy of target creature card in your graveyard, except it's an artifact in addition to its other types",
    'a token that’s a copy of target creature you control, except it’s an enchantment in addition to its other types',
    'a token that’s a copy of that creature except it’s an artifact in addition to its other types',
  ],
  rejects: [
    'a token that’s a copy of target creature card in your graveyard, except it’s an artifact',
    'a token that’s a copy of target creature card in your graveyard, except it’s an artifact in addition to its other types and has haste',
    'a token that’s a copy of target creature card in your graveyard, except it’s an artifact creature in addition to its other types',
    'a token that’s a copy of target creature card in your graveyard, except it’s a Golem artifact in addition to its other types',
    'a token that’s a copy of target creature card in your graveyard, except it’s a land in addition to its other types',
    'a token that’s a copy of target creature card in your graveyard, except it’s an artifact in addition to its other types.',
    'a token that’s a copy of target creature card in a graveyard, except it’s an artifact in addition to its other types',
    'two tokens that are copies of target creature card in your graveyard, except they’re artifacts in addition to their other types',
    'a token that’s a copy of two target creature cards in your graveyard, except it’s an artifact in addition to its other types',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-except-adds-card-type',
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        pattern(/token that['’]s a copy of /i),
        choice(GRAVEYARD_COPY_SOURCE, THAT_CREATURE_OR_SOURCE),
        pattern(
          /,? except it['’]s an? (artifact|enchantment) in addition to its other types(?![\p{L}\p{N}])(?!\s+and(?![\p{L}\p{N}]))/iu,
        ),
      ),
      ([count, , copyOf, type]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyAddsTypes: { subtypes: [], cardTypes: [(type[1] ?? '').toLowerCase()], keywords: [] },
      }),
    ),
    (b) => b,
  ),
});

/** The ability in quotes the copy has besides the ones it copies (CR 707.9a): an activated or a triggered ability, its own. */
const QUOTED: Parser<IrQuotedAbility> = (ctx, pos) => readQuotedAbility(ctx, pos, { mana: false });

/**
 * `token.copy-except-set-types-quoted`: "a token that's a copy of that creature, except it's a Food artifact with \"{2}, {T}, Sacrifice ~: You gain 3 life,\" and it loses all other card
 * types" (Shelob, Child of Ungoliant; CR 707.9b: the final set of values of each characteristic is part of the copiable values of the copy; CR 707.9a: the ability the exception gives is one
 * more of the copy; CR 205.1a: the creature types go with the card type creature). The copy has exactly the one card type the words name, the subtype of that type they name besides the
 * ones it keeps, and the quoted ability besides the ones it copies. The engine's `createToken` of a `copyOf` with `setTypes`, `addSubtypes` and `abilities`. Not read: a creature type, more than
 * one card type or subtype, a keyword instead of the quote, a quote that is not an activated or a triggered ability, several tokens.
 */
export const TOKEN_COPY_EXCEPT_SET_TYPES_QUOTED = defineRule<IrToken>({
  id: 'token.copy-except-set-types-quoted',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 205.1a (Type Line)',
    'CR 111.4 (Tokens)',
  ],
  examples: [
    'a token that’s a copy of that creature, except it’s a Food artifact with "{2}, {T}, Sacrifice ~: You gain 3 life," and it loses all other card types',
    'a token that’s a copy of target creature, except it’s a Clue artifact with "{2}, Sacrifice ~: Draw a card." and it loses all other card types',
  ],
  rejects: [
    'a token that’s a copy of that creature, except it’s a Food artifact with "{2}, {T}, Sacrifice ~: You gain 3 life,"',
    'a token that’s a copy of that creature, except it’s a Food artifact with "{2}, {T}, Sacrifice ~: You gain 3 life," in addition to its other types',
    'a token that’s a copy of that creature, except it’s a Spider artifact with "{2}, {T}, Sacrifice ~: You gain 3 life," and it loses all other card types',
    'a token that’s a copy of that creature, except it’s a Food enchantment with "{2}, {T}, Sacrifice ~: You gain 3 life," and it loses all other card types',
    'a token that’s a copy of that creature, except it’s a Food Clue artifact with "{2}, {T}, Sacrifice ~: You gain 3 life," and it loses all other card types',
    'a token that’s a copy of that creature, except it’s a Food artifact creature with "{2}, {T}, Sacrifice ~: You gain 3 life," and it loses all other card types',
    'a token that’s a copy of that creature, except it’s a Food artifact with flying and it loses all other card types',
    'a token that’s a copy of that permanent, except it’s a Food artifact with "{2}, {T}, Sacrifice ~: You gain 3 life," and it loses all other card types',
    'two tokens that are copies of that creature, except they’re Food artifacts with "{2}, {T}, Sacrifice ~: You gain 3 life," and they lose all other card types',
  ],
  parse: node<Bare, IrToken>(
    'token.copy-except-set-types-quoted',
    map(
      satisfy(
        sequence(
          map(
            spanned(pattern(/an? /i)),
            ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
          ),
          pattern(/token that['’]s a copy of /i),
          THAT_CREATURE_OR_SOURCE,
          pattern(/, except it['’]s an? ([A-Z][a-z]+) (artifact|enchantment|land) with /u),
          QUOTED,
          pattern(/ and it loses all other card types(?![\p{L}\p{N}])/iu),
        ),
        ([, , , words]) =>
          isNonCreatureSubtype(words[1] ?? '') &&
          subtypeFitsTypes(words[1] ?? '', [(words[2] ?? '').toLowerCase()]),
      ),
      ([count, , copyOf, words, quoted]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copySetTypes: [(words[2] ?? '').toLowerCase()],
        copyAddsSubtypes: [words[1] ?? ''],
        copyAbilities: [quoted],
      }),
    ),
    (b) => b,
  ),
});
