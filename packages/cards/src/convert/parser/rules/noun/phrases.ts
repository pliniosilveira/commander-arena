/**
 * The words inside a noun phrase: type words, modifiers ("nonland", "tapped", "red"), the control
 * suffix and the graveyard owner. These are leaf vocabulary (tables, proposal section 2 (d)), not
 * rules of their own: the noun rules in index.ts compose them. All read into an `IrFilter`.
 */

import { BASIC_LAND_TYPES } from '@commander-arena/engine';
import {
  choice,
  fail,
  literal,
  many,
  map,
  optional,
  type Parser,
  pattern,
  quiet,
  satisfy,
  separatedBy1,
  sequence,
} from '../../combinators';
import type { IrAmount, IrComparison, IrFilter } from '../../ir/types';
import { GRANTABLE_KEYWORDS } from '../keyword/vocabulary';
import { family } from '../registry';
import { readCreatureType } from './creature-types';
import { PLANESWALKER_TYPES, SUBTYPE_WORD_NUMBERED, type SubtypeWord, subtypeOf } from './subtypes';

export interface FilterParts {
  readonly types: readonly string[];
  readonly notTypes: readonly string[];
  readonly supertypes: readonly string[];
  readonly colors: readonly string[];
  /** "nonblack": none of these colors, as color words (CR 105.2, 205.4). */
  readonly notColors: readonly string[];
  readonly tapped: boolean | undefined;
  readonly controller:
    | 'you'
    | 'opponent'
    | 'triggerPlayer'
    | 'defendingPlayer'
    | 'enchantedPlayer'
    | undefined;
  /** "nontoken" (false), CR 111.1; stage P29. */
  readonly token: boolean | undefined;
  /** "non-Zombie": none of these subtypes (CR 205.3d); stage P29. */
  readonly notSubtypes: readonly string[];
  /** "outlaw" (true) and "non-outlaw" (false) before a type (CR 700.12): at least one of the Assassin, Mercenary, Pirate, Rogue and Warlock creature types, or none. */
  readonly outlaw: boolean | undefined;
  /** "colorless" (CR 105.2c); stage P29. */
  readonly colorless: boolean;
  /** "with flying" and "without flying": the keyword words, lowercase (CR 702); stage P29. */
  readonly keywords: readonly string[];
  readonly notKeywords: readonly string[];
  /** "without flying or islandwalk": the land types of the landwalks the object lacks (CR 702.14). */
  readonly notLandwalks: readonly string[];
  /** "with no abilities" (Ruxa, Patient Professor, CR 113.12): no rules text at all. */
  readonly noAbilities: boolean;
  /** "nonbasic": none of these supertypes (CR 205.4); stage P30. */
  readonly notSupertypes: readonly string[];
  /** "attacking" (CR 508.1k: an attacking creature); stage P31. */
  readonly attacking: boolean;
  /** "attacking or blocking" (stage P68, D-229, CR 506.4, 509.1g). */
  readonly attackingOrBlocking: boolean;
  /** "blocking" (CR 509.1g): a creature declared as a blocker that is still in combat. */
  readonly blocking: boolean;
  /** "unblocked" (CR 509.1h): an attacking creature no creature blocked, once the blockers are declared (Inkfathom Witch). */
  readonly unblocked: boolean;
  /** "historic" (stage P68, D-230, CR 700.6): an artifact, a legendary permanent or a Saga. */
  readonly historic: boolean;
  /** "modified" (D-416, CR 700.9): a permanent with a counter, an Equipment or an Aura its controller controls. */
  readonly modified: boolean;
  /** "goaded" (CR 701.15b): a creature some player's goad effect still holds. */
  readonly goaded: boolean;
  /** "suspected" (CR 701.60a): a creature with the suspected designation. */
  readonly suspected: boolean;
  /** "goaded and/or suspected" (CR 701.15b, 701.60a): a creature that is goaded, suspected or both. */
  readonly goadedOrSuspected: boolean;
  /** "face-down" and "face-up" (CR 708.2): the status the permanent has now. */
  readonly facing: 'down' | 'up' | undefined;
  /** "equipped" (CR 301.5): a permanent with an Equipment attached to it. */
  readonly equipped: boolean;
  /** "enchanted" before a type (CR 303.4, Syr Armont: "enchanted creatures you control"): a permanent with an Aura attached to it. Only `permanentPhrase` reads it. */
  readonly enchanted: boolean;
  /** "commander" before a type (D-443, CR 903.3): "commander creatures you control", a card a player designated as a commander. Only `permanentPhrase` reads it. */
  readonly commander: boolean;
  /** "noncommander" before a type (CR 903.3): not a card a player designated as a commander. Only `permanentPhrase` reads it. */
  readonly notCommander: boolean;
  /** "monocolored", "multicolored" (CR 105.2a, 105.2b): the number of colors; stage P31. */
  readonly colorCount: IrComparison | undefined;
}

export const NO_PARTS: FilterParts = {
  types: [],
  notTypes: [],
  supertypes: [],
  colors: [],
  notColors: [],
  tapped: undefined,
  controller: undefined,
  token: undefined,
  notSubtypes: [],
  outlaw: undefined,
  colorless: false,
  keywords: [],
  notKeywords: [],
  notLandwalks: [],
  noAbilities: false,
  notSupertypes: [],
  attacking: false,
  attackingOrBlocking: false,
  blocking: false,
  unblocked: false,
  historic: false,
  modified: false,
  goaded: false,
  suspected: false,
  goadedOrSuspected: false,
  facing: undefined,
  equipped: false,
  enchanted: false,
  commander: false,
  notCommander: false,
  colorCount: undefined,
};

export type Modifier = (parts: FilterParts) => FilterParts;

function word(text: string, modifier: Modifier, notBefore = ''): Parser<Modifier> {
  // Modifiers are followed by a space; the word boundary keeps "tapped" out of "untapped". `notBefore`: a word that, following, means this is the noun and no modifier ("an outlaw you control").
  return map(
    pattern(new RegExp(`${text} ${notBefore === '' ? '' : `(?!${notBefore})`}`, 'i')),
    () => modifier,
  );
}

const NON_TYPES = ['land', 'creature', 'artifact', 'enchantment', 'planeswalker'] as const;
const COLOR_WORDS = ['white', 'blue', 'black', 'red', 'green'] as const;
const SUPERTYPE_WORDS = ['legendary', 'basic', 'snow'] as const;

/**
 * "non-Zombie " (stage P29, CR 205.3d): a creature type or another subtype of the table after "non-", in the singular,
 * with the space that ends every modifier. Whatever type follows, none of the creature types is named here.
 */
const NON_SUBTYPE: Parser<Modifier> = (ctx, pos) => {
  const r = sequence(
    literal('non-'),
    satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
    // "non-Saga, nonland permanent" (Battle at the Helvault): the comma between two modifiers.
    choice(literal(', '), literal(' ')),
  )(ctx, pos);
  if (!r.ok) return r;
  const { subtype } = r.value[1];
  return {
    ok: true,
    value: (p) => ({ ...p, notSubtypes: [...p.notSubtypes, subtype] }),
    pos: r.pos,
  };
};

/**
 * CR 700.6: an object is historic if it is legendary, an artifact or a Saga, so "not historic" is all three denials at once.
 */
const withoutHistoric = (p: FilterParts): FilterParts => ({
  ...p,
  notTypes: [...p.notTypes, 'artifact'],
  notSupertypes: [...p.notSupertypes, 'legendary'],
  notSubtypes: [...p.notSubtypes, 'Saga'],
});

export const MODIFIER: Parser<Modifier> = choice(
  ...NON_TYPES.map((t) => word(`non${t}`, (p) => ({ ...p, notTypes: [...p.notTypes, t] }))),
  // Stage P70 (D-231): "nonland, nontoken permanent": the comma between two modifiers.
  ...NON_TYPES.map((t) => word(`non${t},`, (p) => ({ ...p, notTypes: [...p.notTypes, t] }))),
  // Stage P29 (D-133): a nontoken permanent, a colorless one, one that is not of a creature type.
  word('nontoken', (p) => ({ ...p, token: false })),
  // Stage P68 (D-230): "a nontoken, non-Angel creature": the comma between two modifiers.
  word('nontoken,', (p) => ({ ...p, token: false })),
  word('colorless', (p) => ({ ...p, colorless: true })),
  // "nonblack creature" (CR 105.2, 205.4), the comma between two modifiers ("nonartifact, nonblack creature"): the engine's `notColors`.
  ...COLOR_WORDS.map((c) => word(`non${c}`, (p) => ({ ...p, notColors: [...p.notColors, c] }))),
  ...COLOR_WORDS.map((c) => word(`non${c},`, (p) => ({ ...p, notColors: [...p.notColors, c] }))),
  // Stage P30 (D-135): "nonbasic land" (CR 205.4: basic is a supertype), the engine's `notSupertypes`.
  word('nonbasic', (p) => ({ ...p, notSupertypes: [...p.notSupertypes, 'basic'] })),
  // D-644 (Prismari deck, group 1; CR 205.4: legendary is a supertype): "up to one target nonlegendary creature you control", the engine's `notSupertypes`.
  word('nonlegendary', (p) => ({ ...p, notSupertypes: [...p.notSupertypes, 'legendary'] })),
  // Stage P31 (D-140): "attacking creature" (CR 508.1k), "monocolored" and "multicolored" (CR 105.2a, 105.2b: one color, two or more).
  // Stage P68 (D-229): "attacking or blocking creature" (CR 506.4, 509.1g), before "attacking", of which it is the start.
  word('nonhistoric', withoutHistoric),
  word('historic', (p) => ({ ...p, historic: true })),
  // D-416 (Danitha deck, CR 700.9): "modified creature".
  word('modified', (p) => ({ ...p, modified: true })),
  // CR 701.15b (Goad): "goaded creature".
  // CR 701.15b, 701.60a (Hot Pursuit): "goaded and/or suspected creatures", before "goaded", of which it is the start.
  word('goaded and/or suspected', (p) => ({ ...p, goadedOrSuspected: true })),
  word('goaded', (p) => ({ ...p, goaded: true })),
  // CR 701.60a (Nelly Borca): "suspected creature".
  word('suspected', (p) => ({ ...p, suspected: true })),
  // CR 708.2 (Manifest): "face-down permanent", "face-up nontoken creature".
  word('face-down', (p) => ({ ...p, facing: 'down' })),
  word('face-up', (p) => ({ ...p, facing: 'up' })),
  // Limit Break deck, group 1 (CR 301.5): "equipped creature", a creature with an Equipment attached to it.
  word('equipped', (p) => ({ ...p, equipped: true })),
  // CR 303.4 (Syr Armont, Ellivere): "enchanted creatures you control", "an enchanted creature you control", a permanent with an Aura attached to it (the engine's `enchanted`).
  // Not before the type alone ("enchanted creature gets", "enchanted creature dies"): that is the permanent an Aura is attached to (`noun.attached-permanent`), unless a controller follows.
  // Concord with the Kami (CR 303.4, 301.5): "if you control an enchanted creature": after "control an" the words describe a permanent, never the one an Aura is attached to (that one has
  // no article: "enchanted creature gets +1/+1"), so no controller has to follow. Other places that say "an enchanted creature" stay with the rules that read them ("an enchanted creature dies").
  map(pattern(/(?<=\bcontrols? an )enchanted /i), () => (p: FilterParts) => ({
    ...p,
    enchanted: true,
  })),
  word(
    'enchanted',
    (p) => ({ ...p, enchanted: true }),
    '(?:(?:legendary|basic|snow) )?(?:creature|land|artifact|planeswalker|permanent)(?![A-Za-z0-9])(?! you control)',
  ),
  word('attacking or blocking', (p) => ({ ...p, attackingOrBlocking: true })),
  word('attacking', (p) => ({ ...p, attacking: true })),
  word('blocking', (p) => ({ ...p, blocking: true })),
  word('unblocked', (p) => ({ ...p, unblocked: true })),
  word('monocolored', (p) => ({ ...p, colorCount: { cmp: 'equal', value: 1 } })),
  word('multicolored', (p) => ({ ...p, colorCount: { cmp: 'atLeast', value: 2 } })),
  // CR 700.12 (outlaw): "outlaw creature", "non-outlaw creature"; outlaw is no creature type, so it is not a `NON_SUBTYPE`.
  word('outlaw', (p) => ({ ...p, outlaw: true }), 'you control|an opponent controls|dies|enters'),
  word('non-outlaw', (p) => ({ ...p, outlaw: false })),
  NON_SUBTYPE,
  word('untapped', (p) => ({ ...p, tapped: false })),
  word('tapped', (p) => ({ ...p, tapped: true })),
  ...COLOR_WORDS.map((c) => word(c, (p) => ({ ...p, colors: [...p.colors, c] }))),
  ...SUPERTYPE_WORDS.map((s) => word(s, (p) => ({ ...p, supertypes: [...p.supertypes, s] }))),
);

/** "commander creature" (D-443, CR 903.3): a modifier of the permanent phrases only, not of the spell and card phrases that share `MODIFIER` (a commander spell is another reading). */
const COMMANDER_MODIFIER: Parser<Modifier> = word('commander', (p) => ({ ...p, commander: true }));

/** "noncommander creature" (CR 903.3): a modifier of the permanent phrases only, like `commander`. */
const NONCOMMANDER_MODIFIER: Parser<Modifier> = word('noncommander', (p) => ({
  ...p,
  notCommander: true,
}));

export const PERMANENT_TYPES = 'artifact|battle|creature|enchantment|land|planeswalker';
/** The permanent types in the order of "permanent card" (stage P33): a card of any of them is a permanent card (CR 110.1). */
export const PERMANENT_CARD_TYPES: readonly string[] = [
  'artifact',
  'creature',
  'enchantment',
  'land',
  'planeswalker',
  'battle',
];
export const CARD_TYPES = `${PERMANENT_TYPES}|instant|sorcery`;
export const BOUNDARY = '(?![\\p{L}\\p{N}])';

/** One or more type words ("artifact creature"); with `plural` the last one ends in s. */
export function typeWords(alternatives: string, plural: boolean): Parser<string[]> {
  const re = new RegExp(
    `((?:(?:${alternatives}) )*(?:${alternatives}))${plural ? 's' : ''}${BOUNDARY}`,
    'iu',
  );
  return map(pattern(re), (m) => (m[1] ?? '').toLowerCase().split(' '));
}

function permanentNoun(plural: boolean): Parser<string[]> {
  return choice(
    map(pattern(new RegExp(`permanent${plural ? 's' : ''}${BOUNDARY}`, 'iu')), (): string[] => []),
    typeWords(PERMANENT_TYPES, plural),
  );
}

export const CONTROL_SUFFIX: Parser<'you' | 'opponent'> = choice(
  // "for each Angel you already control" (stage P33, D-150): said of the permanents there are before the one that enters, which is all
  // a count of permanents ever reads.
  map(pattern(new RegExp(` you (?:already )?control${BOUNDARY}`, 'iu')), () => 'you' as const),
  map(
    pattern(
      new RegExp(
        ` (?:you don['’]t control|an opponent controls|your opponents control)${BOUNDARY}`,
        'iu',
      ),
    ),
    () => 'opponent' as const,
  ),
);

/**
 * " that opponent controls" and " defending player controls" (stage P34, D-152, CR 603.2, 508.5): the player the event of the trigger is about
 * ("Whenever one or more Dragons you control deal combat damage to an opponent, destroy target artifact that opponent controls") and the player a
 * creature attacks ("target creature defending player controls"), and "enchanted player controls" (Curse of Conformity, CR 303.4m): the player an Aura that enchants a player
 * is attached to. Read in the permanent phrase only; the engine allows them in the abilities
 * that have such a player (`validateCard`).
 */
export const EVENT_CONTROL_SUFFIX: Parser<
  'you' | 'opponent' | 'triggerPlayer' | 'defendingPlayer' | 'enchantedPlayer'
