/**
 * "Target creature gains flying until end of turn", "~ gets +2/+2 and gains first strike until end
 * of turn", "Creatures you control gain trample until end of turn" (CR 611.2a a continuous effect
 * of a resolving spell or ability, CR 613.1f layer 6 abilities, CR 613.4c layer 7c). The subject
 * is the same object or group throughout, so the clauses of one sentence (an optional pump, then
 * one grant per keyword) share one noun, and one chosen target is one target (CR 115.1). The
 * words are the Oracle ones: a singular subject "gets" and "gains", a plural one "get" and "gain".
 * The keywords are those the engine can grant (`GRANTABLE_KEYWORDS`, CR 613.1f): a keyword with a
 * parameter and flash are not, and a "gains" line that names one stays unread (prowess and exalted are, since D-149: the engine expands a
 * granted instance into its triggered ability).
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type {
  IrAmount,
  IrArg,
  IrClause,
  IrDuration,
  IrKeywordArg,
  IrNoun,
  IrNounList,
  IrPtChange,
  IrRestrictionKind,
  Span,
} from '../../ir/types';
import { FOR_EACH_TAIL } from '../amount/scaled';
import { KEYWORD_WORD, KEYWORD_WORDS, keywordWordsOf } from '../keyword/list';
import { PROTECTION_COLORS } from '../keyword/protection';
import { CREATURE_TYPES } from '../noun/creature-types';
import { defineRule, family, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, makeClause } from './operands';
import { GAIN_SUBJECTS, PLURAL_STARTS, ptChange } from './pump';

interface GainParts {
  readonly subject: IrNoun | IrNounList;
  readonly pt: IrPtChange | null;
  readonly keywords: readonly string[];
  readonly gains: { readonly start: number; readonly end: number };
  readonly duration: IrDuration;
  /** "... until end of turn and must be blocked this turn if able" (stage P49, D-206): a requirement of the same subject for the turn. */
  readonly requirement?: GainRequirement & { readonly span: Span };
}

/**
 * "and attacks this turn if able", "and must be blocked this turn if able" after the duration of a gain (stage P49, D-206, CR 508.1d, 509.1c): the
 * requirement the same subject gets for the turn, the engine's `restrict`.
 */
const REQUIREMENT = (plural: boolean) =>
  spanned(
    satisfy(
      map(
        pattern(
          plural
            ? / and (attack|must be blocked) this (turn|combat) if able(?![\p{L}\p{N}])/iu
            : / and (attacks|must be blocked) this (turn|combat) if able(?![\p{L}\p{N}])/iu,
        ),
        (m): GainRequirement => ({
          restriction: /blocked/iu.test(m[1] ?? '') ? 'mustBeBlocked' : 'attacksEachCombat',
          scope: /combat/iu.test(m[2] ?? '') ? 'thisCombat' : 'thisTurn',
        }),
      ),
      // CR 508.1d, 506.1 (issue 101, Legion Warboss): "attacks this combat if able" is a requirement of one combat; "must be blocked this combat" is not read.
      (r) => r.scope === 'thisTurn' || r.restriction === 'attacksEachCombat',
    ),
  );

/** The requirement a gain sentence adds after its duration, and how long it lasts: the turn, or one combat (the engine's `thisCombat`). */
interface GainRequirement {
  readonly restriction: IrRestrictionKind;
  readonly scope: 'thisTurn' | 'thisCombat';
}

/** The five colors (CR 105.1), the words of "protection from each color". */
const EACH_COLOR = ['white', 'blue', 'black', 'red', 'green'] as const;

/** The words a protection of a keyword list is kept as: "protection from " and then the color words joined by " and from ". */
const PROTECTION_PREFIX = 'protection from ';

/** The words of "protection from the color of your choice" in a keyword list; `keywordArg` reads them as a choice, not as colors. */
const PROTECTION_OF_CHOICE = `${PROTECTION_PREFIX}the color of your choice`;

/**
 * A protection among the keywords a group gains (issue 114, Akroma's Will, CR 702.16a, 702.16g): "protection from red", "protection from red and from blue", and
 * "protection from each color", which the ruling of the card reads as shorthand for protection from white, from blue, from black, from red and from green (CR 105.1; colorless is
 * not a color). Kept as its words, with the colors written out, so `keywordWordsOf` lists it with the keywords; `clausesOf` makes it the protection of a `keywordName`.
 */
