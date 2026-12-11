/**
 * Replacement effects that make a player draw more cards in place of a draw (CR 614.1a, 614.11; D-379): "If you would draw a card except the first one you
 * draw in each of your draw steps, draw two cards instead" is the replacement `drawInstead` of a permanent on the battlefield, read from the abilities it
 * has now (so "loses all abilities" turns it off, CR 613.1f).
 *
 * The effects that apply to one draw each apply once (CR 614.5: an effect does not replace the draws it made), so with k of them that make 2 cards each the
 * draw becomes 2^k draws; every other order of these among themselves gives the same number, so they count as one choice in the order of CR 616.1 (`rules/draw-order.ts`).
 * The draws made in its place are draws like any other (a `cardDrawn` event each, the commander question of CR 903.9b each, the `skipDraw` of a library that
 * has run out for each of them) and are all made before the sequence of draws the replaced draw was part of goes on (CR 614.11a): `rules/draw.ts` puts them
 * at the head of the queue and remembers that they were already replaced.
 */
import type { ObjectId, SeatId } from '../ids';
import { opponentsOf } from '../state/ops';
import type { GameState } from '../state/types';
import { plainConditionHolds } from './condition-reads';
import { controllerOf } from './control';
import { derive } from './derive';

/** CR 504.1, 504.2: whether a draw of `seat` now would be the first one the player draws in the draw step that is going on (a draw step of theirs). */
export function isFirstDrawOfDrawStep(state: GameState, seat: SeatId): boolean {
  return (
    state.turn.step === 'draw' &&
    state.turn.activeSeat === seat &&
    state.turn.drewInDrawStep !== true
  );
}

/** What replaces a draw: the permanents whose `drawInstead` applies, and how many draws happen in its place (1 when nothing replaces it). */
export interface DrawReplaced {
  readonly sources: readonly ObjectId[];
  readonly count: number;
}

/**
 * The replacement of a draw of `seat` that is about to happen: none (`count` 1, no sources) when nothing applies or the draw is the one the effects except. Whether
 * it goes before a `skipDraw` or a `drawRedirect` that also apply is the player's choice (`rules/draw-order.ts`).
 */
export function drawReplacementOf(state: GameState, seat: SeatId): DrawReplaced {
  const none: DrawReplaced = { sources: [], count: 1 };
  const sources: ObjectId[] = [];
  let count = 1;
  const first = isFirstDrawOfDrawStep(state, seat);
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    for (const ability of derive(state, obj).abilities) {
      if (ability.kind !== 'replacement' || ability.replacement.kind !== 'drawInstead') continue;
      // CR 504.1: "except the first one you draw in each of your draw steps": that draw is not replaced.
      if (ability.replacement.exceptFirstInDrawStep && first) continue;
      // CR 702.178a (Vnwxt): "Max speed — ..." works only while the condition holds, read as the draw would happen.
      const when = ability.replacement.while;
      if (when !== undefined && !plainConditionHolds(state, when, seat)) continue;
      sources.push(id);
      count *= ability.replacement.count;
    }
  }
  return sources.length === 0 ? none : { sources, count };
}

/** A draw that a `drawRedirect` replaces: the permanent whose effect applies, and the player who draws in its place (its controller). */
export interface DrawRedirected {
  readonly source: ObjectId;
  readonly controller: SeatId;
}

/**
 * CR 614.1a, 614.11, 504.1 (Notion Thief): the permanents whose `drawRedirect` replaces a draw of `seat` that is about to happen, oldest first. Each applies to the draws of
 * every opponent of its controller but the first one of their own draw step, and to a draw once (CR 614.5: `used` are the permanents whose effect already replaced the draw this
 * one stands for). Which of them applies first is the drawing player's choice when it can change the result (CR 616.1, `rules/draw-order.ts`). Nothing applies to the draw step's
 * own first draw, which the turn-based action of the step makes without asking here.
 */
export function drawRedirectsOf(
  state: GameState,
  seat: SeatId,
  used: readonly ObjectId[],
): DrawRedirected[] {
  const first = isFirstDrawOfDrawStep(state, seat);
  const out: DrawRedirected[] = [];
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || used.includes(id)) continue;
    const controller = controllerOf(state, obj);
    if (controller === seat || !opponentsOf(state, controller).includes(seat)) continue;
    for (const ability of derive(state, obj).abilities) {
      if (ability.kind !== 'replacement' || ability.replacement.kind !== 'drawRedirect') continue;
      // CR 504.1: "except the first one they draw in each of their draw steps": that draw is not replaced.
      if (ability.replacement.exceptFirstInDrawStep && first) continue;
      out.push({ source: id, controller });
      break;
    }
  }
  return out;
}

/**
 * CR 614.1a, 614.11, 121.2 (Alms Collector): the permanents whose `drawSplit` replaces a draw of two or more cards of `seat` that is about to happen, oldest first: those controlled by an
 * opponent of `seat` (every other player). The event is the whole instruction ("draw three cards"), so the caller asks only for the first card of an instruction of two or more draws
 * that no `drawInstead` made.
 */
export function drawSplitsOf(state: GameState, seat: SeatId): ObjectId[] {
  const out: ObjectId[] = [];
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    const controller = controllerOf(state, obj);
    if (controller === seat || !opponentsOf(state, controller).includes(seat)) continue;
    if (
      derive(state, obj).abilities.some(
        (a) => a.kind === 'replacement' && a.replacement.kind === 'drawSplit',
      )
    ) {
      out.push(id);
    }
  }
  return out;
}
