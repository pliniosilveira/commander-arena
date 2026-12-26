/**
 * Effect rules of time travel and of the time counter cards of Doctor Who (CR 701.56a, 702.62b): time travel, the mana of a permanent's time counters, the look at as many cards as it has
 * counters, the attack that counts suspended cards, the shuffle of graveyard and hand and the creature that loses a block and becomes a type. The reminder text is stripped before the parser reads.
 */
import { choice, literal, map, pattern, quiet, sequence } from '../../combinators';
import type { IrAmount, IrManaSpec, IrNoun } from '../../ir/types';
import { positiveCount } from '../amount/index';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

const TIME_ID = 'effect.time-travel';

export const EFFECT_TIME_TRAVEL = defineRule<Clauses>({
  id: TIME_ID,
  family: 'effect',
  leading: ['time'],
  cites: ['CR 701.56a (Time Travel)', 'CR 122.1 (Counters)'],
  examples: ['time travel', 'time travel three times', 'time travel twice'],
  rejects: ['time travels', 'time travel it', 'time travel X times', 'time travel target creature'],
  parse: single(
    TIME_ID,
    choice(
      map(
        sequence(literal('time travel '), spanned(positiveCount), literal(' times')),
        ([, times]) => times.value,
      ),
      map(spanned(pattern(new RegExp(`time travel twice${BOUNDARY}`, 'iu'))), () => 2),
      map(
        spanned(pattern(new RegExp(`time travel${BOUNDARY}(?! (?:it|X|target))`, 'iu'))),
        () => 1,
      ),
    ),
    (times) => ({
      verb: 'timeTravel',
      args: {
        times: { kind: 'number', value: times, span: { start: 0, end: 0 } },
      },
    }),
  ),
});

const MANA_ID = 'effect.add-mana-time-counters';

/** `~` as the permanent itself. */
function self(rule: string, start: number): IrNoun {
  return {
    kind: 'noun',
    det: 'self',
    filter: { raw: '~' },
    upTo: false,
    plural: false,
    other: false,
    span: { start, end: start + 1 },
    rule,
  };
}

