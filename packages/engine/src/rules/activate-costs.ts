/**
 * The costs of an activated ability (CR 602.1a, 118): what they are, whether a player can pay them,
 * and paying the ones that need no choice and no mana.
 *
 * Activation announces X first, if the cost has one (CR 602.2b, 601.2b, D-103: an {X} in a mana cost
 * is X generic mana, "pay X life" is X life), and pays in this order (rules/activate.ts): targets
 * first (CR 602.2b, 601.2c), then
 *   1. the costs that need neither mana nor a choice: {T}, life, counters, "discard this card", "Unattach this Equipment",
 *   2. mana, through the same `payMana` decision as a spell (CR 601.2g-h),
 *   3. the sacrifice, then the cards to discard (D-095): a source tapped for mana can still be
 *      sacrificed afterwards, or the creatures to tap for a crew cost (CR 702.122a), which stands
 *      alone in its ability's cost.
 * Paying {T} first keeps the payment planner from tapping the source for mana, which would leave
 * nothing to tap for the cost.
 *
 * The legality code (`canPayCosts`) runs exactly the same steps on a copy of the state, so an
 * ability the engine offers is one it can pay.
 */

import type { Cost, ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { PaymentPlan } from '../mana';
import type { GameEvent } from '../state/events';
import { getSeat, loseLifeBy, patchObject } from '../state/ops';
import type { ActivationContext, GameObject, GameState } from '../state/types';
import { abilitiesPayAsAnyColor, withAbilityAnyMana } from './ability-any-color';
import {
  type ExileCostZone,
  exileCostCandidates,
  exileMatchValues,
  linkedExileCandidates,
  opponentExileCandidates,
} from './activation-exile';
import { unattach } from './attach';
import { blightCandidates } from './blight-candidates';
import { controllerOf } from './control';
import { counterCountOn } from './counter-bonus';
import { counterRemovalLocked } from './counter-lock';
import { counterBlocked } from './counter-prevention';
import { crewRefusal } from './crew';
import { derive } from './derive';
import { discardCandidates } from './discard-cost';
import { loseEnergy } from './energy';
import { discardOne } from './madness';
import { isSummoningSickToActivate, planFor } from './mana-engine';
import { unmaskBeforeTap } from './masked';
import { millCards } from './mill';
import { lifeLossIsLocked } from './player-lock';
import { type RemoveCountersSpec, removeCountersRefusal } from './remove-counters-spec';
import { rollDie as rollDieOf } from './roll-die';
import { controlledCandidates, sacrificeCandidates, tapCandidates } from './sacrifice';
import { canAssignDistinct } from './sacrifice-groups';
import { cantBeSacrificed } from './sacrifice-prevention';
import { revealChosenPlayerRefusal, revealSecretChoice } from './secret-choice';
import { STUN_COUNTER, untapPermanent } from './untap';
import { untapCandidates, untappableByMana } from './untap-cost-candidates';
import { waterbendCap, waterbendSets } from './waterbend-cost';
import { abilityXCost, hasX, reduceGeneric, withX } from './x-value';
import { moveObject } from './zones';

/** An activation cost split by how it is paid. */
export interface CostBreakdown {
  readonly tap: boolean;
  /** The untap symbol {Q} (CR 107.6): untap the permanent the ability belongs to. */
  readonly untap: boolean;
  /** "Unattach this Equipment" (CR 701.3d, 118.3): the permanent the ability belongs to becomes unattached as the cost is paid, which only an attached permanent can do. */
  readonly unattach: boolean;
  readonly life: number;
  /** "Pay {E}{E}" (CR 107.14, 118.3, issue 105): the energy counters the payer removes from themselves. */
  readonly energy: number;
  readonly counters: readonly { readonly counter: string; readonly count: number }[];
  /** The loyalty symbol (D-200, CR 606.4): the change to the source's loyalty counters, with an X worked out, or null for no loyalty cost. */
  readonly loyalty: number | null;
  /** The counters put on the source as a cost (D-139, "Put a page counter on this artifact"). */
  readonly putCounters: readonly { readonly counter: string; readonly count: number }[];
  /** "Remove all charge counters from this artifact" (CR 118.3, 122.1): the kinds of counter that all come off the source as the cost is paid, how many remembered for `countersRemovedAsCost`. */
  readonly removeAll: readonly string[];
  readonly discardThis: boolean;
  /** "Reveal this card from your hand" (D-462, CR 701.20a): the card is shown to every player as the cost is paid and stays in the hand. */
  readonly revealThis: boolean;
  /** CR 702.57b: the card revealed stays revealed in the hand (`GameObject.shownInHand`). */
  readonly keepRevealed: boolean;
  /** "Reveal the player you chose" (CR 701.20a): the player the controller chose secretly for the source is shown to every player as the cost is paid (`rules/secret-choice.ts`). */
  readonly revealChosenPlayer: boolean;
  /** The card itself is exiled from the graveyard (D-185, CR 702.141a: the cost of Encore) or, since D-229, the permanent from the battlefield ("Exile this artifact"). */
  readonly exileThis: boolean;
  /** "Mill a card" as the cost of an ordinary ability (D-229, CR 701.17, 118.3): the top cards of the library, none when 0. */
  readonly mill: number;
  /** The discard of the card itself pays a cycling ability (CR 702.29c, D-179): the card is cycled, which triggers "when you cycle this card". */
  readonly cycling: boolean;
  /** How many cards to discard from the hand, chosen by the player (CR 701.9, D-095); 0 for none. */
  readonly discard: number;
  /** "Discard your hand" (D-626, CR 701.9): every card of the hand goes, none chosen; `discard` is 0 then. */
  readonly discardHand: boolean;
  /** "Discard a legendary card" / "another card named ~" (D-207): what narrows the cards that may be discarded, or null for any. */
  readonly discardOf: Pick<
    Extract<Cost, { kind: 'discard' }>,
    'filter' | 'named' | 'manaValueOfTarget' | 'sameNameAsControlled'
  > | null;
  /** The mana symbols of every `mana` cost, in order. */
  readonly mana: readonly string[];
  /** The cost has an {X} (CR 107.3, 602.2b): `mana` has it paid already as generic mana. */
  readonly hasX: boolean;
  /** "Spend only mana of the chosen color to activate this ability" (issue 144, CR 602.2b): the mana of the cost is of the color the source chose as it entered. */
  readonly onlyChosenColor: boolean;
  /** "You may spend blue mana as though it were mana of any color to activate those abilities" (Grell Philosopher, CR 609.4b): blue mana pays a symbol of any color of the cost. */
  readonly blueAsAnyColor: boolean;
  /** "You may spend mana as though it were mana of any color to activate those abilities" (Drana and Linvala). */
  readonly asAnyColor: boolean;
  /** The permanents to sacrifice: the source itself, or a choice among a filter's matches. */
  readonly sacrifice: 'this' | ObjectFilter | null;
  /** How many of them (D-133, "Sacrifice two artifacts"; D-488, "Sacrifice X creatures": the X announced, 0 for none); 1 for the source and for an ordinary cost. */
  readonly sacrificeCount: number;
  /** D-583, "Sacrifice one or more artifacts": the player sacrifices one to all of the permanents that match (`sacrificeCount` is the least, 1). */
  readonly sacrificeAny: boolean;
  /** "Sacrifice a Swamp and a Forest" (CR 701.21a): the filters of the other parts of the sacrifice, each paid by a different permanent from `sacrifice` and from each other; empty for one part. */
  readonly sacrificeAlongside: readonly ObjectFilter[];
  /** "Sacrifice three artifact tokens with different names" (Transmutation Font, CR 201.2): no two of the `sacrificeCount` permanents chosen share a name. */
  readonly sacrificeDifferentNames: boolean;
  /** The permanents to return to their owners' hands (D-139): the source itself, or a choice among a filter's matches; null for none. */
  readonly bounce: 'this' | ObjectFilter | null;
  /** How many of them; 1 for the source and for an ordinary cost. */
  readonly bounceCount: number;
  /** The cost is the exile of a permanent (`exilePermanent`, Primordial Mist): the chosen permanent goes to exile face up and its card is what `moved` names in the effect, in place of the return to a hand. */
  readonly bounceToExile: boolean;
  /** The return cost puts the permanent on the bottom of its owner's library instead of their hand (`returnToHand.toLibraryBottom`, CR 401.4). */
  readonly bounceToLibraryBottom: boolean;
  /** "Exile two creature cards from your graveyard" (D-232): the cards of the graveyard the cost exiles, or null for none. */
  readonly exileCards: {
    readonly filter: ObjectFilter;
    readonly count: number;
    /** The filter says "with mana value X" (Osgir, CR 107.3a, 202.3): the X announced for the ability is the mana value of the card exiled. */
    readonly xFilter: boolean;
    /** The permanent remembers the cards as exiled with it (Ludevic, Necrogenius, CR 607.2a). */
    readonly linked: boolean;
    /** Where the cards come from: the graveyard, or the hand ("Exile a nonland card from your hand", Jhoira of the Ghitu, CR 118.3). */
    readonly zone: ExileCostZone;
    /** "From a single graveyard": any player's, but all of one (`Cost` `exileFromGraveyard.singleGraveyard`, CR 118.3, 404.1). */
    readonly single?: true;
  } | null;
  /** "Put a creature card exiled with ~ into its owner's graveyard" (CR 607.2a): the filter of the cards the permanent exiled that may be chosen, or null for no such cost. */
  readonly linkedExile: ObjectFilter | null;
  /** "Put a card an opponent owns from exile into that player's graveyard" (Void Attendant, CR 108.3): `linkedExile` names the opponents' cards in exile, not the ones the permanent exiled. */
  readonly linkedExileOpponents: boolean;
  /** The untapped permanents to tap (D-133, "Tap three untapped Zombies you control"), or null. */
  readonly tapPermanents: { readonly filter: ObjectFilter; readonly count: number } | null;
  /** The tapped permanents to untap (CR 701.26b, "Untap two tapped creatures you control"), or null. */
  readonly untapPermanents: { readonly filter: ObjectFilter; readonly count: number } | null;
  /** The total power of the untapped creatures to tap (CR 702.122a, Crew), or null. */
  readonly tapCreatures: number | null;
  /** "Waterbend {6}" (CR 701.67a, 602.2b): the generic mana of the waterbend cost, already one generic symbol of `mana`; 0 for no such cost. */
  readonly waterbend: number;
  /** "Blight 1" (D-407, CR 701.68): the -1/-1 counters put on a creature the player controls, none when 0. */
  readonly blight: number;
  /** "Remove two +1/+1 counters from among creatures you control" (CR 118.3, 122.1): the counters taken off the player's permanents the filter matches, or null. */
  readonly removeAmong: RemoveCountersSpec | null;
  /** "Roll a d8" (Clay Golem, CR 706.1, 602.2b): the sides of the die the controller rolls as the cost is paid, or null for no roll. */
  readonly rollDie: number | null;
}

/**
 * Splits `costs`, with `x` the value announced for an {X} and "pay X life" in them (CR 107.3a, 602.2b).
 * Null when a cost is one the engine does not run (`SUPPORTED_FEATURES.costKinds`),
 * when there is more than one sacrifice, discard or creature-tapping cost, or when creature
 * tapping is combined with mana, a sacrifice or a discard (the payment order cannot promise the
 * creatures are still there): such an ability is never offered.
 */
export function breakDown(costs: readonly Cost[], x = 0): CostBreakdown | null {
  let tap = false;
  let untap = false;
  let unattach = false;
  let life = 0;
  let energy = 0;
  let discardThis = false;
  let revealThis = false;
  let keepRevealed = false;
  let revealChosenPlayer = false;
  let exileThis = false;
  let mill = 0;
  let cycling = false;
  let discard = 0;
  let discards = 0;
  let discardHand = false;
  let discardOf: CostBreakdown['discardOf'] = null;
  let sacrifice: CostBreakdown['sacrifice'] = null;
  let sacrificeCount = 1;
  let sacrificeAny = false;
  let sacrificeAlongside: readonly ObjectFilter[] = [];
  let sacrificeDifferentNames = false;
  let sacrifices = 0;
  let bounce: CostBreakdown['bounce'] = null;
  let bounceCount = 1;
  let bounceToLibraryBottom = false;
  let bounceToExile = false;
  let bounces = 0;
  let exileCards: CostBreakdown['exileCards'] = null;
  let exileCardsCosts = 0;
  let linkedExile: CostBreakdown['linkedExile'] = null;
  let linkedExileCosts = 0;
  let linkedExileOpponents = false;
  let tapPermanents: CostBreakdown['tapPermanents'] = null;
  let tapPermanentsCosts = 0;
  let untapPermanents: CostBreakdown['untapPermanents'] = null;
  let untapPermanentsCosts = 0;
  let tapCreatures: number | null = null;
  let tapCreaturesCosts = 0;
  let blight = 0;
  let blightCosts = 0;
  let waterbend = 0;
  let waterbendCosts = 0;
  let removeAmong: CostBreakdown['removeAmong'] = null;
  let removeAmongCosts = 0;
  let onlyChosenColor = false;
  let blueAsAnyColor = false;
  let asAnyColor = false;
  let loyalty: number | null = null;
  let loyaltyCosts = 0;
  let rollDie: number | null = null;
  let rollDieCosts = 0;
  const mana: string[] = [];
  const counters = new Map<string, number>();
  const put = new Map<string, number>();
  const removeAll = new Set<string>();
  for (const cost of costs) {
    switch (cost.kind) {
      case 'tap':
        tap = true;
        break;
      case 'untap':
        untap = true;
        break;
      case 'unattachThis':
        unattach = true;
        break;
      case 'payLife':
        // D-135: an amount that reads the game was worked out as the ability was activated (`rules/activate-adjust.ts`).
        life += typeof cost.amount === 'number' ? cost.amount : 0;
        break;
      case 'payXLife':
        life += x;
        break;
      case 'energy':
        // Issue 114 (Sphinx of the Revelation, CR 107.3a, 602.2b): "Pay X {E}" is X energy counters, the X announced for the ability.
        energy += cost.countX === true ? x : cost.count;
        break;
      case 'removeCounters':
        // Counters of a named kind off the permanent with the ability are paid with the other immediate costs; every other way to remove them is chosen by the player (`rules/activate-remove-counters.ts`).
        if (cost.among === undefined && cost.counter !== undefined && cost.fromOne !== true) {
          // Issue 114 (Hourglass of the Lost, CR 107.3a, 602.2b): "Remove X time counters from this artifact" is X counters off the permanent with the ability, paid with the
          // other immediate costs, so before "and exile it" takes the permanent away; X = 0 removes none.
          const count = cost.countX === true ? x : cost.count;
          if (count > 0) counters.set(cost.counter, (counters.get(cost.counter) ?? 0) + count);
          break;
        }
        removeAmongCosts += 1;
        removeAmong = {
          counter: cost.counter,
          // CR 107.3a, 602.2b: "Remove X counters" is the X announced for the ability.
          count: cost.countX === true ? x : cost.count,
          filter: cost.among ?? null,
          fromOne: cost.fromOne === true,
          ...(cost.kinds === undefined ? {} : { kinds: cost.kinds }),
        };
        break;
      case 'loyalty':
        loyaltyCosts += 1;
        // CR 107.3a, 606.4: "[-X]" removes X counters, the X announced for the ability. CR 606.5: an additional [+N] (`loyaltyCostIncrease`) is combined with it into one cost.
        loyalty = (cost.change === 'x' ? -x : cost.change) + (cost.increase ?? 0);
        break;
      case 'putCounters':
        put.set(cost.counter, (put.get(cost.counter) ?? 0) + cost.count);
        break;
      case 'removeAllCounters':
        removeAll.add(cost.counter);
        break;
      case 'returnToHand':
        bounces += 1;
        bounce = 'kind' in cost.what ? 'this' : cost.what;
        bounceCount = cost.count ?? 1;
        bounceToLibraryBottom = cost.toLibraryBottom === true;
        break;
      case 'exilePermanent':
        // Primordial Mist: paid like a return cost (one permanent the player chooses), to exile.
        bounces += 1;
        bounce = cost.filter;
        bounceCount = 1;
        bounceToExile = true;
        break;
      case 'discardThis':
        discardThis = true;
        if (cost.cycling === true) cycling = true;
        break;
      case 'revealThis':
        revealThis = true;
        if (cost.forecast === true) keepRevealed = true;
        break;
      case 'revealChosenPlayer':
        revealChosenPlayer = true;
        break;
      case 'exileThis':
        exileThis = true;
        break;
      case 'mill':
        mill += cost.count;
        break;
      case 'discard':
        discards += 1;
        discard += cost.countX === true ? x : cost.count;
        if (cost.hand === true) discardHand = true;
        if (
          cost.filter !== undefined ||
          cost.named !== undefined ||
          cost.sameNameAsControlled !== undefined ||
          cost.manaValueOfTarget !== undefined
        ) {
          discardOf = {
            ...(cost.filter === undefined ? {} : { filter: cost.filter }),
            ...(cost.sameNameAsControlled === undefined
              ? {}
              : { sameNameAsControlled: cost.sameNameAsControlled }),
            ...(cost.named === undefined ? {} : { named: true as const }),
            ...(cost.manaValueOfTarget === undefined ? {} : { manaValueOfTarget: true as const }),
          };
        }
        break;
      case 'mana':
        mana.push(...withX(cost.symbols, x));
        if (cost.onlyChosenColor === true) onlyChosenColor = true;
        if (cost.blueAsAnyColor === true) blueAsAnyColor = true;
        if (cost.asAnyColor === true) asAnyColor = true;
        break;
      case 'sacrifice':
        sacrifices += 1;
        sacrifice = 'kind' in cost.what ? 'this' : cost.what;
        // D-488 (CR 107.3a, 602.2b): "Sacrifice X creatures" is X permanents, the X announced for the ability (none for X = 0).
        sacrificeCount = cost.countX === true ? x : (cost.count ?? 1);
        // D-583 (CR 602.2b, 701.21a): "Sacrifice one or more artifacts": at least one, chosen as the cost is paid.
        sacrificeAny = cost.anyNumber === true && cost.atLeastOne === true;
        sacrificeAlongside = cost.alongside ?? [];
        sacrificeDifferentNames = cost.differentNames === true;
        break;
      case 'exileFromGraveyard':
        exileCardsCosts += 1;
        // Issue 102 (CR 107.3a, 602.2b): "Exile X cards from your graveyard" is X cards, the X announced for the ability.
        exileCards = {
          filter: cost.filter,
          count: cost.countX === true ? x : cost.count,
          xFilter: cost.filter.manaValueX === true,
          linked: cost.linked === true,
          zone: 'graveyard',
          ...(cost.singleGraveyard === true ? { single: true as const } : {}),
        };
        break;
      case 'exileHandCards':
        // CR 118.3, 602.2b (Jhoira of the Ghitu): cards of the player's hand, chosen as the cost is paid.
        exileCardsCosts += 1;
        exileCards = {
          filter: cost.filter,
          count: cost.count,
          xFilter: false,
          linked: false,
          zone: 'hand',
        };
        break;
      case 'putLinkedExileInGraveyard':
        linkedExileCosts += 1;
        linkedExile = cost.filter;
        break;
      case 'putOpponentExileInGraveyard':
        linkedExileCosts += 1;
        linkedExile = cost.filter;
        linkedExileOpponents = true;
        break;
      case 'tapPermanents':
        tapPermanentsCosts += 1;
        // CR 107.3a, 602.2b: "Tap X untapped creatures you control" is X permanents, the X announced for the ability (none for X = 0).
        tapPermanents = { filter: cost.filter, count: cost.countX === true ? x : cost.count };
        break;
      case 'untapPermanents':
        untapPermanentsCosts += 1;
        untapPermanents = { filter: cost.filter, count: cost.count };
        break;
      case 'tapCreatures':
        tapCreaturesCosts += 1;
        tapCreatures = cost.totalPower;
        break;
      case 'blight':
        blightCosts += 1;
        blight = cost.count;
        break;
      case 'waterbend':
        // CR 701.67a: "Waterbend {6}" is {6} to pay, some of it by tapping; an optional one is the additional cost of a spell, not run here.
        if (cost.optional === true) return null;
        waterbendCosts += 1;
        waterbend = cost.amount;
        mana.push(String(cost.amount));
        break;
      case 'rollDie':
        rollDieCosts += 1;
        rollDie = cost.sides;
        break;
      default:
        return null;
    }
  }
  if (
    sacrifices > 1 ||
    tapCreaturesCosts > 1 ||
    discards > 1 ||
    tapPermanentsCosts > 1 ||
    untapPermanentsCosts > 1 ||
    bounces > 1 ||
    exileCardsCosts > 1 ||
    linkedExileCosts > 1 ||
    loyaltyCosts > 1 ||
    blightCosts > 1 ||
    waterbendCosts > 1 ||
    removeAmongCosts > 1 ||
    rollDieCosts > 1
  ) {
    return null;
  }
  // Federation Fleet group D: the counters are chosen after the permanents to tap and before a blight, which a crew cost (its creatures are chosen last, alone), an untap cost and a blight have no
  // order for.
  if (
    removeAmong !== null &&
    (tapCreatures !== null || untapPermanents !== null || blight > 0 || loyalty !== null)
  ) {
    return null;
  }
  // CR 701.67a: the permanents tapped for a waterbend cost are chosen before the mana, and the engine has no order for them next to the other costs that choose permanents to tap.
  if (
    waterbend > 0 &&
    (tapCreatures !== null ||
      tapPermanents !== null ||
      untapPermanents !== null ||
      removeAmong !== null)
  ) {
    return null;
  }
  if (tapCreatures !== null && (mana.length > 0 || sacrifice !== null || discard > 0)) return null;
  // D-407: the creature to blight is chosen after the permanents to tap and before the sacrifice, which a crew cost (its creatures are chosen last, alone) has no place for.
  if (blight > 0 && tapCreatures !== null) return null;
  // D-133: the permanents to tap are chosen before the sacrifice and the discard, so a tap cost is not combined with a crew cost.
  // D-625: next to a mana cost they are chosen before the mana is paid (CR 601.2h: the costs are paid in the order the player likes), so
  // the mana is paid from the sources that are still untapped.
  if (tapPermanents !== null && tapCreatures !== null) return null;
  // CR 701.26b: the permanents to untap are chosen after the mana, and the engine has no order for them next to a crew cost, a cost that taps permanents or a blight.
  if (untapPermanents !== null && (tapCreatures !== null || tapPermanents !== null || blight > 0)) {
    return null;
  }
  return {
    tap,
    untap,
    unattach,
    life,
    energy,
    hasX: hasX(abilityXCost(costs)),
    onlyChosenColor,
    blueAsAnyColor,
    asAnyColor,
    counters: [...counters].map(([counter, count]) => ({ counter, count })),
    putCounters: [...put].map(([counter, count]) => ({ counter, count })),
    removeAll: [...removeAll],
    loyalty,
    discardThis,
    revealThis,
    keepRevealed,
    revealChosenPlayer,
    exileThis,
    mill,
    cycling,
    discard,
    discardHand,
    discardOf,
    mana,
    sacrifice,
    sacrificeCount,
    sacrificeAny,
    sacrificeAlongside,
    sacrificeDifferentNames,
    bounce,
    bounceCount,
    bounceToLibraryBottom,
    bounceToExile,
    exileCards,
    linkedExile,
    linkedExileOpponents,
    tapPermanents,
    untapPermanents,
    tapCreatures,
    waterbend,
    blight,
    removeAmong,
    rollDie,
  };
}

/** The name of each of the permanents, as the engine derives it now (CR 201.2: "with different names" compares what the permanents are called now). */
export function namesOf(state: GameState, ids: readonly ObjectId[]): Record<ObjectId, string> {
  const names: Record<ObjectId, string> = {};
  for (const id of ids) {
    const obj = state.objects[id];
    if (obj !== undefined) names[id] = derive(state, obj).name;
  }
  return names;
}

/** The permanents that can pay each part of a sacrifice cost of several parts, the first part first. */
export function sacrificeGroups(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  costs: Pick<CostBreakdown, 'sacrifice' | 'sacrificeAlongside'>,
): ObjectId[][] {
  if (costs.sacrifice === null) return [];
  // "Sacrifice ~ and a legendary artifact" (Mount Doom, CR 701.21a): the source is the first part; the others are different permanents, never the source itself.
  const parts =
    costs.sacrifice === 'this'
      ? costs.sacrificeAlongside
      : [costs.sacrifice, ...costs.sacrificeAlongside];
  return parts.map((filter) =>
    sacrificeCandidates(state, seat, source, filter).filter(
      (id) => costs.sacrifice !== 'this' || id !== source,
    ),
  );
}

/** Why the costs that need no mana and no choice cannot be paid from `source`, or null (CR 118.3). */
function immediateRefusal(
  state: GameState,
  seat: SeatId,
  source: GameObject,
  costs: CostBreakdown,
): string | null {
  if (costs.tap) {
    if (source.zone !== 'battlefield' || source.tapped) return 'it is already tapped';
    // CR 602.5a, 302.6: a creature's {T} ability needs it to have been under control since the turn began.
    if (isSummoningSickToActivate(state, source)) return 'it is summoning sick';
  }
  // CR 107.6, 602.5a: an untapped permanent can't be untapped to pay the cost, and a creature's {Q} ability needs it under control since the turn began.
  if (costs.untap) {
    if (source.zone !== 'battlefield' || !source.tapped) return 'it is already untapped';
    // CR 122.1d, 701.26b (Fear of Sleep Paralysis): a tapped permanent whose stun counter can't be removed can't be untapped.
    if (counterRemovalLocked(state, source, STUN_COUNTER))
      return 'its stun counter can’t be removed';
    if (isSummoningSickToActivate(state, source)) return 'it is summoning sick';
  }
  // CR 701.3d, 118.3 (Sunforger, ruling 2020-08-07): only a permanent that is attached to a permanent can become unattached, so a loose one can't pay "Unattach this Equipment".
  if (costs.unattach && (source.zone !== 'battlefield' || source.attachedTo === null)) {
    return 'it is not attached to anything';
  }
  // CR 119.4: life can be paid only if the life total is at least the amount.
  // A cost of no life is payable at any life total, a negative one included (the player cannot lose the game, CR 104.3b, issue 254).
  if (costs.life > 0 && costs.life > getSeat(state, seat).life) {
    return `you have less than ${costs.life} life`;
  }
  if (costs.life > 0 && lifeLossIsLocked(state, seat)) return 'your life total cannot change';
  // CR 107.14, 118.3: energy is paid by removing that many counters from the player, who needs that many.
  if (costs.energy > (getSeat(state, seat).energy ?? 0)) {
    return `you have fewer than ${costs.energy} energy counters`;
  }
  for (const { counter, count } of costs.counters) {
    if (counterRemovalLocked(state, source, counter))
      return `its ${counter} counters can’t be removed`;
    if (source.zone !== 'battlefield' || (source.counters[counter] ?? 0) < count) {
      return `it has fewer than ${count} ${counter} counters`;
    }
  }
  // CR 118.3, 122.1 (Geometric Nexus): all the counters of a kind come off the source, none included; only counters that can't be removed, or a source that left the battlefield, stop it.
  for (const counter of costs.removeAll) {
    if (source.zone !== 'battlefield') return 'it is not on the battlefield';
    if ((source.counters[counter] ?? 0) > 0 && counterRemovalLocked(state, source, counter)) {
      return `its ${counter} counters can’t be removed`;
    }
  }
  // CR 606.6 (D-200): a loyalty ability with a negative cost cannot be activated unless the permanent has at least that many counters.
  if (costs.loyalty !== null) {
    if (source.zone !== 'battlefield') return 'it is not on the battlefield';
    if (costs.loyalty < 0 && (source.counters.loyalty ?? 0) < -costs.loyalty) {
      return `it has fewer than ${-costs.loyalty} loyalty counters`;
    }
  }
  if (costs.discardThis && source.zone !== 'hand') return 'the card is not in your hand';
  // D-462 (CR 701.20a): only a card in the hand can be revealed from it.
  if (costs.revealThis && source.zone !== 'hand') return 'the card is not in your hand';
  // CR 701.20a (Stalking Leonin): only the player who chose can reveal the choice; a copy or a permanent taken from another player has none.
  if (costs.revealChosenPlayer) {
    const why = revealChosenPlayerRefusal(state, seat, source);
    if (why !== null) return why;
  }
  // D-185: "Exile this card from your graveyard" is paid from the graveyard; D-229: "Exile this artifact" from the battlefield.
  if (costs.exileThis && source.zone !== 'graveyard' && source.zone !== 'battlefield') {
    return 'it is not in a zone it can be exiled from';
  }
  // CR 118.3, 701.17 (D-229): a player can't pay "mill a card" with fewer cards in the library than that.
  if (costs.mill > getSeat(state, seat).library.length)
    return 'you do not have enough cards in your library';
  // D-139: a counter is put on the permanent the ability belongs to, so it must be on the battlefield.
  if (costs.putCounters.length > 0 && source.zone !== 'battlefield') {
    return 'it is not on the battlefield to put a counter on';
  }
  return null;
}

/** Pays the {T}, life, counter and "discard this card" costs (CR 602.2b, 118.3b). */
export function payImmediateCosts(
  input: GameState,
  seat: SeatId,
  source: ObjectId,
  costs: CostBreakdown,
  x = 0,
): { state: GameState; events: GameEvent[]; rolled?: number } {
  let state = input;
  const events: GameEvent[] = [];
  let rolled: number | undefined;
  if (costs.tap) {
    state = unmaskBeforeTap(state, [source], events);
    state = patchObject(state, source, { tapped: true });
    events.push({ kind: 'tapped', object: source, by: seat });
  }
  if (costs.untap) {
    // CR 122.1d: a stun counter is removed instead of untapping, and the cost is paid all the same.
    const untapped = untapPermanent(state, source);
    state = untapped.state;
    events.push(...untapped.events);
  }
  if (costs.unattach) {
    // CR 701.3d, 602.2b: the permanent comes loose as the ability is activated, so it is already unattached while the ability is on the stack and when it resolves.
    const host = state.objects[source]?.attachedTo ?? null;
    if (host !== null) {
      const loose = unattach(state, source, host, 'cost');
      state = loose.state;
      events.push(...loose.events);
    }
  }
  if (costs.life > 0) {
    const life = getSeat(state, seat).life;
    state = loseLifeBy(state, seat, costs.life);
    events.push({ kind: 'lifeChanged', seat, from: life, to: life - costs.life });
  }
  if (costs.energy > 0) {
    // CR 107.14: paid by removing the counters, which the tally of the turn counts (`rules/energy.ts`).
    const paid = loseEnergy(state, seat, costs.energy);
    state = paid.state;
    events.push(...paid.events);
  }
  for (const { counter, count } of costs.counters) {
    const obj = state.objects[source];
    if (obj === undefined) continue;
    state = patchObject(state, source, {
      counters: { ...obj.counters, [counter]: (obj.counters[counter] ?? 0) - count },
    });
    events.push({ kind: 'counterRemoved', object: source, counter, count });
  }
  // CR 118.3, 122.1 (Geometric Nexus): "Remove all charge counters from this artifact" takes every counter of the kind, none when there are none.
  for (const counter of costs.removeAll) {
    const obj = state.objects[source];
    const had = obj?.counters[counter] ?? 0;
    if (obj === undefined || had <= 0) continue;
    const { [counter]: _gone, ...rest } = obj.counters;
    state = patchObject(state, source, { counters: rest });
    events.push({ kind: 'counterRemoved', object: source, counter, count: had });
  }
  // CR 606.4, 606.5 (D-200): the loyalty symbol puts counters on the permanent or removes them; [0] does neither.
  if (costs.loyalty !== null && costs.loyalty !== 0) {
    const obj = state.objects[source];
    // D-380 (CR 122.6, 101.2): a [+N] puts no counters on a permanent that can't have loyalty counters; the cost is paid all the same (the ability is still activated).
    if (obj !== undefined && (costs.loyalty < 0 || !counterBlocked(state, obj, 'loyalty'))) {
      // CR 614.1a: a [+N] is counters put by the player as a cost; a [-N] removes them as written.
      const count =
        costs.loyalty < 0
          ? -costs.loyalty
          : counterCountOn(state, obj, 'loyalty', costs.loyalty, seat, true);
      if (count > 0) {
        const delta = costs.loyalty < 0 ? -count : count;
        state = patchObject(state, source, {
          counters: { ...obj.counters, loyalty: (obj.counters.loyalty ?? 0) + delta },
        });
        events.push(
          costs.loyalty > 0
            ? { kind: 'counterAdded', object: source, counter: 'loyalty', count, by: seat }
            : { kind: 'counterRemoved', object: source, counter: 'loyalty', count },
        );
      }
    }
  }
  // D-139: "Put a page counter on this artifact": paid with the {T} and the life, before the mana, so the counter is there when
  // anything triggers from it (a state trigger reads the counters, CR 603.8).
  for (const { counter, count } of costs.putCounters) {
    const obj = state.objects[source];
    // D-380 (CR 122.6, 101.2): a permanent that can't have counters of the kind gets none, and the cost is paid all the same.
    if (obj === undefined || counterBlocked(state, obj, counter)) continue;
    const put = counterCountOn(state, obj, counter, count, seat, true);
    if (put === 0) continue;
    state = patchObject(state, source, {
      counters: { ...obj.counters, [counter]: (obj.counters[counter] ?? 0) + put },
    });
    events.push({ kind: 'counterAdded', object: source, counter, count: put, by: seat });
  }
  if (costs.discardThis) {
    // CR 702.29a: the card moves from the hand to its owner's graveyard. A commander in the hand
    // going to the graveyard needs no question (CR 903.9b asks only for hand and library).
    // CR 702.35a: a card with madness is exiled instead (`discardOne`).
    const discarded = discardOne(state, seat, source, costs.cycling);
    if (discarded !== null) {
      state = discarded.state;
      events.push(...discarded.events);
      // CR 702.29c, 702.29f (D-179): discarded to pay a cycling cost, the card is cycled; it is where it wound up (the graveyard, exile for madness).
      if (costs.cycling) {
        const landed = discarded.events.find((e) => e.kind === 'zoneChanged' && e.from === source);
        if (landed?.kind === 'zoneChanged') {
          events.push({ kind: 'cycled', seat, object: landed.to, ...(x > 0 ? { x } : {}) });
          // CR 702.29c, 603.2: remembered for "for the first time each turn" (`cyclesCard`).
          state = {
            ...state,
            turnLog: { ...state.turnLog, cycles: [...(state.turnLog.cycles ?? []), seat] },
          };
        }
      }
    }
  }
  if (costs.revealThis) {
    // CR 701.20a (D-462): "Reveal this card from your hand": the card is shown to every player (the event is public) and stays where it is.
    const card = state.objects[source];
    if (card?.card != null) {
      events.push({
        kind: 'cardsRevealed',
        seat,
        cards: [card.card],
        names: [derive(state, card).name],
        from: 'hand',
      });
      // CR 702.57b: the card with a forecast ability stays revealed until it leaves the hand or a step that is not an upkeep step begins (`rules/flow.ts`).
      if (costs.keepRevealed) {
        state = {
          ...state,
          objects: { ...state.objects, [source]: { ...card, shownInHand: true } },
        };
      }
    }
  }
  if (costs.revealChosenPlayer) {
    // CR 701.20a: the player the controller chose secretly is shown to every player, and the permanent keeps the choice (`revealed`).
    const shown = revealSecretChoice(state, seat, source);
    state = shown.state;
    events.push(...shown.events);
  }
  if (costs.mill > 0) {
    // CR 701.17 (D-229): the top cards of the library go to the graveyard as a cost.
    const milled = millCards(state, seat, costs.mill);
    state = milled.state;
    events.push(...milled.events);
  }
  if (costs.exileThis) {
    // D-185, CR 702.141a: the card goes from the graveyard to exile as a cost; the ability is on the stack with the card's last-known
    // information (CR 113.7a), which `moveObject` records. A commander going to exile needs no question (CR 903.9b asks for hand and library).
    const moved = moveObject(state, { object: source, to: 'exile' });
    if (moved.kind === 'done') {
      state = moved.state;
      events.push(...moved.events);
    }
  }
  if (costs.rollDie !== null) {
    // CR 706.1, 706.2, 602.2b (Clay Golem): the die is rolled as the cost is paid, with the other costs that need no mana; its result is what the effect reads as "the result".
    const roll = rollDieOf(state, seat, costs.rollDie);
    state = roll.state;
    events.push(...roll.events);
    rolled = roll.result;
  }
  return { state, events, ...(rolled === undefined ? {} : { rolled }) };
}

/**
 * The state mana is planned in: a source that is sacrificed as a cost is treated as tapped, so
 * auto-payment never spends it on mana and then finds nothing to sacrifice. (A player paying by
 * hand may still tap it first: tapped permanents can be sacrificed.)
 */
export function planningState(state: GameState, source: ObjectId, costs: CostBreakdown): GameState {
  const obj = state.objects[source];
  if (costs.sacrifice !== 'this' || obj === undefined || obj.tapped) return state;
  return patchObject(state, source, { tapped: true });
}

/** A plan for the mana of the cost with the sources the seat has now (CR 601.2g-h), or null. */
export function planActivationMana(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  costs: CostBreakdown,
): PaymentPlan | null {
  const obj = state.objects[source];
  const d = obj === undefined ? null : derive(state, obj);
  // CR 106.6, 107.3: "Spend this mana only on costs that contain {X}": the activation cost has an {X}.
  const x = costs.hasX ? ({ hasX: true } as const) : {};
  // Issue 144 (CR 602.2b): "Spend only mana of the chosen color to activate this ability": the color the source chose as it entered, or none.
  const only = costs.onlyChosenColor ? ({ onlyColor: obj?.chosen?.color ?? null } as const) : {};
  // Grell Philosopher (CR 609.4b): blue mana may pay any color of the cost.
  const blue = costs.blueAsAnyColor ? ({ blueAsAnyColor: true } as const) : {};
  // Manascape Refractor (CR 609.4b): the permanent's own permission to spend mana as though it were mana of any color on its abilities.
  const anyColor = {
    ...(costs.asAnyColor || abilitiesPayAsAnyColor(state, obj)
      ? ({ anyColor: true } as const)
      : {}),
    ...withAbilityAnyMana(state, seat, obj),
  };
  return planFor(
    planningState(state, source, costs),
    seat,
    costs.mana,
    d === null
      ? { ability: true, ...x, ...only, ...blue, ...anyColor }
      : {
          ability: true,
          ...x,
          ...only,
          ...blue,
          ...anyColor,
          // Issue 115 (CR 105.2, 109.2): the colors of the source and whether it is a permanent, which "abilities of colorless Eldrazi" reads.
          source: {
            types: d.types,
            subtypes: d.subtypes,
            colors: d.colors,
            onBattlefield: obj?.zone === 'battlefield',
          },
        },
  );
}

/** The mana plan for the ability being activated (CR 601.2g-h), or null when it cannot be paid. */
export function planForActivation(
  state: GameState,
  seat: SeatId,
  activation: ActivationContext,
): PaymentPlan | null {
  const costs = activationCosts(activation);
  return costs === null ? null : planActivationMana(state, seat, activation.source, costs);
}

/**
 * The cost of the ability being activated, split by how it is paid (`breakDown`), with the mana of the total cost once it is locked in (CR 601.2f, 602.2b:
 * `ActivationContext.mana`, the increases and reductions applied to the cost with X in it).
 */
export function activationCosts(activation: ActivationContext): CostBreakdown | null {
  const parts = breakDown(activation.ability.cost, activation.x);
  if (parts === null) return null;
  const mana = activation.mana ?? parts.mana;
  // CR 701.67a, 701.67b: the generic mana the activator paid by tapping artifacts and creatures is no longer owed.
  const left =
    activation.waterbent === undefined ? mana : reduceGeneric(mana, activation.waterbent);
  return activation.mana === undefined && activation.waterbent === undefined
    ? parts
    : { ...parts, mana: left };
}

/**
 * Why the seat cannot pay the whole cost of this ability from `source` now, or null when it can
 * (CR 118.3, 602.2). Runs the payment steps on a copy of the state. `x` is the value of X to pay
 * for (CR 602.2b); the legal-action code asks about 0, the X announcement about each candidate.
 */
export function costRefusal(
  state: GameState,
  seat: SeatId,
  source: GameObject,
  costs: readonly Cost[],
  x?: number,
  /** Ask about the mana and the other costs for `x`, leaving open which X the card exiled from the graveyard ("mana value X") may name: the most X the mana can pay. */
  openFilter = false,
  /** CR 601.2f, 602.2b: the mana of the total cost for an X (`abilityManaCost`: increases and reductions applied); the mana of `costs` with X as generic mana when absent. */
  manaAt?: (x: number) => readonly string[],
): string | null {
  const split = breakDown(costs, x ?? 0);
  if (split === null) return 'its cost is not one the engine can pay';
  const parts = manaAt === undefined ? split : { ...split, mana: manaAt(x ?? 0) };
  // CR 107.3a, 202.3, 602.2b (Osgir, the Reconstructor): "Exile an artifact card with mana value X from your graveyard". Asked with no X, the cost can be paid when some X works: one a card's
  // mana value names, that the mana pays for.
  if (x === undefined && !openFilter && parts.exileCards?.xFilter === true) {
    const values = exileMatchValues(state, seat, source.id, parts.exileCards.filter);
    if (values.length === 0) return 'you have no matching card in your graveyard to exile';
    const refusals = values.map((value) =>
      costRefusal(state, seat, source, costs, value, false, manaAt),
    );
    return refusals.includes(null) ? null : (refusals[0] ?? null);
  }
  const stuck = immediateRefusal(state, seat, source, parts);
  if (stuck !== null) return stuck;
  const paid = payImmediateCosts(state, seat, source.id, parts).state;
  if (parts.waterbend > 0) {
    // CR 701.67a, 701.67b, 118.3: some way to tap artifacts and creatures for the generic mana of the waterbend cost leaves a cost the mana can pay.
    const payable = (after: GameState, left: readonly string[]): boolean =>
      left.length === 0 ||
      planActivationMana(after, seat, source.id, { ...parts, mana: left }) !== null;
    const cap = waterbendCap(parts.waterbend, parts.mana);
    if (waterbendSets(paid, seat, cap, parts.mana, payable).length === 0) {
      return 'you cannot pay its waterbend cost';
    }
  } else if (parts.mana.length > 0 && planActivationMana(paid, seat, source.id, parts) === null) {
    return 'you cannot pay its mana cost';
  }
  if (parts.sacrifice === 'this') {
    if (source.zone !== 'battlefield' || controllerOf(state, source) !== seat) {
      return 'you do not control it, so you cannot sacrifice it';
    }
    // CR 701.21a, 101.2: a permanent that can't be sacrificed can't pay "Sacrifice this".
    if (cantBeSacrificed(state, source.id)) return "it can't be sacrificed";
    // CR 701.21a, 118.3: "Sacrifice ~ and a legendary artifact" needs a different permanent for each other part.
    if (
      parts.sacrificeAlongside.length > 0 &&
      !canAssignDistinct(sacrificeGroups(paid, seat, source.id, parts))
    ) {
      return 'you do not control permanents to sacrifice for every part of the cost';
    }
  } else if (parts.sacrifice !== null && parts.sacrificeAlongside.length > 0) {
    // CR 701.21a, 118.3: each part of "Sacrifice a Swamp and a Forest" needs a permanent of its own.
    if (!canAssignDistinct(sacrificeGroups(paid, seat, source.id, parts))) {
      return 'you do not control permanents to sacrifice for every part of the cost';
    }
  } else if (parts.sacrifice !== null && parts.sacrificeCount > 0) {
    // CR 701.21a: permanents you control that match. `other` leaves the source out. (X = 0 of "Sacrifice X creatures" asks for none, D-488.)
    const candidates = sacrificeCandidates(paid, seat, source.id, parts.sacrifice);
    const found = candidates.length;
    if (found === 0) return 'you have nothing to sacrifice';
    if (found < parts.sacrificeCount) {
      return `you control fewer than ${parts.sacrificeCount} permanents to sacrifice`;
    }
    // CR 201.2 (Transmutation Font): "with different names" needs that many different names among the permanents that match.
    if (
      parts.sacrificeDifferentNames &&
      new Set(Object.values(namesOf(paid, candidates))).size < parts.sacrificeCount
    ) {
      return `you control fewer than ${parts.sacrificeCount} permanents with different names to sacrifice`;
    }
  }
  if (parts.bounce === 'this') {
    if (source.zone !== 'battlefield' || controllerOf(state, source) !== seat) {
      return 'you do not control it, so you cannot return it to your hand';
    }
  } else if (parts.bounce !== null) {
    // D-139: permanents you control that match; `other` leaves the source out.
    const found = controlledCandidates(paid, seat, source.id, parts.bounce).length;
    if (found < parts.bounceCount) {
      return found === 0
        ? parts.bounceToExile
          ? 'you control nothing to exile'
          : "you control nothing to return to its owner's hand"
        : `you control fewer than ${parts.bounceCount} permanents to return to their owners' hands`;
    }
  }
  if (parts.removeAmong !== null) {
    // CR 118.3, 122.1: enough counters among the permanents that match (all on one permanent for "from an artifact or creature").
    const refused = removeCountersRefusal(paid, seat, source.id, parts.removeAmong);
    if (refused !== null) return refused;
  }
  if (parts.blight > 0 && blightCandidates(paid, seat).length === 0) {
    // CR 701.68b (D-407): a player with no creature that can take the counters can't choose to blight.
    return 'you control no creature to put -1/-1 counters on';
  }
  if (parts.tapPermanents !== null) {
    // CR 118.3 (D-133): enough untapped permanents. The source's own {T} has been paid on `paid`, so it is not one of them.
    const { filter, count } = parts.tapPermanents;
    if (tapCandidates(paid, seat, source.id, filter).length < count) {
      return `you control fewer than ${count} untapped permanents to tap`;
    }
  }
  if (parts.untapPermanents !== null) {
    // CR 701.26b, 118.3: enough tapped permanents once the mana is paid (CR 601.2h: the permanents tapped for it count).
    const { filter, count } = parts.untapPermanents;
    if (
      untapCandidates(paid, seat, source.id, filter).length +
        untappableByMana(paid, seat, source.id, filter, parts.mana.length) <
      count
    ) {
      return `you control fewer than ${count} tapped permanents to untap`;
    }
  }
  if (
    parts.discard > 0 &&
    discardCandidates(state, seat, source.id, parts.discardOf).length < parts.discard
  ) {
    return parts.discardOf === null
      ? 'you have too few cards in hand to discard'
      : 'you have too few cards in hand that you may discard for this';
  }
  if (parts.exileCards !== null) {
    // CR 118.3 (D-232): enough cards in the graveyard that match.
    const found = exileCostCandidates(
      paid,
      seat,
      source.id,
      parts.exileCards.filter,
      x === undefined || openFilter ? undefined : x,
      parts.exileCards.zone,
      parts.exileCards.single === true ? parts.exileCards.count : undefined,
    ).length;
    if (found < parts.exileCards.count) {
      return parts.exileCards.single === true
        ? `no graveyard has ${parts.exileCards.count} matching cards to exile`
        : `you have fewer than ${parts.exileCards.count} matching cards in your ${parts.exileCards.zone} to exile`;
    }
  }
  if (parts.linkedExile !== null) {
    if (parts.linkedExileOpponents) {
      // CR 108.3, 118.3 (Void Attendant): a face-up card in exile that an opponent owns and the filter matches.
      if (opponentExileCandidates(paid, seat, source.id, parts.linkedExile).length === 0) {
        return 'no card an opponent owns is in exile for you to put into its owner’s graveyard';
      }
    } else if (linkedExileCandidates(paid, source.id, parts.linkedExile).length === 0) {
      // CR 118.3, 607.2a: a card the permanent exiled with its linked ability, still in exile, that the filter matches.
      return 'there is no card exiled with it that you could put into a graveyard';
    }
  }
  if (parts.tapCreatures !== null) {
    // CR 702.122a: untapped creatures other than the source with total power N or greater.
    return crewRefusal(paid, seat, source.id, parts.tapCreatures);
  }
  return null;
}
