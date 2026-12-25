/**
 * "You control an Urza's Power-Plant and an Urza's Tower" (the Urza's lands, CR 205.3i, 603.4): a condition that holds when the controller controls a permanent of each land
 * kind named. A land kind is a land type word (CR 205.3i) with the subtype "Urza's" in front of it when the text says it: a permanent matches "an Urza's Tower" when it has both
 * subtypes, so a land that has every land type (Planar Nexus) matches every kind. Read as the `and` of one `control` test for each kind.
 */
import { BASIC_LAND_TYPES } from '@commander-arena/engine';
import { map, pattern, satisfy, separatedBy1, sequence } from '../../combinators';
import type { IrCondition, IrNoun, Span } from '../../ir/types';
import { defineRule, spanned } from '../registry';

/** The land types (CR 205.3i) a land kind may name, besides the basic ones. */
const KIND_WORDS = [
  ...Object.keys(BASIC_LAND_TYPES),
  ...['Cave', 'Desert', 'Gate', 'Lair', 'Locus', 'Mine', 'Power-Plant', 'Sphere', 'Tower', 'Town'],
];

const KIND_PATTERN = `(${KIND_WORDS.join('|')})(?![\\p{L}\\p{N}-])`;

/** " and " only when a land kind follows, so a failed list never reaches past the word "and" (the parser reports where it stopped). */
const AND_BEFORE_KIND = pattern(new RegExp(` and (?=an? (?:Urza['’]s )?${KIND_PATTERN})`, 'u'));

const LAND_KIND = map(
  spanned(
    sequence(pattern(/an? /iu), pattern(/(Urza['’]s )?/u), pattern(new RegExp(KIND_PATTERN, 'u'))),
  ),
  ({ value, span }) => {
    const urzas = value[1][0] !== '';
    const word = value[2][1] ?? '';
    return { span, subtypes: urzas ? ['Urza’s', word] : [word], raw: `${value[1][0]}${word}` };
  },
);

/**
 * `condition.control-land-kinds`: "you control an Urza's Power-Plant and an Urza's Tower", "you control an Island and a Mountain": two or more land kinds joined by "and", each at
 * least one permanent the controller controls. One kind alone is `condition.control-a` or `condition.control-land-type`.
 */
export const CONDITION_CONTROL_LAND_KINDS = defineRule<IrCondition>({
  id: 'condition.control-land-kinds',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 205.3i (Subtypes)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    "you control an Urza's Power-Plant and an Urza's Tower",
    "you control an Urza's Mine and an Urza's Power-Plant",
    'you control an Island and a Mountain',
  ],
  rejects: [
    "you control an Urza's Tower",
    "you control an Urza's Tower and",
    "you control an Urza's Tower or an Urza's Mine",
    'you control an Island',
    'you control a Dragon and an Island',
    "an opponent controls an Urza's Mine and an Urza's Tower",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/you control /u),
      satisfy(separatedBy1(LAND_KIND, AND_BEFORE_KIND), (kinds) => kinds.length >= 2),
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'condition.control-land-kinds';
    const span = { start: pos, end: r.pos };
    const terms: IrCondition[] = r.value[1].map((kind) => ({
      kind: 'condition',
      test: {
        kind: 'control',
        noun: {
          kind: 'noun',
          det: 'a',
          filter: { subtypes: kind.subtypes, raw: kind.raw },
          upTo: false,
          plural: false,
          other: false,
          span: kind.span,
          rule: id,
        },
      },
      span: kind.span,
      rule: id,
    }));
    return {
      ok: true,
      value: { kind: 'condition', test: { kind: 'and', terms }, span, rule: id },
      pos: r.pos,
    };
  },
});

/** One land of a type, as a `control` or `opponentControls` test of the noun read from `kind`. */
function landNoun(id: string, kind: { span: Span; subtypes: string[]; raw: string }): IrNoun {
  return {
    kind: 'noun',
    det: 'a',
    filter: { subtypes: kind.subtypes, raw: kind.raw },
    upTo: false,
    plural: false,
    other: false,
    span: kind.span,
    rule: id,
  };
}

/**
 * `condition.opponent-and-you-control-lands`: "an opponent controls a Plains and you control a Swamp" (Massacre; CR 118.9, 205.3i): some opponent controls a permanent of the first
 * land type and the controller one of the second. Read as the `and` of an `opponentControls` test and a `control` test.
 */
export const CONDITION_OPPONENT_AND_YOU_LANDS = defineRule<IrCondition>({
  id: 'condition.opponent-and-you-control-lands',
  family: 'condition',
  leading: ['an'],
  cites: ['CR 205.3i (Subtypes)', 'CR 109.5 (Objects)', 'CR 102.2 (Players)'],
  examples: [
    'an opponent controls a Plains and you control a Swamp',
    'an opponent controls an Island and you control a Forest',
  ],
  rejects: [
    'an opponent controls a Plains',
    'an opponent controls a Plains and you control a creature',
    'an opponent controls a creature and you control a Swamp',
    'an opponent controls two Plains and you control a Swamp',
    'each opponent controls a Plains and you control a Swamp',
    'an opponent controls a Plains or you control a Swamp',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/an opponent controls /u),
      LAND_KIND,
      pattern(/ and you control /u),
      LAND_KIND,
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'condition.opponent-and-you-control-lands';
    const [, theirs, , mine] = r.value;
    const span = { start: pos, end: r.pos };
    const terms: IrCondition[] = [
      {
        kind: 'condition',
        test: {
          kind: 'opponentControls',
          noun: landNoun(id, theirs),
          atLeast: { kind: 'number', value: 1, span: theirs.span },
        },
        span: theirs.span,
        rule: id,
      },
      {
        kind: 'condition',
        test: { kind: 'control', noun: landNoun(id, mine) },
        span: mine.span,
        rule: id,
      },
    ];
    return {
      ok: true,
      value: { kind: 'condition', test: { kind: 'and', terms }, span, rule: id },
      pos: r.pos,
    };
  },
});

export const LAND_KIND_CONDITION_RULES = [
  CONDITION_CONTROL_LAND_KINDS,
  CONDITION_OPPONENT_AND_YOU_LANDS,
];
