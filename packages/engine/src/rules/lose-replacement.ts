/**
 * "If you would lose the game, instead exile ~ and your life total becomes 1" (The Golden Throne; CR 104.3, 614.1a, 119.5, 614.5): the replacement effects of the permanents a
 * player controls that replace the loss of the game. Both ways a player loses go through `replaceLoss` before they are marked as lost: the state-based actions (`rules/sba.ts`,
 * CR 704.5a, 704.5b, 704.5c, 704.6c) and an effect that says a player loses the game (`rules/lose-game.ts`, CR 104.3e). A player who concedes (CR 104.3a) is not replaced.
 *
 * The replacement applies once to the event (CR 614.5) and the loss is not marked: the permanent is exiled and the life total set. A condition the replacement does not undo (ten
 * poison counters, 21 commander damage) still holds at the next check of state-based actions, which then finds another replacement or the loss. The player who would lose controls
 * the permanent; when several apply the oldest permanent goes first (CR 613.7), as for the replacements of a death (`docs/ROADMAP.md`).
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat, patchSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { gainLifeOf, loseLifeOf } from './effect-support';
import { askingFlow } from './damage-order';
import { moveObject } from './zones';

/** The permanents of `seat` with a `loseGameInstead` replacement, oldest first, each with the life total it sets. */
function sources(state: GameState, seat: SeatId): { id: ObjectId; lifeTotal: number }[] {
  const found: { id: ObjectId; lifeTotal: number; timestamp: number }[] = [];
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    for (const ability of derive(state, obj).abilities) {
      if (ability.kind === 'replacement' && ability.replacement.kind === 'loseGameInstead') {
        found.push({ id, lifeTotal: ability.replacement.lifeTotal, timestamp: obj.timestamp });
        break;
      }
    }
  }
  return found.sort((a, b) => a.timestamp - b.timestamp);
}

/**
 * The state after the first replacement that applies to `seat` losing the game, or null when none does. The permanent is exiled (CR 614.1a) and the life total becomes the number
 * (CR 119.5: the player gains or loses the life that takes it there). The state a drawing from an empty library left (CR 704.5b) is spent with the loss it would have made.
 */
export function replaceLoss(
  input: GameState,
  seat: SeatId,
): { readonly state: GameState; readonly events: GameEvent[] } | null {
  const [first] = sources(input, seat);
  if (first === undefined) return null;
  const events: GameEvent[] = [];
  let state = patchSeat(input, seat, { drewFromEmptyLibrary: false });
  const moved = moveObject(state, { object: first.id, to: 'exile' });
  if (moved.kind === 'done') {
    state = moved.state;
    events.push(...moved.events);
  }
  const from = getSeat(state, seat).life;
  const delta = first.lifeTotal - from;
  if (delta > 0) {
    // CR 119.5: the player gains the life that takes the life total to the number, so what applies to gaining life applies (CR 119.7 can stop it). Two replacements of the gain
    // to order are not asked here (`docs/ROADMAP.md`): the life total is set to the number.
    const gained = gainLifeOf(state, seat, delta, askingFlow(), first.id as ObjectId);
    if (gained.kind === 'gained') {
      state = gained.state;
      events.push(...gained.events);
    } else {
      state = patchSeat(state, seat, { life: first.lifeTotal });
      events.push({ kind: 'lifeChanged', seat, from, to: first.lifeTotal });
    }
  } else if (delta < 0) {
    const lost = loseLifeOf(state, seat, -delta);
    state = lost.state;
    events.push(...lost.events);
  }
  return { state, events };
}
