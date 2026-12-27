/**
 * The mana sources of a payment (CR 601.2g, 605.3) and the plan for paying a cost with them: every
 * mana ability the seat may use now as a `PaymentSource` with its real cost and what it makes, the
 * planner's request for a cost, and the sources a `payMana` decision lists. The planner itself is
 * `mana/payment.ts`.
 */

import { COLORS } from '../characteristics';
import type { ObjectId, SeatId } from '../ids';
import {
  type PaymentPlan,
  type PaymentSource,
  parseManaCost,
  planPayment,
  type SpendTarget,
} from '../mana';
import type { ManaColor } from '../mana/types';
import { getObject, getSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { withAnyColorMana } from './ability-any-color';
import { manaAbilityCostSymbols } from './activate-adjust';
import { devotionBonusOf, devotionCostOf, devotionSymbols } from './amounts';
import { controllerOf } from './control';
import { derive } from './derive';
import { withLifeForMana } from './life-for-mana';
import {
  canPayPhysicalCosts,
  discardsHand,
  discardsOne,
  energyCostOf,
  exileCostOf,
  isColorChoice,
  lifeLossOfActivating,
  manaAbilitiesOf,
  manaCostSymbols,
  manaExileCandidates,
  manaSacrificeCandidates,
  manaTapCandidates,
  manaTapChoices,
  outcomeColor,
  payManaAbilityCosts,
  removableCounters,
  removeAnyCounterOf,
  tapCountOf,
  tapFilterOf,
  tierOfAbility,
} from './mana-abilities';
import {
  isCombinationProduction,
  productionOutcomes,
  spendRestrictionOf,
  unlistedCombinationSize,
} from './mana-outcomes';
import { additionalManaOptions } from './mana-triggers';
import { lifeLossIsLocked } from './player-lock';
import { activatablePlayerMana, PLAYER_MANA_ABILITY, playerManaSources } from './player-mana';

const sourcesBySeat = new WeakMap<GameState, Map<SeatId, readonly PaymentSource[]>>();

/**
 * Every mana ability the seat could use right now, as payment sources (CR 605.3). The listing of the legal plays asks for it once for
 * each ability and each spell it checks against the same state, so it is kept for the pair (state, seat): a state is never changed in
 * place and the sources are read-only.
 */
export function paymentSources(state: GameState, seat: SeatId): readonly PaymentSource[] {
  let bySeat = sourcesBySeat.get(state);
  if (bySeat === undefined) {
    bySeat = new Map();
    sourcesBySeat.set(state, bySeat);
  }
  let sources = bySeat.get(seat);
  if (sources === undefined) {
    sources = paymentSourcesFresh(state, seat);
    bySeat.set(seat, sources);
  }
  return sources;
}

function paymentSourcesFresh(state: GameState, seat: SeatId): PaymentSource[] {
  const out: PaymentSource[] = [];
  // CR 113.6b, 605.3 (Simian Spirit Guide): the cards of the hand with a mana ability that works from there are sources too.
  const ids = [...state.battlefield, ...getSeat(state, seat).hand];
  for (const id of ids) {
    const obj = getObject(state, id);
    const d = derive(state, obj);
    for (const { abilityIndex, ability } of manaAbilitiesOf(state, obj)) {
      // The mana cost is the planner's business (one level, mana/payment.ts), so only the {T},
      // sacrifice and life costs and the restriction on activating decide whether the source is on
      // offer.
      if (!canPayPhysicalCosts(state, obj, ability, seat)) continue;
      // CR 605.3a: "Activate only as an instant" is never part of a payment; and no plan discards a card of a player's hand.
      if (ability.asInstant === true || discardsHand(ability) || discardsOne(ability)) continue;
      // CR 605.4, D-139: what a triggered mana ability adds ("add an additional {C}") is made with the mana, so the planner counts it.
      const produces = productionOutcomes(state, obj, ability)
        .filter((o) => o.length > 0)
        .flatMap((o) =>
          // CR 605.4, 106.1b: one outcome for each choice of the color of the additional mana of "adds an additional one mana of any color".
          additionalManaOptions(state, obj, ability, o).map((extra) =>
            extra.length === 0 ? o : [...o, ...extra],
          ),
        );
      if (produces.length === 0) continue;
      // Issue 632: "X mana in any combination of colors" with too many combinations to list: `produces` holds a few of them, and the planner builds the ones that
      // differ for the cost. Not when a triggered mana ability adds mana to what it makes (the additional mana depends on the combination): the few listed are all it tries.
      const unlisted = unlistedCombinationSize(state, obj, ability);
      const additional =
        unlisted === null ? [] : additionalManaOptions(state, obj, ability, COLORS);
      const anyCombination =
        unlisted !== null && additional.length === 1 && additional[0]?.length === 0
          ? { anyCombination: unlisted }
          : {};
      const symbols = manaAbilityCostSymbols(state, seat, obj, manaCostSymbols(ability));
      const lifeLoss = lifeLossOfActivating(ability);
      const energyCost = energyCostOf(ability);
      const exileCost = exileCostOf(ability)?.count ?? 0;
      out.push({
        object: id,
        abilityIndex,
        produces,
        ...anyCombination,
        tier: tierOfAbility(state, obj, ability),
        snow: d.supertypes.includes('snow'),
        // D-183: the mana it makes carries the card types of the permanent, and its subtypes (Cataclysmic Prospecting: "mana from a Desert").
        types: [...d.types, ...d.subtypes],
        // D-149: "Spend this mana only to cast an Angel spell".
        restriction: spendRestrictionOf(ability, obj),
        ...(symbols.length > 0 ? { cost: parseManaCost(symbols) } : {}),
        ...((ability.also?.length ?? 0) > 0 ? { extraEffect: true } : {}),
        // CR 118.3, 122.1 (Mage-Ring Network): the planner weighs each counter this source spends (an outcome of N mana spends N counters).
        ...(removeAnyCounterOf(ability) !== null ? { spendsCounters: true as const } : {}),
        ...(lifeLoss > 0 ? { lifeLoss } : {}),
        ...(energyCost > 0 ? { energyCost } : {}),
        ...(exileCost > 0 ? { exileCost } : {}),
      });
    }
  }
  // CR 605.1a (Channel): the mana ability an effect gave the player, as many uses as their life allows.
  out.push(...playerManaSources(state, seat));
  return out;
}

/** What a plan may be asked to avoid or to count on besides the cost (see `planFor`). */
export interface PlanOptions {
  /**
   * Plan without the mana abilities that sacrifice their permanent (a Treasure), for a cost that needs that permanent still on
   * the battlefield afterwards (a sacrifice cost, `rules/cast-cost.ts`).
   */
  readonly avoidSacrificing?: boolean;
  /** Plan without the mana abilities of these permanents: they are tapped for the cost afterwards (D-149). */
  readonly avoidObjects?: readonly ObjectId[];
  /**
   * Extra sources that exist only for this plan: the creatures, artifacts and graveyard cards that
   * Convoke, Improvise and Delve could use instead of mana (`rules/pay-options.ts`, D-120), as a check that
   * a spell can be paid. They are never real taps: the plan is read for "can it be paid", not applied.
   */
  readonly extraSources?: readonly PaymentSource[];
}

export function planFor(
  state: GameState,
  seat: SeatId,
  cost: readonly string[],
  spell: SpendTarget,
  reserve?: readonly ManaColor[],
  options: PlanOptions = {},
): PaymentPlan | null {
  const sources = [...paymentSources(state, seat), ...(options.extraSources ?? [])]
    .filter((s) => options.avoidSacrificing !== true || s.tier !== 'sacrifice')
    .filter((s) => options.avoidObjects === undefined || !options.avoidObjects.includes(s.object));
  // CR 605.1a (Channel): the mana ability a player was given costs life, so it is planned only when the cost cannot be paid without it (never to save a reserved color).
  const own = sources.filter((s) => s.weighExtraByLife !== true);
  const plan = planWithout(state, seat, cost, spell, reserve, own, 0);
  if (plan !== null || own.length === sources.length) return plan;
  return planWithout(state, seat, cost, spell, reserve, sources, 0);
}

const abilityKey = (s: { object: ObjectId; abilityIndex: number }): string =>
  `${s.object}#${s.abilityIndex}`;

/** The most rounds of leaving a source out because of the devotion check (`devotionConflicts`); each round leaves out at least one more. */
const MAX_DEVOTION_ROUNDS = 6;

function planWithout(
  state: GameState,
  seat: SeatId,
  cost: readonly string[],
  spell: SpendTarget,
  reserve: readonly ManaColor[] | undefined,
  sources: readonly PaymentSource[],
  round: number,
): PaymentPlan | null {
  // Automatic payment never kills its own player: the life paid for Phyrexian mana and the life the
  // tapped sources cost or take (a pain land, "Pay 1 life") stay below the life total, so the
  // planner is given life - 1 and leaves such a source out when it would not fit. (Paying by hand is
  // still allowed: a player may do what they like with their own life, CR 119.4.)
  const plan = planPayment({
    cost: parseManaCost(cost),
    x: 0,
    pool: getSeat(state, seat).manaPool,
    sources,
    lifeAvailable: lifeLossIsLocked(state, seat) ? 0 : Math.max(0, getSeat(state, seat).life - 1),
    ...withLifeForMana(state, seat),
    ...withAnyColorMana(state, seat),
    energyAvailable: getSeat(state, seat).energy ?? 0,
    spell,
    ...(reserve ? { reserve } : {}),
  });
  if (plan === null) return null;
  // D-625: a source whose cost taps another permanent needs one that no other source of the plan taps; plan again without a source that has none.
  const noTap = tapConflicts(state, seat, plan);
  if (noTap !== null) {
    if (round >= MAX_DEVOTION_ROUNDS) return null;
    return planWithout(
      state,
      seat,
      cost,
      spell,
      reserve,
      sources.filter((s) => !noTap.has(abilityKey(s))),
      round + 1,
    );
  }
  // CR 118.3 (Sunken Palace): the sources of the plan that exile cards from the graveyard need the cards for all of them together.
  const noExile = exileConflicts(state, seat, plan);
  if (noExile !== null) {
    if (round >= MAX_DEVOTION_ROUNDS) return null;
    return planWithout(
      state,
      seat,
      cost,
      spell,
      reserve,
      sources.filter((s) => !noExile.has(abilityKey(s))),
      round + 1,
    );
  }
  const conflict = devotionConflicts(state, seat, plan);
  if (conflict === null) return plan;
  // D-265: the plan sacrifices a permanent whose symbols its own devotion mana counts. Plan again without the sacrificing abilities, then without the
  // devotion abilities; a plan is offered only when it has no such conflict, so the mana it counts on is mana it really makes.
  if (round >= MAX_DEVOTION_ROUNDS) return null;
  for (const left of [conflict.sacrificing, conflict.devotion]) {
    const rest = sources.filter((s) => !left.has(abilityKey(s)));
    const other = planWithout(state, seat, cost, spell, reserve, rest, round + 1);
    if (other !== null) return other;
  }
  return null;
}

/**
 * D-625 (CR 118.3, 605.3b): the sources of a plan whose cost taps another permanent ("{T}, Tap an untapped creature you control") that have none left to tap: the plan taps
 * every one of its sources, so those are not available, and a permanent tapped for one such cost is not available for another. Null when every such source has one,
 * else the keys (`object#abilityIndex`) of those that do not. The permanents are the engine's default choice (`manaTapChoices`), which is what `applyPaymentPlan` pays.
 */
function tapConflicts(state: GameState, seat: SeatId, plan: PaymentPlan): Set<string> | null {
  const planned = new Set(plan.taps.map((t) => t.object));
  const used = new Set<ObjectId>();
  const none = new Set<string>();
  for (const tap of plan.taps) {
    const obj = state.objects[tap.object];
    const ability =
      obj === undefined
        ? undefined
        : manaAbilitiesOf(state, obj).find((m) => m.abilityIndex === tap.abilityIndex)?.ability;
    if (ability === undefined || tapFilterOf(ability) === null) continue;
    const given = manaTapChoices(
      state,
      seat,
      tap.object,
      ability,
      [],
      new Set([...planned, ...used]),
    );
    if (given === null) none.add(abilityKey(tap));
    else for (const one of given) used.add(one);
  }
  return none.size === 0 ? null : none;
}

/**
 * CR 118.3, 406.1 (Sunken Palace): the sources of a plan whose cost exiles cards from the graveyard ("Exile seven cards from your graveyard") that the graveyard cannot supply: each source
 * exiles its cards from what the ones before it left, so the plan can use only as many such sources as the graveyard has cards for. Null when it holds enough for all, else the keys
 * (`object#abilityIndex`) of the sources the cards run out for (the later ones of the plan).
 */
function exileConflicts(state: GameState, seat: SeatId, plan: PaymentPlan): Set<string> | null {
  let left = -1;
  const without = new Set<string>();
  for (const tap of plan.taps) {
    const obj = state.objects[tap.object];
    const ability =
      obj === undefined
        ? undefined
        : manaAbilitiesOf(state, obj).find((m) => m.abilityIndex === tap.abilityIndex)?.ability;
    const cost = ability === undefined ? null : exileCostOf(ability);
    if (ability === undefined || cost === null) continue;
    if (left < 0) left = manaExileCandidates(state, seat, tap.object, ability).length;
    if (left < cost.count) without.add(abilityKey(tap));
    else left -= cost.count;
  }
  return without.size === 0 ? null : without;
}

/**
 * CR 605.3a, 605.3b, 700.5 (D-265): the amount a devotion ability (`anyColorDevotion`) makes is read as the ability resolves, after all its costs are paid, and
 * the planner counts it before it knows which costs the plan pays by giving permanents up. A plan whose abilities sacrifice a permanent of the seat that
 * counts toward the devotion to the color a devotion tap of the same plan names would count that permanent although it would be gone: the plan over-counts
 * (the {2} of the devotion ability paid by sacrificing a creature that carries the devotion is the case; a sacrifice for the cost of the spell, after the
 * tap, would not over-count, but the order of the taps is not the order the rules fix, so it is refused too). Null when the plan has no such conflict,
 * else the sacrificing abilities and the devotion abilities of the plan, as `object#abilityIndex` keys.
 */
function devotionConflicts(
  state: GameState,
  seat: SeatId,
  plan: PaymentPlan,
): { sacrificing: Set<string>; devotion: Set<string> } | null {
  const devotionColors = new Map<string, ManaColor | null>();
  const sacrificing = new Set<string>();
  const found = plan.taps.map((tap) => {
    const obj = state.objects[tap.object];
    const ability =
      obj === undefined
        ? undefined
        : manaAbilitiesOf(state, obj).find((m) => m.abilityIndex === tap.abilityIndex)?.ability;
    return { tap, ability };
  });
  for (const { tap, ability } of found) {
    if (ability === undefined) continue;
    if (ability.production.kind === 'anyColorDevotion') {
      const obj = state.objects[tap.object];
      // `tap.outcome` indexes the outcomes that make mana, as `paymentSourcesFresh` lists them.
      const outcome =
        obj === undefined
          ? undefined
          : productionOutcomes(state, obj, ability).filter((o) => o.length > 0)[tap.outcome];
      devotionColors.set(abilityKey(tap), outcome === undefined ? null : outcomeColor(outcome));
    } else if (ability.cost.some((c) => c.kind === 'sacrifice')) {
      sacrificing.add(abilityKey(tap));
    }
  }
  if (devotionColors.size === 0 || sacrificing.size === 0) return null;
  // The permanents the plan really gives up: pay the costs of its sacrificing abilities in the order it taps them (what `applyPaymentPlan` does).
  let after = state;
  for (const { tap, ability } of found) {
    if (ability !== undefined && sacrificing.has(abilityKey(tap))) {
      after = payManaAbilityCosts(after, seat, tap.object, ability).state;
    }
  }
  const gone = state.battlefield.filter((id) => !after.battlefield.includes(id));
  const colors = new Set(devotionColors.values());
  const counts = gone.some((id) => {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) return false;
    const symbols = devotionCostOf(state, obj);
    // CR 700.5: the symbols of its mana cost, and a `devotionBonus` (Altar of the Pantheon) that counts toward every color.
    return [...colors].some(
      (c) =>
        c === null ||
        (c !== 'C' && (devotionSymbols(symbols, [c]) > 0 || devotionBonusOf(state, obj, [c]) > 0)),
    );
  });
  return counts ? { sacrificing, devotion: new Set(devotionColors.keys()) } : null;
}

