/**
 * "As this creature enters, exile an instant or sorcery card from your graveyard" (Living Lore; CR 614.12, 607.2a, 406.3): a replacement the permanent applies as it enters
 * (`asEntersExile`), with a choice its controller makes before it is on the battlefield. The zone-change pipeline (`rules/zones.ts`) reads it here. The answer is a `chooseCards` decision of
 * purpose `entersExile`; the card chosen is exiled before the permanent enters and the permanent remembers it as exiled with it (`GameObject.linkedExile`), which `linkedExile` and
 * `linkedExileManaValue` read.
 */
import type { Ability, ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { ChooseCardsDecision } from '../state/decisions';
import { getSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { matchesFilter } from './select';

/** The filter of the "exile ... card from your graveyard" these abilities have as the permanent enters, or null. A face has at most one (`validateCard`). */
export function entersExileOf(abilities: readonly Ability[]): ObjectFilter | null {
  for (const a of abilities) {
    if (a.kind === 'replacement' && a.replacement.kind === 'asEntersExile') {
      return a.replacement.filter;
    }
  }
  return null;
}

/**
 * The cards of the graveyard of `seat` that `filter` matches, in graveyard order. The entering permanent is not in the graveyard (a spell that put it onto the battlefield is on the
 * stack while it enters, CR 608.2n), so it is never one of them.
 */
export function entersExileCandidates(
  state: GameState,
  seat: SeatId,
  filter: ObjectFilter,
  source: ObjectId,
): ObjectId[] {
  return getSeat(state, seat).graveyard.filter((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      id !== source &&
      matchesFilter(state, obj, { ...filter, zone: 'graveyard' }, { controller: seat, source })
    );
  });
}

/** The question: which of `legal` the permanent exiles, exactly one. */
export function entersExileDecision(
  seat: SeatId,
  source: ObjectId,
  legal: readonly ObjectId[],
  name: string,
): Omit<ChooseCardsDecision, 'id'> {
  return {
    kind: 'chooseCards',
    seat,
    source,
    purpose: 'entersExile',
    zone: 'graveyard',
    legal,
    min: 1,
    max: 1,
    reveal: true,
    prompt: `Choose a card from your graveyard to exile as ${name === '' ? 'this permanent' : name} enters.`,
  };
}
