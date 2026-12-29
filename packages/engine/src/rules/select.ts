/**
 * Selectors, filters and target legality (CR 115, 608.2b).
 *
 * Object identity does the heavy lifting for CR 608.2b: a target that changed zones is a new
 * object (CR 400.7), so its old ObjectId no longer exists in the zone it was chosen in and is
 * simply illegal.
 */

import type {
  Ability,
  ObjectFilter,
  ObjectRef,
  ObjectSelector,
  PlayerFilter,
  PlayerSelector,
  PlayerStat,
  TargetSpec,
} from '../ast/types';
import type { CardType, Color, Subtype } from '../characteristics';
import { CREATURE_TYPES } from '../data/creature-types';
import type { CardId, ObjectId, SeatId } from '../ids';
import type { VoteCast } from '../state/decisions';
import {
  getObject,
  getSeat,
  objectsInZone,
  opponentsLifeLost,
  opponentsOf,
  playerToRightOf,
  seatsInOrder,
  turnOrderRank,
} from '../state/ops';
import type {
  ChosenTarget,
  ChosenValues,
  CoinTally,
  GameObject,
  GameState,
  SecretNumber,
  ThisWayCounts,
} from '../state/types';
import { chosenOf, sameCreatureType } from './chosen';
import { lifeBelowHalfStarting } from './condition-reads';
import { controllerOf } from './control';
import { countersOfKind } from './counters-of-kind';
import { defendingPlayerOfAbility } from './defending';
import { derive } from './derive';
import { keywordKindsOf, landwalkTypesOf } from './derive-keywords';
import { isFaceDown } from './face-down';
import { type FilterSubject, matchesFilterWith } from './filter-match';
import { handSizeMeets } from './hand-size';
import { abilitiesHaveKeyword } from './keywords';
import { manaSpentOf } from './mana-spent';
import { manaValueOfCost } from './mana-value';
import { commanderCardOf, successorsOf } from './melded';
import { isModified } from './modified';
import { MUTATE_TARGET_ID } from './mutate-target';
import { hasNoAbilities, hasNoManaAbilities, hasTapAbility } from './no-abilities';
import { partnerOf } from './pairing';
import { playerCanBeTargetedBy } from './player-protection';
import { playerStatOf } from './player-stat';
import { mayHaveStatic } from './printed-statics';
import { hasProtectionFrom, sourceColors, sourceTypes } from './protection';
import { ringBearerOf } from './ring-bearer';
import { objectOrLki } from './source-info';
import { allSuspendedCards } from './suspended-cards';
import { unblockedAttackers } from './unblocked';
import { objectOfOption, seatOfOption } from './vote-options';

export interface SelectContext {
  readonly controller: SeatId;
  /** The spell or ability being cast or resolving, or the source of a static check. */
  readonly source: ObjectId | null;
  /** What the resolving spell or ability chose as it resolved (a creature type, a color; see `FilterContext.sourceChosen`), or what the source chose as it entered. */
  readonly sourceChosen?: ChosenValues;
  /** The objects selected by resolving choices earlier in this spell or ability. */
  readonly chosenObjects?: Readonly<Record<string, readonly ObjectId[]>>;
  /** The card names players chose while the effect resolves (CR 201.4, 608.2d), for `chosenName`: the one the player `controller` chose is read. */
  readonly chosenCardNames?: readonly { readonly seat: SeatId; readonly name: string }[];
  /**
   * While an ability is being activated: the ability's own object on the stack, which never
   * targets itself. `source` is then the permanent the ability belongs to, so "another" and
   * "this" mean that permanent (a creature may target itself with its own ability).
   */
  readonly stackObject?: ObjectId;
  /** While a spell or ability resolves: its own timestamp, given as it was put on the stack (CR 613.7d), for durations that can end before they begin (CR 611.2b). */
  readonly resolvingSince?: number;
  /**
   * "This spell costs {2} less to cast for each card exiled this way" before the caster has chosen the cards (the question "may this spell be cast at all?", CR 601.2b, 601.2f): the most
   * cards the optional exile cost could exile, which `exiledAsCost` reads when the spell is not on the stack yet.
   */
  readonly exiledAsCostMay?: number;
  /** The X of the ability that would be activated is not announced yet (the legality check of an activation, CR 602.2b): `manaValueX` then matches any card with a mana value. */
  readonly xUnannounced?: true;
  /** What the previous move effect of this resolution produced: the `moved` reference (CR 400.7j). */
  readonly moved?: readonly ObjectId[];
  /** What the `movedFrom` reference means (CR 608.2h, 113.7a): the ids the objects the previous move effects of this resolution moved had before they moved. */
  readonly movedFrom?: readonly ObjectId[];
  /** What `exiledThisResolution` means where an effect gives an ability that has no card bound yet: the cards the latest exile of this resolution put into exile. */
  readonly exiled?: readonly ObjectId[];
  /** The card of the spell whose cost is being determined (`commanderCasts` of `spell`, CR 601.2f): what a reduction of other spells counts for the spell it reduces. */
  readonly castSpellCard?: CardId | null;
  /** What the `triggerSubject` reference means: the object whose event caused this trigger. */
  readonly triggerSubject?: ObjectId;
  /** What `eachObject` means: the object an `addCounters` with `perObject` is working out its count for. */
  readonly eachObject?: ObjectId;
  /** What `sacrificedCost` means (D-133): the permanents sacrificed to pay the cost of the ability that is resolving. */
  readonly costSacrificed?: readonly ObjectId[];
  /** What `discardedCost` means (CR 602.2b, 701.9a): the cards discarded to pay the cost of the ability that is resolving. */
  readonly costDiscarded?: readonly ObjectId[];
  /** What `tappedAsCostPower` means (CR 702.184a): the power of the creatures tapped to pay the cost of the ability that is resolving. */
  readonly costTappedPower?: number;
  /** What `countersRemovedAsCost` means (CR 602.2b): the counters the cost of the ability that is resolving took off its source. */
  readonly costCountersRemoved?: number;
  /** What `sacrificed` means (D-177): the permanents the earlier `sacrifice` instructions of this resolution sacrificed. */
  readonly sacrificed?: readonly ObjectId[];
  /** The number a `chooseNumber` effect of this resolution had its controller choose (`powerAtLeastChosenNumber`, see `FilterContext.chosenNumber`). */
  readonly chosenNumber?: number;
  /** The value a `chooseCommanderValue` of this resolution had its controller choose (the amount `chosenValue`). */
  readonly chosenValue?: number;
  /** What `chosenPlayer` ("that player" after "choose a player ...") means in this resolution (The Black Gate). */
  readonly chosenPlayer?: SeatId;
  /** What `triggerPlayer` ("that player") and `triggerDamage` ("that much") mean in this resolution (D-133). */
  readonly triggerPlayer?: SeatId;
  readonly declinedPlayer?: SeatId;
  readonly triggerDamage?: number;
  /** The opponents dealt damage by the batch of this trigger (`triggerDamagedPlayers`, CR 603.2c). */
  readonly triggerDamaged?: readonly SeatId[];
  readonly triggerTargetCount?: number;
  /** Targets already chosen for this spell or ability, including a candidate being checked. */
  readonly targets?: readonly ChosenTarget[];
  /** The players the attack event of this trigger was declared at (`attackersAttackedYou`, D-149). */
  readonly triggerAttacked?: readonly SeatId[];
  /** The creatures the attack event of this trigger declared (`attackersGreatestPower`). */
  readonly triggerAttackers?: readonly ObjectId[];
  /** The permanents that dealt the combat damage of a `combatDamageBatch` trigger (`triggerSources`), or the cards that triggered a batch of cards. */
  readonly triggerCards?: readonly ObjectId[];
  /** Who each creature of the attack event of this trigger was declared attacking (`attackersAtYouAtLeast`, D-643). */
  readonly triggerAttackedAt?: readonly SeatId[];
  /** The creature the combat damage of this trigger was dealt to (`damagedExcessThisTurn`, CR 120.10). */
  readonly triggerDamagedObject?: ObjectId;
  /** The seats an `owner` selector of the filter names (see `FilterContext.owners`). */
  readonly owners?: readonly SeatId[];
  /** The seats a `controlledBy` selector of the filter names (D-179, see `FilterContext.controllers`). */
  readonly controllers?: readonly SeatId[];
  /** The power `powerGreaterThan` of an `each` filter compares with, read as the effect resolves (see `FilterContext.powerLimit`). */
  readonly powerLimit?: number | null;
  /** The number of cards in the controller's hand that `powerComparedToHandSize` of an `each` filter compares with, read as the effect resolves (see `FilterContext.handSize`). */
  readonly handSize?: number;
  /** The name `sameNameAs` of an `each` filter compares with, read as the effect resolves (see `FilterContext.nameLimit`). */
  readonly nameLimit?: string | null;
  /**
   * An object a `countOf` does not count: the card of a spell that is not on the stack yet while its
   * cost is looked at beforehand (`canCast`), which the real cast has already moved there (CR 601.2a).
   */
  readonly excluded?: ObjectId;
  /**
   * The X of the spell or ability being resolved (`StackData.x`, CR 107.3a): what an `Amount` `x`
   * means. Absent when no spell or ability resolves; the source's own stack data is read then.
   */
  readonly x?: number;
  /** The total life lost by the earlier instructions of this resolution (`lifeLostThisWay`, D-120). */
  readonly lifeLost?: number;
  /** What the earlier instructions of this resolution did, for `thisWay` amounts (D-131). */
  readonly thisWay?: ThisWayCounts;
  /** The tally of the latest vote of this resolution, for `votesFor` amounts (D-194). */
  readonly votes?: Readonly<Record<string, number>>;
  /** Who voted for what in the latest vote of this resolution, or in the vote that triggered the ability (CR 701.38a): what `votesReceived`, `votedObjects`, `eachOpponentWhoVoted` and `perVote` read. */
  readonly voteCast?: readonly VoteCast[];
  /** The numbers revealed by the `secretNumbers` of this resolution (Wheel of Misfortune). */
  readonly secretNumbers?: readonly SecretNumber[];
  /** The natural result of the latest die the resolution rolled, for the amount `dieResult` (CR 706.2, Galadriel group 3). Absent where none was rolled: the amount is 0. */
  readonly dieResult?: number;
  /** The results of the dice the resolution rolled together, for the amount `diceResultCount` (CR 706.1). Absent where none were rolled: the amount is 0. */
  readonly diceResults?: readonly number[];
  /** The spell or ability on the stack that is resolving, for `manaSpentOnAbility`. Absent where nothing resolves. */
  readonly thisObject?: ObjectId;
  /** The coin flips of the resolution so far, for the amounts `coinFlipsMade`, `coinFlipsWon` and `coinFlipsHeads` (CR 705.2). Absent where none was flipped: the amounts are 0. */
  readonly coinTally?: CoinTally;
  /** The result of the two dice the resolution rolled that the controller did not choose, for the amount `otherDieResult` (CR 706.3, Reckless Endeavor). */
  readonly otherDieResult?: number;
  /**
   * Whether `targetsObject` assumes a target the spell has not chosen yet could match (D-424): the question "may this spell be cast at all?" asks it before any target is chosen
   * (the cost reduction of a permanent that names the spells that target a kind of permanent).
   */
  readonly spellTargetsMayHold?: boolean;
  /** The targets a spell with none chosen yet is taken to have: "could it be paid for if it targeted these?" (CR 601.2c, 601.2f, `rules/target-discount.ts`). */
  readonly spellTargetsAssumed?: readonly ChosenTarget[];
}

/** The targets of the spell as the filters and conditions about them read it: the ones chosen, or before any is, those the context assumes. */
export function targetsRead(
  chosen: readonly ChosenTarget[] | undefined,
  assumed: readonly ChosenTarget[] | undefined,
): readonly ChosenTarget[] {
  return chosen !== undefined && chosen.length > 0 ? chosen : (assumed ?? []);
}

/** CR 903.3 (D-145): the object is a card its owner designated as a commander; a token or a copy of one is not. */
function isCommanderObject(state: GameState, obj: GameObject): boolean {
  // CR 903.3b (D-277): a melded permanent one of whose two cards is a commander is a commander.
  return commanderCardOf(state, obj) !== null;
}

/**
 * What a filter reads of an object (D-111): the characteristics `derive` gives it now, and its mana
 * value; or, for an object that has left (a look-back trigger reads the permanent that left, CR 603.10a),
 * the last-known information the engine kept as it left (CR 113.7a), power and toughness included.
 */
function describeObject(state: GameState, obj: GameObject): FilterSubject {
  if (state.objects[obj.id] === undefined) {
    const lki = state.lki[obj.id];
    if (lki !== undefined) {
      const c = lki.characteristics;
      return {
        name: c.name,
        types: c.types,
        supertypes: c.supertypes,
        subtypes: c.subtypes,
        colors: c.colors,
        power: lki.power,
        toughness: lki.toughness,
        basePower: lki.basePower ?? null,
        baseToughness: lki.baseToughness ?? null,
        // Only a filter that names a keyword reads them.
        get keywords() {
          return keywordKindsOf(lki.abilities);
        },
        get landwalks() {
          return landwalkTypesOf(lki.abilities);
        },
        // CR 113.12: as it last was, from the abilities it had as it left.
        get noAbilities() {
          return hasNoAbilities(state, lki.object, lki.abilities);
        },
        get noManaAbilities() {
          return hasNoManaAbilities(lki.abilities);
        },
        get tapAbility() {
          return hasTapAbility(lki.abilities);
        },
        get commander() {
          return isCommanderObject(state, lki.object);
        },
        get manaValue() {
          return manaValueOfCost(c.manaCost, lki.object);
        },
        get manaCost() {
          return c.manaCost;
        },
        // CR 603.10a, 708.2 (Cryptic Pursuit: "a face-down creature you control dies"): a look-back trigger reads whether the permanent was face down as it last was.
        get isFaceDown() {
          return isFaceDown(lki.object);
        },
        // CR 700.9, 603.10a (One with the Kami): a look-back trigger reads whether the permanent was modified as it last was.
        modified: lki.modified === true,
      };
    }
  }
  const d = derive(state, obj);
  return {
    name: d.name,
    types: d.types,
    supertypes: d.supertypes,
    subtypes: d.subtypes,
    colors: d.colors,
    power: d.power,
    toughness: d.toughness,
    basePower: d.basePower,
    baseToughness: d.baseToughness,
    // Quandrix Unlimited group E: only a filter that says "with {X} in its mana cost" reads it.
    get manaCost() {
      return d.manaCost;
    },
    get keywords() {
      return keywordKindsOf(d.abilities);
    },
    get landwalks() {
      return landwalkTypesOf(d.abilities);
    },
    // CR 113.12: only a filter that says "with no abilities" reads it.
    get noAbilities() {
      return hasNoAbilities(state, obj, d.abilities);
    },
    // CR 605.1: only a filter that says "without mana abilities" reads it.
    get noManaAbilities() {
      return hasNoManaAbilities(d.abilities);
    },
    // CR 602.1a: only a filter that asks about the tap symbol reads it.
    get tapAbility() {
      return hasTapAbility(d.abilities);
    },
    get commander() {
      return isCommanderObject(state, obj);
    },
    // D-416 (CR 700.9): only a filter that says "modified" reads it.
    get modified() {
      return isModified(state, obj);
    },
    // CR 701.15b: only a filter that says "goaded" reads it.
    get goaded() {
      // The effects of a `goad` (`rules/goad.ts` reads the same ones; select.ts cannot import it, it imports this file) and the static "is goaded" of an Aura (D-639, issue 201).
      return (
        state.continuousEffects.some(
          (e) => e.change.kind === 'goaded' && e.objects.includes(obj.id),
        ) || d.goadedBy.length > 0
      );
    },
    // CR 701.60a: only a filter that says "suspected" reads it; only a permanent on the battlefield is suspected.
    get suspected() {
      return obj.zone === 'battlefield' && obj.suspected !== undefined;
    },
    // CR 708.2, 708.4: only a filter that says "face-down" or "face-up" reads it; only a permanent on the battlefield or a spell on the stack is face down.
    get isFaceDown() {
      return (obj.zone === 'battlefield' || obj.zone === 'stack') && isFaceDown(obj);
    },
    // Only a filter that compares mana value reads it.
    get manaValue() {
      return manaValueOfCost(d.manaCost, obj);
    },
  };
}