> = choice(
  CONTROL_SUFFIX,
  map(
    pattern(new RegExp(` that opponent controls${BOUNDARY}`, 'iu')),
    () => 'triggerPlayer' as const,
  ),
  map(
    pattern(new RegExp(` defending player controls${BOUNDARY}`, 'iu')),
    () => 'defendingPlayer' as const,
  ),
  // Curse of Clinging Webs, Curse of Conformity (CR 303.4m): "creatures enchanted player controls", the player an Aura that enchants a player is attached to.
  map(
    pattern(new RegExp(` enchanted player controls${BOUNDARY}`, 'iu')),
    () => 'enchantedPlayer' as const,
  ),
);

export function toFilter(
  zone: NonNullable<IrFilter['zone']>,
  p: FilterParts,
  raw: string,
): IrFilter {
  return {
    zone,
    ...(p.types.length > 0 ? { types: p.types } : {}),
    ...(p.notTypes.length > 0 ? { notTypes: p.notTypes } : {}),
    ...(p.supertypes.length > 0 ? { supertypes: p.supertypes } : {}),
    ...(p.colors.length > 0 ? { colors: p.colors } : {}),
    ...(p.notColors.length > 0 ? { notColors: p.notColors } : {}),
    ...(p.tapped !== undefined ? { tapped: p.tapped } : {}),
    ...(p.controller !== undefined ? { controller: p.controller } : {}),
    ...(p.token !== undefined ? { token: p.token } : {}),
    ...(p.notSubtypes.length > 0 ? { notSubtypes: p.notSubtypes } : {}),
    ...(p.outlaw !== undefined ? { outlaw: p.outlaw } : {}),
    ...(p.colorless ? { colorless: true as const } : {}),
    ...(p.keywords.length > 0 ? { keywords: p.keywords } : {}),
    ...(p.notKeywords.length > 0 ? { notKeywords: p.notKeywords } : {}),
    ...(p.notLandwalks.length > 0 ? { notLandwalks: p.notLandwalks } : {}),
    ...(p.noAbilities ? { noAbilities: true as const } : {}),
    ...(p.notSupertypes.length > 0 ? { notSupertypes: p.notSupertypes } : {}),
    ...(p.attacking ? { attacking: true as const } : {}),
    ...(p.attackingOrBlocking ? { attackingOrBlocking: true as const } : {}),
    ...(p.blocking ? { blocking: true as const } : {}),
    ...(p.unblocked ? { unblocked: true as const } : {}),
    ...(p.historic ? { historic: true as const } : {}),
    ...(p.modified ? { modified: true as const } : {}),
    ...(p.goaded ? { goaded: true as const } : {}),
    ...(p.suspected ? { suspected: true as const } : {}),
    ...(p.goadedOrSuspected ? { goadedOrSuspected: true as const } : {}),
    ...(p.facing !== undefined ? { facing: p.facing } : {}),
    ...(p.equipped ? { equipped: true as const } : {}),
    ...(p.enchanted ? { enchanted: true } : {}),
    ...(p.commander ? { commander: true as const } : {}),
    ...(p.notCommander ? { notCommander: true as const } : {}),
    ...(p.colorCount !== undefined ? { colorCount: p.colorCount } : {}),
    raw,
  };
}

/**
 * "artifact or enchantment", "creature or planeswalker", "artifact, creature, enchantment, or
 * land": a choice of permanent types, one type word each (CR 205.2a: the card types; a permanent
 * with either type matches). Two items are joined by " or ", more by commas with "or" before the
 * last (anything else is not English and is not read). Modifiers are not allowed in front: "tapped
 * creature or planeswalker" is ambiguous about what "tapped" modifies, so it stays unread.
 */
export function typeChoice(
  alternatives: string,
  subtypes = false,
  join: 'or' | 'and' | 'and/or' = 'or',
): Parser<string[]> {
  // Card types are lowercase in Oracle text and subtypes are capitalized (CR 205.3), so a list of
  // subtypes is matched with case and kept as written.
  const flags = subtypes ? 'u' : 'iu';
  const written = (word: string | undefined) =>
    subtypes ? (word ?? '') : (word ?? '').toLowerCase();
  return (ctx, pos) => {
    const first = map(pattern(new RegExp(`(?:${alternatives})${BOUNDARY}`, flags)), (m) =>
      written(m[0]),
    )(ctx, pos);
    if (!first.ok) return first;
    // One pattern per item, so a word that is not a type fails where the separator began and the
    // diagnostic points at "or Dragon", not past it.
    const more = many(
      map(
        pattern(new RegExp(`(, ${join} | ${join} |, )((?:${alternatives})${BOUNDARY})`, flags)),
        (m) => ({
          separator: (m[1] ?? '').toLowerCase(),
          type: written(m[2]),
        }),
      ),
    )(ctx, first.pos);
    if (!more.ok) return more;
    const items = more.value;
    const types = [first.value, ...items.map((i) => i.type)];
    const last = items[items.length - 1];
    if (last === undefined) return fail(ctx, pos);
    // "A or B": one " or ". "A, B, or C": commas, then ", or " before the last (the same with
    // "and", for the subjects of a statement: "Instant and sorcery spells").
    const shaped =
      items.slice(0, -1).every((i) => i.separator === ', ') &&
      (items.length > 1 ? last.separator === `, ${join} ` : last.separator === ` ${join} `);
    if (!shaped || new Set(types).size !== types.length) return fail(ctx, pos);
    return { ok: true, value: types, pos: more.pos };
  };
}

const TYPE_CHOICE: Parser<string[]> = typeChoice(PERMANENT_TYPES);

/**
 * "of the chosen type/color" (D-100) or "of that type" after a resolving creature-type choice
 * (D-566): the filter reads the answer carried by the resolution or by the source permanent.
 */
export const CHOSEN_SUFFIX: Parser<'type' | 'color'> = map(
  pattern(
    new RegExp(` of (?:the chosen (type|color)|that type|a type chosen this way)${BOUNDARY}`, 'iu'),
  ),
  (m) => (m[1] ?? 'type').toLowerCase() as 'type' | 'color',
);

const NOT_HISTORIC_SUFFIX = pattern(
  new RegExp(`(?: that(?:'s| is| are) not| that (?:isn't|aren't)) historic${BOUNDARY}`, 'iu'),
);

/**
 * Which subtype words a permanent phrase reads (stage P15, CR 205.3): none (the phrase is types and
 * modifiers only), every listed subtype, or every one but the five basic land types (a phrase whose
 * neighbour rule owns "a Forest": `condition.control-land-type`).
 */
export type SubtypeMode = false | 'all' | 'notBasicLand';

const isBasicLandType = (word: string): boolean => word in BASIC_LAND_TYPES;

/**
 * The subtype words of a phrase and the type words after them: "Plant creature" (subtypes, then
 * the type), "Elves" and "Forest" (subtypes alone, the last in the number the phrase asks for).
 * The words before a type are singular ("Elf creatures"); a bare subtype is the noun itself, so its
 * number must agree with the phrase (CR 205.3: a subtype is a word of the type line).
 */
function subtyped(
  plural: boolean,
  mode: Exclude<SubtypeMode, false>,
): Parser<{ subtypes: string[]; types: string[] }> {
  const allowed = (word: SubtypeWord) => mode === 'all' || !isBasicLandType(word.subtype);
  // One or more subtype words in a row ("Elf Warrior"), none of them a basic land type in the mode
  // that leaves those to another rule; the separator after the last is left unread.
  const run = separatedBy1(satisfy(SUBTYPE_WORD_NUMBERED, allowed), literal(' '));
  const prefixed: Parser<{ subtypes: string[]; types: string[] }> = map(
    sequence(
      satisfy(run, (words) => words.every((w) => w.plural !== true)),
      literal(' '),
      permanentNoun(plural),
    ),
    ([words, , types]) => ({ subtypes: words.map((w) => w.subtype), types }),
  );
  const bare: Parser<{ subtypes: string[]; types: string[] }> = map(
    satisfy(run, (words) => {
      const last = words[words.length - 1];
      if (last === undefined || words.slice(0, -1).some((w) => w.plural === true)) return false;
      // A planeswalker type names no group of permanents by itself ("Ugin planeswalker"), stage P34 (D-152); its plural alone does ("Jaces you control", Jace, Reality Sculptor,
      // CR 205.3j: only a planeswalker has a planeswalker type).
      if (words.some((w) => PLANESWALKER_TYPES.has(w.subtype) && w.plural !== true)) return false;
      // "Plains" is its own plural, but a bare "Plains" is what "Enchant Plains" names
      // (`noun.bare-land-type`), not a group of permanents.
      return (
        last.plural === plural ||
        (last.plural === null && !(plural && isBasicLandType(last.subtype)))
      );
    }),
    (words) => ({ subtypes: words.map((w) => w.subtype), types: [] as string[] }),
  );
  return choice(prefixed, bare);
}

/** The values of an object a comparison can read (stage P18, D-111). */
export type Comparable = 'power' | 'toughness' | 'manaValue' | 'powerOrToughness';

/** One comparison of a filter: which value, and how it is compared with the number. */
export interface Comparison extends IrComparison {
  readonly of: Comparable;
  /** Kozilek's Unsealing (CR 202.3): "with mana value 4, 5, or 6": the value is any one of these (`cmp` is `equal` and `value` the first). */
  readonly oneOf?: readonly number[];
}

const COMPARED_WORDS: Readonly<Record<string, Comparable>> = {
  power: 'power',
  toughness: 'toughness',
  'mana value': 'manaValue',
  'power or toughness': 'powerOrToughness',
};

/**
 * " with power 4 or greater", " with toughness 2 or less", " with mana value 3" (stage P18, D-111,
 * CR 202.3 mana value, CR 208.1 power and toughness): a number and, after "or", the direction. "Greater
 * than" and "less than" (strict) and another object's value are other wordings and are not read.
 * `only` narrows the values a phrase reads: a spell has no power or toughness on the stack.
 */
