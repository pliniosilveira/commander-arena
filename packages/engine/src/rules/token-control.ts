/**
 * "Each token that would be created under an opponent's control this turn is created under your control instead" (`redirectOpponentTokens`, Crafty Cutpurse; CR 614.1a, 111.2,
 * 614.5, 616.1): the controller a token enters under, read as its creation begins, before the other replacement effects of the creation are (`token-replacement.ts`): the replacement
 * effects of the creation are then those of the player the token would be created for now (the Scryfall ruling of 2018-01-19: it applies before any other effect that modifies how
 * the token enters, so an opponent's doubling no longer applies to it).
 *
 * The player who creates the token still owns it (CR 111.2); only who controls it changes.
 *
 * Several such effects (of different players, or two of one player's) are applied the way the ruling describes: each effect at most once to one token (CR 614.5), and only one whose
 * controller is an opponent of the player the token would be created for now. The ruling has that player choose among the effects that apply; the oldest effect (the smaller timestamp)
 * is applied first here, which is the whole difference only when three or more players each have one (`docs/ROADMAP.md`).
 */
import type { SeatId } from '../ids';
import { opponentsOf } from '../state/ops';
import type { GameState } from '../state/types';

/** The player `creator`'s tokens are created under the control of, with the effects of the game applied (`creator` when none applies). */
export function tokenControllerOf(state: GameState, creator: SeatId): SeatId {
  const effects = state.continuousEffects.filter((e) => e.change.kind === 'tokensRedirected');
  if (effects.length === 0) return creator;
  const used = new Set<string>();
  let would = creator;
  for (;;) {
    const opponents = opponentsOf(state, would);
    const next = effects
      .filter(
        (e) =>
          !used.has(e.id) &&
          e.change.kind === 'tokensRedirected' &&
          opponents.includes(e.change.controller),
      )
      .sort((a, b) => a.timestamp - b.timestamp)[0];
    if (next === undefined || next.change.kind !== 'tokensRedirected') return would;
    used.add(next.id);
    would = next.change.controller;
  }
}
