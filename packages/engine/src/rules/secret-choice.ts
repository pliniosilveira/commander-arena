/**
 * A player chosen secretly for a permanent ("When this creature enters, secretly choose an opponent", `choosePlayer.secret`) and the cost "Reveal the player you chose"
 * (Stalking Leonin; CR 701.20a, 602.2b). The choice is kept on the permanent (`GameObject.secretChoice`) with the player who made it: it is shown to that player only until it is
 * revealed (`view.ts`), is not in the sample an agent plays on for another seat (`determinize.ts`), and is the new object's own (CR 400.7: gone when the permanent leaves, not
 * copied, CR 707.2). The CR has no rule for choosing a player secretly; the Gatherer ruling says to note it on paper kept with the permanent, which this is.
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { patchObject } from '../state/ops';
import type { GameObject, GameState, ResolutionContext, SecretChoice } from '../state/types';
import { controllerOf } from './control';
import { done, type StepOutcome } from './step-outcome';

/** The secret choice of `source`, as the permanent is or as it last was once it has left (CR 113.7a, 608.2h); undefined when it made none. */
export function secretChoiceOf(
  state: GameState,
  source: ObjectId | null,
): SecretChoice | undefined {
  if (source === null) return undefined;
  return (state.objects[source] ?? state.lki[source]?.object)?.secretChoice;
}

/**
 * The end of a resolving "secretly choose an opponent": the controller of the effect chose `player`; it is kept on the permanent with the ability if that is still on the battlefield
 * (CR 400.7: one that left and came back is a new object, and the old one cannot be given a choice), and the log says only that a choice was made.
 */
export function rememberSecretChoice(
  state: GameState,
  res: ResolutionContext,
  player: SeatId,
): StepOutcome {
  const obj = state.objects[res.source];
  if (obj === undefined || obj.zone !== 'battlefield') return done(state);
  const choice: SecretChoice = { player, by: res.controller };
  const events: GameEvent[] = [{ kind: 'secretlyChose', seat: res.controller, object: res.source }];
  return done(patchObject(state, res.source, { secretChoice: choice }), events);
}

/**
 * Why `seat` cannot pay "Reveal the player you chose" for `source`, or null when it can: the permanent must be on the battlefield and its controller must be the player who chose (a
 * permanent another player took control of, or a creature that became a copy of one, has no choice of its own to reveal).
 */
export function revealChosenPlayerRefusal(
  state: GameState,
  seat: SeatId,
  source: GameObject,
): string | null {
  const choice = source.secretChoice;
  if (source.zone !== 'battlefield') return 'it is not on the battlefield';
  if (choice === undefined || choice.by !== seat || controllerOf(state, source) !== seat) {
    return 'you did not choose a player for it';
  }
  return null;
}

/** Pays "Reveal the player you chose" (CR 701.20a): the choice becomes known to every player. */
export function revealSecretChoice(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
): { state: GameState; events: readonly GameEvent[] } {
  const choice = state.objects[source]?.secretChoice;
  if (choice === undefined) return { state, events: [] };
  return {
    state: patchObject(state, source, { secretChoice: { ...choice, revealed: true } }),
    events: [{ kind: 'playerRevealed', seat, object: source, player: choice.player }],
  };
}