const PROTECTION_ITEM: Parser<string> = choice(
  // Borg Incursion (CR 702.16a, 608.2d): the color is the controller's choice, made once as the effect resolves for the whole group.
  map(
    pattern(/protection from the color of your choice(?![\p{L}\p{N}])/iu),
    () => PROTECTION_OF_CHOICE,
  ),
  map(
    pattern(/protection from each color(?![\p{L}\p{N}'’])/iu),
    () => `${PROTECTION_PREFIX}${EACH_COLOR.join(' and from ')}`,
  ),
  map(PROTECTION_COLORS, (colors) => `${PROTECTION_PREFIX}${colors.join(' and from ')}`),
);

/** The keywords a group gains, a protection from colors among them (issue 114): "lifelink, indestructible, and protection from each color". */
const KEYWORDS_WITH_PROTECTION: Parser<string[]> = keywordWordsOf(
  choice(KEYWORD_WORD, PROTECTION_ITEM),
);

/** The keyword argument of one word of a gain: a protection read by `PROTECTION_ITEM` carries its colors. */
function keywordArg(rule: string, name: string, span: Span): IrKeywordArg {
  if (!name.startsWith(PROTECTION_PREFIX)) return { kind: 'keywordName', name, span, rule };
  if (name === PROTECTION_OF_CHOICE) {
    return { kind: 'keywordName', name: 'protection', protection: { choice: 'color' }, span, rule };
  }
  const colors = name.slice(PROTECTION_PREFIX.length).split(' and from ');
  return { kind: 'keywordName', name: 'protection', protection: { colors }, span, rule };
}

/** The clauses of one gain sentence: the pump if there is one, then a grant per keyword. */
function clausesOf(rule: string, parts: GainParts): Clauses {
  const { subject, pt, keywords, gains, duration, requirement } = parts;
  const clauses: IrClause[] = [];
  if (pt !== null) {
    const clause = makeClause(rule, 'modifyPt', { objects: subject, pt }, pt.span);
    clauses.push({ ...clause, duration, connector: 'and' });
  }
  keywords.forEach((name, i) => {
    const keyword = keywordArg(rule, name, gains);
    const clause = makeClause(rule, 'grantKeyword', { objects: subject, keyword }, gains);
    const more = i < keywords.length - 1 || requirement !== undefined;
    clauses.push({ ...clause, duration, ...(more ? { connector: 'and' } : {}) });
  });
  if (requirement !== undefined) {
    const kind: IrArg = {
      kind: 'restrictionKind',
      restriction: requirement.restriction,
      span: requirement.span,
      rule,
    };
    const forTurn: IrDuration = {
      kind: 'duration',
      scope: requirement.scope,
      span: requirement.span,
      rule,
    };
    clauses.push({
      ...makeClause(rule, 'restrict', { objects: subject, restriction: kind }, requirement.span),
      duration: forTurn,
    });
  }
  return clauses;
}

/** What follows the subject: an optional pump, then the keywords with where they were read. */
interface GainTail {
  readonly pt: IrPtChange | null;
  readonly gains: { readonly value: readonly string[]; readonly span: Span };
}

export function gainParser(
  rule: string,
  subjects: readonly string[],
  plural: boolean,
  /** Stage P41 (D-188): a condition on the subject read, for a rule that takes only some of the nouns of `subjects`. */
  accept: (subject: IrNoun) => boolean = () => true,
  /** The words that end the sentence (stage P50, D-207): "until end of turn" by default; Old Fat Spider Can't See Me says "for as long as ~ remains on the battlefield". */
  durationParser: Parser<IrDuration> = family<IrDuration>('duration'),
  /** Stage P53 (D-212): another way to read the subject, a list of nouns ("~ and that creature each"); `subjects` is then not read. */
  subjectParser?: Parser<IrNoun | IrNounList>,
  /** The keywords the subject gains: `KEYWORD_WORDS`, or (issue 114) the same with a protection from colors among them. */
  keywordList: Parser<string[]> = KEYWORD_WORDS,
): Parser<Clauses> {
  // The verb is read with its spaces in one pattern, so a subject followed by some other verb fails
  // where `effect.pump` fails and the diagnostic (`closestRule`) names the earlier rule of the two.
  const keywords = (verb: RegExp) =>
    spanned(map(sequence(pattern(verb), keywordList), ([, words]): readonly string[] => words));
  const pumped = map<[unknown, IrPtChange, GainTail['gains']], GainTail>(
    sequence(
      // Rilsa Rael, Kingpin: "that creature also gets +5/+0 and gains first strike and menace until end of turn" ("also" as in `plain` below).
      pattern(plural ? / (?:also )?get / : / (?:also )?gets /),
      ptChange(rule),
      keywords(plural ? / and gain / : / and gains /),
    ),
    ([, pt, g]) => ({ pt, gains: g }),
  );
  // "That creature also gains trample until end of turn" (stage P35, D-176): "also" says only that it is in addition to what the line before
  // gave the same creature, which every sentence after another does (CR 608.2c).
  const plain = map(
    keywords(plural ? / (?:also )?gain / : / (?:also )?gains /),
    (g): GainTail => ({ pt: null, gains: g }),
  );
  // "creatures you control gain trample and get +X/+0 until end of turn" (stage P64, D-217): the keywords first, then the pump.
  const gainedThenPumped = map<[GainTail['gains'], unknown, IrPtChange], GainTail>(
    sequence(
      keywords(plural ? / (?:also )?gain / : / (?:also )?gains /),
      pattern(plural ? / and get / : / and gets /),
      ptChange(rule),
    ),
    ([g, , pt]) => ({ pt, gains: g }),
  );
  return map(
    sequence(
      subjectParser ?? satisfy(family<IrNoun>('noun', { only: subjects }), accept),
      choice<GainTail>(pumped, gainedThenPumped, plain),
      literal(' '),
      durationParser,
      optional(REQUIREMENT(plural), null),
    ),
    ([subject, { pt, gains }, , duration, requirement]): Clauses =>
      clausesOf(rule, {
        subject,
        pt,
        keywords: gains.value,
        gains: gains.span,
        duration,
        ...(requirement === null
          ? {}
          : {
              requirement: {
                restriction: requirement.value.restriction,
                scope: requirement.value.scope,
                span: requirement.span,
              },
            }),
      }),
  );
}

/**
 * `effect.gain-keyword`: one object gains keywords, with or without a pump in front: "target
 * creature gains flying until end of turn", "~ gains first strike until end of turn", "it gains
 * hexproof until end of turn", "target creature gets +3/+1 and gains trample until end of turn".
 */
export const EFFECT_GAIN_KEYWORD = defineRule<Clauses>({
  id: 'effect.gain-keyword',
  family: 'effect',
  leading: [
    '~',
    'target',
    'another',
    'it',
    'he',
    'she',
    'enchanted',
    'equipped',
    'that',
    'the',
    'up',
  ],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'target creature gains flying until end of turn',
    'another target creature gets +2/+0 and gains trample until end of turn',
    '~ gains first strike until end of turn',
    'it gains hexproof until end of turn',
    // Hercules: the pronoun of a card the text names by a person's pronoun.
    'he gains indestructible until end of turn',
    'target creature you control gains lifelink until end of turn',
    'target creature gains flying and first strike until end of turn',
    'target creature gains flying, first strike, and vigilance until end of turn',
    'target creature gets +2/+2 and gains first strike until end of turn',
    'target creature gets +3/+1 and gains trample until end of turn',
    'target creature gets +X/+0 and gains trample until end of turn',
    // Rowan's Talent (CR 115.1b): none or one target.
    'up to one target creature gets +2/+0 and gains first strike and trample until end of turn',
    'target creature you control gets +X/+X and gains hexproof and indestructible until end of turn',
    '~ gets +1/+1 and gains flying and lifelink until end of turn',
    'target creature gains skulk until end of turn',
    // Issue 89 (D-638, CR 702.21a): a ward with a mana cost.
    'target creature gains ward {2} until end of turn',
    // Stage P35 (D-176, CR 303.4b): the permanent an Aura is attached to.
    'enchanted creature gains trample and indestructible until end of turn',
    'equipped creature gains flying until end of turn',
    'that creature gains trample until end of turn',
    'that creature also gains trample until end of turn',
    // Rilsa Rael, Kingpin: "also" before a pump and a gain.
    'that creature also gets +5/+0 and gains first strike and menace until end of turn',
    // Aradesh, the Founder: the creature the attack trigger is about.
    'the creature that attacked gains double strike until end of turn',
    'target creature also gains trample until end of turn',
    // Issue 101 (Legion Warboss, CR 508.1d): the requirement of one combat.
    'that token gains haste until end of turn and attacks this combat if able',
  ],
  rejects: [
    'that token gains haste until end of turn and must be blocked this combat if able',
    'target creature gains flying',
    'target creature gains flying until your next turn',
    'target creature gains flying until end of turn and draw a card',
    'target creature gains flying, first strike and vigilance until end of turn',
    'target creature gains flying and flying until end of turn',
    'target creature gains flash until end of turn',
    'target creature gains storm until end of turn',
    'target creature gains cascade until end of turn',
    'target creature gains battle cry until end of turn',
    'target creature gains protection from red until end of turn',
    'target creature gains ward until end of turn',
    'target creature gets +1/+1 and gains until end of turn',
    'target creature gets +Y/+Y and gains flying until end of turn',
    'target creature gets +X/+Y and gains flying until end of turn',
    'target creature gets +1/+1 until end of turn',
    'target creature gain flying until end of turn',
    'target creature also gain flying until end of turn',
    'target creature gets +1/+1 and also gains trample until end of turn',
    'target creatures gain flying until end of turn',
    'creatures you control gain flying until end of turn',
  ],
  parse: gainParser('effect.gain-keyword', GAIN_SUBJECTS, false),
});

/**
 * `effect.gain-keyword-all`: a group gains keywords, with or without a pump: "creatures you
 * control gain trample until end of turn", "permanents you control gain hexproof and
 * indestructible until end of turn", "creatures you control get +1/+1 and gain haste until end of
 * turn", and, since stage P29, every permanent of a kind whoever controls it ("All Zombies gain menace until end of
 * turn"). Which permanents it means is fixed as the effect resolves (CR 611.2c).
 */
export const EFFECT_GAIN_KEYWORD_ALL = defineRule<Clauses>({
  id: 'effect.gain-keyword-all',
  family: 'effect',
  leading: [...PLURAL_STARTS, 'all', 'tokens'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    'All Zombies gain menace until end of turn',
    // Issue 101 (Ainok Strike Leader): the tokens of the controller.
    'creature tokens you control gain indestructible until end of turn',
    'tokens you control gain haste until end of turn',
    'All creatures get +1/+1 and gain trample until end of turn',
    'All Time Lords gain flying until end of turn',
    'Dragons you control gain flying until end of turn',
    'creatures you control gain trample until end of turn',
    'creatures you control gain indestructible until end of turn',
    'permanents you control gain hexproof and indestructible until end of turn',
    'creatures you control get +1/+1 and gain haste until end of turn',
    // Stage P64 (D-217): the keywords first, then the pump (Craterclaw Colossus).
    'creatures you control gain trample and get +X/+0 until end of turn',
    'creatures your opponents control gain defender until end of turn',
    // Issue 347: a creature type and a land type.
    'Treefolk and Forests you control gain indestructible until end of turn',
    // Assault on Osgiliath (CR 205.3m): two creature types said in the plural.
    'Goblins and Orcs you control gain double strike and haste until end of turn',
    // Issue 114 (Akroma's Will, CR 702.16a, 702.16g): a protection from colors among the keywords; "each color" is the five colors.
    'creatures you control gain lifelink, indestructible, and protection from each color until end of turn',
    'creatures you control gain protection from each color until end of turn',
    'creatures you control gain flying and protection from red and from blue until end of turn',
    // Borg Incursion (CR 702.16a, 608.2d): one color chosen as the effect resolves, for the whole group.
    'artifact creatures you control gain protection from the color of your choice until end of turn',
    // Cabaretti Confluence (CR 115.1, 702.7): the creatures of a player the text targets.
    'creatures target player controls get +1/+1 and gain first strike until end of turn',
    'creatures target player controls gain first strike until end of turn',
  ],
  rejects: [
    'creatures target player controls gain first strike',
    'all creatures target player controls gain first strike until end of turn',
    'creatures you control gain lifelink, indestructible, and protection from each color',
    'creatures you control gain lifelink, indestructible and protection from each color until end of turn',
    "creatures you control gain protection from each color that's not in your commander's color identity until end of turn",
    'creatures you control gain protection from each colors until end of turn',
    'creatures you control gain protection from the colors of your choice until end of turn',
    'creatures you control gain protection from the color of your choice',
    'creatures you control gain protection from red and protection from red until end of turn',
    'Goblins and Orcs you control gain flying',
    'Goblins or Orcs you control gain flying until end of turn',
    'creatures you control gains flying until end of turn',
    'creatures you control gain flying',
    'creatures you control gain flying until your next turn',
    'other creatures you control gain flying until end of turn',
    'each creature gains flying until end of turn',
    'target creatures gain flying until end of turn',
    'creatures you control get +1/+1 until end of turn',
    'target creature gains flying until end of turn',
  ],
  parse: gainParser(
    'effect.gain-keyword-all',
    [
      'noun.plain-permanents',
      'noun.all-permanents',
      'noun.creature-land-pair',
      'noun.token-permanents',
      // CR 205.3m: "Goblins and Orcs you control gain double strike and haste until end of turn" (Assault on Osgiliath).
      'noun.subtype-pair',
      // CR 115.1, 702.7: "creatures target player controls get +1/+1 and gain first strike until end of turn" (Cabaretti Confluence).
      'noun.group-of-target-player',
    ],
    true,
    undefined,
    undefined,
    undefined,
    // Issue 114 (Akroma's Will, CR 702.16a): a protection from colors among the keywords.
    KEYWORDS_WITH_PROTECTION,
  ),
});

/**
 * `effect.choose-color-gain-protection`: "choose a color. Target creature and each other creature that shares a color with it gain protection from the chosen color until end of turn"
 * (Bathe in Light; CR 105.1, 608.2d, 702.16a, 611.2c): the color is chosen as the spell resolves, so it reads as "the color of your choice" of a gain (`grantKeyword` of
 * `colorOfChoice`). Also for a group of permanents. Not read: a choice the gain does not use, "the chosen color" with no "choose a color" before it, no duration, "gains" of one.
 */
export const EFFECT_CHOOSE_COLOR_GAIN_PROTECTION = defineRule<Clauses>({
  id: 'effect.choose-color-gain-protection',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 105.1 (Color)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 702.16a (Protection)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    'choose a color. target creature and each other creature that shares a color with it gain protection from the chosen color until end of turn',
    'Choose a color. Creatures you control gain protection from the chosen color until end of turn',
  ],
  rejects: [
    'choose a color. target creature and each other creature that shares a color with it gain protection from the chosen color',
    'target creature and each other creature that shares a color with it gain protection from the chosen color until end of turn',
    'choose a color. creatures you control gain protection from the color of your choice until end of turn',
    'choose a color. target creature gain protection from the chosen color until end of turn',
    'choose a creature type. creatures you control gain protection from the chosen color until end of turn',
    'choose a color. creatures you control gain flying until end of turn',
  ],
  parse: map(
    sequence(
      pattern(/choose a color\. /iu),
      family<IrNoun>('noun', {
        only: ['noun.target-and-color-sharers', 'noun.plain-permanents'],
      }),
      spanned(pattern(/ gain protection from the chosen color /iu)),
      family<IrDuration>('duration'),
    ),
    ([, subject, gains, duration]): Clauses =>
      clausesOf('effect.choose-color-gain-protection', {
        subject,
        pt: null,
        keywords: [PROTECTION_OF_CHOICE],
        gains: gains.span,
        duration,
      }),
  ),
});

/**
 * `effect.gain-keyword-those`: "those creatures gain vigilance until end of turn" (issue 160, D-627, CR 611.2a, 611.2c, 613.1f): the group an instruction before it named ("Put a
 * +1/+1 counter on each creature you control. Those creatures gain vigilance until end of turn."), gaining keywords. The group is the one the text named, as the lowering reads it.
 */
export const EFFECT_GAIN_KEYWORD_THOSE = defineRule<Clauses>({
  id: 'effect.gain-keyword-those',
  family: 'effect',
  leading: ['those'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'those creatures gain vigilance until end of turn',
    'those creatures gain flying and trample until end of turn',
  ],
  rejects: [
    'those creatures gains vigilance until end of turn',
    'those creatures gain vigilance',
    'those creatures gain vigilance until your next turn',
    'those cards gain vigilance until end of turn',
    'those creatures get +1/+1 until end of turn',
  ],
  parse: gainParser('effect.gain-keyword-those', ['noun.those-creatures'], true),
});

/**
 * `effect.gain-keyword-each-of-them`: "each of them gets +X/+X and gains vigilance until end of turn" (Sigardian Zealot, CR 608.2d, 611.2a, 613.1f, 613.4c): the creatures an instruction
 * before it chose, each getting a change and keywords. The group is the one the text named, as the lowering reads it. Not read: "gain" or "get" in the plural, "those creatures", no duration.
 */
export const EFFECT_GAIN_KEYWORD_EACH_OF_THEM = defineRule<Clauses>({
  id: 'effect.gain-keyword-each-of-them',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    'each of them gets +1/+1 and gains vigilance until end of turn',
    'each of them gains vigilance until end of turn',
  ],
  rejects: [
    'each of them gain vigilance until end of turn',
    'each of them gets +1/+1 and gains vigilance',
    'each of them gets +1/+1 and gain vigilance until end of turn',
    'each of those gains vigilance until end of turn',
    'each of it gains vigilance until end of turn',
  ],
  parse: gainParser('effect.gain-keyword-each-of-them', ['noun.each-of-them'], false),
});

