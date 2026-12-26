/**
 * When turning a face-down permanent face up is legal (CR 116.2b, 701.40b, D-310), and what it costs. Used both to list the options of a priority decision (`rules/priority.ts`)
 * and to validate the action chosen (`rules/face-down-actions.ts`), as every legality function is, so the UI and the AI cannot diverge from the rules. It imports nothing that
 * lists priority options, so `priority.ts` can import it.
 */
import type { ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { definitionOf, getObject } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import {
  manaSymbolsOf,
  namedAlternativeCostOf,
  turnUpReturnOfFace,
  turnUpSacrificeOfFace,
} from './alt-costs';
import { controllerOf } from './control';
import { faceDownBy, faceDownPermanents } from './face-down';
import { planFor } from './mana-engine';
import { controlledCandidates, sacrificeCandidates } from './sacrifice';
import { largestPayableX, withX, xSymbolCount } from './x-value';

/**
 * The mana symbols that turning `obj` face up costs as the card lists them, an {X} included, or null when it can't be turned face up (CR 701.40b): it is not a face-down permanent
 * on the battlefield, the card behind it is not a creature card, or the card has no mana cost. Only a morph or disguise cost (CR 702.37e, 702.168d) is listed with an {X}
 * (Bane of the Living: "Morph {X}{B}{B}"); the mana cost of a manifested creature card is listed without its {X}, which is 0 (CR 107.3: X is 0 for an object that is not a spell or on the stack).
 */
export function turnUpCostSymbols(state: GameState, obj: GameObject): readonly string[] | null {
  if (obj.zone !== 'battlefield' || obj.card === null) return null;
  const by = faceDownBy(obj);
  const face = definitionOf(state, obj.card).faces[0];
  // CR 702.37e: a face-down permanent cast with its morph ability is turned face up for the morph cost the card lists.
  // CR 702.168d: the same with the disguise cost.
  // Illusionary Mask (the 2009-10-01 ruling): a card it cast face down is turned face up for the morph or disguise cost it lists, if it lists one.
  // A card turned or put face down by an effect (a 2/2 Cyberman) can still be turned face up for the morph or disguise cost it lists (CR 702.37e, 702.168d).
  const morphLike =
    by === 'mask' || by === 'cyberman'
      ? namedAlternativeCostOf(face ?? null, 'morph') !== null
        ? 'morph'
        : 'disguise'
      : by;
  if (morphLike === 'morph' || morphLike === 'disguise') {
    const cost = namedAlternativeCostOf(face ?? null, morphLike);
    return cost === null ? null : manaSymbolsOf(cost);
  }
  // CR 701.40b: a manifested permanent; CR 701.58 (Cloak): a cloaked one is turned face up the same way (the CR text was not available to check 701.58b).
  if (by !== 'manifest' && by !== 'cloak') return null;
  if (face === undefined || !face.types.includes('creature') || face.manaCost === null) {
    return null;
  }
  return face.manaCost.filter((symbol) => symbol !== 'X');
}

/**
 * The mana symbols that turning `obj` face up costs with every {X} as 0 and a {0} as no mana (CR 107.3), the least it costs, or null when it can't be turned face up. The cost
 * when X is announced is `withX(turnUpCostSymbols(...), x)`.
 */
export function turnUpSymbols(state: GameState, obj: GameObject): readonly string[] | null {
  const symbols = turnUpCostSymbols(state, obj);
  return symbols === null ? null : symbols.filter((symbol) => symbol !== 'X' && symbol !== '0');
}

/** CR 702.37e, 107.3: the most X the seat could announce for the {X} of the cost of turning `obj` face up (0 when the cost has no {X} or nothing more can be paid). */
export function largestTurnUpX(state: GameState, seat: SeatId, symbols: readonly string[]): number {
  if (xSymbolCount(symbols) === 0) return 0;
  return largestPayableX(
    (x) => planFor(state, seat, withX(symbols, x), { ability: true, turnFaceUp: true }) !== null,
  );
}

/**
 * CR 702.37e, 118.3, 701.21a (Gift of Doom: "Morph—Sacrifice another creature."): the filter of the permanent that turning `obj` face up sacrifices besides its mana, or null when the
 * cost is mana only (every cost but a morph cost that names one).
 */
export function turnUpSacrificeOf(state: GameState, obj: GameObject): ObjectFilter | null {
  if (obj.zone !== 'battlefield' || obj.card === null || !turnsUpByMorph(obj)) return null;
  return turnUpSacrificeOfFace(definitionOf(state, obj.card).faces[0] ?? null);
}

/** CR 702.37e: a permanent turned face up for a morph cost: one face down by `morph`, or by Illusionary Mask whose card has one. */
function turnsUpByMorph(obj: GameObject): boolean {
  const by = faceDownBy(obj);
  return by === 'morph' || by === 'mask' || by === 'cyberman';
}

/** The permanents `seat` may sacrifice to turn `obj` face up (CR 701.21a: its own, and not one that can't be sacrificed); none when the cost has no sacrifice. */
export function turnUpSacrificeChoices(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): ObjectId[] {
  const filter = turnUpSacrificeOf(state, obj);
  return filter === null
    ? []
    : sacrificeCandidates(state, seat, obj.id, filter).filter((id) => id !== obj.id);
}

/**
 * CR 702.37e, 118.3 ("Morph—Return two Islands you control to their owner's hand."): what turning `obj` face up returns to its owners' hands besides its mana, or null when its cost returns
 * nothing.
 */
export function turnUpReturnOf(
  state: GameState,
  obj: GameObject,
): { readonly filter: ObjectFilter; readonly count: number } | null {
  if (obj.zone !== 'battlefield' || obj.card === null || !turnsUpByMorph(obj)) return null;
  return turnUpReturnOfFace(definitionOf(state, obj.card).faces[0] ?? null);
}

/** The permanents `seat` may return to turn `obj` face up (its own that match, never `obj` itself); none when the cost returns nothing. */
export function turnUpReturnChoices(state: GameState, seat: SeatId, obj: GameObject): ObjectId[] {
  const returned = turnUpReturnOf(state, obj);
  return returned === null
    ? []
    : controlledCandidates(state, seat, obj.id, returned.filter).filter((id) => id !== obj.id);
}

/** CR 701.40b, 116.2b: whether `seat` may turn `obj` face up now: it controls it, it can be turned face up, and the seat can pay its cost (the mana, and a permanent to sacrifice). */
export function canTurnFaceUp(state: GameState, seat: SeatId, obj: GameObject): boolean {
  if (controllerOf(state, obj) !== seat) return false;
  const symbols = turnUpSymbols(state, obj);
  if (symbols === null) return false;
  if (
    turnUpSacrificeOf(state, obj) !== null &&
    turnUpSacrificeChoices(state, seat, obj).length === 0
  ) {
    return false;
  }
  const returned = turnUpReturnOf(state, obj);
  if (returned !== null && turnUpReturnChoices(state, seat, obj).length < returned.count) {
    return false;
  }
  return (
    symbols.length === 0 ||
    planFor(state, seat, symbols, { ability: true, turnFaceUp: true }) !== null
  );
}

/** The face-down permanents `seat` may turn face up now, in battlefield order. */
export function turnableObjects(state: GameState, seat: SeatId): ObjectId[] {
  // Face-down permanents are few and the options are listed at every priority decision: the others are skipped before anything is derived.
  return faceDownPermanents(state).filter(
    (id) =>
      state.objects[id]?.zone === 'battlefield' && canTurnFaceUp(state, seat, getObject(state, id)),
  );
}