export function matchesFilter(
  state: GameState,
  obj: GameObject,
  filter: ObjectFilter,
  ctx: SelectContext,
): boolean {
  // CR 115.1, 601.2c (D-206): "that targets a creature": one of the spell's chosen targets is an object the inner filter matches.
  if (filter.targetsObject !== undefined) {
    const { targetsObject, ...rest } = filter;
    // D-424: the question "may this spell be cast at all?" asks before any target is chosen, and assumes the most favourable one (as `spellTargets` does, D-207).
    const unchosen = (obj.stack?.chosenTargets.length ?? 0) === 0;
    const aimed =
      (ctx.spellTargetsMayHold === true && unchosen) ||
      targetsRead(obj.stack?.chosenTargets, ctx.spellTargetsAssumed).some((t) => {
        if (t.kind !== 'object') return false;
        // Rebuff the Wicked (CR 608.2b): "a permanent you control" is one that is still on the battlefield, not what it last was once it has left.
        const target =
          targetsObject.zone === 'battlefield'
            ? (state.objects[t.id] ?? null)
            : objectOrLki(state, t.id);
        return target !== null && matchesFilter(state, target, targetsObject, ctx);
      });
    return aimed && matchesFilter(state, obj, rest, ctx);
  }
  // CR 702.95b (Donna Noble): "~ or a creature it's paired with".
  if (filter.selfOrPaired === true) {
    const { selfOrPaired: _paired, ...rest } = filter;
    const source = ctx.source === null ? undefined : state.objects[ctx.source];
    const it =
      obj.id === ctx.source || (source !== undefined && partnerOf(state, source)?.id === obj.id);
    return it && matchesFilter(state, obj, rest, ctx);
  }
  // CR 113.7a (Green Slime): "from an artifact or enchantment source": the ability's source, as it is or as it last was, is an object the inner filter matches.
  if (filter.abilitySource !== undefined) {
    const { abilitySource, ...rest } = filter;
    const source = obj.stack?.kind === 'ability' ? obj.stack.source : null;
    const from = source === null ? null : objectOrLki(state, source);
    return (
      from !== null &&
      matchesFilter(
        state,
        from,
        abilitySource.anyZone === true ? { ...abilitySource, zone: from.zone } : abilitySource,
        ctx,
      ) &&
      matchesFilter(state, obj, rest, ctx)
    );
  }
  // CR 115.1, 601.2c: "that targets a player": one of the spell's chosen targets is a player.
  if (filter.targetsPlayer !== undefined) {
    const { targetsPlayer: _aimedAtPlayer, ...rest } = filter;
    const unchosen = (obj.stack?.chosenTargets.length ?? 0) === 0;
    const aimed =
      (ctx.spellTargetsMayHold === true && unchosen) ||
      targetsRead(obj.stack?.chosenTargets, ctx.spellTargetsAssumed).some(
        (t) => t.kind === 'player' && (filter.targetsPlayer !== 'you' || t.seat === ctx.controller),
      );
    return aimed && matchesFilter(state, obj, rest, ctx);
  }
  // CR 115.9c (D-437): "that targets only this creature": the targets chosen are one object (chosen once or more), and the inner filter matches it.
  if (filter.targetsOnly !== undefined) {
    const { targetsOnly, ...rest } = filter;
    const unchosen = (obj.stack?.chosenTargets.length ?? 0) === 0;
    let aimed = ctx.spellTargetsMayHold === true && unchosen;
    if (!aimed) {
      const targets = targetsRead(obj.stack?.chosenTargets, ctx.spellTargetsAssumed);
      const first = targets[0];
      const one =
        first !== undefined &&
        first.kind === 'object' &&
        targets.every((t) => t.kind === 'object' && t.id === first.id);
      const target = one ? objectOrLki(state, first.id) : null;
      aimed = target !== null && matchesFilter(state, target, targetsOnly, ctx);
    }
    return aimed && matchesFilter(state, obj, rest, ctx);
  }
  // CR 115.9c (Radiant Performer): "that targets only a single permanent or player": the targets chosen are one permanent on the battlefield or one player, chosen once or more.
  if (filter.targetsOnlyPermanentOrPlayer !== undefined) {
    const { targetsOnlyPermanentOrPlayer: _single, ...rest } = filter;
    const unchosen = (obj.stack?.chosenTargets.length ?? 0) === 0;
    let aimed = ctx.spellTargetsMayHold === true && unchosen;
    if (!aimed) {
      const targets = targetsRead(obj.stack?.chosenTargets, ctx.spellTargetsAssumed);
      const first = targets[0];
      aimed =
        first !== undefined &&
        targets.every((t) =>
          first.kind === 'player'
            ? t.kind === 'player' && t.seat === first.seat
            : t.kind === 'object' && t.id === first.id,
        ) &&
        (first.kind === 'player' || state.objects[first.id]?.zone === 'battlefield');
    }
    return aimed && matchesFilter(state, obj, rest, ctx);
  }
  // D-437: a disjunction one of whose members reads what a spell targets ("an Equipment spell or a spell that targets a creature you control"): the outer filter
  // says where to look, each member is matched as a filter of its own with that.
  if (
    filter.anyOf?.some(
      (m) =>
        m.targetsObject !== undefined ||
        m.targetsOnly !== undefined ||
        m.targetsOnlyPermanentOrPlayer !== undefined ||
        m.targetsPlayer !== undefined,
    )
  ) {
    const { anyOf, ...outer } = filter;
    const scoped = {
      ...(filter.zone === undefined ? {} : { zone: filter.zone }),
      ...(filter.stackKind === undefined ? {} : { stackKind: filter.stackKind }),
    };
    return (
      matchesFilter(state, obj, outer, ctx) &&
      anyOf.some((member) => matchesFilter(state, obj, { ...member, ...scoped }, ctx))
    );
  }
  // D-100: "of the chosen type" reads what the source chose as it entered, which only the state knows.
  const chosen = chosenOf(state, ctx.source);
  const withChoice = {
    ...ctx,
    ...(chosen === undefined ? {} : { sourceChosen: chosen }),
    // D-422: what the objects attached to this one, or the one it is attached to, are.
    describeOther: (other: GameObject) => describeObject(state, other),
  };
  if (!readsGame(filter))
    return matchesFilterWith(state, obj, () => describeObject(state, obj), filter, withChoice);
  // D-120: "attacking" reads the combat, and "power less than this creature's power" the source's power.
  const reading = {
    ...withChoice,
    attackers: attackingCreatures(state),
    ...(filter.blocking === true || (filter.anyOf?.some((m) => m.blocking === true) ?? false)
      ? { blockers: (state.combat?.blocks ?? []).map((b) => b.blocker) }
      : {}),
    ...(filter.blockedBySource === true ||
    (filter.anyOf?.some((m) => m.blockedBySource === true) ?? false)
      ? {
          attackersBlockedBySource: (state.combat?.blocks ?? [])
            .filter((b) => b.blocker === ctx.source)
            .map((b) => b.attacker),
        }
      : {}),
    ...(filter.blockingAttached === true ||
    (filter.anyOf?.some((m) => m.blockingAttached === true) ?? false)
      ? { blockersOfAttached: blockersOfAttached(state, ctx.source) }
      : {}),
    ...(filter.unblocked === true || (filter.anyOf?.some((m) => m.unblocked === true) ?? false)
      ? { unblockedAttackers: unblockedAttackers(state) }
      : {}),
    ...(filter.attackingOrBlocking === true ||
    (filter.anyOf?.some((m) => m.attackingOrBlocking === true) ?? false)
      ? { inCombat: creaturesInCombat(state) }
      : {}),
    ...(filter.manaValueAtMost !== undefined
      ? { manaValueLimit: manaValueLimitOf(state, filter.manaValueAtMost, ctx) }
      : {}),
    // CR 202.3, 122.1: "with mana value greater than ...": the number the mana value has to exceed.
    ...(filter.manaValueAbove !== undefined
      ? { manaValueFloor: manaValueLimitOf(state, filter.manaValueAbove, ctx) }
      : {}),
    // CR 400.7, 603.10a: the card the permanent the trigger is about became, which "another target ... card" leaves out.
    ...(filter.notTriggerCard === true && ctx.triggerSubject !== undefined
      ? { excludedCards: successorsOf(state, ctx.triggerSubject, () => true) }
      : {}),
    // CR 110.4 (Cloudstone Curio): the permanent the trigger is about, as it is or was, gives the permanent types and is left out.
    ...(filter.sharesPermanentTypeWith !== undefined && ctx.triggerSubject !== undefined
      ? {
          ...subjectSubtypesOf(state, ctx.triggerSubject),
          excludedCards: [ctx.triggerSubject],
        }
      : {}),
    // CR 508.1 (Shared Animosity): "each other attacking creature": the creature the trigger is about is left out (on the battlefield or as it last was).
    ...(filter.otherThanTriggerSubject === true && ctx.triggerSubject !== undefined
      ? {
          excludedCards: [
            ...(filter.notTriggerCard === true
              ? successorsOf(state, ctx.triggerSubject, () => true)
              : []),
            ctx.triggerSubject,
          ],
        }
      : {}),
    // CR 202.3: "with lesser mana value": at most one less than the amount.
    ...(filter.manaValueBelow !== undefined
      ? { manaValueLimit: manaValueLimitOf(state, filter.manaValueBelow, ctx) - 1 }
      : {}),
    // CR 105.1, 109.4 (Ringsight): the colors of the permanents "a legendary creature you control" names, now.
    ...(filter.sharesColorWith === undefined
      ? {}
      : { sharedColors: colorsOfMatching(state, filter.sharesColorWith, ctx) }),
    // CR 201.2, 115.1 (Callidus Assassin): "target creature with the same name as this creature": the name the source has now.
    ...(filter.sameNameAsSource === true && ctx.source !== null
      ? sourceNameOf(state, ctx.source)
      : {}),
    // CR 201.2, 607.2a (Extraplanar Lens): the names of the cards the source exiled that are still in exile.
    ...(filter.sameNameAsLinkedExile === true && ctx.source !== null
      ? { linkedExileNames: linkedExileNamesOf(state, ctx.source) }
      : {}),
    attackersOfYou: attackersOfPlayer(state, ctx.controller),
    ...(filter.attackingYou === 'orPlaneswalkers' ||
    (filter.anyOf?.some((m) => m.attackingYou === 'orPlaneswalkers') ?? false)
      ? { attackersOfYouOrPlaneswalkers: attackersOfPlayerOrPlaneswalkers(state, ctx.controller) }
      : {}),
    ...(filter.attackingOpponents === true ||
    (filter.anyOf?.some((m) => m.attackingOpponents === true) ?? false)
      ? { attackersOfOpponents: attackersOfOpponents(state, ctx.controller) }
      : {}),
    ...(filter.attackingOpponents === 'players' ||
    (filter.anyOf?.some((m) => m.attackingOpponents === 'players') ?? false)
      ? { attackersOfOpponentPlayers: attackersOfOpponentPlayers(state, ctx.controller) }
      : {}),
    // CR 508.6: the creatures attacking the one player the trigger is about (`triggerAttackedPlayer`), if still in the game.
    ...(filter.attackingOpponents === 'triggerAttacked' ||
    (filter.anyOf?.some((m) => m.attackingOpponents === 'triggerAttacked') ?? false)
      ? (() => {
          const attacked = ctx.triggerAttacked?.[0];
          return {
            attackersOfTriggerAttacked:
              attacked === undefined || getSeat(state, attacked).hasLost
                ? []
                : attackersOfPlayer(state, attacked),
          };
        })()
      : {}),
    ...((filter.powerLessThanSource === true ||
      filter.powerAtMostSource === true ||
      filter.powerGreaterThanSource === true) &&
    ctx.source !== null
      ? { sourcePower: powerOfObject(state, ctx.source) }
      : {}),
    ...(filter.manaValueX === true || filter.powerX === true || filter.powerAtMostX === true
      ? xFilterContext(state, ctx)
      : {}),
    ...(filter.controller === 'defendingPlayer'
      ? (() => {
          const seat = defendingPlayerOfAbility(state, ctx);
          return seat === null ? {} : { defendingPlayer: seat };
        })()
      : {}),
    ...(filter.controllerDealtDamageBySource === true
      ? { damagedPlayers: damagedBy(state, ctx.source) }
      : {}),
    ...(filter.controllerDealtCombatDamageByAtLeast !== undefined
      ? { combatDamaged: state.turnLog.combatDamaged }
      : {}),
    ...(filter.putFromBattlefieldThisTurn === true
      ? { graveyarded: state.turnLog.graveyarded }
      : {}),
    ...(filter.putIntoGraveyardThisTurn === true
      ? {
          graveyardedAnywhere: [
            ...state.turnLog.graveyarded,
            ...(state.turnLog.graveyardedElsewhere ?? []),
          ],
        }
      : {}),
    ...(filter.discardedOrFromLibraryThisTurn === true
      ? { discardedOrFromLibrary: state.turnLog.discardedOrFromLibrary ?? [] }
      : {}),
    ...(filter.putFromLibraryThisTurn === true
      ? { fromLibrary: state.turnLog.graveyardedFromLibrary ?? [] }
      : {}),
    ...(filter.milledThisTurn === true ? { milled: state.turnLog.milled ?? [] } : {}),
    // CR 121.1 (Sylvan Library): the cards the controller of the ability drew this turn.
    ...(filter.drawnThisTurn === true
      ? {
          drawn: (state.turnLog.drawn ?? [])
            .filter((d) => d.seat === ctx.controller)
            .map((d) => d.object),
        }
      : {}),
    // CR 400.7: "that entered the battlefield under your control this turn" keeps the permanents that came in under the controller of the ability.
    ...(filter.enteredThisTurn === true || filter.notEnteredThisTurn === true
      ? {
          entered: state.turnLog.entered
            .filter(
              (e) => filter.enteredUnderYourControl !== true || e.controller === ctx.controller,
            )
            .map((e) => e.object),
        }
      : {}),
    ...(filter.turnedFaceUpThisTurn === true ? { turnedUp: state.turnLog.turnedUp ?? [] } : {}),
    ...(filter.attackedThisTurn === true || filter.notAttackedThisTurn === true
      ? { attackedObjects: state.turnLog.attackedWith.map((a) => a.object) }
      : {}),
    ...(filter.dealtDamageThisTurn === true
      ? { damagedObjects: state.turnLog.damagedObjects ?? [] }
      : {}),
    // CR 120.3 (Vampiric Dragon): the permanents the source of the ability dealt damage to this turn.
    ...(filter.dealtDamageBySourceThisTurn === true
      ? { damagedBySource: damagedBySource(state, ctx.source) }
      : {}),
    // CR 120.3, 113.7a (Shelob, Child of Ungoliant): the permanents dealt damage this turn, with what each source was and who controlled it as it dealt the damage.
    ...(filter.dealtDamageThisTurnBy !== undefined
      ? { damagedObjectsBy: state.turnLog.damagedObjectsBy ?? [] }
      : {}),
    // CR 120.3 (Otherworldly Escort): the sources that dealt damage to the controller of the ability this turn.
    ...(filter.dealtDamageToYouThisTurn === true
      ? {
          damagedYouBy: (state.turnLog.damagedPlayersBy ?? [])
            .filter((d) => d.player === ctx.controller)
            .map((d) => d.source),
        }
      : {}),
    // CR 607.2a, 400.7 (Lorehold group 2): the cards the source exiled with its linked ability; a source that left the battlefield is a new object with none.
    ...(filter.exiledWithSource === true
      ? { linkedExile: ctx.source === null ? [] : (state.objects[ctx.source]?.linkedExile ?? []) }
      : {}),
    // CR 603.12, 400.7j (Espers to Magicite): the cards the resolution that created the reflexive ability exiled.
    ...(filter.exiledThisWay === true ? { exiledThisWay: ctx.moved ?? [] } : {}),
    // CR 208.1, 603.12, 701.47a (Grishnákh): the Army the amass before the reflexive ability chose, as it is now.
    ...(filter.powerAtMostMoved === true
      ? (() => {
          const first = ctx.moved?.[0];
          const army = first === undefined ? undefined : state.objects[first];
          // CR 608.2h, 113.7a (Nihiloor, ruling 2021-07-23): an object that has left the battlefield is read as it last existed there.
          const power =
            army?.zone === 'battlefield'
              ? derive(state, army).power
              : first === undefined
                ? null
                : (state.lki[first]?.power ?? null);
          return power === null ? {} : { movedPower: power };
        })()
      : {}),
    // D-261: the creature the trigger is about, as it last was (a dies trigger reads the permanent that left, CR 603.10a, 113.7a).
    // CR 205.2a, 701.21a (Braids): "shares a card type with it" after a sacrifice reads the permanent sacrificed first in this resolution, as it last was.
    // CR 205.3m, 113.7a (Titan of Littjara): "shares a creature type with it" of an ability about its own source reads the source, as it is or as it last was.
    // CR 205.3m (Descendants' Path): "shares a creature type with a creature you control" reads the creature types of the controller's creatures on the battlefield.
    ...(readsConvokerTypes(filter)
      ? { convokerSubtypes: convokerSubtypesOf(state, ctx.source) }
      : {}),
    ...(readsControlledType(filter)
      ? { subjectSubtypes: creatureTypesControlled(state, ctx.controller) }
      : readsSharedType(filter)
        ? subjectSubtypesOf(
            state,
            readsSacrificedType(filter)
              ? ctx.sacrificed?.[0]
              : readsTargetType(filter)
                ? (ctx.targets ?? []).find((t) => t.kind === 'object')?.id
                : readsSourceType(filter)
                  ? (ctx.source ?? undefined)
                  : ctx.triggerSubject,
          )
        : {}),
    // CR 205.2a, 607.2a (Semblance Anvil): "shares a card type with the exiled card", read from the cards the source exiled that are still in exile.
    ...(filter.sharesCardTypeWith === 'linkedExile'
      ? { subjectTypes: linkedExileTypes(state, ctx.source) }
      : {}),
  };
  return matchesFilterWith(state, obj, () => describeObject(state, obj), filter, reading);
}

