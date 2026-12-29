/**
 * "~ gets +1/+1 until end of turn", "target creature gets -2/-2 until end of turn", "creatures you
 * control get +1/+1 until end of turn" (CR 611.2a continuous effects of a resolving spell or
 * ability, CR 613.4c layer 7c). A change of power and toughness with no stated duration would last
 * for ever (CR 611.2a), which is a different effect, so the duration is part of the phrase and its
 * absence is not read.
 */
import {
  choice,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  quiet,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrAmount, IrArg, IrDuration, IrNoun, IrPtChange, IrPtTerm } from '../../ir/types';
import { FOR_EACH_AMOUNTS } from '../amount/kicked';
import { FOR_EACH_TAIL } from '../amount/scaled';
import { TYPE_LEADING_WORDS } from '../noun/creature-types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';

/** One half of "+1/+1": a signed number, or X with its sign (stage P20: "+X/+0", "-X/-X"). */
function ptTerm(sign: string | undefined, word: string | undefined, twice: boolean): IrPtTerm {
  // Nuclear Fallout (CR 107.3a): "twice -X/-X" is -2X/-2X, so the X of the term is counted twice.
  if (word === 'X')
    return { kind: 'x', sign: sign === '-' ? -1 : 1, ...(twice ? { factor: 2 } : {}) };
  // `+ 0` turns "-0" into 0.
  return (sign === '-' ? -Number(word) : Number(word)) * (twice ? 2 : 1) + 0;
}

/**
 * "+1/+1", "-2/-2", "+3/-1", "+X/+0", "-X/-X" as a power and toughness change, stamped with the rule
 * that read it. X is the number announced for the spell or activated ability (CR 107.3a); the lowering
 * checks that the text may have one.
 */
export function ptChange(rule: string): Parser<IrPtChange> {
  return map(
    spanned(pattern(/(twice )?([+-])(\d+|X)\/([+-])(\d+|X)(?![\p{L}\p{N}/])/u)),
    ({ value, span }): IrPtChange => ({
      kind: 'ptChange',
      power: ptTerm(value[2], value[3], value[1] !== undefined),
      toughness: ptTerm(value[4], value[5], value[1] !== undefined),
      span,
      rule,
    }),
  );
}

const PT_CHANGE = ptChange('effect.pump');

/** What a single pump or gain can be said of: the source, a target, or "it" (CR 109.1). */
export const SINGLE_SUBJECTS: readonly string[] = [
  'noun.self',
  'noun.target-commander',
  'noun.target-permanent',
  'noun.it',
];

/**
 * The subjects of a pump or a gain that one permanent is named by: those of `SINGLE_SUBJECTS` and, since stage P35 (D-176, CR 303.4b, 301.5a),
 * the permanent an Aura or an Equipment is attached to ("When ~ enters, enchanted creature gains trample until end of turn"), which the
 * lowering reads as the engine's `attached` on a face of that kind, and "that creature".
 */
export const GAIN_SUBJECTS: readonly string[] = [
  ...SINGLE_SUBJECTS,
  'noun.attached-permanent',
  // "That creature also gains trample until end of turn" (stage P35): the object an earlier sentence or line named.
  'noun.that-object',
  // Stage P49 (D-206): "That token gains haste until end of turn".
  'noun.that-token',
  // Aradesh, the Founder: "The creature that attacked gains double strike until end of turn", the creature the attack trigger is about.
  'noun.the-creature-that-attacked',
  // Hercules (CR 109.1): "He gains indestructible until end of turn" after an instruction that named the creature.
  'noun.he',
  // Kitt Kanto, Mayhem Diva (issue 147): "target creature that player controls gets +2/+2 and gains trample until end of turn", the player the trigger is about.
  'noun.target-permanent-of-that-player',
];

/**
 * The change, its duration and, since stage P28 (D-131), the count it is for: "-1/-1 until end of turn for each Swamp
 * you control" (CR 611.2c: counted once, as the effect resolves, and it stays).
 */
export const PUMP_TAIL = satisfy(
  sequence(PT_CHANGE, literal(' '), family<IrDuration>('duration'), optional(FOR_EACH_TAIL, null)),
  // An X as the step of a count would multiply two numbers nobody has chosen together.
  ([pt, , , count]) =>
    count === null || (typeof pt.power === 'number' && typeof pt.toughness === 'number'),
);

