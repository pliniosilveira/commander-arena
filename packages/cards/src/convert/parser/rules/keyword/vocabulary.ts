import {
  GRANTABLE_KEYWORDS as ENGINE_GRANTABLE,
  type Keyword,
  type ObjectFilter,
} from '@commander-arena/engine';

/** The keywords that take no parameter. Listed, not derived: the engine adds parameterised ones. */
export type SimpleKeyword = Extract<
  Keyword['kind'],
  | 'firstStrike'
  | 'doubleStrike'
  | 'flying'
  | 'deathtouch'
  | 'defender'
  | 'haste'
  | 'hexproof'
  | 'shroud'
  | 'indestructible'
  | 'lifelink'
  | 'menace'
  | 'reach'
  | 'trample'
  | 'vigilance'
  | 'flash'
  | 'prowess'
  | 'fear'
  | 'intimidate'
  | 'shadow'
  | 'horsemanship'
  | 'changeling'
  | 'devoid'
  | 'partner'
  | 'chooseBackground'
  | 'exalted'
  | 'persist'
  | 'undying'
  | 'infect'
  | 'wither'
  | 'splitSecond'
  | 'skulk'
  | 'battleCry'
  | 'mentor'
  | 'flanking'
  | 'evolve'
  | 'extort'
  | 'exploit'
  | 'ravenous'
  | 'convoke'
  | 'improvise'
  | 'delve'
  | 'undaunted'
  | 'cascade'
  | 'conspire'
  | 'compleated'
  | 'demonstrate'
  | 'retrace'
  | 'jumpStart'
  | 'undaunted'
  | 'aftermath'
  | 'fuse'
  | 'rebound'
  | 'cipher'
  | 'paradigm'
  | 'readAhead'
  | 'dethrone'
  | 'ingest'
  | 'melee'
  | 'training'
  | 'enlist'
  | 'myriad'
  | 'decayed'
  | 'riot'
  | 'unleash'
  | 'sunburst'
  | 'ascend'
  | 'storied'
  | 'soulbond'
  | 'daybound'
  | 'nightbound'
>;

/** The engine's keyword node of each `SimpleKeyword`. */
type PlainKeyword = Extract<Keyword, { readonly kind: SimpleKeyword }>;
type ExtraFields<K> = K extends unknown ? Exclude<keyof K, 'kind'> : never;
type MustBeNever<T extends never> = T;
/** Compile-time check: a `SimpleKeyword` is a keyword with no field but `kind` (no parameter); `onlyKicked` is written by its own line, never by the keyword's name. */
export type SimpleKeywordsTakeNoParameter = MustBeNever<
  Exclude<ExtraFields<PlainKeyword>, 'onlyKicked'>
>;

/**
 * The AST keyword of a `SimpleKeyword`. TypeScript cannot match a union of more than 25 literals
 * against the engine's `Keyword` union member by member, so the node is built here once, and
 * `SimpleKeywordsTakeNoParameter` proves that `{ kind }` is all any of them is.
 */
export function plainKeyword(kind: SimpleKeyword): Keyword {
  return { kind } as PlainKeyword;
}

