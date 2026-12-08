/**
 * Offering (CR 702.48a, 702.48b, 702.48c): "[Quality] offering" lets the caster sacrifice a permanent of that quality as an additional cost; the spell's total cost is reduced by the
 * sacrificed permanent's mana cost and the spell may be cast any time its caster could cast an instant. The permanent is chosen as the spell is cast (`rules/cast.ts`, stage
 * `offering`) and kept on the spell (`StackData.offeringSacrifice`); it stays on the battlefield while the cost is worked out and is sacrificed as the total cost is paid (CR 601.2h,
 * `rules/cast-additional.ts`). A permanent whose mana cost has a hybrid or Phyrexian symbol is not offered (a known limit: the reduction of such a symbol is not worked out).
 */
import type { ObjectFilter } from '../ast/types';
import type { CardFace } from '../cards/definition';
import type { ObjectId, SeatId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { reduceColored } from './color-reduction';
import { derive } from './derive';
import { castOnlyByOwnPermission } from './own-flash';
import { sacrificeCandidates } from './sacrifice';
import { reduceGeneric } from './x-value';

const COLORS = ['W', 'U', 'B', 'R', 'G'] as const;
type Color = (typeof COLORS)[number];

/** The quality of the face's offering keyword, or null. */
export function offeringOf(face: CardFace | null): ObjectFilter | null {
  for (const a of face?.abilities ?? []) {
    if (a.kind === 'keyword' && a.keyword.kind === 'offering') return a.keyword.filter;
  }
  return null;
}

/** Whether the symbols are only generic, colored and colorless mana ({X} counts nothing). */
function plainCost(symbols: readonly string[]): boolean {
  return symbols.every((s) => /^(\d+|X|C|W|U|B|R|G)$/.test(s));
}

/** The permanents `seat` could sacrifice for the offering of the spell `source`. */
export function offeringCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId | null,
  face: CardFace | null,
): ObjectId[] {
  const filter = offeringOf(face);
  if (filter === null) return [];
  return sacrificeCandidates(state, seat, source, { ...filter, controller: 'you' }).filter((id) => {
    const obj = state.objects[id];
    return obj !== undefined && plainCost(derive(state, obj).manaCost ?? []);
  });
}

/**
 * CR 702.48c, 118.7: `symbols` less the mana cost of the sacrificed permanent: generic mana reduces generic mana, a colored or colorless symbol reduces a symbol of the same
 * type, and any excess reduces generic mana.
 */
export function reduceByManaCost(
  symbols: readonly string[],
  cost: readonly string[] | null,
): string[] {
  let current = [...symbols];
  let generic = 0;
  for (const s of cost ?? []) {
    if (/^\d+$/.test(s)) generic += Number(s);
    else if ((COLORS as readonly string[]).includes(s)) {
      const after = reduceColored(current, [s as Color]);
      if (after.length < current.length) current = after;
      else generic += 1;
    } else if (s === 'C') {
      const at = current.indexOf('C');
      if (at >= 0) current.splice(at, 1);
      else generic += 1;
    }
  }
  return reduceGeneric(current, generic);
}

/** The mana cost of the permanent as it is now (a token with none: nothing). */
export function offeringCostOf(
  state: GameState,
  permanent: ObjectId | undefined,
): readonly string[] {
  const obj = permanent === undefined ? undefined : state.objects[permanent];
  return obj === undefined ? [] : (derive(state, obj).manaCost ?? []);
}

/**
 * CR 702.48a: whether the spell can be cast now only because of the offering (nothing else lets it be cast at this time), so the sacrifice is not optional. Read in the state before
 * the spell is cast.
 */
export function offeringRequired(state: GameState, seat: SeatId, spell: GameObject): boolean {
  return castOnlyByOwnPermission(state, seat, spell);
}
