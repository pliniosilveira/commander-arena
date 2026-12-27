/**
 * Static rule of the Hatsune Miku deck (issue 145): "Creature spells you cast have demonstrate." (Silverquill Lecturer, CR 702.144a, 702.51a, 613.1f, 604.2).
 */
import { choice, fail, literal, map, optional, pattern, quiet, sequence } from '../../combinators';
import type { IrCost, IrFilter, IrNoun, IrStatic } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { SUBTYPE_WORD } from '../noun/phrases';
import { defineRule, family } from '../registry';
import { SPELL, spellSubject } from './cost';

/** The parts of a spell's filter this rule keeps: what the spell is (types, subtypes, colors) and the words it was read from. */
const ALLOWED: ReadonlySet<string> = new Set([
  'raw',
  'types',
  'castFromExile',
  'notTypes',
  'subtypes',
  'notSubtypes',
  'colors',
  'colorCount',
  'supertypes',
  'anyOf',
  'castFromHand',
]);

/**
 * `static.spells-you-cast-have-keyword`: "Creature spells you cast have demonstrate." A static ability of a permanent that gives a keyword to the spells its controller casts that the
 * subject names, as they are cast (CR 702.144a: Demonstrate triggers when its spell is cast; CR 702.51a: Convoke applies while its spell is on the stack). The engine's
 * `grantKeywordToSpells`, for the keywords it reads from a spell as it is cast: Demonstrate, Convoke, Improvise (CR 702.126a), Cascade (CR 702.85a) and Storm (CR 702.40a). "you cast from your hand" limits the spells to those cast from the hand (CR 601.2a), and "with mana value N or greater" (Imoti, CR 202.3) to those of that mana value. The subject is the same one the cost reductions of spells read ("Artifact spells",
 * "Creature spells", "Red creature spells", "Instant and sorcery spells"). Not read: spells of other players or of every player ("Creature spells have ...", "... your opponents cast"),
 * other qualities of the spell ("with flying", "with power 4 or greater"), other keywords, two keywords, a keyword with a cost, a duration, no period.
 */