/** "until your next turn" (CR 500.1, 611.2a): the duration family reads only "until end of turn"; a single pump reads this one itself, and the other pump rules keep their tail. */
const UNTIL_YOUR_NEXT_TURN = map(
  spanned(pattern(/until your next turn(?![\p{L}\p{N}])/u)),
  ({ span }): IrDuration => ({
    kind: 'duration',
    scope: 'untilYourNextTurn',
    span,
    rule: 'effect.pump',
  }),
);

/** `PUMP_TAIL` with the duration "until your next turn" too: the pump of one object (Jace, Telepath Unbound: "Up to one target creature gets -2/-0 until your next turn"). */
export const SINGLE_PUMP_TAIL = satisfy(
  sequence(
    PT_CHANGE,
    literal(' '),
    choice(family<IrDuration>('duration'), UNTIL_YOUR_NEXT_TURN),
    optional(FOR_EACH_TAIL, null),
  ),
  ([pt, , , count]) =>
    count === null || (typeof pt.power === 'number' && typeof pt.toughness === 'number'),
);

/** The arguments of a pump: the objects, the change and the count when the text has one. */
export function pumpArgs(
  objects: IrNoun,
  pt: IrPtChange,
  count: IrAmount | null,
): Record<string, IrArg> {
  return count === null ? { objects, pt } : { objects, pt, count };
}

/** `effect.pump`: one object ("~", "target creature") gets a change of power and toughness. */
export const EFFECT_PUMP = defineRule<Clauses>({
  id: 'effect.pump',
  family: 'effect',
  leading: ['~', 'target', 'another', 'it', 'he', 'she', 'enchanted', 'equipped', 'that', 'up'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    '~ gets +1/+1 until end of turn',
    'another target creature gets +2/+0 until end of turn',
    '~ gets +1/+0 until end of turn',
    '~ gets +1/-1 until end of turn',
    '~ gets +X/+0 until end of turn',
    'target creature gets +X/+X until end of turn',
    'target creature gets -X/-X until end of turn',
    'target creature gets +3/+3 until end of turn',
    'target creature you control gets +2/+2 until end of turn',
    'target creature gets -2/-2 until end of turn',
    // Skemfar Elderhall (CR 115.1, 601.2c): none or one target, the change applied to it as the effect resolves.
    "up to one target creature you don't control gets -2/-2 until end of turn",
    'it gets +1/+0 until end of turn',
    // Killmonger (CR 109.1): a creature the text names by a person's pronoun.
    'he gets +1/+0 until end of turn for each creature you control',
    'enchanted creature gets +2/+2 until end of turn',
    '~ gets +1/+1 until end of turn for each creature you control',
    'target creature gets -2/-2 until end of turn for each Swamp you control',
    'it also gets +1/+0 until end of turn',
    'that creature also gets +2/+2 until end of turn',
    // Jace, Telepath Unbound (CR 500.1, 611.2a): ends as the controller's next turn begins.
    'up to one target creature gets -2/-0 until your next turn',
    'target creature gets +2/+2 until your next turn',
  ],
  rejects: [
    '~ gets +X/+X until end of turn for each creature you control',
    '~ gets +1/+1 until end of turn for each creature',
    '~ gets +1/+1',
    '~ gets +1/+1 until your next turns',
    '~ gets +1/+1 until their next turn',
    '~ gets +Y/+Y until end of turn',
    '~ gets +X/Y until end of turn',
    '~ gets +x/+x until end of turn',
    '~ gets X/X until end of turn',
    '~ gets +1/+1 and gains flying until end of turn',
    'its gets +1/+1 until end of turn',
    'it also get +1/+0 until end of turn',
    'it gets also +1/+0 until end of turn',
    'it also gets +1/+0',
    'target creatures get +1/+1 until end of turn',
    'up to two target creatures gets +1/+1 until end of turn',
    'up to one target creature gets +1/+1',
    'target creature gets 1/1 until end of turn',
    '~ gets +1/+1 until end of turn and draw a card',
    'creatures you control get +1/+1 until end of turn',
  ],
  parse: single(
    'effect.pump',
    // D-456 (Might of the Meek): "It also gets +1/+0 until end of turn if you control a Mouse": "also" says only that it is in addition to what the sentence before gave the same
    // creature (as `effect.gain-keyword` reads it, D-176); the "if" is the clause's condition, read by the sentence rule.
    sequence(
      // "up to one target creature gets ..." is one object; a plural "up to" target is `effect.pump-targets`.
      satisfy(family<IrNoun>('noun', { only: GAIN_SUBJECTS }), (subject) => !subject.plural),
      pattern(/ (?:also )?gets /),
      SINGLE_PUMP_TAIL,
    ),
    ([objects, , [pt, , duration, count]]) => ({
      verb: 'modifyPt',
      args: pumpArgs(objects, pt, count),
      duration,
    }),
  ),
});