/** The names of the cards in the linked exile of the source that are still in exile (CR 607.2a). */
function linkedExileNamesOf(state: GameState, id: ObjectId): readonly string[] {
  return (state.objects[id]?.linkedExile ?? []).flatMap((card) => {
    const obj = state.objects[card];
    const name = obj?.zone === 'exile' ? describeObject(state, obj).name : undefined;
    return name === undefined ? [] : [name];
  });
}

/** Whether the filter, or one of its `anyOf` members, reads the combat or the source's power (D-120). */
/** The name of the source of the ability being read, as it is now or as it last was (CR 201.2, 113.7a), for `sameNameAsSource`. */
function sourceNameOf(state: GameState, id: ObjectId): { readonly sourceName?: string } {
  const source = objectOrLki(state, id);
  const name = source === null ? undefined : describeObject(state, source).name;
  return name === undefined ? {} : { sourceName: name };
}

function readsGame(f: ObjectFilter): boolean {
  return (
    f.attacking === true ||
    f.notAttacking === true ||
    f.blocking === true ||
    f.blockingAttached === true ||
    f.blockedBySource === true ||
    f.unblocked === true ||
    f.attackingYou !== undefined ||
    f.attackingOpponents !== undefined ||
    f.attackingOrBlocking === true ||
    f.manaValueAtMost !== undefined ||
    f.manaValueBelow !== undefined ||
    f.manaValueAbove !== undefined ||
    f.sameNameAsSource === true ||
    f.sameNameAsLinkedExile === true ||
    f.powerLessThanSource === true ||
    f.powerAtMostSource === true ||
    f.powerGreaterThanSource === true ||
    f.sharesColorWithTriggerMana === true ||
    f.manaValueX === true ||
    f.powerX === true ||
    f.powerAtMostX === true ||
    f.controllerDealtDamageBySource === true ||
    f.controllerDealtCombatDamageByAtLeast !== undefined ||
    f.putFromBattlefieldThisTurn === true ||
    f.putIntoGraveyardThisTurn === true ||
    f.discardedOrFromLibraryThisTurn === true ||
    f.putFromLibraryThisTurn === true ||
    f.milledThisTurn === true ||
    f.drawnThisTurn === true ||
    f.enteredThisTurn === true ||
    f.notEnteredThisTurn === true ||
    f.dealtDamageThisTurn === true ||
    f.dealtDamageBySourceThisTurn === true ||
    f.dealtDamageThisTurnBy !== undefined ||
    f.turnedFaceUpThisTurn === true ||
    f.attackedThisTurn === true ||
    f.notAttackedThisTurn === true ||
    f.dealtDamageToYouThisTurn === true ||
    f.exiledWithSource === true ||
    f.exiledThisWay === true ||
    f.powerAtMostMoved === true ||
    f.sharesCreatureTypeWith !== undefined ||
    f.sharesCardTypeWith !== undefined ||
    f.sharesPermanentTypeWith !== undefined ||
    f.noTypeSharedWithConvokers === true ||
    f.sharesColorWith !== undefined ||
    f.notTriggerCard === true ||
    f.otherThanTriggerSubject === true ||
    f.controller === 'defendingPlayer' ||
    (f.anyOf?.some(readsGame) ?? false)
  );
}

/** Whether the filter, or one of its `anyOf` members, asks for a creature type shared with the trigger's creature (D-261). */
function readsSharedType(f: ObjectFilter): boolean {
  return (
    f.sharesCreatureTypeWith !== undefined ||
    f.sharesCardTypeWith !== undefined ||
    (f.anyOf?.some(readsSharedType) ?? false)
  );
}

/** Whether the filter, or one of its `anyOf` members, asks for a type shared with the permanent an earlier sacrifice sacrificed (Braids, Descendants' Fury). */
function readsSacrificedType(f: ObjectFilter): boolean {
  return (
    f.sharesCardTypeWith === 'sacrificed' ||
    f.sharesCreatureTypeWith === 'sacrificed' ||
    (f.anyOf?.some(readsSacrificedType) ?? false)
  );
}

/** Whether the filter, or one of its `anyOf` members, asks for a card type shared with the target of the ability (`sharesCardTypeWith: 'target'`, Spirit-Sister's Call). */
function readsTargetType(f: ObjectFilter): boolean {
  return f.sharesCardTypeWith === 'target' || (f.anyOf?.some(readsTargetType) ?? false);
}

/** Whether the filter, or one of its `anyOf` members, asks for a creature type shared with a creature its controller controls (Descendants' Path). */
function readsControlledType(f: ObjectFilter): boolean {
  return f.sharesCreatureTypeWith === 'controlled' || (f.anyOf?.some(readsControlledType) ?? false);
}

/** The subtypes of the creatures `seat` controls on the battlefield (CR 205.3m, 702.73a: a changeling has them all, as `derive` says). */
function creatureTypesControlled(state: GameState, seat: SeatId): readonly Subtype[] {
  const out = new Set<Subtype>();
  for (const id of objectsInZone(state, 'battlefield')) {
    const obj = getObject(state, id);
    if (controllerOf(state, obj) !== seat) continue;
    const d = derive(state, obj);
    if (!d.types.includes('creature')) continue;
    for (const s of d.subtypes) out.add(s);
  }
  return [...out];
}

/** The creatures that convoked the spell `source` is, or the permanent it became (CR 702.51c, 608.2h): read from the spell's stack data, else from the permanent. */
function convokersOf(state: GameState, source: ObjectId | null): readonly ObjectId[] {
  const obj = source === null ? null : objectOrLki(state, source);
  return obj?.stack?.convokedBy ?? obj?.convokedBy ?? [];
}

/** The subtypes of the creatures that convoked the resolving spell, each as it is or as it last was (CR 608.2h, 702.73a: a changeling has them all). */
function convokerSubtypesOf(state: GameState, source: ObjectId | null): readonly Subtype[] {
  const out = new Set<Subtype>();
  for (const id of convokersOf(state, source)) {
    const obj = objectOrLki(state, id);
    if (obj === null) continue;
    for (const s of describeObject(state, obj).subtypes) out.add(s);
  }
  return [...out];
}

function readsConvokerTypes(f: ObjectFilter): boolean {
  return f.noTypeSharedWithConvokers === true || (f.anyOf?.some(readsConvokerTypes) ?? false);
}

/** Whether the filter, or one of its `anyOf` members, asks for a creature type shared with the source of the ability (Titan of Littjara). */
function readsSourceType(f: ObjectFilter): boolean {
  return f.sharesCreatureTypeWith === 'source' || (f.anyOf?.some(readsSourceType) ?? false);
}

/** The colors of the permanents on the battlefield that match the filter (`sharesColorWith`, CR 105.1): each color once. */
function colorsOfMatching(
  state: GameState,
  filter: ObjectFilter,
  ctx: SelectContext,
): readonly Color[] {
  const colors = new Set<Color>();
  for (const id of objectsInZone(state, 'battlefield')) {
    const obj = getObject(state, id);
    if (matchesFilter(state, obj, { ...filter, zone: 'battlefield' }, ctx)) {
      for (const c of derive(state, obj).colors) colors.add(c);
    }
  }
  return [...colors];
}

/** The card types of the cards in exile that `source` exiled with its linked ability (CR 205.2a, 607.2a). */
function linkedExileTypes(state: GameState, source: ObjectId | null): readonly CardType[] {
  const ids = source === null ? [] : (state.objects[source]?.linkedExile ?? []);
  return ids.flatMap((id) => {
    const card = state.objects[id];
    return card?.zone === 'exile' ? describeObject(state, card).types : [];
  });
}

/** The subtypes of the object a trigger is about, as it is or as it last was; none known when there is no such object. */
export function subjectSubtypesOf(
  state: GameState,
  subject: ObjectId | undefined,
): { subjectSubtypes?: readonly Subtype[]; subjectTypes?: readonly CardType[] } {
  const obj = subject === undefined ? null : objectOrLki(state, subject);
  if (obj === null) return {};
  const described = describeObject(state, obj);
  return { subjectSubtypes: described.subtypes, subjectTypes: described.types };
}

/** The X of the resolving spell or ability: `ctx.x`, else the source's own stack data (CR 107.3a); none if neither has one. */
function xFilterContext(state: GameState, ctx: SelectContext): { x?: number; xUnannounced?: true } {
  const source = ctx.source === null ? undefined : state.objects[ctx.source];
  // CR 602.2b: while an ability is activated its own object on the stack holds the X announced for it (`stackObject`); `source` is the permanent.
  const own = ctx.stackObject === undefined ? undefined : state.objects[ctx.stackObject];
  const x = ctx.x ?? own?.stack?.x ?? source?.stack?.x;
  if (x !== null && x !== undefined) return { x };
  // CR 107.3a, 602.2b: whether an ability could be activated is asked before its X is announced: any value of X may still be chosen.
  if (ctx.xUnannounced === true) return { xUnannounced: true };
  // CR 601.2b: a spell still in a zone it can be cast from (its card is checked before it is cast) has announced no X yet.
  return source !== undefined && source.zone !== 'stack' && source.zone !== 'battlefield'
    ? { xUnannounced: true }
    : {};
}

/** The players the source dealt combat damage to this turn (D-139, CR 510.2). */
/** The permanents `source` dealt damage to this turn (CR 120.3), by the id they had then. */
export function damagedBySource(state: GameState, source: ObjectId | null): readonly ObjectId[] {
  if (source === null) return [];
  return (state.turnLog.damagedObjectsBy ?? [])
    .filter((d) => d.source === source)
    .map((d) => d.object);
}

function damagedBy(state: GameState, source: ObjectId | null): readonly SeatId[] {
  if (source === null) return [];
  return state.turnLog.combatDamaged.filter((d) => d.source === source).map((d) => d.player);
}

/**
 * The creatures declared as attackers that are in combat (CR 506.4). One that has left the battlefield since is still listed (a creature that dies
 * is not taken out of the combat record), which is how a trigger that looks back in time (CR 603.10a, D-179: "Whenever an attacking creature dies")
 * reads that the creature was attacking as it died; a filter is matched against the object on the battlefield or its last-known information, never
 * against an object in another zone, so a listed creature that is gone matches only as that last-known object.
 */
/** The attackers and the blockers of the combat in progress (CR 506.4, 509.1g, D-229). */
function creaturesInCombat(state: GameState): readonly ObjectId[] {
  return [
    ...(state.combat?.attackers ?? []).map((a) => a.object),
    ...(state.combat?.blocks ?? []).map((b) => b.blocker),
  ];
}

/**
 * The number "mana value X or less, where X is ..." stands for (CR 202.3, D-230): a number, the power of this ability's source or of the permanent the trigger is about (as it is,
 * or as it last was) or the damage that triggered the ability. Anything else is 0 (`validateCard` allows only these).
 */