export const STATIC_SPELLS_YOU_CAST_HAVE_KEYWORD = defineRule<IrStatic>({
  id: 'static.spells-you-cast-have-keyword',
  family: 'static',
  leading: [],
  cites: [
    'CR 702.144a (Demonstrate)',
    'CR 702.51a (Convoke)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'Creature spells you cast have demonstrate.',
    'Creature spells you cast have convoke.',
    'Spells you cast have convoke.',
    'Spells you cast from exile have convoke.',
    'Nonartifact spells you cast have improvise.',
    'Noncreature spells you cast have demonstrate.',
    'Red creature spells you cast have convoke.',
    'Legendary creature spells you cast have convoke.',
    'Enchantment spells you cast from your hand have cascade.',
    'Instant and sorcery spells you cast have storm.',
    'Creature spells you cast have cascade.',
    // Imoti, Celebrant of Bounty (CR 202.3): the spells of a mana value or greater.
    'Spells you cast with mana value 6 or greater have cascade.',
    'Instant and sorcery spells you cast have demonstrate.',
    // Fallaji Wayfarer (CR 105.2b): the number of colors of the spell.
    'Multicolored spells you cast have convoke.',
    'Monocolored creature spells you cast have convoke.',
  ],
  rejects: [
    'Creature spells you cast have demonstrate',
    'Creature spells have demonstrate.',
    'Creature spells your opponents cast have demonstrate.',
    'Creature spells you control have demonstrate.',
    'Creature spells you cast has demonstrate.',
    'Creature spells you cast have flying.',
    'Enchantment spells you cast from your hand have flying.',
    'Enchantment spells you cast from your hand have cascade and demonstrate.',
    'Enchantment spells you cast from your hand has cascade.',
    "Enchantment spells you cast from your opponent's hand have cascade.",
    'Enchantment spells you cast from your hand have cascade until end of turn.',
    'Creature spells you cast have demonstrate and convoke.',
    'Creature spells you cast have demonstrate {1}.',
    'Creature spells you cast have demonstrate until end of turn.',
    'Creature cards in your hand have demonstrate.',
    'Creature spells you cast with flying have demonstrate.',
    'Creature spells you cast with power 4 or greater have demonstrate.',
    'Spells you cast with mana value 6 or less have cascade.',
    'Spells you cast with mana value 6 or greater have flying.',
    'Creature spells you cast of the chosen type have demonstrate.',
    'Creature spells you cast from your graveyard have demonstrate.',
    'Creature spell you cast has demonstrate.',
    'Historic spells you cast have convoke.',
    'Nonlegendary creature spells you cast have convoke.',
    'Multicolored spells your opponents cast have convoke.',
    'Multicolored spells you cast have flying.',
  ],
  parse: (ctx, pos) => {
    // The words up to the keyword decide whether this is the statement at all ("Creature spells you cast cost {1} less" never was): their failure is no trace in the diagnostics.
    const r = sequence(
      quiet(
        sequence(
          spellSubject(undefined, { supertypes: true, colorCount: true }),
          literal(' you cast'),
          // CR 601.2a: "from your hand" is the zone the spell is cast from (the engine's `castFromHand`).
          // Hoarding Broodlord: "from exile" (the engine's `castFromExile`).
          optional(
            choice(
              map(literal(' from your hand'), () => 'castFromHand' as const),
              map(literal(' from exile'), () => 'castFromExile' as const),
            ),
            undefined,
          ),
          // Imoti, Celebrant of Bounty (CR 202.3): "with mana value 6 or greater": the mana value of the spell as it is cast.
          optional(
            map(pattern(/ with mana value (\d+) or greater/u), (m) => Number(m[1])),
            undefined,
          ),
          literal(' have '),
          choice(
            map(literal('demonstrate'), () => 'demonstrate' as const),
            map(literal('cascade'), () => 'cascade' as const),
            map(literal('convoke'), () => 'convoke' as const),
            map(literal('improvise'), () => 'improvise' as const),
            // Ral, Crackling Wit's emblem (CR 702.40a).
            map(literal('storm'), () => 'storm' as const),
          ),
        ),
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [[spells, , from, minManaValue, , keyword]] = r.value;
    const fromZone: IrFilter = from === undefined ? spells : { ...spells, [from]: true };
    // The spells are named by what they are: types, colors and subtypes. A quality the engine's filter of a granted spell does not read is never dropped.
    if (!Object.keys(fromZone).every((k) => ALLOWED.has(k))) return fail(ctx, pos);
    const filter: IrFilter =
      minManaValue === undefined
        ? fromZone
        : { ...fromZone, manaValue: { cmp: 'atLeast', value: minManaValue } };
    const rule = 'static.spells-you-cast-have-keyword';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...filter, controller: 'you' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + spells.raw.length },
      rule,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'spellKeyword', keyword }],
        span: { start: pos, end: r.pos },
        rule,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.first-historic-spell-has-convoke`: "The first historic spell you cast each turn has convoke." (Peri Brown, CR 700.6, 601.2i, 702.51a, 613.1f). The engine's `grantKeywordToSpells` of
 * `convoke` over the historic spells with `firstHistoricThisTurn`. Not read: another caster, another quality, another keyword, "the second".
 */
export const STATIC_FIRST_HISTORIC_SPELL_HAS_CONVOKE = defineRule<IrStatic>({
  id: 'static.first-historic-spell-has-convoke',
  family: 'static',
  leading: ['the'],
  cites: [
    'CR 700.6 (Historic)',
    'CR 702.51a (Convoke)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: ['The first historic spell you cast each turn has convoke.'],
  rejects: [
    'The first historic spell you cast each turn has cascade.',
    'The first historic spell each opponent casts each turn has convoke.',
    'The second historic spell you cast each turn has convoke.',
    'The first historic spell you cast has convoke.',
  ],
  parse: (ctx, pos) => {
    const r = literal('the first historic spell you cast each turn has convoke.')(ctx, pos);
    if (!r.ok) return r;
    const id = 'static.first-historic-spell-has-convoke';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        raw: 'historic spell',
        historic: true,
        firstHistoricThisTurn: true,
        controller: 'you',
      },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos + 4, end: pos + 24 },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'spellKeyword', keyword: 'convoke' }],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.spells-you-control-have-split-second`: "Instant and sorcery spells you control have split second." (Samut, Tyrant of Naktamun; CR 702.61a: as long as a spell with split
 * second is on the stack, players can't cast spells or activate abilities that aren't mana abilities; CR 613.1f, 604.2). The spells on the stack the controller controls that the subject
 * names have the keyword, a copy of a spell too (CR 707.10: a copy is a spell its controller controls, only not cast). The engine's `grantKeywordToSpells` of `splitSecond` with
 * `controlled`. Not read: "you cast", spells of other players, another keyword, qualities of the spell besides what it is, no period.
 */
export const STATIC_SPELLS_YOU_CONTROL_HAVE_SPLIT_SECOND = defineRule<IrStatic>({
  id: 'static.spells-you-control-have-split-second',
  family: 'static',
  leading: [],
  cites: [
    'CR 702.61a (Split Second)',
    'CR 707.10 (Copying Objects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'Instant and sorcery spells you control have split second.',
    'Spells you control have split second.',
    'Red instant spells you control have split second.',
  ],
  rejects: [
    'Instant and sorcery spells you control have split second',
    'Instant and sorcery spells you cast have split second.',
    'Instant and sorcery spells have split second.',
    'Instant and sorcery spells your opponents control have split second.',
    'Instant and sorcery spells you control have flash.',
    'Instant and sorcery spells you control have split second until end of turn.',
    'Instant and sorcery spells you control with flying have split second.',
    'Instant and sorcery spell you control has split second.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(
        sequence(
          spellSubject(undefined, { supertypes: true, colorCount: true }),
          literal(' you control have split second'),
        ),
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [[spells]] = r.value;
    if (!Object.keys(spells).every((k) => ALLOWED.has(k) && k !== 'castFromHand')) {
      return fail(ctx, pos);
    }
    const rule = 'static.spells-you-control-have-split-second';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...spells, controller: 'you' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + spells.raw.length },
      rule,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'spellKeyword', keyword: 'splitSecond', controlled: true }],
        span: { start: pos, end: r.pos },
        rule,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.spells-you-control-have-deathtouch`: "Instant and sorcery spells you control have deathtouch." (Pestilent Spirit; CR 702.2b: any damage a source with deathtouch deals to a
 * creature is lethal; CR 702.2c: the keyword works from any zone, so a spell has it on the stack as it resolves and deals its damage; CR 707.10: a copy is a spell its controller
 * controls). The engine's `grantKeywordToSpells` of `deathtouch` with `controlled`, as `static.spells-you-control-have-split-second` reads split second. Not read: "you cast",
 * spells of other players, another keyword, a quality of the spell besides what it is, no period.
 */
export const STATIC_SPELLS_YOU_CONTROL_HAVE_DEATHTOUCH = defineRule<IrStatic>({
  id: 'static.spells-you-control-have-deathtouch',
  family: 'static',
  leading: [],
  cites: [
    'CR 702.2b (Deathtouch)',
    'CR 702.2c (Deathtouch)',
    'CR 707.10 (Copying Objects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Instant and sorcery spells you control have deathtouch.',
    'Red instant spells you control have deathtouch.',
  ],
  rejects: [
    'Instant and sorcery spells you control have deathtouch',
    'Instant and sorcery spells you cast have deathtouch.',
    'Instant and sorcery spells have deathtouch.',
    'Instant and sorcery spells your opponents control have deathtouch.',
    'Instant and sorcery spells you control have deathtouch until end of turn.',
    'Instant and sorcery spells you control have deathtouch and lifelink.',
    'Instant and sorcery spell you control has deathtouch.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(
        sequence(
          spellSubject(undefined, { supertypes: true, colorCount: true }),
          literal(' you control have deathtouch'),
        ),
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [[spells]] = r.value;
    if (!Object.keys(spells).every((k) => ALLOWED.has(k) && k !== 'castFromHand')) {
      return fail(ctx, pos);
    }
    const rule = 'static.spells-you-control-have-deathtouch';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...spells, controller: 'you' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + spells.raw.length },
      rule,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'spellKeyword', keyword: 'deathtouch', controlled: true }],
        span: { start: pos, end: r.pos },
        rule,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.each-spell-you-cast-has-replicate`: "Each Sliver spell you cast has replicate. The replicate cost is equal to its mana cost." A static ability of a permanent that gives Replicate
 * to the spells its controller casts that the subject names (CR 702.56a), the cost being the mana cost of the spell (CR 118.9). The two sentences are one statement: the second says what
 * the first gives, in the words the card prints. The engine's `grantKeywordToSpells` with `replicateAtManaCost`. The subject is the same one the grant of Demonstrate reads, in the singular
 * ("Each Sliver spell", "Each creature spell"). Not read: spells of other players ("Each Sliver spell you don't control"), another cost, the first sentence alone, a quality of the spell.
 */
export const STATIC_EACH_SPELL_YOU_CAST_HAS_REPLICATE = defineRule<IrStatic>({
  id: 'static.each-spell-you-cast-has-replicate',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 702.56a (Replicate)',
    'CR 118.9 (Alternative Costs)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'Each Sliver spell you cast has replicate. The replicate cost is equal to its mana cost.',
    'Each creature spell you cast has replicate. The replicate cost is equal to its mana cost.',
    'Each red creature spell you cast has replicate. The replicate cost is equal to its mana cost.',
    // Ian Chesterton (CR 205.3h: Saga is an enchantment type).
    'Each Saga spell you cast has replicate. The replicate cost is equal to its mana cost.',
  ],
  rejects: [
    'Each Sliver spell you cast has replicate.',
    'Each Sliver spell you cast has replicate. The replicate cost is equal to its mana cost',
    'Each Sliver spell you cast has replicate. The replicate cost is equal to {1}.',
    "Each Sliver spell you cast has replicate. The replicate cost is equal to that card's mana cost.",
    'Each Sliver spell has replicate. The replicate cost is equal to its mana cost.',
    'Each Sliver spell your opponents cast has replicate. The replicate cost is equal to its mana cost.',
    'Each Sliver spell you cast has demonstrate. The replicate cost is equal to its mana cost.',
    'Each Sliver spell you cast has replicate and flying. The replicate cost is equal to its mana cost.',
    'Each Sliver card in your hand has replicate. The replicate cost is equal to its mana cost.',
    'Each Sliver spell you cast with flying has replicate. The replicate cost is equal to its mana cost.',
    'Each Sliver spell you cast has replicate. The replicate cost is equal to its converted mana cost.',
    'Each Sliver spell you cast gains replicate until end of turn. The replicate cost is equal to its mana cost.',
  ],
  parse: (ctx, pos) => {
    // The words up to the keyword decide whether this is the statement at all ("Each opponent loses ..." never was): their failure is no trace in the diagnostics.
    const r = sequence(
      quiet(sequence(literal('each '), spellSubject(SPELL), literal(' you cast has replicate.'))),
      pattern(/ the replicate cost is equal to its mana cost\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [[, filter]] = r.value;
    if (!Object.keys(filter).every((k) => ALLOWED.has(k))) return fail(ctx, pos);
    const rule = 'static.each-spell-you-cast-has-replicate';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...filter, controller: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 5 + filter.raw.length },
      rule,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'spellKeyword', keyword: 'replicateAtManaCost' }],
        span: { start: pos, end: r.pos },
        rule,
      },
      pos: r.pos,
    };
  },
});

