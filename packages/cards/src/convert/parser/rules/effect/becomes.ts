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
  IrArg,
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
import { GAIN_SUBJECTS, SINGLE_SUBJECTS } from './pump';

/**
 * A duration as these rules read it: the duration family ("until end of turn") and "until your next turn" (CR 500.1, 611.2a), which the family does not hold. A change with no
 * duration at all lasts for good (CR 611.2a); each rule reads that only where the sentence ends.
 */
export const changeDuration = (rule: string): Parser<IrDuration> =>
  choice(
    family<IrDuration>('duration'),
    map(
      spanned(pattern(/until your next turn(?![\p{L}\p{N}])/iu)),
      ({ span }): IrDuration => ({
        kind: 'duration',
        scope: 'untilYourNextTurn',
        span,
        rule,
      }),
    ),
  );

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

export interface Becoming {
  readonly colors: IrColorSpec | null;
  readonly types: IrTypeList | null;
  readonly basePt: IrBasePt | null;
  readonly span: Span;
}

/**
 * The words after the article of "a [N/N] [color] [creature types] [artifact] [creature] [with base power and toughness N/N] [in addition to its other types]" (CR 205.1a,
 * 205.1b, 205.3d, 613.1d, 613.4b): every part is optional, within what makes sense. Without creature types it needs the numbers and "creature"; numbers and "artifact" need
 * "creature". "A Golem artifact creature" keeps the card types and replaces the creature types (CR 205.1b).
 */
function typedBecoming(rule: string, withCardTypes: boolean): Parser<Becoming> {
  const word = (re: string) => pattern(new RegExp(`${re}${BOUNDARY}`, 'iu'));
  const parts = sequence(
    pattern(/an? /i),
    optional(pattern(/(\d+)\/(\d+) /u), null),
    optional(spanned(sequence(COLOR, literal(' '))), null),
    optional(spanned(CREATURE_TYPE_LIST), null),
  );
  return (ctx, pos) => {
    const head = parts(ctx, pos);
    if (!head.ok) return head;
    const [, stats, color, types] = head.value;
    let at = head.pos;
    const read = (re: string): boolean => {
      const r = word(re)(ctx, at);
      if (r.ok) at = r.pos;
      return r.ok;
    };
    // After creature types the next word has a space before it; after the article, the numbers or a color it has not.
    const gap = types === null ? '' : ' ';
    const artifact = read(`${gap}artifact`);
    const creature = read(`${gap === '' && !artifact ? '' : ' '}creature`);
    const withPt = map(sequence(literal(' with '), BASE_PT(rule)), ([, pt]) => pt)(ctx, at);
    if (withPt.ok) at = withPt.pos;
    let additive = false;
    if (withCardTypes) {
      const addition = pattern(IN_ADDITION)(ctx, at);
      additive = addition.ok;
      if (addition.ok) at = addition.pos;
    }
    if (types === null && (stats === null || !creature)) return fail(ctx, pos);
    if ((stats !== null || artifact) && !creature) return fail(ctx, pos);
    if (stats !== null && withPt.ok) return fail(ctx, pos);
    const span = { start: pos, end: at };
    const basePt: IrBasePt | null =
      stats !== null
        ? {
            kind: 'basePt',
            power: Number(stats[1]),
            toughness: Number(stats[2]),
            span,
            rule,
          }
        : withPt.ok
          ? withPt.value
          : null;
    const cardTypes = artifact ? ['artifact', 'creature'] : creature ? ['creature'] : undefined;
    return {
      ok: true,
      value: {
        colors:
          color === null
            ? null
            : { kind: 'colorSpec', colors: color.value[0], span: color.span, rule },
        types:
          types === null && cardTypes === undefined
            ? null
            : {
                kind: 'typeList',
                subtypes: types?.value ?? [],
                ...(cardTypes === undefined ? {} : { cardTypes }),
                ...(additive || artifact ? { additive: true as const } : {}),
                ...(artifact && !additive && types !== null
                  ? { replacesCreatureTypes: true as const }
                  : {}),
                span: types?.span ?? span,
                rule,
              },
        basePt,
        span,
      },
      pos: at,
    };
  };
}

/**
 * What an object becomes: "a blue Frog", "a Frog with base power and toughness 1/1", "a 3/3 green Elemental creature", or a color alone ("blue", "colorless"). The article
 * is "a" or "an" before a type; a color alone has none.
 */
export function becoming(rule: string, withCardTypes = false): Parser<Becoming> {
  const colorSpec = (span: Span, colors: readonly string[]): IrColorSpec => ({
    kind: 'colorSpec',
    colors,
    span,
    rule,
  });
  const typed = typedBecoming(rule, withCardTypes);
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
  return withCardTypes ? choice(cardTypes, basicLand, typed, colorOnly) : choice(typed, colorOnly);
}

