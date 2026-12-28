/**
 * The total cost of a spell and whether it can be paid (CR 601.2b, 601.2f-h, D-095). Used by the
 * legal-action code (`canCast`) and by the casting transaction (`rules/cast.ts`), so what the engine
 * offers is what it then asks for.
 *
 * CR 601.2f: the total cost is the mana cost or the alternative cost, plus all additional costs and
 * cost increases, minus all cost reductions. Here that is, in order:
 *   1. the mana cost, with X generic mana for each {X} in it (CR 107.3a: X was announced before, CR
 *      601.2b, so it is part of the cost determined here; D-103); or the flashback cost (CR
 *      702.34a), or nothing for the `free` alternative cost "without paying its mana cost" (CR
 *      118.9), which has no {X} to pay (CR 107.3b),
 *   2. commander tax, when cast from the command zone (CR 903.8): an additional cost, so it applies
 *      to an alternative cost too (CR 118.9d),
 *   3. the kicker cost of a kicked spell (CR 702.33a) and the mana of the face's additional costs,
 *   4. minus the reductions: the generic mana of the cost, never below zero (CR 118.7a, 601.2f).
 * What the cost asks besides mana is the life of the kicker, of an additional `payLife` and of
 * "pay X life" (X times), the permanent to sacrifice and the number of cards to discard (CR 118.8).
 * The reductions take X generic mana off like any other generic mana: the total they reduce is the
 * one with X in it.
 *
 * The reductions come from the spell itself (a `this` static ability, which functions on the stack,
 * CR 113.6d) and from the static abilities of permanents on the battlefield that name the spell
 * (CR 604.2). The total is locked in once it is determined (CR 601.2f): the sacrifice that is paid
 * afterwards does not change it (CR 601.2h example).
 */
import type { CastAlternativeKind } from '../ast/features';
import type { Condition, Cost, NamedAlternativeKind, ObjectFilter } from '../ast/types';
import type { CardFace } from '../cards/definition';
import type { CardId, ObjectId, SeatId } from '../ids';
import { manaValue, type PaymentPlan, type PaymentSource } from '../mana';
import type { ManaColor } from '../mana/types';
import { definitionOf, getSeat, opponentsOf, patchSeat, printedCard } from '../state/ops';
import type {
  CastingContext,
  ChosenTarget,
  GameObject,
  GameState,
  LifeColorReduction,
  StackData,
} from '../state/types';
import { grantedBlitzOf, grantedEnergyOf, grantedEvokeOf, grantedManaOf } from './alt-cost-grant';
import {
  altExileCountOf,
  altExileOf,
  alternativeOf,
  buybackCostOf,
  costPerExtraTargetOf,
  entwineCostOf,
  escalateCostOf,
  flashbackCostOf,
  graveyardCostOf,
  graveyardCountersOf,
  graveyardDiscardOf,
  graveyardExilesCreatureOf,
  kickerAndOrCostsOf,
  kickerLikeCostOf,
  madnessCostOfFace,
  manaCostAsFlashbackCost,
  manaSymbolsOf,
  mayCastBlitzFromGraveyard,
  modeCostsOf,
  namedAlternativeCostOf,
  offspringCostOf,
  replicateCostOf,
  spliceCostOf,
  squadCostOf,
} from './alt-costs';
import { beholdCandidates } from './behold';
import { colorReductionFor, lifeReductionOffers, reduceColored } from './color-reduction';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { costIncreaseFor } from './cost-increase';
import { derive } from './derive';
import { expandKeywords } from './derive-keywords';
import { costReductionSources } from './derive-statics';
import { amountOf } from './effect-support';
import { emergeReduction } from './emerge';
import { lifeOf } from './enters';
import { escapeOf, grantedEscapeOf } from './escape-grant';
import { faceDownByAlternative, faceDownSpellFields, isFaceDown } from './face-down';
import { namedFlashbackCost } from './flashback-grant';
import { foretellCostFor } from './foretell-grant';
import { graveyardPlayPermission } from './graveyard-play';
import { graveyardPermissionAnyColor } from './graveyard-spell-grants';
import { harmonizeReduction } from './harmonize';
import { asFace, printedFaceOf } from './layouts';
import { libraryCastSacrificeOf } from './library-cast-cost';
import { linkedExileCounterCost } from './linked-exile-play';
import { grantedMiracleCost } from './mana-cost-keyword-grant';
import { applyPaymentPlan, planFor } from './mana-engine';
import type { PlanOptions } from './mana-sources';
import { nextSpellReduction } from './next-spell';
import { offeringCostOf, offeringOf, reduceByManaCost } from './offering';
import { instantSpeedManaOf } from './own-flash';
import { payMechanismsOf, payOptionSources, waterbendAmountOf } from './pay-options';
import { energyOf } from './pay-unless';
import { playPermissionAnyColor, playPermissionAnyType } from './play-permission-color';
import { playPermissionLess } from './play-permission-cost';
import { lifeLossIsLocked, lifeTotalIsLocked } from './player-lock';
import { cannotGainLife } from './player-protection';
import { removableCounters, removeCountersReductionOf } from './remove-counters-reduction';
import { removalPicks } from './remove-counters-spec';
import { sacrificeCandidates, tapCandidates } from './sacrifice';
import { matchesFilter, type SelectContext } from './select';
import { playerSpellDiscount } from './spell-discount';
import { spellSpendTarget } from './spend-target';
import { staticConditionHolds } from './static-conditions';
import { someTargetsPayable } from './target-classes';
import { castSlots, flashAdjuster, flashAllowed, spellAdjusters } from './target-discount';
import { hasX, largestPayableX, reduceGeneric, spellXCost, withX, type XCost } from './x-value';

/** How a spell is cast instead of from the hand or the command zone: see `PriorityOption`. */
export type CastAlternative = CastAlternativeKind;

/**
 * Where a spell is cast from. 'graveyard' is only for flashback (CR 702.34a), 'exile' only for a
 * card exiled on an Adventure (CR 715.3d), or one an effect lets the player cast (D-151); 'library' only for the top card, with
 * `castFromTopOfLibrary`.
 */
export type CastFrom = 'hand' | 'command' | 'graveyard' | 'exile' | 'library';

/** What a spell costs, with what the cost asks besides mana. */
export interface SpellCost {
  /** The mana symbols to pay (CR 601.2f), after the reductions; empty is {0}. */
  readonly symbols: readonly string[];
  /** The commander tax included in `symbols` before the reductions (CR 903.8). */
  readonly tax: number;
  /** Life replacing commander-tax mana, tracked separately from the printed and additional costs. */
  readonly taxLife: number;
  /** Life paid: the kicker's and the additional costs' (CR 119.4). */
  readonly life: number;
  /** "Have an opponent gain 3 life" as part of the alternative cost (Invigorate, CR 118.9): the life that opponent gains; absent for none. */
  readonly opponentGainsLife?: number;
  /** Energy counters paid: the alternative cost of `grantEnergyAlternative` (issue 105, CR 107.14, 118.9); 0 for any other cast. */
  readonly energy: number;
  /** The permanent to sacrifice, by filter, or null. */
  readonly sacrifice: ObjectFilter | null;
  readonly sacrificeCount?: number;
  /** "You may sacrifice one or more creatures" (D-491): the permanents the caster may sacrifice, any number, or null; asked once the mana is paid, the spell is castable with none. */
  readonly sacrificeAny?: ObjectFilter | null;
  /** CR 702.166a (Bargain): `sacrificeAny` is bargain's: at most one permanent, and sacrificing it makes the spell bargained. */
  readonly bargain?: true;
  /** CR 702.153a (Casualty): the power each instance of casualty asks for, in the order they are asked; none when the spell has no casualty. Optional, asked once the mana is paid. */
  readonly casualty?: readonly number[];
  /** CR 702.78a (Conspire): how many instances of conspire the spell has, one question for each; absent when none. Optional, asked once the mana is paid. */
  readonly conspire?: number;
  /** How many cards to discard. */
  readonly discard: number;
  /** D-667 (CR 702.81a): the cards that may be discarded are those this filter matches ("a land card"); absent when any card may be. */
  readonly discardFilter?: ObjectFilter;
  /** The filter of the single Behold cost, or null. */
  readonly behold: ObjectFilter | null;
  /** The Behold cost reveals a card of the hand only and the spell remembers it (`Cost` `behold` with `handOnly`). */
  readonly beholdHandOnly?: true;
  /** The Behold cost is optional (`Cost` `behold` with `optional`, CR 118.8): no requirement for casting the spell. */
  readonly beholdOptional?: true;
  /** How many other cards of the caster's graveyard are exiled (Escape, CR 702.138a, D-124). */
  readonly exile: number;
  /** CR 118.8, 601.2b ("As an additional cost to cast this spell, exile three creature cards from your graveyard"): the cards of the caster's graveyard the cost exiles, of the kind the filter names; absent for none. */
  readonly exileGraveyard?: GraveyardExile;
  /** "You may exile any number of creature cards from your graveyard" (`Cost` `exileAnyFromGraveyard`, CR 118.8, 601.2b, 607.2a): the kind of card, and whether the permanent the spell becomes remembers them; absent for none. */
  readonly exileAnyGraveyard?: { readonly filter: ObjectFilter; readonly linked?: true };
  /** Optional number of cards selected from hand for an additional exile cost, if present. */
  readonly exileFromHand: ObjectFilter | null;
  /** CR 702.74a, 118.9 ("Evoke—Exile a red card from your hand"): the exile of `exileFromHand` is part of the alternative cost, so one such card must be exiled and one must be in the hand. */
  readonly exileFromHandRequired?: true;
  /** How many cards that alternative cost exiles; absent, one (Commandeer: two). */
  readonly exileFromHandCount?: number;
  /**
   * Dawnhand Dissident (CR 601.2b, 118.8, 122.1): the counters of any kind removed from among the permanents `among` matches that the caster controls, an additional cost of a spell cast with
   * the linked-exile permission that asks for it; absent when there is none or it has been paid (`StackData.linkedExileCountersPaid`).
   */
  readonly removeCounters?: { readonly count: number; readonly among: ObjectFilter };
  /** "You may blight 1" (CR 118.8, 701.68a): the -1/-1 counters of the optional blight additional cost, asked once the mana is paid; absent for none. The spell is castable without paying it. */
  readonly blight?: number;
  /** "You may collect evidence 8" (CR 701.59a, 118.8): the total mana value of the optional collect evidence additional cost, asked once the mana is paid; absent for none. The spell is castable without it. */
  readonly collectEvidence?: number;
  /** CR 118.8 ("you may waterbend {6}"): the generic mana of the waterbend cost the spell pays, included in `symbols`; artifacts and creatures may be tapped for up to that many of them. Absent when it is not paid. */
  readonly waterbend?: number;
  /** The permanents tapped as part of the cost, or null (the `tapPermanents` alternative cost, D-149). */
  readonly tap: TapRequirement | null;
  /** CR 702.196 (Beam me up): the permanent of the caster a flashback cost returns to its owner's hand, chosen once the mana is paid; absent for none. */
  readonly returnToHand?: ObjectFilter;
  /** The permanent of `returnToHand` is exiled instead (the `exilePermanent` of an escape cost). */
  readonly returnExiles?: true;
  /** D-351 (CR 609.4b): mana of any type can be spent on the spell, so any mana pays any symbol of `symbols`. */
  readonly anyType?: true;
  /** Issue 144 (CR 609.4b): mana can be spent as though it were mana of any color, so a mana of a color pays any colored symbol of `symbols`. */
  readonly anyColor?: true;
  /** CR 601.2a, 106.6: the zone the spell is cast from, read by mana that can be spent only on a spell cast from a graveyard (issue 102). */
  readonly castFrom?: CastFrom;
  /**
   * CR 118.6, 118.6a (Costs): the cost starts from the mana cost of a card that has none, so it can't be paid, whatever is added to it or taken off it; only an alternative cost
   * (a free cast, ...) makes such a card castable.
   */
  readonly unpayable?: true;
}