/** The card types a permanent spell can have (CR 110.4: a land is played, never cast): the spell is one of these. */
const PERMANENT_SPELL_TYPES = ['artifact', 'creature', 'enchantment', 'planeswalker', 'battle'];

/**
 * `static.permanent-spells-from-hand-gain-evoke`: "Elemental permanent spells you cast from your hand gain evoke {4} as you cast them." (Ashling, the Limitless; CR 702.74a, 118.9, 601.2b,
 * 613.1f): a static ability of a permanent that gives the permanent spells its controller casts from their hand, of the creature type the subject names (or of any, with no type), an evoke cost
 * as they are cast. The engine's `grantAlternativeCostToSpells`, which keeps the grant on the spell. The cost is a plain mana cost. Not read: spells of other players or of every player,
 * another zone, another alternative cost or keyword, a cost that is not mana or has an {X} or a hybrid symbol, a quality of the spell other than one creature type, no "as you cast them".
 */
export const STATIC_PERMANENT_SPELLS_FROM_HAND_GAIN_EVOKE = defineRule<IrStatic>({
  id: 'static.permanent-spells-from-hand-gain-evoke',
  family: 'static',
  leading: [],
  cites: [
    'CR 702.74a (Evoke)',
    'CR 118.9 (Alternative Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Elemental permanent spells you cast from your hand gain evoke {4} as you cast them.',
    'Elemental permanent spells you cast from your hand gain evoke {2}{R} as you cast them.',
    'Permanent spells you cast from your hand gain evoke {1} as you cast them.',
    'Goblin permanent spells you cast from your hand gain evoke {R} as you cast them.',
  ],
  rejects: [
    'Elemental permanent spells you cast from your hand gain evoke {4} as you cast them',
    'Elemental permanent spells you cast from your graveyard gain evoke {4} as you cast them.',
    'Elemental permanent spells you cast gain evoke {4} as you cast them.',
    'Elemental permanent spells your opponents cast from their hands gain evoke {4} as they cast them.',
    'Elemental permanent spells you cast from your hand gain flashback {4} as you cast them.',
    'Elemental permanent spells you cast from your hand gain evoke {X} as you cast them.',
    'Elemental permanent spells you cast from your hand gain evoke {W/U} as you cast them.',
    'Elemental permanent spells you cast from your hand gain evoke—Exile a card from your hand as you cast them.',
    'Elemental permanent spells you cast from your hand gain evoke {4} until end of turn.',
    'Elemental creature spells you cast from your hand gain evoke {4} as you cast them.',
    'Elemental permanent spells you cast from your hand gain evoke as you cast them.',
    'Elemental permanent spells you cast from your hand gain evoke {4} and flying as you cast them.',
    'Elemental permanent spells you cast from your hand with flying gain evoke {4} as you cast them.',
    'Red permanent spells you cast from your hand gain evoke {4} as you cast them.',
    'Elemental permanent spells you cast from your hand have evoke {4}.',
    'Each Elemental permanent spell you cast from your hand gains evoke {4} as you cast it.',
  ],
  parse: (ctx, pos) => {
    // The words up to the cost decide whether this is the statement at all: their failure is no trace in the diagnostics.
    const lead = sequence(
      quiet(
        sequence(
          optional(
            map(
              pattern(new RegExp(`(${SUBTYPE_WORD}) (?=permanent spells )`, 'u')),
              (m) => m[1] ?? '',
            ),
            undefined,
          ),
          literal('permanent spells you cast from your hand gain evoke '),
        ),
      ),
      family<IrCost>('cost', { only: ['cost.mana'] }),
      pattern(/ as you cast them\./iu),
    )(ctx, pos);
    if (!lead.ok) return lead;
    const [[creatureType], cost] = lead.value;
    // A mana cost with numbers and colored symbols only (an {X} or a hybrid symbol is another cost), and a word that is a creature type.
    if (cost.kind !== 'mana' || cost.symbols.some((symbol) => !/^(\d+|[WUBRGC])$/u.test(symbol))) {
      return fail(ctx, pos);
    }
    if (creatureType !== undefined && !CREATURE_TYPES.has(creatureType)) return fail(ctx, pos);
    const rule = 'static.permanent-spells-from-hand-gain-evoke';
    const length =
      (creatureType === undefined ? 0 : creatureType.length + 1) + 'permanent spells'.length;
    const raw = ctx.text.slice(pos, pos + length);
    const filter: IrFilter = {
      ...(creatureType === undefined ? {} : { subtypes: [creatureType] }),
      anyOf: PERMANENT_SPELL_TYPES.map((t): IrFilter => ({ types: [t], raw: t })),
      controller: 'you',
      raw,
    };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + raw.length },
      rule,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'spellEvoke', cost }],
        span: { start: pos, end: lead.pos },
        rule,
      },
      pos: lead.pos,
    };
  },
});

