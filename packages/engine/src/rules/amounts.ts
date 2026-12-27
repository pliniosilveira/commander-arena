/**
 * Amounts (D-095, D-103, D-131): `amountOf` reads any `Amount` as the instruction that has it runs, and the kinds that
 * read the game itself live here too: an object's toughness or counters, the greatest or the total of a stat over a set
 * of objects, devotion, the colors of a commander, opponents with more of something, and what an earlier instruction of
 * this resolution did. The file imports nothing that moves objects or runs effects, so conditions (`conditions.ts`) can
 * read amounts without a cycle.
 *
 * Every amount is a whole number that is never negative (CR 107.1b: a negative number counts as 0 where a number of
 * objects or an amount of life or cards is needed).
 */

import type { Amount, ObjectFilter, PlayerStat, ThisWayKind } from '../ast/types';
import { BASIC_LAND_TYPES, isPermanentType } from '../characteristics';
import { CREATURE_TYPES } from '../data/creature-types';
import { PLANESWALKER_TYPES } from '../data/planeswalker-types';
import type { ObjectId, SeatId } from '../ids';
import { getSeat, objectsInZone, opponentsOf, seatsInOrder } from '../state/ops';
import type { ChosenTarget, GameState, ThisWayCounts } from '../state/types';
import { commanderIdentity } from './commander-identity';
import { controllerOf } from './control';
import { counterKindsAmongOf, playerCounterTotal } from './counter-kinds';
import { countersOfKind } from './counters-of-kind';
import { derive } from './derive';
import {
  commandersCastCount,
  commandersControlledManaValue,
  commandersManaValue,
} from './derive-count';
import { devotionOf } from './devotion';
import { energyPaidOrLostThisTurn } from './energy';
import { timesKickedOf } from './kicks';
import { manaSpentOf } from './mana-spent';
import { manaValueOfCost } from './mana-value';
import { partySizeOf } from './party';
import { playerStatOf } from './player-stat';
import {
  countMatching,
  matchesFilter,
  resolveObjects,
  resolvePlayers,
  type SelectContext,
} from './select';
import { objectOrLki } from './source-info';
import { suspendedCards } from './suspended-cards';
import { timesMutatedOf } from './times-mutated';
import { objectOption, seatOption } from './vote-options';

export { devotionBonusOf, devotionCostOf, devotionOf, devotionSymbols } from './devotion';

type StateAmount = Extract<
  Amount,
  {
    kind:
      | 'toughnessOf'
      | 'countersOn'
      | 'aggregate'
      | 'attackersGreatestPower'
      | 'attackersTotalPower'
      | 'greatestAmongSacrificed'
      | 'devotion'
      | 'commanderColors'
      | 'commanderManaValue'
      | 'commanderCasts'
      | 'thisWay'
      | 'opponentsWithMore'
      | 'chosenPlayerLead'
      | 'chosenValue'
      | 'statGapToMost'
      | 'opponentCount'
      | 'opponentsPoisonCounters'
      | 'greatestCardsDrawnByAnOpponent'
      | 'opponentsAttackedThisCombat'
      | 'enlistedPower'
      | 'movedCount'
      | 'movedTotal'
      | 'cardsStillExiled'
      | 'cardsDrawnThisTurn'
      | 'cardsDiscardedThisTurn'
      | 'greatestDamageThisTurn'
      | 'creaturesAttackedThisTurn'
      | 'creaturesDealtCombatDamageThisTurn'
      | 'opponentsAttackedThisTurn'
      | 'opponentsCombatDamagedThisTurn'
      | 'energyPaidOrLostThisTurn'
      | 'experienceCounters'
      | 'countersOnPlayers'
      | 'energyCounters'
      | 'damagedExcessThisTurn'
      | 'partySize'
      | 'suspendedCards'
      | 'spellsCastThisTurn'
      | 'greatestManaValueCast'
      | 'totalManaValueCast'
      | 'cardsToGraveyardThisTurn'
      | 'sacrificedAsCost'
      | 'emergeSacrificedToughness'
      | 'casualtyPaid'
      | 'conspirePaid'
      | 'tappedAsCostPower'
      | 'countersRemovedAsCost'
      | 'exiledAsCost'
      | 'revealedCard'
      | 'cardTypesAmong'
      | 'differentManaValuesAmong'
      | 'differentNamesAmong'
      | 'differentPowersAmong'
      | 'creatureTypesAmong'
      | 'planeswalkerTypesAmong'
      | 'basicLandTypesAmong'
      | 'counterKindsAmong'
      | 'greatestSharedCreatureType'
      | 'colorsAmong';
  }
>;

const CREATURE_TYPE_SET: ReadonlySet<string> = new Set(CREATURE_TYPES);
const PLANESWALKER_TYPE_SET: ReadonlySet<string> = new Set(PLANESWALKER_TYPES);

/** The subtypes a record of `TurnLog.died` holds (the records of `entered` and `left` hold none). */
function subtypesOf(e: object): readonly string[] {
  return 'subtypes' in e && Array.isArray(e.subtypes) ? e.subtypes : [];
}

/** The owner a record of `TurnLog.died` holds (`owner`, kept only when it is not the controller); the records of `entered` and `left` hold none, so their controller is read. */
function ownerOfDeath(e: { readonly controller: SeatId }): SeatId {
  return 'owner' in e && typeof e.owner === 'number' ? e.owner : e.controller;
}

/** History uses the event's controller and types, never the object's current zone or characteristics. */
export function historyCount(
  state: GameState,
  amount: Extract<Amount, { kind: 'enteredThisTurn' | 'diedThisTurn' }>,
  controller: SeatId,
): number {
  // CR 700.9, 603.10a: "a modified creature died": the deaths record whether the permanent was modified as it left.
  const onlyModified = amount.kind === 'diedThisTurn' && amount.modified === true;
  // CR 207.2c (Revolt): "a permanent left the battlefield under your control this turn" reads every permanent that left, to any zone.
  const entries =
    amount.kind === 'enteredThisTurn'
      ? state.turnLog.entered
      : amount.leftBattlefield === true
        ? (state.turnLog.left ?? [])
        : state.turnLog.died.filter((e) => !onlyModified || e.modified);
  // CR 205.3: "another Human died": the deaths record the subtypes the permanent had as it left.
  const subtype = amount.kind === 'diedThisTurn' ? amount.subtype : undefined;
  // CR 205.3 (Cult Conscript): "a non-Skeleton creature died": the permanents without that subtype as they left.
  const notSubtype = amount.kind === 'diedThisTurn' ? amount.notSubtype : undefined;
  // CR 400.3, 108.3 (Caller of the Claw): "put into your graveyard": the permanents the controller of the effect owned, whoever controlled them.
  const owned = amount.kind === 'diedThisTurn' && amount.intoYourGraveyard === true;
  const matching = entries.filter(
    (e) =>
      (amount.controller === 'any' || e.controller === controller) &&
      (!owned || ownerOfDeath(e) === controller) &&
      (subtype === undefined || subtypesOf(e).includes(subtype)) &&
      (notSubtype === undefined || !subtypesOf(e).includes(notSubtype)) &&
      (amount.types === undefined || amount.types.every((t) => e.types.includes(t))) &&
      (amount.token === undefined || amount.token === e.token),
  );
  if (amount.kind === 'diedThisTurn' && amount.stat === 'power') {
    return Math.max(
      0,
      matching.reduce(
        (sum, e) => sum + ('power' in e && typeof e.power === 'number' ? e.power : 0),
        0,
      ),
    );
  }
  return matching.length;
}

