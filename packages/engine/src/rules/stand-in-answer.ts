/**
 * The controller's answer to the question who makes the choice of a player who has left the game (CR 800.4g, rules/stand-in.ts): the player chosen is recorded on the
 * `chooseStandIn` instruction at the head of the queue, and the resolution goes on, asking that player the choice. Kept apart from `stack.ts`, which holds the other answers,
 * to stay small.
 */
import type { GameState, Instruction } from '../state/types';
import { continueResolution, type ResolveOutcome } from './stack';

/** Null when no such question is waiting, or the option is not one of those offered. */
export function answerResolutionStandIn(state: GameState, option: string): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending;
  if (
    !res ||
    head?.kind !== 'chooseStandIn' ||
    d?.kind !== 'chooseOption' ||
    d.purpose !== 'standIn' ||
    !d.options.includes(option)
  ) {
    return null;
  }
  const updated: Instruction = { ...head, chosen: Number(option.slice('seat:'.length)) };
  return continueResolution({
    ...state,
    pending: null,
    resolution: { ...res, queue: [updated, ...res.queue.slice(1)] },
  });
}