/**
 * `static.spells-you-cast-gain-offspring`: "Creature spells you cast gain offspring {2} as you cast them." (Zinnia, Valley's Voice; CR 702.175a, 601.2b, 613.1f): a static ability of a
 * permanent that gives the spells its controller casts that the subject names ("Creature spells", "Red creature spells", "Spells") an offspring cost as they are cast. The engine's
 * `grantKeywordToSpells` of `offspring`. The cost is a plain mana cost. Not read: spells of other players or of every player, a zone ("from your hand"), another keyword, a cost that is
 * not mana or has an {X} or a hybrid symbol, a quality of the spell other than its types, colors and subtypes, no "as you cast them", "have" for "gain".
 */
export const STATIC_SPELLS_YOU_CAST_GAIN_OFFSPRING = defineRule<IrStatic>({
  id: 'static.spells-you-cast-gain-offspring',
  family: 'static',
  leading: [],
  cites: [
    'CR 702.175a (Offspring)',
    'CR 601.2b (Casting Spells)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'Creature spells you cast gain offspring {2} as you cast them.',
    'Creature spells you cast gain offspring {1}{R} as you cast them.',
    'Red creature spells you cast gain offspring {3} as you cast them.',
    'Legendary creature spells you cast gain offspring {2} as you cast them.',
  ],
  rejects: [
    'Creature spells you cast gain offspring {2} as you cast them',
    'Creature spells you cast gain offspring {2}.',
    'Creature spells gain offspring {2} as they are cast.',
    'Creature spells your opponents cast gain offspring {2} as they cast them.',
    'Creature spells you cast from your hand gain offspring {2} as you cast them.',
    'Creature spells you cast gain offspring {X} as you cast them.',
    'Creature spells you cast gain offspring {W/U} as you cast them.',
    'Creature spells you cast gain offspring as you cast them.',
    'Creature spells you cast gain offspring {2} and flying as you cast them.',
    'Creature spells you cast gain flashback {2} as you cast them.',
    'Creature spells you cast have offspring {2}.',
    'Creature spells you cast with flying gain offspring {2} as you cast them.',
    'Creature spells you cast gain offspring {2} until end of turn.',
    'Creature spell you cast gains offspring {2} as you cast it.',
  ],
  parse: (ctx, pos) => {
    // The words up to the cost decide whether this is the statement at all: their failure is no trace in the diagnostics.
    const lead = sequence(
      quiet(
        sequence(
          spellSubject(undefined, { supertypes: true }),
          literal(' you cast gain offspring '),
        ),
      ),
      family<IrCost>('cost', { only: ['cost.mana'] }),
      pattern(/ as you cast them\./iu),
    )(ctx, pos);
    if (!lead.ok) return lead;
    const [[spells], cost] = lead.value;
    // A mana cost with numbers and colored symbols only (an {X} or a hybrid symbol is another cost).
    if (cost.kind !== 'mana' || cost.symbols.some((symbol) => !/^(\d+|[WUBRGC])$/u.test(symbol))) {
      return fail(ctx, pos);
    }
    // The spells are named by what they are: types, colors and subtypes. A quality the engine's filter of a granted spell does not read is never dropped.
    if (!Object.keys(spells).every((k) => ALLOWED.has(k) && k !== 'castFromHand')) {
      return fail(ctx, pos);
    }
    const rule = 'static.spells-you-cast-gain-offspring';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...spells, controller: 'you' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + spells.raw.length },
      rule,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'spellOffspring', cost }],
        span: { start: pos, end: lead.pos },
        rule,
      },
      pos: lead.pos,
    };
  },
});

