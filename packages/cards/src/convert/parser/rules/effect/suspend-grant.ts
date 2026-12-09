/**
 * Effect rules of the cards that exile a card with time counters and give it suspend (Kang Prime, Doom's Time Platform; CR 122.1, 702.62a, 702.62b). The sentences are one instruction, kept
 * together by the segmenter (`segment-suspend-grant.ts`): "that card" and "it" are the card the exile moved (CR 608.2c, 400.7).
 *
 * - `effect.exile-top-until-time-counters-suspend`: "Exile cards from the top of your library until you exile a nonland card. Put two time counters on that card. If it doesn't have suspend, it
 *   gains suspend." The engine's `exileUntilFound` (`onlyFound`), `addCounters` and a permanent `grantKeyword` of suspend on the card found.
 * - `effect.exile-with-time-counters-suspend`: "Exile target nonland card from your graveyard with two time counters on it. If it doesn't have suspend, it gains suspend." The exile rule's
 *   `exile`, then the same two effects on the card it moved.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrClause, IrNoun } from '../../ir/types';
import { positiveCount } from '../amount/index';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';
const NO_SUSPEND_GAINS = "if it doesn['’]t have suspend, it gains suspend";

const A_ID = 'effect.exile-top-until-time-counters-suspend';
const B_ID = 'effect.exile-with-time-counters-suspend';

/**
 * `effect.exile-top-until-time-counters-suspend`: the controller exiles cards from the top of their own library until a card of the kind named is exiled (the cards before it stay exiled),
 * puts the counters on that card and gives it suspend if it has none (CR 701.13, 122.1, 702.62a). Not read: another player's library, another counter, another place for the card, "may",
 * the sentence about suspend missing or changed, anything after it.
 */
export const EFFECT_EXILE_TOP_UNTIL_TIME_COUNTERS_SUSPEND = defineRule<Clauses>({
  id: A_ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 122.1 (Counters)',
    'CR 702.62a (Suspend)',
    'CR 702.62b (Suspend)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    "exile cards from the top of your library until you exile a nonland card. put two time counters on that card. if it doesn't have suspend, it gains suspend",
    "exile cards from the top of your library until you exile a creature card. put three time counters on that card. if it doesn't have suspend, it gains suspend",
  ],
  rejects: [
    'exile cards from the top of your library until you exile a nonland card',
    'exile cards from the top of your library until you exile a nonland card. put two time counters on that card',
    "exile cards from the top of your library until you exile a nonland card. put two charge counters on that card. if it doesn't have suspend, it gains suspend",
    "exile cards from the top of your library until you exile a nonland card. put two time counters on that card. if it doesn't have flying, it gains flying",
    "exile cards from the top of target player's library until you exile a nonland card. put two time counters on that card. if it doesn't have suspend, it gains suspend",
    "exile cards from the top of your library until you exile a nonland card. put two time counters on that card. if it doesn't have suspend, it gains suspend. draw a card",
    "exile cards from the top of your library until you exile a nonland card. put two time counters on it. if it doesn't have suspend, it gains suspend",
    "exile cards from the top of your library until you exile a nonland card. you may put two time counters on that card. if it doesn't have suspend, it gains suspend",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('exile cards from the top of your library until you exile '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      literal('. put '),
      spanned(positiveCount),
      pattern(new RegExp(` time counters? on that card\\. ${NO_SUSPEND_GAINS}${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, card, , count] = r.value;
    const amount: IrAmount = { kind: 'number', value: count.value, span: count.span };
    return {
      ok: true,
      value: [
        makeClause(
          A_ID,
          'exileTopUntilTimeSuspend',
          { card: { ...card, upTo: false, plural: false }, count: amount },
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.exile-with-time-counters-suspend`: the exile of a target (the exile rule reads it, now the nonland card of your graveyard too) with the counters on the card exiled, and suspend
 * for it if it has none (CR 406.1, 122.1, 702.62a). Two clauses: the exile, and the counters and suspend of the card it moved. Not read: a number of counters said without "time",
 * "it" other than the card exiled, no sentence about suspend, "up to", another sentence after it.
 */
export const EFFECT_EXILE_WITH_TIME_COUNTERS_SUSPEND = defineRule<Clauses>({
  id: B_ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 406.1 (Exile)',
    'CR 122.1 (Counters)',
    'CR 702.62a (Suspend)',
    'CR 702.62b (Suspend)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    "exile target nonland card from your graveyard with two time counters on it. if it doesn't have suspend, it gains suspend",
    "exile target creature card from your graveyard with three time counters on it. if it doesn't have suspend, it gains suspend",
  ],
  rejects: [
    'exile target nonland card from your graveyard with two time counters on it',
    "exile target nonland card from your graveyard with two charge counters on it. if it doesn't have suspend, it gains suspend",
    "exile target nonland card from your graveyard. if it doesn't have suspend, it gains suspend",
    "exile target nonland card from a graveyard with two time counters on it. if it doesn't have suspend, it gains suspend",
    "exile up to one target nonland card from your graveyard with two time counters on it. if it doesn't have suspend, it gains suspend",
    "exile target nonland card from your graveyard with two time counters on it. if it doesn't have flying, it gains flying",
    "exile target nonland card from your graveyard with two time counters on it. if it doesn't have suspend, it gains suspend. draw a card",
  ],
  parse: (ctx, pos) => {
    const exiled = family<Clauses>('effect', { only: ['effect.exile'] })(ctx, pos);
    if (!exiled.ok) return exiled;
    const [only, ...more] = exiled.value;
    if (only === undefined || more.length > 0) return fail(ctx, pos);
    const tail = sequence(
      literal(' with '),
      spanned(positiveCount),
      pattern(new RegExp(` time counters? on it\\. ${NO_SUSPEND_GAINS}${BOUNDARY}`, 'iu')),
    )(ctx, exiled.pos);
    if (!tail.ok) return fail(ctx, pos);
    const [, count] = tail.value;
    const amount: IrAmount = { kind: 'number', value: count.value, span: count.span };
    const span = { start: pos, end: tail.pos };
    const counters: IrClause = makeClause(B_ID, 'timeCountersSuspend', { count: amount }, span);
    return {
      ok: true,
      value: [{ ...only, span, rule: B_ID, connector: 'and' as const }, counters],
      pos: tail.pos,
    };
  },
});

export const SUSPEND_GRANT_EFFECT_RULES = [
  EFFECT_EXILE_WITH_TIME_COUNTERS_SUSPEND,
  EFFECT_EXILE_TOP_UNTIL_TIME_COUNTERS_SUSPEND,
];