/**
 * `effect.gain-keyword-each-of-any-number-targets`: "each of any number of target creatures gains persist until end of turn" (Cauldron of Souls, "Choose any number of target creatures.
 * Each of those creatures gains persist until end of turn.", CR 115.1, 601.2c, 611.2a, 613.1f): the targets are chosen as the ability is put on the stack, none at least, and each of them
 * gets the keywords. Not read: "gain" in the plural, a count of targets, no duration, "each of any number of creatures" (no target).
 */
export const EFFECT_GAIN_KEYWORD_EACH_OF_ANY_NUMBER_TARGETS = defineRule<Clauses>({
  id: 'effect.gain-keyword-each-of-any-number-targets',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'each of any number of target creatures gains persist until end of turn',
    'each of any number of target creatures gains flying and vigilance until end of turn',
  ],
  rejects: [
    'each of any number of target creatures gain persist until end of turn',
    'each of any number of target creatures gains persist',
    'each of any number of target creatures gains persist until your next turn',
    'each of any number of creatures gains persist until end of turn',
    'each of up to two target creatures gains persist until end of turn',
  ],
  parse: gainParser(
    'effect.gain-keyword-each-of-any-number-targets',
    ['noun.each-of-any-number-targets'],
    false,
  ),
});

/**
 * `effect.gain-keyword-each`: "each creature you control with power 4 or greater gets +1/+1 and gains trample until
 * end of turn", "each creature gains flying until end of turn" (stage P29, CR 611.2a, 611.2c, 613.1f, 613.4c): every
 * permanent that matches as the effect resolves, in the singular of "each". The same continuous effects as
 * `effect.pump-each` (which reads the pump alone) with keywords.
 */
