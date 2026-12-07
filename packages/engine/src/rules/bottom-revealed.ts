/**
 * "Then each opponent puts the other cards they revealed this way on the bottom of their library in a random order." (Gift of Perfection, CR 401.4, 401.5, 701.20a, 608.2c): the
 * `bottomRevealed` effect. The cards the `revealUntil` effects of this resolution revealed (`ResolutionContext.revealedCards`) that are still in a library (a card that was
 * put elsewhere since is a new object and is not one of them) go on the bottom of the library they are in, each player's cards in an order the seeded generator makes, the
 * players in turn order from the active player (CR 101.4). A commander among them asks its owner (CR 903.9b, `bottomInRandomOrder`).
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { bottomInRandomOrder } from './look-take';
import { apnapOrder } from './select';
import { done, type StepOutcome } from './step-outcome';

export function runBottomRevealed(state: GameState, res: ResolutionContext): StepOutcome {
  const bySeat = new Map<SeatId, ObjectId[]>();
  for (const id of res.revealedCards ?? []) {
    const card = state.objects[id];
    if (card === undefined || card.zone !== 'library') continue;
    bySeat.set(card.owner, [...(bySeat.get(card.owner) ?? []), id]);
  }
  let next = state;
  const events: GameEvent[] = [];
  const front: Instruction[] = [];
  for (const seat of apnapOrder(state, [...bySeat.keys()])) {
    const out = bottomInRandomOrder(next, seat, bySeat.get(seat) ?? []);
    next = out.state;
    events.push(...out.events);
    front.push(...out.front);
  }
  return done(next, events, front);
}
