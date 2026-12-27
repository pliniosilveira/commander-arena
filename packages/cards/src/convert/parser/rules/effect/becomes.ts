/**
 * "Target creature loses all abilities and becomes a blue Frog with base power and toughness 1/1
 * until end of turn" and its parts (CR 613.1d types, 613.1e colors, 613.1f abilities, 613.4b
 * base power and toughness; CR 611.2a duration). The subject is one object (the source, a target
 * or "it"), and every phrase of the sentence is said of it, so the clauses share one noun.
 *
 * What "becomes" can say is what the engine runs: a color or "colorless" (CR 105.3), creature types
 * (CR 205.3m, replacing the creature types and keeping the card types, CR 205.1a, 205.3d), and base
 * power and toughness. Since stage P6, `effect.becomes` also reads "an artifact creature" (with or
 * without "in addition to its other types") and "an artifact in addition to its other types", which
 * add to the types the object has (CR 205.1b). "A [creature type] artifact creature", "an artifact"
 * alone, "becomes a copy" and a duration other than "until end of turn" are not read. Since the Feather deck (D-454) a color alone may be followed by
 * "and gains [keywords]" ("becomes red and gains haste until end of turn", Crimson Wisps).
 */
import {
  choice,
  fail,
  literal,
  many,
  map,
  optional,
  type Parser,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type {
  IrBasePt,
  IrClause,
  IrColorSpec,
  IrDuration,
  IrKeywordArg,
  IrNameArg,
  IrNoun,
  IrTypeList,
  Span,
} from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { CREATURE_TYPES } from '../noun/creature-types';
import { BOUNDARY } from '../noun/phrases';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';
import { SINGLE_SUBJECTS } from './pump';

const COLOR_WORDS = ['white', 'blue', 'black', 'red', 'green'] as const;

const BASIC_LAND_TYPE_NAMES: readonly string[] = [
  'Plains',
  'Island',
  'Swamp',
  'Mountain',
  'Forest',
];

/** A color word, or "colorless", as the color words the IR keeps (none for colorless). */
export const COLOR: Parser<readonly string[]> = choice(
  ...COLOR_WORDS.map((word) =>
    map(pattern(new RegExp(`${word}${BOUNDARY}`, 'iu')), (): readonly string[] => [word]),
  ),
  map(pattern(new RegExp(`colorless${BOUNDARY}`, 'iu')), (): readonly string[] => []),
);

/**
 * One creature type, capitalized as in Oracle text and exactly as the CR lists it (CR 205.3m), in the singular: a
 * type of two words ("Time Lord") is one type (stage P29).
 */
const CREATURE_TYPE: Parser<string> = (ctx, pos) => {
  const word = SUBTYPE_WORD_NUMBERED(ctx, pos);
  if (!word.ok) return word;
  return CREATURE_TYPES.has(word.value.subtype) && word.value.plural !== true
    ? { ok: true, value: word.value.subtype, pos: word.pos }
    : fail(ctx, pos);
};

/** One or more creature types: "Frog", "Elk Wizard". */
export const CREATURE_TYPE_LIST: Parser<string[]> = (ctx, pos) => {
  const first = CREATURE_TYPE(ctx, pos);
  if (!first.ok) return first;
  const rest = many(map(sequence(literal(' '), CREATURE_TYPE), ([, type]) => type))(ctx, first.pos);
  if (!rest.ok) return rest;
  return { ok: true, value: [first.value, ...rest.value], pos: rest.pos };
};

/**
 * "a Swamp", "an Island", "a Plains" (CR 305.6, D-474): one basic land type with its article, capitalized as the CR writes it. The word kept is the land type.
 */
const BASIC_LAND_TYPE_WORD: Parser<string> = choice(
  map(pattern(new RegExp(`a (Plains|Swamp|Mountain|Forest)${BOUNDARY}`, 'u')), (m) => m[1] ?? ''),
  map(pattern(new RegExp(`an (Island)${BOUNDARY}`, 'u')), (m) => m[1] ?? ''),
);

/** Whether the words of a `typeList` name a basic land type (CR 305.6), which only a land can be set to. */
function setsBasicLandType(what: Becoming): boolean {
  return (what.types?.subtypes ?? []).some((t) => BASIC_LAND_TYPE_NAMES.includes(t));
}

const IN_ADDITION = new RegExp(
  ` in addition to (?:its|his|her|their) other types${BOUNDARY}`,
  'iu',
);

/** "base power and toughness 1/1" (CR 613.4b): plain numbers, never a change like "+1/+1". */
export const BASE_PT = (rule: string): Parser<IrBasePt> =>
  map(
    spanned(pattern(/base power and toughness (\d+)\/(\d+)(?![\p{L}\p{N}/])/iu)),
    ({ value, span }): IrBasePt => ({
      kind: 'basePt',
      power: Number(value[1]),
      toughness: Number(value[2]),
      span,
      rule,
    }),
  );

interface Becoming {
  readonly colors: IrColorSpec | null;
  readonly types: IrTypeList | null;
  readonly basePt: IrBasePt | null;
  readonly span: Span;
}

/**
 * What an object becomes: "a blue Frog", "a Frog with base power and toughness 1/1", "an Elk
 * Wizard", or a color alone ("blue", "colorless"). The article is "a" or "an" before a type; a
 * color alone has none.
 */
function becoming(rule: string, withCardTypes = false, numbered = false): Parser<Becoming> {
  const colorSpec = (span: Span, colors: readonly string[]): IrColorSpec => ({
    kind: 'colorSpec',
    colors,
    span,
    rule,
  });
  const typed = map(
    spanned(
      sequence(
        pattern(/an? /i),
        optional(spanned(sequence(COLOR, literal(' '))), null),
        spanned(CREATURE_TYPE_LIST),
        // "a green Elk creature with base power and toughness 3/3" (Oko): the card type said, which is read only with the numbers.
        optional(
          choice(
            map(sequence(literal(' creature with '), BASE_PT(rule)), ([, pt]) => ({
              pt,
              creature: true,
            })),
            map(sequence(literal(' with '), BASE_PT(rule)), ([, pt]) => ({ pt, creature: false })),
          ),
          null,
        ),
        // "a Dragon in addition to his other types" (stage P29, CR 205.1b, 205.3d): the creature types are added
        // to the ones it has, whose pronoun is the object's own.
        withCardTypes
          ? optional(
              map(spanned(pattern(IN_ADDITION)), () => true as const),
              null,
            )
          : map(literal(''), () => null),
      ),
    ),
    ({ value, span }): Becoming => {
      const [, color, types, stats, additive] = value;
      const basePt = stats?.pt ?? null;
      return {
        colors: color === null ? null : colorSpec(color.span, color.value[0]),
        types: {
          kind: 'typeList',
          subtypes: types.value,
          // CR 205.1a: "a ... creature" replaces the card types, unless the text says "in addition to its other types".
          ...(stats?.creature === true ? { cardTypes: ['creature'] } : {}),
          ...(additive === null ? {} : { additive: true }),
          span: types.span,
          rule,
        },
        basePt,
        span,
      };
    },
  );
  const colorOnly = map(
    spanned(COLOR),
    ({ value, span }): Becoming => ({
      colors: colorSpec(span, value),
      types: null,
      basePt: null,
      span,
    }),
  );
  // "an artifact creature" keeps every type the object had (CR 205.1b), so it is additive whether or
  // not the text says "in addition to its other types"; "an artifact" says it only with those words
  // (without them it would replace the card types, CR 205.1a, which is another effect).
  const numberedType = map(
    spanned(pattern(new RegExp(`an? (\\d+)\\/(\\d+) artifact creature${BOUNDARY}`, 'iu'))),
    ({ value, span }): Becoming => ({
      colors: null,
      // CR 205.1b: "becomes a 4/4 artifact creature" is an effect that states the object becomes an "artifact creature", which "also allow[s] the object to
      // retain all of its prior card types and subtypes": an artifact enchantment becomes an artifact enchantment creature. Additive, as the form without numbers.
      types: {
        kind: 'typeList',
        subtypes: [],
        cardTypes: ['artifact', 'creature'],
        additive: true,
        span,
        rule,
      },
      basePt: {
        kind: 'basePt',
        power: Number(value[1]),
        toughness: Number(value[2]),
        span,
        rule,
      },
      span,
    }),
  );
  const cardTypes = map(
    spanned(
      choice(
        // "an artifact creature with power and toughness each equal to its mana value" (Sydri, CR 202.3, 613.4b): before the plain "an artifact creature".
        map(
          spanned(
            pattern(
              new RegExp(
                `an artifact creature with power and toughness each equal to its mana value${BOUNDARY}`,
                'iu',
              ),
            ),
          ),
          ({ span }): { types: readonly string[]; pt: IrBasePt | null } => ({
            types: ['artifact', 'creature'],
            pt: { kind: 'basePt', power: 0, toughness: 0, ownManaValue: true, span, rule },
          }),
        ),
        map(
          sequence(
            pattern(
              new RegExp(
                `an artifact creature(?: in addition to its other types)?${BOUNDARY}`,
                'iu',
              ),
            ),
            // "becomes an artifact creature with base power and toughness 4/5" (stage P48, D-205, CR 613.4b): the layer 7b setting goes with the types.
            optional(
              map(sequence(literal(' with '), BASE_PT(rule)), ([, pt]) => pt),
              null,
            ),
          ),
          ([, pt]): { types: readonly string[]; pt: IrBasePt | null } => ({
            types: ['artifact', 'creature'],
            pt,
          }),
        ),
        map(
          pattern(new RegExp(`an artifact in addition to its other types${BOUNDARY}`, 'iu')),
          (): { types: readonly string[]; pt: IrBasePt | null } => ({
            types: ['artifact'],
            pt: null,
          }),
        ),
      ),
    ),
    ({ value, span }): Becoming => ({
      colors: null,
      types: { kind: 'typeList', subtypes: [], cardTypes: value.types, additive: true, span, rule },
      basePt: value.pt,
      span,
    }),
  );
  // "becomes a Swamp" (Gisa deck group 1, D-474, CR 305.7): a basic land type, which the caller allows only for a land (`BASIC_LAND_TYPE_WORD`).
  const basicLand = map(
    spanned(BASIC_LAND_TYPE_WORD),
    ({ value, span }): Becoming => ({
      colors: null,
      types: { kind: 'typeList', subtypes: [value], span, rule },
      basePt: null,
      span,
    }),
  );
  // "becomes a 4/4 artifact creature" (stage P64, D-217, CR 613.4b): only where the caller reads numbers (a group of permanents).
  return withCardTypes
    ? numbered
      ? choice(numberedType, cardTypes, typed, colorOnly)
      : choice(cardTypes, basicLand, typed, colorOnly)
    : choice(typed, colorOnly);
}

function becomesClause(rule: string, subject: IrNoun, what: Becoming): IrClause {
  const args: Record<string, IrColorSpec | IrTypeList | IrBasePt | IrNoun> = { objects: subject };
  if (what.colors !== null) args.colors = what.colors;
  if (what.types !== null) args.types = what.types;
  if (what.basePt !== null) args.basePt = what.basePt;
  return makeClause(rule, 'becomes', args, what.span);
}

const endsSentence = (ctx: { text: string }, pos: number): boolean =>
  /^(?:\.|$)/u.test(ctx.text.slice(pos));

/** The verb with its leading space, so a subject with another verb fails where `effect.pump` fails. */
const LOSES = spanned(literal(' loses all abilities'));
const LOSE = spanned(literal(' lose all abilities'));

/**
 * `effect.loses-abilities`: "target creature loses all abilities until end of turn" and, in the
 * words of Turn to Frog, "... and becomes a blue Frog with base power and toughness 1/1 until end
 * of turn" (CR 613.1f: abilities it has at that moment are gone, abilities granted later still
 * apply, CR 613.7), or "... and has base power and toughness 0/1 until end of turn" (Warkite Marauder, CR 613.4b).
 */
export const EFFECT_LOSES_ABILITIES = defineRule<Clauses>({
  id: 'effect.loses-abilities',
  family: 'effect',
  leading: ['~', 'target', 'it'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'target creature loses all abilities until end of turn',
    '~ loses all abilities until end of turn',
    'target creature loses all abilities and becomes a blue Frog with base power and toughness 1/1 until end of turn',
    'target creature loses all abilities and becomes a Frog until end of turn',
    'target creature you control loses all abilities and becomes red until end of turn',
    // Oko, Thief of Crowns (CR 205.1a, 611.2a): no duration, and the card type said.
    'target artifact or creature loses all abilities and becomes a green Elk creature with base power and toughness 3/3',
    // Ahoy Mateys group 7 (Warkite Marauder, CR 613.4b): the base power and toughness alone.
    'target creature loses all abilities and has base power and toughness 0/1 until end of turn',
    'target creature defending player controls loses all abilities and has base power and toughness 0/1 until end of turn',
  ],
  rejects: [
    'target creature loses all abilities',
    'target creature loses all abilities until your next turn',
    'target creature loses flying until end of turn',
    'target creature lose all abilities until end of turn',
    'target creatures lose all abilities until end of turn',
    'target creature loses all abilities and has base power and toughness +1/+1 until end of turn',
    'target creature loses all abilities and has base power 0 until end of turn',
    'target creature loses all abilities and has base power and toughness 0/1',
    'target creature loses all abilities and becomes a green Elk with base power and toughness 3/3',
    'target creature loses all abilities and becomes a green Elk creature with base power and toughness 3/3 and draw a card',
    'target creature loses all abilities and has flying until end of turn',
    'target creature loses all abilities and becomes an artifact creature until end of turn',
    'target creature loses all abilities and becomes a Frog in addition to its other types until end of turn',
    'target creature loses all other abilities until end of turn',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.loses-abilities';
    const head = sequence(family<IrNoun>('noun', { only: SINGLE_SUBJECTS }), LOSES)(ctx, pos);
    if (!head.ok) return head;
    const [subject, loses] = head.value;
    // "and has base power and toughness 0/1" (Ahoy Mateys group 7, Warkite Marauder, CR 613.4b): the layer 7b setting alone, with no type or color.
    const alsoHas = map(
      sequence(literal(' and has '), BASE_PT(rule)),
      ([, pt]): Becoming => ({ colors: null, types: null, basePt: pt, span: pt.span }),
    );
    const also = optional(
      choice(
        map(sequence(literal(' and becomes '), becoming(rule)), ([, what]) => what),
        alsoHas,
      ),
      null,
    )(ctx, head.pos);
    if (!also.ok) return also;
    const tail = sequence(literal(' '), family<IrDuration>('duration'))(ctx, also.pos);
    // Oko, Thief of Crowns (CR 611.2a): "... and becomes a green Elk creature ...", with no duration, lasts as long as the permanent stays on the battlefield.
    if (!tail.ok && also.value?.types?.cardTypes !== undefined && endsSentence(ctx, also.pos)) {
      const flag = { kind: 'flag' as const, value: true, span: loses.span, rule };
      const becomes = becomesClause(rule, subject, {
        ...also.value,
        types: { ...also.value.types, lasting: true },
      });
      return {
        ok: true,
        value: [
          {
            ...makeClause(
              rule,
              'loseAllAbilities',
              { objects: subject, lasting: flag },
              loses.span,
            ),
            connector: 'and',
          },
          becomes,
        ],
        pos: also.pos,
      };
    }
    if (!tail.ok) return tail;
    const [, duration] = tail.value;
    const lose = makeClause(rule, 'loseAllAbilities', { objects: subject }, loses.span);
    const clauses: IrClause[] =
      also.value === null
        ? [{ ...lose, duration }]
        : [
            { ...lose, duration, connector: 'and' },
            { ...becomesClause(rule, subject, also.value), duration },
          ];
    return { ok: true, value: clauses, pos: tail.pos };
  },
});

/**
 * `effect.lead-loses-abilities`: "Until end of turn, target creature loses all abilities and has base power and toughness 1/1." (Obscura Confluence; CR 613.1f, 613.4b, 611.2a): the
 * same two continuous effects as `effect.loses-abilities`, with the duration said first. The target is one noun for both parts (CR 115.1). Since Snakeform, "... and becomes a green
 * Snake with base power and toughness 1/1" too: what `effect.loses-abilities` reads after "and becomes" (a color replaces the colors, a creature type the creature types, CR 205.1a,
 * 613.1d, 613.1e, 613.4b). Not read: a second duration, a subject that is not a target, another change after "and", no duration word before the comma.
 */
export const EFFECT_LEAD_LOSES_ABILITIES = defineRule<Clauses>({
  id: 'effect.lead-loses-abilities',
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'Until end of turn, target creature loses all abilities',
    'Until end of turn, target creature loses all abilities and has base power and toughness 1/1',
    'Until end of turn, target creature you control loses all abilities and has base power and toughness 0/1',
    // Snakeform (CR 205.1a, 613.1d, 613.1e, 613.4b): a color, a creature type and base power and toughness.
    'Until end of turn, target creature loses all abilities and becomes a green Snake with base power and toughness 1/1',
    'Until end of turn, target creature loses all abilities and becomes a Frog',
    'Until end of turn, each creature target player controls loses all abilities and becomes a blue Frog with base power and toughness 1/1',
    // Sudden Spoiling (CR 613.1f, 613.4b).
    'Until end of turn, creatures target player controls lose all abilities and have base power and toughness 0/2',
  ],
  rejects: [
    'Until end of turn, creatures target player controls loses all abilities and have base power and toughness 0/2',
    'Until end of turn, creatures target player controls lose all abilities and has base power and toughness 0/2',
    'Until end of turn, target creature loses all abilities until end of turn',
    'Until end of turn, target creature loses all abilities and has base power and toughness 1/1 until end of turn',
    'Until end of turn, target creature loses all abilities and has flying',
    'Until end of turn, target creature loses all abilities and has base power and toughness +1/+1',
    'Until end of turn, ~ loses all abilities',
    'Until end of turn target creature loses all abilities',
    'Until your next turn, target creature loses all abilities',
    'Until end of turn, target creatures lose all abilities',
    'Until end of turn, target creature loses all other abilities',
    'Until end of turn, target creature loses all abilities and becomes a green Snake with base power and toughness 1/1 until end of turn',
    'Until end of turn, target creature loses all abilities and becomes an artifact creature',
    'Until end of turn, target creature loses all abilities and becomes a Snake in addition to its other types',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.lead-loses-abilities';
    const hasBasePt = (verb: ' and has ' | ' and have ') =>
      map(
        sequence(literal(verb), BASE_PT(rule)),
        ([, pt]): Becoming => ({ colors: null, types: null, basePt: pt, span: pt.span }),
      );
    const one = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      // Polymorphist's Jest (CR 611.2c): "each creature target player controls": the creatures fixed as it resolves.
      family<IrNoun>('noun', {
        only: ['noun.target-permanent', 'noun.each-permanent-of-target-player'],
      }),
      LOSES,
      optional(
        choice(
          map(sequence(literal(' and becomes '), becoming(rule)), ([, what]) => what),
          hasBasePt(' and has '),
        ),
        null,
      ),
    );
    // Sudden Spoiling (CR 611.2c): "creatures target player controls lose all abilities and have base power and toughness 0/2", the plural of the same words.
    const group = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      family<IrNoun>('noun', { only: ['noun.group-of-target-player'] }),
      LOSE,
      optional(hasBasePt(' and have '), null),
    );
    const r = choice(one, group)(ctx, pos);
    if (!r.ok) return r;
    const [duration, , subject, loses, also] = r.value;
    const lose = makeClause(rule, 'loseAllAbilities', { objects: subject }, loses.span);
    const clauses: IrClause[] =
      also === null
        ? [{ ...lose, duration }]
        : [
            { ...lose, duration, connector: 'and' },
            { ...becomesClause(rule, subject, also), duration },
          ];
    return { ok: true, value: clauses, pos: r.pos };
  },
});

