/**
 * Control-changing effects (CR 613.1b, 611.2, 506.4, D-189): "Gain control of target creature until end of turn", "gain control of that artifact until the
 * end of your next turn", "gain control of target creature for as long as you control this". One resolved `gainControl` makes one `ContinuousEffect` of
 * change `control` for the permanents it names; `controllerOf` (`control.ts`) reads the effects, so nothing is moved or undone when one begins or ends.
 *
 * - CR 611.2c: the set of permanents is fixed when the effect begins; a permanent that is no longer on the battlefield is skipped (CR 608.2b).
 * - CR 611.2b: "for as long as you control this" does nothing when this is not on the battlefield under the controller's control as the effect would
 *   begin. Otherwise it ends, for good, when that stops being so (`endLostControlEffects`, run with the state-based actions).
 * - CR 506.4: a permanent whose controller changes is removed from combat, as the effect begins and as one ends.
 * - CR 302.6: a creature that goes back to its controller as an effect ends has not been under their control since their turn began
 *   (`GameObject.controlChangedAt`).
 * - CR 800.4a: with two seats the game ends when a player leaves, so nothing here handles the controller of an effect having left.
 */
import type { Effect, ObjectSelector } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { allocateTimestamp, patchObject } from '../state/ops';
import type {
  ChosenTarget,
  ContinuousEffect,
  EffectEnd,
  GameObject,
  GameState,
} from '../state/types';
import { removeAttackedFromCombat, removeFromCombat } from './combat-removal';
import { controlledSince, controllerOf } from './control';
import { isFaceDown } from './face-down';
import { allowHideawayLook } from './hideaway-look';
import { apnapOrder, resolveObjects, resolvePlayers, type SelectContext } from './select';
import { giveSpell } from './spell-control';
import { done, type StepOutcome } from './step-outcome';

/** When an effect of this duration, begun now for `ctx.controller`, ends; null when it does nothing (CR 611.2b). */
export function endOf(
  state: GameState,
  duration:
    | Extract<Effect, { kind: 'gainControl' }>['duration']
    | 'forAsLongAsThisRemains'
    | 'forAsLongAsThisRemainsTapped',
  ctx: SelectContext,
  andTapped = false,
): EffectEnd | null {
  switch (duration) {
    case 'untilEndOfTurn':
      return 'endOfTurn';
    case 'untilEndOfCombat':
      // CR 500.5a: it expires as the combat phase ends (`expireEndOfCombatEffects`), not as the end of combat step begins.
      return 'endOfCombat';
    case 'permanent':
      return 'permanent';
    case 'untilEndOfYourNextTurn': {
      // CR 500.1: "the end of your next turn" is the turn of the controller that comes after this moment, even when this turn is theirs.
      const taken = state.seats[ctx.controller]?.turnsTaken ?? 0;
      return { kind: 'turnEnd', seat: ctx.controller, turnsTaken: taken + 1 };
    }
    case 'forAsLongAsThisRemains': {
      // CR 611.2b (D-207): over before it begins when the permanent is not on the battlefield now.
      const source = ctx.source === null ? undefined : state.objects[ctx.source];
      if (source === undefined || source.zone !== 'battlefield') return null;
      return { kind: 'whileOnBattlefield', source: source.id };
    }
    case 'forAsLongAsThisRemainsTapped': {
      // CR 611.2b (Immovable Rod): over before it begins when the permanent is not on the battlefield and tapped now.
      const source = ctx.source === null ? undefined : state.objects[ctx.source];
      if (source === undefined || source.zone !== 'battlefield' || !source.tapped) return null;
      // CR 611.2b: it stopped being tapped since this was put on the stack, so the duration ended before the effect began.
      if (untappedSince(source, ctx)) return null;
      return { kind: 'whileTapped', source: source.id };
    }
    case 'forAsLongAsYouControlThis': {
      const source = ctx.source === null ? undefined : state.objects[ctx.source];
      // CR 611.2b: the duration was over before the effect would begin: it does nothing.
      if (
        source === undefined ||
        source.zone !== 'battlefield' ||
        controllerOf(state, source) !== ctx.controller
      ) {
        return null;
      }
      // CR 611.2b: control was lost, or the permanent untapped, since this was put on the stack: the duration ended before the effect began.
      if (ctx.resolvingSince !== undefined && controlledSince(state, source) > ctx.resolvingSince) {
        return null;
      }
      if (andTapped && (!source.tapped || untappedSince(source, ctx))) return null;
      return {
        kind: 'whileControlling',
        seat: ctx.controller,
        source: source.id,
        ...(andTapped ? { tapped: true as const } : {}),
      };
    }
    default: {
      const unreachable: never = duration;
      return unreachable;
    }
  }
}

