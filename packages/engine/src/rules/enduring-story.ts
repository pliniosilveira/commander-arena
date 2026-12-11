/**
 * The enduring story (Storied): a designation a player has, kept on the seat (`SeatState.enduringStory`, read through `rules/designations.ts`) for the rest of the game, which nothing in the
 * engine takes away. Storied on a permanent is a static ability, "If you control three or more artifacts, legendaries, and/or Sagas, you have an enduring story for the rest of the game";
 * the engine reads it, as it reads Ascend (`rules/city-blessing.ts`), as a check made with the state-based actions. It is not a trigger and does not use the stack. Scryfall rulings
 * (unverified: the CR text of Storied was not available): a permanent counts once however many of the three qualities it has, a player who controls three such permanents but none
 * with Storied does not get it, and the player gets it before a permanent that leaves at once (the legend rule, 0 toughness) is gone, which the check made after every action gives.
 */

import type { SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { patchSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';

/** Three permanents that are artifacts, legendary and/or Sagas. */
const PERMANENTS_NEEDED = 3;

/**
 * Gives an enduring story to every player who does not have one, controls at least three permanents that are each an artifact, legendary or a Saga, and controls a permanent with Storied.
 * A permanent that lost its abilities does not have Storied (layer 6, read from `derive`). Returns null when nobody gets it.
 */
export function gainEnduringStories(
  state: GameState,
): { readonly state: GameState; readonly events: GameEvent[] } | null {
  const waiting = state.seats.filter((s) => !s.hasLost && s.enduringStory !== true);
  if (waiting.length === 0) return null;
  const counted = new Map<SeatId, number>();
  const hasStoried = new Set<SeatId>();
  for (const obj of Object.values(state.objects)) {
    if (obj.zone !== 'battlefield') continue;
    const seat = controllerOf(state, obj);
    const d = derive(state, obj);
    if (
      d.types.includes('artifact') ||
      d.supertypes.includes('legendary') ||
      d.subtypes.includes('Saga')
    ) {
      counted.set(seat, (counted.get(seat) ?? 0) + 1);
    }
    if (d.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'storied')) {
      hasStoried.add(seat);
    }
  }
  let next = state;
  const events: GameEvent[] = [];
  for (const s of waiting) {
    if ((counted.get(s.id) ?? 0) < PERMANENTS_NEEDED || !hasStoried.has(s.id)) continue;
    next = patchSeat(next, s.id, { enduringStory: true });
    events.push({ kind: 'enduringStoryGained', seat: s.id });
  }
  return events.length === 0 ? null : { state: next, events };
}
