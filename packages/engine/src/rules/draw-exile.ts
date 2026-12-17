/**
 * "If a player would draw a card, that player exiles the top card of one of their opponents' libraries face down instead." (Shared Fate; CR 614.1a, 614.11, 406.3, 607.2a, 121.6): the
 * replacement `drawExileFromOpponent` of a permanent on the battlefield, for the draws of every player. The draw does not happen (nothing was drawn, as for `skipDraw`) and the player who
 * would draw exiles the top card of the library of one opponent still in the game, face down, looking at it as it is exiled; the permanent remembers it as exiled with it (`linkedExile`)
 * and it is marked as exiled by that player (`GameObject.exiledBy`), which `playFromLinkedExile` with `byExiler` reads. When there are several opponents the player chooses (the rows of the list
 * of `rules/draw-order.ts`, one for each); an empty library exiles nothing.
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat, opponentsOf, patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { derive } from './derive';
import { moveObject } from './zones';

/** The permanent whose `drawExileFromOpponent` replaces a draw of `seat` now (the oldest one), or null. It works for every player's draws, not only its controller's. */
export function drawExileBy(state: GameState, seat: SeatId): ObjectId | null {
  if (getSeat(state, seat).hasLost || opponentsOf(state, seat).length === 0) return null;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    for (const ability of derive(state, obj).abilities) {
      if (ability.kind === 'replacement' && ability.replacement.kind === 'drawExileFromOpponent') {
        return id;
      }
    }
  }
  return null;
}

/** The opponents of `seat` whose library may be chosen, in turn order. */
export function drawExileTargets(state: GameState, seat: SeatId): SeatId[] {
  return opponentsOf(state, seat);
}

/**
 * Does the replacement: `seat` exiles the top card of the library of `from` face down, looking at it, remembered by `source` as exiled with it and marked as exiled by `seat` (CR 406.3,
 * 607.2a). A library with no cards exiles nothing.
 */
export function performDrawExile(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  from: SeatId,
): { state: GameState; events: GameEvent[] } {
  const top = getSeat(state, from).library[0];
  if (top === undefined) {
    return { state, events: [{ kind: 'drawExiled', seat, from, source }] };
  }
  const moved = moveObject(state, { object: top, to: 'exile' });
  // A card of a library is never a commander asking for the command zone (CR 903.9b is about the hand): no question comes back.
  if (moved.kind === 'needsDecision' || moved.newObject === null) {
    return { state, events: [{ kind: 'drawExiled', seat, from, source }] };
  }
  const card = moved.newObject;
  let next = patchObject(moved.state, card, {
    exiledFaceDown: true,
    lookers: [seat],
    exiledBy: seat,
  });
  const owner = next.objects[source];
  if (owner !== undefined && owner.zone === 'battlefield') {
    next = patchObject(next, source, { linkedExile: [...(owner.linkedExile ?? []), card] });
  }
  return {
    state: next,
    events: [...moved.events, { kind: 'drawExiled', seat, from, source, card }],
  };
}