export function manaValueLimitOf(
  state: GameState,
  amount: NonNullable<ObjectFilter['manaValueAtMost']>,
  ctx: SelectContext,
): number {
  if (typeof amount === 'number') return amount;
  if (amount.kind === 'triggerDamage') return ctx.triggerDamage ?? 0;
  // CR 122.1: the experience counters the controller of the ability has now.
  if (amount.kind === 'experienceCounters') return getSeat(state, ctx.controller).experience ?? 0;
  // CR 119.3, 202.3: "mana value X or less, where X is the amount of life you gained this turn" (Moseo), read from the turn log of the ability's controller.
  if (amount.kind === 'lifeGainedThisTurn')
    return state.turnLog.lifeGainedTotal[ctx.controller] ?? 0;
  // CR 119.3, 202.3 (Betor): "mana value less than or equal to the amount of life you lost this turn", the ability's controller's own.
  if (amount.kind === 'controllerLifeLostThisTurn')
    return getSeat(state, ctx.controller).lifeLostThisTurn;
  // CR 119.3, 202.3 (Abaddon the Despoiler): "mana value X or less, where X is the total amount of life your opponents have lost this turn", the opponents of the controller added up.
  if (amount.kind === 'opponentsLifeLostThisTurn') return opponentsLifeLost(state, ctx.controller);
  // CR 202.3, 601.2h, 614.12 (Mockingbird): "mana value less than or equal to the amount of mana spent to cast ~", asked as the permanent enters: the source is the spell it comes from, still
  // on the stack with the mana it was cast for (0 for a permanent that was not cast, which has no stack data).
  if (amount.kind === 'manaSpent') {
    return manaSpentOf(ctx.source === null ? null : (state.objects[ctx.source] ?? null));
  }
  // CR 107.3m: the X of the spell the permanent that has the ability came from, which the permanent remembers (`castX`), or its last-known information.
  if (amount.kind === 'enteredX') {
    const source =
      ctx.source === null
        ? undefined
        : (state.objects[ctx.source] ?? state.lki[ctx.source]?.object);
    return source?.castX ?? 0;
  }
  // CR 107.3a, 202.3: "a spell with mana value X or less", the X announced for the spell that is resolving.
  if (amount.kind === 'x') {
    const announced = xFilterContext(state, ctx);
    if (announced.x !== undefined) return announced.x;
    // CR 601.2b-c (Profane Command): the modes are chosen before X is announced, so while the spell on the stack has announced no X any value may still be chosen, and a target of a
    // mode is possible when some value of X would let it be chosen (the values offered for X are then those that leave every chosen mode a legal target, `cast.ts`).
    const own = ctx.source === null ? undefined : state.objects[ctx.source];
    if (announced.xUnannounced === true || (own?.zone === 'stack' && own.stack?.x === null)) {
      return Number.POSITIVE_INFINITY;
    }
    return 0;
  }
  if (amount.kind === 'countOf') {
    const owner = amount.filter.owner;
    const countedContext =
      owner === undefined
        ? ctx
        : { ...ctx, owners: resolvePlayers(state, owner, ctx, ctx.targets ?? []) };
    return countMatching(state, amount.filter, countedContext);
  }
  // CR 122.1, 202.3 (Dimension X Pizzasaur): "with mana value less than or equal to the number of counters among permanents you control": the counters of every kind on the permanents the
  // filter names, added together, read as the targets are chosen and again as the ability resolves.
  if (amount.kind === 'aggregate') {
    const zone = amount.filter.zone ?? 'battlefield';
    let total = 0;
    let best = 0;
    for (const id of objectsInZone(state, zone)) {
      const obj = getObject(state, id);
      if (!matchesFilter(state, obj, amount.filter, ctx)) continue;
      // In Search of Greatness (CR 202.3, 208.1, 608.2h): "the greatest mana value among other permanents you control", each permanent as it is now.
      const value =
        amount.stat === 'counters'
          ? amount.counter === undefined
            ? Object.values(obj.counters).reduce((n, c) => n + c, 0)
            : (obj.counters[amount.counter] ?? 0)
          : amount.stat === 'manaValue'
            ? manaValueOfCost(derive(state, obj).manaCost, obj)
            : ((amount.stat === 'power'
                ? derive(state, obj).power
                : derive(state, obj).toughness) ?? 0);
      total += value;
      best = Math.max(best, value);
    }
    // CR 107.1b: a negative total counts as 0.
    return Math.max(0, amount.how === 'greatest' ? best : total);
  }
  // In Search of Greatness (CR 202.3, 608.2h): "1 plus the greatest mana value among other permanents you control", the parts added.
  if (amount.kind === 'sum') {
    return amount.of.reduce<number>((n, part) => n + manaValueLimitOf(state, part, ctx), 0);
  }
  // CR 122.1, 603.10a: "with mana value less than or equal to the number of counters on that creature": the counters the permanent the trigger is about had, as it last was.
  if (amount.kind === 'countersOn' && amount.of.kind === 'triggerSubject') {
    const subject =
      ctx.triggerSubject === undefined ? null : objectOrLki(state, ctx.triggerSubject);
    return countersOfKind(subject?.counters, amount.counter);
  }
  // CR 122.1, 113.7a, 202.3: "mana value equal to the number of charge counters on ~" (Blast Zone): the counters of the permanent with the ability, as it is or as it last was (it was
  // sacrificed as a cost).
  if (amount.kind === 'countersOn' && amount.of.kind === 'this') {
    const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
    return countersOfKind(source?.counters, amount.counter);
  }
  // CR 208.1, 608.2h (Minn, Wily Illusionist): "less than or equal to that creature's power": the permanent the trigger is about, as it is or as it last was.
  if (amount.kind === 'powerOf' && amount.of.kind === 'triggerSubject') {
    if (ctx.triggerSubject === undefined) return 0;
    const live = state.objects[ctx.triggerSubject];
    const power =
      live?.zone === 'battlefield'
        ? derive(state, live).power
        : (state.lki[ctx.triggerSubject]?.power ?? null);
    return Math.max(0, power ?? 0);
  }
  if (amount.kind === 'powerOf' && amount.of.kind === 'this' && ctx.source !== null) {
    return Math.max(0, powerOfObject(state, ctx.source) ?? 0);
  }
  // CR 608.2h, 202.3 (Calamity of the Titans): "mana value less than the revealed card's mana value": what the spell kept of the card its additional cost revealed.
  if (amount.kind === 'revealedCard') {
    const spell = ctx.source === null ? null : objectOrLki(state, ctx.source);
    const revealed = spell?.stack?.revealedCard;
    return revealed === undefined
      ? 0
      : amount.stat === 'manaValue'
        ? revealed.manaValue
        : revealed.power;
  }
  // CR 702.53a, 202.3 (Transmute): "with the same mana value as the discarded card": the mana value of the source of this ability, as it is or as it last was (a card discarded
  // as a cost is in the graveyard as a new object, CR 400.7, so the ability reads what it was in the hand).
  if (amount.kind === 'manaValueOf' && amount.of.kind === 'this') {
    if (ctx.source === null) return 0;
    const live = state.objects[ctx.source];
    const cost = live
      ? derive(state, live).manaCost
      : (state.lki[ctx.source]?.characteristics.manaCost ?? null);
    return manaValueOfCost(cost, live ?? state.lki[ctx.source]?.object);
  }
  // CR 603.12, 202.3 (Jailbreak): "with equal or lesser mana value" than the permanent the effect before the reflexive ability put onto the battlefield, as it is or as it last was.
  if (amount.kind === 'manaValueOf' && amount.of.kind === 'moved') {
    const first = ctx.moved?.[0];
    if (first === undefined) return 0;
    const live = state.objects[first];
    const cost =
      live?.zone === 'battlefield'
        ? derive(state, live).manaCost
        : (state.lki[first]?.characteristics.manaCost ?? null);
    return manaValueOfCost(cost, live ?? state.lki[first]?.object);
  }
  // CR 603.3d, 202.3: the mana value of the spell that caused the trigger, as it is on the stack (or as it last was).
  if (amount.kind === 'manaValueOf' && ctx.triggerSubject !== undefined) {
    const live = state.objects[ctx.triggerSubject];
    const cost = live
      ? derive(state, live).manaCost
      : (state.lki[ctx.triggerSubject]?.characteristics.manaCost ?? null);
    return manaValueOfCost(cost, live ?? state.lki[ctx.triggerSubject]?.object);
  }
  return 0;
}

/** The creatures blocking the permanent `source` (an Equipment or an Aura) is attached to (CR 509.1g, 301.5): none with the source attached to nothing or out of combat. */
function blockersOfAttached(state: GameState, source: ObjectId | null): readonly ObjectId[] {
  const attachedTo = source === null ? null : (objectOrLki(state, source)?.attachedTo ?? null);
  if (attachedTo === null) return [];
  return (state.combat?.blocks ?? [])
    .filter((b) => b.attacker === attachedTo)
    .map((b) => b.blocker);
}

function attackingCreatures(state: GameState): readonly ObjectId[] {
  return (state.combat?.attackers ?? []).map((a) => a.object);
}

/**
 * The creatures attacking `seat` as a player (CR 508.1b, D-131): declared as attackers with that player as their
 * attack target, still on the battlefield and in combat. One attacking a planeswalker or battle they protect is not.
 */
function attackersOfPlayer(state: GameState, seat: SeatId): readonly ObjectId[] {
  return (state.combat?.attackers ?? [])
    .filter((a) => a.target.kind === 'player' && a.target.seat === seat)
    .map((a) => a.object);
}

/**
 * The creatures attacking `seat` as a player or a planeswalker `seat` controls (CR 508.1b, 506.3): the attack target is that player, or a planeswalker permanent controlled
 * by them (a battle is not one). The planeswalker is read through layers (CR 613) and its controller through `controllerOf`.
 */
function attackersOfPlayerOrPlaneswalkers(state: GameState, seat: SeatId): readonly ObjectId[] {
  return (state.combat?.attackers ?? [])
    .filter((a) => {
      if (a.targetGone === true) return false;
      if (a.target.kind === 'player') return a.target.seat === seat;
      const attacked = state.objects[a.target.object];
      return (
        attacked !== undefined &&
        derive(state, attacked).types.includes('planeswalker') &&
        controllerOf(state, attacked) === seat
      );
    })
    .map((a) => a.object);
}

/**
 * The creatures attacking an opponent of `seat` as a player, or a planeswalker or battle controlled or protected by one (CR 508.1b, 506.3, D-218): in combat,
 * whose target is still there.
 */
function attackersOfOpponents(state: GameState, seat: SeatId): readonly ObjectId[] {
  const opponents = opponentsOf(state, seat);
  return (state.combat?.attackers ?? [])
    .filter((a) => {
      if (a.targetGone === true) return false;
      if (a.target.kind === 'player') return opponents.includes(a.target.seat);
      const attacked = state.objects[a.target.object];
      return attacked !== undefined && a.defender !== undefined && opponents.includes(a.defender);
    })
    .map((a) => a.object);
}

/** The creatures attacking an opponent of `seat` as a player (CR 508.1b, D-650): a creature at a planeswalker or battle is not. */
function attackersOfOpponentPlayers(state: GameState, seat: SeatId): readonly ObjectId[] {
  const opponents = opponentsOf(state, seat);
  return (state.combat?.attackers ?? [])
    .filter((a) => a.target.kind === 'player' && opponents.includes(a.target.seat))
    .map((a) => a.object);
}

/** The power an object has now, or had when it last existed; null for an object with none. */
export function powerOfObject(state: GameState, id: ObjectId): number | null {
  const live = state.objects[id];
  return live === undefined ? (state.lki[id]?.power ?? null) : derive(state, live).power;
}

/** CR 205.3m: the creature types an object has now, or had when it last existed (the subtypes that are creature types). */
export function creatureTypesOfObject(state: GameState, id: ObjectId): readonly string[] {
  const live = state.objects[id];
  const subtypes =
    live === undefined
      ? (state.lki[id]?.characteristics.subtypes ?? [])
      : derive(state, live).subtypes;
  return subtypes.filter((s) => CREATURE_TYPES.some((c) => sameCreatureType(c, s)));
}

/** CR 205.3m (Secret Tunnel): the lists of creature types have one type in common (a lone list shares with itself when it has any). */
export function shareACreatureType(lists: readonly (readonly string[])[]): boolean {
  const [first, ...rest] = lists;
  if (first === undefined) return true;
  return first.some((type) => rest.every((list) => list.some((t) => sameCreatureType(t, type))));
}

function toughnessOfObject(state: GameState, id: ObjectId): number | null {
  const live = state.objects[id];
  return live === undefined ? (state.lki[id]?.toughness ?? null) : derive(state, live).toughness;
}

/**
 * The `countOf` amount (D-095): how many objects in the filter's zone match it, now. The zone is the
 * battlefield unless the filter says otherwise (or names a stack kind), as everywhere.
 */
export function countMatching(state: GameState, filter: ObjectFilter, ctx: SelectContext): number {
  const zone = filter.zone ?? (filter.stackKind ? 'stack' : 'battlefield');
  let count = 0;
  for (const id of objectsInZone(state, zone)) {
    if (id === ctx.excluded) continue;
    if (matchesFilter(state, getObject(state, id), filter, ctx)) count += 1;
  }
  return count;
}

/**
 * Whether protection from being targeted lets a spell or ability controlled by `controller` target
 * `obj`. CR 702.18a (Shroud): a permanent with shroud can't be the target of any spell or ability.
 * CR 702.11b (Hexproof): a permanent with hexproof can't be the target of spells or abilities its
 * controller's opponents control. Both are static abilities of permanents (CR 113.6), so a card on
 * the stack or in any other zone is unaffected. Read through `derive`, so granted keywords count.
 * Target legality is the one place this is checked: choosing targets (CR 601.2c, 603.3d) and
 * checking them again on resolution (CR 608.2b) both go through `legalTargets`.
 */
export function canBeTargetedBy(
  state: GameState,
  obj: GameObject,
  controller: SeatId,
  source: ObjectId | null = null,
): boolean {
  // CR 115.1 (Dennick, Pious Apprentice): "Cards in graveyards can't be the targets of spells or abilities": a permanent with that static ability, whoever controls it.
  if (obj.zone === 'graveyard') return !graveyardCardsAreUntargetable(state);
  if (obj.zone !== 'battlefield') return true;
  // CR 702.16b (D-229): protection from a color: the spells and abilities of a source of that color can't target it.
  if (hasProtectionFrom(state, obj, source)) return false;
  // CR 115.1, 303.4b (Shielding Plax): an Aura or Equipment attached to it says the opponents of the Aura's controller can't target it.
  if (attachmentForbidsTargeting(state, obj, controller)) return false;
  const abilities = derive(state, obj).abilities;
  if (abilitiesHaveKeyword(abilities, 'shroud')) return false;
  // CR 115.1, 105.2 (Gaea's Revenge): "can't be the target of nongreen spells or abilities from nongreen sources".
  if (sourceStopped(state, obj, abilities, controller, source)) return false;
  if (controllerOf(state, obj) === controller) return true;
  // CR 702.11e (Nowhere to Run): as though it had no hexproof, "hexproof from" included.
  if (losesHexproofAndWard(state, obj)) return true;
  if (abilitiesHaveKeyword(abilities, 'hexproof')) return false;
  // CR 702.11d, 113.7 (Volatile Stormdrake): hexproof from activated and triggered abilities: a spell may still target it.
  if (
    !isSpellSource(state, source) &&
    abilities.some(
      (a) =>
        a.kind === 'keyword' && a.keyword.kind === 'hexproofFrom' && a.keyword.abilities === true,
    )
  ) {
    return false;
  }
  // CR 702.11d (Veil of Summer): hexproof from a color stops a spell of that color, or an ability of a source of that color, an opponent controls.
  const from = abilities.flatMap((a) =>
    a.kind === 'keyword' && a.keyword.kind === 'hexproofFrom' ? a.keyword.colors : [],
  );
  const colors = sourceColors(state, source);
  // Dragonfire Blade (CR 702.11d, 105.2a): a monocolored source has exactly one color.
  const monocolored = abilities.some(
    (a) => a.kind === 'keyword' && a.keyword.kind === 'hexproofFrom' && a.keyword.monocolored,
  );
  if (monocolored && colors.length === 1) return false;
  // CR 702.11d, 105.2b (Sphinx of the Guildpact): a multicolored source has two or more colors.
  const multicolored = abilities.some(
    (a) => a.kind === 'keyword' && a.keyword.kind === 'hexproofFrom' && a.keyword.multicolored,
  );
  if (multicolored && colors.length >= 2) return false;
  return !colors.some((c) => from.includes(c));
}

/**
 * Whether the source of a targeting is a spell: a spell on the stack, or a card being offered as one from another zone (an instant, a sorcery or an Aura card; a card of another type
 * that targets from outside the battlefield does so with an ability).
 */
function isSpellSource(state: GameState, source: ObjectId | null): boolean {
  const obj = source === null ? undefined : state.objects[source];
  if (obj === undefined || obj.zone === 'battlefield') return false;
  if (obj.zone === 'stack') return obj.stack?.kind === 'spell';
  const d = derive(state, obj);
  return d.types.includes('instant') || d.types.includes('sorcery') || d.subtypes.includes('Aura');
}

/**
 * Whether `obj` has `cantBeTargetedBySources` and the spell or ability of `controller` with `source` is one it names (CR 115.1, 105.2). A source on the stack is a spell; any other
 * source is the permanent (or card) an ability comes from.
 */
function sourceStopped(
  state: GameState,
  obj: GameObject,
  abilities: readonly Ability[],
  controller: SeatId,
  source: ObjectId | null,
): boolean {
  const isSpell = source !== null && state.objects[source]?.zone === 'stack';
  for (const a of abilities) {
    if (a.kind !== 'static' || a.static.kind !== 'cantBeTargetedBySources') continue;
    if (a.static.opponentsOnly === true && controllerOf(state, obj) === controller) continue;
    const quality = isSpell ? a.static.spells : a.static.abilities;
    if (quality === undefined) continue;
    const colors = sourceColors(state, source);
    if (quality.colors !== undefined && !quality.colors.some((c) => colors.includes(c))) continue;
    if (quality.notColors?.some((c) => colors.includes(c)) === true) continue;
    const types = sourceTypes(state, source);
    if (quality.types !== undefined && !quality.types.some((t) => types.includes(t))) continue;
    return true;
  }
  return false;
}