/**
 * `effect.becomes`: "target creature becomes a blue Frog until end of turn", "~ becomes a Frog
 * with base power and toughness 0/1 until end of turn", "target creature becomes red until end of
 * turn" (CR 613.1d, 613.1e, 205.1a, 105.3). A creature type replaces the creature types and leaves
 * the card types alone; a color replaces the colors.
 */
export const EFFECT_BECOMES = defineRule<Clauses>({
  id: 'effect.becomes',
  family: 'effect',
  leading: ['~', 'target', 'it', 'another', 'up'],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 205.1a (Type Line)',
    'CR 205.3d (Subtypes)',
    'CR 105.3 (Colors)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'target creature becomes a blue Frog until end of turn',
    'target creature becomes a Frog with base power and toughness 0/1 until end of turn',
    'target creature becomes an Elk Wizard until end of turn',
    'target creature becomes red until end of turn',
    'target creature becomes colorless until end of turn',
    '~ becomes a blue Frog until end of turn',
    'it becomes a Frog until end of turn',
    'target creature becomes an artifact creature until end of turn',
    'target noncreature artifact becomes an artifact creature with power and toughness each equal to its mana value until end of turn',
    // Peacewalker Colossus, Mobilizer Mech (CR 115.1, 109.1, 301.7): a target other than the source, or none or one such target.
    'another target Vehicle you control becomes an artifact creature until end of turn',
    'up to one other target Vehicle you control becomes an artifact creature until end of turn',
    'target creature becomes an artifact creature in addition to its other types until end of turn',
    'target nonland permanent becomes an artifact in addition to its other types until end of turn',
    '~ becomes an artifact creature until end of turn',
    'target artifact or creature becomes an artifact creature with base power and toughness 4/5 until end of turn',
    'target creature becomes an artifact creature with base power and toughness 2/2 until end of turn',
    // D-454 (Crimson Wisps): a color and keywords the same object gains.
    'target creature becomes red and gains haste until end of turn',
    'target creature becomes blue and gains flying and first strike until end of turn',
    'it becomes colorless and gains haste until end of turn',
    // Eight-and-a-Half-Tails (CR 115.1, 105.3): a spell on the stack or a permanent becomes a color.
    'target spell or permanent becomes white until end of turn',
    // D-474 (CR 305.7, Zombie Trailblazer): a land becomes a basic land type.
    'target land becomes a Swamp until end of turn',
    'target land becomes an Island until end of turn',
    'target land becomes a Plains until end of turn',
    // No duration (CR 205.1a, 611.2a): the card type said, so for good.
    'target creature becomes a green Elk creature with base power and toughness 3/3',
  ],
  rejects: [
    'target spell or permanent becomes a Frog until end of turn',
    'target spell or permanent becomes white and gains haste until end of turn',
    'target spell or permanent becomes an artifact creature until end of turn',
    'target land becomes a Swamp',
    'target land becomes a swamp until end of turn',
    'target land becomes a Swamp and gains haste until end of turn',
    'target land becomes a Swamp Forest until end of turn',
    'target land becomes an Swamp until end of turn',
    'target land becomes a Swamp in addition to its other land types until end of turn',
    'target land becomes a Swamp until your next turn',
    'target artifact becomes a Swamp until end of turn',
    'target creature becomes red and gains haste',
    'target creature becomes red and gains until end of turn',
    'target creature becomes red and gains flash until end of turn',
    'target creature becomes red and has haste until end of turn',
    'target creature becomes red and gains haste until your next turn',
    'target creature becomes a Frog and gains haste until end of turn',
    'target creature becomes an artifact creature and gains haste until end of turn',
    'target creature becomes red and gains haste until end of turn and draw a card',
    'target creature becomes red and gain haste until end of turn',
    'target creature becomes an artifact creature with base power and toughness 4/5',
    'target creature becomes an artifact creature with base power and toughness +4/+5 until end of turn',
    'target creature becomes an artifact creature with base power 4 until end of turn',
    'target artifact becomes an artifact creature with power and toughness each equal to its mana value',
    'target artifact becomes an artifact creature with power equal to its mana value until end of turn',
    'target artifact becomes an artifact creature with power and toughness each equal to the number of cards in your hand until end of turn',
    'target creature becomes an artifact in addition to its other types with base power and toughness 4/5 until end of turn',
    'target creature becomes a blue Frog',
    'target creature becomes a Frog until your next turn',
    'target creature becomes an artifact until end of turn',
    'target creature becomes a Golem artifact creature until end of turn',
    'target creature becomes an artifact creature.',
    'target creature becomes a copy of target creature until end of turn',
    'target creature becomes a blue and black Frog until end of turn',
    'target creature becomes a Frogs until end of turn',
    'target creature becomes a Forest until end of turn',
    'target creature becomes a frog until end of turn',
    'target creature become a Frog until end of turn',
    'target creatures become Frogs until end of turn',
    'target creature becomes a 1/1 Frog until end of turn',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.becomes';
    const r = sequence(
      // Eight-and-a-Half-Tails (CR 115.1, 105.3): "target spell or permanent becomes white until end of turn", only a color alone (checked below).
      family<IrNoun>('noun', { only: [...SINGLE_SUBJECTS, 'noun.target-spell-or-permanent'] }),
      literal(' becomes '),
      becoming(rule, true),
      // D-454 (Crimson Wisps, CR 613.1e, 613.1f): "becomes red and gains haste until end of turn": the keywords the same object gains for the same duration.
      optional(
        spanned(map(sequence(literal(' and gains '), KEYWORD_WORDS), ([, words]) => words)),
        null,
      ),
      // "target creature becomes a green Elk creature with base power and toughness 3/3" (CR 611.2a): no duration, so for good; only when the card type is said.
      optional(
        map(sequence(literal(' '), family<IrDuration>('duration')), ([, d]) => d),
        null,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, , said, gains, duration] = r.value;
    const forGood =
      duration === null &&
      gains === null &&
      said.types?.cardTypes !== undefined &&
      said.types.subtypes.length > 0 &&
      endsSentence(ctx, r.pos);
    if (duration === null && !forGood) return fail(ctx, pos);
    const what =
      forGood && said.types !== null ? { ...said, types: { ...said.types, lasting: true } } : said;
    // A spell or a permanent: the engine's slot of the two takes a color and nothing else here.
    if (
      subject.orSpell !== undefined &&
      (gains !== null || what.colors === null || what.types !== null || what.basePt !== null)
    ) {
      return fail(ctx, pos);
    }
    // CR 305.7 (D-474): only a land can be set to a basic land type; a creature "becomes a Forest" is nothing the engine knows.
    if (setsBasicLandType(what)) {
      const types = subject.filter.types;
      if (gains !== null || types?.length !== 1 || types[0] !== 'land') return fail(ctx, pos);
    }
    const becomes = becomesClause(rule, subject, what);
    // For good (checked above: no keywords go with it).
    if (duration === null) return { ok: true, value: [becomes], pos: r.pos };
    if (gains === null) return { ok: true, value: [{ ...becomes, duration }], pos: r.pos };
    // Only after a color alone: a creature type or a card type that goes with keywords is read by `effect.lead-becomes` and `effect.lead-becomes-target` in the words they have.
    if (what.colors === null || what.types !== null || what.basePt !== null) return fail(ctx, pos);
    const clauses: IrClause[] = [{ ...becomes, duration, connector: 'and' }];
    gains.value.forEach((name, i, all) => {
      const keyword: IrKeywordArg = { kind: 'keywordName', name, span: gains.span, rule };
      const grant = makeClause(rule, 'grantKeyword', { objects: subject, keyword }, gains.span);
      clauses.push({ ...grant, duration, ...(i < all.length - 1 ? { connector: 'and' } : {}) });
    });
    return { ok: true, value: clauses, pos: r.pos };
  },
});