/**
 * The mana sources of a payMana decision (CR 601.2g): every mana ability the seat may tap, with
 * the colors it can make when the player chooses one (any color, a list, the commander's identity,
 * "could produce") or the combinations when it makes one of several.
 */
export function payableSources(
  state: GameState,
  seat: SeatId,
): {
  object: ObjectId;
  abilityIndex: number;
  colors?: ManaColor[];
  combinations?: ManaColor[][];
  extraColors?: ManaColor[][];
  sacrifices?: ObjectId[];
  tappables?: ObjectId[];
  exileCandidates?: ObjectId[];
  exileCount?: number;
  removeUpTo?: number;
}[] {
  // CR 605.1a (Channel): the mana ability a player was given is one source of one use here (a tap of it is one use; the planner's sources of several uses are its own).
  const granted = activatablePlayerMana(state, seat).map((g) => ({
    object: g.source,
    abilityIndex: PLAYER_MANA_ABILITY,
  }));
  const sources = paymentSources(state, seat)
    .filter((s) => s.weighExtraByLife !== true)
    .map((s) => {
      const obj = state.objects[s.object];
      const ability = obj
        ? manaAbilitiesOf(state, obj).find((m) => m.abilityIndex === s.abilityIndex)?.ability
        : undefined;
      if (!ability) return { object: s.object, abilityIndex: s.abilityIndex };
      // D-222 (CR 601.2b): the permanents a cost "Sacrifice a Spirit" may give up, when there is a choice.
      const gives = manaSacrificeCandidates(state, seat, s.object, ability);
      // D-625: the permanents a cost "Tap an untapped creature you control" may tap, when there is a choice.
      const taps = manaTapCandidates(state, seat, s.object, ability);
      const exileCost = exileCostOf(ability);
      const exiles = manaExileCandidates(state, seat, s.object, ability);
      // What the player picks is what the ability makes itself, not the mana a triggered mana ability adds to it (D-139).
      const own =
        obj === undefined
          ? []
          : productionOutcomes(state, obj, ability).filter((o) => o.length > 0);
      // CR 605.1b, 106.1b: the colors "adds an additional one mana of any color" may add to what this makes: the alternatives of the first outcome, when there is a choice.
      const firstOwn = own[0];
      const extras =
        obj === undefined || firstOwn === undefined
          ? []
          : additionalManaOptions(state, obj, ability, firstOwn);
      const sacrifices = {
        ...(gives.length > 1 ? { sacrifices: [...gives] } : {}),
        ...(taps.length > 1 && tapCountOf(ability) === 1 ? { tappables: [...taps] } : {}),
        // CR 118.3, 601.2b (Sunken Palace): the cards a cost "Exile seven cards from your graveyard" may exile, when there is a choice (more cards than it exiles).
        ...(exileCost !== null && exiles.length > exileCost.count
          ? { exileCandidates: [...exiles], exileCount: exileCost.count }
          : {}),
        // CR 118.3, 122.1 (Mage-Ring Network): the most counters a cost "Remove any number of storage counters" may remove, which a manual tap names as `removed`.
        ...(obj !== undefined && removeAnyCounterOf(ability) !== null
          ? { removeUpTo: removableCounters(obj, ability) }
          : {}),
        ...(extras.length > 1 ? { extraColors: extras } : {}),
      };
      if (isCombinationProduction(ability.production)) {
        return {
          object: s.object,
          abilityIndex: s.abilityIndex,
          combinations: own.map((o) => [...o]),
          ...sacrifices,
        };
      }
      if (!isColorChoice(ability.production)) {
        return { object: s.object, abilityIndex: s.abilityIndex, ...sacrifices };
      }
      const colors = own.flatMap((o) => outcomeColor(o) ?? []);
      return { object: s.object, abilityIndex: s.abilityIndex, colors, ...sacrifices };
    });
  return [...sources, ...granted];
}