/** Whether a permanent attached to `obj` has `attachedCantBeTargetedByOpponents` and `controller` is not its controller (CR 115.1, 303.4b; "your opponents" is read from the Aura, CR 109.5). */
function attachmentForbidsTargeting(
  state: GameState,
  obj: GameObject,
  controller: SeatId,
): boolean {
  return state.battlefield.some((id) => {
    const att = state.objects[id];
    return (
      att !== undefined &&
      att.attachedTo === obj.id &&
      controllerOf(state, att) !== controller &&
      mayHaveStatic(state, att, 'attachedCantBeTargetedByOpponents') &&
      derive(state, att).abilities.some(
        (a) => a.kind === 'static' && a.static.kind === 'attachedCantBeTargetedByOpponents',
      )
    );
  });
}

/**
 * Whether `obj` is a creature that an opponent of its controller treats as having no hexproof and no ward (`opposingCreaturesLoseHexproofAndWard`, Nowhere to Run): some permanent with that static
 * ability is controlled by another player than the creature's controller.
 */
export function losesHexproofAndWard(state: GameState, obj: GameObject): boolean {
  if (obj.zone !== 'battlefield') return false;
  const owner = controllerOf(state, obj);
  const stripped = state.battlefield.some((id) => {
    const source = state.objects[id];
    return (
      source !== undefined &&
      controllerOf(state, source) !== owner &&
      mayHaveStatic(state, source, 'opposingCreaturesLoseHexproofAndWard') &&
      derive(state, source).abilities.some(
        (a) => a.kind === 'static' && a.static.kind === 'opposingCreaturesLoseHexproofAndWard',
      )
    );
  });
  return stripped && derive(state, obj).types.includes('creature');
}

/** Whether a permanent on the battlefield says that cards in graveyards can't be the targets of spells or abilities (CR 115.1, 604.1), read from the abilities it has now. */
function graveyardCardsAreUntargetable(state: GameState): boolean {
  return state.battlefield.some((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      mayHaveStatic(state, obj, 'graveyardCardsCantBeTargeted') &&
      derive(state, obj).abilities.some(
        (a) => a.kind === 'static' && a.static.kind === 'graveyardCardsCantBeTargeted',
      )
    );
  });
}

/** Every legal target for one target slot, in a deterministic order (CR 115.4 for "any target"). */
export function legalTargets(
  state: GameState,
  spec: TargetSpec,
  ctx: SelectContext,
): ChosenTarget[] {
  const targets = legalTargetsOf(state, spec, ctx);
  // CR 115.1, 601.2c (V.A.T.S.): the toughness each object has now, for the slot of targets of equal toughness.
  const withToughness =
    spec.equalToughness === true
      ? targets.map((t) =>
          t.kind === 'object' ? { ...t, toughness: toughnessOfObject(state, t.id) ?? 0 } : t,
        )
      : targets;
  // CR 115.1, 205.3m (Secret Tunnel): the creature types each object has now, for the slot of targets that share one.
  const withTypes =
    spec.shareCreatureType === true
      ? withToughness.map((t) =>
          t.kind === 'object' ? { ...t, creatureTypes: creatureTypesOfObject(state, t.id) } : t,
        )
      : withToughness;
  // CR 202.3 (Rampaging Yao Guai): the mana value each object has now, for the total of the targets chosen.
  const withManaValue =
    spec.totalManaValueAtMost === undefined && spec.differentManaValues !== true
      ? withTypes
      : withTypes.map((t) =>
          t.kind === 'object' ? { ...t, manaValue: manaValueOfObject(state, t.id) } : t,
        );
  if (spec.totalPowerAtMost === undefined) return withManaValue;
  // CR 208.1 (Reunion of the House): the power each object has now, for the total of the targets chosen.
  return withManaValue.map((t) =>
    t.kind === 'object' ? { ...t, power: powerOfObject(state, t.id) ?? 0 } : t,
  );
}

/** The mana value an object has now (CR 202.3), 0 for one that is gone; a token or a copy counts as its own characteristics (CR 111.4, 707.2). */
function manaValueOfObject(state: GameState, id: ObjectId): number {
  const live = state.objects[id];
  return live === undefined ? 0 : manaValueOfCost(derive(state, live).manaCost, live);
}

function ownerOfSource(state: GameState, source: ObjectId | null): SeatId | undefined {
  if (source === null) return undefined;
  return (state.objects[source] ?? state.lki[source]?.object)?.owner;
}

function legalTargetsOf(state: GameState, spec: TargetSpec, ctx: SelectContext): ChosenTarget[] {
  const out: ChosenTarget[] = [];
  const specId = spec.id;
  const playersFor = (filter: PlayerFilter, moreThan?: PlayerStat): ChosenTarget[] =>
    seatsInOrder(state, ctx.controller)
      .filter(
        (s) =>
          filter === 'any' ||
          filter === 'otherThanTriggerPlayer' ||
          filter === 'opponentOfTriggerPlayer' ||
          filter === 'otherThanSourceOwner' ||
          s !== ctx.controller,
      )
      // CR 108.3, 115.1 (Crown of Doom): "other than ~'s owner": the owner of the source, or of it as it last was.
      .filter((s) => filter !== 'otherThanSourceOwner' || s !== ownerOfSource(state, ctx.source))
      // CR 102.2, 115.1 (Oath of Druids): an opponent of the player the trigger is about, with more of the stat than that player has now.
      .filter(
        (s) =>
          filter !== 'opponentOfTriggerPlayer' ||
          (ctx.triggerPlayer !== undefined &&
            s !== ctx.triggerPlayer &&
            (moreThan === undefined ||
              playerStatOf(state, s, moreThan) > playerStatOf(state, ctx.triggerPlayer, moreThan))),
      )
      // CR 115.1, 603.2 (The Lord of Pain): "another target player": every player but the one the trigger is about, none when it is about no player.
      .filter(
        (s) =>
          filter !== 'otherThanTriggerPlayer' ||
          (ctx.triggerPlayer !== undefined && s !== ctx.triggerPlayer),
      )
      // CR 115.1, 500.1 (Cmdr. Troi): "target opponent whose turn it is": the opponent who is the active player, so no one on the controller's own turn.
      .filter((s) => filter !== 'opponentWhoseTurn' || s === state.turn.activeSeat)
      // CR 702.11b (D-149): "You have hexproof": the opponents of that player can't target them.
      // CR 702.16b (D-376): "You have protection from the chosen card type": a source of that type can't target them.
      .filter((s) => playerCanBeTargetedBy(state, s, ctx.controller, ctx.source))
      .map((seat) => ({ kind: 'player' as const, seat, specId }));

  if (spec.what.kind === 'player') {
    return playersFor(spec.what.filter, spec.what.moreThanTriggerPlayer);
  }
  if (spec.what.kind === 'playerOrObject') {
    // CR 115.1 (D-200): "target player or planeswalker": the permanents the filter matches, then the players.
    for (const id of objectsInZone(state, 'battlefield')) {
      const obj = getObject(state, id);
      if (
        matchesFilter(state, obj, spec.what.filter, ctx) &&
        canBeTargetedBy(state, obj, ctx.controller, ctx.source)
      ) {
        out.push({ kind: 'object', id, specId });
      }
    }
    return [...out, ...playersFor(spec.what.player)];
  }
  if (spec.what.kind === 'objectOrGraveyardCard') {
    // CR 115.1 (D-270): "other target creatures from the battlefield and/or creature cards from graveyards": the permanents the filter matches, then the cards
    // of any graveyard the card filter matches. Protection from being targeted is a permanent's alone (`canBeTargetedBy`).
    const { filter: permanents, card: cards } = spec.what;
    for (const [filter, zone] of [
      [permanents, 'battlefield'],
      [cards, 'graveyard'],
    ] as const) {
      for (const id of objectsInZone(state, zone)) {
        const obj = getObject(state, id);
        if (
          matchesFilter(state, obj, { ...filter, zone }, ctx) &&
          canBeTargetedBy(state, obj, ctx.controller, ctx.source)
        ) {
          out.push({ kind: 'object', id, specId });
        }
      }
    }
    return out;
  }
  if (spec.what.kind === 'permanentOrSuspendedCard') {
    // CR 115.1, 702.62b (Clockspinning): the permanents, then the suspended cards of every player.
    for (const id of objectsInZone(state, 'battlefield')) {
      if (canBeTargetedBy(state, getObject(state, id), ctx.controller, ctx.source)) {
        out.push({ kind: 'object', id, specId });
      }
    }
    for (const id of allSuspendedCards(state)) out.push({ kind: 'object', id, specId });
    return out;
  }
  if (spec.what.kind === 'objectOrSpell') {
    // CR 115.1 (issue 81): "target spell or creature": the permanents the filter matches, then the spells on the stack the spell filter matches. A spell never targets itself
    // while it is being put on the stack.
    const { filter: permanents, spell: spells, card: cards } = spec.what;
    for (const [filter, zone] of [
      [permanents, 'battlefield'],
      [spells, 'stack'],
      // CR 115.1, 404.1 (Endless Detour): "or card in a graveyard": the cards of any graveyard the card filter matches.
      ...(cards === undefined ? [] : [[cards, 'graveyard'] as const]),
    ] as const) {
      for (const id of objectsInZone(state, zone)) {
        const obj = getObject(state, id);
        if (obj.zone === 'stack' && (id === ctx.source || id === ctx.stackObject)) continue;
        if (
          matchesFilter(state, obj, { ...filter, zone }, ctx) &&
          canBeTargetedBy(state, obj, ctx.controller, ctx.source)
        ) {
          out.push({ kind: 'object', id, specId });
        }
      }
    }
    return out;
  }
  if (spec.what.kind === 'anyTarget') {
    // CR 115.4: any target is a creature, player, planeswalker or battle.
    for (const id of state.battlefield) {
      const obj = getObject(state, id);
      const types = derive(state, obj).types;
      if (
        (types.includes('creature') ||
          types.includes('planeswalker') ||
          types.includes('battle')) &&
        canBeTargetedBy(state, obj, ctx.controller, ctx.source) &&
        // CR 115.1, 109.1 (Red Hulk): "any other target" is not the permanent with the ability.
        !(spec.what.other === true && ctx.source !== null && obj.id === ctx.source) &&
        // CR 115.1 (Wrathful Raptors): "any target that isn't a Dinosaur".
        (spec.what.excluding === undefined ||
          !matchesFilter(state, obj, { ...spec.what.excluding, zone: 'battlefield' }, ctx))
      ) {
        out.push({ kind: 'object', id, specId });
      }
    }
    return [...out, ...playersFor('any')];
  }
  const filter = spec.what.filter;
  const zone = filter.zone ?? (filter.stackKind ? 'stack' : 'battlefield');
  // CR 702.140a (Mutate): a slot the engine makes itself may name the owner of its objects ("a non-Human creature with the same owner as this spell"); card text never does (`validateCard`).
  const ownedCtx =
    filter.owner === undefined || specId !== MUTATE_TARGET_ID
      ? ctx
      : { ...ctx, owners: resolvePlayers(state, filter.owner, ctx, ctx.targets ?? []) };
  for (const id of objectsInZone(state, zone)) {
    const obj = getObject(state, id);
    // A spell or ability on the stack never targets itself while it is being put there.
    if (obj.zone === 'stack' && (id === ctx.source || id === ctx.stackObject)) continue;
    const matchingContext =
      filter.manaValueAtMost === undefined && filter.manaValueBelow === undefined
        ? ownedCtx
        : {
            ...ownedCtx,
            targets: [...(ctx.targets ?? []), { kind: 'object' as const, id, specId }],
          };
    if (
      matchesFilter(state, obj, filter, matchingContext) &&
      canBeTargetedBy(state, obj, ctx.controller, ctx.source)
    ) {
      // CR 115.1, 109.4, 608.2b (Breaking of the Fellowship): "another target creature that player controls": once the targets are chosen, the target stays legal only while the
      // controller of the target of the slot named still controls it (a target that left the battlefield leaves the rule nothing to compare: that one is illegal by itself).
      if (spec.sameControllerAs !== undefined) {
        const named = (ctx.targets ?? []).find(
          (t) => t.kind === 'object' && t.specId === spec.sameControllerAs,
        );
        if (named?.kind === 'object') {
          const first = state.objects[named.id];
          if (first !== undefined && first.zone === 'battlefield') {
            if (controllerOf(state, first) !== controllerOf(state, obj)) continue;
          }
        }
      }
      // D-149: a slot with one target for each opponent says whose each target is.
      // Hylda group 3: "with different controllers" says whose each target is as well.
      // CR 115.1, 608.2b: cards "from their graveyard": the graveyard of the player an earlier slot names. Once the targets are chosen (as the spell or ability
      // resolves, `stillLegalTargets`) only that player's cards stay legal; while they are being chosen the owner is the group `targetAnswerError` reads.
      if (spec.ownedByTarget !== undefined) {
        const named = (ctx.targets ?? []).find(
          (t) => t.kind === 'player' && t.specId === spec.ownedByTarget,
        );
        if (named?.kind === 'player' && named.seat !== obj.owner) continue;
        out.push({ kind: 'object', id, specId, group: obj.owner });
        continue;
      }
      out.push(
        spec.onePerOpponent === true ||
          spec.differentControllers === true ||
          spec.singleGraveyard === true
          ? {
              kind: 'object',
              id,
              specId,
              // A card in a graveyard is its owner's (CR 404.1, 108.3): one target for each owner.
              group: obj.zone === 'graveyard' ? obj.owner : controllerOf(state, obj),
            }
          : { kind: 'object', id, specId },
      );
    }
  }
  return out;
}

export function targetBounds(spec: TargetSpec): { min: number; max: number } {
  // D-149: "for each opponent, up to one target ... that player controls": none at least, one for each opponent at most (the decision
  // narrows `max` to the opponents in the game, `targetChoiceSpecs`).
  if (spec.onePerOpponent === true) {
    return { min: spec.min ?? 0, max: spec.max ?? Number.MAX_SAFE_INTEGER };
  }
  // D-386: "X target creature cards": as many as the announced X, which is 0 until it is (a spell is castable with X = 0, so the slot is no obstacle to
  // casting it); `targetChoiceSpecs` fixes the number once X is known.
  if (spec.countX === true) return { min: 0, max: Number.MAX_SAFE_INTEGER };
  // CR 702.33c, 601.2c (Comet Storm): one target and one more for each kick; a spell is castable unkicked, so the slot needs one for the cast to be possible, and
  // `targetChoiceSpecs` fixes the number once the kicks are announced.
  if (spec.countKicks === true) return { min: 1, max: Number.MAX_SAFE_INTEGER };
  // CR 107.3c, 602.2b (Endurance Bobblehead): "up to X target creatures, where X is the number of ...": none at least; the number is fixed as an ability is activated or put on the stack,
  // when `upToAmount` is written as the bounds the slot has this time.
  if (spec.upToAmount !== undefined) return { min: 0, max: Number.MAX_SAFE_INTEGER };
  // D-234: "any number of target creatures": none at least; as many as there are legal targets at most (the decision narrows `max`, `targetChoiceSpecs`).
  if (spec.anyNumber === true) return { min: 0, max: Number.MAX_SAFE_INTEGER };
  // D-145: "any number of target creatures" with a division: none at least, and as many as the total allows (CR 601.2d).
  if (spec.divide !== undefined) {
    return { min: spec.min ?? 0, max: spec.max ?? Number.MAX_SAFE_INTEGER };
  }
  const min = spec.min ?? 1;
  return { min, max: spec.max ?? min };
}

export function sameTarget(a: ChosenTarget, b: ChosenTarget): boolean {
  if (a.specId !== b.specId || a.kind !== b.kind) return false;
  return a.kind === 'object' ? a.id === (b as typeof a).id : a.seat === (b as typeof a).seat;
}