/** Oracle spelling of each keyword without parameters (CR 702), mapped to its AST kind. */
export const SIMPLE_KEYWORDS: readonly (readonly [string, SimpleKeyword])[] = [
  ['first strike', 'firstStrike'],
  ['double strike', 'doubleStrike'],
  ['flying', 'flying'],
  ['deathtouch', 'deathtouch'],
  ['defender', 'defender'],
  ['haste', 'haste'],
  ['hexproof', 'hexproof'],
  ['shroud', 'shroud'],
  ['indestructible', 'indestructible'],
  ['lifelink', 'lifelink'],
  ['menace', 'menace'],
  ['reach', 'reach'],
  ['trample', 'trample'],
  ['vigilance', 'vigilance'],
  ['flash', 'flash'],
  ['prowess', 'prowess'],
  ['fear', 'fear'],
  ['intimidate', 'intimidate'],
  ['shadow', 'shadow'],
  ['horsemanship', 'horsemanship'],
  // Keyword batch 1 (D-104, D-110; stage P17). The engine runs each of them; only infect and wither can
  // also be granted (the engine's `GRANTABLE_KEYWORDS`), the rest are printed abilities.
  ['changeling', 'changeling'],
  ['devoid', 'devoid'],
  ['partner', 'partner'],
  // Stage P35 (D-176, CR 702.124k): a deck-construction ability with no effect in the game, as Partner.
  ['choose a background', 'chooseBackground'],
  ['exalted', 'exalted'],
  ['persist', 'persist'],
  ['undying', 'undying'],
  ['infect', 'infect'],
  ['wither', 'wither'],
  ['split second', 'splitSecond'],
  // Keyword batch 2 (D-116, D-120; stage P21). The engine runs each of them; only skulk can also be
  // granted (the engine's `GRANTABLE_KEYWORDS`), the rest are printed abilities. Bushido takes a number
  // (`numbered.ts`) and Affinity a kind of permanent (`affinity.ts`).
  ['skulk', 'skulk'],
  ['battle cry', 'battleCry'],
  ['mentor', 'mentor'],
  // CR 702.25a (Flanking): a printed ability with no parameter (Sidar Kondo of Jamuraa), never granted.
  ['flanking', 'flanking'],
  ['evolve', 'evolve'],
  ['extort', 'extort'],
  // CR 702.110 (Exploit): a printed ability with no parameter and, as a static ability's grant ("Other legendary creatures you control have exploit"), a given one (the engine lists it in its GRANTABLE_KEYWORDS); the engine expands it into "When this creature enters, you may sacrifice a creature".
  ['exploit', 'exploit'],
  // CR 702.156a (Ravenous): a printed ability with no parameter, never granted; the engine enters the permanent with X +1/+1 counters and expands the draw trigger.
  ['ravenous', 'ravenous'],
  ['convoke', 'convoke'],
  ['improvise', 'improvise'],
  ['delve', 'delve'],
  // CR 702.125a (Undaunted): a printed ability of a spell with no parameter, never granted.
  ['undaunted', 'undaunted'],
  ['cascade', 'cascade'],
  // CR 702.78a (Conspire): a printed ability of an instant or sorcery with no parameter; the engine asks for the optional tap as the spell is cast and expands the copy trigger.
  ['conspire', 'conspire'],
  // CR 702.150a (Compleated): a printed ability on a planeswalker, never granted; the engine reads the life paid for its Phyrexian mana as it enters.
  ['compleated', 'compleated'],
  // Prismari deck, group 3 (issue 87, D-665, D-666; CR 702.144a, 702.81a): printed abilities with no parameter, never granted (the engine's GRANTABLE_KEYWORDS has neither).
  ['demonstrate', 'demonstrate'],
  ['retrace', 'retrace'],
  // CR 702.133a (Jump-start): a printed ability with no parameter, never granted.
  ['jump-start', 'jumpStart'],
  // CR 702.125a (Undaunted): a printed ability with no parameter, never granted.
  ['undaunted', 'undaunted'],
  // CR 702.127a (Aftermath): printed on the second half of a split card, never granted (the engine's GRANTABLE_KEYWORDS does not list it).
  ['aftermath', 'aftermath'],
  // CR 702.102a (Fuse): printed on a split card, never granted (the engine's GRANTABLE_KEYWORDS does not list it).
  ['fuse', 'fuse'],
  // CR 702.88a (Rebound): printed on an instant or a sorcery, never granted (the engine's GRANTABLE_KEYWORDS does not list it).
  ['rebound', 'rebound'],
  // CR 702.99 (Cipher): printed on an instant or a sorcery, never granted (the engine's GRANTABLE_KEYWORDS does not list it).
  ['cipher', 'cipher'],
  // Paradigm (CR number unchecked): printed on an instant or a sorcery, never granted (the engine's GRANTABLE_KEYWORDS does not list it).
  ['paradigm', 'paradigm'],
  // Keyword batch 4 (D-151; stage P34): printed abilities, never granted (the engine's `GRANTABLE_KEYWORDS` has none of them).
  ['read ahead', 'readAhead'],
  // CR 702.105a, 702.105b: Dethrone is printed and also granted by a static ability ("Other creatures you control have dethrone"; the engine lists it in its GRANTABLE_KEYWORDS).
  ['dethrone', 'dethrone'],
  // CR 702.115a (Ingest): a printed ability, never granted.
  ['ingest', 'ingest'],
  // Limit Break deck, group 4 (CR 702.121a, Tifa, Martial Artist): a printed ability, never granted (the engine's `GRANTABLE_KEYWORDS` does not list it).
  ['melee', 'melee'],
  // CR 702.149a (Training): a printed ability and, as a static ability's grant to a group, "Creature tokens you control have training" (the engine lists it in its GRANTABLE_KEYWORDS).
  ['training', 'training'],
  ['enlist', 'enlist'],
  ['myriad', 'myriad'],
  // D-478 (CR 702.147a): Decayed is a printed ability ("Decayed" on a card with the reminder text), the keyword of a token ("with decayed"), a keyword counter and a grant.
  ['decayed', 'decayed'],
  // Stage P40 (D-186, CR 702.136a): Riot is a printed ability and, as a static ability's grant to a group, "Nontoken creatures you control have riot" (the engine lists it in its GRANTABLE_KEYWORDS; its validators refuse every other way of giving it).
  ['riot', 'riot'],
  // CR 702.98a: Unleash is a printed ability and, as a static ability's grant to a group, "Other Dogs you control have unleash" (the engine lists it in its GRANTABLE_KEYWORDS; its validators refuse every other way of giving it).
  ['unleash', 'unleash'],
  // CR 702.44a: Sunburst is printed on a permanent (the reminder text is stripped before the line is read); it is gained only by a spell ("it gains sunburst", `effect.spell-gains-sunburst`), so the engine's GRANTABLE_KEYWORDS does not list it.
  ['sunburst', 'sunburst'],
  // D-264 (CR 702.131b): Ascend on a permanent is a printed static ability that gives the city's blessing; the engine does not let it be granted.
  ['ascend', 'ascend'],
  // Storied (Dain): printed on a permanent (the reminder text is stripped before the line is read); the engine gives the enduring story with the state-based actions and does not let it be granted.
  ['storied', 'storied'],
  // D-286 (CR 702.95a): Soulbond is printed on a creature and stands for two triggered abilities the engine builds; it can not be granted (the engine's
  // GRANTABLE_KEYWORDS leaves it out, so no list that grants a keyword reads it).
  ['soulbond', 'soulbond'],
  // CR 702.145 (Daybound and Nightbound): printed on the two faces of a double-faced card (the reminder text is stripped before the line is read), never granted.
  ['daybound', 'daybound'],
  ['nightbound', 'nightbound'],
];

