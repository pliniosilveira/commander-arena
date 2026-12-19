/**
 * Sneak (rule number UNVERIFIED: the CR text is not in the repository; read from the reminder text and the rulings of 2026-01-27 of Donatello's Technique): "You may cast this spell for
 * [cost] if you also return an unblocked attacker you control to its owner's hand during the declare blockers step." The face's `sneak` alternative cost. The rulings: "Spells can only be
 * cast for their sneak costs any time you could play an instant during the declare blockers step on your turn (after your opponent has decided whether to block)", whatever the spell's types
 * (an instant is no more castable that way than it is anyway, a sorcery is castable in that window only for its sneak cost). The returned creature is a cost (CR 118.3, 601.2h) chosen from
 * the unblocked attackers the caster controls (CR 509.1h); `rules/cast-additional.ts` pays it. The rule is CR 702.190 (Sneak): a creature spell cast for its sneak cost enters tapped and
 * attacking what the returned creature attacked (CR 702.190b, `enterAttackingLikeReturned` in `rules/enter-attacking.ts`).
 */
import type { ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameState } from '../state/types';
import { controlledCandidates } from './sacrifice';

/** What the caster returns for a sneak cost: one unblocked attacker they control (CR 509.1h). */
export const SNEAK_RETURN_FILTER: ObjectFilter = { types: ['creature'], unblocked: true };

/**
 * Whether `seat` could play an instant now in the declare blockers step of its own turn: the blockers are declared as the step begins (CR 509.1), so any priority held in the step is
 * after the opponents decided whether to block.
 */
export function sneakTimingAllows(state: GameState, seat: SeatId): boolean {
  return state.turn.activeSeat === seat && state.turn.step === 'declareBlockers';
}

/** The unblocked attackers `seat` controls that a sneak cost of the spell `source` may return. */
export function sneakCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId | null,
): ObjectId[] {
  return controlledCandidates(state, seat, source, SNEAK_RETURN_FILTER);
}
