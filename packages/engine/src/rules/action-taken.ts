/**
 * "Whenever you gain life, you may put that many +1/+1 counters on each creature you control. Do this only once each turn." (CR 603.2h, D-256):
 * the ability triggers only if its controller has not yet taken the action it represents this turn. The action is taken as the ability resolves
 * and its effect begins: an ability without "you may" at the start of its resolution, one with "you may" when its controller accepts. The
 * triggering side is `limitOncePerTurn` in `triggers.ts`; this records what that side reads. The record is of the source object, the ability and the
 * player who took the action (CR 603.2h: "its source's controller"): a permanent that changes controller, or that leaves and returns as a new object
 * (CR 400.7), starts again. Two permanents with the same ability are two sources, each with its own limit (no ruling found to say otherwise). The ability is
 * named by its fingerprint (`abilityKey`), not its place in the list of abilities, which moves when an ability before it is lost (CR 613.1f).
 */
import type { ObjectId } from '../ids';
import type { GameState, StackAbility } from '../state/types';
import { abilityKey } from './ability-key';
import { controllerOf } from './control';

/** Records that the triggered ability on the stack as `object` has had its action taken this turn; the state itself for any other object. */
export function recordActionTaken(state: GameState, object: ObjectId): GameState {
  const obj = state.objects[object];
  const stack = obj?.stack;
  const ability = stack?.ability ?? null;
  if (
    obj === undefined ||
    ability?.kind !== 'triggered' ||
    ability.doOnlyOnceEachTurn !== true ||
    stack?.source === null ||
    stack?.source === undefined
  ) {
    return state;
  }
  // CR 603.2h: the player is the controller of the source, which is the controller of its triggered ability, and "its source's controller" is who
  // has taken the action: a permanent that changes hands mid-turn has a controller that has not taken it yet.
  const entry = {
    object: stack.source,
    ability: abilityKey(ability),
    seat: controllerOf(state, obj),
  };
  if (
    state.turnLog.actionTaken.some(
      (a) => a.object === entry.object && a.ability === entry.ability && a.seat === entry.seat,
    )
  ) {
    return state;
  }
  return {
    ...state,
    turnLog: { ...state.turnLog, actionTaken: [...state.turnLog.actionTaken, entry] },
  };
}

/** The text two triggered abilities of one permanent share when they are one printed ability (`abilityResolvedTimes`, Galadriel group 1). */
export function resolutionKey(ability: {
  readonly effect: unknown;
  readonly modes?: unknown;
}): string {
  return JSON.stringify([ability.effect, ability.modes ?? null]);
}

/** Whether an activated ability reads how often it has been activated this turn (the condition `abilityActivatedTimes`, Dragon Whelp). */
export function readsActivationCount(ability: StackAbility): boolean {
  if (ability.kind !== 'activated') return false;
  return JSON.stringify([ability.effect, ability.modes ?? null]).includes(
    '"abilityActivatedTimes"',
  );
}

/** How many times the activated ability resolving as `object` was activated this turn by its source, this activation included (0 for anything else). CR 602.2, 608.2c. */
export function activationCount(state: GameState, object: ObjectId): number {
  const stack = state.objects[object]?.stack;
  const ability = stack?.ability ?? null;
  if (ability === null || stack?.source === null || stack?.source === undefined) return 0;
  const key = resolutionKey(ability);
  const source = stack.source;
  return state.turnLog.activated.filter((a) => a.object === source && a.counted === key).length;
}

/** What `readsResolutionCount` found for an ability object: the text of an ability is scanned once (every triggered ability that resolves asks). */
const READS_COUNT = new WeakMap<object, boolean>();

/** Whether the triggered or activated ability reads how often it has resolved this turn (the condition `abilityResolvedTimes`; issue 345: an activated ability too). */
export function readsResolutionCount(ability: StackAbility): boolean {
  if (ability.kind !== 'triggered' && ability.kind !== 'activated') return false;
  const known = READS_COUNT.get(ability);
  if (known !== undefined) return known;
  const reads = JSON.stringify([ability.effect, ability.modes ?? null]).includes(
    '"abilityResolvedTimes"',
  );
  READS_COUNT.set(ability, reads);
  return reads;
}

/**
 * CR 608.2c (Galadriel group 1, "if this is the second time this ability has resolved this turn"): records that the triggered ability on the stack as `object` began to
 * resolve, when it reads the count; the state itself for any other object.
 */
export function recordResolution(state: GameState, object: ObjectId): GameState {
  const stack = state.objects[object]?.stack;
  const ability = stack?.ability ?? null;
  if (
    ability === null ||
    !readsResolutionCount(ability) ||
    stack?.source === null ||
    stack?.source === undefined
  ) {
    return state;
  }
  const entry = { object: stack.source, key: resolutionKey(ability) };
  return {
    ...state,
    turnLog: { ...state.turnLog, resolved: [...(state.turnLog.resolved ?? []), entry] },
  };
}

/** How many times the triggered ability resolving as `object` has resolved this turn, this resolution included (0 for anything else). */
export function resolutionCount(state: GameState, object: ObjectId): number {
  const stack = state.objects[object]?.stack;
  const ability = stack?.ability ?? null;
  if (ability === null || stack?.source === null || stack?.source === undefined) return 0;
  const key = resolutionKey(ability);
  const source = stack.source;
  return (state.turnLog.resolved ?? []).filter((r) => r.object === source && r.key === key).length;
}