/**
 * `effect.pump-become-color`: "~ gets +1/+1 and becomes the color of your choice until end of turn", "target creature becomes the color of your choice until end of turn" (CR 105.1,
 * 105.3, 608.2d, 613.1e): one object, an optional change of power and toughness and the color chosen as the effect resolves. Not read: another duration, a plural subject, a color named.
 */
export const EFFECT_PUMP_BECOME_COLOR = defineRule<Clauses>({
  id: 'effect.pump-become-color',
  family: 'effect',
  leading: ['~', 'target', 'it', 'enchanted', 'equipped', 'that'],
  cites: [
    'CR 105.1 (Colors)',
    'CR 105.3 (Colors)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    '~ gets +1/+1 and becomes the color of your choice until end of turn',
    '~ becomes the color of your choice until end of turn',
    'target creature becomes the color of your choice until end of turn',
  ],
  rejects: [
    '~ becomes the color of your choice',
    '~ becomes the colors of your choice until end of turn',
    'target creatures become the color of your choice until end of turn',
    '~ gets +1/+1 and becomes red until end of turn',
    '~ gets +1/+1 and becomes the color of your choice until your next turn',
  ],
  parse: map(
    sequence(
      satisfy(family<IrNoun>('noun', { only: GAIN_SUBJECTS }), (subject) => !subject.plural),
      choice<IrPtChange | null>(
        map(
          sequence(
            pattern(/ gets /),
            ptChange('effect.pump-become-color'),
            literal(' and becomes '),
          ),
          ([, pt]) => pt,
        ),
        map(pattern(/ becomes /), () => null),
      ),
      spanned(literal('the color of your choice ')),
      satisfy(family<IrDuration>('duration'), (d) => d.scope === 'untilEndOfTurn'),
    ),
    ([objects, pt, words, duration]): Clauses => {
      const color = makeClause(
        'effect.pump-become-color',
        'becomeChosenColor',
        { objects },
        words.span,
      );
      if (pt === null) return [{ ...color, duration }];
      const pump = makeClause(
        'effect.pump-become-color',
        'modifyPt',
        pumpArgs(objects, pt, null),
        pt.span,
      );
      return [
        { ...pump, duration, connector: 'and' },
        { ...color, duration },
      ];
    },
  ),
});

/**
 * The words a plural noun phrase can start with ("creatures", "nonland", "artifact creatures"). Since stage P29 also
 * the first word of any creature type of the table, singular or plural ("Dragons you control", "Zombie creatures"),
 * and the new modifiers ("nontoken", "colorless", "non-Zombie").
 */
export const PLURAL_STARTS = [
  ...TYPE_LEADING_WORDS,
  ...TYPE_LEADING_WORDS.map((word) => `non-${word}`),
  'nontoken',
  'colorless',
  // CR 508.1k, 509.1g: "attacking creatures with flying get +1/+1", "blocking creatures with flying get +0/+2".
  'attacking',
  'blocking',
  ...['creatures', 'artifacts', 'enchantments', 'lands', 'planeswalkers', 'battles', 'permanents'],
  ...['artifact', 'enchantment', 'land', 'planeswalker', 'battle', 'creature'],
  ...['legendary', 'basic', 'snow', 'tapped', 'untapped'],
  ...['white', 'blue', 'black', 'red', 'green'],
  ...['nonland', 'noncreature', 'nonartifact', 'nonenchantment', 'nonplaneswalker'],
];

/**
 * `effect.pump-all`: "creatures you control get +1/+1 until end of turn": every permanent that
 * matches as the effect resolves gets the change; which ones is fixed then (CR 611.2c).
 */
