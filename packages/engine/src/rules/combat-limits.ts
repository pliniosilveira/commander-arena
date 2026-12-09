/**
 * "No more than one creature can attack each combat" and "No more than one creature can block each combat" (CR 508.1c, 509.1b, 604.1; Silent Arbiter): the static ability
 * `combatCreatureLimit` of a permanent on the battlefield, read from the abilities it has now. The least limit of the permanents that have one applies.
 */
import type { ObjectId } from '../ids';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';

/** The most creatures that can attack (`attack`) or block (`block`) in a combat, or null when nothing limits them. */
export function combatCreatureLimit(state: GameState, what: 'attack' | 'block'): number | null {
  let least: number | null = null;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || !mayHaveStatic(state, obj, 'combatCreatureLimit')) continue;
    for (const a of derive(state, obj).abilities) {
      if (
        a.kind === 'static' &&
        a.static.kind === 'combatCreatureLimit' &&
        a.static.what === what &&
        a.static.against === undefined
      ) {
        least = least === null ? a.static.max : Math.min(least, a.static.max);
      }
    }
  }
  return least;
}

/** A per-permanent attack limit: no more than `max` creatures can be declared as attacking `permanent` ("No more than one creature can attack ~ each combat", CR 508.1c). */
export interface AttackLimitAgainst {
  readonly permanent: ObjectId;
  readonly max: number;
}

/**
 * The permanents on the battlefield that limit how many creatures can attack them, the least limit of each: a permanent's own `combatCreatureLimit` with `against: 'this'`, and the limit
 * every planeswalker its controller controls has from a permanent with `against: 'yourPlaneswalkers'` (Tomik, Orzhov Lawmage; CR 508.1c, 604.1, 613.1f).
 */
export function attackLimitsAgainst(state: GameState): AttackLimitAgainst[] {
  const least = new Map<ObjectId, number>();
  const add = (permanent: ObjectId, max: number): void => {
    const known = least.get(permanent);
    least.set(permanent, known === undefined ? max : Math.min(known, max));
  };
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || !mayHaveStatic(state, obj, 'combatCreatureLimit')) continue;
    for (const a of derive(state, obj).abilities) {
      if (
        a.kind !== 'static' ||
        a.static.kind !== 'combatCreatureLimit' ||
        a.static.what !== 'attack' ||
        a.static.against === undefined
      ) {
        continue;
      }
      if (a.static.against === 'this') {
        add(id, a.static.max);
        continue;
      }
      const owner = controllerOf(state, obj);
      for (const otherId of state.battlefield) {
        const other = state.objects[otherId];
        if (
          other !== undefined &&
          controllerOf(state, other) === owner &&
          derive(state, other).types.includes('planeswalker')
        ) {
          add(otherId, a.static.max);
        }
      }
    }
  }
  return [...least].map(([permanent, max]) => ({ permanent, max }));
}

/** How many more creatures may be declared as blockers in this combat: the limit less the creatures already declared (several defending players declare one after the other); null with no limit. */
export function blockersLeft(state: GameState): number | null {
  const limit = combatCreatureLimit(state, 'block');
  if (limit === null) return null;
  const declared = new Set((state.combat?.blocks ?? []).map((b) => b.blocker)).size;
  return Math.max(0, limit - declared);
}
