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
 * cost is the other branch of `turnUpSymbols`; a megamorph cost (CR 702.37b) also puts a +1/+1 counter on the permanent as it is turned face up. A morph cost with an {X}
 * (CR 702.37e, 107.3: Bane of the Living) first asks for X, a `chooseX` decision of purpose `turnFaceUp` (`cancel` takes the special action back), and the payment is the cost with that
 * X as generic mana.
 */
import type { ObjectId, SeatId } from '../ids';
import type { ChoosePermanentDecision, ChooseXDecision, PayManaDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { allocateTimestamp, definitionOf, getObject, setObject } from '../state/ops';
import type { GameState } from '../state/types';
import { megamorphCostOf } from './alt-costs';
import { restampPatch } from './control';
import { counterBonuses } from './counter-bonus';
import { counterBlockers } from './counter-prevention';
import { putCountersOn } from './counter-put';
import { faceDownBy, withoutFaceDown } from './face-down';
import {
  canTurnFaceUp,
  largestTurnUpX,
  turnUpCostSymbols,
  turnUpReturnChoices,
  turnUpReturnOf,
  turnUpSacrificeChoices,
  turnUpSacrificeOf,
  turnUpSymbols,
} from './face-down-legality';
import { applyPaymentPlan, payableSources, planFor } from './mana-engine';
import { type ManualTap, payByTapping } from './pay-manual';
import { grantPriority, priorityOptions } from './priority';
import { fail, ok, type Result } from './result';
import { sacrificePermanent } from './sacrifice';
import { setPending } from './set-pending';
import { collectTriggers } from './triggers';
import { attachAsTurnedUp, turnUpAttachChoices } from './turn-up-attach';
import { applyTurnUpCopy, turnUpCopyChoices } from './turn-up-copy';
import { markTurnedUp, putTurnedUpCounters, turnedUpXPatch } from './turn-up-counters';
import { returnForTurnUp } from './turn-up-return';
import { withX, xSymbolCount } from './x-value';

/**
 * The player chose the special action: asks for the payment, or turns the permanent face up at once when it costs nothing. `isOffered` has checked the choice against the
 * priority options; the legality is checked again here, as the state is the one the options were listed from.
 */
export function beginTurnFaceUp(state: GameState, seat: SeatId, object: ObjectId): Result {
  const obj = state.objects[object];
  if (obj === undefined || !canTurnFaceUp(state, seat, obj)) {
    return fail('That permanent cannot be turned face up now');
  }
  // CR 702.37e, 118.3, 701.21a (Gift of Doom, "Morph—Sacrifice another creature."): the permanent sacrificed is chosen first; `cancel` takes the special action back, and nothing is
  // sacrificed until the answer (the cost has no mana, `validateCard`).
  if (turnUpSacrificeOf(state, obj) !== null) {
    return ok(
      setPending(state, {
        kind: 'choosePermanent',
        seat,
        source: object,
        purpose: 'sacrifice',
        min: 1,
        max: 1,
        legal: turnUpSacrificeChoices(state, seat, obj),
        forCost: true,
        turnUp: true,
      }),
      [],
    );
  }
  // CR 702.37e, 118.3 ("Morph—Return two Islands you control to their owner's hand."): the permanents returned are chosen first; `cancel` takes the special action back.
  const returned = turnUpReturnOf(state, obj);
  if (returned !== null) {
    return ok(
      setPending(state, {
        kind: 'choosePermanent',
        seat,
        source: object,
        purpose: 'bounce',
        min: returned.count,
        max: returned.count,
        legal: turnUpReturnChoices(state, seat, obj),
        forCost: true,
        turnUp: true,
      }),
      [],
    );
  }
  // CR 702.37e, 107.3 (Bane of the Living, "Morph {X}{B}{B}"): an {X} in the morph cost is announced first, up to what the player could pay; with nothing to spare it is 0.
  const listed = turnUpCostSymbols(state, obj) ?? [];
  if (xSymbolCount(listed) > 0) {
    const max = largestTurnUpX(state, seat, listed);
    const face = obj.card === null ? undefined : definitionOf(state, obj.card).faces[0];
    if (max > 0) {
      return ok(
        setPending(state, {
          kind: 'chooseX',
          seat,
          source: object,
          // Only the controller is asked, and may look at the card (CR 708.5): the decision names the card behind the permanent.
          sourceName: face?.name ?? '',
          sourceOracleText: face?.oracleText ?? '',
          purpose: 'turnFaceUp',
          min: 0,
          max,
          perX: { mana: xSymbolCount(listed), life: 0 },
        }),
        [],
      );
    }
  }
  return askTurnUpPayment(state, seat, object, turnUpSymbols(state, obj) ?? [], 0);
}

/** The cost is known (`symbols`, with the X announced paid as generic mana): pays it, or turns the permanent face up at once when it costs nothing. */
function askTurnUpPayment(
  state: GameState,
  seat: SeatId,
  object: ObjectId,
  symbols: readonly string[],
  x: number,
): Result {
  if (symbols.length === 0) {
    return takeTurnFaceUp({ ...state, pending: null }, seat, object, [], [], 0);
  }
  const decision: Omit<PayManaDecision, 'id'> = {
    kind: 'payMana',
    seat,
    source: object,
    totalCost: symbols,
    manaSources: payableSources(state, seat),
    purpose: 'turnFaceUp',
    ...(x > 0 ? { turnUpX: x } : {}),
  };
  return ok(setPending(state, decision), []);
}

/**
 * The answer to the X of a morph cost (CR 702.37e, 107.3): `cancel` gives priority back with the same options (nothing was announced or paid); a value (the engine checked it
 * against the decision's range) asks for the payment of the cost with that X.
 */
export function answerTurnFaceUpX(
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
  const obj = state.objects[d.source];
  if (obj === undefined || !canTurnFaceUp(state, seat, obj)) {
    return fail('That permanent cannot be turned face up now');
  }
  const listed = turnUpCostSymbols(state, obj) ?? [];
  return askTurnUpPayment(open, seat, d.source, withX(listed, action.value), action.value);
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
  return takeTurnFaceUp(
    { ...paid.state, pending: null },
    seat,
    d.source,
    symbols,
    paid.events,
    d.turnUpX ?? 0,
  );
}

/** The cost is paid: the permanent is turned face up (CR 708.8) and its controller has priority again (CR 116.1). */
function takeTurnFaceUp(
  state: GameState,
  seat: SeatId,
  object: ObjectId,
  cost: readonly string[],
  paidEvents: readonly GameEvent[],
  x: number,
): Result {
  const obj = getObject(state, object);
  if (obj.card === null) return fail('That permanent has no card');
  const events: GameEvent[] = [...paidEvents];
  const turnedUp: GameEvent = { kind: 'turnedFaceUp', seat, object, card: obj.card, cost };
  // CR 708.8: the same object, its copiable values back to the card's own; counters, damage, attachments and the effects applied to it are unchanged.
  // CR 613.7f: it gets a new timestamp; its controller has controlled it as long as before (CR 302.6).
  const [stamp, stamped] = allocateTimestamp(state);
  // CR 702.37e, 107.3: the X paid for the morph cost, which the permanent remembers for its "turned face up" trigger.
  let next = setObject(stamped, {
    ...withoutFaceDown(obj),
    ...restampPatch(obj, stamp),
    ...turnedUpXPatch(obj, x),
  });
  next = { ...next, pending: null, turn: { ...next.turn, passedInSuccession: [] } };
  // CR 708.11, 707.9 (Vesuvan Shapeshifter): "As ~ is turned face up, you may choose another creature ... it becomes a copy of that creature". The `turnedFaceUp` event comes out after the
  // copy (so the abilities it triggers are those of the copy), the same as when an effect turns the permanent up: nothing is emitted for it until the answer.
  const copies = turnUpCopyChoices(next, object);
  if (copies.length === 0) events.push(turnedUp);
  // CR 702.37b (Megamorph): "As this permanent is turned face up, put a +1/+1 counter on it if its megamorph cost was paid to turn it face up": paid for a permanent turned up
  // for its morph cost, never for a manifested one (CR 701.40b: its mana cost).
  const face = definitionOf(state, obj.card).faces[0];
  if (
    (faceDownBy(obj) === 'morph' || faceDownBy(obj) === 'mask' || faceDownBy(obj) === 'cyberman') &&
    megamorphCostOf(face ?? null)
  ) {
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
  if (copies.length > 0) {
    return ok(
      setPending(next, {
        kind: 'choosePermanent',
        seat,
        source: object,
        subject: object,
        purpose: 'turnUpCopy',
        min: 0,
        max: 1,
        legal: copies,
        turnUp: true,
        turnUpEvents: [...events, turnedUp],
      }),
      events,
    );
  }
  return finishTurnFaceUp(next, seat, object, [], events);
}

/**
 * The rest of turning the permanent face up once it has become a copy, if it does (CR 708.11): the counters put on it as it turns (CR 701.40b, Hooded Hydra), and the question of an Aura
 * (CR 702.37e, 303.4f, Gift of Doom: the controller chooses before anyone has priority; the abilities the turning up triggered wait for the answer), then priority. `prior` are the events
 * already emitted that the abilities it triggers are looked for in, `fresh` the ones to emit now.
 */
function finishTurnFaceUp(
  state: GameState,
  seat: SeatId,
  object: ObjectId,
  prior: readonly GameEvent[],
  fresh: GameEvent[],
): Result {
  // CR 701.40b, 708.8 (Hooded Hydra): "As ~ is turned face up, put five +1/+1 counters on it."
  let next = markTurnedUp(state, object);
  const asUp = putTurnedUpCounters(next, object, seat);
  next = asUp.state;
  fresh.push(...asUp.events);
  const events = [...prior, ...fresh];
  const hosts = turnUpAttachChoices(next, object);
  if (hosts.length > 0) {
    return ok(
      setPending(next, {
        kind: 'choosePermanent',
        seat,
        source: object,
        subject: object,
        purpose: 'auraHost',
        min: 0,
        max: 1,
        legal: hosts,
        turnUp: true,
        turnUpEvents: events,
      }),
      fresh,
    );
  }
  const granted = grantPriority(next, seat, events);
  return ok(granted.state, [...fresh, ...granted.events]);
}

/**
 * The answers to the choices of turning a permanent face up (`ChoosePermanentDecision.turnUp`, CR 116.2b): the permanent a morph cost sacrifices (`cancel` gives priority back with nothing
 * changed; the answer sacrifices it and turns the permanent face up), and the creature the Aura is attached to as it is turned face up (an empty answer attaches nothing).
 */
export function answerTurnUpChoice(
  state: GameState,
  seat: SeatId,
  d: ChoosePermanentDecision,
  action:
    | { readonly kind: 'cancel' }
    | { readonly kind: 'choosePermanents'; readonly objects: readonly ObjectId[] },
): Result {
  if (d.purpose === 'turnUpCopy') {
    // CR 708.11 (Vesuvan Shapeshifter): the creature it becomes a copy of as it is turned face up (none is an answer); the cost is paid, so there is no `cancel`.
    if (action.kind !== 'choosePermanents') return fail('Choose a creature or none');
    const open = { ...state, pending: null };
    const copied = applyTurnUpCopy(open, d.source, action.objects[0]);
    const all = d.turnUpEvents ?? [];
    const turnedUp = all.filter((e) => e.kind === 'turnedFaceUp');
    return finishTurnFaceUp(
      copied.state,
      seat,
      d.source,
      all.filter((e) => e.kind !== 'turnedFaceUp'),
      [...copied.events, ...turnedUp],
    );
  }
  if (d.purpose === 'auraHost') {
    if (action.kind !== 'choosePermanents') return fail('Choose a creature or none');
    const attached = attachAsTurnedUp({ ...state, pending: null }, d.source, action.objects[0]);
    const prior = [...(d.turnUpEvents ?? []), ...attached.events];
    const granted = grantPriority(attached.state, seat, prior);
    return ok(granted.state, [...attached.events, ...granted.events]);
  }
  if (action.kind === 'cancel') {
    const open = { ...state, pending: null };
    return ok(
      setPending(open, { kind: 'priority', seat, options: priorityOptions(open, seat) }),
      [],
    );
  }
  if (d.purpose === 'bounce') {
    const source = state.objects[d.source];
    if (source === undefined || !canTurnFaceUp(state, seat, source)) {
      return fail('That permanent cannot be turned face up now');
    }
    const open = { ...state, pending: null };
    const chosenEvent: GameEvent = {
      kind: 'permanentsChosen',
      seat,
      source: d.source,
      objects: action.objects,
      purpose: 'bounce',
      automatic: false,
    };
    return finishReturnForTurnUp(open, seat, d.source, action.objects, null, [chosenEvent]);
  }
  const obj = state.objects[d.source];
  const [chosen] = action.objects;
  if (obj === undefined || chosen === undefined || !canTurnFaceUp(state, seat, obj)) {
    return fail('That permanent cannot be turned face up now');
  }
  // CR 701.21a, 101.2: a permanent its controller controls and may sacrifice.
  const sacrificed = sacrificePermanent({ ...state, pending: null }, chosen, seat);
  if (sacrificed === null) return fail('That permanent cannot be sacrificed');
  return takeTurnFaceUp(sacrificed.state, seat, d.source, [], sacrificed.events, 0);
}

/** Pays the return cost of turning `object` face up (`turnUpReturn`) and turns it up, or stops at the question of a returned commander (CR 903.9b). `events` are emitted before the moves. */
function finishReturnForTurnUp(
  state: GameState,
  seat: SeatId,
  object: ObjectId,
  queue: readonly ObjectId[],
  answer: boolean | null,
  events: readonly GameEvent[],
): Result {
  const paid = returnForTurnUp(state, seat, object, queue, answer);
  if (paid.kind === 'illegal') return fail("That permanent cannot be returned to its owner's hand");
  const all = [...events, ...paid.events];
  if (paid.kind === 'paused') {
    return ok(setPending(collectTriggers(paid.state, all), paid.decision), all);
  }
  return takeTurnFaceUp(paid.state, seat, object, [], all, 0);
}

/**
 * The owner's answer to CR 903.9b for a commander that turning a permanent face up returns: the first of the permanents still to return is that commander; the rest follow. Null when no such
 * question is pending.
 */
export function answerTurnUpReturnCommander(
  state: GameState,
  object: ObjectId,
  toCommandZone: boolean,
): Result | null {
  const waiting = state.turnUpReturn;
  if (waiting === undefined || waiting.queue[0] !== object) return null;
  return finishReturnForTurnUp(
    { ...state, pending: null },
    waiting.seat,
    waiting.source,
    waiting.queue,
    toCommandZone,
    [],
  );
}