/** CR 608.2b: which of the chosen targets are still legal as the spell or ability resolves. */
export function stillLegalTargets(
  state: GameState,
  specs: readonly TargetSpec[],
  chosen: readonly ChosenTarget[],
  ctx: SelectContext,
): ChosenTarget[] {
  const legalBySpec = new Map<string, ChosenTarget[]>();
  for (const spec of specs) {
    legalBySpec.set(spec.id, legalTargets(state, spec, { ...ctx, targets: chosen }));
  }
  const legal = chosen.filter((t) =>
    (legalBySpec.get(t.specId) ?? []).some(
      (l) =>
        sameTarget(l, t) &&
        // CR 608.2b, 109.4 (Decoy Gambit): "that player controls" is read again on resolution: a target of a slot with one target for each opponent that has changed controller since it was
        // chosen is no longer a creature that player controls, so it is illegal.
        // Magus of the Arena (CR 608.2b, 109.4): a target an opponent chose among their own permanents is legal only while that player controls it.
        !(
          specs.find((s) => s.id === t.specId)?.chosenByOpponentControlling === true &&
          t.kind === 'object' &&
          t.group !== undefined &&
          state.objects[t.id] !== undefined &&
          controllerOf(state, state.objects[t.id] as GameObject) !== t.group
        ) &&
        !(
          specs.find((s) => s.id === t.specId)?.onePerOpponent === true &&
          l.kind === 'object' &&
          t.kind === 'object' &&
          t.group !== undefined &&
          l.group !== t.group
        ),
    ),
  );
  // CR 608.2b, 208.1 (Reunion of the House): the total power of the targets of a slot is read again now; if it is more than the limit the whole selection is illegal.
  return legal.filter((t) => {
    const slot = specs.find((s) => s.id === t.specId);
    // CR 608.2b, 205.3m (Secret Tunnel): "share a creature type" is read again now, with every target chosen for the slot: one that has left counts with the creature types it last
    // had (ruling 2025-10-02); when they no longer share one, the targets still legal are all illegal.
    if (slot?.shareCreatureType === true) {
      const lists = chosen
        .filter((o) => o.specId === t.specId)
        .map((o) => (o.kind === 'object' ? creatureTypesOfObject(state, o.id) : []));
      if (!shareACreatureType(lists)) return false;
    }
    // CR 608.2b (V.A.T.S.): "equal toughness" is read again now; the targets still legal that no longer all have the same toughness are all illegal (a lone target always is equal).
    if (slot?.equalToughness === true) {
      const toughnesses = legal
        .filter((o) => o.specId === t.specId)
        .map((o) => (o.kind === 'object' ? toughnessOfObject(state, o.id) : null));
      if (toughnesses.some((n) => n !== toughnesses[0])) return false;
    }
    // CR 608.2b, 202.3 (Rampaging Yao Guai): "with total mana value X or less" is read again now, with the X the ability was put on the stack with.
    if (slot?.totalManaValueAtMost !== undefined) {
      const manaLimit = manaValueLimitOf(state, slot.totalManaValueAtMost, ctx);
      const manaTotal = legal
        .filter((o) => o.specId === t.specId)
        .reduce((sum, o) => sum + (o.kind === 'object' ? manaValueOfObject(state, o.id) : 0), 0);
      if (manaTotal > manaLimit) return false;
    }
    const limit = slot?.totalPowerAtMost;
    if (limit === undefined) return true;
    const total = legal
      .filter((o) => o.specId === t.specId)
      .reduce((sum, o) => sum + (o.kind === 'object' ? (powerOfObject(state, o.id) ?? 0) : 0), 0);
    return total <= limit;
  });
}

function targetObjects(refId: string, targets: readonly ChosenTarget[]): ObjectId[] {
  return targets.flatMap((t) => (t.kind === 'object' && t.specId === refId ? [t.id] : []));
}

/** Resolves an object selector to ids. `targets` are the targets that are still legal. */
export function resolveObjects(
  state: GameState,
  selector: ObjectSelector,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): ObjectId[] {
  switch (selector.kind) {
    case 'this':
    case 'thisSpell':
      return ctx.source === null ? [] : [ctx.source];
    case 'target':
      return targetObjects(selector.id, targets);
    case 'chosen':
      return [...(ctx.chosenObjects?.[selector.id] ?? [])];
    case 'boundObjects':
      // D-639 (CR 603.7c, 400.7): the objects a delayed ability was created about that are still those objects on the battlefield.
      // D-662 (CR 400.7): a card the ability was made about in exile (`zone` 'exile'), found only while it is still that object there.
      return selector.ids.filter(
        (id) =>
          state.objects[id]?.zone === (selector.zone === undefined ? 'battlefield' : selector.zone),
      );
    case 'moved':
      // CR 400.7j: the new object, found through the effect that moved the old one (CR 400.7).
      return [...(ctx.moved ?? [])];
    case 'movedMatching':
      // CR 608.2c, 400.7j: "all creature cards milled this way": of the objects moved, those the filter matches.
      return (ctx.moved ?? []).filter((id) => {
        const obj = state.objects[id];
        return (
          obj !== undefined &&
          matchesFilter(
            state,
            obj,
            { ...selector.filter, zone: obj.zone },
            { controller: ctx.controller, source: ctx.source },
          )
        );
      });
    case 'movedFrom':
      // CR 608.2h, 113.7a: the objects the earlier move effects of this resolution moved, by the ids they had where they were: gone now, so a value of them is read from last-known information.
      return [...(ctx.movedFrom ?? [])];
    case 'putIntoGraveyardThisWay':
      // CR 608.2c, 400.7: the permanents the `destroy` effects of this resolution destroyed that are now in a graveyard (a replacement effect may have exiled one instead), by their old ids.
      return (ctx.thisWay?.destroyedObjects ?? []).filter(
        (id) => successorsOf(state, id, (o) => o.zone === 'graveyard').length > 0,
      );
    case 'putCountersOn': {
      // CR 608.2c: the objects the `addCounters` effects of this resolution put counters on (of the kind the text names, when it names one), each once.
      const byKind = ctx.thisWay?.countersPutOn ?? {};
      const kinds = selector.counter === undefined ? Object.keys(byKind) : [selector.counter];
      return [...new Set(kinds.flatMap((kind) => byKind[kind] ?? []))];
    }
    case 'tappedThisWay':
      // CR 608.2c, 701.26a (Urge to Feed): the permanents the `tap` effects of this resolution tapped, still the same objects on the battlefield.
      return (ctx.thisWay?.tappedObjects ?? []).filter(
        (id) => state.objects[id]?.zone === 'battlefield',
      );
    case 'combatPartners': {
      // CR 509.1g, 509.1h: the blockers of the creature and the attackers it blocks, those still on the battlefield, each once.
      const partners = new Set<ObjectId>();
      for (const id of resolveObjects(state, selector.of, ctx, targets)) {
        for (const b of state.combat?.blocks ?? []) {
          if (b.attacker === id) partners.add(b.blocker);
          if (b.blocker === id) partners.add(b.attacker);
        }
      }
      return [...partners].filter((id) => state.objects[id]?.zone === 'battlefield');
    }
    case 'unattachedFrom':
      // CR 701.3d, 608.2c, 400.7: the permanents the `unattach` effects of this resolution took attachments off, still on the battlefield.
      return (ctx.thisWay?.unattachedFrom ?? []).filter(
        (id) => state.objects[id]?.zone === 'battlefield',
      );
    case 'removedFromCombat':
      // CR 608.2c, 400.7 (Illusionist's Gambit): the creatures the `removeFromCombat` effects of this resolution took out of combat, still the same objects on the battlefield.
      return (ctx.thisWay?.removedFromCombat ?? []).filter(
        (id) => state.objects[id]?.zone === 'battlefield',
      );
    case 'triggerSubject':
      return ctx.triggerSubject === undefined ? [] : [ctx.triggerSubject];
    case 'sacrificed':
      // D-177, CR 608.2h: the permanents sacrificed earlier in this resolution, gone now: read through their old ids.
      // `byController` (Danse Macabre, CR 113.7a): only those the controller of the effect controlled as they were sacrificed (last-known information).
      return (ctx.sacrificed ?? []).filter((id) => {
        if (selector.byController !== true) return true;
        const was = state.lki[id]?.object;
        return was !== undefined && controllerOf(state, was) === ctx.controller;
      });
    case 'eachObject':
      return ctx.eachObject === undefined ? [] : [ctx.eachObject];
    case 'votedObjects': {
      // CR 701.38a, 701.38b (Trap the Trespassers): the permanents on the battlefield with one or more votes, in the order they were first voted for.
      const ids: ObjectId[] = [];
      for (const c of ctx.voteCast ?? []) {
        const id = objectOfOption(c.option);
        if (id !== null && !ids.includes(id) && state.objects[id]?.zone === 'battlefield') {
          ids.push(id);
        }
      }
      return ids;
    }
    case 'mostVotedObjects': {
      // CR 701.38a, 701.38b (Council's Judgment): the permanents with the most votes, every one of a tie; a permanent that left the battlefield meanwhile is not read.
      const votes = new Map<ObjectId, number>();
      for (const c of ctx.voteCast ?? []) {
        const id = objectOfOption(c.option);
        // CR 400.7: a card that left the graveyard (or a permanent that left the battlefield) since the vote is a new object, which the old id no longer names.
        const zone = id === null ? undefined : state.objects[id]?.zone;
        if (id !== null && (zone === 'battlefield' || zone === 'graveyard')) {
          votes.set(id, (votes.get(id) ?? 0) + 1);
        }
      }
      const most = Math.max(0, ...votes.values());
      return [...votes].filter(([, n]) => n === most).map(([id]) => id);
    }
    case 'sacrificedCost':
      // D-133, CR 602.2c: the permanents sacrificed as the cost of the ability that is resolving (gone now: last-known
      // information is read through their old ids).
      return [...(ctx.costSacrificed ?? [])];
    case 'discardedCost':
      // CR 602.2b, 701.9a, 608.2h (Mercurial Chemister): the card the cost of the ability discarded; its id still names it in the graveyard, or its last-known information once it left.
      return [...(ctx.costDiscarded ?? [])];
    case 'sacrificedCostCard':
      // CR 400.7j (The Guardian of Forever): the cost of the ability moved the permanents to a public zone, so the effects of the ability find the cards they became in their owners'
      // graveyards, while they are still there (a card that left since is a new object, CR 400.7).
      return (ctx.costSacrificed ?? []).flatMap((id) =>
        successorsOf(state, id, (o) => o.zone === 'graveyard' && o.card !== null),
      );
    case 'attached': {
      // D-139: "enchanted creature", "equipped creature": what the source is attached to, as it is or as it was (CR 113.7a).
      const source =
        ctx.source === null
          ? undefined
          : (state.objects[ctx.source] ?? state.lki[ctx.source]?.object);
      const host = source?.attachedTo ?? null;
      // CR 603.10a, 113.7a (Smoke Spirits' Aid: "When enchanted creature dies, it deals 1 damage to its controller"): a host that has left the battlefield is still named while its last-known
      // information is kept, so what is read from it ("its controller") is read as it last was.
      return host !== null && (state.objects[host] !== undefined || state.lki[host] !== undefined)
        ? [host]
        : [];
    }
    case 'exiledThisResolution':
      // CR 400.7 (Timothar, Baron of Bats): the card an earlier exile of the resolution that gave the ability put into exile, while it is still that object in exile (a card that left is a
      // new object with a new id). An instance that is not bound yet reads the exile of the resolution that is running.
      return (selector.ids ?? ctx.exiled ?? []).filter((id) => state.objects[id]?.zone === 'exile');
    case 'granter': {
      // CR 113.6, 400.7: the permanent that gave this ability, while it is on the battlefield as the object it was then (`derive` wrote its id in as it gave the ability).
      const granter = selector.object === undefined ? undefined : state.objects[selector.object];
      return granter !== undefined && granter.zone === 'battlefield' ? [granter.id] : [];
    }
    case 'ringBearer': {
      // CR 701.54e (Galadriel, Elven-Queen): "your Ring-bearer", the creature that has the designation of the controller and is under their control now.
      const bearer = ringBearerOf(state, ctx.controller);
      return bearer === null ? [] : [bearer.id];
    }
    case 'putWithThis': {
      // CR 400.7, 603.10a (Animate Dead): the permanents on the battlefield that were put there with the object the ability belongs to, which may have left already (its id is what they remember).
      const from = ctx.source;
      if (from === null) return [];
      return state.battlefield.filter((id) => state.objects[id]?.putWith === from);
    }
    case 'createdWithThis': {
      // CR 607.2a, 400.7 (Arcane Artisan): the tokens on the battlefield that the object the ability belongs to created with its linked ability, which may have left already (its id is what they remember).
      const from = ctx.source;
      if (from === null) return [];
      const made = selector.otherThanMoved === true ? (ctx.moved ?? []) : [];
      return state.battlefield.filter(
        (id) => state.objects[id]?.createdWith === from && !made.includes(id),
      );
    }
    case 'assimilatedWithThis': {
      // CR 607.2a, 400.7 (`assimilate`): the permanents on the battlefield that the object the ability belongs to assimilated, which may have left already (its id is what they remember).
      const from = ctx.source;
      if (from === null) return [];
      return state.battlefield.filter((id) => state.objects[id]?.assimilatedBy === from);
    }
    case 'linkedExile': {
      // CR 607.2a, 702.75a (D-145): the cards the source exiled with its linked ability that are still in exile, in the order exiled.
      // The link is the permanent's own: a source that left (a new object) has none.
      // CR 607.2a, 603.10a (D-230): "When this leaves the battlefield, return the exiled card": the ability of a permanent that left reads the link the permanent had
      // (last-known information), which is how Fiend Hunter, Skyclave Apparition and the token Hofri makes find their cards.
      const source =
        ctx.source === null
          ? undefined
          : (state.objects[ctx.source] ?? state.lki[ctx.source]?.object);
      // D-460: "each creature card exiled with this artifact": the cards a filter of cards describes, among those.
      const filter = selector.filter;
      // CR 108.3 (S.S. Botany Bay): "each creature card you own exiled with it": the owner is read now, as the effect resolves.
      const readCtx =
        filter?.owner === undefined
          ? ctx
          : { ...ctx, owners: resolvePlayers(state, filter.owner, ctx, targets) };
      return (source?.linkedExile ?? []).filter((id) => {
        const card = state.objects[id];
        return (
          card?.zone === 'exile' &&
          (filter === undefined ||
            matchesFilter(state, card, { ...filter, zone: 'exile' }, readCtx))
        );
      });
    }
    case 'convokers': {
      // CR 702.51a, 400.7: the creatures tapped to cast the resolving spell, only while each is still the creature that was tapped.
      // CR 603.10a (Venerated Loxodon): for the permanent that came from the spell, the record the permanent kept (as it is or as it last was).
      return convokersOf(state, ctx.source).filter(
        (id) => state.objects[id]?.zone === 'battlefield',
      );
    }
    case 'triggerSources':
      // CR 400.7, 603.2c: the creatures that dealt the damage, only while each is still the permanent that did.
      return (ctx.triggerCards ?? []).filter((id) => state.objects[id]?.zone === 'battlefield');
    case 'triggerCards':
      // CR 400.7, 603.2c (Hedge Shredder): the cards of the batch that are still where they went.
      return (ctx.triggerCards ?? []).filter((id) => state.objects[id]?.zone === 'graveyard');
    case 'triggerHost':
      // CR 603.6a, 608.2h (Infinite Reflection): the creature the source entered attached to, by its id then; a reader uses its last-known information once it left.
      return (ctx.triggerCards ?? []).slice(0, 1);
    case 'triggerDamagedObject': {
      // CR 510.2, 400.7: the creature the combat damage of this trigger was dealt to, only while it is still that permanent.
      const damaged = ctx.triggerDamagedObject;
      return damaged !== undefined && state.objects[damaged]?.zone === 'battlefield'
        ? [damaged]
        : [];
    }
    case 'triggerAttackers':
      // CR 508.1, 400.7: the creatures the attack event declared, only while each is still the permanent that was declared.
      return (ctx.triggerAttackers ?? []).filter((id) => state.objects[id]?.zone === 'battlefield');
    case 'triggerCard': {
      // CR 400.7, 603.10a (D-230): the card the permanent the event is about became in the graveyard, if it is still there.
      // CR 712.21c (D-277): for a melded permanent that died, both cards.
      // Earthbend: "when it dies or is exiled, return it": the card in exile counts too (`zones`).
      const zones = selector.zones ?? ['graveyard'];
      if (ctx.triggerSubject === undefined) return [];
      // CR 603.2, 404.1 (Lorcan): "Whenever a creature card is put into an opponent's graveyard, put it onto the battlefield": the subject of a `putIntoGraveyard` trigger is the card
      // in the graveyard already, and it is the card while it stays there (once it left, it would be a new object, CR 400.7).
      const card = state.objects[ctx.triggerSubject];
      if (card !== undefined && card.card !== null && zones.includes(card.zone as 'graveyard')) {
        return [card.id];
      }
      return successorsOf(state, ctx.triggerSubject, (o) => zones.includes(o.zone as 'graveyard'));
    }
    case 'thisCard': {
      // CR 400.7, 603.10a: the card the source became when it left, if it is still in that zone. A
      // source that has not left has no such card.
      // CR 712.21c (D-277): for a melded permanent that left, both cards.
      // Kogla and Yidaro ("from your graveyard"): a card that went elsewhere (exiled instead, or moved again) is not found.
      return ctx.source === null
        ? []
        : successorsOf(
            state,
            ctx.source,
            (o) => selector.zone === undefined || o.zone === selector.zone,
          );
    }
    case 'each': {
      const zone = selector.filter.zone ?? (selector.filter.stackKind ? 'stack' : 'battlefield');
      // "Target player's graveyard": the owner selector is read now, with the targets (CR 108.3).
      const withOwners =
        selector.filter.owner === undefined
          ? ctx
          : { ...ctx, owners: resolvePlayers(state, selector.filter.owner, ctx, targets) };
      // CR 109.4 (D-179): "each creature that player controls", read now, with the targets.
      const filterCtx =
        selector.filter.controlledBy === undefined
          ? withOwners
          : {
              ...withOwners,
              controllers: resolvePlayers(state, selector.filter.controlledBy, ctx, targets),
            };
      // CR 208.1, 608.2c: "with power greater than target creature's power", read now, with the targets and every effect on the creature.
      const powerRef = selector.filter.powerGreaterThan;
      const limited =
        powerRef === undefined
          ? filterCtx
          : {
              ...filterCtx,
              powerLimit:
                resolveObjects(state, powerRef, ctx, targets)
                  .map((id) => powerOfObject(state, id))
                  .find((p) => p !== null) ?? null,
            };
      // CR 208.1, 402.1, 608.2c (Nightmare Unmaking): "with power greater than the number of cards in your hand", read now: the hand of the controller of the effect.
      const handed =
        selector.filter.powerComparedToHandSize === undefined
          ? limited
          : { ...limited, handSize: getSeat(state, ctx.controller).hand.length };
      // CR 201.2, 608.2c: "with the same name as that card", read now, with the targets: the name of the first object the reference names.
      const nameRef = selector.filter.sameNameAs;
      const named =
        nameRef === undefined
          ? handed
          : {
              ...handed,
              nameLimit:
                resolveObjects(state, nameRef, ctx, targets)
                  .map((id) => derive(state, getObject(state, id)).name)
                  .find((n) => n !== undefined) ?? null,
            };
      // D-151: "each other creature" besides the one the effect names (`except`), read now, with the targets.
      // Issue 77 (The Promise of Kahless, CR 701.21a, 400.7): "all other ... cards from your graveyard" after a sacrifice leaves out the cards the sacrificed permanents became there.
      const excepted =
        selector.except === undefined ? [] : resolveObjects(state, selector.except, ctx, targets);
      const left =
        selector.except?.kind === 'sacrificed'
          ? excepted.flatMap((id) => [
              id,
              ...successorsOf(state, id, (o) => o.zone === 'graveyard'),
            ])
          : excepted;
      // CR 208.1, 608.2c (Mandate of Abaddon): "with power less than that creature's power", read now like `powerGreaterThan`: a power the creatures must stay under (a
      // limit no power is under when the reference names nothing, so nothing matches).
      let eachFilter = selector.filter;
      if (eachFilter.powerLessThan !== undefined) {
        const below =
          resolveObjects(state, eachFilter.powerLessThan, ctx, targets)
            .map((id) => powerOfObject(state, id))
            .find((p) => p !== null) ?? null;
        const { powerLessThan: _ref, ...rest } = eachFilter;
        void _ref;
        eachFilter = {
          ...rest,
          power: { cmp: 'atMost', value: below === null ? Number.MIN_SAFE_INTEGER : below - 1 },
        };
      }
      // CR 208.1, 107.3c, 608.2c (Scourge of Fleets): "with toughness X or less, where X is the number of Islands you control", read once now: the toughness the creatures must not exceed.
      if (eachFilter.toughnessAtMost !== undefined) {
        const { toughnessAtMost: amount, ...rest } = eachFilter;
        eachFilter = {
          ...rest,
          toughness: { cmp: 'atMost', value: manaValueLimitOf(state, amount, ctx) },
        };
      }
      // Radiance (CR 105.1, 105.2c, 608.2c): the colors of what `sharingColorWith` names, read now, through the layers.
      const sharing =
        selector.sharingColorWith === undefined
          ? null
          : resolveObjects(state, selector.sharingColorWith, ctx, targets).flatMap(
              (id) => derive(state, getObject(state, id)).colors,
            );
      // CR 205.3m, 608.2c: the creature types of what `sharingCreatureTypeWith` names, read now.
      const types =
        selector.sharingCreatureTypeWith === undefined
          ? null
          : resolveObjects(state, selector.sharingCreatureTypeWith, ctx, targets).flatMap((id) =>
              creatureTypesOfObject(state, id),
            );
      const matched = objectsInZone(state, zone).filter(
        (id) =>
          !left.includes(id) &&
          matchesFilter(state, getObject(state, id), eachFilter, named) &&
          (sharing === null ||
            derive(state, getObject(state, id)).colors.some((c) => sharing.includes(c))) &&
          (types === null || creatureTypesOfObject(state, id).some((t) => types.includes(t))),
      );
      if (selector.plus === undefined) return matched;
      // CR 608.2c (Legions to Ashes): "the target and all tokens ... with the same name": the referenced object joins the set, once.
      const inZone = new Set(objectsInZone(state, zone));
      const extra = resolveObjects(state, selector.plus, ctx, targets).filter(
        (id) => inZone.has(id) && !matched.includes(id) && !left.includes(id),
      );
      return [...matched, ...extra];
    }
    default: {
      const unreachable: never = selector;
      return unreachable;
    }
  }
}