/** Whether `source` untapped since the spell or ability that is resolving was put on the stack (CR 611.2b). */
function untappedSince(source: GameObject, ctx: SelectContext): boolean {
  return ctx.resolvingSince !== undefined && (source.untappedAt ?? 0) > ctx.resolvingSince;
}

/** The events and state changes of permanents whose controller is not who it was (`before`): the event, the combat they leave. */
function controlChanges(
  input: GameState,
  before: ReadonlyMap<ObjectId, SeatId>,
): { state: GameState; events: GameEvent[] } {
  let state = input;
  const events: GameEvent[] = [];
  for (const [id, from] of before) {
    const obj = state.objects[id];
    if (obj === undefined || obj.zone !== 'battlefield') continue;
    const to = controllerOf(state, obj);
    if (to === from) continue;
    events.push({ kind: 'controlChanged', object: id, from, to });
    // CR 702.75a, 406.3: the new controller may look at the cards it exiled with Hideaway, and goes on being allowed.
    state = allowHideawayLook(state, id);
    // CR 506.4: a permanent is removed from combat if its controller changes.
    const left = removeFromCombat(state, id);
    state = left.state;
    if (left.removed) events.push({ kind: 'removedFromCombat', object: id });
    // CR 506.4, 506.4c (D-200): an attacked planeswalker or battle that changes controller is removed from combat as well; it stops being attacked.
    const attacked = removeAttackedFromCombat(state, id);
    state = attacked.state;
    if (attacked.removed) events.push({ kind: 'removedFromCombat', object: id });
  }
  return { state, events };
}

/** The controllers `ids` have now, for the permanents among them on the battlefield. */
function controllersOf(state: GameState, ids: readonly ObjectId[]): Map<ObjectId, SeatId> {
  const out = new Map<ObjectId, SeatId>();
  for (const id of ids) {
    const obj = state.objects[id];
    if (obj !== undefined && obj.zone === 'battlefield') out.set(id, controllerOf(state, obj));
  }
  return out;
}

/**
 * Gives each permanent of `pairs` to the seat paired with it (issue 81, Dack Fayden: `assignControlToOpponents`): one layer 2 effect with no duration for each, made one after the
 * other (CR 613.7b, 611.2a), a permanent that is not on the battlefield skipped. The events and the combat changes are those of `gainControl`.
 */
export function gainControlOfEach(
  state: GameState,
  pairs: readonly (readonly [ObjectId, SeatId])[],
): { state: GameState; events: GameEvent[] } {
  const live = pairs.filter(([id]) => state.objects[id]?.zone === 'battlefield');
  if (live.length === 0) return { state, events: [] };
  const before = controllersOf(
    state,
    live.map(([id]) => id),
  );
  let next = state;
  const made: ContinuousEffect[] = [];
  for (const [id, seat] of live) {
    const [timestamp, stamped] = allocateTimestamp(next);
    next = stamped;
    made.push({
      id: `ce${timestamp}`,
      timestamp,
      objects: [id],
      until: 'permanent',
      change: { kind: 'control', seat },
    });
  }
  next = { ...next, continuousEffects: [...next.continuousEffects, ...made] };
  return controlChanges(next, before);
}

