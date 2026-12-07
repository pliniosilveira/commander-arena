/**
 * "You may cast spells this turn as though they had flash." (CR 601.3b, 702.8a, 611.2, 514.2; Alchemist's Refuge): a continuous effect of the game state that lets the
 * players the effect named cast any spell at the timing of an instant for the rest of the turn. The players are fixed as the effect begins (CR 611.2c). The effect
 * gives the spells no flash keyword; `castTiming` (`rules/legality.ts`) reads it through `hasGrantedFlashCasting`.
 */
import type { Effect } from '../ast/types';
import type { SeatId } from '../ids';
import { allocateTimestamp } from '../state/ops';
import type { ChosenTarget, EffectEnd, GameObject, GameState } from '../state/types';
import { matchesFilter, resolvePlayers, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

type Node = Extract<Effect, { kind: 'grantCastAsThoughFlash' }>;

export function runGrantCastAsThoughFlash(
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
        change:
          node.spells === undefined
            ? { kind: 'playerCastAsThoughFlash' }
            : { kind: 'playerCastAsThoughFlash', spells: node.spells },
      },
    ],
  });
}

/** CR 611.2a, 514.2: "until your next turn" ends as the next turn of the controller of the effect begins; the other duration ends with the turn. */
export function effectEnd(
  state: GameState,
  duration: 'untilEndOfTurn' | 'untilYourNextTurn',
  controller: SeatId,
): EffectEnd {
  return duration === 'untilYourNextTurn'
    ? {
        kind: 'turnStart',
        seat: controller,
        turnsTaken: (state.seats[controller]?.turnsTaken ?? 0) + 1,
      }
    : 'endOfTurn';
}

/**
 * Whether an effect of the game lets the player cast the spell `spell` as though it had flash (CR 601.3b): one for every spell, or one for the spells its filter matches as they are
 * cast (on the stack, with the caster as "you").
 */
export function hasGrantedFlashCasting(state: GameState, seat: SeatId, spell: GameObject): boolean {
  return state.continuousEffects.some(
    (e) =>
      e.change.kind === 'playerCastAsThoughFlash' &&
      (e.players ?? []).includes(seat) &&
      (e.change.spells === undefined ||
        matchesFilter(
          state,
          spell,
          { ...e.change.spells, zone: 'stack' },
          { controller: seat, source: spell.id },
        )),
  );
}