/** "Exile three creature cards from your graveyard" as an additional cost: how many cards the filter matches are exiled. */
export interface GraveyardExile {
  readonly filter: ObjectFilter;
  readonly count: number;
  /** "You may exile a creature card from your graveyard" (Redemptor Dreadnought, CR 118.8): the caster may exile none, so the spell is castable without; asked as the cost is paid. */
  readonly optional?: true;
  /** CR 607.2a: the cards exiled are exiled with the permanent the spell becomes. */
  readonly linked?: true;
}

/** "Tap four untapped creatures you control with flying" (D-149): how many permanents matching the filter are tapped. */
export interface TapRequirement {
  readonly filter: ObjectFilter;
  readonly count: number;
}

/** True for the alternative costs that are paid with mana and kept on the face (D-121). */
export function isNamedAlternative(
  alternative: CastAlternative | undefined,
): alternative is NamedAlternativeKind {
  return (
    alternative === 'overload' ||
    alternative === 'evoke' ||
    alternative === 'dash' ||
    alternative === 'warp' ||
    alternative === 'bestow' ||
    alternative === 'mutate' ||
    alternative === 'spectacle' ||
    alternative === 'freerunning' ||
    alternative === 'prowl' ||
    alternative === 'escape' ||
    alternative === 'harmonize' ||
    alternative === 'disturb' ||
    alternative === 'madness' ||
    alternative === 'miracle' ||
    alternative === 'foretell' ||
    alternative === 'morph' ||
    alternative === 'disguise' ||
    alternative === 'tapPermanents' ||
    alternative === 'sacrificeFromGraveyard' ||
    alternative === 'sacrificePermanents' ||
    alternative === 'payLife' ||
    alternative === 'payMana' ||
    alternative === 'impending' ||
    alternative === 'awaken' ||
    alternative === 'cleave' ||
    alternative === 'blitz' ||
    alternative === 'sneak' ||
    alternative === 'returnPermanents' ||
    alternative === 'webSlinging'
  );
}

/** The alternative cost a spell on the stack was cast for, or undefined for an ordinary cast. */
export function alternativeOfStack(
  stack: StackData | null | undefined,
): CastAlternative | undefined {
  if (stack?.flashback === true) return 'flashback';
  if (stack?.retrace === true) return 'retrace';
  if (stack?.jumpStart === true) return 'jumpStart';
  if (stack?.free === true) return 'free';
  if (stack?.lifeForMana === true) return 'lifeForMana';
  if (stack?.airbend === true) return 'airbend';
  if (stack?.energyGrant !== undefined) return 'energyGrant';
  if (stack?.manaGrant !== undefined) return 'manaGrant';
  return stack?.alt;
}

/** The face of a spell object, or null. */
function faceOfSpell(state: GameState, spell: GameObject): CardFace | null {
  const card = printedCard(spell);
  if (card === null) return null;
  return printedFaceOf(definitionOf(state, card), spell);
}

/**
 * The card `obj` as `face` of it as the spell it would be on the stack, cast by `seat`: what the
 * cost code looks at before the card has moved (`canCast`); the real cast passes the stack object.
 */
export function castAs(
  obj: GameObject,
  seat: SeatId,
  face: number,
  alternative?: CastAlternative,
  /** CR 702.102a: cast fused, both halves of a split card. */
  fused = false,
): GameObject {
  const spell = { ...asFace(obj, face, fused), controller: seat };
  // CR 702.37c, 708.4: a card cast with its morph ability is turned face down before it is cast: every effect and cost that reads the spell sees a 2/2 face-down creature.
  const downBy = faceDownByAlternative(alternative);
  return downBy !== null ? { ...spell, ...faceDownSpellFields(downBy, 1) } : spell;
}

export { reduceGeneric };

/**
 * How much the spell's cost is reduced (CR 601.2f): its own `this` reductions and those of the
 * battlefield permanents whose filter matches it, each counted now (CR 601.2f: when the cost is
 * determined). The spell is on the stack, so `excluded` keeps a card that has not moved yet from
 * counting itself in the zone it is in.
 */
function reductionFor(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  face: CardFace | null,
  excluded: ObjectId | undefined,
  optimistic = false,
  castFrom?: CastFrom,
  alternative?: CastAlternative,
  exiledMay?: number,
  assumed?: readonly ChosenTarget[],
): number {
  let total = 0;
  const base = excluded === undefined ? {} : { excluded };
  // CR 702.41a (D-120): Affinity is a static ability of the spell, expanded here from the keyword like the
  // other abilities `derive` expands; every instance applies (CR 702.41b).
  for (const a of expandKeywords(face?.abilities ?? [])) {
    if (a.kind !== 'static' || a.static.kind !== 'costReduction' || !('kind' in a.static.spells)) {
      continue;
    }
    // CR 702.34a, 601.2f (Visions of Glory): "This spell costs {X} less to cast this way" reduces only the cast for the flashback cost.
    if (a.static.forAlternative !== undefined && a.static.forAlternative !== alternative) continue;
    // CR 601.2f (D-181): "This spell costs {3} less to cast if you control a creature with power 4 or greater" is read when the cost is determined.
    if (
      a.condition !== undefined &&
      !evaluateCondition(state, a.condition, {
        controller: seat,
        source: spell.id,
        ...base,
        ...(optimistic ? { spellTargetsMayHold: true } : {}),
        ...(assumed === undefined ? {} : { spellTargetsAssumed: assumed }),
      })
    ) {
      continue;
    }
    // CR 601.2b, 601.2f (Gorex, the Tombshell): "costs {2} less to cast for each card exiled this way", read before the cards are chosen as the most that could be exiled.
    total += amountOf(
      state,
      a.static.amount,
      {
        controller: seat,
        source: spell.id,
        ...base,
        ...(exiledMay === undefined ? {} : { exiledAsCostMay: exiledMay }),
      },
      [],
    );
  }
  for (const source of costReductionSources(state)) {
    // Issue 115: a reduction of colored mana only takes no generic mana (`colorReductionFor`).
    if (source.colors !== undefined) continue;
    // CR 601.2f, 604.2 (Gran-Gran): "... as long as there are three or more Lesson cards in your graveyard", read as the cost is determined.
    if (
      source.condition !== undefined &&
      !staticConditionHolds(state, source.condition, source.object)
    ) {
      continue;
    }
    // CR 702.152a, 601.2f ("Blitz costs you pay cost {1} less"): a reduction for the blitz cost only.
    if (source.forAlternative !== undefined && source.forAlternative !== alternative) continue;
    // The filter describes a spell being cast: it is on the stack (CR 601.2a).
    const ctx: SelectContext = {
      controller: controllerOf(state, source.object),
      source: source.object.id,
      ...base,
      // CR 903.8, 601.2f (Myth Unbound): "for each time it's been cast from the command zone": the spell the reduction applies to.
      castSpellCard: spell.card,
      // D-235: "spells you cast from anywhere other than your hand": the zone the card is cast from, before it has moved.
      ...(castFrom === undefined ? {} : { castFrom }),
      // D-424: "Aura spells you cast that target enchanted creature cost {3} less": before the targets are chosen the most favourable one is assumed.
      ...(optimistic ? { spellTargetsMayHold: true } : {}),
      ...(assumed === undefined ? {} : { spellTargetsAssumed: assumed }),
    };
    if (!matchesFilter(state, spell, { ...source.spells, zone: 'stack' }, ctx)) continue;
    // CR 105.2, 607.2d: "for each of the chosen colors it is": the colors the spell has among those the permanent chose.
    const times =
      source.perChosenColor === true
        ? (source.object.chosen?.colors ?? []).filter((c) =>
            matchesFilter(state, spell, { zone: 'stack', colors: [c] }, ctx),
          ).length
        : 1;
    total += times * amountOf(state, source.amount, ctx, []);
  }
  // Issue 121: "The next instant or sorcery spell you cast this turn costs {X} less to cast" (`nextSpellModifier`).
  total += nextSpellReduction(state, seat, spell);
  // Will Kenrith (CR 601.2f): "Until your next turn, ... spells that player casts cost {2} less to cast" (`playerSpellsCostLess`).
  total += playerSpellDiscount(state, seat, spell);
  // Urianger Augurelt (CR 601.2f): "Spells you cast this way cost {2} less to cast": the permission a card in exile is cast with, or what the spell on the stack took from it.
  total +=
    spell.stack?.lessGeneric ??
    (castFrom === 'exile' ? playPermissionLess(state, seat, excluded ?? spell.id) : 0);
  return total;
}

/** The `splices` of a cost request for the spell whose stack data this is (CR 702.47a): the cards spliced onto it so far, or nothing. */
export function splicedRequest(stack: StackData | null | undefined): {
  readonly splices?: readonly CardId[];
} {
  return stack?.spliced === undefined ? {} : { splices: stack.spliced };
}

