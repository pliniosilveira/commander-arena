/**
 * Who controls a spell on the stack, and what happens when another player gains control of it (CR 112.2, 701.12b, 110.2b, 800.4a, 800.4c; Sudden Substitution).
 *
 * A spell's controller is, by default, the player who put it on the stack (CR 112.2). A control effect on a spell on the stack changes who it is at once, so the stored
 * `GameObject.controller` of the spell is the controller (`controllerOf` returns it for anything off the battlefield) and every reader of "who controls this spell" is right without a
 * layer 2 effect on a stack object. What the stored value alone cannot say is kept in `StackData.gainedControl`: the player who put it on the stack (the controller by default) and each
 * change of controller with its timestamp, in order. Three rules need it: the permanent the spell becomes is controlled by the player who gained control of the spell, but its controller by
 * default is the player who put it on the stack (CR 110.2b, `controlEffectsFor`); a player who leaves the game loses the control of the spells they gained (CR 800.4a, `revertSpellControl`);
 * and Rebound works only for a spell still controlled by the player who cast it from their hand (CR 702.88a, `isCastByController`).
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { patchObject } from '../state/ops';
import type { ContinuousEffect, GameState, StackData } from '../state/types';
import { controllerOf } from './control';

/** One change of controller of a spell, as `StackData.gainedControl` lists it. */
export type SpellControlEntry = NonNullable<StackData['gainedControl']>['effects'][number];

/**
 * `seat` gains control of the spell `id` as of `timestamp` (CR 701.12b, 613.7). Does nothing for an object that is not a spell on the stack, or when `seat` controls it already.
 * Emits `spellControlChanged`.
 */
export function giveSpell(
  state: GameState,
  id: ObjectId,
  seat: SeatId,
  timestamp: number,
): { readonly state: GameState; readonly events: GameEvent[] } {
  const obj = state.objects[id];
  const stack = obj?.stack;
  if (obj === undefined || obj.zone !== 'stack' || stack?.kind !== 'spell') {
    return { state, events: [] };
  }
  const from = controllerOf(state, obj);
  if (from === seat) return { state, events: [] };
  const was = stack.gainedControl ?? { default: from, effects: [] };
  const next = patchObject(state, id, {
    controller: seat,
    stack: {
      ...stack,
      gainedControl: { default: was.default, effects: [...was.effects, { seat, timestamp }] },
    },
  });
  return { state: next, events: [{ kind: 'spellControlChanged', object: id, from, to: seat }] };
}

/**
 * The control effects the permanent a spell becomes starts with (CR 110.2b, 608.3a): the player who gained control of a permanent spell controls the permanent, but its controller by
 * default is the player who put the spell on the stack, so the new object is made with that player as its stored controller and one layer 2 effect with no duration for each change
 * of the spell's controller, with the timestamp it had (CR 613.7), the last of them deciding. Empty for a spell that never changed hands.
 */
export function controlEffectsFor(
  gained: StackData['gainedControl'],
  newObject: ObjectId,
): readonly ContinuousEffect[] {
  if (gained === undefined) return [];
  return gained.effects.map((e) => ({
    id: `ce${e.timestamp}`,
    timestamp: e.timestamp,
    objects: [newObject],
    until: 'permanent' as const,
    change: { kind: 'control' as const, seat: e.seat },
  }));
}

/**
 * CR 702.88a (Rebound): "If this spell was cast from your hand": the spell was cast from the hand of the player who controls it now, so it is not for a spell another player gained
 * control of (the one who gained it did not cast it) unless it went back to the player who cast it.
 */
export function isCastByController(stack: StackData, controller: SeatId): boolean {
  return stack.gainedControl === undefined || stack.gainedControl.default === controller;
}

/**
 * CR 800.4a: the effects that give a player who is leaving the game control of a spell end, so the spell is controlled by the last of the changes left, or by the player who put it on the
 * stack. Returns the spells whose controller changed with the events. (What the leaving player owns, and what is still controlled by one who leaves, is dealt with by `leaveGame`.)
 */
export function revertSpellControl(
  input: GameState,
  leaving: ReadonlySet<SeatId>,
): { readonly state: GameState; readonly events: GameEvent[] } {
  let state = input;
  const events: GameEvent[] = [];
  for (const id of input.stack) {
    const obj = state.objects[id];
    const stack = obj?.stack;
    const gained = stack?.gainedControl;
    if (obj === undefined || stack === null || stack === undefined || gained === undefined) {
      continue;
    }
    if (!gained.effects.some((e) => leaving.has(e.seat))) continue;
    const effects = gained.effects.filter((e) => !leaving.has(e.seat));
    const to = effects[effects.length - 1]?.seat ?? gained.default;
    const { gainedControl: _gone, ...rest } = stack;
    state = patchObject(state, id, {
      controller: to,
      stack: effects.length === 0 ? rest : { ...stack, gainedControl: { ...gained, effects } },
    });
    const from = controllerOf(input, obj);
    if (to !== from) events.push({ kind: 'spellControlChanged', object: id, from, to });
  }
  return { state, events };
}
