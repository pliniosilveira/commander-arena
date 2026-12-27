/**
 * `noun.library-card`: what a library search looks for (CR 701.23): "a basic land card", "a Forest
 * card", "a Plains, Island, Swamp, or Mountain card", "an artifact or enchantment card", "a card",
 * "up to two basic land cards". The searcher chooses among the cards that match (CR 701.23a), so
 * the noun is `a`, never a target. Card types, supertypes and colors are lowercase in Oracle text
 * and subtypes are capitalized (CR 205.3, as the cards are printed), so a capitalized word before
 * "card" is a subtype; a choice joins types or subtypes with "or" and is read without modifiers
 * (the same ambiguity as "tapped creature or planeswalker").
 */
import { BASIC_LAND_TYPES } from '@commander-arena/engine';
import {
  choice,
  fail,
  literal,
  many,
  map,
  type Parser,
  pattern,
  quiet,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, node, spanned } from '../registry';
import { CREATURE_TYPES, creatureTypeOf, MULTIWORD_FORMS } from './creature-types';
import {
  BOUNDARY,
  CARD_TYPES,
  type FilterParts,
  KEYWORD_SUFFIX,
  type KeywordSuffix,
  MODIFIER,
  NO_PARTS,
  PERMANENT_CARD_TYPES,
  permanentPhrase,
  toFilter,
  typeWords,
  withColorPrefix,
} from './phrases';

/** A subtype as written on a card: one capitalized word ("Forest", "Aura"), CR 205.3b. */
const SUBTYPE_WORD = '[A-Z][a-z]+(?:-[A-Z][a-z]+)?';
const ONE_SUBTYPE = map(pattern(new RegExp(`${SUBTYPE_WORD}${BOUNDARY}`, 'u')), (m) => m[0]);
/** A subtype, the two-word creature type ("Time Lord", CR 205.3m) read first. */
const SUBTYPE: Parser<string> = choice(
  map(
    pattern(new RegExp(`(?:${MULTIWORD_FORMS.join('|')})${BOUNDARY}`, 'iu')),
    (m) => creatureTypeOf(m[0]) ?? m[0],
  ),
  ONE_SUBTYPE,
);
/**
 * Radioactive Spider (CR 205.3a, 205.3m): "a Spider Hero card": two or more creature types said one after the other are a card that has all
 * of them. Only creature types are read this way, so a run of other capitalized words is not taken for subtypes.
 */
const CREATURE_SUBTYPES: Parser<string[]> = (ctx, pos) => {
  const r = pattern(new RegExp(`${SUBTYPE_WORD}(?: ${SUBTYPE_WORD})+${BOUNDARY}`, 'u'))(ctx, pos);
  if (!r.ok) return r;
  const words = r.value[0].split(' ');
  if (!words.every((w) => CREATURE_TYPES.has(w)) || new Set(words).size !== words.length) {
    return fail(ctx, pos);
  }
  return { ok: true, value: words, pos: r.pos };
};
/** A card type, lowercase as in Oracle text. */
const TYPE_WORD = `(?:${CARD_TYPES})`;

/**
 * "A or B" and "A, B, or C" over single words of one kind (types, or subtypes), at least two:
 * two are joined by " or ", more by commas with ", or " before the last.
 */
function choiceOf(word: string): Parser<string[]> {
  const first = map(pattern(new RegExp(`${word}${BOUNDARY}`, 'u')), (m) => m[0]);
  // One pattern per item: a word that does not fit fails where its separator began.
  const next = pattern(new RegExp(`(, or | or |, )(${word}${BOUNDARY})`, 'u'));
  return (ctx, pos) => {
    const head = first(ctx, pos);
    if (!head.ok) return head;
    const rest = many(map(next, (m) => ({ sep: m[1] ?? '', w: m[2] ?? '' })))(ctx, head.pos);
    if (!rest.ok) return rest;
    const last = rest.value[rest.value.length - 1];
    if (last === undefined) return fail(ctx, pos);
    const words = [head.value, ...rest.value.map((i) => i.w)];
    const shaped =
      rest.value.slice(0, -1).every((i) => i.sep === ', ') &&
      (rest.value.length > 1 ? last.sep === ', or ' : last.sep === ' or ');
    if (!shaped || new Set(words).size !== words.length) return fail(ctx, pos);
    return { ok: true, value: words, pos: rest.pos };
  };
}

