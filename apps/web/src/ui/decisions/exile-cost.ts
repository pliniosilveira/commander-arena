import type { Action, ObjectId } from '@commander-arena/engine';

/** The cards a cost "Exile N cards from your graveyard" exiles when the player names none: the first N of the candidates, which the engine lists oldest first (CR 118.3). */
export function defaultExiled(candidates: readonly ObjectId[], count: number): readonly ObjectId[] {
  return candidates.slice(0, count);
}

/** Ticks or unticks a card; a tick beyond the count drops the earliest ticked one, so the choice always has at most `count` cards. */
export function toggleExiled(
  picked: readonly ObjectId[],
  id: ObjectId,
  count: number,
): readonly ObjectId[] {
  if (picked.includes(id)) return picked.filter((p) => p !== id);
  return [...picked, id].slice(-count);
}

/** The activation that exiles exactly the cards ticked (the engine refuses fewer or more). */
export function exileAction(
  action: Extract<Action, { kind: 'activateAbility' }>,
  picked: readonly ObjectId[],
): Action {
  return { ...action, exiled: picked };
}