/**
 * `effect.becomes-chosen-basic-land-type`: "Target land becomes the basic land type of your choice until end of turn." (Tideshaper Mystic, Shimmering Mirage, Mystic Compass; CR 305.7,
 * 608.2d, 611.2a): the controller chooses one of the five basic land types as the effect resolves, and the land is that type in place of its land types. One land, a target (or the
 * source); the duration is the turn's end. Not read: another subject than a land, "a basic land type" with an article, "in addition to its other types", another duration, a creature.
 */
export const EFFECT_BECOMES_CHOSEN_BASIC_LAND_TYPE = defineRule<Clauses>({
  id: 'effect.becomes-chosen-basic-land-type',
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 305.7 (Lands)',
    'CR 205.3i (Subtypes)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'target land becomes the basic land type of your choice until end of turn',
    'target land you control becomes the basic land type of your choice until end of turn',
  ],
  rejects: [
    'target land becomes the basic land type of your choice',
    'target land becomes the basic land type of your choice until your next turn',
    'target land becomes a basic land type of your choice until end of turn',
    'target land becomes the basic land type of an opponent\u2019s choice until end of turn',
    'target creature becomes the basic land type of your choice until end of turn',
    'target land becomes the basic land type of your choice in addition to its other types until end of turn',
    'target lands become the basic land type of your choice until end of turn',
    'target land becomes the color of your choice until end of turn',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.becomes-chosen-basic-land-type';
    const r = sequence(
      family<IrNoun>('noun', { only: SINGLE_SUBJECTS }),
      spanned(literal(' becomes the basic land type of your choice')),
      literal(' '),
      family<IrDuration>('duration'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, becomes, , duration] = r.value;
    // CR 305.7: only a land can be set to a basic land type.
    const types = subject.filter.types;
    if (types?.length !== 1 || types[0] !== 'land') return fail(ctx, pos);
    const clause = makeClause(
      rule,
      'becomesChosenBasicLandType',
      { objects: subject },
      becomes.span,
    );
    return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
  },
});

