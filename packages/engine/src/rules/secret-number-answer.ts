/** The answers of `secretNumberGuess` (rules/secret-number.ts): kept apart, as the vote's are, so the runner does not import `stack.ts`. */
import type { ChooseOptionDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import type { GameState, Instruction } from '../state/types';
import { continueResolution, type ResolveOutcome } from './stack';

/** Records the answer on the waiting instruction and goes on. Null when no such question is waiting or the answer is not one of its options. */
export function answerResolutionSecretNumber(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending as ChooseOptionDecision | null;
  if (
    !res ||
    head?.kind !== 'secretNumberGuess' ||
    d?.kind !== 'chooseOption' ||
    (d.purpose !== 'secretNumber' && d.purpose !== 'numberGuess') ||
    !d.options.includes(option)
  ) {
    return null;
  }
  const value = Number(option);
  const secret = d.purpose === 'secretNumber';
  const updated: Instruction = secret ? { ...head, secret: value } : { ...head, guess: value };
  const event: GameEvent = secret
    ? { kind: 'secretlyChose', seat: d.seat, object: res.source ?? d.source }
    : {
        kind: 'optionChosen',
        seat: d.seat,
        source: d.source,
        purpose: 'numberGuess',
        option,
      };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [event],
  );
}