/** `seat` gains control of each of the spells (CR 112.2, 613.7b). */
function giveSpells(state: GameState, ids: readonly ObjectId[], seat: SeatId): StepOutcome {
  let next = state;
  const events: GameEvent[] = [];
  for (const id of ids) {
    const [timestamp, stamped] = allocateTimestamp(next);
    const gave = giveSpell(stamped, id, seat, timestamp);
    next = gave.state;
    events.push(...gave.events);
  }
  return done(next, events);
}

/** Runs `gainControl`: records one layer 2 effect for the permanents the selector names right now (CR 611.2c, 613.7b). */
export function runGainControl(
  state: GameState,
  node: Extract<Effect, { kind: 'gainControl' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const named = resolveObjects(state, node.objects, ctx, targets);
  // CR 112.2 (Aethersnatch): a spell on the stack changes controller at once (`rules/spell-control.ts`); only for good (`validateCard`).
  const spells = named.filter(
    (id) => state.objects[id]?.stack?.kind === 'spell' && state.objects[id]?.zone === 'stack',
  );
  if (spells.length > 0) return giveSpells(state, spells, ctx.controller);
  const affected = named.filter((id) => state.objects[id]?.zone === 'battlefield');
  if (affected.length === 0) return done(state);
  const until = endOf(state, node.duration, ctx, node.whileTapped === true);
  if (until === null) return done(state);
  const player =
    node.player === undefined ? [ctx.controller] : resolvePlayers(state, node.player, ctx, targets);
  if (player.length !== 1 || player[0] === undefined) return done(state);
  // CR 611.2b, 122.1 (Shield Broker): "for as long as it has a shield counter on it": one effect for each object that has the counter now, each ending, for good, as that object
  // stops having it (`endLostControlEffects`); an object with none has the duration over before the effect begins, so it is not taken.
  if (node.whileHasCounter !== undefined) {
    const counter = node.whileHasCounter;
    const held = affected.filter((id) => (state.objects[id]?.counters[counter] ?? 0) > 0);
    if (held.length === 0) return done(state);
    const beforeHeld = controllersOf(state, held);
    let next = state;
    const made: ContinuousEffect[] = [];
    for (const id of held) {
      const [stamp, stampedNext] = allocateTimestamp(next);
      next = stampedNext;
      made.push({
        id: `ce${stamp}`,
        timestamp: stamp,
        objects: [id],
        until: { kind: 'whileHasCounter', object: id, counter },
        change: { kind: 'control', seat: player[0] },
      });
    }
    const changedHeld = controlChanges(
      { ...next, continuousEffects: [...next.continuousEffects, ...made] },
      beforeHeld,
    );
    return { ...done(changedHeld.state, changedHeld.events), lastMoved: held };
  }
  const before = controllersOf(state, affected);
  const [timestamp, stamped] = allocateTimestamp(state);
  const created: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: affected,
    until,
    change: { kind: 'control', seat: player[0] },
  };
  const next: GameState = {
    ...stamped,
    continuousEffects: [...stamped.continuousEffects, created],
  };
  const changed = controlChanges(next, before);
  // CR 400.7j, 608.2c (Call for Aid): the permanents that were taken are "those creatures" of the instructions after it (`moved`).
  // CR 603.12 (Yes Man, Personal Securitron): "Target opponent gains control of ~. When they do, ...": gaining control is something done when a permanent really changed hands.
  return {
    ...done(changed.state, changed.events),
    lastMoved: affected,
    performed: changed.events.some((e) => e.kind === 'controlChanged') ? 1 : 0,
  };
}

/**
 * Runs `returnControlToOwners` (CR 613.1b, 611.2a, 611.2c, D-628): "each player gains control of all creatures they own". The permanents the selector names now are grouped by
 * owner and each owner gets one layer 2 effect with no duration (CR 613.7b: each has a timestamp, made one after the other in APNAP order, CR 101.4), so an earlier effect that gave a
 * permanent to someone else no longer decides who controls it, and a later one decides over this one. A permanent whose controller changed leaves combat (CR 506.4).
 */