/**
 * `effect.base-pt`: "target creature has base power and toughness 4/4 until end of turn" (CR
 * 613.4b: layer 7b; counters and "+N/+N" effects still apply on top, CR 613.4c).
 */
export const EFFECT_BASE_PT = defineRule<Clauses>({
  id: 'effect.base-pt',
  family: 'effect',
  leading: ['~', 'target', 'it', 'any'],
  cites: [
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    // The Bears of Littjara (CR 115.1, 611.2a, 611.2c): any number of targets, no duration: the objects named as it resolves keep it.
    'any number of target Shapeshifter creatures you control have base power and toughness 4/4',
    'target creature has base power and toughness 4/4 until end of turn',
    '~ has base power and toughness 0/1 until end of turn',
    'it has base power and toughness 2/2 until end of turn',
    'it has base power and toughness 4/4',
  ],
  rejects: [
    'target creature has base power and toughness 4/4',
    'target creature has base power and toughness +4/+4 until end of turn',
    'target creature has base power and toughness X/X until end of turn',
    'target creature has base power 4 until end of turn',
    'target creature have base power and toughness 4/4 until end of turn',
    'target creatures have base power and toughness 4/4 until end of turn',
    'target creature has base power and toughness 4/4 until your next turn',
    'any number of target creatures has base power and toughness 4/4',
    'any number of target creatures have base power and toughness +4/+4',
    'any number of creatures you control have base power and toughness 4/4',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.base-pt';
    // "Any number of target Shapeshifter creatures you control have base power and toughness 4/4." (The Bears of Littjara): the targets are fixed as it resolves (CR 611.2c) and keep it (CR 611.2a).
    const many = sequence(
      family<IrNoun>('noun', { only: ['noun.any-number-targets'] }),
      literal(' have '),
      BASE_PT(rule),
    )(ctx, pos);
    if (many.ok) {
      const [subject, , basePt] = many.value;
      const clause = makeClause(rule, 'setPt', { objects: subject, basePt }, basePt.span);
      return { ok: true, value: [clause], pos: many.pos };
    }
    const r = sequence(
      family<IrNoun>('noun', { only: SINGLE_SUBJECTS }),
      literal(' has '),
      BASE_PT(rule),
      literal(' '),
      family<IrDuration>('duration'),
    )(ctx, pos);
    if (r.ok) {
      const [subject, , basePt, , duration] = r.value;
      const clause = makeClause(rule, 'setPt', { objects: subject, basePt }, basePt.span);
      return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
    }
    // Ahoy Mateys deck, Admiral Brass (CR 611.2a, 613.4b): "It has base power and toughness 4/4." with no duration, said of the card the sentence before put onto the
    // battlefield: the effect lasts as long as that permanent does. Only "it", so a target named with no duration stays unread.
    const open = sequence(
      family<IrNoun>('noun', { only: ['noun.it'] }),
      literal(' has '),
      BASE_PT(rule),
    )(ctx, pos);
    if (!open.ok) return r;
    const [subject, , basePt] = open.value;
    const clause = makeClause(rule, 'setPt', { objects: subject, basePt }, basePt.span);
    return { ok: true, value: [clause], pos: open.pos };
  },
});