export function resolveRef(
  state: GameState,
  ref: ObjectRef,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): ObjectId[] {
  return resolveObjects(state, ref, ctx, targets);
}

/**
 * `seats` once each, in the order CR 101.4 gives for players who act or choose at the same time: the active player
 * first, then the others in turn order (APNAP), which Aeon Engine can reverse.
 */
export function apnapOrder(state: GameState, seats: readonly SeatId[]): SeatId[] {
  const unique = [...new Set(seats)];
  return unique.sort(
    (a, b) =>
      turnOrderRank(state, state.turn.activeSeat, a) -
      turnOrderRank(state, state.turn.activeSeat, b),
  );
}

/** Resolves a player selector to seats still in the game (CR 102.1, 102.2). */
export function resolvePlayers(
  state: GameState,
  selector: PlayerSelector,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): SeatId[] {
  switch (selector.kind) {
    case 'you':
      return [ctx.controller];
    case 'eachPlayer':
      return apnapOrder(state, seatsInOrder(state, ctx.controller));
    case 'eachOpponent':
      return apnapOrder(state, opponentsOf(state, ctx.controller));
    case 'eachOtherOpponent':
      // D-151: the opponents other than the player the event of the trigger is about.
      return apnapOrder(
        state,
        opponentsOf(state, ctx.controller).filter((seat) => seat !== ctx.triggerPlayer),
      );
    case 'eachPlayerExcept': {
      // CR 102.1 (Oft-Nabbed Goat): "each other player": every player still in the game but the ones `except` names.
      const left = resolvePlayers(state, selector.except, ctx, targets);
      return apnapOrder(
        state,
        seatsInOrder(state, ctx.controller).filter((seat) => !left.includes(seat)),
      );
    }
    case 'eachPlayerControlling': {
      // CR 102.1, 109.4, 101.4 (Shatter the Sky): the players who control a battlefield permanent matching the filter, each read as "you" in turn.
      const filter = {
        ...selector.filter,
        zone: 'battlefield' as const,
        controller: 'you' as const,
      };
      const battlefield = objectsInZone(state, 'battlefield');
      return apnapOrder(
        state,
        seatsInOrder(state, ctx.controller).filter(
          (seat) =>
            (selector.opponentsOnly !== true || seat !== ctx.controller) &&
            battlefield.some((id) =>
              matchesFilter(state, getObject(state, id), filter, { ...ctx, controller: seat }),
            ),
        ),
      );
    }
    case 'eachPlayerControllingMore': {
      // CR 102.1, 109.4, 101.4 (Oreskos Explorer): the other players who control more battlefield permanents matching the filter than the controller of the effect.
      const filter = {
        ...selector.filter,
        zone: 'battlefield' as const,
        controller: 'you' as const,
      };
      const battlefield = objectsInZone(state, 'battlefield');
      const count = (seat: SeatId): number =>
        battlefield.filter((id) =>
          matchesFilter(state, getObject(state, id), filter, { ...ctx, controller: seat }),
        ).length;
      const mine = count(ctx.controller);
      return apnapOrder(
        state,
        seatsInOrder(state, ctx.controller).filter(
          (seat) => seat !== ctx.controller && count(seat) >= mine + (selector.atLeast ?? 1),
        ),
      );
    }
    case 'eachPlayerWithFewerThanMost': {
      // CR 102.1, 101.4 (Scholarship Sponsor): the players whose stat is less than the greatest stat among the players still in the game.
      const order = seatsInOrder(state, ctx.controller);
      const most = Math.max(...order.map((seat) => playerStatOf(state, seat, selector.stat)));
      return apnapOrder(
        state,
        order.filter((seat) => playerStatOf(state, seat, selector.stat) < most),
      );
    }
    case 'eachPlayerWithMost': {
      // CR 102.1, 101.4 (Tectonic Hellion): the players whose stat equals the greatest stat among the players still in the game, ties included.
      const order = seatsInOrder(state, ctx.controller);
      const most = Math.max(...order.map((seat) => playerStatOf(state, seat, selector.stat)));
      return apnapOrder(
        state,
        order.filter((seat) => playerStatOf(state, seat, selector.stat) === most),
      );
    }
    case 'all':
      // D-131: "you and target opponent": the players the members name, each once, in APNAP order (CR 101.4).
      return apnapOrder(
        state,
        selector.of.flatMap((member) => resolvePlayers(state, member, ctx, targets)),
      );
    case 'eachControllerOf': {
      // CR 109.4, 102.2, 608.2c (Sudden Salvation): the players who control at least one of the permanents just moved that is still on the battlefield, each once.
      const controllers = new Set<SeatId>();
      for (const id of resolveRef(state, selector.of, ctx, targets)) {
        const obj = state.objects[id];
        if (obj?.zone !== 'battlefield') continue;
        controllers.add(controllerOf(state, obj));
      }
      return apnapOrder(
        state,
        seatsInOrder(state, ctx.controller).filter(
          (seat) =>
            controllers.has(seat) &&
            (selector.opponentsOnly !== true || seat !== ctx.controller) &&
            !getSeat(state, seat).hasLost,
        ),
      );
    }
    case 'controllerOf':
    case 'ownerOf': {
      return resolveRef(state, selector.of, ctx, targets).flatMap((id) => {
        const o = state.objects[id];
        const lki = state.lki[id]?.object;
        const obj = o ?? lki;
        if (!obj) return [];
        return [selector.kind === 'controllerOf' ? controllerOf(state, obj) : obj.owner];
      });
    }
    case 'defendingPlayer': {
      // CR 508.5: the player the source creature attacks (or attacked), D-110.
      const seat = defendingPlayerOfAbility(state, ctx);
      return seat === null ? [] : [seat];
    }
    case 'enteredChosenPlayer': {
      // CR 614.12a, 607.2d (Stuffy Doll): the player the permanent chose as it entered, read from it or from its last-known information; nobody when it has left the game.
      const seat = chosenOf(state, ctx.source)?.player;
      return seat === undefined || getSeat(state, seat).hasLost ? [] : [seat];
    }
    case 'otherEnteredChosenPlayer': {
      // CR 614.12a, 607.2d (Sower of Discord): of the two players the permanent chose as it entered (from its last-known information once it has left, CR 113.7a), the one the
      // trigger is not about; nobody when that player has left the game, or when the trigger's player is not one of them.
      const players: readonly SeatId[] = chosenOf(state, ctx.source)?.players ?? [];
      const about = ctx.triggerPlayer;
      if (about === undefined || !players.includes(about)) return [];
      return players.filter((seat) => seat !== about && !getSeat(state, seat).hasLost);
    }
    case 'enchantedPlayer': {
      // CR 303.4m, 113.7a (Fraying Sanity): the player the Aura with the ability is attached to, as it was if it has left.
      const aura =
        ctx.source === null
          ? undefined
          : (state.objects[ctx.source] ?? state.lki[ctx.source]?.object);
      const seat = aura?.attachedToPlayer;
      return seat === undefined || getSeat(state, seat).hasLost ? [] : [seat];
    }
    case 'chosenPlayer':
      // The Black Gate: the player the `choosePlayer` before it chose; nobody when it has left the game.
      return ctx.chosenPlayer === undefined || getSeat(state, ctx.chosenPlayer).hasLost
        ? []
        : [ctx.chosenPlayer];
    case 'playerToYourRight': {
      const seat = playerToRightOf(state, ctx.controller);
      return seat === null ? [] : [seat];
    }
    case 'triggerPlayer':
      // D-133: "that player": the player the event that caused this trigger is about.
      return ctx.triggerPlayer === undefined || getSeat(state, ctx.triggerPlayer).hasLost
        ? []
        : [ctx.triggerPlayer];
    case 'triggerAttackedPlayer': {
      // CR 508.6 (D-648): "that opponent": the player the declaration attacked that made the trigger, if still in the game.
      const attacked = ctx.triggerAttacked?.[0];
      return attacked === undefined || getSeat(state, attacked).hasLost ? [] : [attacked];
    }
    case 'opponentsAttackingTriggerPlayer': {
      // CR 508.6 (issue 159): the player who declared the attackers of the trigger's declaration (`triggerPlayer` of an `attackBatch` trigger), when they are an opponent of the
      // controller of the ability and still in the game: an opponent "attacking that player". The controller attacking the enchanted player is not an opponent.
      // Still "attacking that player" as the effect resolves (Curse of Vitality 2017 ruling): the player the Aura with the ability enchants, as it was if it has left.
      const attacker = ctx.triggerPlayer;
      const aura =
        ctx.source === null
          ? undefined
          : (state.objects[ctx.source] ?? state.lki[ctx.source]?.object);
      const about = aura?.attachedToPlayer;
      const stillAttacking =
        about === undefined ||
        (state.combat?.attackers ?? []).some((a) => {
          const creature = state.objects[a.object];
          return (
            a.target.kind === 'player' &&
            a.target.seat === about &&
            creature?.zone === 'battlefield' &&
            controllerOf(state, creature) === attacker
          );
        });
      return attacker !== undefined &&
        stillAttacking &&
        !getSeat(state, attacker).hasLost &&
        opponentsOf(state, ctx.controller).includes(attacker)
        ? [attacker]
        : [];
    }
    case 'triggerAttackedPlayers':
      // CR 508.6, 603.2c (Zurzoth): "those players", the players the counted creatures attack, each once, those still in the game.
      return apnapOrder(
        state,
        [...new Set(ctx.triggerAttacked ?? [])].filter((seat) => !getSeat(state, seat).hasLost),
      );
    case 'triggerDamagedPlayers':
      // CR 603.2c, 120.2: "each of those opponents": the opponents the batch of sources damaged, those still in the game, in the order of CR 101.4.
      return apnapOrder(
        state,
        (ctx.triggerDamaged ?? []).filter((seat) => !getSeat(state, seat).hasLost),
      );
    case 'triggerSourceControllers':
      // CR 603.2c, 608.2h: the controller of each creature that dealt the combat damage, read from the permanent or from its last-known information when it has left, in the order of CR 101.4.
      return apnapOrder(
        state,
        (ctx.triggerCards ?? []).flatMap((id) => {
          const obj = state.objects[id] ?? state.lki[id]?.object;
          if (obj === undefined) return [];
          const seat = controllerOf(state, obj);
          return getSeat(state, seat).hasLost ? [] : [seat];
        }),
      );
    case 'declinedPlayer':
      return ctx.declinedPlayer === undefined || getSeat(state, ctx.declinedPlayer).hasLost
        ? []
        : [ctx.declinedPlayer];
    case 'damagedThisWay':
      // CR 120.3, 608.2c, 101.4 (Chandra, Fire of Kaladesh): "each player dealt damage this way": the players the `dealDamage` effects of this resolution dealt damage to.
      return apnapOrder(
        state,
        (ctx.thisWay?.damagedPlayers ?? []).filter((seat) => !getSeat(state, seat).hasLost),
      );
    case 'discardedThisWay': {
      // D-210: "each player who discarded a card this way": the players of the `discard` effects of this resolution that discarded, in the order of CR 101.4.
      // CR 701.9a (Snort): with `hand`, the players whose discard of their hand ran, an empty hand included; `of` narrows them to every player or every opponent.
      const named =
        selector.of === undefined ? undefined : resolvePlayers(state, selector.of, ctx, targets);
      // CR 202.3, 608.2c (Scythe Specter): with `greatest`, only the players who discarded a card of the greatest mana value among the cards discarded this way.
      const greatest = ctx.thisWay?.discardedGreatest;
      // CR 205.2a, 608.2c (Creeping Dread): with `sharesTypeWithYours`, only the players who discarded a card with a card type a card the controller discarded has.
      const yours = ctx.thisWay?.discardedTypesBy?.[ctx.controller] ?? [];
      const sharesType = (seat: SeatId): boolean =>
        (ctx.thisWay?.discardedTypesBy?.[seat] ?? []).some((t) => yours.includes(t));
      return apnapOrder(
        state,
        (selector.hand === true
          ? (ctx.thisWay?.discardedHandBy ?? [])
          : (ctx.thisWay?.discardedBy ?? [])
        ).filter(
          (seat) =>
            !getSeat(state, seat).hasLost &&
            (named === undefined || named.includes(seat)) &&
            (selector.greatest !== true ||
              (greatest !== undefined && ctx.thisWay?.discardedGreatestBy?.[seat] === greatest)) &&
            (selector.sharesTypeWithYours !== true || sharesType(seat)),
        ),
      );
    }
    case 'eachPlayerWithoutVotes': {
      // CR 701.38a, 101.4 (Círdan the Shipwright): "each player who received no votes": no vote of the record was for them.
      const cast = ctx.voteCast ?? [];
      return apnapOrder(
        state,
        seatsInOrder(state, ctx.controller).filter(
          (seat) => !cast.some((c) => seatOfOption(c.option) === seat),
        ),
      );
    }
    case 'eachPlayerByNumber': {
      // CR 101.4 (Wheel of Misfortune): the players still in the game with the highest number, or with any number but the lowest.
      const numbers = ctx.secretNumbers ?? [];
      const values = numbers.map((n) => n.value);
      const wanted =
        selector.number === 'highest'
          ? (v: number) => v === Math.max(...values)
          : (v: number) => v !== Math.min(...values);
      return apnapOrder(
        state,
        numbers
          .filter((n) => wanted(n.value) && !getSeat(state, n.seat).hasLost)
          .map((n) => n.seat),
      );
    }
    case 'eachPlayerWhoChose': {
      // CR 101.4, 608.2d (Seize the Spotlight): the players still in the game who chose the option in the latest `eachPlayerChooses` of this resolution.
      const cast = ctx.voteCast ?? [];
      return apnapOrder(
        state,
        cast
          .filter((c) => c.option === selector.option && !getSeat(state, c.seat).hasLost)
          .map((c) => c.seat),
      );
    }
    case 'eachOpponentWhoVoted': {
      // CR 701.38a, 701.38d, 101.4 (Erestor of the Council): an opponent who voted for a choice the controller voted for (`same`), or for one the controller did not vote for
      // (`different`); with several votes one player may be both.
      const cast = ctx.voteCast ?? [];
      const mine = cast.filter((c) => c.seat === ctx.controller).map((c) => c.option);
      return apnapOrder(
        state,
        opponentsOf(state, ctx.controller).filter((seat) =>
          cast.some(
            (c) => c.seat === seat && mine.includes(c.option) === (selector.choice === 'same'),
          ),
        ),
      );
    }
    case 'actedThisWay': {
      // CR 121.1, 701.23, 101.4 (Kwain, Itinerant Meddler; Tempt with Discovery): "each player who drew a card this way", "each player who searched a library this way": the
      // players of the `draw` or `search` effects of this resolution who did it, in the order of CR 101.4; `of` narrows them to every player or every opponent.
      const named =
        selector.of === undefined ? undefined : resolvePlayers(state, selector.of, ctx, targets);
      const acted =
        (selector.act === 'drew'
          ? ctx.thisWay?.drewBy
          : selector.act === 'put'
            ? ctx.thisWay?.putBy
            : selector.act === 'accepted'
              ? ctx.thisWay?.acceptedBy
              : ctx.thisWay?.searchedBy) ?? [];
      // CR 101.4, 608.2d (Kynaios and Tiro of Meletis): "each opponent who didn't": the players named who are not among those who did it.
      if (selector.didnt === true) {
        return apnapOrder(
          state,
          (named ?? []).filter((seat) => !getSeat(state, seat).hasLost && !acted.includes(seat)),
        );
      }
      return apnapOrder(
        state,
        acted.filter(
          (seat) => !getSeat(state, seat).hasLost && (named === undefined || named.includes(seat)),
        ),
      );
    }
    case 'putCountersThisWay': {
      // CR 608.2c, 122.6, 101.4 (Orzhov Advokist): "if a player does": the controllers of the creatures the `addCounters` effects of this resolution really put counters on (of the
      // kind the text names, when it names one), each once, in the order of CR 101.4. They are read as the effect runs: the same resolution, so no one else has had control meanwhile.
      const byKind = ctx.thisWay?.countersPutOn ?? {};
      const kinds = selector.counter === undefined ? Object.keys(byKind) : [selector.counter];
      const seats = new Set<SeatId>();
      for (const id of new Set(kinds.flatMap((kind) => byKind[kind] ?? []))) {
        const obj = state.objects[id];
        if (obj === undefined || obj.zone !== 'battlefield') continue;
        seats.add(controllerOf(state, obj));
      }
      return apnapOrder(
        state,
        [...seats].filter((seat) => !getSeat(state, seat).hasLost),
      );
    }
    case 'sacrificedThisWay':
      // CR 701.21a, 101.4 (Infernal Offering): "each player who sacrificed a creature this way": the players who really sacrificed to the `sacrifice` effects of this resolution, in turn order.
      return apnapOrder(
        state,
        (ctx.thisWay?.sacrificedBy ?? []).filter((seat) => !getSeat(state, seat).hasLost),
      );
    case 'couldntSacrificeThisWay': {
      // CR 701.21a, 101.4 (Plaguecrafter): "each player who can't": the players the `sacrifice` effects of this resolution found nothing to sacrifice for, in the order of CR 101.4;
      // `of` (Skull Storm: "each opponent who can't") keeps those of the group.
      const group =
        selector.of === undefined ? undefined : resolvePlayers(state, selector.of, ctx, targets);
      return apnapOrder(
        state,
        (ctx.thisWay?.couldntSacrifice ?? []).filter(
          (seat) => !getSeat(state, seat).hasLost && (group === undefined || group.includes(seat)),
        ),
      );
    }
    case 'couldntDiscardThisWay': {
      // CR 701.9, 609.3, 101.4 (Entropic Battlecruiser): "each opponent who can't": the players the `discard` effects of this resolution asked for a card and who discarded none, in
      // the order of CR 101.4; `of` keeps those of the group.
      const group =
        selector.of === undefined ? undefined : resolvePlayers(state, selector.of, ctx, targets);
      return apnapOrder(
        state,
        (ctx.thisWay?.couldntDiscard ?? []).filter(
          (seat) => !getSeat(state, seat).hasLost && (group === undefined || group.includes(seat)),
        ),
      );
    }
    case 'attackedPlayers': {
      // CR 508.6 (D-269): the players the source was declared as an attacker attacking this turn, read under the id the source has (an ability
      // that outlives its source reads the log of the id it had, CR 608.2h), without the players who have left the game.
      const source = ctx.source;
      if (source === null) return [];
      return apnapOrder(
        state,
        [
          ...new Set(
            state.turnLog.attackedPlayers.flatMap((a) => (a.attacker === source ? [a.player] : [])),
          ),
        ].filter((seat) => !getSeat(state, seat).hasLost),
      );
    }
    case 'combatDamagedByNamed':
      // CR 120.2a, 510.2: the opponents who have been dealt combat damage this game by a creature with the name, still in the game, in the order of CR 101.4.
      return apnapOrder(
        state,
        opponentsOf(state, ctx.controller).filter(
          (seat) =>
            !getSeat(state, seat).hasLost &&
            (state.combatDamagedByNames?.[seat] ?? []).includes(selector.name),
        ),
      );
    case 'lostLifeThisTurn':
      // CR 119.3, 101.4: the players of the group who have lost life this turn, still in the game, in the order of CR 101.4.
      return apnapOrder(
        state,
        resolvePlayers(state, selector.of, ctx, targets).filter(
          (seat) =>
            !getSeat(state, seat).hasLost &&
            getSeat(state, seat).lifeLostThisTurn >= (selector.atLeast ?? 1),
        ),
      );
    case 'lifeBelowHalfStarting':
      // CR 119.1, 903.7, 101.4: the players of the group whose life total is less than half the starting life total, still in the game.
      return apnapOrder(
        state,
        resolvePlayers(state, selector.of, ctx, targets).filter(
          (seat) => !getSeat(state, seat).hasLost && lifeBelowHalfStarting(state, seat),
        ),
      );
    case 'playersWithTurnCount':
      // CR 121.1, 400.7, 101.4: the players of the group whose count of cards drawn, or of lands that entered under their control, this turn reaches the number, still in the game.
      return apnapOrder(
        state,
        resolvePlayers(state, selector.of, ctx, targets).filter(
          (seat) =>
            !getSeat(state, seat).hasLost &&
            (selector.what === 'cardsDrawn'
              ? getSeat(state, seat).cardsDrawnThisTurn
              : state.turnLog.entered.filter(
                  (e) => e.controller === seat && e.types.includes('land'),
                ).length) >= selector.atLeast,
        ),
      );
    case 'playersWithPoison':
      // CR 122.1, 101.4: the players of the group with at least the number of poison counters, still in the game, in the order of CR 101.4.
      return apnapOrder(
        state,
        resolvePlayers(state, selector.of, ctx, targets).filter(
          (seat) =>
            !getSeat(state, seat).hasLost && getSeat(state, seat).poison >= selector.atLeast,
        ),
      );
    case 'playersWithCardsInHand':
      // CR 402.1, 101.4: the players of the group whose hand meets the comparison, still in the game, in the order of CR 101.4.
      return apnapOrder(
        state,
        resolvePlayers(state, selector.of, ctx, targets).filter(
          (seat) => !getSeat(state, seat).hasLost && handSizeMeets(state, seat, selector.compare),
        ),
      );
    case 'combatDamagedThisTurn': {
      // CR 120.2a, 510.2: the players of the group dealt combat damage this turn by the permanent of the ability or by a source of the kind, as it was when it dealt it.
      const by = selector.by;
      const damaged = new Set(
        state.turnLog.combatDamaged
          .filter(
            (d) =>
              (selector.byThis === true && ctx.source !== null && d.source === ctx.source) ||
              (by !== undefined &&
                (by.types === undefined || by.types.every((t) => d.types.includes(t))) &&
                (by.subtypes === undefined || by.subtypes.every((t) => d.subtypes.includes(t))) &&
                (by.controller === undefined ||
                  by.controller === 'any' ||
                  (by.controller === 'you'
                    ? d.controller === ctx.controller
                    : d.controller !== ctx.controller))),
          )
          .map((d) => d.player),
      );
      return apnapOrder(
        state,
        resolvePlayers(state, selector.of, ctx, targets).filter(
          (seat) => !getSeat(state, seat).hasLost && damaged.has(seat),
        ),
      );
    }
    case 'giftRecipient': {
      // CR 702.174a (D-135): "the chosen player": the opponent the gift was promised to, read from the spell, from the
      // permanent that came from it, or from last-known information once either has left (CR 113.7a).
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      const chosen = source?.stack?.giftTo ?? source?.giftTo;
      return chosen === undefined || getSeat(state, chosen).hasLost ? [] : [chosen];
    }
    case 'target':
      return targets.flatMap((t) =>
        t.kind === 'player' && t.specId === selector.id && !getSeat(state, t.seat).hasLost
          ? [t.seat]
          : [],
      );
    default: {
      const unreachable: never = selector;
      return unreachable;
    }
  }
}