/** " card" after a word, or "card" right after a modifier or the article (which end in a space). */
const CARD_WORD = (plural: boolean, spaced = true) =>
  pattern(new RegExp(`${spaced ? ' ' : ''}card${plural ? 's' : ''}${BOUNDARY}`, 'iu'));

/**
 * What may follow "card" of a library phrase (D-261, D-262): " that shares a creature type with it" (one card, the creature of the trigger: CR 205.3m, 603.10a) and
 * " that share a land type" (cards found together: CR 205.3i). Nothing otherwise.
 */
function sharedSuffix(
  plural: boolean,
): Parser<
  Pick<
    IrFilter,
    | 'sharesCreatureTypeWithIt'
    | 'sharesCreatureTypeWithSacrificed'
    | 'sharedLandType'
    | 'sharesColorWith'
  >
> {
  return (ctx, pos) => {
    // Ringsight (CR 105.1, 109.4): " that shares a color with a legendary creature you control", one card and the permanents of the player ("you control" is said).
    if (!plural) {
      const color = quiet(
        sequence(literal(' that shares a color with '), pattern(/an? /iu), permanentPhrase(false)),
      )(ctx, pos);
      if (color.ok) {
        const permanents = color.value[2];
        if (permanents.controller !== 'you') return fail(ctx, pos);
        return { ok: true, value: { sharesColorWith: permanents }, pos: color.pos };
      }
    }
    // Quiet: the words are optional, so their absence is no failure of the line (the diagnostics keep the position they had).
    const r = quiet(
      pattern(
        new RegExp(
          plural
            ? ` that share a land type${BOUNDARY}`
            : // Descendants' Fury (CR 701.21a): "with the sacrificed creature", the permanent an earlier sacrifice of the text sacrificed.
              ` that shares a creature type with (it|the sacrificed creature)${BOUNDARY}`,
          'u',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return { ok: true, value: {}, pos };
    return {
      ok: true,
      value: plural
        ? { sharedLandType: true as const }
        : r.value[1] === 'it'
          ? { sharesCreatureTypeWithIt: true as const }
          : { sharesCreatureTypeWithSacrificed: true as const },
      pos: r.pos,
    };
  };
}

/**
 * " named God-Pharaoh's Gift" after "a card" (issue 104, CR 201.2): the exact name of the card to find, up to the words that go on with the instruction (" and put ...", ", put ...",
 * ", reveal ..."). A name is capitalised words, possibly with a comma, an apostrophe or a hyphen ("Regna, the Redeemer"). Only for one card: a search for a quantity of cards of a
 * name is not built.
 */
const NAMED_SUFFIX =
  / named (\p{Lu}[\p{L}'’-]*(?:,? [\p{L}'’-]+)*?)(?= and put (?:it|that card) |, put |, reveal |$)/u;

/**
 * " named ~" after "card" or "cards" (Squadron Hawk, Tempest Hawk, CR 201.2): the cards found have the name of the card the text is on. The parser does not know that name, so the filter
 * says `namedSelf` and the search lowering gives it the name of the card (the tilde is the card's whole name only when the card has no shorter name for it). One card or "up to N" cards.
 */
const NAMED_SELF_SUFFIX = / named ~(?=, put |, reveal |$)/u;

/**
 * "<what> cards and/or <what> cards" (Map the Frontier, CR 701.23a): plural cards that are of either kind, or of both at once across the cards found; each kind is a card
 * phrase of its own ("basic land cards and/or Desert cards"). Each card found is any one of the kinds, so the filter is their choice (CR 205.4g, 205.3i).
 */
function libraryAndOr(ctx: Parameters<Parser<IrFilter>>[0], pos: number) {
  const first = libraryPhraseOne(true)(ctx, pos);
  if (!first.ok) return first;
  const joined = literal(' and/or ')(ctx, first.pos);
  if (!joined.ok) return joined;
  const second = libraryPhraseOne(true)(ctx, joined.pos);
  if (!second.ok) return second;
  const base = toFilter('library', NO_PARTS, ctx.text.slice(pos, second.pos));
  return {
    ok: true as const,
    value: { ...base, card: true, anyOf: [first.value, second.value] },
    pos: second.pos,
  };
}

/** The filter of "<what> card(s)", with the library as its zone (CR 401.1) and no owner. */
export function libraryPhrase(plural: boolean): Parser<IrFilter> {
  // Sunforger (CR 105.1, 701.23a): "a red or white instant card": colors joined with "or" before the card words are a card of at least one of them.
  const one = withColorPrefix(libraryPhraseOne(plural));
  if (!plural) return one;
  return (ctx, pos) => {
    const both = libraryAndOr(ctx, pos);
    return both.ok ? both : one(ctx, pos);
  };
}

function libraryPhraseOne(plural: boolean): Parser<IrFilter> {
  const cardWord = CARD_WORD(plural);
  return (ctx, pos) => {
    // A choice first: it starts like a single type or subtype.
    const types = sequence(choiceOf(TYPE_WORD), cardWord)(ctx, pos);
    if (types.ok) {
      const base = toFilter('library', NO_PARTS, ctx.text.slice(pos, types.pos));
      const anyOf = types.value[0].map((t): IrFilter => ({ types: [t], raw: t }));
      return { ok: true, value: { ...base, card: true, anyOf }, pos: types.pos };
    }
    // Magda, Brazen Outlaw (CR 701.23a, 205.3): "an artifact or Dragon card": card types and subtypes in one choice (lowercase words are types, capitalized words are subtypes), at least one of each.
    const mixed = sequence(choiceOf(`(?:${TYPE_WORD}|${SUBTYPE_WORD})`), cardWord)(ctx, pos);
    if (mixed.ok) {
      const words = mixed.value[0];
      const isType = (w: string): boolean => /^[a-z]/u.test(w);
      if (words.some(isType) && !words.every(isType)) {
        const base = toFilter('library', NO_PARTS, ctx.text.slice(pos, mixed.pos));
        const anyOf = words.map(
          (w): IrFilter => (isType(w) ? { types: [w], raw: w } : { subtypes: [w], raw: w }),
        );
        return { ok: true, value: { ...base, card: true, anyOf }, pos: mixed.pos };
      }
    }
    // "a basic Mountain, Forest, or Plains card" (D-177): the supertype is said once for the whole list (CR 205.4: basic is a supertype, so every
    // card found is a basic land of one of the types).
    const basic = literal('basic ')(ctx, pos);
    const listAt = basic.ok ? basic.pos : pos;
    const subtypes = sequence(choiceOf(SUBTYPE_WORD), cardWord)(ctx, listAt);
    if (subtypes.ok) {
      const base = toFilter(
        'library',
        basic.ok ? { ...NO_PARTS, supertypes: ['basic'] } : NO_PARTS,
        ctx.text.slice(pos, subtypes.pos),
      );
      const anyOf = subtypes.value[0].map((s): IrFilter => ({ subtypes: [s], raw: s }));
      return { ok: true, value: { ...base, card: true, anyOf }, pos: subtypes.pos };
    }
    // Modifiers, then at most one run of type words or one subtype, then "card(s)".
    const modifiers = many(MODIFIER)(ctx, pos);
    if (!modifiers.ok) return modifiers;
    const parts = modifiers.value.reduce<FilterParts>((acc, m) => m(acc), NO_PARTS);
    // "tapped" and "untapped" mean nothing for a card in a library.
    if (parts.tapped !== undefined) return fail(ctx, pos);
    const kind = choice<
      | { types: string[] }
      | { subtype: string; types?: string[] }
      | { subtypes: string[] }
      | { permanent: true }
    >(
      // "a Time Lord creature card", "a Goblin creature card" (CR 205.3m): one creature type before the card type "creature".
      map(
        sequence(SUBTYPE, pattern(new RegExp(` creature(?= cards?${BOUNDARY})`, 'u'))),
        ([subtype]) => ({ subtype, types: ['creature'] }),
      ),
      // "a snow permanent card", "a nonland permanent card" (D-260, CR 110.1, 205.4g): a card of any of the permanent types, less those the "non" words leave out.
      map(pattern(new RegExp(`permanent${BOUNDARY}`, 'iu')), () => ({ permanent: true as const })),
      map(typeWords(CARD_TYPES, false), (t) => ({ types: t })),
      // "a Rebel permanent card" (Lin Sivvi, CR 205.3, 110.1): a subtype is of one card type, so "permanent" says nothing more than the subtype does.
      map(sequence(SUBTYPE, pattern(new RegExp(` permanent${BOUNDARY}`, 'iu'))), ([subtype]) => ({
        subtype,
      })),
      map(CREATURE_SUBTYPES, (subtypes) => ({ subtypes })),
      map(SUBTYPE, (subtype) => ({ subtype })),
    )(ctx, modifiers.pos);
    const kindEnd = kind.ok ? kind.pos : modifiers.pos;
    const word = (kind.ok ? cardWord : CARD_WORD(plural, false))(ctx, kindEnd);
    if (!word.ok) return word;
    const kinds = kind.ok ? kind.value : { types: [] };
    // D-261, D-262: " that shares a creature type with it" after a creature card, " that share a land type" after land cards; any other kind of card is left as it
    // is, so the words after it are not read.
    const shared = sharedSuffix(plural)(ctx, word.pos);
    if (!shared.ok) return shared;
    const sharing = shared.value;
    const sharesWhat = sharing.sharedLandType === true ? 'land' : 'creature';
    if (
      (sharing.sharesCreatureTypeWithIt === true ||
        sharing.sharesCreatureTypeWithSacrificed === true ||
        sharing.sharedLandType === true) &&
      (!('types' in kinds) || !kinds.types.includes(sharesWhat))
    ) {
      return fail(ctx, pos);
    }
    if ('permanent' in kinds) {
      const left = PERMANENT_CARD_TYPES.filter((t) => !parts.notTypes.includes(t));
      if (left.length === 0) return fail(ctx, pos);
      const filter = toFilter(
        'library',
        { ...parts, notTypes: [], types: [] },
        ctx.text.slice(pos, shared.pos),
      );
      const anyOf = left.map((t): IrFilter => ({ types: [t], raw: t }));
      return { ok: true, value: { ...filter, card: true, anyOf }, pos: shared.pos };
    }
    // Issue 104 (CR 201.2): "a card named God-Pharaoh's Gift": one card, with no kind of card before "card" and nothing after the name but the rest of the instruction.
    const named =
      plural || kind.ok || modifiers.value.length > 0
        ? null
        : quiet(pattern(NAMED_SUFFIX))(ctx, shared.pos);
    // "a card named ~", "up to three cards named ~": the name of the card the text is on.
    const namedSelf =
      kind.ok || modifiers.value.length > 0 || shared.pos !== word.pos
        ? null
        : quiet(pattern(NAMED_SELF_SUFFIX))(ctx, word.pos);
    // Mystical Teachings (CR 702.8a, 701.23): "a card with flash": the keyword the card has, one only, had and never "without" (the rest of a list is left unread).
    const withKeyword =
      named?.ok === true || shared.pos !== word.pos
        ? null
        : quiet(
            choice(
              satisfy(KEYWORD_SUFFIX, (k) => k.has),
              map(
                pattern(new RegExp(` with flash${BOUNDARY}`, 'u')),
                (): KeywordSuffix => ({ has: true, keyword: 'flash' }),
              ),
            ),
          )(ctx, word.pos);
    // Moonsilver Key (CR 605.1a, 701.23): "an artifact card with a mana ability": a card whose printed abilities include a mana ability, one card, said after a card type.
    const withManaAbility =
      !plural &&
      named?.ok !== true &&
      withKeyword?.ok !== true &&
      shared.pos === word.pos &&
      'types' in kinds &&
      kinds.types.length > 0
        ? quiet(pattern(new RegExp(` with a mana ability${BOUNDARY}`, 'u')))(ctx, word.pos)
        : null;
    // Sprouting Goblin (CR 205.3i, 305.6): "a land card with a basic land type": a land of any of the five basic land types, basic or not. One card; the lands only.
    const basicType =
      !plural &&
      named?.ok !== true &&
      withKeyword?.ok !== true &&
      shared.pos === word.pos &&
      'types' in kinds &&
      kinds.types.length === 1 &&
      kinds.types[0] === 'land'
        ? quiet(pattern(new RegExp(` with a basic land type${BOUNDARY}`, 'u')))(ctx, word.pos)
        : null;
    if (basicType?.ok === true) {
      const filter = toFilter(
        'library',
        { ...parts, types: ['land'] },
        ctx.text.slice(pos, basicType.pos),
      );
      const anyOf = Object.keys(BASIC_LAND_TYPES).map((s): IrFilter => ({ subtypes: [s], raw: s }));
      return { ok: true, value: { ...filter, card: true, anyOf }, pos: basicType.pos };
    }
    const end =
      namedSelf?.ok === true
        ? namedSelf.pos
        : named?.ok === true
          ? named.pos
          : withKeyword?.ok === true
            ? withKeyword.pos
            : withManaAbility?.ok === true
              ? withManaAbility.pos
              : shared.pos;
    const filter = toFilter(
      'library',
      {
        ...parts,
        types: 'types' in kinds ? (kinds.types ?? []) : [],
        keywords: withKeyword?.ok === true ? [withKeyword.value.keyword] : [],
      },
      ctx.text.slice(pos, end),
    );
    return {
      ok: true,
      value: {
        ...filter,
        card: true,
        ...('subtype' in kinds ? { subtypes: [kinds.subtype] } : {}),
        ...('subtypes' in kinds ? { subtypes: kinds.subtypes } : {}),
        ...sharing,
        ...(withManaAbility?.ok === true ? { hasManaAbility: true as const } : {}),
        ...(named?.ok === true ? { named: named.value[1] ?? '' } : {}),
        ...(namedSelf?.ok === true ? { namedSelf: true as const } : {}),
      },
      pos: end,
    };
  };
}

/**
 * "a snow permanent card, a legendary card, or a Saga card" (D-260, CR 701.23a): one card that is any of the kinds, each said as a card of its own ("a creature
 * card or a land card"). Two or more; "A or B" has one " or a", "A, B, or C" commas with ", or " before the last (anything else is not English). A pair
 * may share its article ("a basic land card or Planet card", Final Frontier). The filter is
 * the choice of the kinds, each a filter with its own words; the library is where to look (CR 401.1).
 */
function libraryUnion(ctx: Parameters<Parser<IrFilter>>[0], pos: number) {
  const item = map(sequence(pattern(/an? /i), libraryPhrase(false)), ([, filter]) => filter);
  const first = item(ctx, pos);
  if (!first.ok) return first;
  const more = many(
    map(
      sequence(pattern(/(, or | or |, )(an? )| (or) (?!an? )/i), libraryPhrase(false)),
      ([sep, filter]) => ({
        sep: sep[1] ?? (sep[3] === undefined ? '' : ` ${sep[3].toLowerCase()} `),
        article: sep[2] !== undefined,
        filter,
      }),
    ),
  )(ctx, first.pos);
  if (!more.ok) return more;
  const items = more.value;
  const last = items[items.length - 1];
  if (last === undefined) return fail(ctx, pos);
  // Every item says its own article, except a pair "a basic land card or Planet card" (Final
  // Frontier), where the second kind shares the first one's "a".
  const articles = items.every((i) => i.article) || (items.length === 1 && !last.article);
  const shaped =
    articles &&
    items.slice(0, -1).every((i) => i.sep === ', ') &&
    (items.length > 1 ? last.sep === ', or ' : last.sep === ' or ');
  if (!shaped) return fail(ctx, pos);
  const base = toFilter('library', NO_PARTS, ctx.text.slice(pos, more.pos));
  const anyOf = [first.value, ...items.map((i) => i.filter)];
  return { ok: true as const, value: { ...base, card: true, anyOf }, pos: more.pos };
}

type Bare = Omit<IrNoun, 'span' | 'rule'>;

/**
 * `noun.library-card`: "a" or "an" and one card, or "up to N" (two or more) and cards. A count
 * without "up to" ("two basic land cards") is not read: a search for a quality may find fewer
 * (CR 701.23b) and the Oracle text says so with "up to".
 */
export const NOUN_LIBRARY_CARD = defineRule<IrNoun>({
  id: 'noun.library-card',
  family: 'noun',
  leading: ['a', 'an', 'up', 'any'],
  cites: [
    'CR 701.23a (Search)',
    'CR 701.23b (Search)',
    'CR 205.3 (Subtypes)',
    'CR 401.1 (Library)',
    'CR 205.4g (Supertypes)',
    'CR 110.1 (Permanents)',
    'CR 205.3m (Subtypes)',
    'CR 205.3i (Subtypes)',
    'CR 603.10a (Triggered Abilities)',
  ],
  examples: [
    'a basic land card',
    'a card',
    'any card',
    'a creature card',
    'a Goblin creature card',
    'a Time Lord creature card',
    'a Time Lord card',
    'an artifact card',
    'a Forest card',
    'a Plains, Island, Swamp, or Mountain card',
    'a basic Mountain, Forest, or Plains card',
    'a basic Swamp or Forest card',
    'an Island or Swamp card',
    'an artifact or enchantment card',
    'an Aura or Equipment card',
    // Magda, Brazen Outlaw: a card type and a subtype in one choice.
    'an artifact or Dragon card',
    'a Forest or creature card',
    // Sunforger (CR 105.1): colors joined with "or" before the card words: a card of at least one of them.
    'a red or white instant card',
    'a green or blue creature card',
    'up to two red or white creature cards',
    'a Dragon, artifact, or enchantment card',
    'up to two basic land cards',
    'up to three Forest cards',
    'up to two basic land cards and/or Desert cards',
    'up to X basic land cards',
    'a snow permanent card',
    'a Rebel permanent card',
    'a nonland permanent card',
    'up to two permanent cards',
    'a snow permanent card, a legendary card, or a Saga card',
    'a creature card or a land card',
    // Final Frontier: two kinds, each a card, sharing one article.
    'a basic land card or Planet card',
    'an artifact card or a Saga card',
    'a legendary card, an Aura card, or an instant card',
    'a creature card that shares a creature type with it',
    // Ringsight (CR 105.1, 109.4): a color shared with a permanent of the player.
    'a card that shares a color with a legendary creature you control',
    'a creature card that shares a color with a creature you control',
    'an artifact creature card that shares a creature type with it',
    'up to two basic land cards that share a land type',
    'up to three basic land cards that share a land type',
    // CR 701.23, 202.3: any number of cards with a total mana value.
    'any number of creature cards with total mana value 6 or less',
    'any number of nonland permanent cards with total mana value 4 or less',
    // CR 701.23, 701.23b (Bilbo, Birthday Celebrant): any number of cards, with no limit.
    'any number of creature cards',
    'any number of nonland permanent cards',
    // Issue 104 (CR 201.2): a card of a given name.
    "a card named God-Pharaoh's Gift",
    'a card named Regna, the Redeemer',
    // Mystical Teachings (CR 702.8a): a card that has a keyword, alone or as one of the kinds of a choice.
    'a card with flash',
    // Sprouting Goblin (CR 205.3i, 305.6): a land with any basic land type.
    'a land card with a basic land type',
    'a creature card with flying',
    'an instant card or a card with flash',
    // Moonsilver Key (CR 605.1a): a card with a mana ability, alone or as one of the kinds of a choice.
    'an artifact card with a mana ability',
    'an artifact card with a mana ability or a basic land card',
    // Radioactive Spider (CR 205.3m): a card with both creature types.
    'a Spider Hero card',
  ],
  rejects: [
    'a basic land',
    'basic land card',
    'two cards',
    'up to one basic land card',
    'a Plains or island card',
    'a basic Plains or island card',
    'a basic Forest, or Island card',
    'a basic Forest or creature card',
    'a red or red instant card',
    'a red or instant card',
    'a red or white green instant card',
    'a creature card, land card, or a Saga card',
    'a creature card, a land card, or Saga card',
    'an artifact or dragon card',
    'an artifact or Dragon card and a land card',
    'an artifact, or Dragon card',
    'a basic Forest, Forest, or Island card',
    'a tapped land card',
    'a card from your hand',
    'a creature card with mana value 3 or less',
    'a basic land cards',
    'up to two basic land cards and/or',
    'up to two basic land cards and/or Desert card',
    'a basic land card and/or a Desert card',
    'a nonpermanent card',
    'a snow permanent card, a legendary card, a Saga card',
    'a snow permanent card, or a Saga card, or a legendary card',
    'a snow permanent card or a legendary card, or a Saga card',
    'a snow permanent card, legendary card, or a Saga card',
    'a snow permanent card, a legendary card or a Saga card',
    'a snow permanent card and a Saga card',
    'a snow permanent card, or a legendary card',
    'a snow permanent card or a legendary card from your graveyard',
    'a land card that shares a creature type with it',
    'a card that shares a color with a legendary creature',
    'a card that shares a color with a legendary creature an opponent controls',
    'a card that shares a color with a legendary creature you control and a land you control',
    'cards that share a color with a legendary creature you control',
    'up to two cards that share a color with a legendary creature you control',
    'a card that shares a creature type with it',
    'a creature card that shares a land type with it',
    'a creature card that shares a creature type',
    'a creature card that share a creature type with it',
    'a snow permanent card that shares a creature type with it',
    'a Goblin card that shares a creature type with it',
    'a creature card that shares a creature type with them',
    'a basic land card that share a land type',
    'up to two basic land cards that shares a land type',
    'up to two creature cards that share a land type',
    'up to two basic land cards that share a creature type',
    'up to two basic land cards that share a land type with it',
    'up to two basic land cards that share a type',
    'up to two basic land cards that share a land type, put them onto the battlefield',
    'up to two basic land cards that share a creature type with it',
    'up to two permanent cards that share a land type',
    'up to two Forest cards that share a land type',
    'any number of creature card',
    'any number of cards that share a land type',
    'any number of creature cards with total mana value 0 or less',
    'any number of creature cards with mana value 6 or less',
    'any number of creature cards with total mana value 6',
    'any number of creature cards with total mana value 6 or more',
    'any number of creature card with total mana value 6 or less',
    'any number of creature cards that share a land type with total mana value 6 or less',
    'a creature card with total mana value 6 or less',
    'up to two creature cards with total mana value 6 or less',
    'a card without flash',
    'a card with a mana ability',
    'artifact cards with a mana ability',
    'an artifact card with a mana abilities',
    'an artifact card with a mana ability and flying',
    'an artifact card without a mana ability',
    'a creature card with a basic land type',
    'lands cards with a basic land type',
    'a land card with a basic land types',
    'a card with flash and haste',
    'a card named',
    'a card named gift',
    'a creature card named Regna',
    'a basic card named Regna',
    'two cards named Regna',
    'up to two cards named Regna',
    'a Spider Hero Elf Hero card',
    'a Spider Regna card',
  ],
  parse: node<Bare, IrNoun>(
    'noun.library-card',
    choice<Bare>(
      map(
        sequence(
          literal('up to '),
          spanned(satisfy(quantity, (n) => n >= 2)),
          literal(' '),
          libraryPhrase(true),
        ),
        ([, count, , filter]): Bare => ({
          kind: 'noun',
          det: 'a',
          filter,
          upTo: true,
          plural: true,
          other: false,
          count: { kind: 'number', value: count.value, span: count.span },
        }),
      ),
      // CR 701.23, 202.3: "any number of creature cards with total mana value 6 or less": any number (none included) whose mana values add up to at most the limit.
      map(
        sequence(
          literal('any number of '),
          libraryPhrase(true),
          literal(' with total mana value '),
          spanned(satisfy(quantity, (n) => n >= 1)),
          literal(' or less'),
        ),
        ([, filter, , limit]): Bare => ({
          kind: 'noun',
          det: 'a',
          filter: { ...filter, anyNumberTotalManaValue: limit.value },
          upTo: true,
          plural: true,
          other: false,
        }),
      ),
      // CR 701.23, 701.23b: "any number of creature cards": any number (none included) with no limit but the library.
      map(
        sequence(literal('any number of '), libraryPhrase(true)),
        ([, filter]): Bare => ({
          kind: 'noun',
          det: 'a',
          filter: { ...filter, anyNumber: true as const },
          upTo: true,
          plural: true,
          other: false,
        }),
      ),
      // Issue 160 (D-626): "up to X basic land cards, where X is ...": the count is the X the search rule reads the definition of.
      map(
        sequence(literal('up to X '), libraryPhrase(true)),
        ([, filter]): Bare => ({
          kind: 'noun',
          det: 'a',
          filter,
          upTo: true,
          plural: true,
          other: false,
          count: { kind: 'x', span: { start: 0, end: 0 } },
        }),
      ),
      // Hexhaven Invigorator (CR 120.3, 603.2, 701.23): "up to that many land cards": the count is the damage of the trigger's event, which the search rule reads.
      map(
        sequence(literal('up to that many '), libraryPhrase(true)),
        ([, filter]): Bare => ({
          kind: 'noun',
          det: 'a',
          filter,
          upTo: true,
          plural: true,
          other: false,
          count: { kind: 'x', span: { start: 0, end: 0 } },
        }),
      ),
      // Boreas Charger (CR 608.2c, 701.23): "a number of Plains cards equal to the difference": the count is the amount the search rule reads after the noun.
      map(
        sequence(literal('a number of '), libraryPhrase(true)),
        ([, filter]): Bare => ({
          kind: 'noun',
          det: 'a',
          filter,
          upTo: true,
          plural: true,
          other: false,
          count: { kind: 'x', span: { start: 0, end: 0 } },
        }),
      ),
      // D-260: "a snow permanent card, a legendary card, or a Saga card": one card of any of several kinds, before the single kind it starts like.
      map(
        libraryUnion,
        (filter): Bare => ({
          kind: 'noun',
          det: 'a',
          filter,
          upTo: false,
          plural: false,
          other: false,
        }),
      ),
      // Demonic Counsel (CR 701.23d): "search your library for any card": the same one card as "a card".
      map(
        sequence(pattern(/any (?=card(?![\p{L}\p{N}]))/iu), libraryPhrase(false)),
        ([, filter]): Bare => ({
          kind: 'noun',
          det: 'a',
          filter,
          upTo: false,
          plural: false,
          other: false,
        }),
      ),
      map(sequence(pattern(/an? /i), libraryPhrase(false)), ([, filter]) => ({
        kind: 'noun',
        det: 'a',
        filter,
        upTo: false,
        plural: false,
        other: false,
      })),
    ),
    (b) => b,
  ),
});

/**
 * `noun.library-cards-counted`: "four basic land cards" (Planar Engineering; CR 701.23b): a count of two or more cards, by a stated quality (a card type, a subtype or a
 * supertype: the player is not required to find them all, as for "up to four") or with none (Final Parting, CR 701.23d: "two cards" must be found, or as many as the library holds). Only a search reads it (`effect.search`): "reveal cards until you reveal two land cards" says
 * another thing (the player must reveal them), so the other rules that read `noun.library-card` do not see this one. Not read: a named card, one card, "up to".
 */
export const NOUN_LIBRARY_CARDS_COUNTED = defineRule<IrNoun>({
  id: 'noun.library-cards-counted',
  family: 'noun',
  // A count can be any number word or digit, so every position is tried.
  leading: [],
  cites: ['CR 701.23b (Search)', 'CR 701.23a (Search)', 'CR 205.4g (Supertypes)'],
  examples: [
    'four basic land cards',
    'two basic land cards',
    'three Forest cards',
    '2 creature cards',
    // Final Parting (CR 701.23d): a quantity of cards with no quality must be found.
    'two cards',
    'three cards',
  ],
  rejects: [
    'one card',
    'four basic land card',
    'one basic land card',
    'two cards named Regna',
    'up to four basic land cards',
    'a basic land card',
    'four tapped land cards',
  ],
  parse: node<Bare, IrNoun>(
    'noun.library-cards-counted',
    map(
      sequence(
        spanned(satisfy(quantity, (n) => n >= 2)),
        literal(' '),
        satisfy(libraryPhrase(true), (f) => f.named === undefined && f.namedSelf !== true),
      ),
      ([count, , filter]): Bare => ({
        kind: 'noun',
        det: 'a',
        filter,
        // CR 701.23b, 701.23d: a stated quality lets the player find fewer; "two cards" does not (the engine reads the filter).
        upTo: true,
        plural: true,
        other: false,
        count: { kind: 'number', value: count.value, span: count.span },
      }),
    ),
    (b) => b,
  ),
});

export const LIBRARY_NOUN_RULES = [NOUN_LIBRARY_CARD, NOUN_LIBRARY_CARDS_COUNTED];
