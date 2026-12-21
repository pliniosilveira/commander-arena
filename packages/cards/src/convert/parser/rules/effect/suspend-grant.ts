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
    // "Up to one target ..." is not read: the counters and suspend are said of a card that was exiled.
    const objects = only.args.objects;
    if (objects?.kind === 'noun' && objects.upTo) return fail(ctx, pos);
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

const C_ID = 'effect.may-exile-it-and-target-time-counters-suspend';

/**
 * `effect.may-exile-it-and-target-time-counters-suspend`: "You may exile it and put three time counters on it. If you do, exile up to one target creature and put three time counters on it.
 * Each card exiled this way that doesn't have suspend gains suspend." (CR 122.1, 702.62a, 702.62b, 603.10a, 608.2c): in a trigger about the permanent itself dying or leaving, the controller may
 * exile that card with the counters; when they do, the target creature is exiled with the counters too, and both cards gain suspend. Three sentences that `splitSentences` keeps together
 * (`segment-suspend-grant.ts`). The first count and the second are whole numbers; the target is the creature noun of the exile rule ("up to one" is the only count read). Not read: counters
 * of another kind, a count said without "time", no sentence about suspend, "that doesn't have" changed, a card other than "it" in the first sentence, anything after it.
 */
export const EFFECT_MAY_EXILE_IT_AND_TARGET_TIME_COUNTERS_SUSPEND = defineRule<Clauses>({
  id: C_ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 702.62a (Suspend)',
    'CR 702.62b (Suspend)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    "exile it and put three time counters on it. if you do, exile up to one target creature and put three time counters on it. each card exiled this way that doesn't have suspend gains suspend",
    "exile it and put two time counters on it. if you do, exile up to one target creature and put four time counters on it. each card exiled this way that doesn't have suspend gains suspend",
  ],
  rejects: [
    'exile it and put three time counters on it. if you do, exile up to one target creature and put three time counters on it',
    "exile it and put three charge counters on it. if you do, exile up to one target creature and put three time counters on it. each card exiled this way that doesn't have suspend gains suspend",
    "exile it and put three time counters on it. if you do, exile up to one target creature and put three charge counters on it. each card exiled this way that doesn't have suspend gains suspend",
    "exile it and put three time counters on it. if you do, exile target creature and put three time counters on it. each card exiled this way that doesn't have suspend gains suspend",
    "exile it and put three time counters on it. if you do, exile up to two target creatures and put three time counters on it. each card exiled this way that doesn't have suspend gains suspend",
    "exile it and put three time counters on it. if you do, exile up to one target creature and put three time counters on it. each card exiled this way that doesn't have flying gains flying",
    "exile it and put three time counters on it. if you do, exile up to one target creature and put three time counters on it. each card exiled this way that doesn't have suspend gains suspend. draw a card",
    "exile that card and put three time counters on it. if you do, exile up to one target creature and put three time counters on it. each card exiled this way that doesn't have suspend gains suspend",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('exile it and put '),
      spanned(positiveCount),
      literal(' time counters on it. if you do, exile up to one '),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      literal(' and put '),
      spanned(positiveCount),
      pattern(
        new RegExp(
          ` time counters? on it\\. each card exiled this way that doesn['’]t have suspend gains suspend${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, own, , target, , other] = r.value;
    // "up to one target ...": the noun was read after "up to one ", so it names one creature, which the rule makes optional.
    if (target.det !== 'target' || target.plural || target.count !== undefined) {
      return fail(ctx, pos);
    }
    const ownAmount: IrAmount = { kind: 'number', value: own.value, span: own.span };
    const otherAmount: IrAmount = { kind: 'number', value: other.value, span: other.span };
    return {
      ok: true,
      value: [
        makeClause(
          C_ID,
          'mayExileItAndTargetTimeSuspend',
          { own: ownAmount, count: otherAmount, target: { ...target, upTo: true } },
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

const D_ID = 'effect.exile-it-time-counters-gains-suspend';

/**
 * `effect.exile-it-time-counters-gains-suspend`: "exile it with three time counters on it and it gains suspend" (Epochrasite; CR 122.1, 702.62a, 603.10a, 608.2c): in a trigger about the
 * permanent itself dying, the card it became is exiled with the counters and gains suspend. Not read: another kind of counter, "you may", "that card", the suspend clause missing,
 * anything after it.
 */
export const EFFECT_EXILE_IT_TIME_COUNTERS_GAINS_SUSPEND = defineRule<Clauses>({
  id: D_ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 702.62a (Suspend)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'exile it with three time counters on it and it gains suspend',
    'exile it with a time counter on it and it gains suspend',
  ],
  rejects: [
    'exile it with three time counters on it',
    'exile it with three charge counters on it and it gains suspend',
    'exile that card with three time counters on it and it gains suspend',
    'exile it with three time counters on it and it gains flying',
    'exile it with three time counters on it and it gains suspend. draw a card',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('exile it with '),
      spanned(positiveCount),
      pattern(new RegExp(` time counters? on it and it gains suspend${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count] = r.value;
    const amount: IrAmount = { kind: 'number', value: count.value, span: count.span };
    return {
      ok: true,
      value: [
        makeClause(D_ID, 'exileItTimeSuspend', { count: amount }, { start: pos, end: r.pos }),
      ],
      pos: r.pos,
    };
  },
});

const E_ID = 'effect.put-time-counters-exiled-card-suspend';

/**
 * `effect.put-time-counters-exiled-card-suspend`: "Put four time counters on the exiled card. If it doesn't have suspend, it gains suspend." (Jhoira of the Ghitu; CR 122.1, 702.62a, 702.62b,
 * 400.7): in an activated ability whose cost exiled a card, that card in exile gets the counters and suspend, so it is suspended. The sentences are kept together by the segmenter
 * (`segment-suspend-grant.ts`). Not read: another kind of counter, "you may", "that card", the suspend clause missing, anything after it.
 */
export const EFFECT_PUT_TIME_COUNTERS_EXILED_CARD_SUSPEND = defineRule<Clauses>({
  id: E_ID,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 702.62a (Suspend)',
    'CR 702.62b (Suspend)',
    'CR 400.7 (General)',
  ],
  examples: [
    "put four time counters on the exiled card. if it doesn't have suspend, it gains suspend",
    'put a time counter on the exiled card. if it doesn’t have suspend, it gains suspend',
  ],
  rejects: [
    'put four time counters on the exiled card',
    "put four charge counters on the exiled card. if it doesn't have suspend, it gains suspend",
    "put four time counters on that card. if it doesn't have suspend, it gains suspend",
    "put four time counters on the exiled card. if it doesn't have suspend, it gains suspend. draw a card",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('put '),
      spanned(positiveCount),
      pattern(
        new RegExp(` time counters? on the exiled card\\. ${NO_SUSPEND_GAINS}${BOUNDARY}`, 'iu'),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count] = r.value;
    const amount: IrAmount = { kind: 'number', value: count.value, span: count.span };
    return {
      ok: true,
      value: [
        makeClause(
          E_ID,
          'timeCountersExiledSuspend',
          { count: amount },
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

export const SUSPEND_GRANT_EFFECT_RULES = [
  // Jhoira of the Ghitu (issue 1130).
  EFFECT_PUT_TIME_COUNTERS_EXILED_CARD_SUSPEND,
  // Epochrasite (issue 211).
  EFFECT_EXILE_IT_TIME_COUNTERS_GAINS_SUSPEND,
  EFFECT_MAY_EXILE_IT_AND_TARGET_TIME_COUNTERS_SUSPEND,
  EFFECT_EXILE_WITH_TIME_COUNTERS_SUSPEND,
  EFFECT_EXILE_TOP_UNTIL_TIME_COUNTERS_SUSPEND,
];
