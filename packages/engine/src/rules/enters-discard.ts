/**
 * "If this artifact would enter, you may discard a land card instead. If you do, put this artifact onto the battlefield. If you don't, put it into its owner's graveyard." (Mox Diamond;
 * CR 614.1a, 614.12, 701.9, 400.3): a replacement the permanent applies as it would enter (`asEntersDiscard`), with a choice its controller makes before it is on the battlefield. The
 * zone-change pipeline (`rules/zones.ts`) reads it here. The answer is a `chooseCards` decision of purpose `entersDiscard`, none or one card; the card chosen is discarded as the answer is
 * taken (`answerResolutionEntersDiscard`, so that madness and the log of discards apply as they do to every discard), and the permanent then enters, or with none it is put into its
 * owner's graveyard.
 */
import type { Ability, ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { ChooseCardsDecision } from '../state/decisions';
import { getSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { matchesFilter } from './select';

/** The filter of the "you may discard a ... card instead" these abilities have as the permanent would enter, or null. A face has at most one question (`validateCard`). */
export function entersDiscardOf(abilities: readonly Ability[]): ObjectFilter | null {
  for (const a of abilities) {
    if (a.kind === 'replacement' && a.replacement.kind === 'asEntersDiscard') {
      return a.replacement.filter;
    }
  }
  return null;
}

/**
 * The cards of the hand of `seat` that `filter` matches, in hand order. The entering permanent is never one of them: it is not in the hand while it enters from the stack, and a card put
 * onto the battlefield from the hand cannot be discarded for itself.
 */
export function entersDiscardCandidates(
  state: GameState,
  seat: SeatId,
  filter: ObjectFilter,
  source: ObjectId,
): ObjectId[] {
  return getSeat(state, seat).hand.filter((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      id !== source &&
      matchesFilter(state, obj, { ...filter, zone: 'hand' }, { controller: seat, source })
    );
  });
}

/** The question: which of `legal` the player discards, none or one. */
export function entersDiscardDecision(
  seat: SeatId,
  source: ObjectId,
  legal: readonly ObjectId[],
  name: string,
): Omit<ChooseCardsDecision, 'id'> {
  return {
    kind: 'chooseCards',
    seat,
    source,
    purpose: 'entersDiscard',
    zone: 'hand',
    legal,
    min: 0,
    max: 1,
    reveal: false,
    prompt: `Discard a card so that ${name === '' ? 'this permanent' : name} enters the battlefield. Choose none and it is put into its owner's graveyard.`,
  };
}