export const EFFECT_GAIN_KEYWORD_EACH = defineRule<Clauses>({
  id: 'effect.gain-keyword-each',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    'each creature you control with power 4 or greater gets +1/+1 and gains trample until end of turn',
    'each creature gains flying until end of turn',
    'each creature you control gains haste until end of turn',
    'each Zombie you control gets +2/+2 and gains menace until end of turn',
    'each creature you control with power equal to the amount of {E} paid this way gains indestructible until end of turn',
    // Paladin Danse, Steel Maverick: a card type or a creature type.
    "each creature you control that's an artifact or Human gains indestructible until end of turn",
  ],
  rejects: [
    "each creature you control that's an artifact or Human gains indestructible",
    'each creature gain flying until end of turn',
    'each creature gains flying',
    'each creature gets +1/+1 until end of turn',
    'each creature gains flash until end of turn',
    'each creature you control gains flying until your next turn',
    'creatures you control gain flying until end of turn',
    'all creatures gain flying until end of turn',
  ],
  // Issue 114 (Localized Destruction): "each creature you control with power equal to the amount of {E} paid this way", which `noun.each-permanent` would stop in the middle of.
  parse: gainParser(
    'effect.gain-keyword-each',
    [
      // Paladin Danse, Steel Maverick (CR 205.2, 205.3m): "each creature you control that's an artifact or Human", before `noun.each-permanent`, which would stop at "that's".
      'noun.each-creature-that-is-card-type-or-subtype',
      'noun.each-permanent',
      'noun.each-with-power-energy-paid',
    ],
    false,
  ),
});