export interface CostRequest {
  readonly seat: SeatId;
  /** The spell: the stack object, or `castAs` of the card before it moves. */
  readonly spell: GameObject;
  readonly zone: CastFrom;
  readonly alternative: CastAlternative | undefined;
  readonly kicked: boolean;
  /**
   * How many times the kicker cost is paid (CR 702.33c, D-110): the count the caster chose for Multikicker. Left
   * out it is 1 for a kicked spell and 0 for one that is not, which is all plain Kicker has.
   */
  readonly kicks?: number;
  /**
   * Which kicker costs of a "Kicker [A] and/or [B]" are paid (CR 702.33b): 0 for the first, 1 for the second. Left out, what the spell on the stack says
   * (`StackData.kickers`); none for a card that is not on the stack yet.
   */
  readonly kickers?: readonly number[];
  /** How many times the replicate cost is paid (CR 702.56a, D-129): 0 when it is not, or the spell has none. */
  readonly replicas?: number;
  /**
   * The cards spliced onto the spell (CR 702.47a, 601.2f), in the order their text happens: the splice cost of each is an additional cost. Left out, what the spell on the stack says
   * (`StackData.spliced`); none for a card that is not on the stack yet (the splice question is asked with them set).
   */
  readonly splices?: readonly CardId[];
  /** The generic mana paid for counters (`payAnyManaForCounters`): left out, what the spell on the stack says (`StackData.anyManaPaid`). */
  readonly anyMana?: number;
  /** How many times the squad cost is paid (CR 702.157a): left out, what the spell on the stack says (`StackData.squads`); 0 for a card that is not on the stack yet. */
  readonly squads?: number;
  /** Whether the buyback cost is paid (CR 702.27a): left out, what the spell on the stack says (`StackData.boughtBack`); false for a card that is not on the stack yet. */
  readonly bought?: boolean;
  /** Whether the offspring cost is paid (CR 702.175a): left out, what the spell on the stack says (`StackData.offspringPaid`); false for a card that is not on the stack yet. */
  readonly offspring?: boolean;
  /** Whether the optional waterbend cost is paid (CR 118.8): left out, what the spell on the stack says (`StackData.waterbent`); false for a card that is not on the stack yet. */
  readonly waterbent?: boolean;
  /**
   * The optional life payments of `payLifeColorReduction` abilities made for the spell (CR 118.8, 601.2b, 601.2f): left out, what the spell on the stack says
   * (`StackData.lifeReductions`), and none for a card that is not on the stack yet (`canPayRequest` then also tries paying them, `rules/cast-life-reduction.ts`).
   */
  readonly lifeReductions?: readonly LifeColorReduction[];
  /**
   * How many counters the caster removes for the cost "you may remove any number of counters ... This spell costs {2} less to cast for each counter removed this way" (CR 118.8, 601.2f):
   * left out, what the spell on the stack says (`StackData.countersRemoved`), and before the question is asked the most the caster could remove when `optimistic`, else none.
   */
  readonly countersRemoved?: number;
  /**
   * How many cards the caster exiles for "you may exile any number of creature cards from your graveyard. This spell costs {2} less to cast for each card exiled this way" (CR 118.8, 601.2b, 601.2f):
   * left out, the most that could be exiled when `optimistic`, which is what makes the spell castable; the question that chooses the cards sets it to ask for no fewer than leave a cost that can be paid.
   */
  readonly exiledCount?: number;
  /** The card's own object while it is still in its zone (see `reductionFor`). */
  readonly excluded?: ObjectId;
  /** The X announced for the spell (CR 107.3a, 601.2b): 0 when it has none or none was announced yet. */
  readonly x?: number;
  /** The spell may be cast now only with a target that meets this condition of its own flash (`CastingContext.flashIf`, CR 601.3d). */
  readonly flashIf?: Condition;
  /**
   * How many modes were chosen (CR 700.2, 702.120a, D-145), for an escalate cost: left out, the modes the spell on the stack
   * has chosen (`StackData.chosenModes`); 0 for a spell that is not on the stack yet or not modal.
   */
  readonly modes?: number;
  /**
   * How many targets the spell has (CR 601.2c), for the cost "for each target beyond the first" (D-641): left out, the targets the spell on the stack has chosen
   * (`StackData.chosenTargets`); 0 for a spell that is not on the stack yet.
   */
  readonly targets?: number;
  /**
   * Which modes were chosen (their indexes, CR 700.2, 700.2h, D-433), for the costs a mode lists before its effect: left out, the modes the spell on the stack has chosen. Where
   * a caller has `modes` for the escalate cost it passes the set too.
   */
  readonly modeSet?: readonly number[];
  /**
   * Which way the caster pays the face's additional cost choice (`CardFace.additionalCostChoice`, D-181): left out, the one the spell on the stack
   * has chosen (`StackData.costOption`); with none chosen yet the cost has neither (`canPayRequest` asks about both).
   */
  readonly costOption?: number;
  /**
   * The creature a harmonize cost taps (CR 702.180a), or null for none: left out, what the spell on the stack says (`StackData.harmonizeTap`) and, while nothing is
   * chosen yet, the most any creature could take off when `optimistic`.
   */
  readonly harmonizeTap?: ObjectId | null;
  /**
   * The permanent sacrificed for an emerge cost (CR 702.119a): left out, what the spell on the stack says (`StackData.emergeSacrifice`) and, while nothing is chosen yet, the
   * most any candidate could take off when `optimistic`.
   */
  readonly emergeSacrifice?: ObjectId;
  /** The permanent sacrificed for the spell's offering (CR 702.48a): left out, what the spell on the stack says (`StackData.offeringSacrifice`). */
  readonly offeringSacrifice?: ObjectId;
  /** Whether a reduction that depends on the spell's targets is counted although none is chosen yet (D-207): the check that a spell may be cast at all. */
  readonly optimistic?: boolean;
  /**
   * The targets a spell with none chosen yet is taken to have, for the discounts and the taxes that read what it targets (CR 601.2c, 601.2f): instead of the most favourable ones an
   * `optimistic` request assumes.
   */
  readonly aimedAt?: readonly ChosenTarget[];
  /**
   * Mana of any type can be spent to cast the spell (D-351, CR 609.4b): left out, what the spell on the stack says (`StackData.anyManaType`); true for a card that is not
   * on the stack yet (the check that an effect lets it be cast).
   */
  readonly anyType?: true;
  /**
   * CR 118.9, 601.2f ("You may cast the copy by paying {3} rather than paying its mana cost"): with the `free` alternative, the mana paid in place of the mana cost. Left out, what the spell
   * on the stack says (`StackData.payInstead`).
   */
  readonly payInstead?: readonly Cost[];
}

/**
 * The replicate cost of `spell` (CR 702.56a): the one its face prints, or else the one an effect gives it as it is cast ("Each Sliver spell you cast has replicate. The
 * replicate cost is equal to its mana cost", `grantKeywordToSpells`, CR 613.1f), read from what `derive` gives the spell. Null for a spell with none.
 */
export function replicateCostFor(
  state: GameState,
  spell: GameObject,
  face: CardFace | null,
): readonly Cost[] | null {
  const printed = replicateCostOf(face);
  if (printed !== null) return printed;
  for (const a of derive(state, spell).abilities) {
    if (a.kind === 'keyword' && a.keyword.kind === 'replicate') return a.keyword.cost;
  }
  return null;
}

/**
 * The offspring cost of `spell` (CR 702.175a): the one its face prints, or else the one an effect gives it as it is cast ("Creature spells you cast gain offspring {2} as you cast them",
 * `grantKeywordToSpells`, CR 613.1f), read from what `derive` gives the spell. Null for a spell with none; one with a printed cost is asked about that one only.
 */
export function offspringCostFor(
  state: GameState,
  spell: GameObject,
  face: CardFace | null,
): readonly Cost[] | null {
  const printed = offspringCostOf(face);
  if (printed !== null) return printed;
  for (const a of derive(state, spell).abilities) {
    if (a.kind === 'keyword' && a.keyword.kind === 'offspring') return a.keyword.cost;
  }
  return null;
}

/**
 * The casualty instances of `spell` (CR 702.153a, 702.153b): the power each asks for, one number for each, printed or given to it as it is cast (`grantKeywordToSpells`, CR 613.1f),
 * read from what `derive` gives the spell. Empty for a spell with no casualty. Only a spell that is cast is asked: a copy of it is not cast (CR 707.10).
 */
export function casualtyPowersOf(state: GameState, spell: GameObject): readonly number[] {
  if (spell.copyOf !== undefined) return [];
  const powers: number[] = [];
  for (const a of derive(state, spell).abilities) {
    if (a.kind === 'keyword' && a.keyword.kind === 'casualty') powers.push(a.keyword.count);
  }
  return powers;
}

/**
 * The conspire instances of `spell` (CR 702.78a, 702.78b): how many it has, printed or given to it as it is cast (`grantKeywordToSpells`, CR 613.1f), read from what `derive` gives the
 * spell; each is paid separately. 0 for a spell with no conspire. Only a spell that is cast is asked: a copy of it is not cast (CR 707.10).
 */
export function conspireInstancesOf(state: GameState, spell: GameObject): number {
  if (spell.copyOf !== undefined) return 0;
  return derive(state, spell).abilities.filter(
    (a) => a.kind === 'keyword' && a.keyword.kind === 'conspire',
  ).length;
}

/** The ways the caster could pay the additional cost choice of the face: all of them, or `undefined` once for a face with no choice (D-181). */
function costOptionsOf(face: CardFace | null): readonly (number | undefined)[] {
  return face?.additionalCostChoice === undefined
    ? [undefined]
    : face.additionalCostChoice.map((_, way) => way);
}

/** What a request takes from the cast in progress: the zone the card came from, and the target its own flash needs (CR 601.3d). */
export const castOrigin = (casting: CastingContext): Pick<CostRequest, 'zone' | 'flashIf'> => ({
  zone: casting.fromZone as CastFrom,
  ...(casting.flashIf === undefined ? {} : { flashIf: casting.flashIf }),
});

/**
 * Whether `seat` can pay what `request` asks for `spell` (CR 118.3, 601.2h) in some way: with an additional cost choice not made yet
 * (D-181) it is enough that one of the two ways can be paid. Where the choice is made, `canPaySpellCost` of `spellCost` says for that way.
 */
export function canPayRequest(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  request: CostRequest,
): boolean {
  const chosen = request.costOption ?? spell.stack?.costOption;
  const face = faceOfSpell(state, spell);
  const options = chosen === undefined ? costOptionsOf(face) : [chosen];
  // The Defiler cycle (CR 118.8b, 601.2b): before the caster announces them, the optional life payments the permanents offer may be made or not; paying the first ones of them is
  // tried too (each takes colored mana off and costs life, CR 119.4), so a spell that only the reductions make affordable may be cast.
  const lifeVariants: readonly (readonly LifeColorReduction[] | undefined)[] = (() => {
    if (request.lifeReductions !== undefined || spell.stack?.lifeReductions !== undefined) {
      return [undefined];
    }
    const offers = lifeReductionOffers(state, spell, request.excluded, request.zone);
    return [undefined, ...offers.map((_, i) => offers.slice(0, i + 1))];
  })();
  const payable = (more: Pick<CostRequest, 'aimedAt' | 'modes' | 'modeSet'> = {}): boolean =>
    lifeVariants.some((lifeReductions) =>
      options.some((option) =>
        canPaySpellCost(
          state,
          seat,
          spell,
          spellCost(state, {
            ...request,
            optimistic: true,
            ...more,
            ...(option === undefined ? {} : { costOption: option }),
            ...(lifeReductions === undefined ? {} : { lifeReductions }),
          }),
        ),
      ),
    );
  if (!payable()) return false;
  if ((spell.stack?.chosenTargets.length ?? 0) > 0) return true;
  // CR 601.2c, 601.2f, 601.2h: when a discount or a tax reads the targets, some legal choice of modes and targets has to leave a cost the player can pay ("costs {2} less to cast if
  // it targets a Dinosaur you control" with no Dinosaur there gives nothing).
  const { flashIf } = request;
  const adjusters = [
    ...spellAdjusters(state, seat, spell, face, request.excluded, request.zone),
    ...(flashIf === undefined ? [] : [flashAdjuster(state, seat, spell, flashIf)]),
  ];
  if (adjusters.length === 0) return true;
  return castSlots(state, seat, spell, face, request).some(({ modes, slots }) => {
    const announced = modes === null ? {} : { modes: modes.length, modeSet: modes };
    return someTargetsPayable(
      slots,
      adjusters,
      (aimedAt) =>
        flashAllowed(state, seat, spell, flashIf, aimedAt) && payable({ aimedAt, ...announced }),
    );
  });
}

