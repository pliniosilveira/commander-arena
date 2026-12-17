/**
 * "Until your next turn, you and planeswalkers you control gain protection from that player." (Eon Frolicker, CR 702.16k): `grantProtectionFromPlayer`, protection from a player the
 * effect names with a selector (a target, "that player"), given to players and to permanents. The player effect is the `playerProtectionFromPlayer` continuous effect (read by
 * `rules/player-protection.ts`), the permanent effect a `grantKeyword` of `protection` `from: 'player'` (read by `rules/protection.ts`): both stop each object the named player controls
 * (and each they own that nobody controls), whatever the object is (CR 702.16k).
 */
import type { Effect } from '../ast/types';
import { allocateTimestamp } from '../state/ops';
import type { ChosenTarget, ContinuousEffect, GameState } from '../state/types';
import { runContinuous } from './continuous';
import { resolvePlayers, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

export function runProtectionFromPlayer(
  state: GameState,
  node: Extract<Effect, { kind: 'grantProtectionFromPlayer' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  // CR 608.2b: a player who has left the game is nobody (`resolvePlayers` leaves them out), so the effect does nothing for them.
  const from = resolvePlayers(state, node.from, ctx, targets);
  // Cliffside Rescuer (CR 702.16k): with no `player`, only the permanents get the protection.
  const players = node.player === undefined ? [] : resolvePlayers(state, node.player, ctx, targets);
  if (from.length === 0) return done(state);
  let next = state;
  const taken = state.seats[ctx.controller]?.turnsTaken ?? 0;
  // CR 500.1, 611.2a: "until your next turn" ends as the next turn of the controller begins, the turn it resolves in not counted.
  const until: ContinuousEffect['until'] =
    node.duration === 'untilEndOfTurn'
      ? 'endOfTurn'
      : { kind: 'turnStart', seat: ctx.controller, turnsTaken: taken + 1 };
  const made: ContinuousEffect[] = [];
  if (players.length > 0) {
    for (const seat of from) {
      const [timestamp, stamped] = allocateTimestamp(next);
      next = stamped;
      made.push({
        id: `ce${timestamp}`,
        timestamp,
        objects: [],
        players: [...players],
        until,
        change: { kind: 'playerProtectionFromPlayer', from: seat },
      });
    }
  }
  next = { ...next, continuousEffects: [...next.continuousEffects, ...made] };
  if (node.objects === undefined) return done(next);
  // CR 611.2c: the permanents are the ones the selector names as this resolves; each protection is one `grantKeyword`.
  let events: StepOutcome['events'] = [];
  for (const seat of from) {
    const outcome = runContinuous(
      next,
      {
        kind: 'grantKeyword',
        objects: node.objects,
        keyword: { kind: 'protection', from: 'player', player: seat },
        duration: node.duration,
      },
      ctx,
      targets,
    );
    next = outcome.state;
    events = [...events, ...outcome.events];
  }
  return done(next, [...events]);
}