/** What follows the subject of a sentence that starts with its duration: a pump, keywords, or both in either order. */
interface LeadTail {
  readonly pt: IrPtChange | null;
  readonly gains: { readonly value: readonly string[]; readonly span: Span } | null;
  /** "... gets +1/+0 for each card you've drawn this turn" (Feather deck group 1, D-450): the count the pump is for, when the pump ends the sentence. */
  readonly count?: IrAmount;
}

/** A pump and, when the text has one, the count it is for ("+1/+0 for each card you've drawn this turn"); an X as the step of a count is not read (PUMP_TAIL's rule). */
function counted(pt: Parser<IrPtChange>): Parser<[IrPtChange, IrAmount | null]> {
  return satisfy(
    sequence(pt, optional(FOR_EACH_TAIL, null)),
    ([change, count]) =>
      count === null || (typeof change.power === 'number' && typeof change.toughness === 'number'),
  );
}

export function leadParser(
  rule: string,
  subjects: readonly string[],
  plural: boolean,
  /** The words the sentence starts with: "until end of turn" by default. */
  durationParser: Parser<IrDuration> = family<IrDuration>('duration'),
): Parser<Clauses> {
  const keywords = (verb: RegExp) =>
    spanned(map(sequence(pattern(verb), KEYWORD_WORDS), ([, words]): readonly string[] => words));
  const gets = plural ? / get / : / gets /;
  const andGets = plural ? / and get / : / and gets /;
  const gains = plural ? / gain / : / gains /;
  const andGains = plural ? / and gain / : / and gains /;
  const tail = choice<LeadTail>(
    // "get +1/+1 and gain trample"
    map(
      sequence(pattern(gets), ptChange(rule), keywords(andGains)),
      ([, pt, g]): LeadTail => ({ pt, gains: g }),
    ),
    // "gain trample and get +X/+X", "gains trample and gets +1/+0 for each card you've drawn this turn"
    map(
      sequence(keywords(gains), pattern(andGets), counted(ptChange(rule))),
      ([g, , [pt, count]]): LeadTail => ({ pt, gains: g, ...(count === null ? {} : { count }) }),
    ),
    map(keywords(gains), (g): LeadTail => ({ pt: null, gains: g })),
    map(
      sequence(pattern(gets), counted(ptChange(rule))),
      ([, [pt, count]]): LeadTail => ({
        pt,
        gains: null,
        ...(count === null ? {} : { count }),
      }),
    ),
  );
  return map(
    sequence(durationParser, literal(', '), family<IrNoun>('noun', { only: subjects }), tail),
    ([duration, , subject, { pt, gains: grants, count }]): Clauses => {
      const out: IrClause[] = [];
      // The clauses are in the order of the words: the keywords first when the text says "gain ... and get ...".
      const grantsFirst = grants !== null && pt !== null && grants.span.start < pt.span.start;
      const pump = (more: boolean): void => {
        if (pt === null) return;
        const clause = makeClause(
          rule,
          'modifyPt',
          count === undefined ? { objects: subject, pt } : { objects: subject, pt, count },
          pt.span,
        );
        out.push({ ...clause, duration, ...(more ? { connector: 'and' as const } : {}) });
      };
      const grant = (more: boolean): void => {
        if (grants === null) return;
        grants.value.forEach((name, i) => {
          const keyword: IrKeywordArg = { kind: 'keywordName', name, span: grants.span, rule };
          const clause = makeClause(
            rule,
            'grantKeyword',
            { objects: subject, keyword },
            grants.span,
          );
          const last = i === grants.value.length - 1;
          out.push({
            ...clause,
            duration,
            ...(!last || more ? { connector: 'and' as const } : {}),
          });
        });
      };
      if (grantsFirst) {
        grant(true);
        pump(false);
      } else {
        pump(grants !== null);
        grant(false);
      }
      return out;
    },
  );
}