/** CR 601.2f: the total cost of the spell, from the state as it is now. */
export function spellCost(state: GameState, request: CostRequest): SpellCost {
  const { seat, zone, alternative } = request;
  // CR 702.37c, 708.4: a card cast face down is turned face down before it is cast, so every effect that reads the spell (a cost reduction, a restriction) sees the 2/2 creature
  // with no mana cost it is; the card behind it still names the costs (`faceOfSpell` reads the card, not the characteristics).
  const requestDownBy = faceDownByAlternative(alternative);
  const spell =
    requestDownBy !== null && !isFaceDown(request.spell)
      ? { ...request.spell, ...faceDownSpellFields(requestDownBy, 1) }
      : request.spell;
  const face = faceOfSpell(state, spell);
  // CR 702.34a: the printed flashback cost, or (the card was given flashback with the cost equal to its mana cost) its mana cost.
  const flashback =
    alternative === 'flashback'
      ? (flashbackCostOf(face) ?? namedFlashbackCost(state, spell) ?? manaCostAsFlashbackCost(face))
      : null;
  // D-121: a named alternative cost (overload, ...) is paid instead of the mana cost.
  // CR 702.138a: an escape cost the card has, or the one an effect gave it (`rules/escape-grant.ts`).
  const escapeCost = alternative === 'escape' ? escapeOf(state, spell, face) : null;
  // CR 702.94a: the miracle a permanent gave the card (`grantKeywordFromManaCost`): noted on the card as it was revealed, and kept on the spell.
  const miracleGrant =
    alternative === 'miracle' && namedAlternativeCostOf(face, 'miracle') === null
      ? (spell.stack?.miracleGrant ?? spell.miracleGrant ?? null)
      : null;
  // CR 702.146a (Disturb): the cost is on the front face; the spell cast is the back face.
  const costFace =
    alternative === 'disturb' && spell.card !== null
      ? (definitionOf(state, printedCard(spell) ?? spell.card).faces[0] ?? null)
      : face;
  const named =
    alternative === 'escape'
      ? (escapeCost?.cost ?? null)
      : miracleGrant !== null
        ? // The mana cost as printed: its {X} is announced before the generic mana is reduced (below).
          grantedMiracleCost(face, 0, reduceGeneric, undefined, miracleGrant.cost)
        : isNamedAlternative(alternative)
          ? ((alternative === 'madness'
              ? madnessCostOfFace(face)
              : alternative === 'foretell'
                ? // CR 702.143a, 702.143d: the foretell cost the card lists or an effect gave it as it became foretold.
                  foretellCostFor(costFace, spell)
                : namedAlternativeCostOf(costFace, alternative)) ??
            // CR 702.74a, 118.9: the evoke cost a static ability gave the spell as it was cast (rules/alt-cost-grant.ts).
            (alternative === 'evoke'
              ? (grantedEvokeOf(state, seat, spell, zone)?.cost ?? null)
              : // CR 702.152a, 118.9: the blitz cost a static ability gave the spell, equal to its mana cost.
                alternative === 'blitz'
                ? (grantedBlitzOf(state, seat, spell, zone)?.cost ?? null)
                : null))
          : null;
  // CR 702.33a, 107.3a ("Kicker {X}"): a kicked spell announces the X of its kicker cost too.
  const perX = spellXCost(
    face,
    xAlternativeOf(spell, alternative),
    (request.kicks ?? (request.kicked ? 1 : 0)) > 0,
    // A printed escape cost has no X to announce; one something gave the card may be the mana cost.
    alternativeOf(face, 'escape') === null ? (escapeCost?.cost ?? null) : null,
    miracleGrant?.cost !== undefined,
    alternative === 'flashback' && namedFlashbackCost(state, spell) !== null,
  );
  const x = hasX(perX) ? (request.x ?? 0) : 0;
  // CR 118.9 (D-656): "You may cast this card from your graveyard by paying {2}{W} rather than paying its mana cost": the alternative cost of the card's own ability.
  const fromGraveyard =
    zone === 'graveyard' && alternative === undefined ? graveyardCostOf(face) : null;
  const payInstead =
    alternative === 'free' ? (request.payInstead ?? spell.stack?.payInstead) : undefined;
  const symbols: string[] =
    alternative === 'free' || alternative === 'lifeForMana' || alternative === 'energyGrant'
      ? // CR 118.9: a free cast pays nothing for the mana cost, or the mana the effect names rather than it.
        payInstead === undefined
        ? []
        : manaSymbolsOf(payInstead)
      : alternative === 'airbend'
        ? // CR 701.65a, 107.3b: {2} rather than the mana cost, with X 0.
          ['2']
        : alternative === 'manaGrant'
          ? // CR 118.9, 107.3b (Fist of Suns): the mana the permanent names, with no {X}.
            [...(grantedManaOf(state, seat, spell, zone) ?? [])]
          : flashback !== null
            ? // CR 107.3a: a cost equal to the mana cost has the X of it; a printed flashback cost is paid with its own {X}, if it has one (Devil's Play), as announced.
              withX(manaSymbolsOf(flashback), x)
            : requestDownBy !== null && named !== null
              ? // CR 702.37a, 702.37c, 702.168a: a card cast face down pays {3} rather than its mana cost; the morph or disguise cost on the card is what turns it face up.
                ['3']
              : named !== null
                ? // D-274: the X of a miracle cost is the announced one (every other named alternative has none).
                  // CR 118.7a, 107.3a: a miracle cost "equal to its mana cost reduced by {4}" takes the generic mana off the cost with its X announced.
                  miracleGrant !== null
                  ? miracleGrant.cost !== undefined
                    ? // CR 118.9, 202.1: a miracle cost of its own is paid as it is; {0} is nothing to pay (as a free cast's), not a symbol to spend mana on.
                      manaSymbolsOf(named).filter((s) => s !== '0')
                    : reduceGeneric(withX(manaSymbolsOf(named), x), miracleGrant.reduce)
                  : withX(manaSymbolsOf(named), x)
                : fromGraveyard !== null
                  ? manaSymbolsOf(fromGraveyard)
                  : withX(face?.manaCost ?? [], x);
  // CR 118.6, 118.6a: the cost is the mana cost (no alternative cost was applied) and the card has none: an unpayable cost, which no increase or additional cost makes payable.
  const unpayable =
    face !== null &&
    face.manaCost === null &&
    alternative !== 'free' &&
    alternative !== 'airbend' &&
    alternative !== 'lifeForMana' &&
    alternative !== 'energyGrant' &&
    alternative !== 'manaGrant' &&
    flashback === null &&
    named === null &&
    fromGraveyard === null;
  let tax = 0;
  let taxLife = 0;
  if (zone === 'command' && spell.card !== null) {
    const casts = state.commanderCasts[spell.card] ?? 0;
    const replacement = face?.commanderTaxLife;
    if (replacement === undefined) {
      tax = 2 * casts;
      for (let i = 0; i < casts; i += 1) symbols.push('2');
    } else {
      taxLife = replacement * casts;
    }
  }
  const kicks = request.kicks ?? (request.kicked ? 1 : 0);
  const kicker = kicks > 0 ? kickerLikeCostOf(face) : null;
  // CR 702.33c: a multikicker cost is paid once for each time the spell is kicked.
  // CR 107.3a: the {X} of a kicker cost is the X announced (`withX`).
  if (kicker !== null) {
    for (let i = 0; i < kicks; i += 1) symbols.push(...withX(manaSymbolsOf(kicker), x));
  }
  // CR 702.33b, 601.2f: each kicker cost of a "Kicker [A] and/or [B]" the caster chose to pay is added (mana only, no X).
  const andOr = kickerAndOrCostsOf(face);
  if (andOr !== null) {
    for (const i of request.kickers ?? spell.stack?.kickers ?? []) {
      symbols.push(...manaSymbolsOf(andOr[i] ?? []));
    }
  }
  // CR 702.56a: a replicate cost is an additional cost, paid once for each time the caster chose (mana only).
  const replicate = (request.replicas ?? 0) > 0 ? replicateCostFor(state, spell, face) : null;
  if (replicate !== null) {
    for (let i = 0; i < (request.replicas ?? 0); i += 1) symbols.push(...manaSymbolsOf(replicate));
  }
  // CR 702.47a, 601.2f: the splice cost of each card spliced onto the spell is an additional cost (mana only).
  for (const card of request.splices ?? spell.stack?.spliced ?? []) {
    symbols.push(...manaSymbolsOf(spliceCostOf(definitionOf(state, card).faces[0] ?? null) ?? []));
  }
  // Chorus of the Conclave (CR 118.8, 601.2f): the mana paid for counters is an additional cost of generic mana.
  const anyMana = request.anyMana ?? spell.stack?.anyManaPaid ?? 0;
  if (anyMana > 0) symbols.push(String(anyMana));
  // CR 702.157a: a squad cost is an additional cost, paid once for each time the caster chose (mana only).
  const squad = squadCostOf(face);
  const squads = request.squads ?? spell.stack?.squads ?? 0;
  if (squad !== null) {
    for (let i = 0; i < squads; i += 1) symbols.push(...manaSymbolsOf(squad));
  }
  // CR 702.27a: the buyback cost is an additional cost, paid once when the caster chose to (its mana here; a sacrifice in it is read with the other sacrifices below).
  const buyback = (request.bought ?? spell.stack?.boughtBack === true) ? buybackCostOf(face) : null;
  if (buyback !== null) symbols.push(...manaSymbolsOf(buyback));
  // CR 702.175a: the offspring cost is an additional cost, paid once when the caster chose to (mana only).
  const offspring =
    (request.offspring ?? spell.stack?.offspringPaid === true)
      ? offspringCostFor(state, spell, face)
      : null;
  if (offspring !== null) symbols.push(...manaSymbolsOf(offspring));
  // CR 118.8: the optional waterbend cost is paid once when the caster chose to: its generic mana joins the total cost (the taps that pay for it are asked with the other payment options).
  const waterbend =
    (request.waterbent ?? spell.stack?.waterbent === true) ? waterbendAmountOf(face) : null;
  if (waterbend !== null) symbols.push(String(waterbend));
  // CR 118.8, 601.2f: "This spell costs {2} less to cast for each counter removed this way": a reduction of the generic mana of the total cost, which never takes the colored mana off.
  const counterCost = removeCountersReductionOf(face);
  const countersOff =
    counterCost === null
      ? 0
      : counterCost.reduction *
        (request.countersRemoved ??
          spell.stack?.countersRemoved ??
          (request.optimistic === true
            ? removableCounters(state, seat, request.excluded ?? spell.id, counterCost)
            : 0));
  // CR 702.120a (D-145): an escalate cost is paid for each mode chosen beyond the first, as an additional cost.
  const escalate = escalateCostOf(face);
  const modes = request.modes ?? spell.stack?.chosenModes.length ?? 0;
  if (escalate !== null) {
    for (let i = 1; i < modes; i += 1) symbols.push(...manaSymbolsOf(escalate));
  }
  // CR 702.42a (Entwine): choosing all the modes of the spell is paid with an additional cost.
  const entwine = entwineCostOf(face);
  const allModes = face?.spell?.modes?.length ?? 0;
  if (entwine !== null && allModes >= 2 && modes === allModes)
    symbols.push(...manaSymbolsOf(entwine));
  // CR 601.2f (D-641): "costs {2}{R} more to cast for each target beyond the first": an increase of the total cost, counted from the targets chosen at CR 601.2c.
  const perTarget = costPerExtraTargetOf(face);
  if (perTarget !== null) {
    const targets = request.targets ?? spell.stack?.chosenTargets.length ?? 0;
    for (let i = 1; i < targets; i += 1) symbols.push(...manaSymbolsOf(perTarget));
  }
  // CR 601.2f (D-149): "Spells your opponents cast that target this creature cost {2} more to cast": an increase of the total cost, from the targets chosen at CR 601.2c (before any reduction).
  const taxed = costIncreaseFor(
    state,
    spell,
    {
      ...(request.excluded === undefined ? {} : { excluded: request.excluded }),
      ...{ castFrom: zone },
      ...(request.aimedAt === undefined ? {} : { spellTargetsAssumed: request.aimedAt }),
    },
    seat,
  );
  for (let i = 0; i < taxed.mana; i += 1) symbols.push('1');
  // CR 601.2f, 118.8 (Rout): "You may cast this spell as though it had flash if you pay {2} more to cast it": the mana of the spell's own flash permission, an increase of the total cost
  // that is there exactly when the permission is what lets the spell be cast now (recorded on the spell once it is cast).
  const flashMana =
    spell.stack === undefined || spell.stack === null
      ? instantSpeedManaOf(state, seat, spell)
      : (spell.stack.instantSpeedMana ?? null);
  if (flashMana !== null) symbols.push(...manaSymbolsOf(flashMana));
  // CR 700.2h, 702.183a (D-433): a mode with a cost before its effect is an additional cost if the mode is chosen; all the costs of the modes chosen are paid.
  symbols.push(
    ...manaSymbolsOf(modeCostsOf(face, request.modeSet ?? spell.stack?.chosenModes ?? [])),
  );
  // CR 118.8, 601.2b (D-181): one of the two ways of the additional cost choice, the one the caster announced.
  const option = request.costOption ?? spell.stack?.costOption;
  // CR 601.2b, 118.8: "You may cast spells from the top of your library by sacrificing a nonland permanent in addition to paying their other costs."
  const librarySacrifice = zone === 'library' ? libraryCastSacrificeOf(state, seat, spell) : null;
  // CR 601.2b, 118.8 (Exploration Broodship): "cast a permanent spell from your graveyard by sacrificing a land in addition to paying its other costs": once cast, the spell remembers the
  // permission it was cast with; before that the card is read as it is in the graveyard.
  const graveyardSacrifice =
    zone !== 'graveyard' || alternative !== undefined
      ? null
      : (spell.stack?.graveyardPlay?.sacrifice ??
        (() => {
          const card = state.objects[request.spell.id];
          return card === undefined
            ? null
            : (graveyardPlayPermission(state, seat, card, false)?.sacrifice ?? null);
        })());
  // Dawnhand Dissident (CR 601.2b, 118.8): the counters the linked-exile permission the card is cast with asks for. Once cast, the spell remembers them, and that they are paid; before that the
  // card is read as it is in exile.
  // Quilled Greatwurm: the card's own graveyard ability asks for counters the same way.
  const linkedCounters =
    (zone !== 'exile' && zone !== 'graveyard') || alternative !== undefined
      ? null
      : spell.stack !== null && spell.stack !== undefined
        ? spell.stack.linkedExileCountersPaid === true
          ? null
          : (spell.stack.linkedExileRemoveCounters ?? null)
        : (() => {
            const card = state.objects[spell.id];
            if (card?.zone === 'graveyard') return graveyardCountersOf(face);
            return card?.zone === 'exile' ? linkedExileCounterCost(state, seat, card) : null;
          })();
  const additional: readonly Cost[] = [
    ...(face?.additionalCosts ?? []),
    ...(option === undefined ? [] : (face?.additionalCostChoice?.[option] ?? [])),
    ...(librarySacrifice === null ? [] : [{ kind: 'sacrifice' as const, what: librarySacrifice }]),
    ...(graveyardSacrifice === null
      ? []
      : [{ kind: 'sacrifice' as const, what: graveyardSacrifice }]),
  ];
  symbols.push(...manaSymbolsOf(additional));
  let sacrifice: ObjectFilter | null = null;
  let sacrificeAny: ObjectFilter | null = null;
  let bargain = false;
  // CR 702.153a (Casualty): optional, so it is no requirement for casting the spell; asked as the cost is paid.
  const casualty = casualtyPowersOf(state, spell);
  // CR 702.78a (Conspire): optional too; the number of instances is fixed as the cost is determined (CR 601.2b, 601.2f).
  const conspire = conspireInstancesOf(state, spell);
  let sacrificeCount = 1;
  let discard = 0;
  // CR 118.8, 701.9: "discard a land card" as an additional cost: the cards that may be discarded are those the filter matches.
  let additionalDiscardFilter: ObjectFilter | undefined;
  let behold: ObjectFilter | null = null;
  let beholdHandOnly = false;
  let beholdOptional = false;
  let exileFromHand: ObjectFilter | null = null;
  let blight = 0;
  let collectEvidence = 0;
  let exileGraveyard: GraveyardExile | undefined;
  let exileAnyGraveyard: { readonly filter: ObjectFilter; readonly linked?: true } | undefined;
  // CR 118.3, 118.8 (New Blood): "As an additional cost to cast this spell, tap an untapped Vampire you control": the permanents tapped, chosen once the mana is paid like a tap alternative cost's.
  let additionalTap: TapRequirement | null = null;
  for (const c of additional) {
    if (c.kind === 'sacrifice' && !('kind' in c.what)) {
      // D-491: "you may sacrifice one or more creatures" is no requirement for casting the spell: it is asked as the cost is paid.
      if (c.anyNumber === true) sacrificeAny = c.what;
      else if (c.bargain === true) {
        // CR 702.166a: optional too, and asked the same way, for one permanent.
        sacrificeAny = c.what;
        bargain = true;
      } else {
        sacrificeCount = c.countX === true ? x : (c.count ?? 1);
        if (sacrificeCount > 0) sacrifice = c.what;
      }
    } else if (c.kind === 'discard') {
      discard += c.count;
      if (c.filter !== undefined) additionalDiscardFilter = c.filter;
    } else if (c.kind === 'behold') {
      behold = c.filter;
      beholdHandOnly = c.handOnly === true;
      beholdOptional = c.optional === true;
    } else if (c.kind === 'exileFromHand') exileFromHand = c.filter;
    else if (c.kind === 'exileAnyFromGraveyard') {
      exileAnyGraveyard = {
        filter: c.filter,
        ...(c.linked === true ? { linked: true as const } : {}),
      };
    } else if (c.kind === 'exileFromGraveyard' && c.countX !== true) {
      // "Exile X cards from your graveyard" (CR 107.3a) is counted with the other X cards below (`perX.exile`).
      exileGraveyard = {
        filter: c.filter,
        count: c.count,
        ...(c.optional === true ? { optional: true as const } : {}),
        ...(c.linked === true ? { linked: true as const } : {}),
      };
    }
    // CR 118.8, 701.68a: "you may blight 1" is no requirement for casting the spell: it is asked as the cost is paid.
    else if (c.kind === 'blight') blight = c.count;
    // CR 118.8, 701.59a: "you may collect evidence 8" is no requirement for casting the spell: it is asked as the cost is paid.
    else if (c.kind === 'collectEvidence') collectEvidence = c.amount;
    else if (c.kind === 'tapPermanents') additionalTap = { filter: c.filter, count: c.count };
  }
  // The Defiler cycle (CR 118.8, 601.2b): the optional life payments announced for the spell.
  const paidForReductions = request.lifeReductions ?? spell.stack?.lifeReductions ?? [];
  // CR 702.34a, 118.9: the life of a flashback cost ("Flashback—{1}{U}, Pay 3 life.") is part of the alternative cost.
  const life =
    taxLife +
    // CR 601.2f, 119.4 (Terror of the Peaks): "cost an additional 3 life to cast", the life a permanent's tax adds for the targets chosen.
    taxed.life +
    lifeOf(additional) +
    (kicker === null ? 0 : lifeOf(kicker) * kicks) +
    (flashback === null ? 0 : lifeOf(flashback)) +
    // CR 118.9, 202.3e: "pay life equal to that spell's mana value" rather than the mana cost: an {X} counts as the X announced.
    (alternative === 'lifeForMana' ? manaValue(withX(face?.manaCost ?? [], x)) : 0) +
    // CR 118.9, 118.4 (Snuff Out): "You may pay 4 life rather than pay this spell's mana cost": the life of the alternative cost.
    (alternative === 'payLife' ? (alternativeOf(face, 'payLife')?.life ?? 0) : 0) +
    // CR 702.35a, 118.9 ("Madness—{2}{B}, Pay 8 life."): the life of a madness cost is part of the alternative cost.
    (alternative === 'madness' ? lifeOf(madnessCostOfFace(face) ?? []) : 0) +
    // CR 118.9, 119.4 (Bismuth Mindrender: "by paying life equal to the spell's mana value rather than paying its mana cost"): the life of a free cast's alternative cost.
    lifeOf(payInstead ?? []) +
    perX.life * x +
    // The Defiler cycle (CR 118.8, 119.4): the life of each optional additional cost the caster chose to pay.
    paidForReductions.reduce((sum, paid) => sum + paid.life, 0);
  // CR 702.157a, 601.2f-h (Squad—{1}, Discard a card. / Squad—Exile four cards from your graveyard.): each time the squad cost is paid, its discard and its exile are paid again.
  if (squad !== null) {
    for (const c of squad) {
      if (c.kind === 'discard') discard += c.count * squads;
      else if (c.kind === 'exileFromGraveyard' && squads > 0) {
        exileGraveyard = { filter: c.filter, count: c.count * squads };
      }
    }
  }
  // D-386 (CR 107.3a, 601.2f): "discard X cards" is X cards of the hand in the total cost.
  discard += (perX.discard ?? 0) * x;
  // CR 118.9, 601.2b (The Infamous Cruelclaw: "You may cast that card by discarding a card rather than paying its mana cost"): the cards of the hand a free cast's alternative cost discards.
  for (const c of payInstead ?? []) if (c.kind === 'discard') discard += c.count;
  // CR 702.81a, 601.2b, 601.2f-h (D-666): "You may cast this card from your graveyard by discarding a land card as an additional cost to cast it": one land card of the hand.
  if (alternative === 'retrace' || alternative === 'jumpStart') discard += 1;
  // CR 601.2b, 118.8 (Dragon Man): "You may cast this card from your graveyard by discarding a card in addition to paying its other costs": the discard of the card's own ability.
  if (zone === 'graveyard' && alternative === undefined) discard += graveyardDiscardOf(face);
  // CR 601.2b, 118.8 (Helbrute): "... by exiling another creature card from your graveyard in addition to paying its other costs": one creature card besides the spell itself.
  if (zone === 'graveyard' && alternative === undefined && graveyardExilesCreatureOf(face)) {
    exileGraveyard = { filter: { types: ['creature'] }, count: 1 };
  }
  // CR 702.34a, 118.9 (Twinned Vision, "Flashback—{1}{U/R}{U/R}, Discard a card."): the cards of the hand a flashback cost discards are part of the alternative cost.
  if (alternative === 'flashback') {
    for (const c of flashbackCostOf(face) ?? []) if (c.kind === 'discard') discard += c.count;
  }
  // CR 702.152a, 118.9 ("Blitz—{2}{R}{R}, Discard a card."): the cards of the hand a blitz cost discards are part of the alternative cost.
  if (alternative === 'blitz') discard += alternativeOf(face, 'blitz')?.discard ?? 0;
  // Issue 115 (Morophon, the Boundless; CR 601.2f, 118.7e, 118.7f): the reductions of colored mana only, applied with the generic ones (the order does not matter: they touch different symbols).
  // D-424: before the targets are chosen the most favourable one is assumed, unless the request names those to look at.
  const assumesBestTarget = request.optimistic === true && request.aimedAt === undefined;
  const colorsOff = [
    ...colorReductionFor(
      state,
      spell,
      request.excluded,
      assumesBestTarget,
      request.zone,
      request.aimedAt,
    ),
    // The Defiler cycle (CR 601.2f, 118.7f): "Those spells cost {U} less to cast if you paid life this way", colored mana only, for each payment made.
    ...paidForReductions.flatMap((paid) => paid.colors),
  ];
  // CR 702.48a, 702.48c (Offering): the sacrificed permanent's mana cost comes off the total cost, colored mana from colored mana of its type and the rest from generic mana.
  const offered = request.offeringSacrifice ?? spell.stack?.offeringSacrifice;
  const offeringFilter = offered === undefined ? null : offeringOf(face);
  const offerSymbols =
    offeringFilter === null ? symbols : reduceByManaCost(symbols, offeringCostOf(state, offered));
  if (offeringFilter !== null && sacrifice === null) {
    sacrifice = offeringFilter;
    sacrificeCount = 1;
  }
  const reduced = reduceGeneric(
    colorsOff.length === 0 ? offerSymbols : reduceColored(offerSymbols, colorsOff),
    reductionFor(
      state,
      seat,
      spell,
      face,
      request.excluded,
      assumesBestTarget,
      request.zone,
      alternative,
      exileAnyGraveyard !== undefined && spell.stack?.exiledAsCost === undefined
        ? (request.exiledCount ??
            (request.optimistic === true
              ? exilableFor(state, seat, request.excluded ?? spell.id, exileAnyGraveyard.filter)
                  .length
              : undefined))
        : undefined,
      request.aimedAt,
    ) +
      countersOff +
      // CR 702.180a (Harmonize): the tapped creature's power in generic mana off the total cost.
      (alternative === 'harmonize'
        ? harmonizeReduction(
            state,
            seat,
            request.harmonizeTap === undefined ? spell.stack?.harmonizeTap : request.harmonizeTap,
            request.optimistic === true,
          )
        : 0) +
      // CR 702.119a (Emerge): the sacrificed permanent's mana value in generic mana off the total cost.
      (alternative === 'sacrificePermanents'
        ? emergeReduction(
            state,
            seat,
            request.excluded ?? spell.id,
            face,
            request.emergeSacrifice ?? spell.stack?.emergeSacrifice,
            request.optimistic === true,
          )
        : 0),
  );
  // CR 702.138a: an escape cost also exiles that many other cards from the caster's graveyard.
  // Issue 102 (Kotis, CR 601.2f): a spell cast from the graveyard by a permission that says "by exiling three other cards from your graveyard" exiles them too.
  const permissionExile =
    alternative !== undefined || zone !== 'graveyard'
      ? 0
      : // Once cast, the spell remembers the permission it was cast with; before that the card is read as it is in the graveyard.
        (spell.stack?.graveyardPlay?.exileOthers ??
        (() => {
          const card = state.objects[request.spell.id];
          return card === undefined
            ? 0
            : (graveyardPlayPermission(state, seat, card, false)?.exileOthers ?? 0);
        })());
  // CR 702.34a, 107.3a, 601.2b: "Flashback—..., Exile X cards from your graveyard" exiles the X announced, besides what an escape cost or a permission asks.
  const exile =
    (alternative === 'escape' ? (escapeCost?.exile ?? 0) : permissionExile) + (perX.exile ?? 0) * x;
  // CR 702.33a, 118.3, 701.26a: "Kicker—Tap an untapped Vampire you control." taps them as an additional cost, chosen once the mana is paid.
  const kickerTap = kicker?.find((c) => c.kind === 'tapPermanents') ?? null;
  if (kickerTap?.kind === 'tapPermanents') {
    additionalTap = { filter: kickerTap.filter, count: kickerTap.count };
  }
  // D-149: a `tapPermanents` alternative cost also taps that many untapped permanents the caster controls.
  const tapAlt = alternative === 'tapPermanents' ? alternativeOf(face, 'tapPermanents') : null;
  // CR 702.120a, 118.3 (Collective Effort): "Escalate—Tap an untapped creature you control." taps that many permanents once for each mode chosen beyond the first.
  const escalateTap = escalate?.find((c) => c.kind === 'tapPermanents');
  const escalatedModes = escalateTap === undefined ? 0 : Math.max(0, modes - 1);
  // CR 702.56a (Psionic Ritual, "Replicate—Tap an untapped Horror you control"): a replicate cost that taps permanents is paid once for each time the caster chose, so that many are tapped;
  // `validateCard` refuses a face that also has a `tapPermanents` alternative cost.
  const replicaTap = replicate?.find((c) => c.kind === 'tapPermanents');
  // CR 702.34a, 118.9, 118.3 (Battle Screech, "Flashback—Tap three untapped white creatures you control."): the permanents a flashback cost taps, chosen once the mana is paid.
  const flashbackTapCost =
    alternative === 'flashback'
      ? (flashbackCostOf(face)?.find((c) => c.kind === 'tapPermanents') ?? null)
      : null;
  const tap =
    tapAlt !== null
      ? { filter: tapAlt.filter, count: tapAlt.count }
      : additionalTap !== null
        ? additionalTap
        : flashbackTapCost?.kind === 'tapPermanents'
          ? { filter: flashbackTapCost.filter, count: flashbackTapCost.count }
          : escalateTap?.kind === 'tapPermanents' && escalatedModes > 0
            ? { filter: escalateTap.filter, count: escalateTap.count * escalatedModes }
            : replicaTap?.kind === 'tapPermanents'
              ? { filter: replicaTap.filter, count: replicaTap.count * (request.replicas ?? 0) }
              : // CR 601.2h, 118.8 (Tegwyll's Scouring): the permanents the spell's own flash permission has the caster tap, recorded on the spell as it was cast.
                (spell.stack?.instantSpeedTap ?? null);
  // Issue 159: a `sacrificeFromGraveyard` alternative cost also sacrifices that many permanents the caster controls (chosen like an additional cost's sacrifice).
  const sacAlt =
    alternative === 'sacrificeFromGraveyard'
      ? alternativeOf(face, 'sacrificeFromGraveyard')
      : alternative === 'sacrificePermanents'
        ? alternativeOf(face, 'sacrificePermanents')
        : null;
  if (sacAlt !== null) {
    sacrifice = sacAlt.filter;
    sacrificeCount = sacAlt.count;
  }
  // CR 702.74a, 118.9: an evoke cost that exiles a card of the hand ("Evoke—Exile a red card from your hand"): one such card, chosen before X and the targets like the optional exile.
  // CR 118.9, 118.3 (Force of Will, Force of Negation): the same for a `payLife` or `payMana` cost that exiles a card of the hand.
  const evokeExile =
    alternative === 'evoke' || alternative === 'payLife' || alternative === 'payMana'
      ? altExileOf(face, alternative)
      : undefined;
  if (evokeExile !== undefined) exileFromHand = evokeExile;
  const exileFromHandCount =
    evokeExile === undefined
      ? 1
      : altExileCountOf(face, alternative as 'evoke' | 'payLife' | 'payMana');
  // CR 118.9 (Invigorate): the alternative cost has an opponent gain life.
  const manaAlternative =
    alternative === 'payMana'
      ? face?.alternativeCosts?.find((a) => a.kind === 'payMana')
      : undefined;
  const opponentGainsLife =
    manaAlternative !== undefined && 'opponentGainsLife' in manaAlternative
      ? manaAlternative.opponentGainsLife
      : undefined;
  // CR 702.34a, 118.9, 601.2h, 701.21a: "Flashback—Sacrifice three creatures" also sacrifices that many permanents the caster controls, chosen after the targets like an additional cost's sacrifice.
  const flashbackSacrifice =
    alternative === 'flashback'
      ? (flashbackCostOf(face)?.find((c) => c.kind === 'sacrifice') ?? null)
      : null;
  if (flashbackSacrifice?.kind === 'sacrifice' && !('kind' in flashbackSacrifice.what)) {
    sacrifice = flashbackSacrifice.what;
    sacrificeCount = flashbackSacrifice.count ?? 1;
  }
  // CR 702.196 (Beam me up, Final Frontier): "returning a creature you control to its owner's hand", a cost of the flashback casting.
  const flashbackReturn =
    alternative === 'flashback'
      ? (flashbackCostOf(face)?.find((c) => c.kind === 'returnToHand') ?? null)
      : null;
  // CR 702.138a, 118.3 (Lunar Hatchling): a printed escape cost may also exile a permanent the caster controls.
  const escapeExiled =
    alternative === 'escape' ? alternativeOf(face, 'escape')?.exilePermanent : undefined;
  const returnToHand =
    escapeExiled ??
    (flashbackReturn?.kind === 'returnToHand' && !('kind' in flashbackReturn.what)
      ? flashbackReturn.what
      : undefined);
  // CR 702.33a, 118.8, 601.2h, 701.21a: "Kicker—Sacrifice a creature." is an additional cost paid when the spell is kicked: the permanent is chosen after the mana is paid, as an
  // additional cost's sacrifice is (`validateCard` refuses a card with another sacrifice in the same cast).
  const kickerSacrifice = kicker?.find((c) => c.kind === 'sacrifice') ?? null;
  if (kickerSacrifice?.kind === 'sacrifice' && !('kind' in kickerSacrifice.what)) {
    sacrifice = kickerSacrifice.what;
    sacrificeCount = 1;
  }
  // CR 702.27a, 118.8, 601.2h, 701.21a: "Buyback—Sacrifice a land." is paid when the spell is bought back, as an additional cost's sacrifice is.
  const buybackSacrifice = buyback?.find((c) => c.kind === 'sacrifice') ?? null;
  if (buybackSacrifice?.kind === 'sacrifice' && !('kind' in buybackSacrifice.what)) {
    sacrifice = buybackSacrifice.what;
    sacrificeCount = 1;
  }
  // Hostage Taker (CR 609.4b): the card still in exile is read as the permission that lets it be cast says.
  const anyType =
    request.anyType === true ||
    spell.stack?.anyManaType === true ||
    (request.excluded !== undefined &&
      zone === 'exile' &&
      playPermissionAnyType(state, seat, request.excluded));
  // Issue 144 (CR 609.4b): the card still in exile is read as the permission that lets it be cast says; once on the stack, the spell says it.
  const anyColor =
    spell.stack?.anyManaColor === true ||
    (request.excluded !== undefined &&
      zone === 'exile' &&
      playPermissionAnyColor(state, seat, request.excluded)) ||
    // Whispersteel Dagger (CR 609.4b): the card still in a graveyard is read as the permission that lets it be cast says.
    (request.excluded !== undefined &&
      zone === 'graveyard' &&
      graveyardPermissionAnyColor(state, seat, request.excluded));
  return {
    symbols: reduced,
    tax,
    taxLife,
    life,
    ...(opponentGainsLife === undefined ? {} : { opponentGainsLife }),
    energy:
      (alternative === 'energyGrant' ? (grantedEnergyOf(state, seat, spell, zone) ?? 0) : 0) +
      // CR 118.9, 107.14 (Amped Raptor: "by paying an amount of {E} equal to its mana value rather than paying its mana cost"): the energy of a free cast's alternative cost.
      energyOf(payInstead ?? []),
    sacrifice,
    ...(sacrificeCount === 1 ? {} : { sacrificeCount }),
    ...(sacrificeAny === null ? {} : { sacrificeAny }),
    ...(bargain ? { bargain: true as const } : {}),
    ...(casualty.length === 0 ? {} : { casualty }),
    ...(conspire === 0 ? {} : { conspire }),
    discard,
    ...(alternative === 'retrace'
      ? { discardFilter: RETRACE_DISCARD }
      : additionalDiscardFilter === undefined
        ? {}
        : { discardFilter: additionalDiscardFilter }),
    behold,
    ...(beholdHandOnly ? { beholdHandOnly: true as const } : {}),
    ...(beholdOptional ? { beholdOptional: true as const } : {}),
    exile,
    ...(exileGraveyard === undefined ? {} : { exileGraveyard }),
    ...(exileAnyGraveyard === undefined ? {} : { exileAnyGraveyard }),
    exileFromHand,
    ...(evokeExile === undefined ? {} : { exileFromHandRequired: true as const }),
    ...(exileFromHandCount === 1 ? {} : { exileFromHandCount }),
    ...(linkedCounters === null ? {} : { removeCounters: linkedCounters }),
    ...(blight === 0 ? {} : { blight }),
    ...(collectEvidence === 0 ? {} : { collectEvidence }),
    ...(waterbend === null ? {} : { waterbend }),
    tap,
    ...(returnToHand === undefined ? {} : { returnToHand }),
    ...(escapeExiled === undefined ? {} : { returnExiles: true as const }),
    ...(anyType ? { anyType: true as const } : {}),
    ...(anyColor ? { anyColor: true as const } : {}),
    castFrom: zone,
    ...(unpayable ? { unpayable: true as const } : {}),
  };
}

