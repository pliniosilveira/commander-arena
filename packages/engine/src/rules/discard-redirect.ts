/**
 * "If an effect causes you to discard a card, discard it, but you may put it on top of your library instead of into your graveyard." (Library of Leng; CR 614.1a, 616.1, 701.9).
 * A replacement of where the card goes, optional and card by card, and of effects' discards only: a discard paid as a cost (CR 601.2h, 602.2b), one an effect asks for as a cost
 * (CR 118.12: "If you do", "unless"), and that of the cleanup step (CR 514.1) go where they always go. The one effect discard is `runDiscard` (`rules/search.ts`), which asks here.
 * The player chooses before anything moves. Declining leaves madness and the other replacements of a graveyard to apply; choosing it leaves them nothing to replace.
 */
import type { Condition } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { NewDecision } from '../state/decisions';
import type { GameState, Instruction } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { anyGrantsStatic, mayHaveStatic } from './printed-statics';
import { moveObject } from './zones';

/** Whether a permanent `seat` controls lets them put the cards an effect makes them discard on top of their library. */
export function mayDiscardToTop(state: GameState, seat: SeatId): boolean {
  const granted = anyGrantsStatic(state, 'discardToLibraryTop');
  return state.battlefield.some((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      controllerOf(state, obj) === seat &&
      (granted || mayHaveStatic(state, obj, 'discardToLibraryTop')) &&
      derive(state, obj).abilities.some(
        (a) => a.kind === 'static' && a.static.kind === 'discardToLibraryTop',
      )
    );
  });
}

const readsWhatWasDone = (condition: Condition): boolean =>
  JSON.stringify(condition).includes('"didPrevious"');

/**
 * CR 118.12: "[Do something]. If [a player does or doesn't], ...": the action is a cost paid as the ability resolves. `queue` starts with the discard instruction; the instruction
 * that follows it (past the other players' discards made with it) says so by testing whether it was done. A reflexive "When you do" (CR 603.12) is not this form.
 */
export function discardGatedByIfDone(queue: readonly Instruction[]): boolean {
  let at = 1;
  while (queue[at]?.kind === 'discard') at += 1;
  const next = queue[at];
  return (
    next?.kind === 'effect' &&
    next.effect.kind === 'conditional' &&
    readsWhatWasDone(next.effect.condition)
  );
}

/** "Which of these go on top of your library instead?": any number of `cards`, the first chosen on top (CR 401.4). The cards stay hidden. */
export function discardToTopDecision(
  source: ObjectId,
  seat: SeatId,
  cards: readonly ObjectId[],
): NewDecision {
  return {
    kind: 'chooseCards',
    seat,
    source,
    purpose: 'discardToTop',
    zone: 'hand',
    legal: cards,
    min: 0,
    max: cards.length,
    reveal: false,
    prompt:
      cards.length === 1
        ? 'Put the discarded card on top of your library instead?'
        : 'Put any of the discarded cards on top of your library instead? The first chosen goes on top.',
  };
}

/** CR 903.9b: the question for the first commander of `toTop` not yet asked about, or null. Nothing moves to ask it. */
export function commanderToAsk(
  state: GameState,
  toTop: readonly ObjectId[],
  answers: Readonly<Record<ObjectId, boolean>> | undefined,
): NewDecision | null {
  for (const id of toTop) {
    if (answers?.[id] !== undefined) continue;
    const probe = moveObject(state, { object: id, to: 'library', position: 'top' });
    if (probe.kind === 'needsDecision') return probe.decision;
  }
  return null;
}