/** A temporary ability grant, optionally preceded by a pump: "target creature gains \"When ~ dies, ...\"". */
const LEAD_GRANTED_ABILITY: Parser<Clauses> = (ctx, pos) => {
  const rule = 'effect.lead-granted-ability';
  const duration = family<IrDuration>('duration')(ctx, pos);
  if (!duration.ok) return duration;
  if (duration.value.scope !== 'untilEndOfTurn') return fail(ctx, pos);
  const comma = literal(', ')(ctx, duration.pos);
  if (!comma.ok) return comma;
  const subject = family<IrNoun>('noun', {
    only: [
      'noun.target-permanent',
      'noun.any-number-targets',
      'noun.that-object',
      // Open into Wonder (CR 608.2c): "those creatures", the group the sentence before chose.
      'noun.those-creatures',
      // Vorpal Sword: "~ gains \"Whenever equipped creature ...\"", the permanent with the ability.
      'noun.self',
    ],
  })(ctx, comma.pos);
  if (!subject.ok) return subject;
  // "that creature" (Malakir Rebirth, CR 608.2c): the creature an earlier sentence chose, which the binding pass resolves.
  const thatCreature =
    subject.value.det === 'anaphor' && /^that creature$/iu.test(subject.value.filter.raw);
  const thoseCreatures =
    subject.value.det === 'anaphor' && /^those creatures$/iu.test(subject.value.filter.raw);
  // "target Time Lord you control" (Time Lord Regeneration): a creature type names a creature (CR 205.3m).
  const namesCreatureType =
    subject.value.filter.subtypes?.every((type) => CREATURE_TYPES.has(type)) === true;
  // `~` is the permanent itself, of whatever type; only the printed word "gains" follows it here.
  const itself = subject.value.det === 'self';
  if (
    !itself &&
    subject.value.filter.types?.includes('creature') !== true &&
    !namesCreatureType &&
    !thatCreature &&
    !thoseCreatures
  ) {
    return fail(ctx, comma.pos);
  }

  let cursor = subject.pos;
  let pt: IrPtChange | null = null;
  const pumpVerb = literal(' gets ')(ctx, cursor);
  if (pumpVerb.ok) {
    const change = ptChange(rule)(ctx, pumpVerb.pos);
    if (!change.ok) return change;
    const andGain = literal(' and gains ')(ctx, change.pos);
    if (!andGain.ok) return andGain;
    pt = change.value;
    cursor = andGain.pos;
  } else {
    // "Until end of turn, any number of target creatures each gain \"Whenever ~ attacks, ...\"" (Launch the Fleet, CR 115.1d, 611.2a): a plural subject says "each gain".
    const gain = (
      subject.value.anyNumber === true
        ? literal(' each gain ')
        : thoseCreatures
          ? literal(' gain ')
          : literal(' gains ')
    )(ctx, cursor);
    if (!gain.ok) return gain;
    cursor = gain.pos;
  }
  // "... gains \"Whenever ~ deals combat damage to a player, draw a card\" and it can't be blocked this turn" (Blitzball Stadium): a quote that is followed by more words has no period inside.
  const quoted = readQuotedAbility(ctx, cursor, { mana: false, unpunctuated: true });
  if (!quoted.ok) return quoted;
  if (quoted.value.ability.kind !== 'triggered') return fail(ctx, cursor);

  const out: IrClause[] = [];
  if (pt !== null) {
    out.push({
      ...makeClause(rule, 'modifyPt', { objects: subject.value, pt }, pt.span),
      duration: duration.value,
      connector: 'and',
    });
  }
  out.push({
    ...makeClause(
      rule,
      'grantAbility',
      { objects: subject.value, ability: quoted.value },
      quoted.value.span,
    ),
    duration: duration.value,
  });
  return { ok: true, value: out, pos: quoted.pos };
};

