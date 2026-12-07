/**
 * "No more than one creature can attack each combat" and "No more than one creature can block each combat" (CR 508.1c, 509.1b, 604.1; Silent Arbiter): the static ability
 * `combatCreatureLimit` of a permanent on the battlefield, read from the abilities it has now. The least limit of the permanents that have one applies.
 */
import type { ObjectId } from '../ids';
import type { GameState } from '../state/types';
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

/** The permanents on the battlefield that limit how many creatures can attack them (`combatCreatureLimit` with `against: 'this'`), the least limit of each. */
export function attackLimitsAgainst(state: GameState): AttackLimitAgainst[] {
  const out: AttackLimitAgainst[] = [];
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || !mayHaveStatic(state, obj, 'combatCreatureLimit')) continue;
    let least: number | null = null;
    for (const a of derive(state, obj).abilities) {
      if (
        a.kind === 'static' &&
        a.static.kind === 'combatCreatureLimit' &&
        a.static.what === 'attack' &&
        a.static.against === 'this'
      ) {
        least = least === null ? a.static.max : Math.min(least, a.static.max);
      }
    }
    if (least !== null) out.push({ permanent: id, max: least });
  }
  return out;
}

/** How many more creatures may be declared as blockers in this combat: the limit less the creatures already declared (several defending players declare one after the other); null with no limit. */
export function blockersLeft(state: GameState): number | null {
  const limit = combatCreatureLimit(state, 'block');
  if (limit === null) return null;
  const declared = new Set((state.combat?.blocks ?? []).map((b) => b.blocker)).size;
  return Math.max(0, limit - declared);
}
