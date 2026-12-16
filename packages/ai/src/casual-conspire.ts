/**
 * The optional cost of Conspire (CR 702.78a, a `confirmOptional` decision of purpose `conspire`): "tap two untapped creatures you control that each share a color with the spell, and copy
 * it". A copy of the spell is worth a card, and tapping the two creatures costs only what they could have done untapped. The agent pays when the two it would tap are tokens (no card, the
 * cheapest it has: `permanentValue`), or when it is the end step of another player's turn (the creatures untap before they could do anything: the agent's own untap step is next), and
 * otherwise keeps its creatures untapped to attack or block.
 */
import type { Action, ConfirmOptionalDecision, GameView } from '@commander-arena/engine';
import { permanentValue } from './casual-permanents';
import { findObject } from './casual-view';

/** A creature worth less than this is a token with no card behind it (`permanentValue`: a creature token is worth 1 and a bit; a card is worth at least 3). */
const TOKEN_VALUE = 2;

export function conspireAnswer(view: GameView, d: ConfirmOptionalDecision): Action | null {
  if (d.purpose !== 'conspire') return null;
  const values = (d.tapCandidates ?? [])
    .map((id) => findObject(view, id))
    .flatMap((o) => (o === undefined ? [] : [permanentValue(view, o)]))
    .sort((a, b) => a - b);
  if (values.length < 2) return { kind: 'declineOptional' };
  const free = view.activeSeat !== view.viewer && view.step === 'end';
  const cheap = (values[1] ?? Number.POSITIVE_INFINITY) < TOKEN_VALUE;
  return free || cheap ? { kind: 'acceptOptional' } : { kind: 'declineOptional' };
}