/**
 * `effect.lead-becomes`: "Until end of turn, ~ becomes a Dragon in addition to his other types and gains flying.", "Until
 * end of turn, it becomes a blue Frog.": the duration first (stage P29), then what `effect.becomes` reads and, when the
 * text says it, keywords the same object gains. The same continuous effects as `effect.becomes` and
 * `effect.gain-keyword`, one clause each, said in the other order of words (CR 611.2a, 613.1d, 613.1f).
 */
export const EFFECT_LEAD_BECOMES = defineRule<Clauses>({
  id: 'effect.lead-becomes',
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 205.1b (Type Line)',
  ],
  examples: [
    'Until end of turn, ~ becomes a Dragon in addition to his other types and gains flying',
    'Until end of turn, ~ becomes a Dragon in addition to its other types',
    'Until end of turn, it becomes a Frog and gains haste',
    'Until end of turn, ~ becomes a Time Lord in addition to its other types and gains flying and trample',
  ],
  rejects: [
    'Until end of turn, ~ becomes a Dragon in addition to his other types and gains flying until end of turn',
    'Until end of turn, target creature becomes a Dragon and gains flying',
    'Until end of turn, ~ becomes a Dragon and gains flash',
    'Until end of turn ~ becomes a Dragon',
    'Until end of turn, ~ becomes a Dragon and gains',
    'Until your next turn, ~ becomes a Dragon',
    'Until end of turn, ~ becomes a Dragons',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.lead-becomes';
    const r = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      family<IrNoun>('noun', { only: ['noun.self', 'noun.it'] }),
      literal(' becomes '),
      becoming(rule, true),
      optional(spanned(sequence(literal(' and gains '), KEYWORD_WORDS)), null),
    )(ctx, pos);
    if (!r.ok) return r;
    const [duration, , subject, , what, gains] = r.value;
    const clauses: IrClause[] = [
      {
        ...becomesClause(rule, subject, what),
        duration,
        ...(gains === null ? {} : { connector: 'and' as const }),
      },
    ];
    if (gains !== null) {
      const words = gains.value[1];
      words.forEach((name, i) => {
        const keyword = { kind: 'keywordName' as const, name, span: gains.span, rule };
        const clause = makeClause(rule, 'grantKeyword', { objects: subject, keyword }, gains.span);
        clauses.push({
          ...clause,
          duration,
          ...(i < words.length - 1 ? { connector: 'and' as const } : {}),
        });
      });
    }
    return { ok: true, value: clauses, pos: r.pos };
  },
});

