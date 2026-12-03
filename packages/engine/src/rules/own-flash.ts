/**
 * The spell's own flash permission and what it costs (CR 601.3b, 601.2f, 601.2h, 118.8; Tegwyll's Scouring, Rout): `castAsThoughFlash` with `spells: this` may carry a cost, the tapping of
 * permanents (`instantSpeedTap`) or more mana (`instantSpeedMana`), paid exactly when the permission is what lets the spell be cast now. Kept apart from `legality.ts` because the total
 * cost (`cast-cost.ts`) reads it and `legality.ts` reads the total cost.
 */
import type { Cost, ObjectFilter, StaticEffect } from '../ast/types';
import type { CardFace } from '../cards/definition';
import type { SeatId } from '../ids';
import { definitionOf, printedCard } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { derive } from './derive';
import { flashPermissionSources } from './derive-statics';
import { hasKeyword } from './keywords';
import { nextSpellFlash } from './next-spell';
import { hasGrantedFlashCasting } from './player-flash';
import { matchesFilter } from './select';

export function faceOf(state: GameState, obj: GameObject): CardFace | null {
  // A copy of a spell has the face it copies (CR 707.10, D-129).
  const card = printedCard(obj);
  if (card === null) return null;
  return definitionOf(state, card).faces[obj.face] ?? null;
}

/** CR 117.1a / 307.1: sorcery timing is the active player's main phase with an empty stack. */
export function hasSorceryTiming(state: GameState, seat: SeatId): boolean {
  const { turn } = state;
  return (
    turn.activeSeat === seat &&
    (turn.step === 'precombatMain' || turn.step === 'postcombatMain') &&
    state.stack.length === 0
  );
}

/**
 * CR 601.3b, 702.8a (D-139): whether a static ability of a permanent `seat` controls lets them cast the spell `obj` at the timing of
 * an instant: the filter of a `castAsThoughFlash` ability describes the spell as it is cast (on the stack, CR 601.2a), whose controller
 * is the caster. The permission is the controller's alone (every player's with `anyPlayer`); it does not give the spell the flash keyword.
 */
export function flashPermitted(state: GameState, seat: SeatId, spell: GameObject): boolean {
  return flashPermissionSources(state).some(
    (source) =>
      (source.anyPlayer || controllerOf(state, source.object) === seat) &&
      // Kianne, Corrupted Memory: the permission of a permanent applies "as long as" its condition holds, for the controller of the permanent.
      (source.condition === undefined ||
        evaluateCondition(state, source.condition, {
          controller: controllerOf(state, source.object),
          source: source.object.id,
        })) &&
      matchesFilter(
        state,
        spell,
        { ...source.spells, zone: 'stack' },
        { controller: seat, source: source.object.id },
      ),
  );
}

/**
 * CR 601.3b, 601.2h, 118.8 (Tegwyll's Scouring): the permanents the spell's own flash permission has the caster tap as a cost of the cast (`castAsThoughFlash.instantSpeedTap`), or null.
 * It is a cost exactly when the permission is what lets the spell be cast now (the other ways to cast it at this time are tried first, as `castTiming` does): at a time a sorcery could
 * be cast, or with flash from another source, nothing is tapped.
 */
export function instantSpeedTapOf(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): { readonly filter: ObjectFilter; readonly count: number } | null {
  const tap = ownFlashStatics(state, obj).flatMap((s) =>
    s.instantSpeedTap !== undefined ? [s.instantSpeedTap] : [],
  )[0];
  if (tap === undefined) return null;
  return permissionIsWhatAllowsNow(state, seat, obj) ? tap : null;
}

/**
 * CR 601.3b, 601.2f, 118.8 (Rout): the mana the spell's own flash permission has the caster pay in addition to the other costs (`castAsThoughFlash.instantSpeedMana`), or null. As with
 * `instantSpeedTapOf`, it is a cost exactly when the permission is what lets the spell be cast now: at a time a sorcery could be cast, or with flash from another source, nothing more is paid.
 */
export function instantSpeedManaOf(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): readonly Cost[] | null {
  const mana = ownFlashStatics(state, obj).flatMap((s) =>
    s.instantSpeedMana !== undefined ? [s.instantSpeedMana] : [],
  )[0];
  if (mana === undefined) return null;
  return permissionIsWhatAllowsNow(state, seat, obj) ? mana : null;
}

/** The spell's own `castAsThoughFlash` statics (`spells: this`) on the face being cast. */
export function ownFlashStatics(
  state: GameState,
  obj: GameObject,
): Extract<StaticEffect, { kind: 'castAsThoughFlash' }>[] {
  return (faceOf(state, obj)?.abilities ?? []).flatMap((a) =>
    a.kind === 'static' && a.static.kind === 'castAsThoughFlash' && 'kind' in a.static.spells
      ? [a.static]
      : [],
  );
}

/** Whether none of the other ways to cast the spell now applies, so its own flash permission is what lets it be cast (the order `castTiming` tries them in). */
function permissionIsWhatAllowsNow(state: GameState, seat: SeatId, obj: GameObject): boolean {
  if (derive(state, obj).types.includes('instant') || hasKeyword(state, obj, 'flash')) return false;
  if (flashPermitted(state, seat, obj) || hasGrantedFlashCasting(state, seat)) return false;
  if (nextSpellFlash(state, seat, obj)) return false;
  return !hasSorceryTiming(state, seat);
}
