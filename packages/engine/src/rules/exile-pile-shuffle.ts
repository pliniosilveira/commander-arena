/**
 * "Exile it and the top six cards of your library in a face-down pile. If you do, shuffle that pile and put it back on top of your library." (Triumph of Saint Katherine; CR 406.3,
 * 701.24, 401.4, 603.10a, rulings 2024-01-12): the `exilePileShuffleBack` effect.
 *
 * The card the ability names (`thisCard`: the card the permanent became in the graveyard, while it is still there) and the top `count` cards of the controller's library are exiled
 * face down together. It is all or nothing: with the card gone from the graveyard, or fewer than `count` cards in the library, nothing is exiled and the effect does nothing (the
 * ruling). Then the pile is put on top of the library, in a random order from the game's generator (CR 701.24: shuffling the pile is putting its cards in a random order), as new
 * objects (CR 400.7), no longer face down. A move that needs a decision of the player (a commander, CR 903.9b) is not offered here: the card stays where it was.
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

export function runExilePileShuffleBack(
  input: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'exilePileShuffleBack' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const seat = res.controller;
  const card = resolveObjects(input, effect.objects, ctx, targets).filter(
    (id) => input.objects[id]?.zone === 'graveyard',
  );
  const top = getSeat(input, seat).library.slice(0, effect.count);
  if (card.length === 0 || top.length < effect.count) return done(input);
  let state = input;
  const events: GameEvent[] = [];
  // CR 406.3: exiled face down, all together.
  const exiled: ObjectId[] = [];
  for (const id of [...card, ...top]) {
    const moved = moveObject(state, { object: id, to: 'exile' });
    if (moved.kind !== 'done') return done(input);
    state = moved.state;
    events.push(...moved.events);
    if (moved.newObject !== null) {
      exiled.push(moved.newObject);
      state = patchObject(state, moved.newObject, { exiledFaceDown: true as const });
    }
  }
  // CR 701.24, 401.4: the pile is shuffled, and put back on top of the library; the cards come back as new objects.
  const [order, rng] = shuffle(exiled, state.rng);
  state = { ...state, rng };
  // The last of the shuffled order goes on first, so that the first ends on top.
  for (const id of [...order].reverse()) {
    const moved = moveObject(state, { object: id, to: 'library', toSeat: seat, position: 'top' });
    if (moved.kind !== 'done') continue;
    state = moved.state;
    events.push(...moved.events);
  }
  return done(state, events);
}
