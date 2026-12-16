/**
 * The answer of an opponent to "you draw a card, or return your creature" (CR 101.4, 608.2d, rules/return-unless-draw.ts): the choice is recorded on the `returnUnlessDraw` instruction at
 * the head of the queue, logged as an `optionChosen` event (it is public: the opponents after this one see it), and the resolution goes on, to the next opponent or, when all have
 * chosen, to the draws and the returns. Kept apart from `stack.ts`, which holds the other answers, to stay small.
 */
import type { GameEvent } from '../state/events';
import type { GameState, Instruction } from '../state/types';
import { DRAW_OPTION } from './return-unless-draw';
import { continueResolution, type ResolveOutcome } from './stack';

/** Null when no such question is waiting for this answer, or the option is not one of those offered. */
export function answerResolutionReturnUnlessDraw(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending;
  if (
    !res ||
    head?.kind !== 'returnUnlessDraw' ||
    d?.kind !== 'chooseOption' ||
    d.purpose !== 'returnUnlessDraw' ||
    !d.options.includes(option)
  ) {
    return null;
  }
  const updated: Instruction = {
    ...head,
    decisions: [...head.decisions, { seat: d.seat, draw: option === DRAW_OPTION }],
  };
  const event: GameEvent = {
    kind: 'optionChosen',
    seat: d.seat,
    source: d.source,
    purpose: 'returnUnlessDraw',
    option,
  };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [event],
  );
}
