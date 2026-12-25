/**
 * "No more than one creature can attack each combat" and "No more than one creature can block each combat" (CR 508.1c, 509.1b, 604.1; Silent Arbiter): the static ability
 * `combatCreatureLimit` of a permanent on the battlefield, read from the abilities it has now. The least limit of the permanents that have one applies.
 */

import type { Condition } from '../ast/types';
import type { SeatId } from '../ids';
import type { AttackTarget } from '../state/combat-types';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';
import { staticConditionHolds } from './static-conditions';

/** Whether the static ability is one that applies now: its condition, if it has one, holds (CR 604.2). */
function applies(state: GameState, obj: GameObject, condition: Condition | undefined): boolean {
  return condition === undefined || staticConditionHolds(state, condition, obj);
}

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
        a.static.against === undefined &&
        applies(state, obj, a.condition)
      ) {
        least = least === null ? a.static.max : Math.min(least, a.static.max);
      }
    }
  }
  return least;
}

/** A per-target attack limit: no more than `max` creatures can be declared as attacking `target` (a permanent, or a player: CR 508.1c). */
export interface AttackLimitAgainst {
  readonly target: AttackTarget;
  readonly max: number;
}

/** A key of an attack target, for counting by target. */
export const targetKey = (t: AttackTarget): string =>
  t.kind === 'player' ? `p${t.seat}` : `o${t.object}`;

/**
 * The players and permanents that limit how many creatures can attack them, the least limit of each: a permanent's own `combatCreatureLimit` with `against: 'this'`, its controller as a
 * player with `against: 'you'`, and the limit every planeswalker its controller controls has from one with `against: 'yourPlaneswalkers'` (Tomik, Orzhov Lawmage; CR 508.1c, 604.1, 613.1f).
 */
export function attackLimitsAgainst(state: GameState): AttackLimitAgainst[] {
  const least = new Map<string, AttackLimitAgainst>();
  const add = (target: AttackTarget, max: number): void => {
    const key = targetKey(target);
    const known = least.get(key);
    least.set(key, { target, max: known === undefined ? max : Math.min(known.max, max) });
  };
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || !mayHaveStatic(state, obj, 'combatCreatureLimit')) continue;
    for (const a of derive(state, obj).abilities) {
      if (
        a.kind !== 'static' ||
        a.static.kind !== 'combatCreatureLimit' ||
        a.static.what !== 'attack' ||
        a.static.against === undefined ||
        !applies(state, obj, a.condition)
      ) {
        continue;
      }
      if (a.static.against === 'this') {
        add({ kind: 'permanent', object: id }, a.static.max);
        continue;
      }
      const owner = controllerOf(state, obj);
      if (a.static.against === 'you') {
        add({ kind: 'player', seat: owner }, a.static.max);
        continue;
      }
      for (const otherId of state.battlefield) {
        const other = state.objects[otherId];
        if (
          other !== undefined &&
          controllerOf(state, other) === owner &&
          derive(state, other).types.includes('planeswalker')
        ) {
          add({ kind: 'permanent', object: otherId }, a.static.max);
        }
      }
    }
  }
  return [...least.values()];
}

/**
 * How many more creatures may be declared as blockers by `defender` in this combat: the limit on all blockers less those already declared (several defending players declare one after
 * the other), and the limit on that player's own ("can't block with more than one creature this combat", CR 509.1b); null with no limit.
 */
export function blockersLeft(state: GameState, defender: SeatId): number | null {
  const declared = new Set((state.combat?.blocks ?? []).map((b) => b.blocker));
  const overall = combatCreatureLimit(state, 'block');
  let room = overall === null ? null : Math.max(0, overall - declared.size);
  for (const e of state.continuousEffects) {
    if (e.change.kind !== 'blockerLimit' || e.change.seat !== defender) continue;
    const own = [...declared].filter((id) => {
      const obj = state.objects[id];
      return obj !== undefined && controllerOf(state, obj) === defender;
    }).length;
    const left = Math.max(0, e.change.max - own);
    room = room === null ? left : Math.min(room, left);
  }
  return room;
}
