/**
 * Taking the special actions of Suspend, Foretell and Plot (CR 116.2f, 116.2h, 702.62a, 702.143a, 702.170a, D-128).
 *
 * A special action does not use the stack (CR 116.1): the player pays the cost and the card is exiled at once, and
 * the player keeps priority. The cost is mana, so the action asks for it with a `payMana` decision (purpose
 * `suspend` or `foretell`, the card in the hand as `source`) exactly as an attack tax is paid (D-125): `payAuto` or
 * `payManual` pays and takes the action; `cancel` takes nothing, and nothing has happened, so it gives priority back.
 * A cost of {0} (Suspend 4-{0}) needs no payment and the action is taken at once.
 * "Suspend X" (CR 107.3d) first asks for X, a `chooseX` decision of purpose `suspend` from 1 up (`cancel` takes the action back), then the payment with that X as generic mana.
 *
 * - Suspend: the card goes to exile face up with N time counters (`suspended` event, then the `counterAdded` event).
 *   Its upkeep and cast abilities are found from there (`rules/later-triggers.ts`).
 * - Foretell: the card goes to exile face down, and remembers the turn it was foretold in (`GameObject.foretoldTurn`):
 *   it may be cast from there for its foretell cost in a later turn. The `foretold` event says nothing about the card.
 * - Ignoring a search lock (CR 116.2d, Leonin Arbiter): nothing moves; the turn log remembers who ignores which permanent until end of turn (`searchLockIgnored` event).
 * - Plot: the card goes to exile face up, and remembers the turn it was plotted in (`GameObject.plottedTurn`): it may be cast from there for free, at sorcery timing, in a later turn.
 */