export const EFFECT_PUMP_ALL = defineRule<Clauses>({
  id: 'effect.pump-all',
  family: 'effect',
  leading: ['~', 'other', ...PLURAL_STARTS],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    'creatures you control get +1/+1 until end of turn',
    // Namor (CR 508.6, 611.2c): the other attackers of the player the trigger is about.
    'other creatures you control attacking that player get +2/+0 until end of turn',
    // Issue 128 (Alandra, Sky Dreamer): the permanent itself and a group, each of them.
    '~ and Drakes you control each get +1/+1 until end of turn',
    'creatures you control get +2/+0 until end of turn',
    'creatures your opponents control get -1/-1 until end of turn',
    'nonland permanents you control get +1/+1 until end of turn',
    'creatures you control get +1/+1 until end of turn for each artifact you control',
    // Stage P65 (D-218): the attackers of your opponents.
    'creatures attacking your opponents and/or planeswalkers they control get +2/+0 until end of turn',
    // Issue 160 (D-627, CR 115.1, 611.2c): the creatures of a player the text targets.
    'creatures target player controls get +2/+2 until end of turn',
    // Issue 77 (Kor, Cause of Vengeance, CR 205.3m): two creature types said in the plural.
    'Klingons and Warriors you control get +2/+2 until end of turn',
  ],
  rejects: [
    'Klingons and Warriors you control get +2/+2',
    'creatures you control gets +1/+1 until end of turn',
    'creatures you control get +1/+1',
    'other creatures you control get +1/+1 until end of turn',
    'creatures you control get +1/+1 and gain trample until end of turn',
    'target creatures get +1/+1 until end of turn',
  ],
  parse: single(
    'effect.pump-all',
    sequence(
      family<IrNoun>('noun', {
        only: [
          'noun.plain-permanents',
          'noun.attacking-opponents',
          // Issue 160 (D-627): "creatures target player controls get +2/+2 until end of turn".
          'noun.group-of-target-player',
          // Issue 128 (Alandra, Sky Dreamer): "~ and Drakes you control each get +X/+X until end of turn".
          'noun.self-and-group',
          // Issue 77 (Kor, Cause of Vengeance, CR 205.3m): "Klingons and Warriors you control get +2/+2 until end of turn".
          'noun.subtype-pair',
          // Namor: "other creatures you control attacking that player get +2/+0 until end of turn".
          'noun.other-creatures-you-control-attacking-that-player',
        ],
      }),
      choice(literal(' each get '), literal(' get ')),
      PUMP_TAIL,
    ),
    ([objects, , [pt, , duration, count]]) => ({
      verb: 'modifyPt',
      args: pumpArgs(objects, pt, count),
      duration,
    }),
  ),
});

/**
 * `effect.for-each-pump-all`: "for each card discarded this way, creatures you control get +1/+0 until end of turn" (Pyretic Charge, CR 608.2c, 611.2c): the instruction of
 * `effect.pump-all` with the count said first. The count is taken as the effect resolves and multiplies the change, exactly as "... until end of turn for each card discarded this way".
 * A change with an X is not read (it would multiply two numbers nobody chose together), and neither is a comma-less count.
 */
export const EFFECT_FOR_EACH_PUMP_ALL = defineRule<Clauses>({
  id: 'effect.for-each-pump-all',
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    'for each card discarded this way, creatures you control get +1/+0 until end of turn',
    'for each creature you control, creatures you control get +1/+1 until end of turn',
  ],
  rejects: [
    'for each card discarded this way creatures you control get +1/+0 until end of turn',
    'for each card discarded this way, creatures you control get +X/+0 until end of turn',
    'for each card discarded this way, creatures you control get +1/+0',
    'for each card discarded this way, target creature gets +1/+0 until end of turn',
    'for each card discarded this way, other creatures you control get +1/+0 until end of turn',
    'for each card discarded this way',
  ],
  parse: single(
    'effect.for-each-pump-all',
    satisfy(
      sequence(
        // Quiet: "For each 1 damage prevented this way, ..." stops where the older rules stop (at "For each").
        quiet(family<IrAmount>('amount', { only: FOR_EACH_AMOUNTS })),
        literal(', '),
        family<IrNoun>('noun', { only: ['noun.plain-permanents'] }),
        literal(' get '),
        PT_CHANGE,
        literal(' '),
        family<IrDuration>('duration'),
      ),
      ([, , , , pt]) => typeof pt.power === 'number' && typeof pt.toughness === 'number',
    ),
    ([count, , objects, , pt, , duration]) => ({
      verb: 'modifyPt',
      args: pumpArgs(objects, pt, count),
      duration,
    }),
  ),
});