export function becomesClause(
  rule: string,
  subject: IrNoun,
  what: Becoming,
  lasting = false,
): IrClause {
  const args: Record<string, IrArg> = { objects: subject };
  // No duration said (CR 611.2a): for good, which the lowering reads here and never guesses.
  if (lasting) args.lasting = { kind: 'flag', value: true, span: what.span, rule };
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
    'target creature loses flying until end of turn',
    'target creature lose all abilities until end of turn',
    'target creatures lose all abilities until end of turn',
    'target creature loses all abilities and has base power and toughness +1/+1 until end of turn',
    'target creature loses all abilities and has base power 0 until end of turn',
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
    const tail = sequence(literal(' '), changeDuration(rule))(ctx, also.pos);
    // CR 611.2a (Oko, Thief of Crowns): with no duration the change lasts for good; only where the sentence ends, so no other words are left out.
    if (!tail.ok && endsSentence(ctx, also.pos)) {
      const flag = { kind: 'flag' as const, value: true, span: loses.span, rule };
      const lose = makeClause(
        rule,
        'loseAllAbilities',
        { objects: subject, lasting: flag },
        loses.span,
      );
      return {
        ok: true,
        value:
          also.value === null
            ? [lose]
            : [{ ...lose, connector: 'and' }, becomesClause(rule, subject, also.value, true)],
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
      changeDuration(rule),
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
      changeDuration(rule),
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
  leading: ['~', 'target', 'it', 'that', 'another', 'up'],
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
    'target land becomes a swamp until end of turn',
    'target land becomes a Swamp and gains haste until end of turn',
    'target land becomes a Swamp Forest until end of turn',
    'target land becomes an Swamp until end of turn',
    'target land becomes a Swamp in addition to its other land types until end of turn',
    'target artifact becomes a Swamp until end of turn',
    'target creature becomes red and gains haste',
    'target creature becomes red and gains until end of turn',
    'target creature becomes red and gains flash until end of turn',
    'target creature becomes red and has haste until end of turn',
    'target creature becomes a Frog and gains haste until end of turn',
    'target creature becomes an artifact creature and gains haste until end of turn',
    'target creature becomes red and gains haste until end of turn and draw a card',
    'target creature becomes red and gain haste until end of turn',
    'target creature becomes an artifact creature with base power and toughness +4/+5 until end of turn',
    'target creature becomes an artifact creature with base power 4 until end of turn',
    'target artifact becomes an artifact creature with power equal to its mana value until end of turn',
    'target artifact becomes an artifact creature with power and toughness each equal to the number of cards in your hand until end of turn',
    'target creature becomes an artifact in addition to its other types with base power and toughness 4/5 until end of turn',
    'target creature becomes an artifact until end of turn',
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
      family<IrNoun>('noun', {
        only: [
          ...SINGLE_SUBJECTS,
          'noun.that-object',
          'noun.target-permanent-that-isnt-subtype',
          'noun.target-spell-or-permanent',
        ],
      }),
      literal(' becomes '),
      becoming(rule, true),
      // D-454 (Crimson Wisps, CR 613.1e, 613.1f): "becomes red and gains haste until end of turn": the keywords the same object gains for the same duration.
      optional(
        spanned(map(sequence(literal(' and gains '), KEYWORD_WORDS), ([, words]) => words)),
        null,
      ),
      // "target creature becomes a green Elk creature with base power and toughness 3/3" (CR 611.2a): no duration, so for good; only when the card type is said.
      optional(
        map(sequence(literal(' '), changeDuration(rule)), ([, d]) => d),
        null,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    // Hidden Gibbons (CR 205.1a, 611.2a): "it becomes a 4/4 Ape creature" with no duration is `effect.becomes-creature-permanently`'s, with the base power and toughness before the creature type.
    if (/^it becomes an? \d+\/\d+ /iu.test(ctx.text.slice(pos))) return fail(ctx, pos);
    const [subject, , said, gains, duration] = r.value;
    // CR 611.2a: no duration, so for good; only where the sentence ends and no keywords go with it.
    const forGood = duration === null && gains === null && endsSentence(ctx, r.pos);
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
    const becomes = becomesClause(rule, subject, what, forGood);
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
 * `effect.becomes-chosen-creature-type`: "~ becomes the creature type of your choice until end of turn." (Mistform Stalker, Mistform Mask, Trickery Charm; CR 205.3m, 205.3d, 608.2d,
 * 611.2a): the controller chooses a creature type as the effect resolves, and the creature is that type in place of its creature types. One creature: `~`, "it", the creature an Aura
 * is attached to or a target creature; the duration is the turn's end. Not read: another subject, "a creature type" with an article, "in addition to its other types", another duration
 * or none, a choice that is not the controller's.
 */
export const EFFECT_BECOMES_CHOSEN_CREATURE_TYPE = defineRule<Clauses>({
  id: 'effect.becomes-chosen-creature-type',
  family: 'effect',
  leading: ['~', 'target', 'it', 'enchanted'],
  cites: [
    'CR 205.3m (Subtypes)',
    'CR 205.3d (Subtypes)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    '~ becomes the creature type of your choice until end of turn',
    'it becomes the creature type of your choice until end of turn',
    'enchanted creature becomes the creature type of your choice until end of turn',
    'target creature becomes the creature type of your choice until end of turn',
  ],
  rejects: [
    '~ becomes the creature type of your choice',
    '~ becomes the creature type of your choice until your next turn',
    '~ becomes a creature type of your choice until end of turn',
    '~ becomes the creature type of an opponent\u2019s choice until end of turn',
    '~ becomes the creature type of your choice in addition to its other types until end of turn',
    'target land becomes the creature type of your choice until end of turn',
    'target creatures become the creature type of your choice until end of turn',
    '~ becomes the basic land type of your choice until end of turn',
    '~ becomes the color of your choice until end of turn',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.becomes-chosen-creature-type';
    const r = sequence(
      family<IrNoun>('noun', { only: GAIN_SUBJECTS }),
      spanned(literal(' becomes the creature type of your choice')),
      literal(' '),
      family<IrDuration>('duration'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, becomes, , duration] = r.value;
    // A target must be a creature (CR 205.3m: only a creature has creature types to replace).
    if (subject.det === 'target') {
      const types = subject.filter.types;
      if (subject.plural || types?.length !== 1 || types[0] !== 'creature') return fail(ctx, pos);
    }
    const clause = makeClause(
      rule,
      'becomesChosenCreatureType',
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
    'target creature has base power and toughness +4/+4 until end of turn',
    'target creature has base power and toughness X/X until end of turn',
    'target creature has base power 4 until end of turn',
    'target creature have base power and toughness 4/4 until end of turn',
    'target creatures have base power and toughness 4/4 until end of turn',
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
      changeDuration(rule),
    )(ctx, pos);
    if (r.ok) {
      const [subject, , basePt, , duration] = r.value;
      const clause = makeClause(rule, 'setPt', { objects: subject, basePt }, basePt.span);
      return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
    }
    // Ahoy Mateys deck, Admiral Brass (CR 611.2a, 613.4b): "It has base power and toughness 4/4." with no duration, said of the card the sentence before put onto the
    // battlefield: the effect lasts as long as that permanent does. Only "it", so a target named with no duration stays unread.
    const open = sequence(
      family<IrNoun>('noun', { only: SINGLE_SUBJECTS }),
      literal(' has '),
      BASE_PT(rule),
    )(ctx, pos);
    if (!open.ok || !endsSentence(ctx, open.pos)) return r;
    const [subject, , basePt] = open.value;
    const lasting = { kind: 'flag' as const, value: true, span: basePt.span, rule };
    const clause = makeClause(rule, 'setPt', { objects: subject, basePt, lasting }, basePt.span);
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
    'Until end of turn, ~ becomes a Dragons',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.lead-becomes';
    const r = sequence(
      changeDuration(rule),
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
      changeDuration(rule),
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
      changeDuration(rule),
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
    'each noncreature artifact you control becomes a 4/4 artifact creature',
    'each noncreature artifact you control become 4/4 artifact creatures until end of turn',
    'all artifacts you control become 4/4 artifact creatures until end of turn',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.each-becomes';
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.each-permanent'] }),
      literal(' becomes '),
      becoming(rule, true),
      literal(' '),
      changeDuration(rule),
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

/** What a group becomes, in the plural: a color, or "[N/N] [color] [creature type] [artifact] creatures [in addition to their other types]". */
function groupBecoming(rule: string): Parser<Becoming> {
  const color = map(spanned(COLOR), ({ value, span }): Becoming => {
    const colors: IrColorSpec = { kind: 'colorSpec', colors: value, span, rule };
    return { colors, types: null, basePt: null, span };
  });
  const creatures = map(
    spanned(
      sequence(
        pattern(
          new RegExp(
            `(?:(\\d+)\\/(\\d+) )?(?:(white|blue|black|red|green|colorless) )?(?:([A-Z][a-z]+) )?(artifact )?creatures(?: with base power and toughness (\\d+)\\/(\\d+))?${BOUNDARY}`,
            'u',
          ),
        ),
        optional(
          map(spanned(pattern(IN_ADDITION)), () => true as const),
          null,
        ),
      ),
    ),
    ({ value: [words, addition], span }): Becoming => {
      // Tezzeret the Seeker (CR 613.4b): "artifact creatures with base power and toughness 5/5".
      const [, before, beforeToughness, colorWord, subtype, artifact, after, afterToughness] =
        words;
      const power = before ?? after;
      const toughness = beforeToughness ?? afterToughness;
      const additive = addition !== null || artifact !== undefined;
      return {
        colors:
          colorWord === undefined
            ? null
            : {
                kind: 'colorSpec',
                colors: colorWord === 'colorless' ? [] : [colorWord],
                span,
                rule,
              },
        types: {
          kind: 'typeList',
          subtypes: subtype === undefined ? [] : [subtype],
          cardTypes: artifact === undefined ? ['creature'] : ['artifact', 'creature'],
          ...(additive ? { additive: true as const } : {}),
          ...(artifact !== undefined && addition === null && subtype !== undefined
            ? { replacesCreatureTypes: true as const }
            : {}),
          span,
          rule,
        },
        basePt:
          power === undefined
            ? null
            : { kind: 'basePt', power: Number(power), toughness: Number(toughness), span, rule },
        span,
      };
    },
  );
  // Numbers and "creatures" alone, or a creature type: "become creatures" with neither says no power and toughness and is not read.
  return choice(
    satisfy(
      creatures,
      (what) =>
        what.basePt !== null ||
        (what.types?.cardTypes?.includes('artifact') === true && what.types.subtypes.length === 0),
    ),
    color,
  );
}

/**
 * `effect.group-become-creatures`: "other Clues you control become 6/6 Plant creatures in addition to their other types until end of turn" (issue 128, Tangletrove Kelp),
 * "creatures you control become blue until end of turn", "until end of turn, creatures you control become artifact creatures" (CR 613.1d, 613.1e, 613.4b, 611.2a, 611.2c: the
 * permanents are those the group names as it resolves). The duration is required, after the words or before them. Not read: the singular (`effect.each-becomes`), creatures
 * with no power and toughness that are not "artifact creatures", no duration.
 */
export const EFFECT_GROUP_BECOME_CREATURES = defineRule<Clauses>({
  id: 'effect.group-become-creatures',
  family: 'effect',
  leading: [],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 205.1b (Type Line)',
  ],
  examples: [
    'other Clues you control become 6/6 Plant creatures in addition to their other types until end of turn',
    'artifacts you control become 4/4 Golem creatures in addition to their other types until end of turn',
    'creatures you control become blue until end of turn',
    'artifacts you control become artifact creatures until your next turn',
    'Artifacts you control become artifact creatures with base power and toughness 5/5 until end of turn',
    'until end of turn, creatures you control become black',
  ],
  rejects: [
    'other Clues you control become 6/6 Plant creatures in addition to their other types',
    'other Clues you control becomes 6/6 Plant creatures in addition to their other types until end of turn',
    'other Clues you control become Plant creatures in addition to their other types until end of turn',
    'creatures you control become blue',
    'target Clue becomes a 6/6 Plant creature in addition to its other types until end of turn',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.group-become-creatures';
    // The rule has no leading word, so it first looks for its verb: other texts keep their own diagnostics.
    if (!/^[^.\n]*\bbecome\b/iu.test(ctx.text.slice(pos))) return fail(ctx, pos);
    const lead = optional(
      map(sequence(changeDuration(rule), literal(', ')), ([d]) => d),
      null,
    )(ctx, pos);
    if (!lead.ok) return lead;
    const subject = family<IrNoun>('noun', {
      only: [
        'noun.other-permanents',
        'noun.other-subtype-permanents',
        'noun.plain-permanents',
        'noun.all-permanents',
        'noun.group-of-target-player',
      ],
    })(ctx, lead.pos);
    if (!subject.ok) return subject;
    const what = map(sequence(literal(' become '), groupBecoming(rule)), ([, w]) => w)(
      ctx,
      subject.pos,
    );
    if (!what.ok) return what;
    let duration = lead.value;
    let end = what.pos;
    if (duration === null) {
      const trailing = sequence(literal(' '), changeDuration(rule))(ctx, what.pos);
      if (!trailing.ok) return trailing;
      duration = trailing.value[1];
      end = trailing.pos;
    }
    return {
      ok: true,
      value: [{ ...becomesClause(rule, subject.value, what.value), duration }],
      pos: end,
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
      changeDuration(rule),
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
  EFFECT_BECOMES_CHOSEN_CREATURE_TYPE,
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
