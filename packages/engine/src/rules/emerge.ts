/**
 * Emerge (CR 702.119a, 702.119b): "You may cast this spell by paying [cost] and sacrificing a creature rather than paying its mana cost" and "If you chose to pay this spell's
 * emerge cost, its total cost is reduced by an amount of generic mana equal to the sacrificed creature's mana value." The face's `sacrificePermanents` alternative cost with
 * `reduceByManaValue`. The permanent is chosen as the cost is announced (CR 702.119c, 601.2b): `rules/cast.ts` asks after the cost choices and before X, and keeps the answer on
 * the spell (`StackData.emergeSacrifice`). It stays on the battlefield while the total cost is worked out and the mana is paid (it may tap for mana, and its own abilities may
 * change the cost: the rulings of 2025-01-24), and it is the permanent sacrificed as the total cost is paid (CR 601.2h, `rules/cast-additional.ts`). Only generic mana is taken
 * off (CR 601.2f): colored mana of the emerge cost is still paid.
 */
import type { AlternativeCost } from '../ast/types';
import type { CardFace } from '../cards/definition';
import type { ObjectId, SeatId } from '../ids';
import type { GameState } from '../state/types';
import { alternativeOf } from './alt-costs';
import { derive } from './derive';
import { manaValueOfCost } from './mana-value';
import { sacrificeCandidates } from './sacrifice';

type Emerge = Extract<AlternativeCost, { kind: 'sacrificePermanents' }>;

/** The face's emerge cost: its `sacrificePermanents` alternative cost that reduces the total cost by the sacrificed permanent's mana value, or null. */
export function emergeOf(face: CardFace | null): Emerge | null {
  const alt = alternativeOf(face, 'sacrificePermanents');
  return alt?.reduceByManaValue === true ? alt : null;
}

/** The permanents `seat` could sacrifice for the emerge cost of the spell `source` (the ones it controls that match and can be sacrificed). */
export function emergeCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId | null,
  face: CardFace | null,
): ObjectId[] {
  const emerge = emergeOf(face);
  return emerge === null ? [] : sacrificeCandidates(state, seat, source, emerge.filter);
}

/** The mana value of a permanent as it is now (CR 202.3: a copy has the copied mana cost, a token that copies nothing has 0, an {X} counts 0). */
export function emergeManaValue(state: GameState, permanent: ObjectId): number {
  const obj = state.objects[permanent];
  return obj === undefined ? 0 : manaValueOfCost(derive(state, obj).manaCost, obj);
}

/**
 * The generic mana an emerge cost is reduced by: the mana value of the permanent chosen; before the choice is made (the check that the card may be cast at all, `optimistic`)
 * the most any candidate would give, and otherwise none.
 */
export function emergeReduction(
  state: GameState,
  seat: SeatId,
  source: ObjectId | null,
  face: CardFace | null,
  chosen: ObjectId | undefined,
  optimistic: boolean,
): number {
  if (emergeOf(face) === null) return 0;
  if (chosen !== undefined) return emergeManaValue(state, chosen);
  if (!optimistic) return 0;
  return Math.max(
    0,
    ...emergeCandidates(state, seat, source, face).map((id) => emergeManaValue(state, id)),
  );
}