/**
 * `effect.pump-each`: every permanent of a kind, whoever controls it, gets the change as the effect
 * resolves (CR 611.2a, 611.2c; stage P20): "All creatures get -X/-X until end of turn.", "Each creature
 * gets +1/+1 until end of turn." The verb agrees with the subject: "all creatures get", "each creature
 * gets". The permanents are those on the battlefield when the effect resolves; later arrivals are not
 * affected (CR 611.2c).
 */
export const EFFECT_PUMP_EACH = defineRule<Clauses>({
  id: 'effect.pump-each',
  family: 'effect',
  leading: ['all', 'each'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 107.3a (Numbers and Symbols)',
  ],
  examples: [
    'All creatures get -X/-X until end of turn',
    'All creatures get +1/+1 until end of turn',
    'All creatures your opponents control get -1/-1 until end of turn',
    'Each creature gets +2/+0 until end of turn',
    'each creature you control gets +1/+1 until end of turn',
    "each other creature that's attacking one of your opponents gets +1/+1 until end of turn",
    'All creatures get -1/-1 until end of turn for each Swamp you control',
    'Each creature gets +1/+1 until end of turn for each artifact you control',
    'each creature you control named ~ gets +1/+0 until end of turn',
  ],
  rejects: [
    'each creature you control named ~ gets +1/+0',
    'each creature you control named Bob gets +1/+0 until end of turn',
    'All creatures get -X/-X',
    'All creatures gets -X/-X until end of turn',
    'Each creature get -X/-X until end of turn',
    'All creatures get -X/-X until your next turn',
    'All creatures get -X/-X until end of turn and draw a card',
    'All creatures get +1/+1 and gain flying until end of turn',
    'creatures you control get +1/+1 until end of turn',
  ],
  // The subject and its verb are read quietly: "Each creature deals 1 damage" was never this sentence, so
  // its failure must not move the line's `stoppedAt` ("each" and "all" begin many other sentences).
  parse: single(
    'effect.pump-each',
    sequence(
      quiet(
        choice(
          sequence(family<IrNoun>('noun', { only: ['noun.all-permanents'] }), literal(' get ')),
          sequence(
            // D-650: "each other creature that's attacking one of your opponents gets +1/+1" (Martial Impetus).
            family<IrNoun>('noun', {
              only: [
                'noun.each-permanent',
                'noun.each-other-attacking-opponent',
                // Gary Clone (CR 201.2): "each creature you control named ~ gets +1/+0 until end of turn".
                'noun.each-creature-you-control-named-self',
              ],
            }),
            literal(' gets '),
          ),
        ),
      ),
      PUMP_TAIL,
    ),
    ([[objects], [pt, , duration, count]]) => ({
      verb: 'modifyPt',
      args: pumpArgs(objects, pt, count),
      duration,
    }),
  ),
});

/**
 * `effect.pump-namesakes`: "target creature and all other creatures with the same name as that creature get -3/-3 until end of turn" (Bile Blight; CR 201.2: the name, 611.2a, 611.2c:
 * the creatures that have the name as the effect resolves get the change, 613.4c). The noun is `noun.target-permanent-and-same-name-others` (the target and every other creature with its
 * name, whoever controls it), the engine's `modifyPt` of those objects. Not read: a singular verb, no duration, another change than a power and toughness one.
 */
export const EFFECT_PUMP_NAMESAKES = defineRule<Clauses>({
  id: 'effect.pump-namesakes',
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 201.2 (Name)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    'target creature and all other creatures with the same name as that creature get -3/-3 until end of turn',
    'target creature and all other creatures with the same name as that creature get +1/+1 until end of turn',
  ],
  rejects: [
    'target creature and all other creatures with the same name as that creature gets -3/-3 until end of turn',
    'target creature and all other creatures with the same name as that creature get -3/-3',
    'target creature and all other creatures with the same name as that creature get -3/-3 and gain flying until end of turn',
    'target creature and all other creatures get -3/-3 until end of turn',
  ],
  parse: single(
    'effect.pump-namesakes',
    sequence(
      family<IrNoun>('noun', { only: ['noun.target-permanent-and-same-name-others'] }),
      literal(' get '),
      PUMP_TAIL,
    ),
    ([objects, , [pt, , duration, count]]) => ({
      verb: 'modifyPt',
      args: pumpArgs(objects, pt, count),
      duration,
    }),
  ),
});