/**
 * `effect.lead-becomes-target`: "Until end of turn, target artifact or creature becomes an artifact creature with base power and toughness 4/5."
 * (stage P48, D-205, CR 611.2a, 613.1d, 613.4b, 205.1b): the duration first, then what `effect.becomes` reads of a target. "An artifact creature"
 * keeps every type the permanent had (CR 205.1b), so an artifact that is no creature becomes one and a creature that is no artifact becomes both.
 * The same continuous effects as `effect.becomes`, said in the other order of words.
 *
 * D-371 (CR 205.1b, 613.1d, 613.1f, 611.2a): "Until end of turn, target creature you control becomes an Avatar in addition to its other types and gains flying,
 * first strike, lifelink, and hexproof." The creature types it becomes, in addition to the others, and then the keywords it gains: the same target for every part
 * (one noun, one chosen target, CR 115.1), the same duration. Only after creature types said "in addition to its other types": "becomes an artifact creature and
 * gains flying" and a replacing "becomes a Frog and gains flying" stay unread.
 */
export const EFFECT_LEAD_BECOMES_TARGET = defineRule<Clauses>({
  id: 'effect.lead-becomes-target',
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 205.1b (Type Line)',
  ],
  examples: [
    'Until end of turn, target artifact or creature becomes an artifact creature with base power and toughness 4/5',
    'Until end of turn, target creature becomes an artifact creature',
    'Until end of turn, target creature becomes a blue Frog with base power and toughness 1/1',
    'Until end of turn, target creature becomes red',
    'Until end of turn, target creature you control becomes an Avatar in addition to its other types and gains flying, first strike, lifelink, and hexproof',
    'Until end of turn, target creature becomes a Wizard in addition to its other types and gains flying',
    // Katsumasa, the Animator (CR 205.1b, 613.1f): the keywords the artifact creature gains.
    'Until end of turn, target noncreature artifact you control becomes an artifact creature and gains flying',
    'Until end of turn, target artifact becomes an artifact creature and gains flying and haste',
  ],
  rejects: [
    'Until end of turn, target creature you control becomes an Avatar in addition to its other types and gains flying, first strike, lifelink, and hexproof until end of turn',
    'Until end of turn, target creature you control becomes an Avatar and gains flying',
    'Until end of turn, target creature you control becomes an Avatar in addition to its other types and gains',
    'Until end of turn, target creature you control becomes an Avatar in addition to its other types and gains flying and draws a card',
    'Until end of turn, target creature you control becomes an Avatar in addition to its other types and has flying',
    'Until end of turn, target creature you control becomes an artifact creature in addition to its other types and gains flying',
    'Until end of turn, target creature you control becomes red and gains flying',
    'Until end of turn, target artifact or creature becomes an artifact creature with base power and toughness 4/5 until end of turn',
    'Until end of turn target creature becomes an artifact creature',
    'Until your next turn, target creature becomes an artifact creature',
    'Until end of turn, target creature becomes an artifact',
    'Until end of turn, target creatures become artifact creatures',
    'Until end of turn, target creature becomes a copy of target creature',
    'Until end of turn, target creature becomes an artifact creature and gains flying until end of turn',
    'Until end of turn, target creature becomes an artifact creature and gains',
    'Until end of turn, target creature becomes an artifact creature and gains flash',
    'Until end of turn, ~ becomes an artifact creature',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.lead-becomes-target';
    const r = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      literal(' becomes '),
      becoming(rule, true),
    )(ctx, pos);
    if (!r.ok) return r;
    const [duration, , subject, , what] = r.value;
    const becomes = becomesClause(rule, subject, what);
    // D-371: "... in addition to its other types and gains flying, first strike, lifelink, and hexproof": a grant of each keyword to the same subject.
    // Katsumasa, the Animator: the card types "an artifact creature" (without "in addition to its other types") may be followed by the same list of keywords, whatever the base power and toughness.
    const plainArtifactCreature =
      what.types !== null &&
      what.types.additive === true &&
      what.types.subtypes.length === 0 &&
      what.types.cardTypes?.join(' ') === 'artifact creature' &&
      !IN_ADDITION.test(ctx.text.slice(what.span.start, what.span.end));
    const gains =
      what.types !== null &&
      what.types.additive === true &&
      (what.types.subtypes.length > 0 || plainArtifactCreature)
        ? optional(
            spanned(map(sequence(literal(' and gains '), KEYWORD_WORDS), ([, words]) => words)),
            null,
          )(ctx, r.pos)
        : ({ ok: true, value: null, pos: r.pos } as const);
    if (!gains.ok) return gains;
    if (gains.value === null) return { ok: true, value: [{ ...becomes, duration }], pos: r.pos };
    const span = gains.value.span;
    const clauses: IrClause[] = [{ ...becomes, duration, connector: 'and' }];
    gains.value.value.forEach((name, i, all) => {
      const keyword: IrKeywordArg = { kind: 'keywordName', name, span, rule };
      const grant = makeClause(rule, 'grantKeyword', { objects: subject, keyword }, span);
      clauses.push({ ...grant, duration, ...(i < all.length - 1 ? { connector: 'and' } : {}) });
    });
    return { ok: true, value: clauses, pos: gains.pos };
  },
});

/**
 * `effect.have-base-pt`: "have ~'s base power and toughness become 4/2 until end of turn" (stage P48, D-205, CR 613.4b, 611.2a), the words after "you may" of
 * "you may have this creature's base power and toughness become 4/2 until end of turn": the same continuous effect as `effect.base-pt`, said of `~`
 * with "have" (the instruction is optional by its "you may", which the sentence reads). Only `~`: another creature would need its own possessive.
 */
