/**
 * "Cumulative upkeep—Put two cards from a single graveyard on the bottom of their owner's library." (Jötun Grunt; CR 702.24a). The controller picks, for each age counter, two cards of
 * one graveyard, one `chooseCards` decision of purpose `graveyardUpkeep` per card (the first of all may name none, which declines and sacrifices). Nothing moves until every card is
 * picked, then all go to the bottom of their owners' libraries. With too few pairs in the graveyards the cost can't be paid and the permanent is sacrificed.
 */
import type { ObjectId } from '../ids';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { moveInstructions } from './effect-support';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';

type GraveyardUpkeep = Extract<Instruction, { kind: 'graveyardUpkeep' }>;

export function runGraveyardUpkeep(
  state: GameState,
  res: ResolutionContext,
  ins: GraveyardUpkeep,
): StepOutcome {
  const sacrifice: Instruction = {
    kind: 'effect',
    effect: { kind: 'sacrifice', objects: { kind: 'this' } },
  };
  // The first question answered with no card: the cost is declined.
  if (ins.chosen !== null && ins.chosen.length === 0) return done(state, [], [sacrifice]);
  // The pick is recorded before the next question is asked, since the instruction that asks stays at the head of the queue.
  if (ins.chosen !== null) {
    return done(state, [], [{ ...ins, taken: [...ins.taken, ...ins.chosen], chosen: null }]);
  }
  const { taken } = ins;
  if (taken.length === 2 * ins.age)
    return done(state, [], moveInstructions(taken, 'library', 'bottom'));
  const free = state.seats.map((seat) => seat.graveyard.filter((id) => !taken.includes(id)));
  const pairs = free.reduce((sum, cards) => sum + Math.floor(cards.length / 2), 0);
  if (taken.length === 0 && pairs < ins.age) return done(state, [], [sacrifice]);
  // The second card of a pair is of the first's graveyard; a first card only where two are left.
  const half = taken.length % 2 === 1 ? taken[taken.length - 1] : undefined;
  const legal: ObjectId[] =
    half === undefined
      ? free.filter((cards) => cards.length >= 2).flat()
      : (free[state.objects[half]?.owner ?? res.controller] ?? []).slice();
  const info = sourceInfo(state, res.source);
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'chooseCards',
      seat: ins.seat,
      source: res.object,
      purpose: 'graveyardUpkeep',
      zone: 'graveyard',
      legal,
      min: taken.length === 0 ? 0 : 1,
      max: 1,
      reveal: true,
      prompt:
        half === undefined
          ? `${info?.name ?? 'Cumulative upkeep'}: choose the first of two cards of one graveyard to put on the bottom of their owner's library (${taken.length / 2 + 1} of ${ins.age}).`
          : `${info?.name ?? 'Cumulative upkeep'}: choose the second card of that graveyard (${(taken.length + 1) / 2} of ${ins.age}).`,
    },
  };
}
