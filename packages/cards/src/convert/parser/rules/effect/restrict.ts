/**
 * `effect.restrict`: a resolving spell or ability keeps one creature from blocking or from being
 * blocked for the turn, or makes it attack: "target creature can't be blocked this turn", "target
 * creature can't block this turn", "target creature attacks this turn if able" (CR 509.1b, 508.1d,
 * 611.2a: a rule-changing effect of a resolving spell or ability lasts as long as it says, here "this
 * turn", and ends in the cleanup step, CR 514.2). The restriction is not an ability of the creature,
 * so "loses all abilities" does not remove it (CR 613.11). Creatures that are targets: one, "up to one", and
 * since D-295 "one or two" and "up to two" or more (a slot of the engine with a minimum and a maximum of
 * targets, CR 601.2c; the engine's `restrict` takes the whole slot). An exact count ("two target creatures"), an
 * exception ("except by creatures with flying") and a quality of the target the noun rules do not read ("with
 * flying") are other lines and stay unread; "with power 3 or less" is read since stage P18 (D-111).
 */
import {
  chain,
  choice,
  fail,
  literal,
  map,
  pattern,
  refuseAt,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrArg, IrClause, IrDuration, IrNoun, IrRestrictionKind, Span } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { EXCEPT_BY_KIND } from '../static/restriction-words';
import { type Clauses, makeClause, single } from './operands';

const RULE = 'effect.restrict';

/**
 * The words after the subject, each with the restriction it says; "this turn" is the duration. One
 * creature "attacks", several "attack" (stage P15).
 */