export function comparisonSuffix(only: readonly Comparable[]): Parser<Comparison> {
  return (ctx, pos) => {
    // Kozilek's Unsealing (CR 202.3): "with mana value 4, 5, or 6": a list of three or more values, any one of which the mana value is.
    if (only.includes('manaValue')) {
      const list = pattern(
        new RegExp(` with mana value (\\d+(?:, \\d+)+), or (\\d+)${BOUNDARY}(?! or )`, 'u'),
      )(ctx, pos);
      if (list.ok) {
        const values = [...(list.value[1] ?? '').split(', '), list.value[2] ?? ''].map(Number);
        const [first = 0] = values;
        return {
          ok: true,
          value: { of: 'manaValue', cmp: 'equal', value: first, oneOf: values },
          pos: list.pos,
        };
      }
    }
    const r = pattern(
      new RegExp(
        ` with (power or toughness|power|toughness|mana value) (\\d+)(?: or (greater|less))?${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const of = COMPARED_WORDS[(r.value[1] ?? '').toLowerCase()];
    const direction = (r.value[3] ?? '').toLowerCase();
    if (of === undefined || !only.includes(of)) return fail(ctx, pos);
    const cmp = direction === 'greater' ? 'atLeast' : direction === 'less' ? 'atMost' : 'equal';
    return { ok: true, value: { of, cmp, value: Number(r.value[2]) }, pos: r.pos };
  };
}

/** The filter with the comparison added, as the field the comparison names. */
export function withComparison(filter: IrFilter, comparison: Comparison | undefined): IrFilter {
  if (comparison === undefined) return filter;
  const { of, oneOf, ...compared } = comparison;
  if (oneOf !== undefined) {
    // "with mana value 4, 5, or 6" (Kozilek's Unsealing): one of the values, a disjunction distributed over the members the filter already has, as below.
    const withEach = (member: IrFilter): readonly IrFilter[] =>
      oneOf.map((value) => ({ ...member, [of]: { cmp: 'equal' as const, value } }));
    const { anyOf, ...rest } = filter;
    return {
      ...rest,
      anyOf: anyOf === undefined ? withEach({ raw: filter.raw }) : anyOf.flatMap(withEach),
    };
  }
  if (of === 'powerOrToughness') {
    // "with power or toughness 1 or less" (Tetsuko Umezawa, Fugitive, CR 208.1): the power or the toughness meets the comparison, a disjunction that is
    // distributed over the members the filter already has (A or B) and (P or T) = (A and P) or (A and T) or (B and P) or (B and T).
    const withEach = (member: IrFilter): readonly IrFilter[] => [
      { ...member, power: compared },
      { ...member, toughness: compared },
    ];
    const { anyOf, ...rest } = filter;
    return {
      ...rest,
      anyOf: anyOf === undefined ? withEach({ raw: filter.raw }) : anyOf.flatMap(withEach),
    };
  }
  return { ...filter, [of]: compared };
}

const ALL_COMPARABLE: readonly Comparable[] = ['power', 'toughness', 'manaValue'];

/** " with mana value X" (stage P31, CR 107.3a, 202.3): the mana value equal to the X announced for the ability. */
const MANA_VALUE_X: Parser<boolean> = map(
  pattern(new RegExp(` with mana value X${BOUNDARY}(?! or )`, 'u')),
  () => true,
);

/** " with lesser mana value" (Scrap Trawler, CR 202.3): less than the mana value of the permanent the trigger is about, which the lowering reads. */
const LESSER_MANA_VALUE: Parser<boolean> = map(
  pattern(new RegExp(` with lesser mana value${BOUNDARY}`, 'u')),
  () => true,
);

/**
 * " with power less than ~'s" (Mirko, CR 208.1): the power of the object the ability belongs to; a card outside the battlefield has its printed power. " with lesser power" (Gyrus,
 * Waker of Corpses) says the same of the creature with the ability.
 */
const POWER_LESS_THAN_SOURCE: Parser<boolean> = map(
  pattern(new RegExp(` with (?:power less than ~['’]s|lesser power)${BOUNDARY}`, 'u')),
  () => true,
);

/** " with total power 10 or less" (Reunion of the House, CR 208.1): the cards chosen together have power adding up to at most the number. */
const TOTAL_POWER_OR_LESS: Parser<number> = map(
  pattern(new RegExp(` with total power (\\d{1,3}) or less${BOUNDARY}`, 'u')),
  (m) => Number(m[1]),
);

/** " with total mana value 8 or less" (The War in Heaven, CR 202.3): the cards chosen together have mana values adding up to at most the number. */
const TOTAL_MANA_VALUE_OR_LESS: Parser<number> = map(
  pattern(new RegExp(` with total mana value (\\d{1,3}) or less${BOUNDARY}`, 'u')),
  (m) => Number(m[1]),
);

/** " with mana value X or less" (stage P68, D-230, CR 202.3): the mana value is at most the X a "where X is ..." defines. */
const MANA_VALUE_X_OR_LESS: Parser<boolean> = map(
  pattern(new RegExp(` with mana value X or less${BOUNDARY}`, 'u')),
  () => true,
);

/** " with power X or less" (CR 107.3a, 208.1): the limit of a target's power. */
const POWER_X_OR_LESS: Parser<boolean> = map(
  pattern(new RegExp(` with power X or less${BOUNDARY}`, 'u')),
  () => true,
);

/**
 * " each with mana value X or less" (Dance of the Manse, CR 202.3): the same limit said of every card of a plural phrase, "up to X target artifact cards each with mana value X or less".
 * Only the plural; "each" is no more than the way English says the limit holds for every one of the cards.
 */
const MANA_VALUE_EACH_X_OR_LESS: Parser<boolean> = map(
  pattern(new RegExp(` each with mana value X or less${BOUNDARY}`, 'u')),
  () => true,
);

/**
 * " whose controller was dealt combat damage by ~ this turn" (stage P31, CR 510.2, 120.2): the object's controller is a player the
 * source of the ability dealt combat damage to this turn.
 */
const DAMAGED_BY_SOURCE: Parser<boolean> = map(
  pattern(new RegExp(` whose controller was dealt combat damage by ~ this turn${BOUNDARY}`, 'iu')),
  () => true,
);

/**
 * " with power greater than its base power" (D-431, CR 208.4b): the object's power as it is now is more than its base power, the power before
 * counters and the effects that only modify it (the engine's `powerAboveBase`), and " with toughness greater than its power" (Ghalta the Immovable,
 * CR 208.1): the object's toughness as it is now is more than its power as it is now (the engine's `toughnessAbovePower`). Said of a creature only;
 * "greater than" any other number or value is not read (`comparisonSuffix` reads "with power 4 or greater").
 */
function powerAboveBase(plural: boolean): Parser<'base' | 'toughness'> {
  // "creatures you control each with power greater than its base power": the plural says "each" (Kutzil).
  const each = plural ? '(?: each)?' : '';
  return map(
    pattern(
      new RegExp(
        `${each} with (?:power greater than its base power|(toughness) greater than its power)${BOUNDARY}`,
        'iu',
      ),
    ),
    (m): 'base' | 'toughness' => (m[1] === undefined ? 'base' : 'toughness'),
  );
}

/**
 * " with base power 0" (CR 208.4b, 208.1: the power the object has before counters and the effects that only modify it), the engine's `basePowerIs`, " with base power and
 * toughness 2/2" (`basePowerIs` and `baseToughnessIs`) and " with base power or toughness 1" (Sword of the Squeak), its `basePowerOrToughnessIs`. Only whole numbers are read; a
 * comparison and "X" are not.
 */
/** What a "with base power ..." suffix says: the power alone, the power and the toughness, or the power or the toughness (exactly, or at most the number). */
type BasePt =
  | { basePowerIs: number; baseToughnessIs?: number }
  | { basePowerOrToughnessIs: number }
  | { basePowerOrToughnessAtMost: number };

/**
 * Angelic Aberration (CR 208.4b): "creatures each with base power or toughness 1 or less", the plural with "each" and the base power or toughness at most the number. "Or less" is
 * read of the power-or-toughness form only; "or greater" is not read.
 */
function basePowerSuffix(plural: boolean): Parser<BasePt> {
  const each = plural ? '(?: each)?' : '';
  return map(
    pattern(
      new RegExp(
        `${each} with base power (?:and toughness (\\d+)\\/(\\d+)|or toughness (\\d+)( or less)?|(\\d+))${BOUNDARY}`,
        'iu',
      ),
    ),
    (m): BasePt => {
      if (m[5] !== undefined) return { basePowerIs: Number(m[5]) };
      if (m[3] === undefined) return { basePowerIs: Number(m[1]), baseToughnessIs: Number(m[2]) };
      return m[4] === undefined
        ? { basePowerOrToughnessIs: Number(m[3]) }
        : { basePowerOrToughnessAtMost: Number(m[3]) };
    },
  );
}

/**
 * " with power less than ~'s power" (Auron, Venerated Guardian, CR 208.1): the object's power is less than the power of the permanent with the ability, as it is now (the engine's
 * `powerLessThanSource`). "or equal to" is `powerAtMostSource`. Not read: another object's power ("target creature's power"), a number.
 */
const powerLessThanSelf: Parser<'less' | 'atMost'> = map(
  // The Master, Mesmerist: "or equal to" includes the source's own power.
  pattern(
    new RegExp(
      ` with power less than( or equal to)? (?:this creature|~)['’]s power${BOUNDARY}`,
      'iu',
    ),
  ),
  (m) => (m[1] === undefined ? 'less' : 'atMost'),
);

/**
 * " with a counter on it", " with a +1/+1 counter on it", " with a stun counter on it" and, in the plural, " with counters on them",
 * " with +1/+1 counters on them" (stage P32, D-147, CR 122.1): the object has a counter, of any kind (`true`) or of the kind named.
 * "no" and "any" are never a kind (issue 1348, Damning Verdict): "with no counters on them" is `noCounterSuffix`'s.
 */
export function counterSuffix(plural: boolean): Parser<true | string> {
  const kind = '([+-]\\d+\\/[+-]\\d+|[a-z]+)';
  const re = plural
    ? new RegExp(` with (?!(?:no|any) )(?:${kind} )?counters on them${BOUNDARY}`, 'iu')
    : // Slurrk, All-Ingesting: "each creature you control that has a +1/+1 counter on it" says what "with a +1/+1 counter on it" says.
      new RegExp(` (?:with|that has) an? (?:${kind} )?counter on it${BOUNDARY}`, 'iu');
  return map(pattern(re), (m): true | string => (m[1] === undefined ? true : m[1].toLowerCase()));
}

/**
 * " without a counter on it", " without a +1/+1 counter on it" (CR 122.1; Wave Goodbye) and, in the plural, " without counters on them": the object has no counter, of any kind (`true`)
 * or of the kind named. The leading words are one pattern, so a "without" of another kind of suffix is not consumed.
 */
export function noCounterSuffix(plural: boolean): Parser<true | string> {
  const kind = '([+-]\\d+\\/[+-]\\d+|[a-z]+)';
  // Hindervines: "with no +1/+1 counters on them" says what "without +1/+1 counters on them" says, of the plural only.
  const re = plural
    ? new RegExp(` (?:without|with no) (?:${kind} )?counters on them${BOUNDARY}`, 'iu')
    : new RegExp(` without an? (?:${kind} )?counter on it${BOUNDARY}`, 'iu');
  return map(pattern(re), (m): true | string => (m[1] === undefined ? true : m[1].toLowerCase()));
}

/**
 * " with no abilities" (Ruxa, Patient Professor, CR 113.12): the object has no rules text at all, printed or given. It is no keyword list: "with no abilities" says every ability is
 * absent, which the engine's `ObjectFilter.noAbilities` reads after layer 6.
 */
export const NO_ABILITIES_SUFFIX: Parser<boolean> = map(
  pattern(new RegExp(` with no abilities${BOUNDARY}`, 'iu')),
  () => true,
);

/**
 * " with foretell" (Niko Defies Destiny, CR 702.143a) and " with mutate" (Otrimi, the Ever-Playful, CR 702.140a): a card that lists a foretell or a mutate cost, read from the card
 * itself, so a card in a graveyard has it; the engine's `ObjectFilter.hasForetell` and `hasMutate`. Said of a card outside the battlefield only (the graveyard phrase reads it).
 */
export const WITH_FORETELL_SUFFIX: Parser<'foretell' | 'mutate' | 'cycling'> = map(
  pattern(
    new RegExp(` with (foretell|mutate|a cycling ability|cycling abilities)${BOUNDARY}`, 'iu'),
  ),
  (m): 'foretell' | 'mutate' | 'cycling' => {
    const w = m[1]?.toLowerCase();
    return w === 'mutate' ? 'mutate' : w === 'foretell' ? 'foretell' : 'cycling';
  },
);

/**
 * " without mana abilities" (Midnight Arsonist, CR 605.1): the object has no mana ability, activated or triggered, printed or given; the engine's `ObjectFilter.noManaAbilities`. Plural
 * only: the singular is "without a mana ability", which is not read.
 */
export const NO_MANA_ABILITIES_SUFFIX: Parser<boolean> = map(
  pattern(new RegExp(` without mana abilities${BOUNDARY}`, 'iu')),
  () => true,
);

/**
 * " that has an activated ability with {T} in its cost" (Magewright's Stone, CR 602.1a): the object has an activated ability, a mana ability included, whose cost has the tap symbol;
 * the engine's `ObjectFilter.hasTapAbility`. Not read: "{Q}", "tap an untapped creature you control" in a cost (no symbol), a mana ability said alone.
 */
export const TAP_ABILITY_SUFFIX: Parser<boolean> = map(
  pattern(/ that (?:has|have) an activated ability with \{T\} in its cost(?![\p{L}\p{N}])/iu),
  () => true,
);

/** What " with flying" and " without flying" say (stage P29, D-133): the keyword, and whether it is had or not. */
export interface KeywordSuffix {
  readonly has: boolean;
  /** The keyword as `SIMPLE_KEYWORDS` spells it ("first strike"). */
  readonly keyword: string;
  /** "without flying or islandwalk" (Stormtide Leviathan, CR 702.14): the land type of a landwalk the object also lacks. Read only by `KEYWORD_OR_LANDWALK_SUFFIX`. */
  readonly notLandwalks?: readonly string[];
}

/**
 * " with flying", " without flying" (stage P29, CR 702): one keyword the engine can grant (the keywords without
 * parameters, `GRANTABLE_KEYWORDS`), had or not had. A list ("with flying or reach", "with flying and trample") says
 * more than one thing: what follows the first keyword is left unread, so the phrase around it does not read.
 */
export const KEYWORD_SUFFIX: Parser<KeywordSuffix> = (ctx, pos) => {
  for (const word of [...GRANTABLE_KEYWORDS.map(([name]) => name), 'toxic']) {
    const r = pattern(new RegExp(` (with|without) ${word.replace(' ', '\\s+')}${BOUNDARY}`, 'iu'))(
      ctx,
      pos,
    );
    if (r.ok) {
      const has = (r.value[1] ?? '').toLowerCase() === 'with';
      return { ok: true, value: { has, keyword: word }, pos: r.pos };
    }
  }
  return fail(ctx, pos);
};

/**
 * " without flying or islandwalk" (Stormtide Leviathan, CR 702.14a, 702.14e): a keyword the engine can grant and the landwalk of a basic land type, both lacked. A landwalk of
 * another land type is another ability, so each is named. Only the phrase of one noun reads it (`KEYWORD_SUFFIX` stays what it was for the other callers).
 */
export const KEYWORD_OR_LANDWALK_SUFFIX: Parser<KeywordSuffix> = (ctx, pos) => {
  for (const word of GRANTABLE_KEYWORDS.map(([name]) => name)) {
    const r = pattern(
      new RegExp(
        ` without ${word.replace(' ', '\\s+')} or (plains|island|swamp|mountain|forest)walk${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (r.ok) {
      const land = (r.value[1] ?? '').toLowerCase();
      return {
        ok: true,
        value: {
          has: false,
          keyword: word,
          notLandwalks: [land.charAt(0).toUpperCase() + land.slice(1)],
        },
        pos: r.pos,
      };
    }
  }
  return fail(ctx, pos);
};

/**
 * "Klingons and/or Warriors you control" (issue 77, K't'inga-Class Battle Cruiser, CR 205.3m, 115.1): subtypes said in the plural, joined by "and/or", none a basic land type; each
 * object has at least one of them. Only the target phrase "one or two target ..." reads it, as the rules that read "and/or" lists in other places have their own wording.
 */
export const PLURAL_SUBTYPES_AND_OR: Parser<IrFilter> = (ctx, pos) => {
  const r = sequence(typeChoice(SUBTYPE_WORD, true, 'and/or'), optional(CONTROL_SUFFIX, undefined))(
    ctx,
    pos,
  );
  if (!r.ok) return r;
  const [words, controller] = r.value;
  const named: string[] = [];
  for (const word of words) {
    const found = subtypeOf(word);
    if (found === undefined || found.plural === false || isBasicLandType(found.subtype)) {
      return fail(ctx, pos);
    }
    named.push(found.subtype);
  }
  const base = toFilter('battlefield', { ...NO_PARTS, controller }, ctx.text.slice(pos, r.pos));
  const anyOf = named.map((t): IrFilter => ({ subtypes: [t], raw: t }));
  return { ok: true, value: { ...base, anyOf }, pos: r.pos };
};

/** "nonland permanent you control": the filter of a phrase about permanents (CR 110.1). */
export function permanentPhrase(
  plural: boolean,
  subtypes: SubtypeMode = false,
  tokens = false,
): Parser<IrFilter> {
  const choose: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      TYPE_CHOICE,
      // "artifact, enchantment, or creature with power 4 or greater" (stage P33, D-150): a power or a toughness belongs to the creature
      // among the types, the only one that has either; it is said of the last one only.
      optional(quiet(comparisonSuffix(['power', 'toughness'])), undefined),
      // "creature or planeswalker with mana value 3 or less" (Obscura Charm, CR 202.3): every type has a mana value, so it is said of the whole phrase, not of the last member.
      optional(quiet(comparisonSuffix(['manaValue'])), undefined),
      // "artifact or creature with mana value X" (Deepfire Elemental, CR 107.3a, 202.3): the X announced for the ability, said of every type of the phrase.
      optional(quiet(MANA_VALUE_X), false),
      // "artifact, enchantment, or creature with flying" (Galadriel deck, group 1, Shower of Arrows): a keyword belongs to the creature among the types too, said of the last one only.
      optional(quiet(KEYWORD_SUFFIX), undefined),
      // Kogla, the Titan Ape (CR 508.5): "artifact or enchantment defending player controls": the players of an event too, as a single type reads them.
      optional(EVENT_CONTROL_SUFFIX, undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const [types, compared, manaValue, manaValueX, keyword, controller] = r.value;
    const last = types[types.length - 1];
    if (compared !== undefined && (types.length < 2 || last !== 'creature')) return fail(ctx, pos);
    if (
      keyword !== undefined &&
      (types.length < 2 || last !== 'creature' || compared !== undefined)
    ) {
      return fail(ctx, pos);
    }
    const base = toFilter('battlefield', { ...NO_PARTS, controller }, ctx.text.slice(pos, r.pos));
    const anyOf = types.map((t): IrFilter => {
      const member: IrFilter = {
        types: [t],
        raw: t,
        ...(t === last && keyword !== undefined
          ? keyword.has
            ? { keywords: [keyword.keyword] }
            : { notKeywords: [keyword.keyword] }
          : {}),
      };
      return t === last ? withComparison(member, compared) : member;
    });
    // Mana value is a comparison of the filter itself, which every member of `anyOf` must meet (CR 202.3), so a phrase of one type keeps its own reading.
    if (manaValue !== undefined && (types.length < 2 || compared !== undefined)) {
      return fail(ctx, pos);
    }
    if (manaValueX && (types.length < 2 || compared !== undefined || manaValue !== undefined)) {
      return fail(ctx, pos);
    }
    const compare = manaValue === undefined ? base : withComparison(base, manaValue);
    const whole = manaValueX ? { ...compare, manaValueX: true as const } : compare;
    return { ok: true, value: { ...whole, anyOf }, pos: r.pos };
  };
  // CR 700.12, 700.12a ("outlaws you control", "an outlaw you control"): the noun alone, the permanents that have at least one of the five outlaw creature types.
  const bareOutlaws: Parser<{ subtypes: string[]; types: string[]; outlaw?: true }> = map(
    pattern(new RegExp(`[Oo]utlaw${plural ? 's' : ''}${BOUNDARY}`, 'u')),
    () => ({ subtypes: [] as string[], types: [] as string[], outlaw: true as const }),
  );
  const nouns: Parser<{ subtypes: string[]; types: string[]; outlaw?: true }> =
    subtypes === false
      ? map(permanentNoun(plural), (types) => ({ subtypes: [] as string[], types }))
      : choice(
          bareOutlaws,
          subtyped(plural, subtypes),
          map(permanentNoun(plural), (types) => ({ subtypes: [] as string[], types })),
        );
  // The words after the noun: who controls it, "of the chosen type" and a comparison ("with power 4 or
  // greater"), in the orders cards use ("creatures you control of the chosen type", "creatures of the
  // chosen type you control", "creature you control with power 4 or greater", "creature with power 4
  // or greater you control").
  const tail: Parser<{
    controller:
      | 'you'
      | 'opponent'
      | 'triggerPlayer'
      | 'defendingPlayer'
      | 'enchantedPlayer'
      | undefined;
    chosen: 'type' | 'color' | undefined;
    notChosenType: boolean;
    notHistoric: boolean;
    compared: Comparison | undefined;
    keyword: KeywordSuffix | undefined;
    noAbilities: boolean;
    noManaAbilities: boolean;
    tapAbility: boolean;
    manaValueX: boolean;
    damaged: boolean;
    counter: true | string | undefined;
    noCounter: true | string | undefined;
    aboveBase: 'base' | 'toughness' | false;
    basePower: BasePt | undefined;
    lessThanSelf: false | 'less' | 'atMost';
    lesser: boolean;
  }> = (ctx, pos) => {
    const control = optional(EVENT_CONTROL_SUFFIX, undefined)(ctx, pos);
    if (!control.ok) return control;
    const notChosen = optional(
      quiet(
        pattern(/ that aren't of (?:the chosen type|a type chosen this way)(?![\p{L}\p{N}])/iu),
      ),
      undefined,
    )(ctx, control.pos);
    if (!notChosen.ok) return notChosen;
    // "each nonland permanent that's not historic" (Desynchronization, CR 700.6).
    const notHistoric = optional(quiet(NOT_HISTORIC_SUFFIX), undefined)(
      ctx,
      notChosen.value === undefined ? control.pos : notChosen.pos,
    );
    if (!notHistoric.ok) return notHistoric;
    const chosen = optional(quiet(CHOSEN_SUFFIX), undefined)(ctx, notHistoric.pos);
    if (!chosen.ok) return chosen;
    const compared = optional(
      quiet(comparisonSuffix([...ALL_COMPARABLE, 'powerOrToughness'])),
      undefined,
    )(ctx, chosen.pos);
    if (!compared.ok) return compared;
    // "with mana value X" (stage P31): the X announced for the ability.
    const manaValueX =
      compared.value === undefined
        ? optional(quiet(MANA_VALUE_X), false)(ctx, compared.pos)
        : { ok: true as const, value: false, pos: compared.pos };
    if (!manaValueX.ok) return manaValueX;
    // "creatures you control with flying", "creatures with flying you control" (stage P29).
    const keyword = optional(quiet(choice(KEYWORD_OR_LANDWALK_SUFFIX, KEYWORD_SUFFIX)), undefined)(
      ctx,
      manaValueX.pos,
    );
    if (!keyword.ok) return keyword;
    // "creatures you control with no abilities" (Ruxa, Patient Professor, CR 113.12).
    const noAbilities = optional(quiet(NO_ABILITIES_SUFFIX), false)(ctx, keyword.pos);
    if (!noAbilities.ok) return noAbilities;
    // "artifacts without mana abilities" (Midnight Arsonist, CR 605.1).
    const noManaAbilities = optional(quiet(NO_MANA_ABILITIES_SUFFIX), false)(ctx, noAbilities.pos);
    if (!noManaAbilities.ok) return noManaAbilities;
    // "target creature that has an activated ability with {T} in its cost" (Magewright's Stone, CR 602.1a).
    const tapAbility = optional(quiet(TAP_ABILITY_SUFFIX), false)(ctx, noManaAbilities.pos);
    if (!tapAbility.ok) return tapAbility;
    // "whose controller was dealt combat damage by ~ this turn" (stage P31).
    const damaged = optional(quiet(DAMAGED_BY_SOURCE), false)(ctx, tapAbility.pos);
    if (!damaged.ok) return damaged;
    // "creatures you control with a counter on it" (stage P32).
    const counter = optional(quiet(counterSuffix(plural)), undefined)(ctx, damaged.pos);
    if (!counter.ok) return counter;
    // "creatures without a +1/+1 counter on it" (Wave Goodbye, CR 122.1).
    const noCounter = optional(quiet(noCounterSuffix(plural)), undefined)(ctx, counter.pos);
    if (!noCounter.ok) return noCounter;
    // "creatures you control with power greater than its base power" (D-431), "with toughness greater than its power" (Ghalta the Immovable).
    const aboveBase = optional<'base' | 'toughness', false>(quiet(powerAboveBase(plural)), false)(
      ctx,
      noCounter.pos,
    );
    if (!aboveBase.ok) return aboveBase;
    let controller = control.value;
    // "creatures you control with base power 0" (Quandrix Unlimited deck, group G).
    const basePower = optional(quiet(basePowerSuffix(plural)), undefined)(ctx, aboveBase.pos);
    if (!basePower.ok) return basePower;
    // "creature defending player controls with power less than ~'s power" (Auron, Venerated Guardian).
    const lessThanSelf = optional(quiet(powerLessThanSelf), false as const)(ctx, basePower.pos);
    if (!lessThanSelf.ok) return lessThanSelf;
    // Clement, the Worrywort (CR 202.3, 603.2): "target creature you control with lesser mana value": less than the mana value of the permanent the trigger is about, which the
    // lowering reads (only in the trigger of a permanent entering).
    const lesser = optional(quiet(LESSER_MANA_VALUE), false)(ctx, lessThanSelf.pos);
    if (!lesser.ok) return lesser;
    let end = lesser.pos;
    // "creature of the chosen type you control", "creature with power 4 or greater you control".
    if (
      controller === undefined &&
      (chosen.value !== undefined ||
        compared.value !== undefined ||
        keyword.value !== undefined ||
        noAbilities.value ||
        noManaAbilities.value ||
        tapAbility.value ||
        counter.value !== undefined ||
        noCounter.value !== undefined ||
        aboveBase.value !== false ||
        basePower.value !== undefined ||
        lessThanSelf.value)
    ) {
      const late = optional(EVENT_CONTROL_SUFFIX, undefined)(ctx, end);
      if (!late.ok) return late;
      controller = late.value;
      end = late.pos;
    }
    return {
      ok: true,
      value: {
        controller,
        chosen: chosen.value,
        notChosenType: notChosen.value !== undefined,
        notHistoric: notHistoric.value !== undefined,
        compared: compared.value,
        keyword: keyword.value,
        noAbilities: noAbilities.value,
        noManaAbilities: noManaAbilities.value,
        tapAbility: tapAbility.value,
        manaValueX: manaValueX.value,
        damaged: damaged.value,
        counter: counter.value,
        noCounter: noCounter.value,
        aboveBase: aboveBase.value,
        basePower: basePower.value,
        lessThanSelf: lessThanSelf.value,
        lesser: lesser.value,
      },
      pos: end,
    };
  };
  const single: Parser<IrFilter> = (ctx, pos) => {
    // Gisa deck group 1 (D-476, CR 111.1): "a Zombie token you control with power 6 or greater", where the caller says what a token is: the word after the noun.
    const tokenWord: Parser<boolean> = tokens
      ? optional(
          map(pattern(new RegExp(` token${plural ? 's' : ''}${BOUNDARY}`, 'iu')), () => true),
          false,
        )
      : map(literal(''), () => false);
    // Squirreled Away deck, group 1 (Nadier's Nightblade, CR 111.1): "a token you control", the word "token" alone naming the noun (no card type).
    type NounParts = { subtypes: string[]; types: string[]; outlaw?: true };
    const nounAndToken: Parser<[NounParts, boolean]> = tokens
      ? choice(
          map(
            pattern(new RegExp(`token${plural ? 's' : ''}${BOUNDARY}`, 'iu')),
            (): [NounParts, boolean] => [{ subtypes: [], types: [] }, true],
          ),
          map(sequence(nouns, tokenWord), ([n, t]) => [n, t]),
          // CR 111.1 (Blood tokens, Zombie tokens, artifact tokens): in the plural the words before "tokens" stay singular ("the number of Blood tokens you control"), so the type or subtype is read in
          // the singular and the word "tokens" makes it a group of tokens.
          ...(plural
            ? [
                // Quiet: when the word "tokens" does not follow, the phrase stops where it did before (the diagnostics of "target creature." do not move).
                quiet(
                  map(
                    sequence(
                      choice(
                        ...(subtypes === false ? [] : [subtyped(false, subtypes)]),
                        map(permanentNoun(false), (types) => ({
                          subtypes: [] as string[],
                          types,
                        })),
                      ),
                      pattern(new RegExp(` tokens${BOUNDARY}`, 'iu')),
                    ),
                    ([n]): [NounParts, boolean] => [n, true],
                  ),
                ),
              ]
            : []),
        )
      : map(sequence(nouns, tokenWord), ([n, t]) => [n, t]);
    const r = sequence(
      many(choice(MODIFIER, COMMANDER_MODIFIER, NONCOMMANDER_MODIFIER)),
      nounAndToken,
      tail,
    )(ctx, pos);
    if (!r.ok) return r;
    const [
      modifiers,
      [noun, isToken],
      {
        controller,
        chosen,
        notChosenType,
        notHistoric,
        compared,
        keyword,
        noAbilities,
        noManaAbilities,
        tapAbility,
        manaValueX,
        damaged,
        counter,
        noCounter,
        aboveBase,
        basePower,
        lessThanSelf,
        lesser,
      },
    ] = r.value;
    const modified = modifiers.reduce<FilterParts>((acc, m) => m(acc), {
      ...NO_PARTS,
      types: noun.types,
      controller,
      ...(noun.outlaw === true ? { outlaw: true } : {}),
      ...(isToken ? { token: true } : {}),
      ...(noAbilities ? { noAbilities: true } : {}),
      ...(keyword === undefined
        ? {}
        : keyword.has
          ? { keywords: [keyword.keyword] }
          : {
              notKeywords: [keyword.keyword],
              ...(keyword.notLandwalks === undefined ? {} : { notLandwalks: keyword.notLandwalks }),
            }),
    });
    const parts = notHistoric ? withoutHistoric(modified) : modified;
    const filter = toFilter('battlefield', parts, ctx.text.slice(pos, r.pos));
    return {
      ok: true,
      value: withComparison(
        {
          ...filter,
          ...(noun.subtypes.length > 0 ? { subtypes: noun.subtypes } : {}),
          ...(chosen === undefined ? {} : { chosen }),
          ...(notChosenType ? { notChosenType: true as const } : {}),
          ...(manaValueX ? { manaValueX: true as const } : {}),
          ...(noManaAbilities ? { noManaAbilities: true as const } : {}),
          ...(tapAbility ? { hasTapAbility: true as const } : {}),
          ...(damaged ? { controllerDamagedBySource: true as const } : {}),
          ...(counter === undefined ? {} : { hasCounter: counter }),
          ...(noCounter === undefined ? {} : { noCounter }),
          ...(aboveBase === 'base' ? { powerAboveBase: true as const } : {}),
          ...(aboveBase === 'toughness' ? { toughnessAbovePower: true as const } : {}),
          ...(basePower === undefined ? {} : basePower),
          ...(lessThanSelf === 'less' ? { powerLessThanSource: true as const } : {}),
          ...(lessThanSelf === 'atMost' ? { powerAtMostSource: true as const } : {}),
          ...(lesser ? { lesserThanTriggerSubject: true as const } : {}),
        },
        compared,
      ),
      pos: r.pos,
    };
  };
  // "noncreature artifact or noncreature enchantment" (stage P15): a choice whose every member has
  // modifiers of its own. A modifier on the first member alone ("tapped creature or planeswalker") is
  // ambiguous and stays unread, so each member must carry at least one.
  // `plain` (Summon: Yojimbo, "artifact, enchantment, or tapped creature an opponent controls"): the member may have no modifier, so a list of plain types ends in one member that has them.
  const memberOf =
    (plain: boolean): Parser<IrFilter & { readonly hadModifiers?: boolean }> =>
    (ctx, pos) => {
      const r = sequence(
        satisfy(many(MODIFIER), (modifiers) => plain || modifiers.length > 0),
        typeWords(PERMANENT_TYPES, false),
      )(ctx, pos);
      if (!r.ok) return r;
      const [modifiers, types] = r.value;
      const parts = modifiers.reduce<FilterParts>((acc, m) => m(acc), { ...NO_PARTS, types });
      const { zone, ...filter } = toFilter('battlefield', parts, ctx.text.slice(pos, r.pos));
      void zone;
      return { ok: true, value: { ...filter, hadModifiers: modifiers.length > 0 }, pos: r.pos };
    };
  // `plain` false: every member has a modifier (the choice of stage P15). `plain` true (Summon: Yojimbo): a list of plain types may end in one member that has them.
  const modifiedChoiceOf =
    (plain: boolean): Parser<IrFilter> =>
    (ctx, pos) => {
      const first = memberOf(plain)(ctx, pos);
      if (!first.ok) return first;
      const more = many(
        map(sequence(pattern(/(, or | or |, )/i), memberOf(plain)), ([separator, filter]) => ({
          separator: separator[0].toLowerCase(),
          filter,
        })),
      )(ctx, first.pos);
      if (!more.ok) return more;
      const items = more.value;
      const last = items[items.length - 1];
      if (last === undefined) return fail(ctx, pos);
      // A modifier belongs to the one member it stands before: every member has one, or only the last does ("artifact, enchantment, or tapped creature"; "tapped creature or planeswalker" stays unread).
      const members = [first.value, ...items.map((i) => i.filter)];
      // Planeswalker Party deck (Nahiri, the Harbinger): "enchantment, tapped artifact, or tapped creature": plain members may come before the first member that has a modifier, and every
      // member after it has one ("tapped creature or planeswalker" stays unread).
      const firstModified = members.findIndex((m) => m.hadModifiers === true);
      if (
        firstModified < 0 ||
        !members.slice(firstModified).every((m) => m.hadModifiers === true)
      ) {
        return fail(ctx, pos);
      }
      const shaped =
        items.slice(0, -1).every((i) => i.separator === ', ') &&
        (items.length > 1 ? last.separator === ', or ' : last.separator === ' or ');
      if (!shaped) return fail(ctx, pos);
      const controller = optional(CONTROL_SUFFIX, undefined)(ctx, more.pos);
      if (!controller.ok) return controller;
      const base = toFilter(
        'battlefield',
        { ...NO_PARTS, controller: controller.value },
        ctx.text.slice(pos, controller.pos),
      );
      return {
        ok: true,
        value: { ...base, anyOf: members.map(({ hadModifiers: _had, ...member }) => member) },
        pos: controller.pos,
      };
    };
  const modifiedChoice = modifiedChoiceOf(false);
  const mixedChoice = modifiedChoiceOf(true);
  // "Angel or Cleric you control" (stage P28): a choice of creature types (or other subtypes) for one object, each
  // word a listed subtype in the singular (CR 205.3).
  const subtypeChoice: Parser<IrFilter> = (ctx, pos) => {
    if (subtypes === false) return fail(ctx, pos);
    const r = sequence(
      // Vodalian Wave-Knight: "each other Merfolk and/or Knight you control", the same union said "and/or".
      satisfy(
        choice(typeChoice(SUBTYPE_WORD, true), typeChoice(SUBTYPE_WORD, true, 'and/or')),
        (words) =>
          words.every((w) => {
            const found = subtypeOf(w);
            return (
              found !== undefined &&
              found.plural !== true &&
              (subtypes === 'all' || !isBasicLandType(found.subtype))
            );
          }),
      ),
      optional(CONTROL_SUFFIX, undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const [words, controller] = r.value;
    const base = toFilter('battlefield', { ...NO_PARTS, controller }, ctx.text.slice(pos, r.pos));
    const anyOf = words.map((w): IrFilter => ({ subtypes: [w], raw: w }));
    return { ok: true, value: { ...base, anyOf }, pos: r.pos };
  };
  // "target attacking Cleric, Rogue, Warrior, or Wizard" (Seasoned Dungeoneer, CR 508.1k, 205.3m): "attacking" says of the whole choice what it says of one creature type, so the filter
  // is an attacking creature that is one of the types (the engine's outer `attacking` with the `anyOf` of the types). Only "attacking" is read before a list of creature types.
  const attackingSubtypeChoice: Parser<IrFilter> = (ctx, pos) => {
    if (subtypes === false) return fail(ctx, pos);
    const lead = pattern(/attacking (?=[A-Z])/u)(ctx, pos);
    if (!lead.ok) return lead;
    const rest = subtypeChoice(ctx, lead.pos);
    if (!rest.ok) return rest;
    return {
      ok: true,
      value: { ...rest.value, attacking: true as const, raw: ctx.text.slice(pos, rest.pos) },
      pos: rest.pos,
    };
  };
  // "creature or Vehicle" (D-447, CR 205.2a, 205.3g): one card type and one subtype joined by " or ", in either order; a permanent with the type or with the subtype matches.
  const typeOrSubtype: Parser<IrFilter> = (ctx, pos) => {
    if (subtypes === false) return fail(ctx, pos);
    const type: Parser<string> = map(
      pattern(new RegExp(`(?:${PERMANENT_TYPES})${BOUNDARY}`, 'iu')),
      (m) => m[0].toLowerCase(),
    );
    const subtype: Parser<string> = map(
      satisfy(
        SUBTYPE_WORD_NUMBERED,
        (w) => w.plural !== true && (subtypes === 'all' || !isBasicLandType(w.subtype)),
      ),
      (w) => w.subtype,
    );
    const typeMember = (t: string): IrFilter => ({ types: [t], raw: t });
    const subtypeMember = (st: string): IrFilter => ({ subtypes: [st], raw: st });
    const r = sequence(
      choice(
        map(sequence(type, literal(' or '), subtype), ([t, , st]) => [
          typeMember(t),
          subtypeMember(st),
        ]),
        map(sequence(subtype, literal(' or '), type), ([st, , t]) => [
          subtypeMember(st),
          typeMember(t),
        ]),
      ),
      optional(CONTROL_SUFFIX, undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const [anyOf, controller] = r.value;
    const base = toFilter('battlefield', { ...NO_PARTS, controller }, ctx.text.slice(pos, r.pos));
    return { ok: true, value: { ...base, anyOf }, pos: r.pos };
  };
  // "up to two target artifacts and/or enchantments" (stage P33, D-150, CR 115.1): the targets are each of one of the types.
  const pluralAndOr: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      typeChoice(`(?:${PERMANENT_TYPES})s`, false, 'and/or'),
      optional(CONTROL_SUFFIX, undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const [words, controller] = r.value;
    const base = toFilter('battlefield', { ...NO_PARTS, controller }, ctx.text.slice(pos, r.pos));
    const anyOf = words.map((w): IrFilter => {
      const type = w.slice(0, -1);
      return { types: [type], raw: type };
    });
    return { ok: true, value: { ...base, anyOf }, pos: r.pos };
  };
  // Blood Rites deck (Sorin, Lord of Innistrad; CR 109.1, 205.2a): "up to three target creatures and/or other planeswalkers": "other" is said of the planeswalkers only, so the planeswalker
  // member leaves the source out and the creature member does not.
  const creaturesAndOtherPlaneswalkers: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      literal('creatures and/or other planeswalkers'),
      optional(CONTROL_SUFFIX, undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const base = toFilter(
      'battlefield',
      { ...NO_PARTS, controller: r.value[1] },
      ctx.text.slice(pos, r.pos),
    );
    return {
      ok: true,
      value: {
        ...base,
        anyOf: [
          { types: ['creature'], raw: 'creature' },
          { types: ['planeswalker'], raw: 'other planeswalker', other: true },
        ],
      },
      pos: r.pos,
    };
  };
  // Planeswalker Party deck (Mobilized District; CR 205.4, 205.2a): "legendary creature and planeswalker" is the legendary permanents that are creatures and/or planeswalkers (the ruling:
  // a legendary planeswalker that is also a creature counts once), the supertype of both words.
  const legendaryCreatureAndPlaneswalker: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      literal('legendary creature and planeswalker'),
      optional(CONTROL_SUFFIX, undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const base = toFilter(
      'battlefield',
      { ...NO_PARTS, controller: r.value[1] },
      ctx.text.slice(pos, r.pos),
    );
    return {
      ok: true,
      value: {
        ...base,
        supertypes: ['legendary'],
        anyOf: [
          { types: ['creature'], raw: 'creature' },
          { types: ['planeswalker'], raw: 'planeswalker' },
        ],
      },
      pos: r.pos,
    };
  };
  // Mox Amber (CR 205.4, 205.2a, 106.1b): "legendary creatures and planeswalkers you control" is the same group said in the plural: the permanents that are legendary and are
  // a creature or a planeswalker.
  const legendaryCreaturesAndPlaneswalkers: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      literal('legendary creatures and planeswalkers'),
      optional(CONTROL_SUFFIX, undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const base = toFilter(
      'battlefield',
      { ...NO_PARTS, controller: r.value[1] },
      ctx.text.slice(pos, r.pos),
    );
    return {
      ok: true,
      value: {
        ...base,
        supertypes: ['legendary'],
        anyOf: [
          { types: ['creature'], raw: 'creature' },
          { types: ['planeswalker'], raw: 'planeswalker' },
        ],
      },
      pos: r.pos,
    };
  };
  // Bag of Devouring (CR 111.1, 205.2a): "nontoken artifact or creature": "nontoken" is said once of the whole choice, so the permanent is not a token and is one of the types. Only
  // "nontoken" is shared this way; other modifiers before a choice ("tapped creature or planeswalker") stay unread.
  const nontokenChoice: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      pattern(/nontoken /i),
      satisfy(TYPE_CHOICE, (types) => types.length > 1),
      optional(CONTROL_SUFFIX, undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, types, controller] = r.value;
    const base = toFilter(
      'battlefield',
      { ...NO_PARTS, controller, token: false },
      ctx.text.slice(pos, r.pos),
    );
    return {
      ok: true,
      value: { ...base, anyOf: types.map((t): IrFilter => ({ types: [t], raw: t })) },
      pos: r.pos,
    };
  };
  // A choice of types is read for one object ("target artifact or enchantment"); plurals ("all
  // artifacts and enchantments") join with "and" and are not read.
  const phrase: Parser<IrFilter> = plural
    ? choice(
        quiet(legendaryCreaturesAndPlaneswalkers),
        quiet(pluralAndOr),
        quiet(creaturesAndOtherPlaneswalkers),
        single,
      )
    : choice(
        quiet(legendaryCreatureAndPlaneswalker),
        choose,
        quiet(nontokenChoice),
        quiet(modifiedChoice),
        quiet(mixedChoice),
        quiet(typeOrSubtype),
        quiet(subtypeChoice),
        quiet(attackingSubtypeChoice),
        single,
      );
  // "target artifact or enchantment with mana value X or less" (D2 group, Kinetic Ooze, CR 202.3): the mana value is at most the X a "where X is ..." defines, or the X of the spell
  // the permanent came from; the lowering says which, and refuses a text with neither.
  return (ctx, pos) => {
    const r = phrase(ctx, pos);
    if (!r.ok || plural) return r;
    // "target creature with power X or less" (Aryel): the power is at most the X the ability announced.
    const power = optional(quiet(POWER_X_OR_LESS), false)(ctx, r.pos);
    if (power.ok && power.value) {
      return {
        ok: true,
        value: { ...r.value, powerAtMostX: true as const, raw: ctx.text.slice(pos, power.pos) },
        pos: power.pos,
      };
    }
    const atMost = optional(quiet(MANA_VALUE_X_OR_LESS), false)(ctx, r.pos);
    if (!atMost.ok || !atMost.value) return r;
    return {
      ok: true,
      value: { ...r.value, manaValueAtMostX: true as const, raw: ctx.text.slice(pos, atMost.pos) },
      pos: atMost.pos,
    };
  };
}

/**
 * "artifacts, creatures, and enchantments", "artifacts and enchantments you control" (stage P31, CR 205.2a): permanents of any of the
 * card types named, in the plural, joined by "and" as a group of objects is ("all artifacts and enchantments": every artifact and every
 * enchantment). Two or more plural type words with no modifier, then who controls them; the filter is a choice of the types (`anyOf`).
 */
export const PLURAL_TYPE_UNION: Parser<IrFilter> = (ctx, pos) => {
  const r = sequence(
    typeChoice(`(?:${PERMANENT_TYPES})s`, false, 'and'),
    optional(CONTROL_SUFFIX, undefined),
  )(ctx, pos);
  if (!r.ok) return r;
  const [words, controller] = r.value;
  const base = toFilter('battlefield', { ...NO_PARTS, controller }, ctx.text.slice(pos, r.pos));
  const anyOf = words.map((w): IrFilter => {
    const type = w.slice(0, -1);
    return { types: [type], raw: type };
  });
  return { ok: true, value: { ...base, anyOf }, pos: r.pos };
};

/** A subtype as written on a card: one capitalized word ("Aura", "Equipment"), CR 205.3. */
export const SUBTYPE_WORD = '[A-Z][a-z]+(?:-[A-Z][a-z]+)?';

/**
 * "spell", "noncreature spell", "creature spell", "blue spell", "instant or sorcery spell",
 * "enchantment, instant, or sorcery spell", "Aura, Equipment, or Vehicle spell" (CR 112.1: a spell
 * is a card on the stack; CR 205.2a: its card types are those of the card). What the words before
 * "spell" say is a filter of the spells, read on the stack (`zone: 'stack'`, `stackKind: 'spell'`):
 * a modifier and a type word, a choice of types, or a choice of subtypes. As for a permanent, a
 * choice takes no modifier ("tapped creature or planeswalker" is ambiguous), and "tapped" and
 * "untapped" say nothing about a spell.
 */
export function spellPhrase(
  plural = false,
  options: { readonly permanentWord?: boolean } = {},
): Parser<IrFilter> {
  // Stage P31: "artifact spells" (the spells a permission is about) with `plural`.
  const spellWord = pattern(new RegExp(`spell${plural ? 's' : ''}${BOUNDARY}`, 'iu'));
  const choose: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      choice(
        map(typeChoice(CARD_TYPES), (words) => ({ words, subtypes: false })),
        map(typeChoice(SUBTYPE_WORD, true), (words) => ({ words, subtypes: true })),
      ),
      literal(' '),
      // "Faerie or Wizard permanent spell" (Archmage of Echoes, issue 138, CR 110.4b): a spell that will enter the battlefield as a permanent is one that is no instant and no sorcery.
      optional(literal('permanent '), null),
      spellWord,
    )(ctx, pos);
    if (!r.ok) return r;
    const { words, subtypes } = r.value[0];
    const permanent = r.value[2] !== null;
    // Only a choice of creature types says it: "instant or sorcery permanent spell" is nothing.
    if (permanent && !subtypes) return fail(ctx, pos);
    const base = toFilter(
      'stack',
      permanent ? { ...NO_PARTS, notTypes: ['instant', 'sorcery'] } : NO_PARTS,
      ctx.text.slice(pos, r.pos),
    );
    const anyOf = words.map(
      (w): IrFilter => (subtypes ? { subtypes: [w], raw: w } : { types: [w], raw: w }),
    );
    return { ok: true, value: { ...base, stackKind: 'spell', anyOf }, pos: r.pos };
  };
  const single: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      satisfy(
        map(many(MODIFIER), (modifiers) =>
          modifiers.reduce<FilterParts>((acc, m) => m(acc), NO_PARTS),
        ),
        (parts) =>
          parts.tapped === undefined &&
          parts.token === undefined &&
          !parts.attacking &&
          !parts.modified &&
          !parts.equipped &&
          !parts.enchanted &&
          !parts.goaded &&
          !parts.suspected &&
          !parts.goadedOrSuspected &&
          parts.facing === undefined,
      ),
      optional(
        map(sequence(typeWords(CARD_TYPES, false), literal(' ')), ([types]) => types),
        [] as string[],
      ),
      // "a blue permanent spell" (the Defiler cycle, CR 110.4b): a spell that will enter the battlefield as a permanent, one that is no instant and no sorcery. Not after a card type,
      // and only where the caller reads it (`permanentWord`).
      optional(
        map(
          satisfy(literal('permanent '), () => options.permanentWord === true),
          () => true as const,
        ),
        false as const,
      ),
      spellWord,
    )(ctx, pos);
    if (!r.ok) return r;
    const [parts, types, permanent] = r.value;
    if (permanent && types.length > 0) return fail(ctx, pos);
    const notTypes = permanent
      ? [...parts.notTypes, ...['instant', 'sorcery'].filter((t) => !parts.notTypes.includes(t))]
      : parts.notTypes;
    const filter = toFilter('stack', { ...parts, types, notTypes }, ctx.text.slice(pos, r.pos));
    return { ok: true, value: { ...filter, stackKind: 'spell' }, pos: r.pos };
  };
  const subtype: Parser<IrFilter> = (ctx, pos) => {
    // Lucky Clover (CR 205.3k, 715.3b): "an Adventure instant or sorcery spell": a subtype and a choice of card types, the spell having the subtype and one of the types.
    const chosen = sequence(
      map(pattern(new RegExp(`${SUBTYPE_WORD}${BOUNDARY}`, 'u')), (m) => m[0]),
      literal(' '),
      typeChoice(CARD_TYPES),
      literal(' '),
      spellWord,
    )(ctx, pos);
    if (chosen.ok) {
      const [word, , words] = chosen.value;
      const filter = toFilter('stack', NO_PARTS, ctx.text.slice(pos, chosen.pos));
      const anyOf = words.map((w): IrFilter => ({ types: [w], raw: w }));
      return {
        ok: true,
        value: { ...filter, stackKind: 'spell', subtypes: [word], anyOf },
        pos: chosen.pos,
      };
    }
    const r = sequence(
      map(pattern(new RegExp(`${SUBTYPE_WORD}${BOUNDARY}`, 'u')), (m) => m[0]),
      literal(' '),
      // "Dragon creature spell" (stage P34, D-152): a creature type and then the card types.
      optional(
        map(sequence(typeWords(CARD_TYPES, false), literal(' ')), ([types]) => types),
        [] as string[],
      ),
      spellWord,
    )(ctx, pos);
    if (!r.ok) return r;
    const types = r.value[2];
    const filter = toFilter('stack', { ...NO_PARTS, types }, ctx.text.slice(pos, r.pos));
    return {
      ok: true,
      value: { ...filter, stackKind: 'spell', subtypes: [r.value[0]] },
      pos: r.pos,
    };
  };
  // "noncreature or Dragon spell" (stage P29, D-133): a choice whose members are not all of one kind, each a modifier and
  // a card type ("noncreature", "colorless artifact") or a subtype of the table ("Dragon"), CR 205.2a, 205.3.
  const mixed: Parser<IrFilter> = (ctx, pos) => {
    const item: Parser<IrFilter> = (c, at) => {
      const modifiers = many(MODIFIER)(c, at);
      if (!modifiers.ok) return modifiers;
      if (modifiers.value.length > 0) {
        const parts = modifiers.value.reduce<FilterParts>((acc, m) => m(acc), NO_PARTS);
        if (
          parts.tapped !== undefined ||
          parts.token !== undefined ||
          parts.attacking ||
          parts.modified ||
          parts.equipped ||
          parts.enchanted ||
          parts.goaded ||
          parts.suspected ||
          parts.goadedOrSuspected ||
          parts.facing !== undefined ||
          parts.outlaw !== undefined
        )
          return fail(c, at);
        const types = optional(typeWords(CARD_TYPES, false), [] as string[])(c, modifiers.pos);
        if (!types.ok) return types;
        const { zone, ...filter } = toFilter(
          'stack',
          { ...parts, types: types.value },
          c.text.slice(at, types.pos),
        );
        void zone;
        return { ok: true, value: filter, pos: types.pos };
      }
      const types = typeWords(CARD_TYPES, false)(c, at);
      if (types.ok)
        return {
          ok: true,
          value: { types: types.value, raw: c.text.slice(at, types.pos) },
          pos: types.pos,
        };
      const word = satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true)(c, at);
      if (!word.ok) return word;
      return {
        ok: true,
        value: { subtypes: [word.value.subtype], raw: c.text.slice(at, word.pos) },
        pos: word.pos,
      };
    };
    const first = item(ctx, pos);
    if (!first.ok) return first;
    const more = many(
      map(
        sequence(choice(literal(', or '), literal(' or '), literal('or '), literal(', ')), item),
        ([separator, member]) => ({ separator, member }),
      ),
    )(ctx, first.pos);
    if (!more.ok) return more;
    const members = [first.value, ...more.value.map((m) => m.member)];
    if (members.length < 2) return fail(ctx, pos);
    // "A or B", "A, B, or C": one " or " for two, commas and ", or " before the last for more (anything else is not
    // English). "or " without the space is the end of a modifier that took its own ("noncreature or Dragon").
    const joins = more.value.map((m) => m.separator.replace(/^ /, ''));
    const lastJoin = joins[joins.length - 1];
    const shaped =
      joins.slice(0, -1).every((j) => j === ', ') &&
      (joins.length > 1 ? lastJoin === ', or ' : lastJoin === 'or ' || lastJoin === 'or');
    if (!shaped) return fail(ctx, pos);
    const end = sequence(optional(literal(' '), ''), spellWord)(ctx, more.pos);
    if (!end.ok) return end;
    const base = toFilter('stack', NO_PARTS, ctx.text.slice(pos, end.pos));
    return { ok: true, value: { ...base, stackKind: 'spell', anyOf: members }, pos: end.pos };
  };
  // "creature spell of the chosen type" (stage P15, D-100); "spell with mana value 3 or less" (stage P18:
  // a spell on the stack has the mana value of its card, with the announced X, CR 202.3e).
  // Monstrous Vortex (CR 208.1, 208.3): "a creature spell with power 5 or greater": a creature spell has the power printed on its card, so power is read only after "creature".
  const base = choice(choose, single, subtype, mixed);
  return (ctx, pos) => {
    const r = sequence(
      base,
      optional(quiet(CHOSEN_SUFFIX), undefined),
      optional(quiet(comparisonSuffix(['manaValue', 'power'])), undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const [filter, chosen, compared] = r.value;
    if (
      compared?.of === 'power' &&
      !(
        (filter.types ?? []).length === 1 &&
        filter.types?.[0] === 'creature' &&
        filter.anyOf === undefined
      )
    ) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: withComparison(chosen === undefined ? filter : { ...filter, chosen }, compared),
      pos: r.pos,
    };
  };
}

/**
 * "instant and sorcery spells" (D-329, CR 106.6, 205.2a): the spells of a list of card types joined by "and", the plural only (a spell has one of
 * the types, so the list is a choice, as in "artifact or creature spells"). The filter is the choice `spellPhrase` reads for "or": `anyOf` of one
 * member for each type.
 */
export function spellTypesAndPhrase(): Parser<IrFilter> {
  return (ctx, pos) => {
    const r = sequence(
      // Cormela, Glamour Thief: "instant and/or sorcery spells", the same choice said with "and/or".
      choice(typeChoice(CARD_TYPES, false, 'and'), typeChoice(CARD_TYPES, false, 'and/or')),
      literal(' '),
      pattern(new RegExp(`spells${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const words = r.value[0];
    const base = toFilter('stack', NO_PARTS, ctx.text.slice(pos, r.pos));
    const anyOf = words.map((w): IrFilter => ({ types: [w], raw: w }));
    return { ok: true, value: { ...base, stackKind: 'spell', anyOf }, pos: r.pos };
  };
}

/**
 * "instant, sorcery, Demon, and Spirit spells" (Séance Board, CR 106.6, 205.2a, 205.3m): a list of three or more card types and creature types joined by commas and a last ", and ", at
 * least one of each kind, a spell of any one of them. Card types are lowercase and creature types capitalized (CR 205.3). The filter is the spells whose `anyOf` holds one member for each word.
 * Not read: two words ("instant and sorcery spells" is `spellTypesAndPhrase`), one kind alone, a repeated word, "or", a missing "and" before the last word.
 */
export function mixedSpellListPhrase(): Parser<IrFilter> {
  const item = choice(
    map(pattern(new RegExp(`(?:${CARD_TYPES})${BOUNDARY}`, 'u')), (m) => ({
      word: m[0],
      subtype: false,
    })),
    map(pattern(new RegExp(`(?:${SUBTYPE_WORD})${BOUNDARY}`, 'u')), (m) => ({
      word: m[0],
      subtype: true,
    })),
  );
  return (ctx, pos) => {
    const first = item(ctx, pos);
    if (!first.ok) return first;
    const more = many(
      map(sequence(choice(literal(', and '), literal(', ')), item), ([sep, it]) => ({
        sep,
        ...it,
      })),
    )(ctx, first.pos);
    if (!more.ok) return more;
    const items = [{ sep: '', ...first.value }, ...more.value];
    const end = pattern(new RegExp(` spells${BOUNDARY}`, 'iu'))(ctx, more.pos);
    if (!end.ok) return end;
    const words = items.map((i) => i.word);
    const last = items[items.length - 1];
    const shaped =
      items.length >= 3 &&
      last?.sep === ', and ' &&
      items.slice(1, -1).every((i) => i.sep === ', ') &&
      new Set(words).size === words.length &&
      items.some((i) => i.subtype) &&
      items.some((i) => !i.subtype);
    if (!shaped) return fail(ctx, pos);
    const base = toFilter('stack', NO_PARTS, ctx.text.slice(pos, end.pos));
    const anyOf = items.map(
      (i): IrFilter =>
        i.subtype ? { subtypes: [i.word], raw: i.word } : { types: [i.word], raw: i.word },
    );
    return { ok: true, value: { ...base, stackKind: 'spell', anyOf }, pos: end.pos };
  };
}

/**
 * "Vampire, Cleric, and/or Demon spells" (Master of Dark Rites, CR 106.6, 205.3m): a list of creature types joined by commas and a last ", and/or " (two types: " and/or "), a spell of any one
 * of them ("and/or" makes the list a choice, as "or" does). The filter is the spells whose `anyOf` holds one member for each type. Not read: one type alone, a card type, a repeated type,
 * "and" or "or" alone, a missing "and/or" before the last word, the singular "spell".
 */
export function subtypeAndOrSpellListPhrase(): Parser<IrFilter> {
  const item = map(pattern(new RegExp(`(?:${SUBTYPE_WORD})${BOUNDARY}`, 'u')), (m) => m[0]);
  return (ctx, pos) => {
    const first = item(ctx, pos);
    if (!first.ok) return first;
    // Fail before more is consumed unless the list goes on with a comma or "and/or".
    const more = many(
      map(
        sequence(choice(literal(', and/or '), literal(' and/or '), literal(', ')), item),
        ([sep, w]) => ({
          sep,
          word: w,
        }),
      ),
    )(ctx, first.pos);
    if (!more.ok) return more;
    const items = [{ sep: '', word: first.value }, ...more.value];
    const end = pattern(new RegExp(` spells${BOUNDARY}`, 'iu'))(ctx, more.pos);
    if (!end.ok) return end;
    const words = items.map((i) => i.word);
    const last = items[items.length - 1];
    const shaped =
      items.length >= 2 &&
      (items.length === 2 ? last?.sep === ' and/or ' : last?.sep === ', and/or ') &&
      items.slice(1, -1).every((i) => i.sep === ', ') &&
      new Set(words).size === words.length;
    if (!shaped) return fail(ctx, pos);
    const base = toFilter('stack', NO_PARTS, ctx.text.slice(pos, end.pos));
    const anyOf = words.map((w): IrFilter => ({ subtypes: [w], raw: w }));
    return { ok: true, value: { ...base, stackKind: 'spell', anyOf }, pos: end.pos };
  };
}

/**
 * " that was put there from the battlefield this turn" (stage P37, D-180, CR 700.4): a card in a graveyard that went there from the battlefield
 * during this turn (a creature that died, an artifact that was destroyed).
 */
const PUT_THERE_THIS_TURN: Parser<
  'battlefield' | 'anywhere' | 'discardedOrLibrary' | 'library' | 'milled'
> = choice(
  // Garna, the Bloodflame (CR 404.1, 400.7): "all creature cards in your graveyard that were put there from anywhere this turn", read only of the plural.
  map(
    pattern(new RegExp(` that were put there from anywhere this turn${BOUNDARY}`, 'iu')),
    () => 'anywhere' as const,
  ),
  map(
    // "all creature cards ... that were put there from the battlefield this turn" (Thrilling Encore, issue 138): the plural of the same words.
    pattern(
      new RegExp(` that (?:was|were) put there from the battlefield this turn${BOUNDARY}`, 'iu'),
    ),
    () => 'battlefield' as const,
  ),
  // Ahoy Mateys deck, Ghost of Ramirez DePietro (CR 701.9, 701.17): "that was discarded or put there from a library this turn".
  map(
    pattern(
      new RegExp(` that was discarded or put there from a library this turn${BOUNDARY}`, 'iu'),
    ),
    () => 'discardedOrLibrary' as const,
  ),
  // Captain N'ghathrod (CR 404.1, 701.17): "that was put there from their library this turn", read only of an opponent's graveyard.
  map(
    pattern(new RegExp(` that was put there from their library this turn${BOUNDARY}`, 'iu')),
    () => 'library' as const,
  ),
  // Raul, Trouble Shooter, Tato Farmer (CR 701.17a, 404.1): "that was milled this turn", read only of a card in any graveyard.
  map(
    pattern(new RegExp(` that (?:was|were) milled this turn${BOUNDARY}`, 'iu')),
    () => 'milled' as const,
  ),
);

/** The artifact and enchantment types (CR 205.3g, 205.3h) a graveyard phrase may name in a choice without a card type ("Equipment or Vehicle card"): none is a creature type. */
const NONCREATURE_PERMANENT_SUBTYPES: ReadonlySet<string> = new Set([
  'Aura',
  'Equipment',
  'Vehicle',
  'Saga',
  'Food',
  'Clue',
  'Treasure',
  'Blood',
  'Map',
  'Fortification',
  'Shrine',
  'Curse',
  'Class',
  'Room',
]);

/** What stands before "card" in a graveyard phrase: types, a choice of types, subtypes (stage P15). */
interface CardWords {
  readonly types: readonly string[];
  readonly anyOf: readonly string[];
  readonly subtypes: readonly string[];
  /** "non-Dragon creature card" (CR 205.3d): creature types the card does not have. */
  readonly notSubtypes?: readonly string[];
  /** "outlaw creature card" (true), "non-outlaw creature card" (false) (CR 700.12): at least one of the five outlaw creature types, or none. */
  readonly outlaw?: boolean;
  /** "nonlegendary creature card" (CR 205.4): supertypes the card does not have. */
  readonly notSupertypes?: readonly string[];
  /** "basic land card" (CR 205.4, 205.4a): supertypes the card has; only "basic" with the land type is read. */
  readonly supertypes?: readonly string[];
  /** "nonland card" (issue 102, CR 205.2a): card types the card does not have. */
  readonly notTypes?: readonly string[];
  /** "black creature card" (Call to the Netherworld, CR 105.1, 202.2): the color the card has; one color word only. */
  readonly colors?: readonly string[];
  /** Members of the choice that say more than a type (stage P68, D-230: "non-Aura enchantment"), after the types of `anyOf`. */
  readonly extra?: readonly IrFilter[];
  /** D-278: a choice of creature types ("Angel or Human creature card"): the card has one of them, besides the types. */
  readonly subtypeAnyOf?: readonly string[];
  /** "historic card" (Elena, Turk Recruit, CR 700.6): an artifact, a legendary card or a Saga. */
  readonly historic?: true;
}

/**
 * "creature card from your graveyard" (CR 404.1): any owner's graveyard or only yours. The words
 * before "card" are a type ("creature"), a choice of types for one card ("instant or sorcery": the
 * card has either type, CR 205.2a; one card only, so not in the plural), creature types and a type
 * ("Zombie creature card"), or nothing.
 */
export function graveyardPhrase(
  plural: boolean,
  // D-362: "target creature cards in your graveyard" (Victimize, "Choose two target creature cards in your graveyard"): the same cards, said with "in".
  preposition:
    | 'from'
    | 'in'
    | 'inAny'
    // Command the Dreadhorde (CR 404.1): "any number of target creature and/or planeswalker cards in graveyards", the cards of every graveyard, so no owner (the plural only).
    | 'inGraveyards'
    | 'inOpponents'
    | 'fromThatPlayer'
    // Wrexial, the Risen Deep: "target instant or sorcery card from that player's graveyard" in a trigger about a player: the player the event is about (Neyam Shai Murad says "their graveyard" of the same player).
    | 'fromTriggerPlayer'
    // Mysterious Stranger: "for each graveyard ..., exile target instant or sorcery card from that graveyard": any graveyard, the slot takes one for each.
    | 'fromThatGraveyard'
    | 'fromTheirs'
    | 'fromPlayers'
    | 'single'
    | 'sharedZone'
    // Fell Shepherd: "all creature cards that were put into your graveyard from the battlefield this turn".
    | 'putIntoYours' = 'from',
  // Puca's Covenant: "target permanent card with mana value less than or equal to the number of counters on that creature from your graveyard": the amount a caller reads after the
  // " with mana value less than or equal to " words, which the filter keeps as `manaValueAtMostAmount` for the lowering.
  amountLimit?: Parser<IrAmount>,
  // Issue 102 (Tasigur): "a nonland card from your graveyard", read only by a caller that asks for it (a target's "nonland card" is another rule's reading).
  allowNonland = false,
  // Reunion of the House: "any number of target creature cards with total power 10 or less from your graveyard", read only where the caller asks for it.
  allowTotalPower = false,
  // "all instant and sorcery cards": only the "all" form reads a list joined by "and" as a choice of kinds; "target creature and planeswalker cards" stays unread.
  andList = false,
  // Mirko, Obsessive Theorist (CR 208.1, 603.4): "target creature card with power less than ~'s from your graveyard", read only where the caller asks for it.
  allowPowerLessThanSource = false,
  // Jailbreak (CR 202.3, 603.12): "permanent card with equal or lesser mana value from your graveyard", compared with the permanent an instruction before it put onto the battlefield; read only where the caller asks for it.
  allowEqualOrLesser = false,
  // The War in Heaven (CR 202.3): "up to three target creature cards with total mana value 8 or less in your graveyard", read only where the caller asks for it.
  allowTotalManaValue = false,
): Parser<IrFilter> {
  const owner: Parser<'you' | 'opponent' | 'defendingPlayer' | 'triggerPlayer' | undefined> =
    preposition === 'putIntoYours'
      ? map(
          pattern(
            new RegExp(
              ` that were put into your graveyard from the battlefield this turn${BOUNDARY}`,
              'iu',
            ),
          ),
          () => 'you' as const,
        )
      : preposition === 'single'
        ? // Waste Management (CR 115.1, 404.1): "up to two target cards from a single graveyard": any one graveyard, so no owner; the noun says it is one.
          map(literal(' from a single graveyard'), () => undefined)
        : preposition === 'sharedZone'
          ? // Thwart the Grave: "Return target creature card and up to one target Cleric creature card from your graveyard": the first card has no zone words of its own, the last
            // one's "from ..." says where both lie. The caller gives the first the owner of the last.
            map(literal(''), () => undefined)
          : preposition === 'fromTheirs'
            ? // "each player exiles all creature cards from their graveyard" (CR 404.1, 101.4): the graveyard of each player the subject names; with every player named that is every
              // graveyard, so no owner. The caller reads it only after "each player".
              map(literal(' from their graveyard'), () => undefined)
            : preposition === 'fromPlayers'
              ? // Crypt Incursion, "all creature cards from target player's graveyard": the owner is the player the words after "from " name, which the caller reads (`noun.all-graveyard-cards`).
                map(
                  pattern(/ from (?=(?:target|each) (?:player|opponent)['’]s graveyard)/i),
                  () => undefined,
                )
              : preposition === 'fromThatGraveyard'
                ? map(literal(' from that graveyard'), () => undefined)
                : preposition === 'fromTriggerPlayer'
                  ? map(
                      pattern(/ from (?:that player['’]s|their) graveyard/i),
                      () => 'triggerPlayer' as const,
                    )
                  : preposition === 'fromThatPlayer'
                    ? // "for each opponent, ... target instant or sorcery card from that player's graveyard" (the Diluvian Primordial group): the graveyard of the opponent the slot is for.
                      map(pattern(/ from that player['’]s graveyard/i), () => 'opponent' as const)
                    : preposition === 'inAny'
                      ? // Issue 159 (Havengul Lich): "target creature card in a graveyard": any player's graveyard, so no owner.
                        map(literal(' in a graveyard'), () => undefined)
                      : preposition === 'inGraveyards'
                        ? map(literal(' in graveyards'), () => undefined)
                        : preposition === 'inOpponents'
                          ? // Captain N'ghathrod: "target artifact or creature card in an opponent's graveyard": the graveyard of any opponent.
                            map(
                              pattern(/ in an opponent['’]s graveyard/i),
                              () => 'opponent' as const,
                            )
                          : preposition === 'in'
                            ? map(literal(' in your graveyard'), () => 'you' as const)
                            : choice(
                                map(literal(' from your graveyard'), () => 'you' as const),
                                map(literal(' from a graveyard'), () => undefined),
                                map(
                                  pattern(/ from an opponent['’]s graveyard/i),
                                  () => 'opponent' as const,
                                ),
                                // Blue Mage's Cane (CR 508.5, 404.1): "from defending player's graveyard", in the ability of a creature that attacks: the cards the player it attacks owns.
                                map(
                                  pattern(/ from defending player['’]s graveyard/i),
                                  () => 'defendingPlayer' as const,
                                ),
                                // "all creature cards from all graveyards" (stage P15): every graveyard, so no owner.
                                ...(plural
                                  ? [map(literal(' from all graveyards'), () => undefined)]
                                  : []),
                                // Thrilling Encore (issue 138): "all creature cards in all graveyards", said with "in".
                                ...(plural
                                  ? [map(literal(' in all graveyards'), () => undefined)]
                                  : []),
                                // "one, two, or three target creature cards from graveyards" (Aberrant Return): any player's graveyards, so no owner.
                                ...(plural
                                  ? [map(literal(' from graveyards'), () => undefined)]
                                  : []),
                              );
  const choiceOfTypes: Parser<CardWords> = map(
    sequence(
      choice(
        typeChoice(CARD_TYPES, false, 'and/or'),
        typeChoice(CARD_TYPES),
        // Wisdom of Ages, "all instant and sorcery cards from your graveyard": in the plural the list names the kinds that are wanted, a card of any of them (CR 205.2a);
        // never in the singular ("target artifact and creature card" is no card of the game).
        ...(plural && andList ? [typeChoice(CARD_TYPES, false, 'and')] : []),
      ),
      literal(' '),
    ),
    ([words]): CardWords => ({ types: [], anyOf: words, subtypes: [] }),
  );
  // "non-Dragon creature card" (CR 205.3d): the card has none of these creature types.
  const nonSubtypes: Parser<string[]> = many(
    map(
      sequence(
        literal('non-'),
        satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
        literal(' '),
      ),
      ([, w]) => w.subtype,
    ),
  );
  const typed: Parser<CardWords> = map(
    sequence(
      // "nonlegendary creature card" (CR 205.4: legendary is a supertype), the engine's `notSupertypes`.
      optional(
        map(literal('nonlegendary '), () => ['legendary']),
        [] as string[],
      ),
      // "a nonland card from your graveyard" (Tasigur, issue 102): the card is no land card.
      optional(allowNonland ? map(literal('nonland '), () => ['land']) : fail, [] as string[]),
      // "target basic land card from your graveyard" (Groundskeeper, CR 205.4, 205.4a): the supertype basic, said only with the land type.
      // Loyal Retainers (CR 205.4): "target legendary creature card from your graveyard", the supertype legendary with a card type.
      optional(
        choice(
          map(literal('basic '), () => ['basic']),
          map(literal('legendary '), () => ['legendary']),
        ),
        [] as string[],
      ),
      nonSubtypes,
      // Call to the Netherworld (CR 105.1, 202.2): "target black creature card from your graveyard": a card has the color its mana cost gives it; one color word.
      optional(
        map(pattern(new RegExp(`(${COLOR_WORDS.join('|')}) `, 'iu')), ([, color]) => [
          (color ?? '').toLowerCase(),
        ]),
        [] as string[],
      ),
      // CR 700.12: "outlaw creature card from your graveyard" (Back in Town, Charred Graverobber); outlaw is no creature type.
      optional(
        choice(
          map(literal('outlaw '), () => true),
          map(literal('non-outlaw '), () => false),
        ),
        undefined,
      ),
      many(
        map(
          sequence(
            satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
            literal(' '),
          ),
          ([w]) => w.subtype,
        ),
      ),
      optional(
        map(sequence(typeWords(CARD_TYPES, false), literal(' ')), ([types]) => types),
        [] as string[],
      ),
    ),
    ([
      notSupertypes,
      notTypes,
      basic,
      notSubtypes,
      colors,
      outlaw,
      subtypes,
      types,
    ]): CardWords => ({
      types,
      anyOf: [],
      subtypes,
      ...(basic.length > 0 ? { supertypes: basic } : {}),
      ...(outlaw === undefined ? {} : { outlaw }),
      ...(notTypes.length > 0 ? { notTypes } : {}),
      ...(colors.length > 0 ? { colors } : {}),
      ...(notSubtypes.length > 0 ? { notSubtypes } : {}),
      ...(notSupertypes.length > 0 ? { notSupertypes } : {}),
    }),
  );
  // "nonland permanent card" (stage P33, D-150, CR 110.1, 205.2a): a card that is a permanent card is of one of the permanent types, so the
  // words say a choice of them, less the types the modifiers leave out ("nonland": not a land card). An instant or a sorcery is no
  // permanent card, which a `notTypes` filter would not say.
  const permanentCards: Parser<CardWords> = (ctx, pos) => {
    const r = sequence(
      many(MODIFIER),
      // "Dragon permanent card" (Bladewing the Risen, CR 205.3m): the card has the creature type, besides being of a permanent type.
      many(
        map(
          sequence(
            satisfy(
              SUBTYPE_WORD_NUMBERED,
              (w) => w.plural !== true && readCreatureType(w.subtype) !== undefined,
            ),
            literal(' '),
          ),
          ([w]) => w.subtype,
        ),
      ),
      pattern(new RegExp(`permanent${BOUNDARY}`, 'iu')),
      literal(' '),
    )(ctx, pos);
    if (!r.ok) return r;
    const parts = r.value[0].reduce<FilterParts>((acc, m) => m(acc), NO_PARTS);
    // Only the words that leave a type out: a color, a supertype or a state is more than this reading says.
    const plain =
      parts.colors.length === 0 &&
      parts.notColors.length === 0 &&
      // Primevals' Glorious Rebirth (CR 205.4): "legendary permanent card", a legendary card of any permanent type; another supertype is more than this reading says.
      parts.supertypes.every((s) => s === 'legendary') &&
      parts.tapped === undefined &&
      parts.token === undefined &&
      parts.notSubtypes.length === 0 &&
      !parts.colorless &&
      parts.notSupertypes.length === 0 &&
      !parts.attacking &&
      !parts.historic &&
      !parts.modified &&
      !parts.goaded &&
      !parts.suspected &&
      !parts.goadedOrSuspected &&
      parts.facing === undefined &&
      !parts.equipped &&
      !parts.enchanted &&
      parts.outlaw === undefined &&
      parts.colorCount === undefined;
    const left = PERMANENT_CARD_TYPES.filter((t) => !parts.notTypes.includes(t));
    if (!plain || left.length === 0) return fail(ctx, pos);
    // Issue 114 (CR 205.2a): a card of two types is of both, so "nonland" also leaves out an artifact land or a creature land (Dryad Arbor) the choice of types would match.
    const notTypes = parts.notTypes.length > 0 ? { notTypes: parts.notTypes } : {};
    const supertypes = parts.supertypes.length > 0 ? { supertypes: [...parts.supertypes] } : {};
    return {
      ok: true,
      value: { types: [], anyOf: left, subtypes: r.value[1], ...notTypes, ...supertypes },
      pos: r.pos,
    };
  };
  // "artifact, creature, or non-Aura enchantment card" (stage P68, D-230, CR 205.2a, 205.3h): a choice of card types in which the last is an enchantment that is no Aura.
  const withNonAura: Parser<CardWords> = (ctx, pos) => {
    const r = pattern(
      /((?:artifact|creature|land|planeswalker|battle)(?:, (?:artifact|creature|land|planeswalker|battle))*),? (?:or|and\/or) non-Aura enchantment /iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const types = (r.value[1] ?? '').split(', ').map((t) => t.toLowerCase());
    if (new Set(types).size !== types.length) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        types: [],
        anyOf: types,
        subtypes: [],
        extra: [{ types: ['enchantment'], notSubtypes: ['Aura'], raw: 'non-Aura enchantment' }],
      },
      pos: r.pos,
    };
  };
  // "Angel or Human creature card" (D-278, CR 205.3m): a creature card that has either of two creature types ("target Angel or Human creature card from your
  // graveyard", Bruna's cast trigger). One card only, so not in the plural; the word "creature" must follow the types, so "Angel or Human card" alone and
  // "Angel or Human land card" are not read (a creature type on a card of another type is not built).
  const subtypeChoiceWords: Parser<CardWords> = (ctx, pos) => {
    const r = sequence(
      satisfy(typeChoice(SUBTYPE_WORD, true), (list) =>
        // Creature types only (a land or Aura type with a card type is another phrase).
        list.every((w) => {
          const found = readCreatureType(w);
          return found !== undefined && found.plural !== true;
        }),
      ),
      literal(' '),
      typeWords('creature', false),
      literal(' '),
    )(ctx, pos);
    if (!r.ok) return r;
    const [list, , types] = r.value;
    return {
      ok: true,
      value: { types, anyOf: [], subtypes: [], subtypeAnyOf: list },
      pos: r.pos,
    };
  };
  // Issue 77 (The Promise of Kahless, CR 205.3m): "all Klingon and Warrior creature cards from your graveyard": the creature cards that have either creature type, the plural with
  // "and" that only the "all" form reads (`andList`), with the word "creature" after the types as `subtypeChoiceWords` asks of the singular.
  const subtypeAndWords: Parser<CardWords> = (ctx, pos) => {
    if (!andList) return fail(ctx, pos);
    const r = sequence(
      satisfy(typeChoice(SUBTYPE_WORD, true, 'and'), (list) =>
        list.every((w) => {
          const found = readCreatureType(w);
          return found !== undefined && found.plural !== true;
        }),
      ),
      literal(' '),
      typeWords('creature', false),
      literal(' '),
    )(ctx, pos);
    if (!r.ok) return r;
    const [list, , types] = r.value;
    return {
      ok: true,
      value: { types, anyOf: [], subtypes: [], subtypeAnyOf: list },
      pos: r.pos,
    };
  };
  // "Plant, Treefolk, or land card" (Kirri, Talented Sprout, CR 205.2a, 205.3m): one card that is any of the listed creature types or card types, the list sharing the one word
  // "card". Both kinds must be present (a list of types alone is `choiceOfTypes`, of creature types alone `subtypeChoiceWords`, which needs the word "creature").
  const mixedChoiceWords: Parser<CardWords> = (ctx, pos) => {
    const r = sequence(
      satisfy(typeChoice(`${SUBTYPE_WORD}|${CARD_TYPES}`, true), (list) => {
        const isType = (w: string) => w === w.toLowerCase();
        return (
          list.some(isType) &&
          list.some((w) => !isType(w)) &&
          list.every((w) => isType(w) || (readCreatureType(w)?.plural ?? false) !== true)
        );
      }),
      literal(' '),
    )(ctx, pos);
    if (!r.ok) return r;
    const [list] = r.value;
    const isType = (w: string) => w === w.toLowerCase();
    return {
      ok: true,
      value: {
        types: [],
        anyOf: list.filter(isType),
        subtypes: [],
        extra: list.filter((w) => !isType(w)).map((w): IrFilter => ({ subtypes: [w], raw: w })),
      },
      pos: r.pos,
    };
  };
  // "Aura or Equipment card" (issue 89, Forum Filibuster, CR 205.3g, 205.3h): a card that is an Aura or is an Equipment, one card only (the subtypes of an enchantment and of an
  // Limit Break deck, group 1 (Unfinished Business): "up to two target Aura and/or Equipment cards", the same cards said with "and/or", also in the plural.
  // artifact; no type word is said).
  const auraOrEquipment: Parser<CardWords> = map(
    choice(literal('Aura or Equipment '), literal('Aura and/or Equipment ')),
    () => ({
      types: [],
      anyOf: [],
      subtypes: [],
      subtypeAnyOf: ['Aura', 'Equipment'],
    }),
  );
  // "Equipment or Vehicle card" (Cid, Freeflier Pilot, CR 205.3g, 205.3h): a card that has either of two or more artifact or enchantment types, one card only; no card type is said,
  // so the words are the subtypes alone (a creature type after "or" is another reading, `subtypeChoiceWords`).
  const permanentSubtypeChoice: Parser<CardWords> = (ctx, pos) => {
    const r = sequence(
      satisfy(typeChoice(SUBTYPE_WORD, true), (list) =>
        list.every((w) => NONCREATURE_PERMANENT_SUBTYPES.has(w)),
      ),
      literal(' '),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { types: [], anyOf: [], subtypes: [], subtypeAnyOf: r.value[0] },
      pos: r.pos,
    };
  };
  // "historic card", "non-Assassin historic card" (Elena, Turk Recruit, CR 700.6, 205.3d): an artifact card, a legendary card or a Saga card, less the creature types it must not have.
  const historicWords: Parser<CardWords> = map(
    sequence(nonSubtypes, literal('historic ')),
    ([notSubtypes]): CardWords => ({
      types: [],
      anyOf: [],
      subtypes: [],
      historic: true,
      ...(notSubtypes.length > 0 ? { notSubtypes } : {}),
    }),
  );
  const words: Parser<CardWords> = plural
    ? choice(
        permanentCards,
        withNonAura,
        choiceOfTypes,
        quiet(subtypeAndWords),
        quiet(historicWords),
        auraOrEquipment,
        typed,
      )
    : choice(
        permanentCards,
        withNonAura,
        choiceOfTypes,
        quiet(mixedChoiceWords),
        quiet(subtypeChoiceWords),
        auraOrEquipment,
        quiet(permanentSubtypeChoice),
        quiet(historicWords),
        typed,
      );
  // "Dragon creature card or Ugin planeswalker card from your graveyard" (stage P34, D-152, CR 205.2a, 205.3j): one card that is either kind,
  // each kind a creature type and a card type ("Dragon creature card") or a planeswalker type ("Ugin planeswalker card"). Two or more kinds,
  // each with a type or a subtype; the owner follows the last.
  const kindOfCard: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(typed, pattern(new RegExp(`card${BOUNDARY}`, 'iu')))(ctx, pos);
    if (!r.ok) return r;
    const [{ types, subtypes, notSubtypes, notSupertypes, notTypes, colors, outlaw }] = r.value;
    if (types.length === 0 && subtypes.length === 0) return fail(ctx, pos);
    // An outlaw kind inside a union is another reading, not built here.
    if (outlaw !== undefined) return fail(ctx, pos);
    // A negated supertype inside a union is another reading, not built here.
    if (notSupertypes !== undefined || notTypes !== undefined) return fail(ctx, pos);
    // A color inside a union is another reading, not built here.
    if (colors !== undefined) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        // Overlord of the Balemurk (CR 205.3d): the "non-" words of a kind are read only where the next kind has its own article (checked by the union).
        ...(notSubtypes === undefined ? {} : { notSubtypes }),
        ...(types.length > 0 ? { types } : {}),
        ...(subtypes.length > 0 ? { subtypes } : {}),
        raw: ctx.text.slice(pos, r.pos),
      },
      pos: r.pos,
    };
  };
  const cardUnion: Parser<IrFilter> = (ctx, pos) => {
    const first = kindOfCard(ctx, pos);
    if (!first.ok) return first;
    const more = many(
      map(
        sequence(
          // "A card or a B card": a kind of its own article ("or a planeswalker card"), only in the two-kind form.
          choice(
            literal(', or '),
            map(pattern(/ or an? /iu), () => ' or a '),
            literal(' or '),
            literal(', '),
          ),
          kindOfCard,
        ),
        ([sep, kind]) => ({
          sep,
          kind,
        }),
      ),
    )(ctx, first.pos);
    if (!more.ok) return more;
    const items = more.value;
    const last = items[items.length - 1];
    if (last === undefined) return fail(ctx, pos);
    // "A or B": one " or ". "A, B, or C": commas, then ", or " before the last (anything else is not English).
    const shaped =
      items.slice(0, -1).every((i) => i.sep === ', ') &&
      (items.length > 1 ? last.sep === ', or ' : last.sep === ' or ' || last.sep === ' or a ');
    if (!shaped) return fail(ctx, pos);
    // "Non-Dragon creature card or Ugin planeswalker card" leaves open what "non-" reaches; "non-Avatar creature card or a planeswalker card" does not.
    const negated = [first.value, ...items.slice(0, -1).map((i) => i.kind)];
    if (negated.some((k) => k.notSubtypes !== undefined) && last.sep !== ' or a ') {
      return fail(ctx, pos);
    }
    if (last.kind.notSubtypes !== undefined) return fail(ctx, pos);
    const from = owner(ctx, more.pos);
    if (!from.ok) return from;
    const base = toFilter(
      'graveyard',
      { ...NO_PARTS, controller: from.value },
      ctx.text.slice(pos, from.pos),
    );
    return {
      ok: true,
      value: { ...base, card: true, anyOf: [first.value, ...items.map((i) => i.kind)] },
      pos: from.pos,
    };
  };
  const one: Parser<IrFilter> = (ctx, pos) => {
    const r = sequence(
      // Jared Carthalion (CR 105.2a, 105.2b): "target multicolored card from your graveyard", the number of colors the card has (the engine's `colorCount`).
      optional(
        choice(
          map(literal('multicolored '), (): IrComparison => ({ cmp: 'atLeast', value: 2 })),
          map(literal('monocolored '), (): IrComparison => ({ cmp: 'equal', value: 1 })),
        ),
        undefined,
      ),
      words,
      pattern(new RegExp(`card${plural ? 's' : ''}${BOUNDARY}`, 'iu')),
      // "creature cards of that type from your graveyard" (CR 608.2d, 205.3m: Haunting Voyage, after "Choose a creature type"): the type chosen as the spell resolves.
      optional(quiet(CHOSEN_SUFFIX), undefined),
      // "creature card with mana value 3 or less from your graveyard" (stage P18): a card outside the
      // battlefield has its printed power, toughness and mana value (CR 202.3, 208.1).
      optional(quiet(comparisonSuffix(ALL_COMPARABLE)), undefined),
      // "creature card with no abilities from your graveyard" (Ruxa, Patient Professor, CR 113.12): a card outside the battlefield has its printed text.
      optional(quiet(NO_ABILITIES_SUFFIX), false),
      // "card with foretell from your graveyard" (Niko Defies Destiny, CR 702.143a): the card lists a foretell cost.
      optional(quiet(WITH_FORETELL_SUFFIX), undefined),
      // "with mana value X or less" (stage P68, D-230): at most the X a "where X is ..." says.
      optional(
        quiet(
          plural ? choice(MANA_VALUE_X_OR_LESS, MANA_VALUE_EACH_X_OR_LESS) : MANA_VALUE_X_OR_LESS,
        ),
        false,
      ),
      // "creature card with power X or less from your graveyard" (Ruthless Technomancer, CR 107.3a, 208.1): only a target reads it (the lowering refuses it elsewhere).
      optional(plural ? fail : quiet(POWER_X_OR_LESS), false),
      // "Saga card with mana value X from your graveyard" (CR 107.3a, 202.3): the mana value is the X announced for the ability.
      optional(quiet(MANA_VALUE_X), false),
      // Reunion of the House (CR 208.1): "creature cards with total power 10 or less from your graveyard".
      optional(allowTotalPower ? quiet(TOTAL_POWER_OR_LESS) : fail, undefined),
      optional(allowTotalManaValue ? quiet(TOTAL_MANA_VALUE_OR_LESS) : fail, undefined),
      // Mirko (CR 208.1): "creature card with power less than ~'s from your graveyard": less than the power of the permanent with the ability (the engine's `powerLessThanSource`).
      optional(allowPowerLessThanSource ? quiet(POWER_LESS_THAN_SOURCE) : fail, false),
      optional(
        allowEqualOrLesser ? quiet(literal(' with equal or lesser mana value')) : fail,
        null,
      ),
      optional(
        quiet(
          amountLimit === undefined
            ? fail
            : choice(
                map(
                  sequence(literal(' with mana value less than or equal to '), amountLimit),
                  ([, amount]) => ({ amount, exact: false }),
                ),
                // Krile Baldesion (CR 202.3, 603.3d): "with mana value equal to that spell's mana value": the card has exactly the mana value of the spell that caused the trigger.
                map(
                  sequence(
                    literal(' with mana value equal to '),
                    family<IrAmount>('amount', { only: ['amount.that-spells-mana-value'] }),
                  ),
                  ([, amount]) => ({ amount, exact: true }),
                ),
              ),
        ),
        undefined,
      ),
      // Issue 102 (Tasigur): "a nonland card of an opponent's choice from your graveyard", read only where the caller asks for it (`allowNonland`).
      optional(allowNonland ? quiet(literal(" of an opponent's choice")) : fail, null),
      owner,
      // "... from an opponent's graveyard that was put there from the battlefield this turn" (stage P37, D-180, CR 700.4).
      optional(quiet(PUT_THERE_THIS_TURN), null),
      // Lazav, the Multifarious (CR 107.3a, 202.3): "target creature card in your graveyard with mana value X", the mana value said after the graveyard of an "in" phrase.
      optional(preposition === 'in' ? quiet(MANA_VALUE_X) : fail, false),
      // Scrap Trawler (CR 202.3, 603.10a): "target artifact card in your graveyard with lesser mana value".
      optional(preposition === 'in' ? quiet(LESSER_MANA_VALUE) : fail, false),
    )(ctx, pos);
    if (!r.ok) return r;
    const [
      colorCount,
      {
        types,
        anyOf,
        subtypes,
        supertypes,
        notSubtypes,
        notSupertypes,
        notTypes,
        colors,
        outlaw,
        extra,
        subtypeAnyOf,
        historic,
      },
      ,
      chosen,
      compared,
      noAbilitiesCard,
      withForetell,
      atMostX,
      powerAtMostX,
      equalsX,
      totalPower,
      totalManaValue,
      lessThanSource,
      equalOrLesser,
      limitAmount,
      byOpponent,
      controller,
      putThere,
      equalsXAfter,
      lesser,
    ] = r.value;
    // The words about a discard or a library are read only of "a card in a graveyard" (any graveyard), the phrase of Ghost of Ramirez DePietro.
    if (putThere === 'anywhere' && !plural) return fail(ctx, pos);
    if (putThere === 'discardedOrLibrary' && preposition !== 'inAny') return fail(ctx, pos);
    if (putThere === 'library' && preposition !== 'inOpponents') return fail(ctx, pos);
    if (putThere === 'milled' && preposition !== 'inAny') return fail(ctx, pos);
    // "basic" is read only of a land card ("basic land card"): CR 205.4a, basic is a supertype that only lands have.
    if (
      supertypes !== undefined &&
      !types.includes('land') &&
      !supertypes.every((t) => t === 'legendary')
    ) {
      return fail(ctx, pos);
    }
    const filter = toFilter(
      'graveyard',
      {
        ...NO_PARTS,
        types,
        controller,
        ...(supertypes === undefined ? {} : { supertypes: [...supertypes] }),
        ...(notTypes === undefined ? {} : { notTypes }),
        ...(colors === undefined ? {} : { colors: [...colors] }),
      },
      ctx.text.slice(pos, r.pos),
    );
    return {
      ok: true,
      value: withComparison(
        {
          ...filter,
          ...(subtypes.length > 0 ? { subtypes } : {}),
          ...(notSubtypes !== undefined ? { notSubtypes } : {}),
          ...(outlaw !== undefined ? { outlaw } : {}),
          ...(notSupertypes !== undefined ? { notSupertypes } : {}),
          ...(anyOf.length > 0
            ? {
                anyOf: [...anyOf.map((t): IrFilter => ({ types: [t], raw: t })), ...(extra ?? [])],
              }
            : subtypeAnyOf === undefined
              ? {}
              : { anyOf: subtypeAnyOf.map((w): IrFilter => ({ subtypes: [w], raw: w })) }),
          ...(historic === true ? { historic: true as const } : {}),
          ...(colorCount === undefined ? {} : { colorCount }),
          ...(noAbilitiesCard ? { noAbilities: true as const } : {}),
          ...(withForetell === 'foretell' ? { hasForetell: true as const } : {}),
          ...(withForetell === 'mutate' ? { hasMutate: true as const } : {}),
          ...(withForetell === 'cycling' ? { hasCycling: true as const } : {}),
          ...(chosen === undefined ? {} : { chosen }),
          ...(putThere === 'battlefield' ? { putFromBattlefieldThisTurn: true as const } : {}),
          ...(putThere === 'anywhere' ? { putIntoGraveyardThisTurn: true as const } : {}),
          ...(putThere === 'discardedOrLibrary'
            ? { discardedOrFromLibraryThisTurn: true as const }
            : {}),
          ...(putThere === 'library' ? { putFromLibraryThisTurn: true as const } : {}),
          ...(putThere === 'milled' ? { milledThisTurn: true as const } : {}),
          ...(byOpponent === null ? {} : { chosenByOpponent: true as const }),
          ...(atMostX ? { manaValueAtMostX: true as const } : {}),
          ...(powerAtMostX ? { powerAtMostX: true as const } : {}),
          ...(equalsX || equalsXAfter ? { manaValueX: true as const } : {}),
          ...(lesser ? { lesserThanTriggerSubject: true as const } : {}),
          ...(totalPower === undefined ? {} : { totalPowerAtMost: totalPower }),
          ...(totalManaValue === undefined ? {} : { totalManaValueAtMost: totalManaValue }),
          ...(lessThanSource ? { powerLessThanSource: true as const } : {}),
          ...(equalOrLesser === null ? {} : { manaValueAtMostMoved: true as const }),
          ...(limitAmount === undefined
            ? {}
            : {
                manaValueAtMostAmount: limitAmount.amount,
                ...(limitAmount.exact ? { manaValueExact: true as const } : {}),
              }),
          card: true,
        },
        compared,
      ),
      pos: r.pos,
    };
  };
  return plural ? one : choice(quiet(cardUnion), one);
}

/** The same filter with no zone: for nouns that say what an object is, not where to look. */
export function withoutZone(filter: IrFilter): IrFilter {
  const { zone, ...rest } = filter;
  void zone;
  return rest;
}

/**
 * " that's all colors", " that isn't all colors" (Iridian Maelstrom, CR 105.1, 105.2): the object has all five colors (the engine's `colorCount` equal to 5), or does not (at most 4). Not
 * read after a filter that already says a color, a number of colors or "colorless" (the two would be one condition said twice), nor "all color", "isn't all colors or blue".
 */
const ALL_COLORS_CLAUSE = new RegExp(`[ ]that(?:['’]s| isn['’]t) all colors${BOUNDARY}`, 'iu');

export function withAllColorsClause(phrase: Parser<IrFilter>): Parser<IrFilter> {
  return (ctx, pos) => {
    const base = phrase(ctx, pos);
    if (!base.ok) return base;
    const clause = quiet(pattern(ALL_COLORS_CLAUSE))(ctx, base.pos);
    if (!clause.ok) return base;
    const filter = base.value;
    if (
      (filter.colors?.length ?? 0) > 0 ||
      filter.colorless === true ||
      filter.colorCount !== undefined ||
      (filter.notColors?.length ?? 0) > 0
    ) {
      return base;
    }
    const isnt = /isn['’]t/iu.test(clause.value[0]);
    return {
      ok: true,
      value: {
        ...filter,
        colorCount: isnt ? { cmp: 'atMost', value: 4 } : { cmp: 'equal', value: 5 },
        raw: ctx.text.slice(pos, clause.pos),
      },
      pos: clause.pos,
    };
  };
}

/**
 * "green or white creature you control" (Fleetfoot Panther; CR 105.1, 105.2): colors said before the noun, joined with "or", mean at least one of them, which the engine's `colors`
 * (every one) does not. The filter becomes a choice (`anyOf`) with one member for each color, as `withColorList` does for "that's green or blue". Only two colors, and not on a
 * filter that has a color of its own.
 */
export function withColorPrefix(phrase: Parser<IrFilter>): Parser<IrFilter> {
  const word = COLOR_WORDS.join('|');
  const head = new RegExp(`(${word}) or (${word}) `, 'iu');
  return (ctx, pos) => {
    const lead = quiet(pattern(head))(ctx, pos);
    if (!lead.ok) return phrase(ctx, pos);
    const colors = [lead.value[1], lead.value[2]].map((c) => (c ?? '').toLowerCase());
    const base = phrase(ctx, lead.pos);
    if (!base.ok) return phrase(ctx, pos);
    const filter = base.value;
    if (
      colors[0] === colors[1] ||
      (filter.colors?.length ?? 0) > 0 ||
      filter.colorless === true ||
      filter.colorCount !== undefined
    ) {
      return phrase(ctx, pos);
    }
    const members = filter.anyOf ?? [{ raw: '' }];
    const anyOf = members.flatMap((member) =>
      colors.map(
        (c): IrFilter => ({
          ...member,
          colors: [c],
          raw: member.raw === '' ? c : `${member.raw} ${c}`,
        }),
      ),
    );
    const { anyOf: _own, ...outer } = filter;
    void _own;
    return {
      ok: true,
      value: { ...outer, anyOf, raw: ctx.text.slice(pos, base.pos) },
      pos: base.pos,
    };
  };
}

/**
 * "each permanent with mana value X or less that's one or more colors" (Ugin, the Spirit Dragon; CR 105.2, 105.2c): a permanent with at least one color, the engine's `colorCount`.
 * The clause alone: "that's green or blue" is `withColorList`'s. Not read after a color the phrase already names.
 */
export function withColoredClause(phrase: Parser<IrFilter>): Parser<IrFilter> {
  return (ctx, pos) => {
    const base = phrase(ctx, pos);
    if (!base.ok) return base;
    const clause = quiet(pattern(ONE_OR_MORE_COLORS))(ctx, base.pos);
    const filter = base.value;
    if (
      !clause.ok ||
      (filter.colors?.length ?? 0) > 0 ||
      filter.colorless === true ||
      filter.colorCount !== undefined ||
      (filter.notColors?.length ?? 0) > 0
    ) {
      return base;
    }
    return {
      ok: true,
      value: {
        ...filter,
        colorCount: { cmp: 'atLeast', value: 1 },
        raw: ctx.text.slice(pos, clause.pos),
      },
      pos: clause.pos,
    };
  };
}

/**
 * " that's green or blue", " that's white, blue, or black" (stage P48, D-205, CR 105.1, 105.2): the object has at least one of the colors named, which is
 * not what the engine's `colors` says (every one of them). The filter becomes a choice (`anyOf`) of the object with one of the colors: a choice of types
 * ("creature or planeswalker that's green or blue") gets one member for each type and color, a filter of one kind gets one member for each color. A filter that
 * already has a color of its own ("green creature that's blue or red") is not read.
 */
const ONE_OR_MORE_COLORS = new RegExp(`[ ]that['’]s one or more colors${BOUNDARY}`, 'iu');

export function withColorList(phrase: Parser<IrFilter>): Parser<IrFilter> {
  const word = COLOR_WORDS.join('|');
  const list = new RegExp(
    `[ ]that['’]s (${word})(?: or (${word})|, (${word}), or (${word}))${BOUNDARY}`,
    'iu',
  );
  return (ctx, pos) => {
    const base = phrase(ctx, pos);
    if (!base.ok) return base;
    // Ugin, the Ineffable (CR 105.2, 105.2c): "target permanent that's one or more colors": an object with at least one color (a colorless one has none), the engine's `colorCount`.
    const colored = quiet(pattern(ONE_OR_MORE_COLORS))(ctx, base.pos);
    if (colored.ok) {
      const filter = base.value;
      if (
        (filter.colors?.length ?? 0) > 0 ||
        filter.colorless === true ||
        filter.colorCount !== undefined ||
        (filter.notColors?.length ?? 0) > 0
      ) {
        return base;
      }
      return {
        ok: true,
        value: {
          ...filter,
          colorCount: { cmp: 'atLeast', value: 1 },
          raw: ctx.text.slice(pos, colored.pos),
        },
        pos: colored.pos,
      };
    }
    const tail = quiet(pattern(list))(ctx, base.pos);
    if (!tail.ok) return base;
    const colors = tail.value
      .slice(1)
      .filter((c): c is string => c !== undefined)
      .map((c) => c.toLowerCase());
    const filter = base.value;
    if (
      new Set(colors).size !== colors.length ||
      colors.length < 2 ||
      (filter.colors?.length ?? 0) > 0 ||
      filter.colorless === true ||
      filter.colorCount !== undefined
    ) {
      return base;
    }
    const raw = ctx.text.slice(pos, tail.pos);
    const members = filter.anyOf ?? [{ raw: '' }];
    const anyOf = members.flatMap((member) =>
      colors.map(
        (c): IrFilter => ({
          ...member,
          colors: [c],
          raw: member.raw === '' ? c : `${member.raw} ${c}`,
        }),
      ),
    );
    const { anyOf: _own, ...outer } = filter;
    void _own;
    return { ok: true, value: { ...outer, anyOf, raw }, pos: tail.pos };
  };
}