import type { ObjectId, SeatId } from '../ids';
import type { ChooseXDecision, PayManaDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { getObject, patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { faceOf } from './legality';
import { applyPaymentPlan, payableSources, planFor } from './mana-engine';
import { type ManualTap, payByTapping } from './pay-manual';
import { grantPriority, priorityOptions } from './priority';
import { fail, ok, type Result } from './result';
import { setPending } from './set-pending';
import {
  canForetell,
  canIgnoreSearchLock,
  canPlot,
  canSuspend,
  foretellActionCost,
  ignoreLockSymbols,
  largestSuspendX,
  plotSymbols,
  suspendOf,
  suspendSymbols,
} from './special-legality';
import { withX, xSymbolCount } from './x-value';
import { moveObject } from './zones';

export type SpecialKind = 'suspend' | 'foretell' | 'plot' | 'ignoreSearchLock';

/** The mana of the action: the suspend cost of the card, {2} (CR 702.143a), or what a search lock asks (CR 116.2d). */
function costOf(
  state: GameState,
  seat: SeatId,
  kind: SpecialKind,
  object: ObjectId,
  byManaCost: boolean,
): readonly string[] {
  if (kind === 'ignoreSearchLock') return ignoreLockSymbols(state, seat, object) ?? [];
  if (kind === 'foretell') return foretellActionCost(state, getObject(state, object).owner);
  if (kind === 'plot') return plotSymbols(state, getObject(state, object), byManaCost) ?? [];
  return suspendSymbols(state, getObject(state, object)) ?? [];
}

function allowed(
  state: GameState,
  seat: SeatId,
  kind: SpecialKind,
  object: ObjectId,
  byManaCost: boolean,
): boolean {
  if (kind === 'ignoreSearchLock') return canIgnoreSearchLock(state, seat, object);
  const obj = state.objects[object];
  if (obj === undefined) return false;
  if (kind === 'plot') return canPlot(state, seat, obj, byManaCost);
  return kind === 'suspend' ? canSuspend(state, seat, obj) : canForetell(state, seat, obj);
}

/**
 * The player chose the special action: asks for the payment, or takes the action at once when it costs nothing.
 * `isOffered` has checked the choice against the priority options; the legality is checked again here, as the
 * state is the one the options were listed from.
 */
export function beginSpecialAction(
  state: GameState,
  seat: SeatId,
  kind: SpecialKind,
  object: ObjectId,
  byManaCost = false,
): Result {
  if (!allowed(state, seat, kind, object, byManaCost)) {
    return fail(
      kind === 'ignoreSearchLock'
        ? 'You cannot pay to ignore that now'
        : kind === 'suspend'
          ? 'That card cannot be suspended now'
          : kind === 'plot'
            ? 'That card cannot be plotted now'
            : 'That card cannot be foretold now',
    );
  }
  const symbols = costOf(state, seat, kind, object, byManaCost);
  if (kind === 'suspend' && suspendIsX(state, object)) {
    const face = faceOf(state, getObject(state, object));
    return ok(
      setPending(state, {
        kind: 'chooseX',
        seat,
        source: object,
        sourceName: face?.name ?? '',
        sourceOracleText: face?.oracleText ?? '',
        purpose: 'suspend',
        min: 1,
        max: largestSuspendX(state, seat, symbols),
        perX: { mana: xSymbolCount(symbols), life: 0 },
      }),
      [],
    );
  }
  return askSpecialPayment(state, seat, kind, object, symbols, 0);
}

function suspendIsX(state: GameState, object: ObjectId): boolean {
  return suspendOf(faceOf(state, getObject(state, object)))?.count === 'X';
}

/** The cost is known (`symbols`; the X of a suspend X already paid as generic mana): pays it, or takes the action at once when it costs nothing. */
function askSpecialPayment(
  state: GameState,
  seat: SeatId,
  kind: SpecialKind,
  object: ObjectId,
  symbols: readonly string[],
  x: number,
): Result {
  if (symbols.length === 0)
    return takeSpecialAction({ ...state, pending: null }, seat, kind, object, [], x);
  const decision: Omit<PayManaDecision, 'id'> = {
    kind: 'payMana',
    seat,
    source: object,
    totalCost: symbols,
    manaSources: payableSources(state, seat),
    purpose: kind,
    ...(x > 0 ? { suspendX: x } : {}),
  };
  return ok(setPending(state, decision), []);
}

/** The answer to the X of a suspend cost (CR 107.3d): `cancel` gives priority back with nothing announced or paid; a value (checked against the decision's range) asks for the payment. */
export function answerSuspendX(
  state: GameState,
  seat: SeatId,
  d: ChooseXDecision,
  action: { readonly kind: 'cancel' } | { readonly kind: 'chooseX'; readonly value: number },
): Result {
  const open = { ...state, pending: null };
  if (action.kind === 'cancel') {
    return ok(
      setPending(open, { kind: 'priority', seat, options: priorityOptions(open, seat) }),
      [],
    );
  }
  if (!allowed(open, seat, 'suspend', d.source, false))
    return fail('That card cannot be suspended now');
  const symbols = costOf(open, seat, 'suspend', d.source, false);
  return askSpecialPayment(
    open,
    seat,
    'suspend',
    d.source,
    withX(symbols, action.value),
    action.value,
  );
}

/**
 * The answer to the payment of a special action. `cancel` gives priority back with the same options (nothing was paid
 * or moved); a payment that does not cover the cost changes nothing and the question stays.
 */
export function answerSpecialPayment(
  state: GameState,
  seat: SeatId,
  d: PayManaDecision & { readonly purpose: SpecialKind },
  action:
    | { readonly kind: 'cancel' }
    | { readonly kind: 'payAuto' }
    | { readonly kind: 'payManual'; readonly taps: readonly ManualTap[] },
): Result {
  const kind = d.purpose;
  if (action.kind === 'cancel') {
    const open = { ...state, pending: null };
    return ok(
      setPending(open, { kind: 'priority', seat, options: priorityOptions(open, seat) }),
      [],
    );
  }
  const symbols = d.totalCost;
  // CR 106.6: mana restricted to foretelling may pay the cost of the foretell action.
  const spendTarget =
    kind === 'foretell'
      ? { ability: true as const, foretell: true as const }
      : { ability: true as const };
  let paid: { state: GameState; events: GameEvent[] };
  if (action.kind === 'payManual') {
    const r = payByTapping(state, seat, symbols, spendTarget, action.taps);
    if ('error' in r) return fail(r.error);
    paid = r;
  } else {
    const plan = planFor(state, seat, symbols, spendTarget);
    if (plan === null) return fail('You cannot pay that cost');
    paid = applyPaymentPlan(state, seat, plan, plan.lifePaid);
  }
  return takeSpecialAction(
    { ...paid.state, pending: null },
    seat,
    kind,
    d.source,
    paid.events,
    d.suspendX ?? 0,
  );
}

/** The cost is paid: exile the card (CR 702.62a, 702.143a; CR 702.170f: from the zone it is in, the hand or the top of the library), then the player gets priority again (CR 116.1). */
function takeSpecialAction(
  state: GameState,
  seat: SeatId,
  kind: SpecialKind,
  object: ObjectId,
  paidEvents: readonly GameEvent[],
  x: number,
): Result {
  if (kind === 'ignoreSearchLock') return ignoreSearchLock(state, seat, object, paidEvents);
  const moved = moveObject(state, { object, to: 'exile' });
  if (moved.kind !== 'done' || moved.newObject === null)
    return fail('The card could not be exiled');
  const card = moved.newObject;
  const events: GameEvent[] = [...paidEvents, ...moved.events];
  let next = moved.state;
  if (kind === 'suspend') {
    const printed = suspendOf(faceOf(next, getObject(next, card)))?.count ?? 0;
    const count = printed === 'X' ? x : printed;
    next = patchObject(next, card, { counters: { time: count } });
    events.push({ kind: 'suspended', seat, object: card, count });
    events.push({ kind: 'counterAdded', object: card, counter: 'time', count });
  } else if (kind === 'plot') {
    // CR 702.170a-c: the card is exiled face up and becomes a plotted card.
    next = patchObject(next, card, { plottedTurn: next.turn.number });
    events.push({ kind: 'plotted', seat, object: card });
  } else {
    next = patchObject(next, card, { foretoldTurn: next.turn.number });
    // CR 116.2h, 702.143c: the card was foretold by the action; "the first card you foretell each turn" counts it (an effect that makes a card foretold is not this).
    next = {
      ...next,
      turnLog: { ...next.turnLog, foretold: [...(next.turnLog.foretold ?? []), seat] },
    };
    events.push({ kind: 'foretold', seat, object: card });
  }
  // CR 116.1: it does not use the stack; the same player has priority again.
  next = { ...next, pending: null, turn: { ...next.turn, passedInSuccession: [] } };
  const granted = grantPriority(next, seat, events);
  return ok(granted.state, [...events, ...granted.events]);
}

/** The cost is paid: `seat` ignores the lock of `object` until end of turn (CR 116.2d), and gets priority again (CR 116.1). */
function ignoreSearchLock(
  state: GameState,
  seat: SeatId,
  object: ObjectId,
  paidEvents: readonly GameEvent[],
): Result {
  const events: GameEvent[] = [...paidEvents, { kind: 'searchLockIgnored', seat, object }];
  const next: GameState = {
    ...state,
    turnLog: {
      ...state.turnLog,
      searchLockIgnored: [...(state.turnLog.searchLockIgnored ?? []), { seat, object }],
    },
    pending: null,
    turn: { ...state.turn, passedInSuccession: [] },
  };
  const granted = grantPriority(next, seat, events);
  return ok(granted.state, [...events, ...granted.events]);
}
