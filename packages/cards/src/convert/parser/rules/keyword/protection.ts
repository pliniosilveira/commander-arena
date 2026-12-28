/**
 * "Protection from black", "protection from red and from blue" (CR 702.16: protection from a color; stage P68, D-229). One keyword with the colors it names,
 * read by `keyword.line` in a list with the keywords without a parameter ("Flying, protection from black"). Protection from a quality that is not a color
 * (a player, everything, monocolored) is not read. A card type in the plural ("protection from creatures") is read as a printed keyword too.
 */
import { choice, fail, type Parser, pattern } from '../../combinators';
import type { IrKeyword } from '../../ir/types';
import { creatureTypeOf } from '../noun/creature-types';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { node } from '../registry';

const COLOR_WORD = /(white|blue|black|red|green)(?![\p{L}\p{N}])/iu;

/** What follows "protection from " in a protection from colors: "each color" (the five), or "red", "red and from blue": the color words, lowercase. */
export const COLOR_QUALITIES: Parser<string[]> = (ctx, pos) => {
  // Etched Champion (CR 702.16a, 105.1): "protection from each color" is protection from all five colors (not "each color that's not in ...", which is another rule).
  const each = pattern(/each color(?! that)(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (each.ok) {
    return { ok: true, value: ['white', 'blue', 'black', 'red', 'green'], pos: each.pos };
  }
  const colors: string[] = [];
  let at = pos;
  for (;;) {
    const word = pattern(COLOR_WORD)(ctx, at);
    if (!word.ok) return colors.length === 0 ? word : { ok: true, value: colors, pos: at };
    const color = (word.value[1] ?? '').toLowerCase();
    if (colors.includes(color)) return { ok: true, value: colors, pos: at };
    colors.push(color);
    at = word.pos;
    const more = pattern(/ and from /iu)(ctx, at);
    if (!more.ok) return { ok: true, value: colors, pos: at };
    at = more.pos;
  }
};

/** "protection from red", "protection from red and from blue": the color words, lowercase, of a protection from colors. */
export const PROTECTION_COLORS: Parser<string[]> = (ctx, pos) => {
  const head = pattern(/protection from /iu)(ctx, pos);
  if (!head.ok) return head;
  return COLOR_QUALITIES(ctx, head.pos);
};

/** The card types a protection can be from, in the plural as a card says them (CR 205.2a), as the engine's card type words. */
const CARD_TYPE_PLURALS: Readonly<Record<string, string>> = {
  artifacts: 'artifact',
  battles: 'battle',
  creatures: 'creature',
  enchantments: 'enchantment',
  instants: 'instant',
  lands: 'land',
  planeswalkers: 'planeswalker',
  sorceries: 'sorcery',
};

const CARD_TYPE_WORD = new RegExp(
  `(${Object.keys(CARD_TYPE_PLURALS).join('|')})(?![\\p{L}\\p{N}])`,
  'iu',
);

/**
 * "protection from creatures", "protection from artifacts and from enchantments" (D-402, Danitha group 1b; CR 702.16a, 205.2a): protection from one or more card types
 * named in the plural, each once. The singular ("protection from creature") and a type with a modifier ("protection from nonblack creatures") are not read.
 */
export const PROTECTION_CARD_TYPES: Parser<string[]> = (ctx, pos) => {
  const head = pattern(/protection from /iu)(ctx, pos);
  if (!head.ok) return head;
  const types: string[] = [];
  let at = head.pos;
  // The end of the last type read: the words " and from " before one that is not a card type are not part of this protection.
  let end = at;
  for (;;) {
    const word = pattern(CARD_TYPE_WORD)(ctx, at);
    if (!word.ok) return types.length === 0 ? word : { ok: true, value: types, pos: end };
    const type = CARD_TYPE_PLURALS[(word.value[1] ?? '').toLowerCase()];
    if (type === undefined || types.includes(type)) {
      return types.length === 0 ? fail(ctx, pos) : { ok: true, value: types, pos: end };
    }
    types.push(type);
    end = word.pos;
    const more = pattern(/ and from /iu)(ctx, end);
    if (!more.ok) return { ok: true, value: types, pos: end };
    at = more.pos;
  }
};

/**
 * "protection from artifacts and from each color" (Pristine Angel; CR 702.16g, 702.16h): protection from one or more card types named in the plural, then from colors (each color, or
 * colors named, "and from red"). Two protections, read as `PROTECTION_CARD_TYPES` and `PROTECTION_COLORS` read each. Not read: the colors first, "each color that's ...".
 */
export const PROTECTION_CARD_TYPES_AND_COLORS: Parser<{ cardTypes: string[]; colors: string[] }> = (
  ctx,
  pos,
) => {
  const types = PROTECTION_CARD_TYPES(ctx, pos);
  if (!types.ok) return types;
  const and = pattern(/ and from (?=(?:each color|white|blue|black|red|green)(?![\p{L}\p{N}]))/iu)(
    ctx,
    types.pos,
  );
  if (!and.ok) return fail(ctx, pos);
  const colors = COLOR_QUALITIES(ctx, and.pos);
  if (!colors.ok) return fail(ctx, pos);
  return { ok: true, value: { cardTypes: types.value, colors: colors.value }, pos: colors.pos };
};

/**
 * "protection from Dogs", "protection from Dogs and from Wolves" (Feline Sovereign; CR 702.16a, 205.3m): protection from one or more creature types named in the plural, each once,
 * as the engine's creature type words (the singular). The singular ("protection from Dog"), another subtype and a type with a modifier are not read.
 */
export const PROTECTION_CREATURE_TYPES: Parser<string[]> = (ctx, pos) => {
  const head = pattern(/protection from /iu)(ctx, pos);
  if (!head.ok) return head;
  return CREATURE_TYPE_QUALITIES(ctx, head.pos);
};

/** What follows "protection from " in a protection from creature types: "Dogs", "Dogs and from Wolves". */
const CREATURE_TYPE_QUALITIES: Parser<string[]> = (ctx, pos) => {
  const types: string[] = [];
  let at = pos;
  let end = at;
  for (;;) {
    const word = SUBTYPE_WORD_NUMBERED(ctx, at);
    const type =
      word.ok && word.value.plural === true && creatureTypeOf(word.value.subtype) !== undefined
        ? word.value.subtype
        : undefined;
    if (!word.ok || type === undefined || types.includes(type)) {
      return types.length === 0 ? fail(ctx, pos) : { ok: true, value: types, pos: end };
    }
    types.push(type);
    end = word.pos;
    const more = pattern(/ and from /iu)(ctx, end);
    if (!more.ok) return { ok: true, value: types, pos: end };
    at = more.pos;
  }
};

/**
 * "protection from planeswalkers and from Wizards" (Greensleeves, Maro-Sorcerer; CR 702.16a, 702.16g, 205.2a, 205.3m): two protections, from card types in the plural then
 * from creature types in the plural. Not read: the creature types first, the singular.
 */
export const PROTECTION_CARD_TYPES_AND_CREATURE_TYPES: Parser<{
  cardTypes: string[];
  subtypes: string[];
}> = (ctx, pos) => {
  const types = PROTECTION_CARD_TYPES(ctx, pos);
  if (!types.ok) return types;
  const and = pattern(/ and from /iu)(ctx, types.pos);
  if (!and.ok) return fail(ctx, pos);
  const subtypes = CREATURE_TYPE_QUALITIES(ctx, and.pos);
  if (!subtypes.ok) return fail(ctx, pos);
  return {
    ok: true,
    value: { cardTypes: types.value, subtypes: subtypes.value },
    pos: subtypes.pos,
  };
};

/** "protection from each color that's not in your commander's color identity" (stage P70, D-259, CR 702.16h, 903.4, 903.4f). */
export const PROTECTION_OUTSIDE_COMMANDER_IDENTITY: Parser<RegExpExecArray> = pattern(
  /protection from each color that['\u2019]s not in your commander['\u2019]s color identity(?![\p{L}\p{N}])/iu,
);

/** "protection from multicolored" (CR 702.16a, 105.2): protection from every source with two or more colors. */
const PROTECTION_MULTICOLORED: Parser<RegExpExecArray> = pattern(
  /protection from multicolored(?![\p{L}\p{N}])/iu,
);

/** "protection from spells and from permanents that were cast this turn" (Emrakul, the World Anew; CR 702.16a). */
const PROTECTION_SPELLS_AND_CAST_THIS_TURN: Parser<RegExpExecArray> = pattern(
  /protection from spells and from permanents that were cast this turn(?![\p{L}\p{N}])/iu,
);

/** "protection from mana value 3 or greater", "... 2 or less", "... mana value 0" (CR 702.16a, 202.3). */
const PROTECTION_MANA_VALUE: Parser<{ cmp: 'atLeast' | 'atMost' | 'equal'; value: number }> = (
  ctx,
  pos,
) => {
  const m = pattern(/protection from mana value (\d+)( or greater| or less)?(?![\p{L}\p{N}])/iu)(
    ctx,
    pos,
  );
  if (!m.ok) return m;
  const tail = (m.value[2] ?? '').toLowerCase();
  const cmp = tail === ' or greater' ? 'atLeast' : tail === ' or less' ? 'atMost' : 'equal';
  return { ok: true, value: { cmp, value: Number(m.value[1]) }, pos: m.pos };
};

/** "protection from everything" (CR 702.16j): protection from each object, whatever its characteristics. */
export const PROTECTION_EVERYTHING: Parser<RegExpExecArray> = pattern(
  /protection from everything(?![\p{L}\p{N}])/iu,
);

export function protectionKeyword(rule: string): Parser<IrKeyword> {
  return choice(
    node<string[], IrKeyword>(rule, PROTECTION_COLORS, (colors) => ({
      kind: 'keyword',
      name: 'protection',
      params: [],
      colors,
    })),
    // Greensleeves: card types then creature types, before the card types alone, whose phrase is a prefix of it.
    node<{ cardTypes: string[]; subtypes: string[] }, IrKeyword>(
      rule,
      PROTECTION_CARD_TYPES_AND_CREATURE_TYPES,
      ({ cardTypes, subtypes }) => ({
        kind: 'keyword',
        name: 'protection',
        params: [],
        cardTypes,
        subtypes,
      }),
    ),
    // Teysa, Envoy of Ghosts (CR 702.16a, 205.2a): "protection from creatures", a card type said in the plural.
    node<string[], IrKeyword>(rule, PROTECTION_CARD_TYPES, (cardTypes) => ({
      kind: 'keyword',
      name: 'protection',
      params: [],
      cardTypes,
    })),
    // Cybernetica Datasmith (CR 702.16a, 205.3m): "protection from Robots", a creature type said in the plural.
    node<string[], IrKeyword>(rule, PROTECTION_CREATURE_TYPES, (subtypes) => ({
      kind: 'keyword',
      name: 'protection',
      params: [],
      subtypes,
    })),
    node<RegExpExecArray, IrKeyword>(rule, PROTECTION_EVERYTHING, () => ({
      kind: 'keyword',
      name: 'protection',
      params: [],
      quality: 'everything',
    })),
    node<RegExpExecArray, IrKeyword>(rule, PROTECTION_SPELLS_AND_CAST_THIS_TURN, () => ({
      kind: 'keyword',
      name: 'protection',
      params: [],
      quality: 'spellsAndCastThisTurn',
    })),
    node<RegExpExecArray, IrKeyword>(rule, PROTECTION_MULTICOLORED, () => ({
      kind: 'keyword',
      name: 'protection',
      params: [],
      quality: 'multicolored',
    })),
    node<{ cmp: 'atLeast' | 'atMost' | 'equal'; value: number }, IrKeyword>(
      rule,
      PROTECTION_MANA_VALUE,
      (manaValue) => ({ kind: 'keyword', name: 'protection', params: [], manaValue }),
    ),
  );
}
