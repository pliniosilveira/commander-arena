/**
 * The suspended cards of a game (CR 702.62b): a card in exile that has suspend, printed or given to it, and a time counter. A module of its own, which reads only the derived
 * characteristics, so that targets and amounts can list them without depending on what resolves a time travel.
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { derive } from './derive';
import { TIME_COUNTER } from './time-counter';

/** Whether the card has suspend, printed or given to it (a layer 6 effect `derive` applies). */
export function hasSuspendAbility(state: GameState, card: GameObject): boolean {
  return derive(state, card).abilities.some(
    (a) => a.kind === 'keyword' && a.keyword.kind === 'suspend',
  );
}

/** Every suspended card, whoever owns it, in the order they came to exile. */
export function allSuspendedCards(state: GameState): ObjectId[] {
  return state.exile.filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined && (card.counters[TIME_COUNTER] ?? 0) > 0 && hasSuspendAbility(state, card)
    );
  });
}

/** The suspended cards `seat` owns, in the order they came to exile. */
export function suspendedCards(state: GameState, seat: SeatId): ObjectId[] {
  return allSuspendedCards(state).filter((id) => state.objects[id]?.owner === seat);
}