/**
 * CR 107.3b: a spell cast with the once-a-turn permission of a permanent (`castOnceEachTurn`, `StackData.castOnce`) pays neither its mana cost nor an alternative cost that includes
 * X, so its X is 0 and none is announced: for X it is read as a spell cast without paying its mana cost. (The life of the effect `nextSpellPayLife` counts the X announced.)
 */
function xAlternativeOf(
  spell: GameObject,
  alternative: CastAlternative | undefined,
): CastAlternative | undefined {
  return alternative === 'lifeForMana' && spell.stack?.castOnce !== undefined
    ? 'free'
    : alternative;
}

/** What one point of X costs for this spell cast as `alternative` (see `spellXCost`). */
export function spellXCostOf(
  state: GameState,
  spell: GameObject,
  alternative: CastAlternative | undefined,
): XCost {
  // CR 702.33a: the {X} of the kicker cost counts once the spell is kicked (`StackData.kicked`).
  const face = faceOfSpell(state, spell);
  return spellXCost(
    face,
    xAlternativeOf(spell, alternative),
    spell.stack?.kicked === true,
    alternative === 'escape' && alternativeOf(face, 'escape') === null
      ? (escapeOf(state, spell, face)?.cost ?? null)
      : null,
    // CR 702.94a: a miracle cost of its own a permanent gave the card ("miracle {0}") has no {X}.
    alternative === 'miracle' &&
      namedAlternativeCostOf(face, 'miracle') === null &&
      (spell.stack?.miracleGrant ?? spell.miracleGrant)?.cost !== undefined,
    alternative === 'flashback' && namedFlashbackCost(state, spell) !== null,
  );
}

