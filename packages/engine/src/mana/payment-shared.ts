/**
 * What the payment planner (payment.ts) and its helper for mana-cost abilities (costed.ts) share:
 * the demand dimensions of the search and the numeric order of object ids.
 */
import type { Color } from '../characteristics';
import type { ObjectId } from '../ids';
import type { SpendTarget } from './pool';
import type { ManaColor, ManaCost, ManaObject, ManaRestriction } from './types';

// Demand dimensions: the six colors, then snow, then generic.
export const COLOR_DIMS: readonly ManaColor[] = ['W', 'U', 'B', 'R', 'G', 'C'];
export const SNOW_DIM = 6;
export const GENERIC_DIM = 7;
export const DIMS = 8;
// Activation-cost dimensions of the costed mana abilities in use: the six colors, then generic.
// Only mana from sources and pool without a mana cost can pay them.
export const ACT_BASE = DIMS;
export const ACT_GENERIC = ACT_BASE + COLOR_DIMS.length;
export const TOTAL_DIMS = ACT_GENERIC + 1;
/** Most costed sources considered at once (2^6 subsets); the lowest object ids are kept. */
export const MAX_COSTED = 6;

/** Compare object ids numerically (o2 before o10) without locale-dependent APIs. */
export function compareObjectIds(a: ObjectId, b: ObjectId): number {
  const na = Number(a.slice(1));
  const nb = Number(b.slice(1));
  if (na !== nb) return na - nb;
  return a < b ? -1 : a > b ? 1 : 0;
}

export interface PaymentSource {
  readonly object: ObjectId;
  readonly abilityIndex: number;
  /** Each inner array is one possible outcome: Forest [["G"]], Command Tower [["W"],["U"]]. */
  readonly produces: readonly (readonly ManaColor[])[];
  /**
   * "Add X mana in any combination of colors" with more combinations than are listed (issue 632): X. `produces` then holds only a few of the combinations, which
   * the planner reads for the colors and the most mana the source makes; the combinations it tries for a cost are the ones that differ for that cost
   * (`any-combination.ts`), and a tap of the source gives the number of the combination it tried, not an index into `produces`.
   */
  readonly anyCombination?: number;
  readonly tier: 'land' | 'creature' | 'artifact' | 'sacrifice';
  readonly snow: boolean;
  readonly restriction: ManaRestriction | null;
  /** The card types of the permanent that makes the mana (D-183): the mana it makes carries them. */
  readonly types?: readonly string[];
  /**
   * The mana cost of activating this ability (CR 605.1a), when it has one: only generic and
   * single-color symbols are planned (anything else makes the source unusable here). The cost is
   * paid by the pool or by sources with no mana cost (see the one-level rule above).
   */
  readonly cost?: ManaCost;
  /** The ability does something besides making mana (damage to its controller): a mild penalty. */
  readonly extraEffect?: boolean;
  /**
   * The life its controller loses when it is activated: the life it costs ("{T}, Pay 1 life: Add one
   * mana of any color", CR 119.4, 605.3) and the damage it deals to them (a pain land). A plan never
   * loses more life in all, with the life paid for Phyrexian mana, than `lifeAvailable`.
   */
  readonly lifeLoss?: number;
  /** The energy counters its controller pays when it is activated ("{T}, Pay {E}: Add one mana of any color", CR 107.14, 605.3); a plan taps no more than `energyAvailable` in all. */
  readonly energyCost?: number;
  /**
   * The cards of its controller's graveyard it exiles when it is activated ("{1}{U}, {T}, Exile seven cards from your graveyard: Add {U}", CR 118.3, 406.1): a source that exiles cards is
   * the last the planner reaches for, as one that costs life or energy is. The check that the graveyard holds the cards for every such source of a plan is the caller's (`rules/mana-sources.ts`).
   */
  readonly exileCost?: number;
  /**
   * Each outcome of this source spends as many counters of its permanent as it makes mana ("{T}, Remove any number of storage counters from this land: Add {C} for each storage
   * counter removed this way", CR 118.3, 122.1): the planner weighs the counters like any other extra cost, so a plan takes no more of them than the payment needs and leaves them
   * for other sources where it can.
   */
  readonly spendsCounters?: true;
  /**
   * The extra-effect preference of the planner counts the life this source costs, not just that it costs some: the several-uses sources of a mana ability a player was given
   * (`rules/player-mana.ts`) must lose to a permanent that makes the same mana for less life. Absent for every source of a permanent.
   */
  readonly weighExtraByLife?: true;
  /**
   * The mana this source makes can pay generic mana only, never a colored symbol or snow ("tap an untapped
   * artifact rather than pay that generic mana", Improvise, CR 702.126a; a colorless creature's convoke,
   * CR 702.51a; a card exiled for Delve, CR 702.66a; D-120). It also never pays the activation cost of a
   * mana ability.
   */
  readonly genericOnly?: true;
}

export interface PaymentRequest {
  readonly cost: ManaCost;
  /** Value chosen for each {X} in the cost (CR 107.3a). */
  readonly x: number;
  readonly pool: readonly ManaObject[];
  readonly sources: readonly PaymentSource[];
  /**
   * Life the plan may lose: Phyrexian mana (CR 107.4f) and the `lifeLoss` of the sources it taps.
   * A caller that never wants to pay itself to 0 passes the life total minus 1.
   */
  readonly lifeAvailable: number;
  /**
   * CR 118.3 (K'rrik, Son of Yawgmoth: "For each {B} in a cost, you may pay 2 life rather than pay that mana"): the colors whose symbols the player may pay with 2 life each, within `lifeAvailable`.
   * A symbol of one of them in the cost (a hybrid one chosen as that color too) is paid like a Phyrexian symbol of the color; generic mana never is. Absent: none.
   */
  readonly lifeForColors?: readonly Color[];
  /** CR 609.4b (Chromatic Orrery): every mana the player spends, colorless included, pays a colored symbol of any color. Absent: no such permission. */
  readonly anyColorMana?: true;
  /** The energy counters the plan may pay in all, for the `energyCost` of the sources it taps; absent means none is asked. */
  readonly energyAvailable?: number;
  readonly spell: SpendTarget;
  /** Colors to keep available for other plays; a preference only, never a reason to fail. */
  readonly reserve?: readonly ManaColor[];
}