/** The amount kinds `stateAmountOf` reads. */
export function isStateAmount(amount: Exclude<Amount, number>): amount is StateAmount {
  return (
    amount.kind === 'toughnessOf' ||
    amount.kind === 'countersOn' ||
    amount.kind === 'aggregate' ||
    amount.kind === 'attackersGreatestPower' ||
    amount.kind === 'attackersTotalPower' ||
    amount.kind === 'greatestAmongSacrificed' ||
    amount.kind === 'devotion' ||
    amount.kind === 'commanderColors' ||
    amount.kind === 'commanderManaValue' ||
    amount.kind === 'commanderCasts' ||
    amount.kind === 'thisWay' ||
    amount.kind === 'opponentsWithMore' ||
    amount.kind === 'chosenPlayerLead' ||
    amount.kind === 'chosenValue' ||
    amount.kind === 'statGapToMost' ||
    amount.kind === 'opponentCount' ||
    amount.kind === 'opponentsPoisonCounters' ||
    amount.kind === 'greatestCardsDrawnByAnOpponent' ||
    amount.kind === 'opponentsAttackedThisCombat' ||
    amount.kind === 'enlistedPower' ||
    amount.kind === 'movedCount' ||
    amount.kind === 'movedTotal' ||
    amount.kind === 'cardsStillExiled' ||
    amount.kind === 'cardsDrawnThisTurn' ||
    amount.kind === 'cardsDiscardedThisTurn' ||
    amount.kind === 'greatestDamageThisTurn' ||
    amount.kind === 'creaturesAttackedThisTurn' ||
    amount.kind === 'creaturesDealtCombatDamageThisTurn' ||
    amount.kind === 'opponentsAttackedThisTurn' ||
    amount.kind === 'opponentsCombatDamagedThisTurn' ||
    amount.kind === 'energyPaidOrLostThisTurn' ||
    amount.kind === 'experienceCounters' ||
    amount.kind === 'countersOnPlayers' ||
    amount.kind === 'energyCounters' ||
    amount.kind === 'damagedExcessThisTurn' ||
    amount.kind === 'partySize' ||
    amount.kind === 'suspendedCards' ||
    amount.kind === 'spellsCastThisTurn' ||
    amount.kind === 'greatestManaValueCast' ||
    amount.kind === 'totalManaValueCast' ||
    amount.kind === 'cardsToGraveyardThisTurn' ||
    amount.kind === 'sacrificedAsCost' ||
    amount.kind === 'emergeSacrificedToughness' ||
    amount.kind === 'casualtyPaid' ||
    amount.kind === 'conspirePaid' ||
    amount.kind === 'tappedAsCostPower' ||
    amount.kind === 'countersRemovedAsCost' ||
    amount.kind === 'exiledAsCost' ||
    amount.kind === 'revealedCard' ||
    amount.kind === 'cardTypesAmong' ||
    amount.kind === 'differentManaValuesAmong' ||
    amount.kind === 'differentNamesAmong' ||
    amount.kind === 'differentPowersAmong' ||
    amount.kind === 'creatureTypesAmong' ||
    amount.kind === 'planeswalkerTypesAmong' ||
    amount.kind === 'basicLandTypesAmong' ||
    amount.kind === 'counterKindsAmong' ||
    amount.kind === 'greatestSharedCreatureType' ||
    amount.kind === 'colorsAmong'
  );
}

/**
 * CR 700.5: the mana symbols among `cost` that are one of `colors`. A hybrid symbol ({W/U}, {2/W}, {C/W}) or a
 * Phyrexian one ({W/P}) counts once for the colors it has among the set; a generic, colorless, snow or {X} symbol
 * counts for none (CR 700.5: "mana symbols of that color").
 */
/** The stat of one object as `derive` gives it, or null for an object that has none (CR 208.3: a noncreature). */
export function statOf(
  state: GameState,
  id: ObjectId,
  stat: 'power' | 'toughness' | 'manaValue' | 'counters',
  /** With `counters`: only the counters of this kind (CR 122.1), not every kind. */
  counter?: string,
): number | null {
  const obj = state.objects[id];
  if (obj === undefined) return null;
  // CR 122.1: counters belong to no layer; every kind on the object counts.
  if (stat === 'counters') {
    return counter === undefined
      ? Object.values(obj.counters).reduce((n, c) => n + c, 0)
      : (obj.counters[counter] ?? 0);
  }
  const d = derive(state, obj);
  if (stat === 'power') return d.power;
  if (stat === 'toughness') return d.toughness;
  return manaValueOfCost(d.manaCost, obj);
}