/**
 * The largest X the caster could pay for this spell (CR 107.3a, 601.2b, D-103): every value from 0
 * up to it is payable, since a larger X only adds to the total cost. The rest of the total is in it:
 * commander tax, the kicker if it was paid, additional costs and the reductions (`spellCost`), and
 * what the payment planner can make of every mana source and the pool (`canPaySpellCost`). Life
 * paid for X may be all of the caster's life (CR 119.4).
 */
export function largestSpellX(state: GameState, request: CostRequest): number {
  const spell = request.spell;
  return largestPayableX((x) => canPayRequest(state, request.seat, spell, { ...request, x }));
}

/**
 * The cards in `seat`'s graveyard an escape cost can exile for `spell` (CR 702.138a: other cards, never the
 * card being cast). `spell` is the card itself while it is still in the graveyard (`canCast`) or the spell on
 * the stack once it has moved (the cast), which is in no graveyard either way.
 */
export function exilable(state: GameState, seat: SeatId, spell: ObjectId): ObjectId[] {
  return getSeat(state, seat).graveyard.filter((id) => id !== spell);
}

/**
 * The cards in `seat`'s graveyard that an additional cost "exile three creature cards from your graveyard" can exile for `spell` (CR 118.8: the cards the filter matches, never the
 * spell being cast, which is on the stack when the cost is paid).
 */
