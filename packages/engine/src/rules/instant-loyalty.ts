/**
 * "Until end of turn, you may activate loyalty abilities of Jace planeswalkers you control on any player's turn any time you could cast an instant." (Jace's Machinations;
 * CR 606.3, 611.2a, 611.2c): a continuous effect of the game state that lets the players it named activate the loyalty abilities of some planeswalkers whenever they have
 * priority for the rest of the turn. The players are fixed as the effect begins; the planeswalkers are read as each activation is checked, with that player as "you".
 * Only the timing changes: `activate-legality.ts` still applies one loyalty ability of each permanent a turn (CR 606.3) and the locks of CR 101.2.
 */
import type { Effect } from '../ast/types';
import type { SeatId } from '../ids';
import { allocateTimestamp } from '../state/ops';
import type { ChosenTarget, GameObject, GameState } from '../state/types';
import { effectEnd } from './player-flash';
import { matchesFilter, resolvePlayers, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

type Node = Extract<Effect, { kind: 'grantInstantSpeedLoyalty' }>;

export function runGrantInstantSpeedLoyalty(
  state: GameState,
  node: Node,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const seats = resolvePlayers(state, node.player, ctx, targets);
  if (seats.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  return done({
    ...stamped,
    continuousEffects: [
      ...stamped.continuousEffects,
      {
        id: `ce${timestamp}`,
        timestamp,
        objects: [],
        players: seats,
        until: effectEnd(stamped, node.duration, ctx.controller),
        change: { kind: 'playerInstantSpeedLoyalty', planeswalkers: node.planeswalkers },
      },
    ],
  });
}

/**
 * CR 606.3: whether an effect of the game lets `seat` activate a loyalty ability of `obj` at any time they have priority, not only at the timing of a sorcery: one that named
 * the player, whose planeswalkers `obj` matches as it is now (with the player as "you").
 */
export function instantSpeedLoyaltyPermitted(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): boolean {
  return state.continuousEffects.some(
    (e) =>
      e.change.kind === 'playerInstantSpeedLoyalty' &&
      (e.players ?? []).includes(seat) &&
      matchesFilter(state, obj, e.change.planeswalkers, { controller: seat, source: obj.id }),
  );
}