const wordsFor = (plural: boolean): readonly (readonly [RegExp, IrRestrictionKind])[] => [
  [/ can['’]t be blocked this turn(?![\p{L}\p{N}])/iu, 'cantBeBlocked'],
  [/ can['’]t block this turn(?![\p{L}\p{N}])/iu, 'cantBlock'],
  [
    plural
      ? / attack this turn if able(?![\p{L}\p{N}])/iu
      : / attacks this turn if able(?![\p{L}\p{N}])/iu,
    'attacksEachCombat',
  ],
  // Issue 105 (Peema Aether-Seer): one creature "blocks", several "block".
  [
    plural
      ? / block this turn if able(?![\p{L}\p{N}])/iu
      : / blocks this turn if able(?![\p{L}\p{N}])/iu,
    'mustBlock',
  ],
  // Stage P49 (D-206, CR 509.1c): "must be blocked this turn if able".
  // "each combat this turn" (Anzrag) is the same requirement: it lasts the turn, so it holds in every combat of it.
  [/ must be blocked (?:each combat )?this turn if able(?![\p{L}\p{N}])/iu, 'mustBeBlocked'],
];

const tail = (plural: boolean) => {
  const words = wordsFor(plural);
  return map(
    spanned(pattern(new RegExp(words.map(([re]) => `(?:${re.source})`).join('|'), 'iu'))),
    ({ value, span }): { restriction: IrRestrictionKind; span: Span } => {
      const hit = words.find(([re]) => new RegExp(re.source, 'iu').test(value[0]));
      // The pattern is the union of the words, so one of them matched the text it read.
      return { restriction: hit?.[1] ?? 'cantBlock', span };
    },
  );
};

const THIS_TURN_DO_SO = pattern(/ this turn do so(?![\p{L}\p{N}])/iu);

const TAIL = tail(false);
const TAIL_ALL = tail(true);

/**
 * The creatures that are targets of a restriction (CR 115.1): one creature (a spell's "target" is a creature), "up to N" of them (CR 115.2) or "one
 * or two" (D-295, CR 601.2c). An exact count of two or more is not read, and neither is "up to that many" (a count a sacrifice before it made).
 */
/**
 * "target Goblin, Orc, or Pirate" (Corsairs of Umbar, CR 205.3m, 115.1): one target permanent of one of several creature types, which the noun rule reads as the `anyOf` of
 * one type each. No other quality, no number, no "up to".
 */
function isSubtypeList(n: IrNoun): boolean {
  const { raw: _raw, zone, anyOf, ...rest } = n.filter;
  return (
    n.det === 'target' &&
    !n.plural &&
    !n.upTo &&
    !n.other &&
    n.upToThatMany !== true &&
    n.minTargets === undefined &&
    zone === 'battlefield' &&
    anyOf !== undefined &&
    anyOf.length >= 2 &&
    anyOf.every(
      (m) =>
        m.subtypes?.length === 1 &&
        Object.entries(m).every(
          ([key, value]) => key === 'subtypes' || key === 'raw' || value === undefined,
        ),
    ) &&
    Object.values(rest).every((value) => value === undefined)
  );
}

/**
 * "X target creatures" (Open into Wonder, CR 107.3a, 601.2b-c): as many targets as the X announced for the spell, creatures and no other quality of the target slot beyond what the
 * noun rule reads; the lowering turns the count into the engine's `countX` (a spell's own text only).
 */
function isXCreatures(n: IrNoun): boolean {
  return (
    n.det === 'target' &&
    n.plural &&
    !n.upTo &&
    !n.other &&
    n.count?.kind === 'x' &&
    n.upToThatMany !== true &&
    n.minTargets === undefined &&
    n.filter.anyOf === undefined &&
    n.filter.types?.length === 1 &&
    n.filter.types[0] === 'creature'
  );
}

export const targetCreatures = refuseAt(
  family<IrNoun>('noun', {
    only: [
      'noun.target-permanent',
      'noun.target-creature-token',
      // Secret Tunnel (CR 115.1, 205.3m): "two target creatures you control that share a creature type".
      'noun.targets-share-creature-type',
    ],
  }),
  (n) =>
    isSubtypeList(n) ||
    isXCreatures(n) ||
    (n.shareCreatureType === true &&
      n.filter.anyOf === undefined &&
      n.filter.types?.length === 1 &&
      n.filter.types[0] === 'creature') ||
    ((!n.plural || n.minTargets !== undefined || n.upTo) &&
      n.upToThatMany !== true &&
      n.det === 'target' &&
      n.filter.anyOf === undefined &&
      n.filter.types?.length === 1 &&
      n.filter.types[0] === 'creature'),
  (_n, _ctx, start) => start,
);

export const EFFECT_RESTRICT = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['target', 'another', 'up', 'one', 'x', 'two', 'three'],
  cites: [
    'CR 509.1b (Declare Blockers Step)',
    'CR 508.1d (Declare Attackers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.11 (Interaction of Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    "target creature can't be blocked this turn",
    'target creature can’t be blocked this turn',
    "target creature can't block this turn",
    "target creature you don't control can't block this turn",
    'target creature attacks this turn if able',
    // Bessie, the Doctor's Roadster (CR 115.1, 109.5): a target other than the source.
    "another target creature can't be blocked this turn",
    "another target legendary creature can't be blocked this turn",
    'target creature blocks this turn if able',
    "target creature with power 3 or less can't be blocked this turn",
    // Quandrix Unlimited deck, group G (Deekah): a creature token.
    "target creature token can't be blocked this turn",
    // Hosts of Mordor deck, control group (Corsairs of Umbar): one target permanent of one of three creature types.
    "target Goblin, Orc, or Pirate can't be blocked this turn",
    // Stage P49 (D-206): "up to one target creature" (Key to the City).
    "up to one target creature can't be blocked this turn",
    // D-295 (CR 601.2c): the creatures of a slot of one to two, or of none to N.
    "one or two target creatures can't block this turn",
    "one or two target creatures can't be blocked this turn",
    'one or two target creatures attack this turn if able',
    "up to two target creatures can't block this turn",
    'up to two target creatures attack this turn if able',
    'one or two target creatures must be blocked this turn if able',
    // Open into Wonder (CR 107.3a, 601.2b): as many targets as the X of the spell.
    "X target creatures can't be blocked this turn",
    'X target creatures attack this turn if able',
    // Secret Tunnel (CR 115.1, 205.3m): two targets with a creature type in common.
    "Two target creatures you control that share a creature type can't be blocked this turn",
  ],
  rejects: [
    "target creature can't be blocked",
    "target creature can't block",
    "target creature can't be blocked until end of turn",
    "target creature can't be blocked this turn except by creatures with flying",
    "target Goblin, Orc, or Pirate can't be blocked",
    "target Goblin, Orc, or Pirate can't attack this turn",
    "target creature can't block this turn and draw a card",
    "target creature can't attack this turn",
    "target creatures can't block this turn",
    "two target creatures can't be blocked this turn",
    "X target creature can't be blocked this turn",
    "X target creatures can't attack this turn",
    'X target creatures attacks this turn if able',
    "X target creatures or planeswalkers can't be blocked this turn",
    "one or two target creatures can't attack this turn",
    'one or two target creatures attacks this turn if able',
    'up to two target creatures attacks this turn if able',
    'target creature attack this turn if able',
    'target creature block this turn if able',
    "one or two target creatures or planeswalkers can't block this turn",
    "up to that many target creatures can't block this turn",
    "target creature or planeswalker can't be blocked this turn",
    "target permanent can't block this turn",
    "target creature with power greater than 3 can't be blocked this turn",
    "target creature can't be blocked by more than one creature this turn",
    "~ can't be blocked this turn",
    "creatures you control can't be blocked this turn",
  ],
  parse: single(
    RULE,
    // The verb agrees with the number of creatures: "attacks" for one, "attack" for several (stage P15).
    chain(targetCreatures, (objects) =>
      map(objects.plural ? TAIL_ALL : TAIL, (tailed) => [objects, tailed] as const),
    ),
    ([objects, { restriction, span }]) => {
      const kind: IrArg = { kind: 'restrictionKind', restriction, span, rule: RULE };
      const duration: IrDuration = { kind: 'duration', scope: 'thisTurn', span, rule: RULE };
      return { verb: 'restrict', args: { objects, restriction: kind }, duration };
    },
  ),
});

/**
 * `effect.restrict-except`: "another target creature you control can't be blocked this turn except by Spirits" (Departed Deckhand, CR 509.1b, 611.2a): the engine's `restrict` of
 * `cantBeBlocked` with `blockers`, the creatures that can't block it (every creature that is not of the kind named). The creatures that are targets are those of `effect.restrict`;
 * the exception is one plural creature type with no other quality, as the static "can't be blocked except by Slivers" says it.
 */
export const EFFECT_RESTRICT_EXCEPT = defineRule<Clauses>({
  id: `${RULE}-except`,
  family: 'effect',
  leading: ['target', 'up', 'one', 'another'],
  cites: [
    'CR 509.1b (Declare Blockers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.11 (Interaction of Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    "another target creature you control can't be blocked this turn except by Spirits",
    "target creature can't be blocked this turn except by Pirates",
    'target creature can’t be blocked this turn except by Spirits',
  ],
  rejects: [
    "target creature can't be blocked this turn except by creatures with flying",
    "target creature can't be blocked this turn except by Spirit",
    "target creature can't be blocked this turn except by black Spirits",
    "target creature can't be blocked this turn except by",
    "target creature can't be blocked except by Spirits",
    "target creature can't block this turn except by Spirits",
    "target creature can't be blocked this turn except by Spirits and draw a card",
    "~ can't be blocked this turn except by Spirits",
  ],
  parse: single(
    `${RULE}-except`,
    chain(targetCreatures, (objects) =>
      map(
        spanned(sequence(pattern(/ can['’]t be blocked this turn except by /iu), EXCEPT_BY_KIND)),
        (tailed) => [objects, tailed] as const,
      ),
    ),
    ([objects, { value, span }]) => {
      const kind: IrArg = {
        kind: 'restrictionKind',
        restriction: 'cantBeBlocked',
        blockers: value[1],
        span,
        rule: `${RULE}-except`,
      };
      const duration: IrDuration = {
        kind: 'duration',
        scope: 'thisTurn',
        span,
        rule: `${RULE}-except`,
      };
      return { verb: 'restrict', args: { objects, restriction: kind }, duration };
    },
  ),
});

/**
 * `effect.restrict-except-haste`: "target creature with haste can't be blocked this turn except by creatures with haste" (Speed, Young Avenger, CR 509.1b, 702.10, 611.2a): the
 * engine's `restrict` of `cantBeBlocked` with `blockers`, the creatures that can't block it (every creature without haste, read as the blockers are declared). The creatures that are
 * targets are those of `effect.restrict`, or the source of the ability or "it" (Gingerbrute: "{1}: ~ can't be blocked this turn except by creatures with haste"). Not read: another
 * keyword ("except by creatures with flying" has its own static rule), "except by creature", a missing "this turn", a rider after the exception.
 */
export const EFFECT_RESTRICT_EXCEPT_HASTE = defineRule<Clauses>({
  id: `${RULE}-except-haste`,
  family: 'effect',
  leading: ['target', 'up', 'one', 'another', '~', 'it'],
  cites: [
    'CR 509.1b (Declare Blockers Step)',
    'CR 702.10 (Haste)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.11 (Interaction of Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    "target creature with haste can't be blocked this turn except by creatures with haste",
    'target creature can’t be blocked this turn except by creatures with haste',
    "another target creature you control can't be blocked this turn except by creatures with haste",
    // Gingerbrute (CR 509.1b, 702.10): the source of the ability, or "it", as `effect.restrict-self` reads them.
    "~ can't be blocked this turn except by creatures with haste",
    "it can't be blocked this turn except by creatures with haste",
  ],
  rejects: [
    "target creature can't be blocked this turn except by creatures with flying",
    "target creature can't be blocked this turn except by creature with haste",
    "target creature can't be blocked this turn except by creatures with haste.",
    "target creature can't be blocked except by creatures with haste",
    "target creature can't block this turn except by creatures with haste",
    "target creature can't be blocked this turn except by creatures with haste and draw a card",
    "target creature can't be blocked this turn except by creatures with first strike",
    "~ can't be blocked except by creatures with haste",
    "~ can't be blocked this turn except by creatures with flying",
    "its can't be blocked this turn except by creatures with haste",
  ],
  parse: single(
    `${RULE}-except-haste`,
    chain(
      choice(targetCreatures, family<IrNoun>('noun', { only: ['noun.self', 'noun.it'] })),
      (objects) =>
        map(
          spanned(
            pattern(
              /(?: can['’]t be blocked this turn except by creatures with haste)(?![\p{L}\p{N}])/iu,
            ),
          ),
          (tailed) => [objects, tailed] as const,
        ),
    ),
    ([objects, { span }]) => {
      const kind: IrArg = {
        kind: 'restrictionKind',
        restriction: 'cantBeBlocked',
        blockers: { types: ['creature'], notKeywords: ['haste'], raw: 'creatures with haste' },
        span,
        rule: `${RULE}-except-haste`,
      };
      const duration: IrDuration = {
        kind: 'duration',
        scope: 'thisTurn',
        span,
        rule: `${RULE}-except-haste`,
      };
      return { verb: 'restrict', args: { objects, restriction: kind }, duration };
    },
  ),
});

/**
 * `effect.restrict-all`: "creatures your opponents control attack this turn if able", "creatures
 * you control can't be blocked this turn" (CR 509.1b, 508.1d, 611.2a, 611.2c: the creatures are those
 * the words describe when the effect begins, and a creature that comes later is not affected). Every
 * creature of a group; "creatures" and no other type, and no quality of the group the noun rules do
 * not read ("creatures without flying", "creatures with power 3 or less").
 */
export const EFFECT_RESTRICT_ALL = defineRule<Clauses>({
  id: 'effect.restrict-all',
  family: 'effect',
  leading: ['creatures'],
  cites: [
    'CR 509.1b (Declare Blockers Step)',
    'CR 508.1d (Declare Attackers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'creatures your opponents control attack this turn if able',
    "creatures you control can't be blocked this turn",
    'creatures your opponents control can’t block this turn',
    'creatures you control attack this turn if able',
    // Prismari deck, group 2 (D-656, CR 201.2): every creature with the card's own name.
    "creatures named ~ can't be blocked this turn",
    'creatures named ~ attack this turn if able',
  ],
  rejects: [
    "creatures named Bob can't be blocked this turn",
    "creature named ~ can't be blocked this turn",
    'creatures your opponents control attacks this turn if able',
    "creatures you control can't be blocked",
    "creatures you control can't be blocked until end of turn",
    "creatures you control can't be blocked this turn and draw a card",
    "other creatures you control can't be blocked this turn",
    "artifacts you control can't be blocked this turn",
    "creatures you control can't attack this turn",
    "target creatures can't block this turn",
    "creature you control can't be blocked this turn",
  ],
  parse: single(
    `${RULE}-all`,
    sequence(
      refuseAt(
        family<IrNoun>('noun', { only: ['noun.plain-permanents', 'noun.creatures-named-self'] }),
        (n) =>
          n.plural &&
          n.det === 'each' &&
          n.filter.anyOf === undefined &&
          n.filter.subtypes === undefined &&
          n.filter.types?.length === 1 &&
          n.filter.types[0] === 'creature',
        (_n, _ctx, start) => start,
      ),
      TAIL_ALL,
    ),
    ([objects, { restriction, span }]) => {
      const kind: IrArg = { kind: 'restrictionKind', restriction, span, rule: `${RULE}-all` };
      const duration: IrDuration = {
        kind: 'duration',
        scope: 'thisTurn',
        span,
        rule: `${RULE}-all`,
      };
      return { verb: 'restrict', args: { objects, restriction: kind }, duration };
    },
  ),
});

/**
 * `effect.restrict-self`: "~ can't be blocked this turn", "it can't be blocked this turn" (stage P29, CR 509.1b, 611.2a):
 * the same effect as `effect.restrict` on the source of the ability or on "it", the permanent a sentence before it
 * named ("Put a +1/+1 counter on ~. It can't be blocked this turn."). The permanent is on the battlefield when the effect
 * resolves, or the effect finds nothing (CR 608.2b).
 */
export const EFFECT_RESTRICT_SELF = defineRule<Clauses>({
  id: `${RULE}-self`,
  family: 'effect',
  leading: ['~', 'it'],
  cites: [
    'CR 509.1b (Declare Blockers Step)',
    'CR 508.1d (Declare Attackers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.11 (Interaction of Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    "~ can't be blocked this turn",
    "it can't be blocked this turn",
    "It can't be blocked this turn",
    '~ can’t block this turn',
    '~ attacks this turn if able',
  ],
  rejects: [
    "~ can't be blocked",
    "~ can't be blocked until end of turn",
    "~ can't be blocked this turn except by creatures with flying",
    "~ can't be blocked this turn and draw a card",
    "~ can't attack this turn",
    "its can't be blocked this turn",
    "target creature can't be blocked this turn",
    "creatures you control can't be blocked this turn",
  ],
  parse: single(
    `${RULE}-self`,
    sequence(family<IrNoun>('noun', { only: ['noun.self', 'noun.it'] }), TAIL),
    ([objects, { restriction, span }]) => {
      const kind: IrArg = { kind: 'restrictionKind', restriction, span, rule: `${RULE}-self` };
      const duration: IrDuration = {
        kind: 'duration',
        scope: 'thisTurn',
        span,
        rule: `${RULE}-self`,
      };
      return { verb: 'restrict', args: { objects, restriction: kind }, duration };
    },
  ),
});

/**
 * `effect.restrict-combat`: "That token attacks this combat if able." (issue 144, CR 508.1d, 506.1, 611.2a): the requirement of one combat phase for the permanent the instruction
 * before it named (the token a "create" made, "it", or the source): the engine's `restrict` of `attacksEachCombat` with the duration `thisCombat`, which ends with the combat. One creature:
 * "those tokens attack this combat if able" is another line and stays unread.
 */
export const EFFECT_RESTRICT_COMBAT = defineRule<Clauses>({
  id: `${RULE}-combat`,
  family: 'effect',
  leading: ['that', '~', 'it'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 506.1 (General)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'That token attacks this combat if able',
    'that token attacks this combat if able',
    '~ attacks this combat if able',
    'It attacks this combat if able',
  ],
  rejects: [
    'That token attacks this combat',
    'That token attack this combat if able',
    'That token attacks this turn if able',
    'That token attacks each combat if able',
    'That token blocks this combat if able',
    'That token can’t block this combat',
    'Those tokens attack this combat if able',
    'That creature attacks this combat if able',
    'Its attacks this combat if able',
    'That token attacks this combat if able and draws a card',
  ],
  parse: single(
    `${RULE}-combat`,
    sequence(
      family<IrNoun>('noun', { only: ['noun.that-token', 'noun.self', 'noun.it'] }),
      spanned(pattern(/ attacks this combat if able(?![\p{L}\p{N}])/iu)),
    ),
    ([objects, { span }]) => {
      const kind: IrArg = {
        kind: 'restrictionKind',
        restriction: 'attacksEachCombat',
        span,
        rule: `${RULE}-combat`,
      };
      const duration: IrDuration = {
        kind: 'duration',
        scope: 'thisCombat',
        span,
        rule: `${RULE}-combat`,
      };
      return { verb: 'restrict', args: { objects, restriction: kind }, duration };
    },
  ),
});

/**
 * `effect.restrict-next-combat`: "That creature attacks during its controller's next combat phase if able." (Sizzling Soloist, CR 508.1d, 506.1, 611.2a, 611.2c): the requirement of the next
 * combat phase of the creature's controller for the creature the sentence before it named ("that creature"): the engine's `restrict` of `attacksEachCombat` with the duration
 * `untilItsControllersNextCombat`. One creature. Not read: another subject, "this turn", "each combat", "its owner's", a plural.
 */
export const EFFECT_RESTRICT_NEXT_COMBAT = defineRule<Clauses>({
  id: `${RULE}-next-combat`,
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 506.1 (General)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    "That creature attacks during its controller's next combat phase if able",
    'that creature attacks during its controller’s next combat phase if able',
    "that permanent attacks during its controller's next combat phase if able",
  ],
  rejects: [
    "That creature attacks during its controller's next combat phase",
    "That creature attack during its controller's next combat phase if able",
    "That creature attacks during its owner's next combat phase if able",
    "That creature attacks during its controller's next turn if able",
    'That creature attacks during your next combat phase if able',
    "That creature attacks during its controller's next combat phase if able and draws a card",
    "That token attacks during its controller's next combat phase if able",
    "Those creatures attack during their controller's next combat phase if able",
  ],
  parse: single(
    `${RULE}-next-combat`,
    sequence(
      family<IrNoun>('noun', { only: ['noun.that-object'] }),
      spanned(
        pattern(/\sattacks during its controller['’]s next combat phase if able(?![\p{L}\p{N}])/iu),
      ),
    ),
    ([objects, { span }]) => {
      const kind: IrArg = {
        kind: 'restrictionKind',
        restriction: 'attacksEachCombat',
        span,
        rule: `${RULE}-next-combat`,
      };
      const duration: IrDuration = {
        kind: 'duration',
        scope: 'untilItsControllersNextCombat',
        span,
        rule: `${RULE}-next-combat`,
      };
      return { verb: 'restrict', args: { objects, restriction: kind }, duration };
    },
  ),
});

/**
 * `effect.restrict-target-next-combat`: "Target creature an opponent controls attacks during its controller's next combat phase if able." (Trench Behemoth, CR 508.1d, 506.1, 611.2a,
 * 611.2c): the same requirement as `effect.restrict-next-combat` on a creature the ability targets (the engine's `restrict` of `attacksEachCombat`, `untilItsControllersNextCombat`,
 * which reads the creature's controller as the effect resolves). Not read: a group, "this turn", "each combat", "its owner's", another duration, a second instruction.
 */
export const EFFECT_RESTRICT_TARGET_NEXT_COMBAT = defineRule<Clauses>({
  id: `${RULE}-target-next-combat`,
  family: 'effect',
  leading: ['target', 'up', 'one'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 506.1 (General)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    "target creature attacks during its controller's next combat phase if able",
    "Target creature an opponent controls attacks during its controller's next combat phase if able",
    'target creature an opponent controls attacks during its controller’s next combat phase if able',
  ],
  rejects: [
    "target creature attacks during its controller's next combat phase",
    "target creature attack during its controller's next combat phase if able",
    "target creature attacks during its owner's next combat phase if able",
    "target creature attacks during its controller's next turn if able",
    'target creature attacks during your next combat phase if able',
    "target creature attacks during its controller's next combat phase if able and draw a card",
    "target creatures attack during their controller's next combat phase if able",
    "target creature or planeswalker attacks during its controller's next combat phase if able",
  ],
  parse: single(
    `${RULE}-target-next-combat`,
    sequence(
      satisfy(targetCreatures, (n) => !n.plural),
      spanned(
        pattern(
          /\sattacks during its controller['’]s next combat phase if able(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
        ),
      ),
    ),
    ([objects, { span }]) => {
      const kind: IrArg = {
        kind: 'restrictionKind',
        restriction: 'attacksEachCombat',
        span,
        rule: `${RULE}-target-next-combat`,
      };
      const duration: IrDuration = {
        kind: 'duration',
        scope: 'untilItsControllersNextCombat',
        span,
        rule: `${RULE}-target-next-combat`,
      };
      return { verb: 'restrict', args: { objects, restriction: kind }, duration };
    },
  ),
});

/** `effect.restrict-those`: "They block this turn if able" binds to the plural creature group the prior instruction named. */
export const EFFECT_RESTRICT_THOSE = defineRule<Clauses>({
  id: `${RULE}-those`,
  family: 'effect',
  leading: ['they'],
  cites: [
    'CR 509.1b (Declare Blockers Step)',
    'CR 611.2c (Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: ['They block this turn if able'],
  rejects: ['They block if able', 'They block this turn'],
  parse: single(
    `${RULE}-those`,
    sequence(family<IrNoun>('noun', { only: ['noun.they'] }), TAIL_ALL),
    ([objects, { restriction, span }]) => {
      const kind: IrArg = { kind: 'restrictionKind', restriction, span, rule: `${RULE}-those` };
      const duration: IrDuration = {
        kind: 'duration',
        scope: 'thisTurn',
        span,
        rule: `${RULE}-those`,
      };
      return { verb: 'restrict', args: { objects, restriction: kind }, duration };
    },
  ),
});

/**
 * `effect.restrict-that`: "That creature can't be blocked this turn." (Trygon Prime; CR 509.1b, 611.2a, 608.2c): the same restriction as `effect.restrict` on the creature an earlier
 * sentence of the text chose, not a target of its own. One creature, with the verb of one creature and "this turn". Not read: a plural ("those creatures", `effect.restrict-those`), a
 * token noun, another restriction than the ones of `effect.restrict`, a missing "this turn".
 */
export const EFFECT_RESTRICT_THAT = defineRule<Clauses>({
  id: `${RULE}-that`,
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 509.1b (Declare Blockers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    "That creature can't be blocked this turn",
    'That creature can’t be blocked this turn',
    "that creature can't block this turn",
    'that creature attacks this turn if able',
  ],
  rejects: [
    "That permanent can't be blocked this turn",
    "That creature can't be blocked",
    "That creature can't be blocked until end of turn",
    "That creature can't be blocked this turn and you draw a card",
    "Those creatures can't be blocked this turn",
    'That creature attack this turn if able',
    "That creature can't attack this turn",
    "That creature can't be blocked this turn except by creatures with flying",
  ],
  parse: single(
    `${RULE}-that`,
    sequence(
      satisfy(
        family<IrNoun>('noun', { only: ['noun.that-object'] }),
        (n) => !n.plural && /^that creature$/iu.test(n.filter.raw ?? ''),
      ),
      TAIL,
    ),
    ([objects, { restriction, span }]) => {
      const kind: IrArg = { kind: 'restrictionKind', restriction, span, rule: `${RULE}-that` };
      const duration: IrDuration = {
        kind: 'duration',
        scope: 'thisTurn',
        span,
        rule: `${RULE}-that`,
      };
      return { verb: 'restrict', args: { objects, restriction: kind }, duration };
    },
  ),
});

/**
 * `effect.restrict-while-controlling`: "up to one target creature can't block for as long as you control ~" (stage P45, D-197, CR 509.1b, 611.2b,
 * 613.11): the same effect as `effect.restrict` with the duration of an ability of a permanent, which does nothing when the permanent is not on the
 * battlefield under its controller's control as the ability resolves and ends, for good, as that stops being so. One creature (a target; "up to one"
 * chooses none or one as the ability goes on the stack), and "can't block" or "can't be blocked". The other restrictions, the plural and a duration
 * of another permanent ("for as long as you control a Dragon") are other lines and stay unread.
 */
export const EFFECT_RESTRICT_WHILE_CONTROLLING = defineRule<Clauses>({
  id: `${RULE}-while-controlling`,
  family: 'effect',
  leading: ['target', 'up'],
  cites: [
    'CR 509.1b (Declare Blockers Step)',
    'CR 611.2b (Continuous Effects)',
    'CR 613.11 (Interaction of Continuous Effects)',
  ],
  examples: [
    "up to one target creature can't block for as long as you control ~",
    'up to one target creature can’t block for as long as you control ~',
    "target creature can't block for as long as you control ~",
    "target creature can't be blocked for as long as you control ~",
    "up to one target creature can't be blocked for as long as you control ~",
    "target creature an opponent controls can't block for as long as you control ~",
  ],
  rejects: [
    "up to one target creature can't block for as long as you control",
    "up to one target creature can't block for as long as you control a Dragon",
    "up to one target creature can't block for as long as ~ remains tapped",
    "up to one target creature can't block this turn",
    "up to one target creature can't attack for as long as you control ~",
    'up to one target creature attacks each combat if able for as long as you control ~',
    "up to two target creatures can't block for as long as you control ~",
    "target creatures can't block for as long as you control ~",
    "target permanent can't block for as long as you control ~",
    "target creature or planeswalker can't block for as long as you control ~",
    "~ can't block for as long as you control ~",
    "creatures you control can't block for as long as you control ~",
    "up to one target creature can't block for as long as you control ~ and draw a card",
  ],
  parse: single(
    `${RULE}-while-controlling`,
    sequence(
      refuseAt(
        family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
        (n) =>
          !n.plural &&
          n.det === 'target' &&
          n.filter.anyOf === undefined &&
          n.filter.types?.length === 1 &&
          n.filter.types[0] === 'creature',
        (_n, _ctx, start) => start,
      ),
      spanned(
        pattern(/ can['’]t (block|be blocked) for as long as you control ~(?![\p{L}\p{N}])/iu),
      ),
    ),
    ([objects, { value, span }]) => {
      const restriction: IrRestrictionKind =
        value[1]?.toLowerCase() === 'block' ? 'cantBlock' : 'cantBeBlocked';
      const kind: IrArg = {
        kind: 'restrictionKind',
        restriction,
        span,
        rule: `${RULE}-while-controlling`,
      };
      const duration: IrDuration = {
        kind: 'duration',
        scope: 'whileYouControlSelf',
        span,
        rule: `${RULE}-while-controlling`,
      };
      return { verb: 'restrict', args: { objects, restriction: kind }, duration };
    },
  ),
});

/**
 * `effect.restrict-attack-block`: "target creature can't attack or block this turn" (Endbringer, issue 115; CR 508.1a, 509.1a, 611.2a, 514.2): two restrictions of the same
 * creatures for the turn (or "until your next turn", Kaito, Dancing Shadow, CR 500.1), the engine's `restrict` of `cantAttack` and of `cantBlock`. Both clauses share the one noun, so a chosen target is one target (CR 115.1). The creatures
 * are those of `effect.restrict`. A restriction declared on a creature already attacking or blocking changes nothing of that combat (the ruling: CR 508.1a and 509.1a are read
 * only as attackers and blockers are declared).
 */
export const EFFECT_RESTRICT_ATTACK_BLOCK = defineRule<Clauses>({
  id: `${RULE}-attack-block`,
  family: 'effect',
  leading: ['target', 'up', 'one'],
  cites: [
    'CR 508.1a (Declare Attackers Step)',
    'CR 509.1a (Declare Blockers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    "target creature can't attack or block this turn",
    'target creature can’t attack or block this turn',
    "target creature an opponent controls can't attack or block this turn",
    "up to one target creature can't attack or block this turn",
    "up to two target creatures can't attack or block this turn",
    // Kaito, Dancing Shadow (CR 611.2a, 500.1): until the next turn of the controller of the effect begins.
    "up to one target creature can't attack or block until your next turn",
  ],
  rejects: [
    "target creature can't attack or block",
    "target creature can't attack or block until end of turn",
    "target creature can't attack or block until your next end step",
    "target creature can't block or attack this turn",
    "target creature can't attack or block this turn and draw a card",
    "target creatures can't attack or block this turn",
    "two target creatures can't attack or block this turn",
    "target permanent can't attack or block this turn",
    "~ can't attack or block this turn",
    "creatures you control can't attack or block this turn",
  ],
  parse: (ctx, pos) => {
    const rule = `${RULE}-attack-block`;
    const r = chain(targetCreatures, (objects) =>
      map(
        spanned(
          pattern(/ can['’]t attack or block (this turn|until your next turn)(?![\p{L}\p{N}])/iu),
        ),
        (tailed) => [objects, tailed] as const,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [objects, { span, value: m }] = r.value;
    const duration: IrDuration = {
      kind: 'duration',
      scope: /^this turn$/iu.test(m[1] ?? '') ? 'thisTurn' : 'untilYourNextTurn',
      span,
      rule,
    };
    const clause = (restriction: IrRestrictionKind): IrClause => ({
      ...makeClause(
        rule,
        'restrict',
        { objects, restriction: { kind: 'restrictionKind', restriction, span, rule } },
        { start: pos, end: r.pos },
      ),
      duration,
    });
    return {
      ok: true,
      value: [{ ...clause('cantAttack'), connector: 'and' }, clause('cantBlock')],
      pos: r.pos,
    };
  },
});

/**
 * `effect.restrict-self-and-target`: "~ and up to one other target creature you control can't be blocked this turn" (Lockjaw, CR 509.1b, 611.2a, 115.1): the permanent itself and the
 * creatures of one target slot can't be blocked for the turn, as two instructions of the same text, `effect.restrict` for each. Only "can't be blocked", the source first, and a slot that
 * leaves the source out ("other"). Not read: another restriction, "and" with a second source word, a slot with no "other", a missing "this turn".
 */
export const EFFECT_RESTRICT_SELF_AND_TARGET = defineRule<Clauses>({
  id: `${RULE}-self-and-target`,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 509.1b (Declare Blockers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 115.1 (Targets)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    "~ and up to one other target creature you control can't be blocked this turn",
    "~ and another target creature you control can't be blocked this turn",
    '~ and up to one other target creature you control can’t be blocked this turn',
  ],
  rejects: [
    "~ and up to one other target creature you control can't block this turn",
    "~ and up to one target creature you control can't be blocked this turn",
    "~ and up to one other target creature you control can't be blocked",
    "~ and up to one other target creature you control can't be blocked this turn and draw a card",
    "~ can't be blocked this turn",
    "up to one other target creature you control and ~ can't be blocked this turn",
    "~ and creatures you control can't be blocked this turn",
  ],
  parse: (ctx, pos) => {
    const rule = `${RULE}-self-and-target`;
    const r = sequence(
      spanned(literal('~')),
      literal(' and '),
      targetCreatures,
      spanned(pattern(/ can['’]t be blocked this turn(?![\p{L}\p{N}])/iu)),
    )(ctx, pos);
    if (!r.ok) return r;
    const [self, , target, tail] = r.value;
    // The target slot names the other creature: "other" or "another" (the permanent itself is the first subject).
    if (!target.other && target.otherTarget !== true) return fail(ctx, pos);
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: self.span,
      rule,
    };
    const kind: IrArg = {
      kind: 'restrictionKind',
      restriction: 'cantBeBlocked',
      span: tail.span,
      rule,
    };
    const duration: IrDuration = { kind: 'duration', scope: 'thisTurn', span: tail.span, rule };
    const first = makeClause(rule, 'restrict', { objects: subject, restriction: kind }, self.span);
    const second = makeClause(rule, 'restrict', { objects: target, restriction: kind }, tail.span);
    return {
      ok: true,
      value: [
        { ...first, duration, connector: 'and' },
        { ...second, duration },
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.restrict-blocked-by`: "that creature can't be blocked by creatures with power 2 or less this turn" (Bright-Palm, Soul Awakener; CR 509.1b, 611.2a): the engine's `restrict`
 * of `cantBeBlocked` with `blockers`, the creatures of the kind named, which are read as blockers are declared. The subject is a target creature, the source or "it" / "that creature".
 * The kind has no controller of its own. Not read: "except by" (its own rules), a missing "this turn".
 */
export const EFFECT_RESTRICT_BLOCKED_BY = defineRule<Clauses>({
  id: `${RULE}-blocked-by`,
  family: 'effect',
  leading: ['target', 'up', 'one', 'another', '~', 'it', 'that'],
  cites: [
    'CR 509.1b (Declare Blockers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    "target creature can't be blocked by creatures with power 2 or less this turn",
    "that creature can't be blocked by creatures with power 2 or less this turn",
    "~ can't be blocked by creatures with power 3 or greater this turn",
  ],
  rejects: [
    "target creature can't be blocked by creatures with power 2 or less",
    "target creature can't be blocked by creatures you control this turn",
    "target creature can't be blocked by this turn",
    "target creature can't block creatures with power 2 or less this turn",
  ],
  parse: single(
    `${RULE}-blocked-by`,
    chain(
      choice(
        targetCreatures,
        family<IrNoun>('noun', { only: ['noun.self', 'noun.it', 'noun.that-object'] }),
      ),
      (objects) =>
        map(
          spanned(
            sequence(
              pattern(/ can['’]t be blocked by /iu),
              satisfy(
                map(permanentPhrase(true, 'all'), withoutZone),
                (filter) => filter.controller === undefined,
              ),
              pattern(/ this turn(?![\p{L}\p{N}])/iu),
            ),
          ),
          (tailed) => [objects, tailed] as const,
        ),
    ),
    ([objects, { value, span }]) => {
      const kind: IrArg = {
        kind: 'restrictionKind',
        restriction: 'cantBeBlocked',
        blockers: value[1],
        span,
        rule: `${RULE}-blocked-by`,
      };
      const duration: IrDuration = {
        kind: 'duration',
        scope: 'thisTurn',
        span,
        rule: `${RULE}-blocked-by`,
      };
      return { verb: 'restrict', args: { objects, restriction: kind }, duration };
    },
  ),
});

/**
 * `effect.all-able-block-target`: "All creatures able to block target creature this turn do so." (Taunting Challenge, Alluring Scent, Bloodscent; CR 509.1c, 611.2a): until end of turn
 * the target creature has the requirement that every creature able to block it does (the engine's `restrict` of `mustBeBlockedByAll`). One target creature; the duration is "this turn".
 * Not read: another count of targets, no duration, "until end of turn", a creature that is not a target, a condition.
 */
export const EFFECT_ALL_ABLE_BLOCK_TARGET = defineRule<Clauses>({
  id: 'effect.all-able-block-target',
  family: 'effect',
  leading: ['all'],
  cites: [
    'CR 509.1c (Declare Blockers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'all creatures able to block target creature this turn do so',
    'all creatures able to block target creature you control this turn do so',
  ],
  rejects: [
    'all creatures able to block target creature do so',
    'all creatures able to block target creature this turn do so and draw a card',
    'all creatures able to block target creature until end of turn do so',
    'all creatures able to block two target creatures this turn do so',
    'all creatures able to block that creature this turn do so',
    'all creatures able to block ~ this turn do so',
    'creatures able to block target creature this turn do so',
    'all creatures able to block target creatures this turn do so',
  ],
  parse: single(
    'effect.all-able-block-target',
    map(
      sequence(literal('all creatures able to block '), targetCreatures, spanned(THIS_TURN_DO_SO)),
      ([, objects, tail]) => [objects, tail.span] as const,
    ),
    ([objects, span]) => {
      const kind: IrArg = {
        kind: 'restrictionKind',
        restriction: 'mustBeBlockedByAll',
        span,
        rule: 'effect.all-able-block-target',
      };
      const duration: IrDuration = {
        kind: 'duration',
        scope: 'thisTurn',
        span,
        rule: 'effect.all-able-block-target',
      };
      return { verb: 'restrict', args: { objects, restriction: kind }, duration };
    },
  ),
});

export const RESTRICT_RULES = [
  EFFECT_ALL_ABLE_BLOCK_TARGET,
  EFFECT_RESTRICT_BLOCKED_BY,
  // Before `effect.restrict`, whose words are a prefix of these.
  EFFECT_RESTRICT_EXCEPT,
  EFFECT_RESTRICT_EXCEPT_HASTE,
  EFFECT_RESTRICT_ATTACK_BLOCK,
  EFFECT_RESTRICT,
  EFFECT_RESTRICT_ALL,
  EFFECT_RESTRICT_SELF,
  EFFECT_RESTRICT_SELF_AND_TARGET,
  EFFECT_RESTRICT_THOSE,
  EFFECT_RESTRICT_THAT,
  EFFECT_RESTRICT_COMBAT,
  EFFECT_RESTRICT_NEXT_COMBAT,
  EFFECT_RESTRICT_TARGET_NEXT_COMBAT,
  EFFECT_RESTRICT_WHILE_CONTROLLING,
];