export const EFFECT_LEAD_GRANTED_ABILITY = defineRule<Clauses>({
  id: 'effect.lead-granted-ability',
  family: 'effect',
  leading: ['until'],
  cites: ['CR 611.2a (Continuous Effects)', 'CR 613.1f (Interaction of Continuous Effects)'],
  examples: [
    'Until end of turn, target creature gains "When ~ dies, return it to the battlefield tapped under its owner\'s control."',
    'Until end of turn, target creature gets +2/+0 and gains "When ~ dies, return it to the battlefield tapped under its owner\'s control."',
    'Until end of turn, any number of target creatures each gain "Whenever ~ attacks, draw a card."',
    'Until end of turn, that creature gains "When ~ dies, return it to the battlefield tapped under its owner\'s control."',
    // Open into Wonder (CR 608.2c): the group an earlier sentence chose.
    'Until end of turn, those creatures gain "Whenever ~ deals combat damage to a player, draw a card."',
    // Time Lord Regeneration.
    'Until end of turn, target Time Lord you control gains "When ~ dies, draw a card."',
    // Vorpal Sword.
    'Until end of turn, ~ gains "Whenever equipped creature deals combat damage to a player, that player loses the game."',
  ],
  rejects: [
    'Until end of turn, those creatures gains "Whenever ~ attacks, draw a card."',
    'Until end of turn, those creature gain "Whenever ~ attacks, draw a card."',
    'Until end of turn, that land gains "When ~ dies, draw a card."',
    'Until end of turn, any number of target creatures gains "Whenever ~ attacks, draw a card."',
    'Until end of turn, target creature each gain "Whenever ~ attacks, draw a card."',
    'Until end of turn, target creature gains flying',
    'Until end of turn, creatures you control gain "When ~ dies, draw a card."',
  ],
  parse: LEAD_GRANTED_ABILITY,
});

/**
 * `effect.lead-grant-ability-all`: "Until end of turn, Angels you control gain \"{T}: Destroy target creature with power less than this creature's power.\"" (Firja's Retribution, CR 611.2a, 611.2c,
 * 613.1f): a group of permanents is given an activated or a triggered ability for the turn; which permanents it means is fixed as the effect resolves, so one that comes under your control later
 * does not get it. Not read: a target subject (`effect.lead-granted-ability`), a mana ability, another duration, a pump with it, a keyword.
 */