export const EFFECT_HAVE_BASE_PT = defineRule<Clauses>({
  id: 'effect.have-base-pt',
  family: 'effect',
  leading: ['have'],
  cites: [
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    "have ~'s base power and toughness become 4/2 until end of turn",
    'have ~’s base power and toughness become 0/4 until end of turn',
  ],
  rejects: [
    "have ~'s base power and toughness become 4/2",
    "have ~'s base power and toughness become 4/2 until your next turn",
    "have ~'s base power and toughness become +4/+2 until end of turn",
    "have ~'s base power and toughness become X/X until end of turn",
    "have ~'s base power become 4 until end of turn",
    "have target creature's base power and toughness become 4/2 until end of turn",
    'have its base power and toughness become 4/2 until end of turn',
    "have ~'s power and toughness become 4/2 until end of turn",
    'have ~ base power and toughness become 4/2 until end of turn',
    "has ~'s base power and toughness become 4/2 until end of turn",
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.have-base-pt';
    const r = sequence(
      literal('have '),
      // Read here and not as `noun.self`: the rules of the noun family are found by the word they start with, and "~'s" is not "~".
      map(
        spanned(literal('~')),
        ({ span }): IrNoun => ({
          kind: 'noun',
          det: 'self',
          filter: { raw: '~' },
          upTo: false,
          plural: false,
          other: false,
          span,
          rule,
        }),
      ),
      pattern(/['’]s base power and toughness become (\d+)\/(\d+)(?![\p{L}\p{N}/])/iu),
      literal(' '),
      family<IrDuration>('duration'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, subject, pt, , duration] = r.value;
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: Number(pt[1]),
      toughness: Number(pt[2]),
      span: { start: subject.span.end, end: r.pos },
      rule,
    };
    const clause = makeClause(rule, 'setPt', { objects: subject, basePt }, basePt.span);
    return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
  },
});

/**
 * `effect.each-becomes`: "each noncreature artifact you control becomes a 4/4 artifact creature until end of turn" (stage P64, D-217, CR 613.1d, 613.4b,
 * 611.2c: the permanents it affects are those the group names as it resolves). The subject is a group of permanents; what it becomes is what
 * `effect.becomes` reads of one. The numbers are required (a creature needs a power and a toughness). Not read: a creature type, a color, "all" and the plural verb.
 */
export const EFFECT_EACH_BECOMES = defineRule<Clauses>({
  id: 'effect.each-becomes',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 205.1b (Type Line)',
  ],
  examples: [
    'each noncreature artifact you control becomes a 4/4 artifact creature until end of turn',
    'each artifact you control becomes a 3/3 artifact creature until end of turn',
  ],
  rejects: [
    'each artifact you control becomes an artifact creature until end of turn',
    'each noncreature artifact you control becomes a 4/4 artifact creature',
    'each noncreature artifact you control become 4/4 artifact creatures until end of turn',
    'each noncreature artifact you control becomes a 4/4 Golem artifact creature until end of turn',
    'each noncreature artifact you control becomes a 4/4 artifact creature until your next turn',
    'each creature becomes a blue Frog until end of turn',
    'all artifacts you control become 4/4 artifact creatures until end of turn',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.each-becomes';
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.each-permanent'] }),
      literal(' becomes '),
      // Only what a group can become: the artifact creature (with its numbers), not a color or a creature type.
      satisfy(
        becoming(rule, true, true),
        (what) => what.types?.cardTypes !== undefined && what.basePt !== null,
      ),
      literal(' '),
      family<IrDuration>('duration'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, , what, , duration] = r.value;
    return { ok: true, value: [{ ...becomesClause(rule, subject, what), duration }], pos: r.pos };
  },
});

/**
 * `effect.becomes-while-counter`: "for as long as that creature has a shadow counter on it, it's a Wraith in addition to its other types" (Minas Morgul, Dark Fortress; CR 611.2b,
 * 122.1, 205.1b, 205.3d, 613.1d): the creature an earlier instruction of the text named has the creature type besides its types as long as it has a counter of the kind, and not
 * after it loses the last one (the effect ends for good). The engine's additive `setTypes` with `whileHasCounter`. Not read: another subject than "that creature", "a"
 * counter of no kind, a color, "until end of turn", the words without "in addition to its other types".
 */
export const EFFECT_BECOMES_WHILE_COUNTER = defineRule<Clauses>({
  id: 'effect.becomes-while-counter',
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 611.2b (Continuous Effects)',
    'CR 122.1 (Counters)',
    'CR 205.1b (Type Line)',
    'CR 613.1d (Interaction of Continuous Effects)',
  ],
  examples: [
    "for as long as that creature has a shadow counter on it, it's a Wraith in addition to its other types",
    'for as long as that creature has a shadow counter on it, it’s a Wraith in addition to its other types',
  ],
  rejects: [
    "for as long as that creature has a shadow counter on it, it's a Wraith",
    "for as long as that creature has a counter on it, it's a Wraith in addition to its other types",
    "for as long as that creature has a shadow counter on it, it's a blue Wraith in addition to its other types",
    "for as long as that creature has a shadow counter on it, it's a Wraith in addition to its other types until end of turn",
    "for as long as target creature has a shadow counter on it, it's a Wraith in addition to its other types",
    "for as long as that creature has a shadow counter on it, that creature's a Wraith in addition to its other types",
    "for as long as that creature has a shadow counter on it, it's a Wraiths in addition to its other types",
    "as long as that creature has a shadow counter on it, it's a Wraith in addition to its other types",
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.becomes-while-counter';
    const head = sequence(
      literal('for as long as '),
      family<IrNoun>('noun', { only: ['noun.that-object'] }),
      pattern(/ has an? ([a-z]+) counter on it, it['’]s an? /iu),
    )(ctx, pos);
    if (!head.ok) return head;
    const [, subject, counter] = head.value;
    const types = spanned(CREATURE_TYPE_LIST)(ctx, head.pos);
    if (!types.ok) return types;
    const tail = pattern(IN_ADDITION)(ctx, types.pos);
    if (!tail.ok) return tail;
    const span = { start: pos, end: tail.pos };
    const kind = (counter[1] ?? '').toLowerCase();
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: types.value.value,
      additive: true,
      span: types.value.span,
      rule,
    };
    const named: IrNameArg = { kind: 'name', name: kind, span, rule };
    return {
      ok: true,
      value: [
        makeClause(
          rule,
          'becomesWhileCounter',
          { objects: subject, types: typeList, counter: named },
          span,
        ),
      ],
      pos: tail.pos,
    };
  },
});

/**
 * `effect.becomes-land-type-while-counter`: "that land is an Island in addition to its other types for as long as it has a flood counter on it" (Xolatoyac, the Smiling Flood; CR
 * 611.2b, 122.1, 205.1b, 305.6, 613.1d): the land an earlier instruction of the text named has the basic land type besides its types as long as it has a counter of the kind, and not
 * after it loses the last one (the effect ends for good). The same engine node as `effect.becomes-while-counter`, the additive `setTypes` with `whileHasCounter`. Not read: another
 * subject than "that land", a type that is not a basic land type, a counter of no kind, "until end of turn", the words without "in addition to its other types".
 */
export const EFFECT_BECOMES_LAND_TYPE_WHILE_COUNTER = defineRule<Clauses>({
  id: 'effect.becomes-land-type-while-counter',
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 611.2b (Continuous Effects)',
    'CR 122.1 (Counters)',
    'CR 305.6 (Lands)',
    'CR 205.1b (Type Line)',
    'CR 613.1d (Interaction of Continuous Effects)',
  ],
  examples: [
    'that land is an Island in addition to its other types for as long as it has a flood counter on it',
    'that land is a Swamp in addition to its other types for as long as it has a flood counter on it',
    'that land is a Forest in addition to its other types for as long as it has a bog counter on it',
  ],
  rejects: [
    'that land is an Island in addition to its other types',
    'that land is an Island for as long as it has a flood counter on it',
    'that land is an Island in addition to its other types for as long as it has a counter on it',
    'that land is an Island in addition to its other types until end of turn',
    'that land is a Wraith in addition to its other types for as long as it has a flood counter on it',
    'that land is an Islands in addition to its other types for as long as it has a flood counter on it',
    'target land is an Island in addition to its other types for as long as it has a flood counter on it',
    'that creature is an Island in addition to its other types for as long as it has a flood counter on it',
    'that land is a Plains in addition to its other types for as long as that land has a flood counter on it',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.becomes-land-type-while-counter';
    const subject = family<IrNoun>('noun', { only: ['noun.that-object'] })(ctx, pos);
    if (!subject.ok) return subject;
    const is = literal(' is ')(ctx, subject.pos);
    if (!is.ok) return is;
    const land = BASIC_LAND_TYPE_WORD(ctx, is.pos);
    if (!land.ok) return land;
    const tail = pattern(IN_ADDITION)(ctx, land.pos);
    if (!tail.ok) return tail;
    const counter = pattern(/ for as long as it has an? ([a-z]+) counter on it(?![\p{L}\p{N}])/iu)(
      ctx,
      tail.pos,
    );
    if (!counter.ok) return counter;
    // The subject is a land: "that creature is an Island" is not read.
    if (!/^that land$/iu.test(ctx.text.slice(pos, subject.pos))) return fail(ctx, pos);
    const span = { start: pos, end: counter.pos };
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: [land.value],
      additive: true,
      span: { start: is.pos, end: land.pos },
      rule,
    };
    const named: IrNameArg = {
      kind: 'name',
      name: (counter.value[1] ?? '').toLowerCase(),
      span,
      rule,
    };
    return {
      ok: true,
      value: [
        makeClause(
          rule,
          'becomesWhileCounter',
          { objects: subject.value, types: typeList, counter: named },
          span,
        ),
      ],
      pos: counter.pos,
    };
  },
});

