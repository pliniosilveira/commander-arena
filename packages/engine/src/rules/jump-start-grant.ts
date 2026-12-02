/**
 * Jump-start that an effect gives to a card of a graveyard until end of turn (CR 702.133a, 611.2a, 611.2c): "Target instant or sorcery card in your graveyard gains jump-start until end
 * of turn." (the effect `gainJumpStart`, Filigree Racer), which leaves a continuous effect that names the card. A card cast for it is cast as one with a printed jump-start is
 * (`CastAlternative` `jumpStart`): from its owner's graveyard, discarding a card as an additional cost, exiled whenever it leaves the stack.
 */
import type { Effect } from '../ast/types';
import type { SeatId } from '../ids';
import { allocateTimestamp } from '../state/ops';
import type {
  ChosenTarget,
  ContinuousEffect,
  GameObject,
  GameState,
  ResolutionContext,
} from '../state/types';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

/**
 * "Target instant or sorcery card in your graveyard gains jump-start until end of turn" (CR 611.2a, 611.2c): one continuous effect for each card the selector names that is in the
 * graveyard of the controller (its owner) as the effect resolves, until the end of the turn. A target that left the graveyard is a new object and gets nothing (CR 400.7, 608.2b).
 */
export function runGainJumpStart(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'gainJumpStart' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const cards = resolveObjects(state, effect.objects, ctx, targets).filter((id) => {
    const card = state.objects[id];
    return card?.zone === 'graveyard' && card.owner === res.controller;
  });
  let next = state;
  const created: ContinuousEffect[] = [];
  for (const id of cards) {
    const [timestamp, stamped] = allocateTimestamp(next);
    next = stamped;
    created.push({
      id: `ce${timestamp}`,
      timestamp,
      objects: [id],
      until: 'endOfTurn',
      change: { kind: 'jumpStart' },
    });
  }
  if (created.length === 0) return done(state);
  return done({ ...next, continuousEffects: [...next.continuousEffects, ...created] });
}

/** Whether `obj`, a card in the graveyard of `seat` (its owner), has jump-start because an effect named it this turn (CR 702.133a, 611.2a). */
export function hasGrantedJumpStart(state: GameState, seat: SeatId, obj: GameObject): boolean {
  if (obj.zone !== 'graveyard' || obj.owner !== seat) return false;
  return state.continuousEffects.some(
    (e) => e.change.kind === 'jumpStart' && e.objects.includes(obj.id),
  );
}