/** A selector that may denote objects or players (damage can hit either). */
export function isPlayerSelector(sel: ObjectSelector | PlayerSelector): sel is PlayerSelector {
  return (
    sel.kind === 'you' ||
    sel.kind === 'eachPlayer' ||
    sel.kind === 'eachOpponent' ||
    sel.kind === 'eachOtherOpponent' ||
    sel.kind === 'eachPlayerExcept' ||
    sel.kind === 'eachPlayerControlling' ||
    sel.kind === 'eachPlayerControllingMore' ||
    sel.kind === 'eachPlayerWithFewerThanMost' ||
    sel.kind === 'eachPlayerWithMost' ||
    sel.kind === 'all' ||
    sel.kind === 'controllerOf' ||
    sel.kind === 'eachControllerOf' ||
    sel.kind === 'ownerOf' ||
    sel.kind === 'defendingPlayer' ||
    sel.kind === 'playerToYourRight' ||
    sel.kind === 'chosenPlayer' ||
    sel.kind === 'enteredChosenPlayer' ||
    sel.kind === 'otherEnteredChosenPlayer' ||
    sel.kind === 'enchantedPlayer' ||
    sel.kind === 'triggerPlayer' ||
    sel.kind === 'discardedThisWay' ||
    sel.kind === 'damagedThisWay' ||
    sel.kind === 'couldntSacrificeThisWay' ||
    sel.kind === 'couldntDiscardThisWay' ||
    sel.kind === 'sacrificedThisWay' ||
    sel.kind === 'actedThisWay' ||
    sel.kind === 'putCountersThisWay' ||
    sel.kind === 'attackedPlayers' ||
    sel.kind === 'combatDamagedByNamed' ||
    sel.kind === 'lostLifeThisTurn' ||
    sel.kind === 'playersWithTurnCount' ||
    sel.kind === 'playersWithPoison' ||
    sel.kind === 'playersWithCardsInHand' ||
    sel.kind === 'lifeBelowHalfStarting' ||
    sel.kind === 'combatDamagedThisTurn' ||
    sel.kind === 'giftRecipient' ||
    sel.kind === 'eachPlayerWhoChose' ||
    sel.kind === 'eachPlayerByNumber'
  );
}