/**
 * `effect.group-become-creatures`: "other Clues you control become 6/6 Plant creatures in addition to their other types until end of turn" (issue 128, Tangletrove Kelp; CR 613.1d,
 * 613.4b, 611.2c, 205.3: the permanents are those the group names as it resolves; they keep their types, gain the creature type and the creature subtype, and have the base power
 * and toughness). The numbers and one creature subtype are required. Not read: the singular, "all", a color, no creature subtype, a missing "in addition to their other types", a
 * duration other than the ones of `duration`.
 */
export const EFFECT_GROUP_BECOME_CREATURES = defineRule<Clauses>({
  id: 'effect.group-become-creatures',
  family: 'effect',
  leading: ['other', 'artifacts', 'clues', 'lands', 'permanents', 'noncreature'],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 205.3 (Subtypes)',
  ],
  examples: [
    'other Clues you control become 6/6 Plant creatures in addition to their other types until end of turn',
    'artifacts you control become 4/4 Golem creatures in addition to their other types until end of turn',
  ],
  rejects: [
    'other Clues you control become 6/6 Plant creatures until end of turn',
    'other Clues you control become 6/6 creatures in addition to their other types until end of turn',
    'other Clues you control becomes 6/6 Plant creatures in addition to their other types until end of turn',
    'other Clues you control become 6/6 Plant creatures in addition to their other types',
    'other Clues you control become Plant creatures in addition to their other types until end of turn',
    'target Clue becomes a 6/6 Plant creature in addition to its other types until end of turn',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.group-become-creatures';
    const subject = family<IrNoun>('noun', {
      only: ['noun.other-permanents', 'noun.other-subtype-permanents', 'noun.plain-permanents'],
    })(ctx, pos);
    if (!subject.ok) return subject;
    const what = spanned(
      pattern(new RegExp(` become (\\d+)\\/(\\d+) ([A-Z][a-z]+) creatures${BOUNDARY}`, 'u')),
    )(ctx, subject.pos);
    if (!what.ok) return what;
    const addition = pattern(IN_ADDITION)(ctx, what.pos);
    if (!addition.ok) return addition;
    const space = literal(' ')(ctx, addition.pos);
    if (!space.ok) return space;
    const duration = family<IrDuration>('duration')(ctx, space.pos);
    if (!duration.ok) return duration;
    const [, power, toughness, subtype] = what.value.value;
    const span = what.value.span;
    const becoming: Becoming = {
      colors: null,
      types: {
        kind: 'typeList',
        subtypes: [subtype as string],
        cardTypes: ['creature'],
        additive: true,
        span,
        rule,
      },
      basePt: { kind: 'basePt', power: Number(power), toughness: Number(toughness), span, rule },
      span,
    };
    return {
      ok: true,
      value: [{ ...becomesClause(rule, subject.value, becoming), duration: duration.value }],
      pos: duration.pos,
    };
  },
});

/**
 * `effect.have-becomes`: "have ~ become an artifact creature until end of turn" (The Fantasticar; CR 613.1d, 205.1a, 611.2a, 603.5), the words after "you may" of "you may have ~ become an
 * artifact creature until end of turn": the causative of `effect.becomes`, the controller choosing whether it happens (the sentence reads the "you may"). The same things it can become and
 * the same duration, for `~` or one target. Not read: "becomes" after "have", a missing duration, "it" or a group as the subject, a copy.
 */
export const EFFECT_HAVE_BECOMES = defineRule<Clauses>({
  id: 'effect.have-becomes',
  family: 'effect',
  leading: ['have'],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 205.1a (Type Line)',
    'CR 611.2a (Continuous Effects)',
    'CR 603.5 (Handling Triggered Abilities)',
  ],
  examples: [
    'have ~ become an artifact creature until end of turn',
    'have ~ become a blue Frog until end of turn',
    'have target creature become red until end of turn',
    'have ~ become an artifact creature with base power and toughness 4/4 until end of turn',
  ],
  rejects: [
    'have ~ becomes an artifact creature until end of turn',
    'have ~ become an artifact creature',
    'have ~ become an artifact creature until your next turn',
    'have it become an artifact creature until end of turn',
    'have each creature become an artifact creature until end of turn',
    'have ~ become a copy of target creature until end of turn',
    '~ become an artifact creature until end of turn',
    'have ~ become red and gains haste until end of turn',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.have-becomes';
    const r = sequence(
      literal('have '),
      family<IrNoun>('noun', { only: ['noun.self', 'noun.target-permanent'] }),
      literal(' become '),
      becoming(rule, true),
      literal(' '),
      family<IrDuration>('duration'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, subject, , what, , duration] = r.value;
    // A color alone, a type or a base power and toughness, as `effect.becomes` reads them; a basic land type is its own rule.
    if (setsBasicLandType(what)) return fail(ctx, pos);
    return {
      ok: true,
      value: [{ ...becomesClause(rule, subject, what), duration }],
      pos: r.pos,
    };
  },
});

export const BECOMES_RULES = [
  EFFECT_LOSES_ABILITIES,
  EFFECT_LEAD_LOSES_ABILITIES,
  EFFECT_BECOMES,
  EFFECT_BECOMES_CHOSEN_BASIC_LAND_TYPE,
  EFFECT_EACH_BECOMES,
  EFFECT_GROUP_BECOME_CREATURES,
  EFFECT_BASE_PT,
  EFFECT_LEAD_BECOMES,
  EFFECT_LEAD_BECOMES_TARGET,
  EFFECT_HAVE_BASE_PT,
  EFFECT_HAVE_BECOMES,
  EFFECT_BECOMES_WHILE_COUNTER,
  EFFECT_BECOMES_LAND_TYPE_WHILE_COUNTER,
];
