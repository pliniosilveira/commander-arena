/**
 * "Exile it and the top card of your library in a face-down pile, shuffle that pile, then manifest those cards." (Jeskai Infiltrator; CR 406.3, 701.24, 701.40a, 701.40e): the
 * `exilePileManifest` effect.
 *
 * The permanent the effect names (while it is still on the battlefield) and the top card of the controller's library are exiled face down together. A permanent that has left the
 * battlefield since the ability triggered is not exiled; the top card still is (the effect does as much as it can, CR 608.2d). The pile is put in a random order from the game's
 * generator (CR 701.24: shuffling the pile is putting its cards in a random order), and the cards are manifested one at a time in that order (CR 701.40e): each is put onto the
 * battlefield face down as a 2/2 creature under the controller's control, a new object (CR 400.7). A move that needs a decision of the player (a commander, CR 903.9b) is not offered here:
 * the card stays where it was.
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import { shuffle } from '../rng';
import type { GameEvent } from '../state/events';
import { getSeat, patchObject } from '../state/ops';
import type { ChosenTarget, GameState, ResolutionContext } from '../state/types';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';
import { moveObject } from './zones';

export function runExilePileManifest(
  input: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'exilePileManifest' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const seat = res.controller;
  const card = resolveObjects(input, effect.objects, ctx, targets).filter(
    (id) => input.objects[id]?.zone === 'battlefield',
  );
  const top = getSeat(input, seat).library.slice(0, 1);
  let state = input;
  const events: GameEvent[] = [];
  // CR 406.3: exiled face down, all together.
  const exiled: ObjectId[] = [];
  for (const id of [...card, ...top]) {
    const moved = moveObject(state, { object: id, to: 'exile' });
    if (moved.kind !== 'done') continue;
    state = moved.state;
    events.push(...moved.events);
    if (moved.newObject !== null) {
      exiled.push(moved.newObject);
      state = patchObject(state, moved.newObject, { exiledFaceDown: true as const });
    }
  }
  // CR 701.24: the pile is shuffled.
  const [order, rng] = shuffle(exiled, state.rng);
  state = { ...state, rng };
  // CR 701.40a, 701.40e: each card is manifested, one at a time.
  let manifested = 0;
  for (const id of order) {
    if (state.objects[id]?.zone !== 'exile') continue;
    const moved = moveObject(state, {
      object: id,
      to: 'battlefield',
      toSeat: seat,
      entersFaceDown: 'manifest',
    });
    if (moved.kind !== 'done' || moved.newObject === null) continue;
    state = moved.state;
    events.push(...moved.events, {
      kind: 'manifested',
      seat,
      from: seat,
      object: moved.newObject,
    });
    manifested += 1;
  }
  return { ...done(state, events), performed: manifested };
}