/** The AST kind of a keyword written as `name` (lowercased words), or undefined. */
export function keywordKind(name: string): SimpleKeyword | undefined {
  return SIMPLE_KEYWORDS.find(([word]) => word === name)?.[1];
}

/**
 * The keywords a static ability or an effect may grant (CR 613.1f): the words of `SIMPLE_KEYWORDS`
 * whose kind is in the engine's own `GRANTABLE_KEYWORDS`, which is the one list (not copied here).
 * Flash does nothing on the battlefield and prowess is expanded into its triggered ability only
 * from a printed keyword, never from a granted one (D-083), so the engine excludes both and so
 * does this table.
 */
export const GRANTABLE_KEYWORDS: readonly (readonly [string, SimpleKeyword])[] =
  SIMPLE_KEYWORDS.filter(([, kind]) => isGrantable(kind));

/** True when the AST keyword `kind` can be granted by a static ability or an effect. */
export function isGrantable(kind: SimpleKeyword): boolean {
  return ENGINE_GRANTABLE.includes(kind);
}

/**
 * The landwalk abilities (CR 702.14a): "[land type]walk", which the engine keeps as one keyword,
 * `landwalk`, with the land type. Only the five basic land types and "nonbasic landwalk"
 * (CR 702.14c) are listed: they are the ones of the owner's run, and "snow", "legendary" and
 * "artifact" landwalk are not engine keywords. D-473: a landwalk can be granted ("Other Zombie creatures have swampwalk"), read by `KEYWORD_WORDS`
 * and lowered by `grantedKeyword`.
 */
export const LANDWALKS: readonly (readonly [string, string])[] = [
  ['plainswalk', 'Plains'],
  ['islandwalk', 'Island'],
  ['swampwalk', 'Swamp'],
  ['mountainwalk', 'Mountain'],
  ['forestwalk', 'Forest'],
  // CR 702.14a: the land type may be any land type; Desert is one (Hazezon, Shaper of Sand).
  ['desertwalk', 'Desert'],
  ['nonbasic landwalk', 'nonbasic'],
];

/** The land type (or "nonbasic") of a landwalk written as `name` (lowercased words), or undefined. */
export function landwalkOf(name: string): string | undefined {
  return LANDWALKS.find(([word]) => word === name)?.[1];
}

/** The grant words of an Afflict (CR 702.130a): "afflict 3", the word and a positive whole number written in digits (D-472). */
export const AFFLICT_WORD = /^afflict ([1-9]\d*)$/;

/** The grant words of a Fabricate (CR 702.123a): "fabricate 1", the word and a positive whole number written in digits (issue 114). */
export const FABRICATE_WORD = /^fabricate ([1-9]\d*)$/;

/** The grant words of a Mobilize (CR 702.181a): "mobilize 2", or "mobilize power" for "mobilize X, where X is its power" (issue 101). */
export const MOBILIZE_WORD = /^mobilize (?:([1-9]\d*)|power)$/;