/**
 * `effect.pump-either`: "target creature gets +2/-2 or -2/+2 until end of turn" (Shaper Parasite; CR 608.2d: which of the two is chosen as the effect resolves). One object, two numeric
 * changes, "until end of turn". Not read: X, a count, three changes, a plural subject, another duration, a keyword besides.
 */
export const EFFECT_PUMP_EITHER = defineRule<Clauses>({
  id: 'effect.pump-either',
  family: 'effect',
  leading: ['~', 'target', 'another', 'it', 'he', 'she', 'enchanted', 'equipped', 'that', 'up'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'target creature gets +2/-2 or -2/+2 until end of turn',
    '~ gets +1/-1 or -1/+1 until end of turn',
  ],
  rejects: [
    'target creature gets +2/-2 or -2/+2',
    'target creature gets +2/-2 or until end of turn',
    'target creatures get +2/-2 or -2/+2 until end of turn',
    'target creature gets +2/-2 or -2/+2 or +0/+0 until end of turn',
    'target creature gets +2/-2 or gains flying until end of turn',
    'target creature gets +2/-2 or -2/+2 until your next turn',
  ],
  parse: single(
    'effect.pump-either',
    sequence(
      satisfy(family<IrNoun>('noun', { only: GAIN_SUBJECTS }), (subject) => !subject.plural),
      pattern(/ gets /),
      PT_CHANGE,
      pattern(/ or /),
      PT_CHANGE,
      literal(' '),
      family<IrDuration>('duration'),
    ),
    ([objects, , pt, , other, , duration]) => ({
      verb: 'modifyPtEither',
      args: { objects, pt, other },
      duration,
    }),
  ),
});

/**
 * `effect.pump-while-tapped`: "target creature gets +0/+3 for as long as ~ remains tapped" (Endoskeleton, Ashnod's Battle Gear, Zelyon Sword; CR 611.2b, 613.4c): one object gets the
 * change while the permanent with the ability stays tapped; the engine's `modifyPt` with `forAsLongAsThisRemainsTapped`. Not read: another duration or span, a plural subject, a count.
 */
export const EFFECT_PUMP_WHILE_TAPPED = defineRule<Clauses>({
  id: 'effect.pump-while-tapped',
  family: 'effect',
  leading: ['target', 'another', 'up'],
  cites: [
    'CR 611.2b (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    'target creature gets +0/+3 for as long as ~ remains tapped',
    'target creature you control gets +2/-2 for as long as ~ remains tapped',
  ],
  rejects: [
    'target creature gets +0/+3 for as long as ~ remains untapped',
    'target creature gets +0/+3 for as long as ~ remains on the battlefield',
    'target creature gets +0/+3 until end of turn',
    'target creatures get +0/+3 for as long as ~ remains tapped',
    'target creature gets +0/+3',
    'target creature gets +0/+3 for as long as ~ remains tapped and draw a card',
    'target creature gets +0/+3 for as long as it remains tapped',
  ],
  parse: single(
    'effect.pump-while-tapped',
    sequence(
      satisfy(family<IrNoun>('noun', { only: ['noun.target-permanent'] }), (n) => !n.plural),
      pattern(/ gets /),
      PT_CHANGE,
      spanned(pattern(/ for as long as ~ remains tapped(?![\p{L}\p{N}])/u)),
    ),
    ([objects, , pt, tail]) => ({
      verb: 'modifyPt',
      args: pumpArgs(objects, pt, null),
      duration: {
        kind: 'duration',
        scope: 'whileSelfTapped',
        span: tail.span,
        rule: 'effect.pump-while-tapped',
      } as IrDuration,
    }),
  ),
});

export const PUMP_RULES = [
  EFFECT_PUMP,
  EFFECT_PUMP_WHILE_TAPPED,
  EFFECT_PUMP_BECOME_COLOR,
  EFFECT_PUMP_EITHER,
  EFFECT_PUMP_ALL,
  EFFECT_PUMP_EACH,
  EFFECT_FOR_EACH_PUMP_ALL,
  EFFECT_PUMP_NAMESAKES,
];