export const EFFECT_LEAD_GRANT_ABILITY_ALL = defineRule<Clauses>({
  id: 'effect.lead-grant-ability-all',
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Until end of turn, Angels you control gain "{T}: Destroy target creature with power less than this creature\'s power."',
    'Until end of turn, creatures you control gain "When ~ dies, draw a card."',
  ],
  rejects: [
    'Until end of turn, Angels you control gains "{T}: Destroy target creature."',
    'Until your next turn, Angels you control gain "{T}: Destroy target creature."',
    'Until end of turn, target Angel gain "{T}: Destroy target creature."',
    'Until end of turn, Angels you control gain "{T}: Add {G}."',
    'Until end of turn, Angels you control gain flying',
    'Until end of turn, other Angels you control gain "{T}: Destroy target creature."',
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.lead-grant-ability-all';
    const duration = family<IrDuration>('duration')(ctx, pos);
    if (!duration.ok) return duration;
    if (duration.value.scope !== 'untilEndOfTurn') return fail(ctx, pos);
    const comma = literal(', ')(ctx, duration.pos);
    if (!comma.ok) return comma;
    const subject = family<IrNoun>('noun', { only: ['noun.plain-permanents'] })(ctx, comma.pos);
    if (!subject.ok) return subject;
    const gain = literal(' gain ')(ctx, subject.pos);
    if (!gain.ok) return gain;
    const quoted = readQuotedAbility(ctx, gain.pos, { mana: false });
    if (!quoted.ok) return quoted;
    if (quoted.value.ability.kind !== 'triggered' && quoted.value.ability.kind !== 'activated') {
      return fail(ctx, gain.pos);
    }
    return {
      ok: true,
      value: [
        {
          ...makeClause(
            rule,
            'grantAbility',
            { objects: subject.value, ability: quoted.value },
            quoted.value.span,
          ),
          duration: duration.value,
        },
      ],
      pos: quoted.pos,
    };
  },
});

/**
 * `effect.lead-gain`: "Until end of turn, target creature gets +2/+2 and gains first strike.", "Until end of turn, ~
 * gains trample.": the duration first, then one object that gets a pump, keywords, or both in either order (stage P28:
 * "gains trample and gets +X/+X"). The same continuous effects as `effect.gain-keyword` and `effect.pump`, said in the
 * other order of words (CR 611.2a, 613.1f, 613.4c).
 */
export const EFFECT_LEAD_GAIN = defineRule<Clauses>({
  id: 'effect.lead-gain',
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'Until end of turn, target creature gains flying',
    'Until end of turn, ~ gains first strike and vigilance',
    'Until end of turn, target creature gets +2/+2 and gains first strike',
    'Until end of turn, target creature gains trample and gets +X/+X',
    'Until end of turn, ~ gets +1/+1',
    // Feather deck group 1 (D-450): the pump counts something, and ends the sentence.
    "Until end of turn, target creature gains trample and gets +1/+0 for each card you've drawn this turn",
    "Until end of turn, target creature gets +1/+0 for each card you've drawn this turn",
  ],
  rejects: [
    "Until end of turn, target creature gets +X/+0 for each card you've drawn this turn",
    'Until end of turn, target creature gets +1/+0 and gains trample for each creature you control',
    'Until end of turn, target creature gains trample and gets +1/+0 for each',
    'Until end of turn, target creature gains flying until end of turn',
    'Until your next turn, target creature gains flying',
    'Until end of turn target creature gains flying',
    'Until end of turn, target creature gain flying',
    'Until end of turn, target creatures gain flying',
    'Until end of turn, creatures you control gain flying',
    'Until end of turn, target creature gains flash',
    'Until end of turn, target creature gets +Y/+Y',
    'Until end of turn, target creature gains',
    'Until end of turn, target creature gains flying and gets +1/+1 and gains haste',
  ],
  parse: leadParser('effect.lead-gain', GAIN_SUBJECTS, false),
});

/**
 * `effect.lead-gain-all`: "Until end of turn, creatures you control gain trample and get +X/+X.": the duration first,
 * then a group that gets a pump, keywords, or both in either order (stage P28, CR 611.2c: which permanents it means is
 * fixed as the effect resolves).
 */
export const EFFECT_LEAD_GAIN_ALL = defineRule<Clauses>({
  id: 'effect.lead-gain-all',
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    'Until end of turn, creatures you control gain trample',
    'Until end of turn, creatures you control gain trample and get +X/+X',
    'Until end of turn, creatures you control get +1/+1 and gain haste',
    'Until end of turn, creatures you control get +2/+2',
    'Until end of turn, creatures your opponents control gain defender',
  ],
  rejects: [
    'Until end of turn, creatures you control gains trample',
    'Until end of turn, creatures you control gain trample until end of turn',
    'Until end of turn, creatures you control',
    'Until end of turn, other creatures you control gain trample',
    'Until end of turn, target creature gains trample',
    'creatures you control gain trample and get +X/+X',
  ],
  parse: leadParser('effect.lead-gain-all', ['noun.plain-permanents'], true),
});

export const GAIN_RULES = [
  EFFECT_GAIN_KEYWORD,
  EFFECT_GAIN_KEYWORD_ALL,
  EFFECT_GAIN_KEYWORD_EACH,
  EFFECT_GAIN_KEYWORD_EACH_OF_THEM,
  EFFECT_GAIN_KEYWORD_EACH_OF_ANY_NUMBER_TARGETS,
  EFFECT_GAIN_KEYWORD_THOSE,
  EFFECT_LEAD_GRANTED_ABILITY,
  EFFECT_LEAD_GRANT_ABILITY_ALL,
  EFFECT_LEAD_GAIN,
  EFFECT_LEAD_GAIN_ALL,
];
