/**
 * Discarding cards as a cost (CR 701.9, 118.8, 602.2b; D-095): the pieces shared by an additional
 * cost of a spell (`cast-additional.ts`), a cost of an activated ability (`activate.ts`) and the
 * cost of Ward (`pay-unless.ts`). The player chooses the cards (the whole hand when it holds exactly
 * that many); the cards go from the hand to the graveyard, each with a `discarded` event.
 */
import type { Cost } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { NewDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import type { GameState } from '../state/types';
import { statOf } from './amounts';
import { controllerOf } from './control';
import { nameOf } from './damage-order-text';
import { discardOne } from './madness';
import { matchesFilter } from './select';

/** The words of a discard prompt: "Discard a card." / "Discard two cards.". */
export function discardPrompt(count: number): string {
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  return count === 1 ? 'Discard a card.' : `Discard ${words[count] ?? count} cards.`;
}

/**
 * The cards of the hand of `seat` an activation of `source` may discard (D-207, CR 701.9): all of them, or those the cost's filter matches ("a
 * legendary card") and, for "another card named ~", that have the name of `source` and are not `source`.
 */
export function discardCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  spec: Pick<
    Extract<Cost, { kind: 'discard' }>,
    'filter' | 'named' | 'manaValueOfTarget' | 'sameNameAsControlled'
  > | null,
  // Kozilek, the Great Distortion (CR 202.3, 602.2b): the mana value of the spell the first target slot chose, for `manaValueOfTarget`. Absent while no target is chosen (the question
  // "may this be activated at all?"): every card is then a candidate, and the targets offered are those a card of the hand matches (`discardMatchedTargets`).
  targetManaValue?: number,
): ObjectId[] {
  const hand = state.seats[seat]?.hand ?? [];
  if (spec?.manaValueOfTarget === true && targetManaValue !== undefined) {
    return hand.filter((id) => statOf(state, id, 'manaValue') === targetManaValue);
  }
  if (
    spec === null ||
    (spec.filter === undefined && spec.named !== true && spec.sameNameAsControlled === undefined)
  ) {
    return [...hand];
  }
  const name = nameOf(state, source);
  // Key to the Side-Door (CR 201.2): the names of the permanents the payer controls that the filter matches ("a legendary permanent you control").
  const sameAs = spec.sameNameAsControlled;
  const names =
    sameAs === undefined
      ? null
      : new Set(
          state.battlefield.flatMap((id) => {
            const permanent = state.objects[id];
            return permanent !== undefined &&
              controllerOf(state, permanent) === seat &&
              matchesFilter(
                state,
                permanent,
                { ...sameAs, zone: 'battlefield' },
                { controller: seat, source },
              )
              ? [nameOf(state, id)]
              : [];
          }),
        );
  return hand.filter((id) => {
    const card = state.objects[id];
    if (card === undefined || id === source) return false;
    if (spec.named === true && nameOf(state, id) !== name) return false;
    if (names !== null && !names.has(nameOf(state, id))) return false;
    return (
      spec.filter === undefined ||
      matchesFilter(state, card, { ...spec.filter, zone: 'hand' }, { controller: seat, source })
    );
  });
}

/** Whether the cost list has a discard of a card with the mana value of the spell the first target slot chooses (Kozilek, the Great Distortion). */
export function discardsByTargetManaValue(cost: readonly Cost[]): boolean {
  return cost.some((c) => c.kind === 'discard' && c.manaValueOfTarget === true);
}

/**
 * Kozilek, the Great Distortion (CR 202.3, 602.2b): whether `seat` holds a card whose mana value is that of the object `target` (a spell on the stack counts the X it was cast with,
 * a card in the hand counts an {X} as 0, CR 202.3e), the card the cost of the ability discards when that object is the target.
 */
export function holdsCardOfManaValueOf(state: GameState, seat: SeatId, target: ObjectId): boolean {
  const value = statOf(state, target, 'manaValue');
  return (
    value !== null &&
    (state.seats[seat]?.hand ?? []).some((id) => statOf(state, id, 'manaValue') === value)
  );
}

/**
 * The question "which cards do you discard?" for a cost: exactly `count` of `hand`, public (the
 * cards go to the graveyard). `forCost` lets a cast or an activation be taken back (CR 733); Ward's
 * payer has already accepted, so it passes false.
 */
export function discardCostDecision(
  seat: SeatId,
  source: ObjectId,
  hand: readonly ObjectId[],
  count: number,
  forCost: boolean,
): NewDecision {
  return {
    kind: 'chooseCards',
    seat,
    source,
    purpose: 'discard',
    zone: 'hand',
    legal: hand,
    min: count,
    max: count,
    reveal: true,
    prompt: discardPrompt(count),
    ...(forCost ? { forCost: true as const } : {}),
  };
}

/**
 * CR 701.9a: moves the chosen cards from the hand to the graveyard. Null if one is not in the hand
 * (the caller checked the answer, so this is a refusal rather than a case that arises). A move to
 * a graveyard never asks about a commander (CR 903.9b asks for the hand and the library).
 */
export function discardObjects(
  state: GameState,
  seat: SeatId,
  chosen: readonly ObjectId[],
): { readonly state: GameState; readonly events: GameEvent[] } | null {
  let next = state;
  const events: GameEvent[] = [];
  for (const id of chosen) {
    if (next.objects[id]?.zone !== 'hand') return null;
    const discarded = discardOne(next, seat, id); // CR 702.35a: madness exiles it instead
    if (discarded === null) return null;
    next = discarded.state;
    events.push(...discarded.events);
  }
  return { state: next, events };
}