/** The grant words of an Annihilator (CR 702.86a): "annihilator 2", the word and a positive whole number written in digits (D-640). */
export const ANNIHILATOR_WORD = /^annihilator ([1-9]\d*)$/;

/** The grant words of a Bloodthirst (CR 702.54a): "bloodthirst 2", the word and a positive whole number written in digits (issue 115). */
export const BLOODTHIRST_WORD = /^bloodthirst ([1-9]\d*)$/;

/** The grant words of a Firebending (CR 702.189a): "firebending 4", the word and a positive whole number written in digits. */
export const FIREBENDING_WORD = /^firebending ([1-9]\d*)$/;

/** The grant words of a Ward (CR 702.21a): "ward {2}", the word and a mana cost in braces (D-638). */
export const WARD_WORD = /^ward ((?:\{[0-9WUBRGC]\})+)$/i;

/**
 * The engine's keyword that a word of a grant ("has swampwalk", "gains afflict 3", "has flying") stands for, or undefined when the engine cannot
 * grant it (CR 613.1f): a keyword without parameters (`GRANTABLE_KEYWORDS`), a landwalk with its land type (CR 702.14a, D-473) or "afflict N"
 * (CR 702.130a, D-472). The one place that turns the words `KEYWORD_WORDS` reads into the nodes a `grantKeyword` carries.
 */
export function grantedKeyword(word: string): Keyword | undefined {
  const simple = keywordKind(word);
  if (simple !== undefined) return isGrantable(simple) ? plainKeyword(simple) : undefined;
  const landType = landwalkOf(word);
  if (landType !== undefined) return { kind: 'landwalk', landType };
  const afflict = AFFLICT_WORD.exec(word);
  if (afflict?.[1] !== undefined) return { kind: 'afflict', count: Number(afflict[1]) };
  const fabricate = FABRICATE_WORD.exec(word);
  if (fabricate?.[1] !== undefined) return { kind: 'fabricate', count: Number(fabricate[1]) };
  const mobilize = MOBILIZE_WORD.exec(word);
  if (mobilize !== null) {
    return { kind: 'mobilize', count: mobilize[1] === undefined ? 'power' : Number(mobilize[1]) };
  }
  const annihilator = ANNIHILATOR_WORD.exec(word);
  if (annihilator?.[1] !== undefined) {
    return { kind: 'annihilator', count: Number(annihilator[1]) };
  }
  const bloodthirst = BLOODTHIRST_WORD.exec(word);
  if (bloodthirst?.[1] !== undefined) {
    return { kind: 'bloodthirst', count: Number(bloodthirst[1]) };
  }
  const firebending = FIREBENDING_WORD.exec(word);
  if (firebending?.[1] !== undefined) {
    return { kind: 'firebending', count: Number(firebending[1]) };
  }
  const ward = WARD_WORD.exec(word);
  if (ward?.[1] !== undefined) {
    // D-638: the symbols of the cost in the order written, as the engine keeps a mana cost ("{1}{W}" is ['1', 'W']).
    const symbols = [...ward[1].matchAll(/\{([^}]+)\}/g)].map((m) => (m[1] ?? '').toUpperCase());
    return { kind: 'ward', cost: [{ kind: 'mana', symbols }] };
  }
  return undefined;
}

/**
 * The typecycling abilities the engine runs (CR 702.29e, D-110): "[Type]cycling [cost]" searches the
 * library for a card of the type. Only the five basic land types and "basic landcycling" are listed:
 * they are the ones of the owner's run (36 cards "Basic landcycling {1}", 11 "Plainscycling {2}", 9
 * "Islandcycling {1}" in reports/templates.json). The filter is the engine's, as the `search` effect
 * takes it: it names neither zone nor controller. "Basic landcycling" is the card type and supertype
 * ("basic land card"); the five others are the subtype, so a dual land with the Island type is found
 * by Islandcycling.
 */
export const TYPECYCLINGS: readonly (readonly [string, ObjectFilter])[] = [
  ['basic landcycling', { types: ['land'], supertypes: ['basic'] }],
  ['plainscycling', { subtypes: ['Plains'] }],
  ['islandcycling', { subtypes: ['Island'] }],
  ['swampcycling', { subtypes: ['Swamp'] }],
  ['mountaincycling', { subtypes: ['Mountain'] }],
  ['forestcycling', { subtypes: ['Forest'] }],
];

/** The search filter of a typecycling keyword written as `name` (lowercased words), or undefined. */
export function typecyclingFilter(name: string): ObjectFilter | undefined {
  return TYPECYCLINGS.find(([word]) => word === name)?.[1];
}
