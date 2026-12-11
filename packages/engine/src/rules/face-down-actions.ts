/**
 * Turning a face-down permanent face up (CR 116.2b, 701.40b, 708.8, D-310): a special action. "Any time you have priority, you may turn a manifested permanent you control
 * face up. This is a special action that doesn't use the stack. To do this, show all players that the card representing that permanent is a creature card and what that card's
 * mana cost is, pay that cost, then turn the permanent face up. ... (If the card representing that permanent isn't a creature card or it doesn't have a mana cost, it can't be
 * turned face up this way.)"
 *
 * It is taken as the special actions of Suspend and Foretell are (`rules/special-actions.ts`): the choice is a priority option and an action (`turnFaceUp`), the cost is a
 * `payMana` decision (purpose `turnFaceUp`, the permanent as `source`) answered with `payAuto` or `payManual`, and `cancel` gives priority back with nothing changed. A cost
 * that needs no mana is taken at once. The permanent is the same object afterwards (CR 708.8: no zone change, so no enters ability triggers and no enters replacement
 * applies); its copiable values revert to the card's own, and what had been applied to it still applies. The same player has priority again (CR 116.1).
 *
 * What the cost is depends on what made the permanent face down (`faceDown.by`): for a manifested one it is the mana cost of the card (CR 701.40b). A morph or disguise
 * cost is the other branch of `turnUpSymbols`; a megamorph cost (CR 702.37b) also puts a +1/+1 counter on the permanent as it is turned face up.
 */
import type { ObjectId, SeatId } from '../ids';
import type { PayManaDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { allocateTimestamp, definitionOf, getObject, setObject } from '../state/ops';
import type { GameState } from '../state/types';
import { megamorphCostOf } from './alt-costs';
import { restampPatch } from './control';
import { counterBonuses } from './counter-bonus';
import { counterBlockers } from './counter-prevention';
import { putCountersOn } from './counter-put';
import { faceDownBy, withoutFaceDown } from './face-down';
import { canTurnFaceUp, turnUpSymbols } from './face-down-legality';
import { applyPaymentPlan, payableSources, planFor } from './mana-engine';
import { type ManualTap, payByTapping } from './pay-manual';
import { grantPriority, priorityOptions } from './priority';
import { fail, ok, type Result } from './result';
import { setPending } from './set-pending';
import { markTurnedUp, putTurnedUpCounters } from './turn-up-counters';

/**
 * The player chose the special action: asks for the payment, or turns the permanent face up at once when it costs nothing. `isOffered` has checked the choice against the
 * priority options; the legality is checked again here, as the state is the one the options were listed from.
 */
export function beginTurnFaceUp(state: GameState, seat: SeatId, object: ObjectId): Result {
  const obj = state.objects[object];
  if (obj === undefined || !canTurnFaceUp(state, seat, obj)) {
    return fail('That permanent cannot be turned face up now');
  }
  const symbols = turnUpSymbols(state, obj) ?? [];
  if (symbols.length === 0)
    return takeTurnFaceUp({ ...state, pending: null }, seat, object, [], []);
  const decision: Omit<PayManaDecision, 'id'> = {
    kind: 'payMana',
    seat,
    source: object,
    totalCost: symbols,
    manaSources: payableSources(state, seat),
    purpose: 'turnFaceUp',
  };
  return ok(setPending(state, decision), []);
}

/** The answer to the payment: `cancel` gives priority back with the same options (nothing was paid); a payment that does not cover the cost changes nothing. */
export function answerTurnFaceUpPayment(
  state: GameState,
  seat: SeatId,
  d: PayManaDecision,
  action:
    | { readonly kind: 'cancel' }
    | { readonly kind: 'payAuto' }
    | { readonly kind: 'payManual'; readonly taps: readonly ManualTap[] },
): Result {
  if (action.kind === 'cancel') {
    const open = { ...state, pending: null };
    return ok(
      setPending(open, { kind: 'priority', seat, options: priorityOptions(open, seat) }),
      [],
    );
  }
  const symbols = d.totalCost;
  let paid: { state: GameState; events: GameEvent[] };
  if (action.kind === 'payManual') {
    const r = payByTapping(state, seat, symbols, { ability: true, turnFaceUp: true }, action.taps);
    if ('error' in r) return fail(r.error);
    paid = r;
  } else {
    const plan = planFor(state, seat, symbols, { ability: true, turnFaceUp: true });
    if (plan === null) return fail('You cannot pay that cost');
    paid = applyPaymentPlan(state, seat, plan, plan.lifePaid);
  }
  return takeTurnFaceUp({ ...paid.state, pending: null }, seat, d.source, symbols, paid.events);
}

/** The cost is paid: the permanent is turned face up (CR 708.8) and its controller has priority again (CR 116.1). */
function takeTurnFaceUp(
  state: GameState,
  seat: SeatId,
  object: ObjectId,
  cost: readonly string[],
  paidEvents: readonly GameEvent[],
): Result {
  const obj = getObject(state, object);
  if (obj.card === null) return fail('That permanent has no card');
  const events: GameEvent[] = [
    ...paidEvents,
    { kind: 'turnedFaceUp', seat, object, card: obj.card, cost },
  ];
  // CR 708.8: the same object, its copiable values back to the card's own; counters, damage, attachments and the effects applied to it are unchanged.
  // CR 613.7f: it gets a new timestamp; its controller has controlled it as long as before (CR 302.6).
  const [stamp, stamped] = allocateTimestamp(state);
  let next = setObject(stamped, { ...withoutFaceDown(obj), ...restampPatch(obj, stamp) });
  next = { ...next, pending: null, turn: { ...next.turn, passedInSuccession: [] } };
  // CR 702.37b (Megamorph): "As this permanent is turned face up, put a +1/+1 counter on it if its megamorph cost was paid to turn it face up": paid for a permanent turned up
  // for its morph cost, never for a manifested one (CR 701.40b: its mana cost).
  const face = definitionOf(state, obj.card).faces[0];
  if (faceDownBy(obj) === 'morph' && megamorphCostOf(face ?? null)) {
    const put = putCountersOn(
      next,
      next,
      object,
      '+1/+1',
      1,
      seat,
      counterBlockers(next),
      counterBonuses(next),
    );
    next = put.state;
    events.push(...put.events);
  }
  // CR 701.40b, 708.8 (Hooded Hydra): "As ~ is turned face up, put five +1/+1 counters on it."
  next = markTurnedUp(next, object);
  const asUp = putTurnedUpCounters(next, object, seat);
  next = asUp.state;
  events.push(...asUp.events);
  const granted = grantPriority(next, seat, events);
  return ok(granted.state, [...events, ...granted.events]);
}