/**
 * `static.spells-you-cast-have-replicate`: "Artifact spells you cast have replicate {2}{U}." (Hugh, First of Many; CR 702.56a, 601.2b, 613.1f): a static ability of a permanent that gives
 * the spells its controller casts that the subject names a Replicate ability with a plain mana cost, as they are cast. The engine's `grantKeywordToSpells` of `replicate`. Not read: spells
 * of other players or of every player, a zone ("from your hand"), another keyword, a cost that is not mana or has an {X} or a hybrid symbol, a quality of the spell other than its types,
 * colors and subtypes, "gain" for "have".
 */
export const STATIC_SPELLS_YOU_CAST_HAVE_REPLICATE = defineRule<IrStatic>({
  id: 'static.spells-you-cast-have-replicate',
  family: 'static',
  leading: [],
  cites: [
    'CR 702.56a (Replicate)',
    'CR 601.2b (Casting Spells)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'Artifact spells you cast have replicate {2}{U}.',
    'Creature spells you cast have replicate {1}.',
    'Red instant spells you cast have replicate {R}.',
  ],
  rejects: [
    'Artifact spells you cast have replicate {2}{U}',
    'Artifact spells you cast have replicate.',
    'Artifact spells have replicate {2}{U}.',
    'Artifact spells your opponents cast have replicate {2}{U}.',
    'Artifact spells you cast from your hand have replicate {2}{U}.',
    'Artifact spells you cast have replicate {X}.',
    'Artifact spells you cast have replicate {W/U}.',
    'Artifact spells you cast have replicate {2}{U} and flying.',
    'Artifact spells you cast have flashback {2}{U}.',
    'Artifact spells you cast have replicate {2}{U} until end of turn.',
    'Artifact spells you cast with flying have replicate {2}{U}.',
    'Artifact spells you cast gain replicate {2}{U} as you cast them.',
    'Artifact spell you cast has replicate {2}{U}.',
  ],
  parse: (ctx, pos) => {
    // The words up to the cost decide whether this is the statement at all: their failure is no trace in the diagnostics.
    const lead = sequence(
      quiet(
        sequence(
          spellSubject(undefined, { supertypes: true }),
          literal(' you cast have replicate '),
        ),
      ),
      family<IrCost>('cost', { only: ['cost.mana'] }),
      literal('.'),
    )(ctx, pos);
    if (!lead.ok) return lead;
    const [[spells], cost] = lead.value;
    // A mana cost with numbers and colored symbols only (an {X} or a hybrid symbol is another cost).
    if (cost.kind !== 'mana' || cost.symbols.some((symbol) => !/^(\d+|[WUBRGC])$/u.test(symbol))) {
      return fail(ctx, pos);
    }
    if (!Object.keys(spells).every((k) => ALLOWED.has(k) && k !== 'castFromHand')) {
      return fail(ctx, pos);
    }
    const rule = 'static.spells-you-cast-have-replicate';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...spells, controller: 'you' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + spells.raw.length },
      rule,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'spellReplicate', cost }],
        span: { start: pos, end: lead.pos },
        rule,
      },
      pos: lead.pos,
    };
  },
});