export function exilableFor(
  state: GameState,
  seat: SeatId,
  spell: ObjectId,
  filter: ObjectFilter,
): ObjectId[] {
  return exilable(state, seat, spell).filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined &&
      matchesFilter(
        state,
        card,
        { ...filter, zone: 'graveyard' },
        { controller: seat, source: spell },
      )
    );
  });
}

/** The cards in `seat`'s hand that can be discarded for the cost of `spell` (never the spell). */
export function discardable(state: GameState, seat: SeatId, spell: ObjectId): ObjectId[] {
  return getSeat(state, seat).hand.filter((id) => id !== spell);
}

/** D-667 (CR 702.81a): the card discarded for retrace is a land card. */
export const RETRACE_DISCARD: ObjectFilter = { types: ['land'] };

/**
 * The cards of the hand that can be discarded for the cost of `spell` when the cost names a kind of card (`filter`: "a land card", CR 702.81a, D-666); any card but the spell
 * without one.
 */
export function discardableFor(
  state: GameState,
  seat: SeatId,
  spell: ObjectId,
  filter: ObjectFilter | undefined,
): ObjectId[] {
  const hand = discardable(state, seat, spell);
  if (filter === undefined) return hand;
  return hand.filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined &&
      matchesFilter(state, card, { ...filter, zone: 'hand' }, { controller: seat, source: spell })
    );
  });
}

/**
 * A payment plan for the mana of a spell that leaves what a sacrifice cost needs (CR 601.2g-h): the
 * mana is paid first, so a plan that sacrificed the only permanent the cost could sacrifice (a
 * Treasure for "sacrifice an artifact") would leave the cast stuck. The first plan is used unless
 * that happens; then a plan without the sources that sacrifice themselves is tried.
 */
export function castManaPlan(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  symbols: readonly string[],
  sacrifice: ObjectFilter | null,
  /** The creatures, artifacts and cards Convoke, Improvise and Delve could use (`rules/pay-options.ts`). */
  extraSources?: readonly PaymentSource[],
  /** The permanents the cost taps afterwards (D-149): the plan leaves enough of them untapped. */
  tap?: TapRequirement | null,
  /** D-351 (CR 609.4b): mana of any type can be spent on the spell: left out, what the spell on the stack says. */
  anyType: boolean = spell.stack?.anyManaType === true,
  sacrificeCount = 1,
  /** Issue 144 (CR 609.4b): mana can be spent as though it were mana of any color: left out, what the spell on the stack says. */
  anyColor: boolean = spell.stack?.anyManaColor === true,
  /** CR 601.2a: the zone the spell is cast from, when it is not on the stack yet (the affordability check): left out, what the spell on the stack says. */
  castFrom?: CastFrom,
): PaymentPlan | null {
  // D-149: mana that may be spent only on a spell of a type and creature type ("only to cast an Angel spell") reads the subtypes; CR 106.6: or its mana value and {X}.
  const target = spellSpendTarget(state, spell, anyType, anyColor, castFrom);
  const options = extraSources === undefined ? {} : { extraSources };
  const reserve = handReserve(state, seat, spell);
  const plan = planFor(state, seat, symbols, target, reserve, options);
  if (plan === null || (sacrifice === null && (tap ?? null) === null)) return plan;
  const leaves = (p: PaymentPlan): boolean => {
    const after = applyPaymentPlan(state, seat, p, p.lifePaid).state;
    return (
      (sacrifice === null ||
        sacrificeCandidates(after, seat, spell.id, sacrifice).length >= sacrificeCount) &&
      (tap == null || tapCandidates(after, seat, spell.id, tap.filter).length >= tap.count)
    );
  };
  if (leaves(plan)) return plan;
  // Without the sources that sacrifice themselves, and without those that tap a permanent the cost needs to tap.
  const kept = tap == null ? [] : tapCandidates(state, seat, spell.id, tap.filter);
  const variants: PlanOptions[] = [
    ...(sacrifice === null ? [] : [{ avoidSacrificing: true }]),
    ...(kept.length === 0 ? [] : [{ avoidObjects: kept }]),
    ...(sacrifice !== null && kept.length > 0
      ? [{ avoidSacrificing: true, avoidObjects: kept }]
      : []),
  ];
  for (const variant of variants) {
    const other = planFor(state, seat, symbols, target, reserve, { ...options, ...variant });
    if (other !== null && leaves(other)) return other;
  }
  return null;
}

/**
 * Issue 18: the colors of mana the cards still in the seat's hand ask for (the symbols of their mana costs, a hybrid or Phyrexian
 * symbol counting each of its colors). Automatic payment keeps the sources of these colors untapped when the spell being paid for
 * can be paid another way (`reserve` of the payment planner, a preference and never a reason to fail), so a second spell can be cast.
 */
function handReserve(state: GameState, seat: SeatId, spell: GameObject): readonly ManaColor[] {
  const colors = new Set<ManaColor>();
  for (const id of getSeat(state, seat).hand) {
    if (id === spell.id) continue;
    const obj = state.objects[id];
    if (obj === undefined) continue;
    for (const color of costColorsOf(state, obj)) colors.add(color);
  }
  return [...colors];
}

const costColors = new WeakMap<GameState, Map<ObjectId, readonly ManaColor[]>>();

/** The colors in the mana cost of a card, in order of appearance: kept for the state, since every spell the listing checks asks for the whole hand. */
function costColorsOf(state: GameState, obj: GameObject): readonly ManaColor[] {
  let byObject = costColors.get(state);
  if (byObject === undefined) {
    byObject = new Map();
    costColors.set(state, byObject);
  }
  let found = byObject.get(obj.id);
  if (found === undefined) {
    const colors = new Set<ManaColor>();
    for (const symbol of derive(state, obj).manaCost ?? []) {
      for (const letter of symbol.match(/[WUBRG]/g) ?? []) colors.add(letter as ManaColor);
    }
    found = [...colors];
    byObject.set(obj.id, found);
  }
  return found;
}

/** The opponents of `seat` who can gain life now (CR 119.7): the ones a cost that has an opponent gain life may name. */
export function opponentsWhoCanGain(state: GameState, seat: SeatId): SeatId[] {
  return opponentsOf(state, seat).filter(
    (who) =>
      !getSeat(state, who).hasLost && !cannotGainLife(state, who) && !lifeTotalIsLocked(state, who),
  );
}