function aggregateOf(
  state: GameState,
  amount: Extract<Amount, { kind: 'aggregate' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[] = [],
): number {
  const filter: ObjectFilter = amount.filter;
  const zone = filter.zone ?? (filter.stackKind ? 'stack' : 'battlefield');
  let best = 0;
  let total = 0;
  // Benthic Anomaly (CR 608.2c, 608.2h): "the total power of those creatures": the permanents chosen earlier in this resolution, each as it is now or as it last was.
  if (amount.chosen !== undefined) {
    for (const id of ctx.chosenObjects?.[amount.chosen] ?? []) {
      const value =
        state.objects[id]?.zone === 'battlefield'
          ? statOf(state, id, amount.stat, amount.counter)
          : amount.stat === 'power'
            ? (state.lki[id]?.power ?? null)
            : amount.stat === 'toughness'
              ? (state.lki[id]?.toughness ?? null)
              : null;
      if (value === null) continue;
      best = Math.max(best, value);
      total += value;
    }
    return amount.how === 'greatest' ? Math.max(0, best) : Math.max(0, total);
  }
  // Command the Dreadhorde (CR 202.3, 608.2b): "the total mana value of those cards", the targets of one slot that are still legal.
  if (amount.targets !== undefined) {
    for (const id of resolveObjects(state, { kind: 'target', id: amount.targets }, ctx, targets)) {
      const value = statOf(state, id, amount.stat, amount.counter);
      if (value === null) continue;
      best = Math.max(best, value);
      total += value;
    }
    return amount.how === 'greatest' ? Math.max(0, best) : Math.max(0, total);
  }
  for (const id of objectsInZone(state, zone)) {
    if (id === ctx.excluded) continue;
    const obj = state.objects[id];
    if (obj === undefined || !matchesFilter(state, obj, filter, ctx)) continue;
    // CR 406.3 (Ulamog, the Defiler): a card exiled face down has no characteristics, so no mana value or any other stat.
    if (obj.exiledFaceDown === true) continue;
    const value = statOf(state, id, amount.stat, amount.counter);
    if (value === null) continue;
    best = Math.max(best, value);
    total += value;
  }
  // CR 107.1b: a negative total counts as 0.
  return amount.how === 'greatest' ? Math.max(0, best) : Math.max(0, total);
}

/**
 * CR 205.2a, (D-518): "the number of card types among cards in your graveyard": the card types the objects the filter matches have between them, each once.
 * The types are those of the cards where they are (`derive` of an object in a graveyard or exile is its printed types); a supertype or subtype is no card type.
 */
function cardTypesAmongOf(
  state: GameState,
  filter: ObjectFilter,
  ctx: SelectContext,
  also?: ObjectFilter,
  permanentOnly = false,
): number {
  const seen = new Set<string>();
  // `also` (Happily Ever After: "among permanents you control and/or cards in your graveyard"): the objects of the second filter add their types to the same set.
  for (const f of also === undefined ? [filter] : [filter, also]) {
    for (const id of objectsInZone(state, f.zone ?? 'graveyard')) {
      if (id === ctx.excluded) continue;
      const obj = state.objects[id];
      if (obj === undefined || !matchesFilter(state, obj, f, ctx)) continue;
      for (const type of derive(state, obj).types) {
        if (!permanentOnly || isPermanentType(type)) seen.add(type);
      }
    }
  }
  return seen.size;
}

/**
 * CR 202.3 (Eris, Roar of the Storm): "the number of different mana values among instant and sorcery cards in your graveyard": the distinct mana values of the objects the filter
 * matches, each once. The mana value is that of the card where it is (CR 202.3b: an object that is not a spell has its mana cost's value; no mana cost is 0, CR 202.1b).
 */
function differentManaValuesAmongOf(
  state: GameState,
  filter: ObjectFilter,
  ctx: SelectContext,
): number {
  const zone = filter.zone ?? 'graveyard';
  const seen = new Set<number>();
  for (const id of objectsInZone(state, zone)) {
    if (id === ctx.excluded) continue;
    const obj = state.objects[id];
    if (obj === undefined || !matchesFilter(state, obj, filter, ctx)) continue;
    seen.add(manaValueOfCost(derive(state, obj).manaCost, obj));
  }
  return seen.size;
}

/**
 * CR 201.2, 111.4 (Neriv, Crackling Vanguard): "the number of differently named tokens you control": the distinct names of the battlefield permanents the filter matches, each once.
 */
function differentNamesAmongOf(state: GameState, filter: ObjectFilter, ctx: SelectContext): number {
  const seen = new Set<string>();
  for (const id of objectsInZone(state, filter.zone ?? 'battlefield')) {
    if (id === ctx.excluded) continue;
    const obj = state.objects[id];
    if (obj === undefined || !matchesFilter(state, obj, filter, ctx)) continue;
    seen.add(derive(state, obj).name);
  }
  return seen.size;
}

/**
 * CR 208.1, 613.4 (Augur of Autumn): "creatures with different powers": the distinct powers of the battlefield permanents the filter matches, each once, as the permanents have them now
 * (through `derive`, so every layer 7 effect applies). A permanent with no power is not counted.
 */
function differentPowersAmongOf(
  state: GameState,
  filter: ObjectFilter,
  ctx: SelectContext,
): number {
  const seen = new Set<number>();
  for (const id of objectsInZone(state, filter.zone ?? 'battlefield')) {
    if (id === ctx.excluded) continue;
    const obj = state.objects[id];
    if (obj === undefined || !matchesFilter(state, obj, filter, ctx)) continue;
    const power = derive(state, obj).power;
    if (typeof power === 'number') seen.add(power);
  }
  return seen.size;
}

/**
 * CR 205.3m (Valiant Changeling): "the number of creature types among creatures you control": the creature types (not the other subtypes, CR 205.3d) of the battlefield permanents the
 * filter matches, each once, as the permanents have them now (layers 1 and 4, through `derive`: a permanent with every creature type has them all).
 */
function creatureTypesAmongOf(state: GameState, filter: ObjectFilter, ctx: SelectContext): number {
  const seen = new Set<string>();
  for (const id of objectsInZone(state, filter.zone ?? 'battlefield')) {
    if (id === ctx.excluded) continue;
    const obj = state.objects[id];
    if (obj === undefined || !matchesFilter(state, obj, filter, ctx)) continue;
    for (const subtype of derive(state, obj).subtypes) {
      if (CREATURE_TYPE_SET.has(subtype)) seen.add(subtype);
    }
  }
  return seen.size;
}

/**
 * CR 205.3j (Tam, the Possibility): "the number of planeswalker types among planeswalkers you control": the planeswalker types (not the other subtypes) of the battlefield permanents
 * the filter matches, each once, as the permanents have them now (layers 1 and 4, through `derive`).
 */
function planeswalkerTypesAmongOf(
  state: GameState,
  filter: ObjectFilter,
  ctx: SelectContext,
): number {
  const seen = new Set<string>();
  for (const id of objectsInZone(state, filter.zone ?? 'battlefield')) {
    if (id === ctx.excluded) continue;
    const obj = state.objects[id];
    if (obj === undefined || !matchesFilter(state, obj, filter, ctx)) continue;
    for (const subtype of derive(state, obj).subtypes) {
      if (PLANESWALKER_TYPE_SET.has(subtype)) seen.add(subtype);
    }
  }
  return seen.size;
}

/**
 * CR 205.3i, 207.2c (Domain; Leyline Binding): "the number of basic land types among lands you control": the basic land types (Plains, Island, Swamp, Mountain, Forest) of the battlefield
 * permanents the filter matches, each once, as the permanents have them now (layers 1 and 4, through `derive`: a land with another land type set by an effect counts what it has).
 */
function basicLandTypesAmongOf(state: GameState, filter: ObjectFilter, ctx: SelectContext): number {
  const seen = new Set<string>();
  for (const id of objectsInZone(state, filter.zone ?? 'battlefield')) {
    if (id === ctx.excluded) continue;
    const obj = state.objects[id];
    if (obj === undefined || !matchesFilter(state, obj, filter, ctx)) continue;
    for (const subtype of derive(state, obj).subtypes) {
      if (Object.hasOwn(BASIC_LAND_TYPES, subtype)) seen.add(subtype);
    }
  }
  return seen.size;
}

/**
 * CR 205.3m, 702.73a (Skemfar Shadowsage): "the greatest number of creatures you control that have a creature type in common": for each creature type, how many of the battlefield
 * permanents the filter matches have it (as they have it now, through `derive`: a permanent with every creature type has each); the greatest of those counts. 0 when none has a type.
 */
function greatestSharedCreatureTypeOf(
  state: GameState,
  filter: ObjectFilter,
  ctx: SelectContext,
): number {
  const perType = new Map<string, number>();
  let greatest = 0;
  for (const id of objectsInZone(state, filter.zone ?? 'battlefield')) {
    if (id === ctx.excluded) continue;
    const obj = state.objects[id];
    if (obj === undefined || !matchesFilter(state, obj, filter, ctx)) continue;
    for (const subtype of derive(state, obj).subtypes) {
      if (!CREATURE_TYPE_SET.has(subtype)) continue;
      const n = (perType.get(subtype) ?? 0) + 1;
      perType.set(subtype, n);
      if (n > greatest) greatest = n;
    }
  }
  return greatest;
}

/**
 * CR 105.2, 105.2c (Vivid): "the number of colors among permanents you control": the colors of the battlefield permanents the filter matches, each once, as the permanents
 * have them now (layers 1, 4 and 5, through `derive`); colorless is no color.
 */
function colorsAmongOf(
  state: GameState,
  filter: ObjectFilter,
  ctx: SelectContext,
  andSpellsCast = false,
): number {
  const seen = new Set<string>();
  for (const id of objectsInZone(state, 'battlefield')) {
    if (id === ctx.excluded) continue;
    const obj = state.objects[id];
    if (obj === undefined || !matchesFilter(state, obj, filter, ctx)) continue;
    for (const color of derive(state, obj).colors) seen.add(color);
  }
  // CR 601.2i (First Family): the colors the controller's spells had as they were cast this turn (a copy is not cast, CR 707.10).
  if (andSpellsCast) {
    for (const s of state.turnLog.castSpells) {
      if (s.seat !== ctx.controller) continue;
      for (const color of s.colors ?? []) seen.add(color);
    }
  }
  return seen.size;
}

export { playerStatOf };

/** The opponents of `seat` still in the game whose stat is greater than `seat`'s (D-131). */
export function opponentsWithMore(
  state: GameState,
  seat: SeatId,
  stat: PlayerStat,
  /** D-626: count the opponents whose stat is less than `seat`'s instead. */
  fewer = false,
  /** Isolated Watchtower (CR 602.5b): "at least two more lands than you": the least difference that counts (1 is "more than"). */
  by = 1,
): number {
  const mine = playerStatOf(state, seat, stat);
  return opponentsOf(state, seat).filter((o) =>
    fewer ? playerStatOf(state, o, stat) <= mine - by : playerStatOf(state, o, stat) >= mine + by,
  ).length;
}

/**
 * The number an amount stands for. `targets` are the resolving object's targets that are still
 * legal, so `of: target` reads what the player chose. A value read from an object uses its current
 * information while it is where the effect expected it, and last-known information once it left
 * or the effect moved it (CR 608.2h, 113.7a): "Its controller gains life equal to its power" after
 * the creature was exiled gives the power it last had.
 */
/**
 * What the earlier instructions of this resolution did, for the `thisWay` amounts and conditions. Every count is the one the instructions kept, except `chosenStillOnBattlefield` (Disorienting
 * Choice, CR 608.2c, 400.7): the permanents a `controllersMayExile` named that are still on the battlefield as the same objects, counted as it is read (a permanent that was exiled, or that left
 * any other way, is a new object).
 */
export function thisWayCount(
  state: GameState,
  thisWay: ThisWayCounts | undefined,
  what: ThisWayKind,
): number {
  if (what === 'chosenStillOnBattlefield') {
    return (thisWay?.chosenPermanents ?? []).filter(
      (id) => state.objects[id]?.zone === 'battlefield',
    ).length;
  }
  return thisWay?.[what] ?? 0;
}

export function amountOf(
  state: GameState,
  amount: Amount,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): number {
  if (typeof amount === 'number') return amount;
  if (amount.kind === 'lifeGainedThisTurn')
    return state.turnLog.lifeGainedTotal[ctx.controller] ?? 0;
  if (amount.kind === 'asCast') {
    // CR 601.2i: the number worked out as the spell was cast, from last-known information once the spell has left the stack.
    const spell = ctx.source === null ? null : objectOrLki(state, ctx.source);
    return spell?.stack?.castAmount ?? 0;
  }
  if (amount.kind === 'controllerLifeLostThisTurn') {
    return getSeat(state, ctx.controller).lifeLostThisTurn;
  }
  if (amount.kind === 'damageToThisThisTurn') {
    // CR 120.3, 603.10a: read through the id the permanent had on the battlefield, which a leaves-the-battlefield ability still has as its source.
    return ctx.source === null
      ? 0
      : (state.turnLog.damageToObjects?.[ctx.source]?.[ctx.controller] ?? 0);
  }
  // CR 119.1, 903.7 (Shadow of Mortality): how far the controller's life total is below the starting life total, never below 0.
  if (amount.kind === 'lifeBelowStarting') {
    return Math.max(0, state.settings.startingLife - getSeat(state, ctx.controller).life);
  }
  if (amount.kind === 'opponentsLifeLostThisTurn') {
    // CR 119.3, 102.2: the life lost this turn by every opponent still in the game, added up.
    return opponentsOf(state, ctx.controller).reduce(
      (total, seat) => total + getSeat(state, seat).lifeLostThisTurn,
      0,
    );
  }
  if (amount.kind === 'lifeGainedOrLostThisTurn') {
    return Math.max(
      state.turnLog.lifeGainedTotal[ctx.controller] ?? 0,
      getSeat(state, ctx.controller).lifeLostThisTurn,
    );
  }
  if (amount.kind === 'enteredThisTurn' || amount.kind === 'diedThisTurn') {
    return historyCount(state, amount, ctx.controller);
  }
  // CR 603.10a, 113.7a (D-654): the Auras the controller controlled that were attached to the permanent the trigger is about, as it left.
  if (amount.kind === 'aurasAttachedToTriggerSubject') {
    const left = ctx.triggerSubject === undefined ? undefined : state.lki[ctx.triggerSubject];
    return (left?.auras ?? []).filter((a) => a.controller === ctx.controller).length;
  }
  // CR 102.1, 608.2c: the number of players the selector names as the amount is read ("for each player who lost life this turn").
  if (amount.kind === 'playerCount') {
    return resolvePlayers(state, amount.of, ctx, targets).length;
  }
  if (amount.kind === 'greatestCountOfAnOpponent') {
    // CR 109.4: each opponent still in the game in turn is "you" of the filter; the greatest of the counts.
    let greatest = 0;
    // CR 109.4: "a player controls" (`anyPlayer`) counts every player still in the game, the controller too.
    const seats =
      amount.anyPlayer === true
        ? seatsInOrder(state, ctx.controller)
        : opponentsOf(state, ctx.controller);
    for (const seat of seats) {
      const count = countMatching(
        state,
        { ...amount.filter, controller: 'you' },
        { ...ctx, controller: seat },
      );
      if (count > greatest) greatest = count;
    }
    return greatest;
  }
  if (amount.kind === 'damageDealtToThisTurn') {
    // CR 120.3: the damage every source has dealt to the player this turn (damage prevented was never dealt).
    // CR 102.2, 101.4 (Notorious Throng: "the damage dealt to your opponents this turn"): the total over every player the selector names.
    if (amount.noncombat === true) {
      // The card's ruling: damage dealt to an opponent who has since lost the game still counts.
      const seats =
        amount.player.kind === 'eachOpponent'
          ? state.seats.map((_, seat) => seat).filter((seat) => seat !== ctx.controller)
          : resolvePlayers(state, amount.player, ctx, targets);
      return seats.reduce(
        (total, seat) => total + (state.turnLog.noncombatDamageTaken?.[seat] ?? 0),
        0,
      );
    }
    return resolvePlayers(state, amount.player, ctx, targets).reduce(
      (total, seat) => total + (state.turnLog.damageTaken[seat] ?? 0),
      0,
    );
  }
  // CR 119.1 (Profane Transfusion): the largest life total of the players the selector names less the smallest.
  if (amount.kind === 'lifeTotalDifference') {
    const lives = resolvePlayers(state, amount.players, ctx, targets).map(
      (seat) => getSeat(state, seat).life,
    );
    return lives.length < 2 ? 0 : Math.max(...lives) - Math.min(...lives);
  }
  // CR 119.1: "the highest life total among all players".
  if (amount.kind === 'greatestLifeTotal') {
    const lives = resolvePlayers(state, amount.players, ctx, targets).map(
      (seat) => getSeat(state, seat).life,
    );
    return lives.length === 0 ? 0 : Math.max(...lives);
  }
  if (amount.kind === 'lifeTotalOf') {
    const seat = resolvePlayers(state, amount.player, ctx, targets)[0];
    return seat === undefined ? 0 : getSeat(state, seat).life;
  }
  // CR 401.1, 701.17a (Singularity Rupture): the cards in the library of the player the selector names; a `mill` reads it for each player it affects (`millAmountFor`).
  if (amount.kind === 'cardsInLibraryOf') {
    const seat = resolvePlayers(state, amount.player, ctx, targets)[0];
    return seat === undefined ? 0 : getSeat(state, seat).library.length;
  }
  // CR 122.1i, 728.1 (Mariposa Military Base, Vault 12: The Necropolis): the rad counters of the players the selector names, each still in the game, added up.
  if (amount.kind === 'radCounters') {
    return resolvePlayers(state, amount.players, ctx, targets).reduce(
      (total, seat) => total + (getSeat(state, seat).rad ?? 0),
      0,
    );
  }
  // CR 122.1, 107.1b: the limit less the player's poison counters now; a negative result is 0.
  if (amount.kind === 'poisonShortfall') {
    const seat = resolvePlayers(state, amount.player, ctx, targets)[0];
    return seat === undefined ? 0 : Math.max(0, amount.limit - getSeat(state, seat).poison);
  }
  if (amount.kind === 'enteredX') {
    // CR 107.3m, 107.3g (Hylda group 3): the X of the spell the permanent resolved from, which the permanent remembers (`GameObject.castX`), or last-known information
    // when it has left; a permanent that was not cast has none.
    const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
    return source?.castX ?? 0;
  }
  if (amount.kind === 'monstrousX') {
    // CR 701.37c, 107.3c: the X of the monstrosity that made the permanent with the ability monstrous, which the permanent remembers (`GameObject.monstrousX`), or last-known
    // information when it has left; a permanent that is not monstrous has none.
    const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
    return source?.monstrousX ?? 0;
  }
  if (amount.kind === 'turnedUpX') {
    // CR 702.37e, 107.3 (Bane of the Living): the X paid for the morph cost that turned the permanent face up, which it remembers (`GameObject.turnedUpX`), or last-known information
    // when it has left; 0 for a permanent an effect turned up, which paid no cost.
    const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
    return source?.turnedUpX ?? 0;
  }
  if (amount.kind === 'lifePaidAsEntered') {
    // CR 119.4, 614.12, 400.7: the life the permanent paid as it entered, which it remembers (`GameObject.chosen`), or last-known information when it has left.
    const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
    return source?.chosen?.lifePaid ?? 0;
  }
  // CR 706.2 (Galadriel group 3): "where X is the result": the natural result of the die rolled earlier in this resolution (0 when none was: `validateCard` forbids that).
  if (amount.kind === 'dieResult') return ctx.dieResult ?? 0;
  // CR 601.2h, 602.2b (Mr. House): the mana spent to activate the ability that is resolving.
  if (amount.kind === 'manaSpentOnAbility') {
    return manaSpentOf(
      ctx.thisObject === undefined ? null : (state.objects[ctx.thisObject] ?? null),
      amount.fromType,
    );
  }
  // CR 706.1, 706.2 (Luck Bobblehead): "for each even result": the dice rolled together by this resolution whose result matches.
  if (amount.kind === 'diceResultCount') {
    const m = amount.match;
    return (ctx.diceResults ?? []).filter((r) => ('even' in m ? r % 2 === 0 : r === m.equals))
      .length;
  }
  // CR 705.2 (Yusri, Squee's Revenge, Ral Zarek): the coins flipped by this resolution so far.
  if (amount.kind === 'coinFlipsMade') return ctx.coinTally?.made ?? 0;
  if (amount.kind === 'coinFlipsWon') return ctx.coinTally?.won ?? 0;
  if (amount.kind === 'coinFlipsHeads') return ctx.coinTally?.heads ?? 0;
  if (amount.kind === 'coinFlipsLost') return ctx.coinTally?.lost ?? 0;
  // CR 608.2d, 107.1 (Yusri): the number the controller chose earlier in this resolution.
  if (amount.kind === 'chosenNumber') return ctx.chosenNumber ?? 0;
  // CR 706.3 (Reckless Endeavor): "the other result" of the two dice rolled, the one the controller did not choose.
  if (amount.kind === 'otherDieResult') return ctx.otherDieResult ?? 0;
  if (amount.kind === 'x') {
    // CR 107.3a: the X announced for the spell or ability on the stack; 0 anywhere else (CR 107.3g).
    if (ctx.x !== undefined) return ctx.x;
    const x = ctx.source === null ? null : (state.objects[ctx.source]?.stack?.x ?? null);
    return x ?? 0;
  }

  // D-095: "for each creature on the battlefield": counted now, as the instruction runs.
  if (amount.kind === 'countOf') {
    // CR 109.4, 608.2c (Hylda group 3): "for each tapped creature target opponent controls": the player is a target, read now, with the targets.
    const controlled = amount.filter.controlledBy;
    const owner = amount.filter.owner;
    const filterContext = {
      ...ctx,
      ...(controlled === undefined
        ? {}
        : { controllers: resolvePlayers(state, controlled, ctx, targets) }),
      ...(owner === undefined ? {} : { owners: resolvePlayers(state, owner, ctx, targets) }),
    };
    return countMatching(state, amount.filter, filterContext);
  }
  // D-120: "the total life lost this way": what the earlier `loseLife` of this resolution made players lose.
  if (amount.kind === 'lifeLostThisWay') return ctx.lifeLost ?? 0;
  // D-365: "the life that player lost this turn" is read for each player the `loseLife` effect affects (`lifeAmountFor`), never here: `validateCard` allows it
  // only as the whole amount of that effect, so this is not reached for a card.
  if (amount.kind === 'lifeLostThisTurn') return 0;
  // Issue 101: "the number of creatures attacking them" is read for each player the `loseLife` effect affects (`lifeAmountFor`), as `lifeLostThisTurn` is.
  if (amount.kind === 'attackersOfAffected') return 0;
  // CR 402.1: "the number of cards in that player's hand" is read for each player the `dealDamage` effect hurts (`runDealDamage`), never here: `validateCard` allows it only
  // as the whole amount of that effect.
  if (amount.kind === 'cardsInHandOfAffected') return 0;
  if (amount.kind === 'permanentsOfAffected') return 0;
  // D-194: "the number of profit votes": the players who voted for that option in the vote of this resolution (CR 701.38a).
  if (amount.kind === 'votesFor') return ctx.votes?.[amount.option] ?? 0;
  // Wheel of Misfortune: the highest number every player revealed.
  if (amount.kind === 'highestSecretNumber') {
    return Math.max(0, ...(ctx.secretNumbers ?? []).map((n) => n.value));
  }
  // CR 701.38a, 701.38b (Círdan the Shipwright): the votes for the player who is "you" here (each player, in a `forEachPlayer` that runs as each).
  if (amount.kind === 'votesReceived') return ctx.votes?.[seatOption(ctx.controller)] ?? 0;
  // CR 701.38a, 701.38b (Trap the Trespassers): the votes for the permanent `of` names (as it is now).
  if (amount.kind === 'votesForObject') {
    const id = resolveObjects(state, amount.of, ctx, targets)[0];
    return id === undefined ? 0 : (ctx.votes?.[objectOption(id)] ?? 0);
  }
  // D-133: "that much" for the damage that caused the trigger (CR 120.3).
  if (amount.kind === 'triggerDamage') return ctx.triggerDamage ?? 0;
  if (amount.kind === 'triggerTargetCount') return ctx.triggerTargetCount ?? 0;
  // CR 702.29a, 107.3 (Shark Typhoon): the X announced for the cycling cost that made this trigger ("When you cycle this card"), carried as the number of its event.
  if (amount.kind === 'triggerCycleX') return ctx.triggerDamage ?? 0;
  // CR 508.1 (issue 81, The Ur-Sphinx): the creatures of the declaration that matched the batch trigger, carried as the number of its event.
  if (amount.kind === 'triggerAttackerCount') return ctx.triggerDamage ?? 0;
  // CR 509.1h, 506.4 (She-Hulk, Wallbreaker): the creatures blocking the attacker the trigger is about, those still on the battlefield, as the instruction runs.
  if (amount.kind === 'blockersOfTriggerSubject') {
    const attacker = ctx.triggerSubject;
    // CR 506.4: an attacker removed from combat is blocked by nothing, though its blockers stay blocking creatures (CR 509.1g).
    if (
      attacker === undefined ||
      !(state.combat?.attackers ?? []).some((a) => a.object === attacker)
    ) {
      return 0;
    }
    return (state.combat?.blocks ?? []).filter(
      (b) => b.attacker === attacker && state.objects[b.blocker]?.zone === 'battlefield',
    ).length;
  }
  // CR 603.2c (Malcolm): the opponents the batch's sources dealt damage to, carried as the number of its event.
  if (amount.kind === 'triggerDamagedPlayerCount') return ctx.triggerDamage ?? 0;
  // CR 603.10a, 608.2h (The Skullspore Nexus): the creatures of the batch that died, each as it last existed; CR 107.1b: not below 0.
  if (amount.kind === 'diedBatchTotalPower') {
    let sum = 0;
    for (const id of ctx.triggerCards ?? []) {
      sum += state.lki[id]?.power ?? 0;
    }
    return Math.max(0, sum);
  }
  // CR 205.2a, 603.2c: "for each card type among those cards": the types of the cards of the batch that caused the trigger, each once, as they are or as they last were.
  if (amount.kind === 'cardTypesAmongTriggerCards') {
    const seen = new Set<string>();
    for (const id of ctx.triggerCards ?? []) {
      const obj = objectOrLki(state, id);
      if (obj === null) continue;
      for (const type of derive(state, obj).types) seen.add(type);
    }
    return seen.size;
  }
  // CR 107.3, 113.7a (Quandrix Unlimited group E): the X of the spell that caused a cast trigger, as it is on the stack or as it last was.
  if (amount.kind === 'triggerSpellX') {
    const spell = ctx.triggerSubject === undefined ? null : objectOrLki(state, ctx.triggerSubject);
    return spell?.stack?.x ?? 0;
  }
  // D-110: "for each time it was kicked": the source's own count, or what its last-known information says.
  if (amount.kind === 'timesKicked') {
    return ctx.source === null ? 0 : timesKickedOf(objectOrLki(state, ctx.source));
  }
  // CR 702.157a: "for each time its squad cost was paid": the source's own count, or what its last-known information says.
  if (amount.kind === 'timesSquadPaid') {
    const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
    return source === null ? 0 : (source.stack?.squads ?? source.squads ?? 0);
  }
  // CR 702.140c, 730.2: "the number of times this creature has mutated": the source's own components beyond the first, or what its last-known information says.
  if (amount.kind === 'timesMutated') {
    return timesMutatedOf(ctx.source === null ? null : objectOrLki(state, ctx.source));
  }
  // D-183: "the amount of mana spent to cast it": the spell that is the source (a `castSpell` trigger with `self`), as it is or as it last was.
  if (amount.kind === 'manaSpent') {
    // D-217 (CR 113.7a): "the amount of mana spent to cast that spell": the spell the ability targeted, as it last was once countered.
    if (amount.of !== undefined) {
      // D-646 (CR 601.2h, 113.7a): the spell that caused the trigger, as it is or as it last was.
      if (amount.of.kind === 'triggerSubject') {
        const id = ctx.triggerSubject;
        return manaSpentOf(
          id === undefined ? null : objectOrLki(state, id),
          amount.fromType,
          amount.snow === true,
          amount.colors === true,
        );
      }
      const slot = amount.of.id;
      const chosen = targets.find((t) => t.specId === slot);
      const spell = chosen?.kind === 'object' ? objectOrLki(state, chosen.id) : null;
      return manaSpentOf(spell, amount.fromType, amount.snow === true, amount.colors === true);
    }
    return ctx.source === null
      ? 0
      : manaSpentOf(
          objectOrLki(state, ctx.source),
          amount.fromType,
          amount.snow === true,
          amount.colors === true,
        );
  }
  // D-131: arithmetic on other amounts. Each is read as the instruction runs, like the amounts it is made of.
  if (amount.kind === 'half') {
    const n = amountOf(state, amount.of, ctx, targets);
    const divisor = amount.divisor ?? 2;
    return amount.round === 'down' ? Math.floor(n / divisor) : Math.ceil(n / divisor);
  }
  // D-321, CR 107.1b: a negative result of a calculation counts as 0.
  if (amount.kind === 'minus') {
    return Math.max(0, amountOf(state, amount.of, ctx, targets) - amount.by);
  }
  if (amount.kind === 'multiple') return amount.factor * amountOf(state, amount.of, ctx, targets);
  if (amount.kind === 'sum') {
    return amount.of.reduce<number>((n, part) => n + amountOf(state, part, ctx, targets), 0);
  }
  if (amount.kind === 'difference') {
    // The positive difference of two numbers (Jaws of Defeat's rulings: subtract the smaller from the larger).
    const [a, b] = amount.of.map((part) => amountOf(state, part, ctx, targets));
    return Math.abs((a ?? 0) - (b ?? 0));
  }
  if (amount.kind === 'subtract') {
    // CR 107.1b (Mr. Foxglove): the first less the second; a negative result counts as 0.
    const [a, b] = amount.of.map((part) => amountOf(state, part, ctx, targets));
    return Math.max(0, (a ?? 0) - (b ?? 0));
  }
  if (amount.kind === 'extreme') {
    const values = amount.of.map((part) => amountOf(state, part, ctx, targets));
    return amount.pick === 'greater' ? Math.max(...values) : Math.min(...values);
  }
  // D-151: written into a delayed trigger as it is created; a card that still has it is read as nothing.
  if (amount.kind === 'exiledStillThere') return 0;
  // `eachKindCount` is written into the body of a `forEachCounterKind` as it runs (rules/counter-kinds.ts); one left is nothing.
  if (amount.kind === 'eachKindCount') return 0;
  // D-131: what the game says now (toughness, counters, greatest or total of a stat, devotion, ...).
  if (isStateAmount(amount)) return stateAmountOf(state, amount, ctx, targets);
  // D-151: "the difference": the limit less the mana value of the card, nothing when there is no card.
  if (amount.kind === 'shortfall') {
    if (resolveObjects(state, amount.of, ctx, targets)[0] === undefined) return 0;
    return Math.max(
      0,
      amount.limit - amountOf(state, { kind: 'manaValueOf', of: amount.of }, ctx, targets),
    );
  }
  // CR 202.3, 608.2c, 608.2h (Song of Inspiration): "the total mana value of those cards": every object the reference names, each from its last-known information once it has left.
  if (amount.kind === 'manaValueOf' && amount.total === true) {
    return resolveObjects(state, amount.of, ctx, targets).reduce((sum, objectId) => {
      const gone = state.objects[objectId];
      const cost = gone
        ? derive(state, gone).manaCost
        : (state.lki[objectId]?.characteristics.manaCost ?? null);
      return sum + manaValueOfCost(cost, gone ?? state.lki[objectId]?.object);
    }, 0);
  }
  const id = resolveObjects(state, amount.of, ctx, targets)[0];
  if (id === undefined) return 0;
  const live = state.objects[id];
  if (amount.kind === 'powerOf') {
    // CR 107.1b (Cultivator of Blades ruling): a negative power counts as 0 where a number of something is wanted; an object that left reads its last known power (CR 608.2h).
    if (live) return Math.max(0, derive(state, live).power ?? 0);
    return Math.max(0, state.lki[id]?.power ?? 0);
  }
  // CR 208.4b, 608.2h (Curie, Emergent Intelligence): the base power the object has now, or last had; a record of last-known information made before it was kept reads as 0.
  if (amount.kind === 'basePowerOf') {
    if (live) return Math.max(0, derive(state, live).basePower ?? 0);
    return Math.max(0, state.lki[id]?.basePower ?? 0);
  }
  // CR 105.2 (issue 145): the colors the object has now, or last had.
  if (amount.kind === 'colorsOf') {
    if (live) return derive(state, live).colors.length;
    return state.lki[id]?.characteristics.colors.length ?? 0;
  }
  // manaValueOf: CR 202.3. An {X} counts as the number announced while the object is a spell on the
  // stack and as 0 anywhere else (CR 202.3e); a spell that left the stack counts it from its
  // last-known information (CR 608.2h), which keeps the object as it was on the stack.
  const cost = live
    ? derive(state, live).manaCost
    : (state.lki[id]?.characteristics.manaCost ?? null);
  return manaValueOfCost(cost, live ?? state.lki[id]?.object);
}

export function stateAmountOf(
  state: GameState,
  amount: StateAmount,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): number {
  switch (amount.kind) {
    case 'toughnessOf': {
      const id = resolveObjects(state, amount.of, ctx, targets)[0];
      if (id === undefined) return 0;
      const live = state.objects[id];
      const toughness = live ? derive(state, live).toughness : state.lki[id]?.toughness;
      return Math.max(0, toughness ?? 0);
    }
    case 'countersOn': {
      const id = resolveObjects(state, amount.of, ctx, targets)[0];
      if (id === undefined) return 0;
      // CR 113.7a: an object that left the battlefield is read as it last existed.
      const obj = state.objects[id] ?? state.lki[id]?.object;
      // CR 122.1: "for each kind of counter on it" counts the kinds the object has at least one counter of.
      if (amount.kinds === true) {
        return Object.values(obj?.counters ?? {}).filter((n) => n > 0).length;
      }
      return Math.max(0, countersOfKind(obj?.counters, amount.counter) - (amount.minus ?? 0));
    }
    case 'aggregate': {
      // CR 109.4, 608.2c: "the greatest power among creatures they control", the player a target of the spell or ability: read now, with the targets.
      const controlled = amount.filter.controlledBy;
      return aggregateOf(
        state,
        amount,
        controlled === undefined
          ? ctx
          : { ...ctx, controllers: resolvePlayers(state, controlled, ctx, targets) },
        targets,
      );
    }
    case 'attackersTotalPower': {
      // CR 508.1, 608.2h: each matching attacker as the ability resolves (as it last existed if it left), a negative power subtracting; CR 107.1b: not below 0.
      let sum = 0;
      for (const id of ctx.triggerAttackers ?? []) {
        sum += statOf(state, id, 'power') ?? state.lki[id]?.power ?? 0;
      }
      return Math.max(0, sum);
    }
    case 'attackersGreatestPower': {
      // CR 508.1, 608.2h: the power of each declared attacker as the ability resolves (as it last existed if it left); CR 107.1b: not below 0.
      let best = 0;
      for (const id of ctx.triggerAttackers ?? []) {
        best = Math.max(best, statOf(state, id, 'power') ?? state.lki[id]?.power ?? 0);
      }
      return best;
    }
    case 'greatestAmongSacrificed': {
      // CR 701.21a, 608.2h, 113.7a: the stat each permanent sacrificed earlier in this resolution had as it last existed; CR 107.1b: not below 0.
      // "The total power of the creatures sacrificed this way" (Reign of the Pit) adds them, a negative power as it is; the sum is not below 0 either.
      let best = 0;
      let sum = 0;
      for (const id of ctx.sacrificed ?? []) {
        const known = state.lki[id]?.[amount.stat] ?? statOf(state, id, amount.stat) ?? 0;
        best = Math.max(best, known);
        sum += known;
      }
      return amount.total === true ? Math.max(0, sum) : best;
    }
    case 'cardTypesAmong':
      return cardTypesAmongOf(
        state,
        amount.filter,
        ctx,
        amount.also,
        amount.permanentOnly === true,
      );
    case 'differentManaValuesAmong':
      return differentManaValuesAmongOf(state, amount.filter, ctx);
    case 'differentNamesAmong':
      return differentNamesAmongOf(state, amount.filter, ctx);
    case 'differentPowersAmong':
      return differentPowersAmongOf(state, amount.filter, ctx);
    case 'creatureTypesAmong':
      return creatureTypesAmongOf(state, amount.filter, ctx);
    case 'planeswalkerTypesAmong':
      return planeswalkerTypesAmongOf(state, amount.filter, ctx);
    case 'basicLandTypesAmong':
      return basicLandTypesAmongOf(state, amount.filter, ctx);
    case 'counterKindsAmong':
      return counterKindsAmongOf(state, amount.filter, ctx);
    case 'greatestSharedCreatureType':
      return greatestSharedCreatureTypeOf(state, amount.filter, ctx);
    case 'colorsAmong':
      return colorsAmongOf(state, amount.filter, ctx, amount.andSpellsCast === true);
    case 'devotion':
      return devotionOf(state, ctx.controller, amount.colors);
    case 'commanderColors':
      return commanderIdentity(state, ctx.controller).length;
    case 'commanderManaValue':
      return amount.controlled === true
        ? commandersControlledManaValue(state, ctx.controller)
        : commandersManaValue(state, ctx.controller, amount.zones);
    case 'chosenValue':
      // CR 608.2d (Stinging Study): the value the controller chose as the sequence resolved.
      return ctx.chosenValue ?? 0;
    case 'commanderCasts': {
      if (amount.player !== undefined) {
        // CR 903.8: the player the selector names ("target player ... they've cast").
        const seat = resolvePlayers(state, amount.player, ctx, targets)[0];
        return seat === undefined ? 0 : commandersCastCount(state, seat);
      }
      // CR 903.8, 601.2f (Myth Unbound): the spell being cast, read as the cost is determined (`reductionFor`): the times this commander was cast from the command zone.
      if (amount.of === 'spell') {
        return ctx.castSpellCard === undefined || ctx.castSpellCard === null
          ? 0
          : (state.commanderCasts[ctx.castSpellCard] ?? 0);
      }
      if (amount.of !== 'triggerSubject') return commandersCastCount(state, ctx.controller);
      // D-229: the commander the event is about: the times this card was cast from the command zone.
      const subject =
        ctx.triggerSubject === undefined ? null : objectOrLki(state, ctx.triggerSubject);
      return subject?.card == null ? 0 : (state.commanderCasts[subject.card] ?? 0);
    }
    case 'thisWay':
      // Each player's own number, read by `lifeAmountFor`, never here (`validateCard` allows it only as the whole amount of a `loseLife`).
      if (amount.what === 'destroyedCreaturesOfAffected') return 0;
      return thisWayCount(state, ctx.thisWay, amount.what);
    case 'opponentsWithMore':
      return opponentsWithMore(
        state,
        ctx.controller,
        amount.stat,
        amount.fewer === true,
        amount.by ?? 1,
      );
    case 'chosenPlayerLead': {
      // CR 608.2c (Slithermuse): the stat of the player the resolution chose, more than the controller's, or 0.
      if (ctx.chosenPlayer === undefined || getSeat(state, ctx.chosenPlayer).hasLost) return 0;
      return Math.max(
        0,
        playerStatOf(state, ctx.chosenPlayer, amount.stat) -
          playerStatOf(state, ctx.controller, amount.stat),
      );
    }
    case 'statGapToMost': {
      // CR 608.2c (Scholarship Sponsor): the greatest `stat` among the players still in the game, less the controller's, or 0.
      const most = Math.max(
        ...state.seats.flatMap((s, id) =>
          s.hasLost ? [] : [playerStatOf(state, id, amount.stat)],
        ),
      );
      return Math.max(0, most - playerStatOf(state, ctx.controller, amount.stat));
    }
    case 'opponentCount':
      // CR 102.2, 102.3: the opponents of the controller still in the game.
      return opponentsOf(state, ctx.controller).length;
    case 'greatestCardsDrawnByAnOpponent':
      // CR 121.1 (Thought Sponge): each other player's cards drawn so far this turn, the greatest of them. A player who has left the game still counts (Scryfall ruling), so
      // this reads every other seat, not `opponentsOf`.
      return state.seats.reduce(
        (most, seat) =>
          seat.id === ctx.controller ? most : Math.max(most, seat.cardsDrawnThisTurn),
        0,
      );
    case 'opponentsPoisonCounters':
      // CR 122.1, 102.2: the poison counters the opponents of the controller still in the game have between them, now.
      return opponentsOf(state, ctx.controller).reduce(
        (sum, seat) => sum + getSeat(state, seat).poison,
        0,
      );
    case 'enlistedPower': {
      // CR 702.154a: "where X is the tapped creature's power": the creature the source enlisted this combat, as it is now or as it last was (CR 113.7a).
      const enlisted = (state.combat?.attackers ?? []).find(
        (a) => a.object === ctx.source,
      )?.enlisted;
      if (enlisted === undefined) return 0;
      const creature = objectOrLki(state, enlisted);
      return creature === null ? 0 : (derive(state, creature).power ?? 0);
    }
    case 'opponentsAttackedThisCombat': {
      // CR 702.121a (Melee), 508.6: the opponents of the controller that creatures of the controller were declared attacking, in the combat phase in progress, each once.
      const record = state.combatAttacks;
      if (record === undefined || record.seat !== ctx.controller) return 0;
      const attacked = new Set(record.attacks.map((a) => a.player));
      return opponentsOf(state, ctx.controller).filter((seat) => attacked.has(seat)).length;
    }
    case 'movedCount': {
      // CR 608.2c: "that much" after cards were put somewhere: the objects the instruction before it moved (what `moved` names).
      const filter = amount.filter;
      if (amount.sharingManaValue === true) {
        // CR 202.3, 202.3e (Vault 21: House Gambit): a card counts when another card moved has the same mana value as it.
        const values = (ctx.moved ?? []).flatMap((id) => {
          const obj = state.objects[id];
          return obj === undefined ? [] : [manaValueOfCost(derive(state, obj).manaCost, obj)];
        });
        return values.filter((v, i) => values.some((w, j) => j !== i && w === v)).length;
      }
      if (filter === undefined) return (ctx.moved ?? []).length;
      // Oona (CR 105.1): "for each card of the chosen color exiled this way": only the moved objects the filter matches, as they are now.
      return (ctx.moved ?? []).filter((id) => {
        const obj = state.objects[id];
        return obj !== undefined && matchesFilter(state, obj, { ...filter, zone: obj.zone }, ctx);
      }).length;
    }
    case 'movedTotal': {
      // CR 208.1, 202.3, 608.2c (Stitcher Geralf): "the total power of the cards exiled this way": the stat of every object the instruction before it moved, added, as each is now (a card
      // in exile has its printed characteristics); a card with no such stat counts 0, and a negative total is 0 (CR 107.1b).
      let total = 0;
      for (const id of ctx.moved ?? []) {
        const obj = state.objects[id];
        if (obj === undefined) continue;
        const derived = derive(state, obj);
        total +=
          amount.stat === 'power'
            ? (derived.power ?? 0)
            : amount.stat === 'toughness'
              ? (derived.toughness ?? 0)
              : manaValueOfCost(derived.manaCost, obj);
      }
      return Math.max(0, total);
    }
    case 'cardsStillExiled':
      // CR 400.7: a card that left exile is a new object, so only the very objects still there count.
      return amount.objects.filter((id) => state.objects[id]?.zone === 'exile').length;
    case 'cardsDrawnThisTurn':
      // CR 121.1 (D-450): "for each card you've drawn this turn": the cards the controller of the effect has drawn so far this turn (`SeatState.cardsDrawnThisTurn`).
      return getSeat(state, ctx.controller).cardsDrawnThisTurn;
    case 'cardsDiscardedThisTurn':
      // CR 701.9a (Living Laser): "for each card you've discarded this turn": the cards the controller of the effect has discarded so far this turn (`TurnLog.discardedBy`).
      return (state.turnLog.discards ?? []).filter((d) => d.seat === ctx.controller).length;
    case 'greatestDamageThisTurn':
      // CR 120.3 (Impact Resonance): the most damage one source has dealt one permanent or player this turn (`TurnLog.damageByPair`), or 0.
      return Object.values(state.turnLog.damageByPair ?? {}).reduce(
        (most, n) => Math.max(most, n),
        0,
      );
    case 'creaturesAttackedThisTurn':
      // CR 508.1 (Rowdy Research): the different creatures any player declared as attackers this turn; the turn log keeps the ones that have since left the battlefield.
      return new Set(state.turnLog.attackedWith.map((a) => a.object)).size;
    case 'creaturesDealtCombatDamageThisTurn':
      // CR 510.2, 113.7a (Excess): the different creatures the controller controlled as they dealt combat damage to a player this turn, read from the turn log as they were.
      return new Set(
        state.turnLog.combatDamaged
          .filter((d) => d.controller === ctx.controller && d.types.includes('creature'))
          .map((d) => d.source),
      ).size;
    case 'opponentsCombatDamagedThisTurn':
      // CR 510.2, 120.2a (Tymna the Weaver): the different players other than the controller dealt combat damage this turn, those who have since left the game too.
      return new Set(
        state.turnLog.combatDamaged.filter((d) => d.player !== ctx.controller).map((d) => d.player),
      ).size;
    case 'opponentsAttackedThisTurn': {
      // CR 508.1b, 508.6 (Korok, Liberated Rage): the different players other than the controller that creatures the controller declared as attackers attacked as players this turn.
      // An attack on a planeswalker or a battle never enters `attackedPlayers`; a player that left the game stays counted (Scryfall ruling of 2026-10-07).
      const mine = new Set(
        state.turnLog.attackedWith.filter((a) => a.seat === ctx.controller).map((a) => a.object),
      );
      return new Set(
        state.turnLog.attackedPlayers
          .filter((a) => mine.has(a.attacker) && a.player !== ctx.controller)
          .map((a) => a.player),
      ).size;
    }
    case 'energyPaidOrLostThisTurn':
      // CR 107.14 (Blaster Hulk): the energy the controller of the effect paid or lost this turn (`TurnLog.energyPaidOrLost`, `rules/energy.ts`).
      return energyPaidOrLostThisTurn(state, ctx.controller);
    case 'suspendedCards':
      return suspendedCards(state, ctx.controller).length;
    case 'partySize':
      // CR 700.8a, 700.8b: the creatures the controller of the effect controls, read as they are now.
      return partySizeOf(
        objectsInZone(state, 'battlefield').flatMap((id) => {
          const obj = state.objects[id];
          if (obj === undefined || controllerOf(state, obj) !== ctx.controller) return [];
          const view = derive(state, obj);
          return view.types.includes('creature') ? [view.subtypes] : [];
        }),
      );
    case 'experienceCounters':
      // CR 122.1 (Meren of Clan Nel Toth): the experience counters the controller of the effect has now (`SeatState.experience`).
      return getSeat(state, ctx.controller).experience ?? 0;
    case 'damagedExcessThisTurn':
      // CR 120.10 (Overclocked Electromancer): the excess damage the creature the trigger's combat damage was dealt to has been dealt this turn.
      return ctx.triggerDamagedObject === undefined
        ? 0
        : (state.turnLog.excessDamage?.[ctx.triggerDamagedObject] ?? 0);
    case 'countersOnPlayers':
      // CR 122.1 (Lumbering Megasloth): every counter the players still in the game have, of every kind the engine keeps on a player, added together.
      return state.seats.reduce(
        (sum, seat) => (seat.hasLost ? sum : sum + playerCounterTotal(seat)),
        0,
      );
    case 'energyCounters':
      // CR 107.14, 122.1 (Razorfield Ripper): the energy counters the controller of the effect has now (`SeatState.energy`).
      return getSeat(state, ctx.controller).energy ?? 0;
    case 'spellsCastThisTurn': {
      // CR 601.2i (D-638): the spells the controller has cast this turn (a copy is not cast, CR 707.10); `ofTypes` keeps those with one of the card types they were cast with.
      const types = amount.ofTypes;
      const every = amount.everySeat === true;
      if (
        !every &&
        types === undefined &&
        amount.otherThanThis !== true &&
        amount.notFromHand !== true &&
        amount.beforeSubject !== true
      ) {
        return getSeat(state, ctx.controller).spellsCastThisTurn;
      }
      const spells = state.turnLog.castSpells;
      const until =
        amount.beforeSubject === true
          ? Math.max(
              spells.findIndex((s) => s.object === ctx.triggerSubject),
              0,
            )
          : spells.length;
      return spells.slice(0, until).filter(
        (s) =>
          (every || s.seat === ctx.controller) &&
          (types === undefined || s.types.some((t) => types.includes(t))) &&
          (amount.otherThanThis !== true || s.object !== ctx.source) &&
          // CR 601.2a (Surge of Brilliance): only the spells cast from a zone other than the hand.
          (amount.notFromHand !== true || s.fromHand !== true),
      ).length;
    }
    case 'cardsToGraveyardThisTurn': {
      // CR 404.1, 400.3 (issue 102): the cards the controller (or, with `player`, the player it names: Cruel Calculations) owns that were put into a graveyard this turn from one of the zones.
      if (amount.anywhere !== undefined) {
        // Fraying Sanity (CR 404.1, 303.4m): the cards the enchanted player owns that were put into a graveyard this turn from anywhere.
        const aura =
          ctx.source === null
            ? undefined
            : (state.objects[ctx.source] ?? state.lki[ctx.source]?.object);
        const auraSeat = aura?.attachedToPlayer;
        if (auraSeat === undefined) return 0;
        return state.turnLog.graveyardEntries.filter((e) => e.seat === auraSeat).length;
      }
      const seat =
        amount.player === undefined
          ? ctx.controller
          : resolvePlayers(state, amount.player, ctx, targets)[0];
      return state.turnLog.graveyardEntries.filter(
        (e) => e.seat === seat && amount.from.includes(e.from as 'hand' | 'library'),
      ).length;
    }
    case 'greatestManaValueCast': {
      // CR 202.3, 202.3e, 601.2i (D-646): the greatest mana value among the spells the controller has cast this turn (copies are not cast, CR 707.10), each as it was cast.
      const types = amount.ofTypes;
      let best = 0;
      for (const s of state.turnLog.castSpells) {
        if (s.seat !== ctx.controller) continue;
        if (types !== undefined && !s.types.some((t) => types.includes(t))) continue;
        best = Math.max(best, s.manaValue);
      }
      return best;
    }
    case 'totalManaValueCast':
      // CR 202.3, 202.3e, 601.2i: the sum of the mana values of the spells the controller has cast this turn (a copy is not cast, CR 707.10); the spell resolving may be left out.
      return state.turnLog.castSpells.reduce(
        (sum, s) =>
          s.seat !== ctx.controller || (amount.otherThanThis === true && s.object === ctx.source)
            ? sum
            : sum + s.manaValue,
        0,
      );
    case 'tappedAsCostPower':
      // CR 702.184a, 608.2h: the power the creatures had as they were tapped for the cost of the ability that is resolving.
      return ctx.costTappedPower ?? 0;
    case 'countersRemovedAsCost':
      // CR 602.2b, 608.2h: the counters the cost of the ability that is resolving took off its source, as it was paid.
      return ctx.costCountersRemoved ?? 0;
    case 'emergeSacrificedToughness': {
      // CR 702.119a, 608.2h (Adipose Offspring): the toughness of the creature sacrificed for the emerge cost, which the permanent remembers.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return source?.emergeToughness ?? source?.stack?.emergeToughness ?? 0;
    }
    case 'sacrificedAsCost': {
      // CR 602.2b, 701.21a (D-584): "for each artifact sacrificed this way" in an activated ability whose cost sacrificed one or more permanents: the ability on the stack carries
      // them, and its resolution reads them (`ResolutionContext.costSacrificed`, which an ability without such a cost does not have).
      if (ctx.costSacrificed !== undefined) return ctx.costSacrificed.length;
      // CR 118.8, 701.21a (D-491): "for each creature sacrificed this way": the permanents sacrificed to pay the additional cost of the spell that is the source, read from the spell
      // or, once it has left the stack, from its last-known information (CR 113.7a).
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return source?.stack?.sacrificedAsCost?.length ?? 0;
    }
    case 'casualtyPaid': {
      // CR 702.153a, 702.153b (Casualty): the creatures sacrificed for the casualty of the spell that is the source, read from the spell or, once it has left the stack, from its last-known information (CR 113.7a).
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return source?.stack?.casualty ?? 0;
    }
    case 'conspirePaid': {
      // CR 702.78a, 702.78b (Conspire): the conspire costs paid for the spell that is the source (one for each instance), read from the spell or, once it has left the stack, from its last-known information (CR 113.7a).
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return source?.stack?.conspired ?? 0;
    }
    case 'exiledAsCost': {
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      // CR 601.2b, 601.2f: before the cards are chosen, "may the spell be cast at all" counts the most that could be.
      return source?.stack?.exiledAsCost?.length ?? ctx.exiledAsCostMay ?? 0;
    }
    case 'revealedCard': {
      // CR 608.2h: the card revealed for the additional cost, as it was revealed (the spell kept its mana value and power).
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      const revealed = source?.stack?.revealedCard;
      if (revealed === undefined) return 0;
      return amount.stat === 'manaValue' ? revealed.manaValue : revealed.power;
    }
    default: {
      const unreachable: never = amount;
      return unreachable;
    }
  }
}
