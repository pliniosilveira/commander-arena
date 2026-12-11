/**
 * "It becomes plotted" (Jace Reawakened, CR 702.170a-d): an effect, not the plot special action, makes a card in exile a plotted card. The card stays where it is (the effect that
 * exiled it did the move) and remembers the turn it became plotted in (`GameObject.plottedTurn`): its owner may cast it from exile without paying its mana cost during their main phase
 * while the stack is empty, in any later turn (CR 702.170d; `mayCastPlotted`). No cost is paid and no priority is passed: it does not use the stack and is no special action.
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import { patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { derive } from './derive';
import { done, type StepOutcome } from './step-outcome';

/** Each card of `moved` that is in exile and is not a land becomes plotted this turn, and its owner is named in the `plotted` event. */
export function runBecomePlotted(
  state: GameState,
  _node: Extract<Effect, { kind: 'becomePlotted' }>,
  moved: readonly ObjectId[],
): StepOutcome {
  let next = state;
  const events: GameEvent[] = [];
  for (const id of moved) {
    const card = next.objects[id];
    // CR 702.170a: a plot ability is on a card that is not a land; a card that is not in exile (a replacement effect put it elsewhere) is not plotted.
    if (card === undefined || card.zone !== 'exile' || derive(next, card).types.includes('land')) {
      continue;
    }
    next = patchObject(next, id, { plottedTurn: next.turn.number });
    events.push({ kind: 'plotted', seat: card.owner, object: id });
  }
  return done(next, events);
}
