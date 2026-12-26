/**
 * Effect rules of time travel and of the time counter cards of Doctor Who (CR 701.56a, 702.62b): time travel, the mana of a permanent's time counters, the look at as many cards as it has
 * counters, the attack that counts suspended cards, the shuffle of graveyard and hand and the creature that loses a block and becomes a type. The reminder text is stripped before the parser reads.
 */
import { choice, literal, map, pattern, quiet, sequence } from '../../combinators';
import type { IrAmount, IrManaSpec, IrNoun, Span } from '../../ir/types';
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

/** The sentence about suspend of the cards that exile with time counters (CR 702.62a). */
const NO_SUSPEND = "if it doesn['’]t have suspend, it gains suspend";

const UNTIL_IT_ID = 'effect.exile-top-until-it-time-counters-suspend';

/**
 * `effect.exile-top-until-it-time-counters-suspend`: "exile cards from the top of your library until you exile a nonland card. Put three time counters on it. If it doesn't have suspend, it
 * gains suspend." (The Tenth Doctor; CR 701.13, 122.1, 702.62a): the words of `effect.exile-top-until-time-counters-suspend` with "it" for "that card".
 */
export const EFFECT_EXILE_TOP_UNTIL_IT_SUSPEND = defineRule<Clauses>({
  id: UNTIL_IT_ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.13 (Exile)', 'CR 122.1 (Counters)', 'CR 702.62a (Suspend)'],
  examples: [
    "exile cards from the top of your library until you exile a nonland card. put three time counters on it. if it doesn't have suspend, it gains suspend",
  ],
  rejects: [
    "exile cards from the top of your library until you exile a nonland card. put three time counters on that card. if it doesn't have suspend, it gains suspend",
    'exile cards from the top of your library until you exile a nonland card. put three time counters on it',
  ],
  parse: single(
    UNTIL_IT_ID,
    sequence(
      literal('exile cards from the top of your library until you exile '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      literal('. put '),
      spanned(positiveCount),
      spanned(pattern(new RegExp(` time counters? on it\\. ${NO_SUSPEND}${BOUNDARY}`, 'iu'))),
    ),
    ([, card, , count]) => {
      const amount: IrAmount = { kind: 'number', value: count.value, span: count.span };
      return {
        verb: 'exileTopUntilTimeSuspend',
        args: { card: { ...card, upTo: false, plural: false }, count: amount },
      };
    },
  ),
});

const REVEAL_ID = 'effect.reveal-until-exile-time-counters-suspend';

/**
 * `effect.reveal-until-exile-time-counters-suspend`: "reveal cards from the top of your library until you reveal a nonland card with mana value 3 or greater. Exile that card with three time
 * counters on it. If it doesn't have suspend, it gains suspend. Put the rest of the revealed cards on the bottom of your library in a random order." (Sibylline Soothsayer; CR 701.20, 702.62a,
 * 401.4).
 */
export const EFFECT_REVEAL_UNTIL_EXILE_TIME_SUSPEND = defineRule<Clauses>({
  id: REVEAL_ID,
  family: 'effect',
  leading: ['reveal'],
  cites: ['CR 701.20 (Reveal)', 'CR 702.62a (Suspend)', 'CR 401.4 (Library)'],
  examples: [
    "reveal cards from the top of your library until you reveal a nonland card with mana value 3 or greater. exile that card with three time counters on it. if it doesn't have suspend, it gains suspend. put the rest of the revealed cards on the bottom of your library in a random order",
  ],
  rejects: [
    'reveal cards from the top of your library until you reveal a nonland card with mana value 3 or greater. exile that card with three time counters on it',
    "reveal cards from the top of your library until you reveal a nonland card with mana value 3 or greater. exile that card with three time counters on it. if it doesn't have suspend, it gains suspend. put the rest of the revealed cards on the bottom of your library in any order",
  ],
  parse: single(
    REVEAL_ID,
    sequence(
      literal('reveal cards from the top of your library until you reveal '),
      family<IrNoun>('noun', { only: ['noun.library-card-mana-value-bound'] }),
      literal('. exile that card with '),
      spanned(positiveCount),
      spanned(
        pattern(
          new RegExp(
            ` time counters? on it\\. ${NO_SUSPEND}\\. put the rest of the revealed cards on the bottom of your library in a random order${BOUNDARY}`,
            'iu',
          ),
        ),
      ),
    ),
    ([, card, , count]) => {
      const amount: IrAmount = { kind: 'number', value: count.value, span: count.span };
      return { verb: 'revealUntilTimeSuspend', args: { card, count: amount } };
    },
  ),
});

const PARTING_ID = 'effect.exile-top-time-counters-by-mana-value';

/**
 * `effect.exile-top-time-counters-by-mana-value`: "exile the top five cards of your library. For each nonland card exiled this way, put a number of time counters on that card equal to its mana
 * value. If it doesn't have suspend, it gains suspend." (The Parting of the Ways; CR 701.13, 122.1, 702.62a, 202.3).
 */
export const EFFECT_EXILE_TOP_TIME_BY_MANA_VALUE = defineRule<Clauses>({
  id: PARTING_ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.13 (Exile)', 'CR 202.3 (Mana Value)', 'CR 702.62a (Suspend)'],
  examples: [
    "exile the top five cards of your library. for each nonland card exiled this way, put a number of time counters on that card equal to its mana value. if it doesn't have suspend, it gains suspend",
  ],
  rejects: [
    'exile the top five cards of your library. for each nonland card exiled this way, put a number of time counters on that card equal to its mana value',
    "exile the top five cards of your library. for each card exiled this way, put a number of time counters on that card equal to its mana value. if it doesn't have suspend, it gains suspend",
  ],
  parse: single(
    PARTING_ID,
    sequence(
      literal('exile the top '),
      spanned(positiveCount),
      spanned(
        pattern(
          new RegExp(
            ` cards of your library\\. for each nonland card exiled this way, put a number of time counters on that card equal to its mana value\\. ${NO_SUSPEND}${BOUNDARY}`,
            'iu',
          ),
        ),
      ),
    ),
    ([, count]) => {
      const amount: IrAmount = { kind: 'number', value: count.value, span: count.span };
      return { verb: 'exileTopTimeByManaValue', args: { count: amount } };
    },
  ),
});

const HAND_ID = 'effect.may-exile-hand-card-time-counters-suspend';

/**
 * `effect.may-exile-hand-card-time-counters-suspend`: "exile a card from your hand with a number of time counters on it equal to its mana value. If it doesn't have suspend, it gains
 * suspend." (The Eleventh Doctor; CR 701.13, 122.1, 702.62a, 202.3).
 */
export const EFFECT_MAY_EXILE_HAND_TIME_SUSPEND = defineRule<Clauses>({
  id: HAND_ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.13 (Exile)', 'CR 202.3 (Mana Value)', 'CR 702.62a (Suspend)'],
  examples: [
    "exile a card from your hand with a number of time counters on it equal to its mana value. if it doesn't have suspend, it gains suspend",
  ],
  rejects: [
    'exile a card from your hand with a number of time counters on it equal to its mana value',
    "exile a nonland card from your hand with a number of time counters on it equal to its mana value. if it doesn't have suspend, it gains suspend",
  ],
  parse: single(
    HAND_ID,
    spanned(
      pattern(
        new RegExp(
          `exile a card from your hand with a number of time counters on it equal to its mana value\\. ${NO_SUSPEND}${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    () => ({ verb: 'mayExileHandCardTimeSuspend', args: {} }),
  ),
});

const WEDDING_ID = 'effect.draw-may-exile-hand-both-time-counters-suspend';

/**
 * `effect.draw-may-exile-hand-both-time-counters-suspend`: "draw two cards, then you may exile a nonland card from your hand with a number of time counters on it equal to its mana value. Then
 * target opponent does the same. Cards exiled this way that don't have suspend gain suspend." (The Wedding of River Song; CR 121.1, 202.3, 702.62a, 608.2c): "does the same" is the
 * two cards and the exile, by the target opponent.
 */
export const EFFECT_WEDDING = defineRule<Clauses>({
  id: WEDDING_ID,
  family: 'effect',
  leading: ['draw'],
  cites: ['CR 121.1 (Drawing a Card)', 'CR 202.3 (Mana Value)', 'CR 702.62a (Suspend)'],
  examples: [
    "draw two cards, then you may exile a nonland card from your hand with a number of time counters on it equal to its mana value. then target opponent does the same. cards exiled this way that don't have suspend gain suspend",
  ],
  rejects: [
    'draw two cards, then you may exile a nonland card from your hand with a number of time counters on it equal to its mana value. then target opponent does the same',
  ],
  parse: single(
    WEDDING_ID,
    sequence(
      literal('draw '),
      spanned(positiveCount),
      spanned(
        pattern(
          new RegExp(
            ` cards, then you may exile a nonland card from your hand with a number of time counters on it equal to its mana value\\. then target opponent does the same\\. cards exiled this way that don['’]t have suspend gain suspend${BOUNDARY}`,
            'iu',
          ),
        ),
      ),
    ),
    ([, count]) => {
      const amount: IrAmount = { kind: 'number', value: count.value, span: count.span };
      return { verb: 'drawMayExileHandBothTimeSuspend', args: { count: amount } };
    },
  ),
});

const BEAUTY_ID = 'effect.exile-top-play-time-counters-on-suspend';

/**
 * `effect.exile-top-play-time-counters-on-suspend`: "exile the top three cards of your library. You may play those cards until end of turn. Put four time counters on each of those cards that
 * has suspend." (Ecstatic Beauty; CR 701.13, 601.2, 122.1, 702.62a).
 */
export const EFFECT_EXILE_TOP_PLAY_TIME_ON_SUSPEND = defineRule<Clauses>({
  id: BEAUTY_ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.13 (Exile)', 'CR 122.1 (Counters)', 'CR 702.62a (Suspend)'],
  examples: [
    'exile the top three cards of your library. you may play those cards until end of turn. put four time counters on each of those cards that has suspend',
  ],
  rejects: [
    'exile the top three cards of your library. you may play those cards until end of turn. put four time counters on each of those cards',
    'exile the top three cards of your library. you may play those cards until your next turn. put four time counters on each of those cards that has suspend',
  ],
  parse: single(
    BEAUTY_ID,
    sequence(
      literal('exile the top '),
      spanned(positiveCount),
      literal(' cards of your library. you may play those cards until end of turn. put '),
      spanned(positiveCount),
      spanned(
        pattern(
          new RegExp(` time counters on each of those cards that has suspend${BOUNDARY}`, 'iu'),
        ),
      ),
    ),
    ([, count, , time]) => {
      const amount = (v: { value: number; span: Span }): IrAmount => ({
        kind: 'number',
        value: v.value,
        span: v.span,
      });
      return {
        verb: 'exileTopPlayTimeOnSuspend',
        args: { count: amount(count), time: amount(time) },
      };
    },
  ),
});

const REMOVE_ID = 'effect.remove-that-many-time-counters-suspended';

/**
 * `effect.remove-that-many-time-counters-suspended`: "choose a suspended card you own and remove that many time counters from it" (Amy Pond; CR 702.62b, 122.1): in a trigger of combat damage,
 * "that many" is the damage dealt.
 */
export const EFFECT_REMOVE_THAT_MANY_TIME_FROM_SUSPENDED = defineRule<Clauses>({
  id: REMOVE_ID,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 702.62b (Suspend)', 'CR 122.1 (Counters)'],
  examples: ['choose a suspended card you own and remove that many time counters from it'],
  rejects: [
    'choose a suspended card you own and remove a time counter from it',
    'choose a suspended card and remove that many time counters from it',
  ],
  parse: single(
    REMOVE_ID,
    spanned(
      pattern(
        new RegExp(
          `choose a suspended card you own and remove that many time counters from it${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    () => ({ verb: 'removeThatManyTimeFromSuspended', args: {} }),
  ),
});

const SELF_EXILE_ID = 'effect.exile-it-time-counters-suspend';

/**
 * `effect.exile-it-time-counters-suspend`: "exile it with three time counters on it. It gains suspend." (Rory Williams; CR 701.13, 122.1, 702.62a): in the cast trigger of the spell
 * itself, "it" is the spell.
 */
export const EFFECT_EXILE_IT_TIME_SUSPEND = defineRule<Clauses>({
  id: SELF_EXILE_ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.13 (Exile)', 'CR 122.1 (Counters)', 'CR 702.62a (Suspend)'],
  examples: ['exile it with three time counters on it. it gains suspend'],
  rejects: ['exile it with three time counters on it', 'exile it. it gains suspend'],
  parse: single(
    SELF_EXILE_ID,
    sequence(
      literal('exile '),
      family<IrNoun>('noun', { only: ['noun.it'] }),
      literal(' with '),
      spanned(positiveCount),
      spanned(pattern(new RegExp(` time counters? on it\\. it gains suspend${BOUNDARY}`, 'iu'))),
    ),
    ([, target, , count]) => {
      const amount: IrAmount = { kind: 'number', value: count.value, span: count.span };
      return { verb: 'exileSelfSpellTimeSuspend', args: { target, count: amount } };
    },
  ),
});

const BOE_ID = 'effect.cast-suspend-card-paying-suspend-cost';

/**
 * `effect.cast-suspend-card-paying-suspend-cost`: "you may cast a spell with suspend from your hand. If you do, pay its suspend cost rather than its mana cost." (The Face of Boe; CR 118.9,
 * 702.62a, 608.2g).
 */
export const EFFECT_CAST_SUSPEND_FOR_SUSPEND_COST = defineRule<Clauses>({
  id: BOE_ID,
  family: 'effect',
  leading: ['you', 'cast'],
  cites: ['CR 118.9 (Costs)', 'CR 702.62a (Suspend)', 'CR 608.2g (Resolving Spells and Abilities)'],
  examples: [
    'cast a spell with suspend from your hand. if you do, pay its suspend cost rather than its mana cost',
  ],
  rejects: [
    'cast a spell with suspend from your hand',
    'cast a spell with flashback from your hand. if you do, pay its suspend cost rather than its mana cost',
  ],
  parse: single(
    BOE_ID,
    spanned(
      pattern(
        new RegExp(
          `(?:you may )?cast a spell with suspend from your hand\\. if you do, pay its suspend cost rather than its mana cost${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    () => ({ verb: 'castSuspendCard', args: {} }),
  ),
});

const CLOCK_ID = 'effect.change-counter-on-permanent-or-suspended';

/**
 * `effect.change-counter-on-permanent-or-suspended`: "choose a counter on target permanent or suspended card. Remove that counter from that permanent or card or put another of those counters
 * on it." (Clockspinning; CR 115.1, 122.1, 608.2d, 702.62b).
 */
export const EFFECT_CHANGE_COUNTER_PERMANENT_OR_SUSPENDED = defineRule<Clauses>({
  id: CLOCK_ID,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 115.1 (Targets)', 'CR 122.1 (Counters)', 'CR 702.62b (Suspend)'],
  examples: [
    'choose a counter on target permanent or suspended card. remove that counter from that permanent or card or put another of those counters on it',
  ],
  rejects: [
    'choose a counter on target permanent. remove that counter from that permanent or card or put another of those counters on it',
    'choose a counter on target permanent or suspended card. remove that counter from that permanent or card',
  ],
  parse: single(
    CLOCK_ID,
    spanned(
      pattern(
        new RegExp(
          `choose a counter on target permanent or suspended card\\. remove that counter from that permanent or card or put another of those counters on it${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    () => ({ verb: 'changeCounterOnPermanentOrSuspended', args: {} }),
  ),
});

export const TIME_EFFECT_RULES = [
  EFFECT_TIME_TRAVEL,
  EFFECT_ADD_MANA_TIME_COUNTERS,
  EFFECT_LOOK_TOP_X_BOUNDED_BATTLEFIELD,
  EFFECT_TIME_COUNTER_FOR_SUSPENDED_AND_TIMED,
  EFFECT_SHUFFLE_GRAVEYARD_AND_HAND,
  EFFECT_CANT_BLOCK_AND_BECOMES_SUBTYPE,
  EFFECT_EXILE_TOP_UNTIL_IT_SUSPEND,
  EFFECT_REVEAL_UNTIL_EXILE_TIME_SUSPEND,
  EFFECT_EXILE_TOP_TIME_BY_MANA_VALUE,
  EFFECT_MAY_EXILE_HAND_TIME_SUSPEND,
  EFFECT_WEDDING,
  EFFECT_EXILE_TOP_PLAY_TIME_ON_SUSPEND,
  EFFECT_REMOVE_THAT_MANY_TIME_FROM_SUSPENDED,
  EFFECT_EXILE_IT_TIME_SUSPEND,
  EFFECT_CAST_SUSPEND_FOR_SUSPEND_COST,
  EFFECT_CHANGE_COUNTER_PERMANENT_OR_SUSPENDED,
];