/** `effect.add-mana-time-counters`: "Add an amount of {C} equal to the number of time counters on ~." (CR 122.1, 605.3b): that much colorless mana, read as the ability is activated. */
export const EFFECT_ADD_MANA_TIME_COUNTERS = defineRule<Clauses>({
  id: MANA_ID,
  family: 'effect',
  leading: ['add'],
  cites: ['CR 122.1 (Counters)', 'CR 605.3b (Mana Abilities)'],
  examples: ['add an amount of {C} equal to the number of time counters on ~'],
  rejects: [
    'add an amount of {C} equal to the number of charge counters on ~',
    'add an amount of {G} equal to the number of time counters on ~',
    'add an amount of {C} equal to the number of time counters on it',
  ],
  parse: single(
    MANA_ID,
    spanned(
      pattern(
        new RegExp(
          `add an amount of \\{C\\} equal to the number of time counters on ~${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    ({ span }) => {
      const what: IrManaSpec['what'] = { kind: 'symbols', symbols: ['C'] };
      const times: IrAmount = {
        kind: 'countersOn',
        of: self(MANA_ID, span.start),
        counter: 'time',
        span,
      };
      return {
        verb: 'addMana',
        args: { mana: { kind: 'manaSpec', what, span, rule: MANA_ID }, times },
      };
    },
  ),
});

const LOOK_ID = 'effect.look-top-x-may-put-bounded-battlefield';

/**
 * `effect.look-top-x-may-put-bounded-battlefield`: "look at the top X cards of your library, where X is the number of time counters on ~. You may put a nonland permanent card with mana value
 * 3 or less from among them onto the battlefield. Put the rest on the bottom of your library in a random order." (CR 401.2, 401.4, 202.3): as the unbounded rule reads it, with a mana value
 * limit on the card taken. Not read: a plain number of cards, the rest elsewhere or in any order, a card put into the hand or tapped.
 */
export const EFFECT_LOOK_TOP_X_BOUNDED_BATTLEFIELD = defineRule<Clauses>({
  id: LOOK_ID,
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 401.4 (Library)', 'CR 202.3 (Mana Value)'],
  examples: [
    'look at the top X cards of your library, where X is the number of time counters on ~. you may put a nonland permanent card with mana value 3 or less from among them onto the battlefield. put the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'look at the top X cards of your library, where X is the number of time counters on ~. you may put a nonland permanent card from among them onto the battlefield. put the rest on the bottom of your library in a random order',
    'look at the top three cards of your library. you may put a nonland permanent card with mana value 3 or less from among them onto the battlefield. put the rest on the bottom of your library in a random order',
    'look at the top X cards of your library, where X is the number of time counters on ~. you may put a nonland permanent card with mana value 3 or less from among them onto the battlefield. put the rest on the bottom of your library in any order',
  ],
  parse: single(
    LOOK_ID,
    sequence(
      literal('look at the top x cards of your library, '),
      family<IrAmount>('amount', { only: ['amount.where-x'] }),
      literal('. you may put '),
      family<IrNoun>('noun', { only: ['noun.library-card-mana-value-bound'] }),
      spanned(
        pattern(
          new RegExp(
            ` from among them onto the battlefield\\. put the rest on the bottom of your library in a random order${BOUNDARY}`,
            'iu',
          ),
        ),
      ),
    ),
    ([, count, , take, tail]) => {
      // The cards looked at are the library's already, so the noun's zone says nothing more.
      const { zone: _zone, ...filter } = take.filter;
      return {
        verb: 'lookTopXMayPutBattlefield',
        args: {
          count,
          take: { ...take, filter },
          randomOrder: { kind: 'flag' as const, value: true, span: tail.span, rule: LOOK_ID },
        },
      };
    },
  ),
});

const ROSE_ID = 'effect.time-counter-for-each-suspended-and-timed';

/**
 * `effect.time-counter-for-each-suspended-and-timed`: "put a time counter on it for each suspended card you own and each other permanent you control with a time counter on it" (Rose Tyler;
 * CR 702.62b, 122.1): in a trigger of the permanent itself, "it" is it, and the number is the suspended cards of the controller plus the other permanents they control with a time counter.
 */
export const EFFECT_TIME_COUNTER_FOR_SUSPENDED_AND_TIMED = defineRule<Clauses>({
  id: ROSE_ID,
  family: 'effect',
  leading: ['put'],
  cites: ['CR 702.62b (Suspend)', 'CR 122.1 (Counters)'],
  examples: [
    'put a time counter on it for each suspended card you own and each other permanent you control with a time counter on it',
  ],
  rejects: [
    'put a time counter on it for each suspended card you own',
    'put a time counter on it for each suspended card you own and each permanent you control with a time counter on it',
    'put a time counter on target creature for each suspended card you own and each other permanent you control with a time counter on it',
  ],
  parse: single(
    ROSE_ID,
    spanned(
      pattern(
        new RegExp(
          `put a time counter on it for each suspended card you own and each other permanent you control with a time counter on it${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    () => ({ verb: 'timeCounterForSuspendedAndTimed', args: {} }),
  ),
});

const SHUFFLE_ID = 'effect.shuffle-graveyard-and-hand';

/** `effect.shuffle-graveyard-and-hand`: "shuffle your graveyard and hand into your library" (CR 701.24, 400.3): the words of `effect.shuffle-hand-and-graveyard` with the zones the other way round. */
export const EFFECT_SHUFFLE_GRAVEYARD_AND_HAND = defineRule<Clauses>({
  id: SHUFFLE_ID,
  family: 'effect',
  leading: ['shuffle'],
  cites: ['CR 701.24 (Shuffle)', 'CR 402.1 (Hand)', 'CR 404.1 (Graveyard)'],
  examples: ['shuffle your graveyard and hand into your library'],
  rejects: [
    'shuffle your hand and graveyard into your library',
    'shuffle your graveyard and hand into their library',
  ],
  parse: single(
    SHUFFLE_ID,
    spanned(literal('shuffle your graveyard and hand into your library')),
    () => ({ verb: 'shuffleHandAndGraveyardIn', args: {} }),
  ),
});

const BLOCK_ID = 'effect.cant-block-and-becomes-subtype';

/**
 * `effect.cant-block-and-becomes-subtype`: "target creature can't block this turn and becomes a Coward in addition to its other types until end of turn" (Coward; CR 509.1b, 205.1b, 613.1d):
 * both said of the one target. Not read: another restriction, no "in addition", another duration.
 */
export const EFFECT_CANT_BLOCK_AND_BECOMES_SUBTYPE = defineRule<Clauses>({
  id: BLOCK_ID,
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 509.1b (Declare Blockers Step)',
    'CR 205.1b (Card Types)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    "target creature can't block this turn and becomes a Coward in addition to its other types until end of turn",
  ],
  rejects: [
    "target creature can't block this turn",
    "target creature can't block this turn and becomes a Coward until end of turn",
    "target creature can't attack this turn and becomes a Coward in addition to its other types until end of turn",
  ],
  parse: single(
    BLOCK_ID,
    sequence(
      quiet(family<IrNoun>('noun', { only: ['noun.target-permanent'] })),
      spanned(
        pattern(
          new RegExp(
            ` can['’]t block this turn and becomes an? (~|[A-Z][a-z]+) in addition to its other types until end of turn${BOUNDARY}`,
            'u',
          ),
        ),
      ),
    ),
    ([target, tail]) => ({
      verb: 'cantBlockAndBecomesSubtype',
      args: {
        target,
        subtype: {
          kind: 'name' as const,
          name: tail.value[1] ?? '',
          span: tail.span,
          rule: BLOCK_ID,
        },
      },
    }),
  ),
});

export const TIME_EFFECT_RULES = [
  EFFECT_TIME_TRAVEL,
  EFFECT_ADD_MANA_TIME_COUNTERS,
  EFFECT_LOOK_TOP_X_BOUNDED_BATTLEFIELD,
  EFFECT_TIME_COUNTER_FOR_SUSPENDED_AND_TIMED,
  EFFECT_SHUFFLE_GRAVEYARD_AND_HAND,
  EFFECT_CANT_BLOCK_AND_BECOMES_SUBTYPE,
];