/**
 * Whether `seat` can pay `cost` for `spell` (CR 118.3, 601.2h): the life (CR 119.4: at least as much life as is paid; the mana planner
 * then has no life of its own left to spend, `lifeAvailable` in `mana-sources.ts`), the cards to discard, a permanent to sacrifice and the mana.
 */
export function canPaySpellCost(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  cost: SpellCost,
): boolean {
  // CR 118.6: attempting to pay an unpayable cost is an illegal action.
  if (cost.unpayable === true) return false;
  const life = getSeat(state, seat).life;
  // CR 119.4: life can be paid only if the life total is at least the payment; paying all of it is allowed (the player then has 0 life and
  // loses when state-based actions are next checked, CR 704.5a).
  if (cost.life > 0 && (lifeLossIsLocked(state, seat) || life < cost.life)) return false;
  // CR 119.7: a cost that has a player gain life can't be paid if that player can't gain life.
  if (cost.opponentGainsLife !== undefined && opponentsWhoCanGain(state, seat).length === 0) {
    return false;
  }
  // CR 107.14, 118.3 (issue 105): energy is paid by removing counters the player has.
  if (cost.energy > (getSeat(state, seat).energy ?? 0)) return false;
  if (cost.discard > discardableFor(state, seat, spell.id, cost.discardFilter).length) return false;
  if (cost.exile > exilable(state, seat, spell.id).length) return false;
  if (
    cost.exileGraveyard !== undefined &&
    cost.exileGraveyard.optional !== true &&
    cost.exileGraveyard.count >
      exilableFor(state, seat, spell.id, cost.exileGraveyard.filter).length
  ) {
    return false;
  }
  // An optional exile cost can always be paid by choosing zero cards; the one of an evoke cost needs a card in the hand (CR 702.74a, never the spell itself).
  if (
    cost.exileFromHandRequired === true &&
    cost.exileFromHand !== null &&
    discardableFor(state, seat, spell.id, cost.exileFromHand).length <
      (cost.exileFromHandCount ?? 1)
  ) {
    return false;
  }
  // CR 118.8: an optional behold is paid by beholding nothing, so it never keeps the spell from being cast.
  if (
    cost.behold !== null &&
    cost.beholdOptional !== true &&
    beholdCandidates(state, seat, spell.id, cost.behold, cost.beholdHandOnly === true).length === 0
  ) {
    return false;
  }
  if (
    cost.sacrifice !== null &&
    sacrificeCandidates(state, seat, spell.id, cost.sacrifice).length < (cost.sacrificeCount ?? 1)
  ) {
    return false;
  }
  if (
    cost.tap !== null &&
    tapCandidates(state, seat, spell.id, cost.tap.filter).length < cost.tap.count
  ) {
    return false;
  }
  // CR 118.3 (Dawnhand Dissident): fewer counters among the permanents than the cost removes can't pay it.
  if (
    cost.removeCounters !== undefined &&
    removalPicks(
      state,
      seat,
      spell.id,
      {
        counter: undefined,
        count: cost.removeCounters.count,
        filter: cost.removeCounters.among,
        fromOne: false,
      },
      cost.removeCounters.count,
      undefined,
    ).total < cost.removeCounters.count
  ) {
    return false;
  }
  if (cost.symbols.length === 0) return true;
  const paid = cost.life > 0 ? patchSeat(state, seat, { life: life - cost.life }) : state;
  // D-120: Convoke, Improvise and Delve pay part of the total cost with creatures, artifacts and graveyard
  // cards, so they count as sources of the payment here (the caster chooses them as the cost is paid).
  const printed = payMechanismsOf(state, spell, faceOfSpell(state, spell), seat);
  const mechanisms =
    cost.waterbend === undefined || printed.includes('waterbend')
      ? printed
      : [...printed, 'waterbend' as const];
  const extra = mechanisms.length === 0 ? undefined : payOptionSources(state, seat, mechanisms);
  return (
    castManaPlan(
      paid,
      seat,
      spell,
      cost.symbols,
      cost.sacrifice,
      extra,
      cost.tap,
      cost.anyType === true,
      cost.sacrificeCount ?? 1,
      cost.anyColor === true,
      cost.castFrom,
    ) !== null
  );
}

/**
 * What the card in a hand or a command zone would cost to cast as its front face now, as mana
 * symbols after commander tax and reductions (D-095): what the view shows, so the player and the AI
 * read the real cost. Null for a card with no mana cost (a land). Additional costs are not mana and
 * are not in it (`ObjectView.additionalCosts`); kicker and the alternative costs are not either.
 */
export function castCostOf(state: GameState, obj: GameObject): readonly string[] | null {
  if (obj.card === null || (obj.zone !== 'hand' && obj.zone !== 'command')) return null;
  const face = definitionOf(state, obj.card).faces[0];
  if (face === undefined || face.manaCost === null) return null;
  const spell = castAs(obj, obj.owner, 0);
  const symbols = spellCost(state, {
    seat: obj.owner,
    spell,
    zone: obj.zone,
    alternative: undefined,
    kicked: false,
    excluded: obj.id,
  }).symbols;
  // The {X} of the card is shown as printed: its value is announced as it is cast (D-103).
  return [...face.manaCost.filter((s) => s === 'X'), ...symbols];
}

/** A named alternative cost of a card and what it costs now (`ObjectView.alternativeCosts`, D-121, D-124). */
export interface AlternativeCostInfo {
  readonly kind: NamedAlternativeKind;
  readonly cost: readonly string[];
  /** For escape: how many other cards of the graveyard are exiled too. */
  readonly exile?: number;
  /** For `tapPermanents` (D-149): the untapped permanents tapped too. */
  readonly tap?: TapRequirement;
  /** For `sacrificeFromGraveyard` (issue 159): the permanents sacrificed too. */
  readonly sacrifice?: TapRequirement;
  /** For an evoke cost that exiles a card from the hand (CR 702.74a): the kind of card exiled too. */
  readonly exileFromHand?: ObjectFilter;
  /** For a blitz cost (CR 702.152a): how many cards of the hand are discarded too. */
  readonly discard?: number;
  /** For a `payMana` cost that has an opponent gain life (Invigorate): how much. */
  readonly opponentGainsLife?: number;
}

/**
 * What the card in a hand or a command zone would cost to cast for each named alternative cost its front
 * face lists, as mana symbols after commander tax and reductions (D-121): what the view shows next to
 * `castCostOf`. A card in its owner's graveyard lists only its escape cost (CR 702.138a), with the number of
 * other cards it exiles (D-124); the other alternatives are cast from the hand and the command zone. Empty for
 * a card with none, a land, and in every other zone.
 */
export function alternativeCostsOf(state: GameState, obj: GameObject): AlternativeCostInfo[] {
  const zone = obj.zone;
  // A card foretold in exile lists its foretell cost (CR 702.143a, D-128).
  const foretold = zone === 'exile' && obj.foretoldTurn !== undefined;
  if (
    obj.card === null ||
    (zone !== 'hand' && zone !== 'command' && zone !== 'graveyard' && !foretold)
  ) {
    return [];
  }
  const face = definitionOf(state, obj.card).faces[0];
  const spell = castAs(obj, obj.owner, 0);
  const out: AlternativeCostInfo[] = [];
  // CR 702.138a: the escape an effect gave the card until end of turn is listed as a printed one is.
  const granted =
    alternativeOf(face ?? null, 'escape') === null ? grantedEscapeOf(state, obj) : null;
  // CR 702.74a, 118.9: the evoke a static ability gives the spell as it is cast from the hand is listed as a printed one is (`grantAlternativeCostToSpells`).
  const grantedEvoke =
    zone === 'hand' && alternativeOf(face ?? null, 'evoke') === null
      ? grantedEvokeOf(state, obj.owner, spell, zone)
      : null;
  // CR 702.152a, 118.9: the blitz a static ability gives the spell as it is cast from the hand or the command zone is listed as a printed one is.
  const grantedBlitz =
    (zone === 'hand' || zone === 'command') && alternativeOf(face ?? null, 'blitz') === null
      ? grantedBlitzOf(state, obj.owner, spell, zone)
      : null;
  // CR 702.143d: the foretell cost an effect gave a foretold card is listed as a printed one is (the cheaper when it prints one too, as it is cast).
  const grantedForetell =
    foretold && obj.foretellGrant !== undefined && alternativeOf(face ?? null, 'foretell') === null
      ? foretellCostFor(face ?? null, obj)
      : null;
  for (const alt of [
    ...(face?.alternativeCosts ?? []),
    ...(grantedForetell === null ? [] : [{ kind: 'foretell' as const, cost: grantedForetell }]),
    ...(granted === null ? [] : [granted]),
    ...(grantedEvoke === null ? [] : [grantedEvoke]),
    ...(grantedBlitz === null ? [] : [grantedBlitz]),
  ]) {
    // Madness and miracle are cast only as their ability resolves (CR 702.35a, 702.94a), never from a hand: no cast option, so no cost to show.
    if (!isNamedAlternative(alt.kind) || alt.kind === 'madness' || alt.kind === 'miracle') continue;
    // CR 702.185a: warp casts the card from the hand only, never a commander from the command zone.
    if (alt.kind === 'warp' && zone !== 'hand') continue;
    // Where each is cast from: escape from a graveyard, foretell from exile, the others from a hand or a command zone.
    const home =
      alt.kind === 'escape' ||
      alt.kind === 'harmonize' ||
      alt.kind === 'disturb' ||
      alt.kind === 'sacrificeFromGraveyard'
        ? 'graveyard'
        : alt.kind === 'foretell'
          ? 'exile'
          : 'hand';
    // CR 702.152a: a blitz cost is paid for a cast from the hand, and from the graveyard when the card says it may be cast from there using its blitz ability.
    const blitzHere =
      alt.kind === 'blitz' && zone === 'graveyard' && mayCastBlitzFromGraveyard(face ?? null);
    if (home !== (zone === 'command' ? 'hand' : zone) && !blitzHere) continue;
    const {
      symbols,
      exile,
      tap,
      sacrifice,
      sacrificeCount,
      exileFromHand,
      exileFromHandRequired,
      exileFromHandCount,
      opponentGainsLife,
    } = spellCost(state, {
      seat: obj.owner,
      spell,
      zone,
      alternative: alt.kind,
      kicked: false,
      excluded: obj.id,
    });
    const blitzDiscard =
      alt.kind === 'blitz' ? (alternativeOf(face ?? null, 'blitz')?.discard ?? 0) : 0;
    out.push({
      kind: alt.kind,
      cost: symbols,
      ...(exile > 0 ? { exile } : {}),
      ...(tap === null ? {} : { tap }),
      ...(alt.kind === 'payLife' ? { life: alt.life } : {}),
      ...(opponentGainsLife === undefined ? {} : { opponentGainsLife }),
      ...(blitzDiscard > 0 ? { discard: blitzDiscard } : {}),
      ...(exileFromHandRequired === true && exileFromHand !== null ? { exileFromHand } : {}),
      ...(exileFromHandCount === undefined ? {} : { exileFromHandCount }),
      ...(alt.kind === 'returnPermanents' ? { returnToHand: alt.filter } : {}),
      ...((alt.kind === 'sacrificeFromGraveyard' || alt.kind === 'sacrificePermanents') &&
      sacrifice !== null
        ? { sacrifice: { filter: sacrifice, count: sacrificeCount ?? 1 } }
        : {}),
    });
  }
  return out;
}