export function runReturnControl(
  state: GameState,
  node: Extract<Effect, { kind: 'returnControlToOwners' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const affected = resolveObjects(state, node.objects, ctx, targets).filter(
    (id) => state.objects[id]?.zone === 'battlefield',
  );
  if (affected.length === 0) return done(state);
  const before = controllersOf(state, affected);
  const bySeat = new Map<SeatId, ObjectId[]>();
  for (const id of affected) {
    const owner = state.objects[id]?.owner;
    if (owner === undefined) continue;
    bySeat.set(owner, [...(bySeat.get(owner) ?? []), id]);
  }
  let next = state;
  const effects: ContinuousEffect[] = [];
  for (const seat of apnapOrder(state, [...bySeat.keys()])) {
    const [timestamp, stamped] = allocateTimestamp(next);
    next = stamped;
    effects.push({
      id: `ce${timestamp}`,
      timestamp,
      objects: bySeat.get(seat) ?? [],
      until: 'permanent',
      change: { kind: 'control', seat },
    });
  }
  const changed = controlChanges(
    { ...next, continuousEffects: [...next.continuousEffects, ...effects] },
    before,
  );
  return done(changed.state, changed.events);
}

/**
 * Runs `rotateControl` (Aminatou, the Fateshifter; CR 613.1b, 611.2a, 611.2c, 101.4): the permanents the selector names now each go to the player before their controller in the chosen
 * direction, all at once: a player gains control of what the next player (`left`: the one whose turn comes next, `right`: the one whose turn came just before) controls. Controllers are
 * read before anything changes, so each permanent moves one seat only. Players who left the game are skipped; with fewer than two players nothing changes.
 */
export function runRotateControl(
  state: GameState,
  node: Extract<Effect, { kind: 'rotateControl' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const alive = state.seats.filter((s) => !s.hasLost).map((s) => s.id);
  if (alive.length < 2) return done(state);
  const pairs: [ObjectId, SeatId][] = [];
  for (const id of resolveObjects(state, node.objects, ctx, targets)) {
    const obj = state.objects[id];
    if (obj === undefined || obj.zone !== 'battlefield') continue;
    const at = alive.indexOf(controllerOf(state, obj));
    if (at < 0) continue;
    // The permanent is the next player's (`left`: the player whose turn comes next); the player before it in that direction gains it.
    const taker = alive[(at + (node.direction === 'left' ? -1 : 1) + alive.length) % alive.length];
    if (taker !== undefined) pairs.push([id, taker]);
  }
  const changed = gainControlOfEach(state, pairs);
  return done(changed.state, changed.events);
}

/**
 * Runs `exchangeControl` (CR 701.12a, 701.12b, 613.1b, 611.2a; Galadriel group 3, Sudden Substitution): the two objects swap controllers. The whole exchange is made or none of it: both selectors must
 * name a permanent on the battlefield or a spell on the stack, and two different players must control them (CR 701.12b: "if those permanents are controlled by the same player, the exchange
 * effect does nothing"). Each player gains control of the object the other controlled as the exchange begins, at the same moment: two layer 2 effects with no duration for permanents, made together (each
 * has a timestamp, CR 613.7b, and the later one decides when several give control of the same permanent), and for a spell on the stack its controller changed at once with the same timestamp
 * (`rules/spell-control.ts`, CR 112.2). Their controllers are fixed now (CR 611.2c), so a later change of control of one of them does not move the other.
 */
export function runExchangeControl(
  state: GameState,
  node: Extract<Effect, { kind: 'exchangeControl' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const named = (selector: ObjectSelector) =>
    resolveObjects(state, selector, ctx, targets).filter((id) => {
      const obj = state.objects[id];
      return (
        obj !== undefined &&
        (obj.zone === 'battlefield' || (obj.zone === 'stack' && obj.stack?.kind === 'spell'))
      );
    });
  // Without `second`, one target slot of two names both sides (Shifting Grift, CR 115.3).
  const pair = node.second === undefined ? named(node.first) : [];
  const [first, ...moreFirst] = node.second === undefined ? pair.slice(0, 1) : named(node.first);
  const [second, ...moreSecond] = node.second === undefined ? pair.slice(1) : named(node.second);
  // CR 701.12a: if the entire exchange can't be completed, no part of it occurs.
  if (
    first === undefined ||
    second === undefined ||
    moreFirst.length > 0 ||
    moreSecond.length > 0
  ) {
    return done(state);
  }
  const a = state.objects[first];
  const b = state.objects[second];
  if (a === undefined || b === undefined || first === second) return done(state);
  const seatA = controllerOf(state, a);
  const seatB = controllerOf(state, b);
  // CR 701.12b: the same player controls both.
  if (seatA === seatB) return done(state);
  const before = controllersOf(state, [first, second]);
  const [stampA, stampedA] = allocateTimestamp(state);
  const [stampB, stampedB] = allocateTimestamp(stampedA);
  const give = (id: ObjectId, seat: SeatId, timestamp: number): ContinuousEffect => ({
    id: `ce${timestamp}`,
    timestamp,
    objects: [id],
    until: 'permanent',
    change: { kind: 'control', seat },
  });
  // A spell on the stack changes controller as it is (CR 112.2); a permanent gets a layer 2 effect (CR 613.1b).
  let next: GameState = stampedB;
  const events: GameEvent[] = [];
  const effects: ContinuousEffect[] = [];
  for (const [obj, seat, stamp] of [
    [a, seatB, stampA],
    [b, seatA, stampB],
  ] as const) {
    if (obj.zone === 'stack') {
      const gave = giveSpell(next, obj.id, seat, stamp);
      next = gave.state;
      events.push(...gave.events);
    } else {
      effects.push(give(obj.id, seat, stamp));
    }
  }
  next = { ...next, continuousEffects: [...next.continuousEffects, ...effects] };
  const changed = controlChanges(next, before);
  // CR 608.2c: the exchange happened, which "if you do" reads (Volatile Stormdrake).
  return { ...done(changed.state, [...events, ...changed.events]), performed: 1 };
}

/**
 * Runs `exchangeControlOfAll` (CR 701.12a, 613.1b, 611.2a, 611.2c): the permanents `objects` names that the controller of the effect controls go to `player`, and the ones `player`
 * controls come to the controller, both groups as they are now, all at the same moment: one layer 2 effect for each permanent, with the duration (the effects are made
 * together, each with a timestamp, CR 613.7b). Permanents controlled by anyone else are left alone, and the same player on both sides does nothing. Afterwards `moved` names every
 * permanent exchanged (CR 400.7j: "those creatures"), and a permanent that changed controller leaves combat (CR 506.4).
 */
export function runExchangeControlOfAll(
  state: GameState,
  node: Extract<Effect, { kind: 'exchangeControlOfAll' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const [other, ...more] = resolvePlayers(state, node.player, ctx, targets);
  if (other === undefined || more.length > 0 || other === ctx.controller) return done(state);
  const mine: ObjectId[] = [];
  const theirs: ObjectId[] = [];
  for (const id of resolveObjects(state, node.objects, ctx, targets)) {
    const obj = state.objects[id];
    if (obj === undefined || obj.zone !== 'battlefield') continue;
    const now = controllerOf(state, obj);
    if (now === ctx.controller) mine.push(id);
    else if (now === other) theirs.push(id);
  }
  const affected = [...mine, ...theirs];
  if (affected.length === 0) return done(state);
  const before = controllersOf(state, affected);
  const until: EffectEnd = node.duration === 'untilEndOfTurn' ? 'endOfTurn' : 'permanent';
  let next = state;
  const made: ContinuousEffect[] = [];
  const give = (objects: readonly ObjectId[], seat: SeatId) => {
    if (objects.length === 0) return;
    const [timestamp, stamped] = allocateTimestamp(next);
    next = stamped;
    made.push({
      id: `ce${timestamp}`,
      timestamp,
      objects: [...objects],
      until,
      change: { kind: 'control', seat },
    });
  };
  give(mine, other);
  give(theirs, ctx.controller);
  const changed = controlChanges(
    { ...next, continuousEffects: [...next.continuousEffects, ...made] },
    before,
  );
  return { ...done(changed.state, changed.events), lastMoved: affected };
}

/**
 * Removes the continuous effects `ends` names. A permanent whose controller changes because a control effect ended goes back to who had it: it is
 * summoning sick for them again (`controlChangedAt`, CR 302.6) and leaves combat (CR 506.4). Returns the state and the events.
 */
export function dropEffects(
  state: GameState,
  ends: (e: ContinuousEffect) => boolean,
): { state: GameState; events: GameEvent[] } {
  const dropped = state.continuousEffects.filter(ends);
  if (dropped.length === 0) return { state, events: [] };
  const controlled = [
    ...new Set(dropped.filter((e) => e.change.kind === 'control').flatMap((e) => e.objects)),
  ];
  const before = controllersOf(state, controlled);
  let next: GameState = {
    ...state,
    continuousEffects: state.continuousEffects.filter((e) => !ends(e)),
  };
  if (before.size === 0) return { state: next, events: [] };
  // The permanents whose controller is not who it was have a new "under this controller's control since": a timestamp (CR 302.6).
  const back = [...before].filter(([id, from]) => {
    const obj = next.objects[id];
    return obj !== undefined && controllerOf(next, obj) !== from;
  });
  if (back.length > 0) {
    const [stamp, stamped] = allocateTimestamp(next);
    next = stamped;
    for (const [id] of back) next = patchObject(next, id, { controlChangedAt: stamp });
  }
  return controlChanges(next, before);
}

/**
 * CR 611.2b: "for as long as you control this" effects whose permanent has left the battlefield or is no longer controlled by the player who had
 * the effect end for good, as the state-based actions are checked (the duration is a state of the game, so no moment of it is missed). Returns
 * null when none ended.
 */
export function endLostControlEffects(
  state: GameState,
): { state: GameState; events: GameEvent[] } | null {
  const lost = (e: ContinuousEffect): boolean => {
    if (typeof e.until !== 'object') return false;
    // D-207: "for as long as this remains on the battlefield": the object itself, in any control.
    if (e.until.kind === 'whileOnBattlefield') {
      return state.objects[e.until.source]?.zone !== 'battlefield';
    }
    // CR 611.2b (Immovable Rod): "for as long as this artifact remains tapped": the object on the battlefield, tapped (an untap ends it at once, `untapPermanent`).
    if (e.until.kind === 'whileTapped') {
      const source = state.objects[e.until.source];
      return source?.zone !== 'battlefield' || !source.tapped;
    }
    // CR 611.2a, 708.8 (Vesuvan Shapeshifter): "until ~ is turned face down": the object on the battlefield, face up (turning it down ends it at once, `turnFaceDownAll`).
    if (e.until.kind === 'whileFaceUp') {
      const held = state.objects[e.until.object];
      return held?.zone !== 'battlefield' || isFaceDown(held);
    }
    // CR 611.2b: "for as long as it has a vow counter on it": the object on the battlefield with a counter of the kind.
    if (e.until.kind === 'whileHasCounter') {
      const held = state.objects[e.until.object];
      return held?.zone !== 'battlefield' || (held.counters[e.until.counter] ?? 0) <= 0;
    }
    if (e.until.kind !== 'whileControlling') return false;
    const source = state.objects[e.until.source];
    return (
      source === undefined ||
      source.zone !== 'battlefield' ||
      controllerOf(state, source) !== e.until.seat ||
      (e.until.tapped === true && !source.tapped)
    );
  };
  if (!state.continuousEffects.some(lost)) return null;
  return dropEffects(state, lost);
}
