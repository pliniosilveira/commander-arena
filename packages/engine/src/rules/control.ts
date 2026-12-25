/**
 * Who controls a permanent (CR 110.2, 613.1b, D-189). The stored `GameObject.controller` is the player the object entered under (CR 110.2a: its
 * owner, unless the effect that put it there said otherwise) and is what a spell or ability on the stack has (CR 112.7a); a control-changing effect
 * is a layer 2 continuous effect (CR 613.1b, applied after the copiable values of layer 1 and before everything else), so what a permanent's
 * controller is right now is derived. A spell on the stack is the exception: an effect that gives another player control of it (CR 701.12b, Sudden
 * Substitution) changes the stored controller itself (`rules/spell-control.ts`, `StackData.gainedControl` keeps who had it by default, CR 112.2). Every rule reads it through `controllerOf`, never from the field (`test/control-reads.test.ts`).
 *
 * The effects are `ContinuousEffect`s of change `control` (`state.continuousEffects`), in timestamp order (CR 613.7): the last one decides, and one
 * that ends leaves the rest. Nothing here reads `derive`: layer 2 comes before the layers `derive` applies and what static abilities of
 * permanents match ("creatures you control") needs the controller first.
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { effectsOn } from './effects-on';
import { type StaticControl, staticControls } from './static-control';

const NO_STATICS: readonly StaticControl[] = [];

/**
 * The controller of `obj` (CR 110.2): for a permanent on the battlefield the stored controller as the layer 2 effects on it change it, for any
 * other object (a spell or ability on the stack, a card in a hand or a graveyard) the stored one.
 */
export function controllerOf(state: GameState, obj: GameObject): SeatId {
  if (obj.zone !== 'battlefield') return obj.controller;
  return layerTwo(state, obj, true);
}

/**
 * `controllerOf` without the static control effects (`static-control.ts`): who controls `obj` as far as the effects of resolved spells and abilities go. What
 * `settleStaticControl` (`rules/static-control-sync.ts`) compares with, to see a static effect begin or end.
 */
export function controllerWithoutStatics(state: GameState, obj: GameObject): SeatId {
  if (obj.zone !== 'battlefield') return obj.controller;
  return layerTwo(state, obj, false);
}

/**
 * The layer 2 effects on `obj` applied in timestamp order (CR 613.1b, 613.7): the continuous effects of change `control` and, with `statics`, the static ability "The
 * monarch controls enchanted creature." of what is attached to it, which does nothing while there is no monarch.
 */
function layerTwo(state: GameState, obj: GameObject, statics: boolean): SeatId {
  const fixed = statics ? (staticControls(state).get(obj.id) ?? NO_STATICS) : NO_STATICS;
  if (state.continuousEffects.length === 0 && fixed.length === 0) return obj.controller;
  let seat = obj.controller;
  let next = 0;
  // CR 725.1: with no monarch the static effect does nothing; with one, that player controls the permanent. CR 613.1b, 303.4e (Control Magic): "You control enchanted creature."
  // is the controller of the permanent with the ability, read without the static control effects (an ability of that kind on the permanent that has this one is not read for it).
  const apply = (effect: StaticControl | undefined): void => {
    if (effect === undefined) return;
    if (effect.by === 'monarch') {
      if (state.monarch !== null) seat = state.monarch;
      return;
    }
    const source = state.objects[effect.source];
    if (source !== undefined) seat = controllerWithoutStatics(state, source);
  };
  for (const e of effectsOn(state, obj.id)) {
    for (; next < fixed.length && (fixed[next]?.timestamp ?? 0) < e.timestamp; next++) {
      apply(fixed[next]);
    }
    if (e.change.kind === 'control') seat = e.change.seat;
  }
  for (; next < fixed.length; next++) apply(fixed[next]);
  return seat;
}

/**
 * The patch that gives a permanent the new timestamp `timestamp` without a change of control (CR 613.7e: attached; 613.7f: turned face up or down;
 * 613.7g: transformed). The layer timestamp moves; the time it came under its controller's control (`controlStamp`, CR 302.6) stays.
 */
export function restampPatch(
  obj: GameObject,
  timestamp: number,
): { readonly timestamp: number; readonly controlStamp: number } {
  return { timestamp, controlStamp: controlStampOf(obj) };
}

/** When `obj` came under the control of the player it entered under (CR 302.6), whatever new layer timestamps it got since (`restampPatch`). */
export function controlStampOf(obj: GameObject): number {
  return obj.controlStamp ?? obj.timestamp;
}

/**
 * When `obj` last came under the control of the player who controls it now, as a timestamp (CR 302.6, Creatures: it must have been under its
 * controller's control without a break since that player's most recent turn began): the later of the time it came under its stored controller's control (`controlStampOf`), the time
 * control last went back to somebody as an effect ended (`controlChangedAt`) and the effect, among those on it, that gave control to a player other
 * than the one who had it before. An effect that gives control to the player who has it already changes nothing.
 */
export function controlledSince(state: GameState, obj: GameObject): number {
  let since = Math.max(controlStampOf(obj), obj.controlChangedAt ?? 0);
  if (obj.zone !== 'battlefield' || state.continuousEffects.length === 0) return since;
  let seat: SeatId = obj.controller;
  for (const e of effectsOn(state, obj.id)) {
    if (e.change.kind !== 'control' || e.change.seat === seat) continue;
    seat = e.change.seat;
    since = Math.max(since, e.timestamp);
  }
  return since;
}

/** When the effect that makes `obj` be controlled by another player than it entered under ends, as the view says it (D-189). */
export type ControlEnd =
  | 'endOfTurn'
  | 'never'
  | { readonly endOfTurnOf: SeatId }
  | { readonly whileControlling: ObjectId; readonly tapped?: true };

/**
 * For a permanent controlled by someone other than the player it entered under: when the control-changing effect that decides that ends, the last of the
 * effects on it (CR 613.7). Undefined for a permanent controlled by its stored controller.
 */
export function controlEndOf(state: GameState, obj: GameObject): ControlEnd | undefined {
  if (obj.zone !== 'battlefield' || controllerOf(state, obj) === obj.controller) return undefined;
  let found: ControlEnd | undefined;
  for (const e of effectsOn(state, obj.id)) {
    if (e.change.kind !== 'control') continue;
    if (e.until === 'endOfTurn') found = 'endOfTurn';
    else if (e.until === 'permanent') found = 'never';
    else if (e.until === 'nextUntapStep' || e.until === 'endOfCombat') found = undefined;
    else if (e.until.kind === 'turnEnd') found = { endOfTurnOf: e.until.seat };
    else if (e.until.kind === 'whileControlling') {
      found = {
        whileControlling: e.until.source,
        ...(e.until.tapped === true ? { tapped: true as const } : {}),
      };
    } else found = undefined;
  }
  return found;
}