/**
 * `static.colorless-spells-from-hand-have-double-cascade`: "Colorless spells you cast from your hand with mana value 7 or greater have "Cascade, cascade."" (Zhulodok, Void Gorger). A static
 * ability of a permanent that gives two instances of cascade (CR 702.85a, 702.85c: each triggers separately) to the colorless spells its controller casts from the hand whose mana
 * value is at least the number (CR 202.3, 601.2a, 613.1f). The engine's `grantKeywordToSpells` of `cascade`, twice. Not read: another keyword or a different number of them, another
 * zone, "or less", spells of other players, another quality of the spell.
 */
export const STATIC_COLORLESS_SPELLS_FROM_HAND_HAVE_DOUBLE_CASCADE = defineRule<IrStatic>({
  id: 'static.colorless-spells-from-hand-have-double-cascade',
  family: 'static',
  leading: ['colorless'],
  cites: [
    'CR 702.85a (Cascade)',
    'CR 202.3 (Mana Value)',
    'CR 601.2a (Casting Spells)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'Colorless spells you cast from your hand with mana value 7 or greater have "Cascade, cascade."',
  ],
  rejects: [
    'Colorless spells you cast from your hand with mana value 7 or greater have "Cascade, cascade"',
    'Colorless spells you cast from your hand with mana value 7 or greater have "Cascade."',
    'Colorless spells you cast from your hand with mana value 7 or greater have "Cascade, cascade, cascade."',
    'Colorless spells you cast from your hand with mana value 7 or greater have "Cascade, convoke."',
    'Colorless spells you cast from your hand with mana value 7 or less have "Cascade, cascade."',
    'Colorless spells you cast with mana value 7 or greater have "Cascade, cascade."',
    'Colorless spells your opponents cast from their hand with mana value 7 or greater have "Cascade, cascade."',
    'Colorless creature spells you cast from your hand with mana value 7 or greater have "Cascade, cascade."',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /colorless spells you cast from your hand with mana value (\d+) or greater have "cascade, cascade\."(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const rule = 'static.colorless-spells-from-hand-have-double-cascade';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        controller: 'you',
        colorless: true,
        castFromHand: true,
        manaValue: { cmp: 'atLeast', value: Number(r.value[1]) },
        raw: 'colorless spells you cast from your hand with mana value 7 or greater',
      },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: r.pos },
      rule,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'spellKeyword', keyword: 'cascade', times: 2 }],
        span: { start: pos, end: r.pos },
        rule,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.spells-from-hand-with-mana-value-x-have-cascade`: "Spells you cast from your hand with mana value X or less have cascade, where X is the total amount of life your opponents have
 * lost this turn." (Abaddon the Despoiler, said after "During your turn, ", CR 702.85a, 202.3, 119.3, 601.2a, 613.1f). A static ability of a permanent that gives cascade to the spells its
 * controller casts from the hand whose mana value is at most the life every opponent has lost this turn added up, read as each spell is cast. The engine's `grantKeywordToSpells` of
 * `cascade` with the filter `manaValueAtMost` of `opponentsLifeLostThisTurn`. Not read: another keyword, another zone, "or greater", another X (the life you lost, one opponent's), spells of
 * other players, a quality of the spell other than its types, colors and subtypes.
 */
export const STATIC_SPELLS_FROM_HAND_MV_X_HAVE_CASCADE = defineRule<IrStatic>({
  id: 'static.spells-from-hand-with-mana-value-x-have-cascade',
  family: 'static',
  leading: [],
  cites: [
    'CR 702.85a (Cascade)',
    'CR 202.3 (Mana Value)',
    'CR 119.3 (Life)',
    'CR 601.2a (Casting Spells)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Spells you cast from your hand with mana value X or less have cascade, where X is the total amount of life your opponents have lost this turn.',
    'Creature spells you cast from your hand with mana value X or less have cascade, where X is the total amount of life your opponents have lost this turn.',
  ],
  rejects: [
    'Spells you cast from your hand with mana value X or less have cascade, where X is the total amount of life your opponents have lost this turn',
    'Spells you cast from your hand with mana value X or less have cascade, where X is the total amount of life you have lost this turn.',
    'Spells you cast from your hand with mana value X or less have cascade, where X is the total amount of life an opponent has lost this turn.',
    'Spells you cast from your hand with mana value X or greater have cascade, where X is the total amount of life your opponents have lost this turn.',
    'Spells you cast with mana value X or less have cascade, where X is the total amount of life your opponents have lost this turn.',
    'Spells you cast from your graveyard with mana value X or less have cascade, where X is the total amount of life your opponents have lost this turn.',
    'Spells you cast from your hand with mana value X or less have storm, where X is the total amount of life your opponents have lost this turn.',
    'Spells your opponents cast from their hands with mana value X or less have cascade, where X is the total amount of life your opponents have lost this turn.',
    'Spells you cast from your hand with mana value X or less have cascade.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(
        sequence(
          spellSubject(undefined, { supertypes: true }),
          literal(' you cast from your hand with mana value X or less have cascade, '),
        ),
      ),
      literal('where X is the total amount of life your opponents have lost this turn.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [[spells]] = r.value;
    if (!Object.keys(spells).every((k) => ALLOWED.has(k) && k !== 'castFromHand')) {
      return fail(ctx, pos);
    }
    const rule = 'static.spells-from-hand-with-mana-value-x-have-cascade';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...spells, castFromHand: true, controller: 'you' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + spells.raw.length },
      rule,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'spellKeyword',
            keyword: 'cascade',
            manaValueAtMost: 'opponentsLifeLostThisTurn',
          },
        ],
        span: { start: pos, end: r.pos },
        rule,
      },
      pos: r.pos,
    };
  },
});

export const SPELL_KEYWORD_GRANT_STATIC_RULES = [
  STATIC_SPELLS_YOU_CAST_GAIN_OFFSPRING,
  STATIC_SPELLS_YOU_CAST_HAVE_REPLICATE,
  STATIC_SPELLS_YOU_CAST_HAVE_KEYWORD,
  STATIC_SPELLS_YOU_CONTROL_HAVE_SPLIT_SECOND,
  STATIC_FIRST_HISTORIC_SPELL_HAS_CONVOKE,
  STATIC_SPELLS_YOU_CONTROL_HAVE_DEATHTOUCH,
  STATIC_EACH_SPELL_YOU_CAST_HAS_REPLICATE,
  STATIC_PERMANENT_SPELLS_FROM_HAND_GAIN_EVOKE,
  STATIC_COLORLESS_SPELLS_FROM_HAND_HAVE_DOUBLE_CASCADE,
  STATIC_SPELLS_FROM_HAND_MV_X_HAVE_CASCADE,
];
