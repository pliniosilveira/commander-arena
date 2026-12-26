/**
 * "Exile any number of cards from your hand face down. Put that many cards from the top of your library into your hand. Then look at the exiled cards and put them on top of your
 * library in any order." (Scroll Rack; CR 406.3, 401.4, 608.2c, 121.4: putting cards into a hand is not drawing them). The controller first chooses the cards (a `choosePermanent`
 * of the move, none to all), then the cards of the top go to their hand, the exiled cards go back on top, and they order them there (`arrange`, purpose `reorder`).
 */

import { getSeat } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { moveInstructions } from './effect-support';
import { done, type StepOutcome } from './step-outcome';

/** The first step: asks which cards of the hand are exiled face down, `moved` starting empty. */
export function exchangeHandWithLibraryTop(state: GameState, res: ResolutionContext): StepOutcome {
  const hand = getSeat(state, res.controller).hand.length;
  if (hand === 0) return done(state);
  return {
    ...done(
      state,
      [],
      [
        {
          kind: 'chooseMove',
          filter: { zone: 'hand', controller: 'you' },
          count: hand,
          to: 'exile',
          faceDown: true,
          position: 'top',
          optional: true,
          chosen: null,
        },
        { kind: 'exchangeTopCards' },
      ],
    ),
    lastMoved: [],
  };
}

/** The second step: that many cards of the top come to the hand, then the exiled cards go back on top and are ordered. */
export function runExchangeTopCards(state: GameState, res: ResolutionContext): StepOutcome {
  const exiled = (res.lastMoved ?? []).filter((id) => state.objects[id]?.zone === 'exile');
  if (exiled.length === 0) return done(state);
  const library = getSeat(state, res.controller).library;
  const taken = library.slice(0, exiled.length);
  return done(
    state,
    [],
    [
      ...moveInstructions(taken, 'hand'),
      ...moveInstructions(exiled, 'library'),
      // What is on top beyond the library as it was after the cards were taken is what came back (a commander may have gone to the command zone instead, CR 903.9b).
      { kind: 'orderReturnedCards', below: library.length - taken.length },
    ],
  );
}

/** The last step: the cards that came back are looked at and put in any order. */
export function runOrderReturnedCards(
  state: GameState,
  res: ResolutionContext,
  instruction: Extract<Instruction, { kind: 'orderReturnedCards' }>,
): StepOutcome {
  const count = getSeat(state, res.controller).library.length - instruction.below;
  return count <= 0
    ? done(state)
    : done(
        state,
        [],
        [{ kind: 'arrange', purpose: 'reorder', seat: res.controller, count, arranged: null }],
      );
}
