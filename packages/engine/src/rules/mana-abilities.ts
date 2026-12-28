/**
 * The mana abilities a permanent has and what using one takes (CR 605, 118, 602.5): which of them it
 * has now, whether its {T}, sacrifice and life costs can be paid and its restriction ("Activate only
 * if ...") holds, what it makes, and paying those costs. The mana cost of an ability, the pool and the
 * payment planner are in `mana-engine.ts` and `mana-sources.ts`.
 */

import type { ManaAbility, ManaProduction, ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { PaymentSource } from '../mana';
import type { ManaColor } from '../mana/types';
import type { GameEvent } from '../state/events';
import { getSeat, loseLifeBy, patchObject } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { abilityKey } from './ability-key';
import { taxedManaAbility } from './ability-object-tax';
import { exileChosen, exileCostCandidates } from './activation-exile';
import { activationLockedByOpponentsPermanent } from './activation-lock';
import { withArtifactActivation } from './artifact-activations';
import { evaluateCondition } from './conditions';
import { controlledSince, controllerOf } from './control';
import { counterCountOn } from './counter-bonus';
import { counterBlocked } from './counter-prevention';
import { derive } from './derive';
import { hasteActivationSources } from './derive-statics';
import { discardObjects } from './discard-cost';
import { loseEnergy } from './energy';
import { exertPermanent } from './exert';
import { hasKeyword } from './keywords';
import { effectiveManaAbility, isCombinationProduction, productionOutcomes } from './mana-outcomes';
import { putOwnCounters } from './mana-put-counter';
import { additionalManaOptions } from './mana-triggers';
import { manaValueOfCost } from './mana-value';
import { unmaskBeforeTap } from './masked';
import { millCards } from './mill';
import { activationLockedByName } from './name-locks';
import { lifeLossIsLocked } from './player-lock';
import { hasRestriction } from './restrictions';
import {
  controlledCandidates,
  sacrificeCandidates,
  sacrificePermanent,
  tapCandidates,
} from './sacrifice';
import { cantBeSacrificed } from './sacrifice-prevention';
import { matchesFilter } from './select';
import { activationLockedByType } from './typed-activation-lock';
import { moveObject } from './zones';

/** True when the ability's cost discards the whole hand ("Discard your hand", CR 701.9, 118.3). */
export const discardsHand = (ability: ManaAbility): boolean =>
  ability.cost.some((c) => c.kind === 'discard' && c.hand === true);

/** True when the ability's cost discards one card the player chooses ("Discard a card: Add {B}.", CR 701.9, 118.3). */
export const discardsOne = (ability: ManaAbility): boolean =>
  ability.cost.some((c) => c.kind === 'discard' && c.hand !== true);

/** The cards a cost "Discard a card" may discard: the whole hand of the seat (CR 701.9), empty for an ability with no such cost. */
export const manaDiscardCandidates = (
  state: GameState,
  seat: SeatId,
  ability: ManaAbility,
): readonly ObjectId[] => (discardsOne(ability) ? getSeat(state, seat).hand : []);

/** Whether the permanent's ability at `abilityIndex` is a mana ability that "Activate only as an instant" restricts. */
export function onlyAsInstant(state: GameState, id: ObjectId, abilityIndex: number): boolean {
  const obj = state.objects[id];
  if (obj === undefined) return false;
  const found = manaAbilitiesOf(state, obj).find((m) => m.abilityIndex === abilityIndex);
  return found?.ability.asInstant === true;
}

export function manaAbilitiesOf(
  state: GameState,
  obj: GameObject,
): { abilityIndex: number; ability: ManaAbility }[] {
  const out: { abilityIndex: number; ability: ManaAbility }[] = [];
  derive(state, obj).abilities.forEach((a, abilityIndex) => {
    // D-145: what the ability makes now ("... add two mana of any one color instead").
    // Oppressive Rays (CR 605.1a, 601.2f, 602.2b): "Activated abilities of enchanted creature cost {3} more to activate" reaches its mana abilities too.
    if (a.kind === 'mana') {
      out.push({
        abilityIndex,
        ability: taxedManaAbility(state, obj, effectiveManaAbility(state, obj, a)),
      });
    }
  });
  return out;
}

/**
 * CR 302.6 (Creatures): a creature's {T} ability can't be activated unless its controller has
 * controlled it continuously since their most recent turn began, unless it has haste.
 */
export function isSummoningSick(state: GameState, obj: GameObject): boolean {
  if (!derive(state, obj).types.includes('creature')) return false;
  return wouldBeSummoningSick(state, obj);
}

/**
 * Whether `obj` would be summoning sick (CR 302.6) if it were a creature: its controller has not
 * controlled it continuously since their most recent turn began, and it has no haste (CR 702.10b,
 * 702.10c). The test for a permanent that may become a creature, such as a crewed Vehicle: it
 * cannot attack the turn it arrives, crewed or not.
 */
export function wouldBeSummoningSick(state: GameState, obj: GameObject): boolean {
  if (hasKeyword(state, obj, 'haste')) return false; // CR 702.10b, 702.10c
  // CR 302.6 (D-189): since the permanent came under the control of the player who has it now, which a control-changing effect moves.
  return controlledSince(state, obj) > getSeat(state, controllerOf(state, obj)).turnStartTimestamp;
}

/**
 * CR 302.6, 702.10b (issue 345): whether summoning sickness holds back the {T} or {Q} abilities of `obj`: it is summoning sick, and no permanent its controller has says they may
 * activate its abilities as though it had haste ("You may activate abilities of creatures you control as though those creatures had haste"). Attacking is not an activation:
 * `isSummoningSick` still decides it.
 */
export function isSummoningSickToActivate(state: GameState, obj: GameObject): boolean {
  if (!isSummoningSick(state, obj)) return false;
  const controller = controllerOf(state, obj);
  return !hasteActivationSources(state).some(
    (source) =>
      controllerOf(state, source.object) === controller &&
      matchesFilter(state, obj, source.creatures, { controller, source: source.object.id }),
  );
}

export function canTapForMana(state: GameState, obj: GameObject, seat: SeatId): boolean {
  if (obj.zone !== 'battlefield' || controllerOf(state, obj) !== seat || obj.tapped) return false;
  return !isSummoningSickToActivate(state, obj);
}

export const hasCost = (ability: ManaAbility, kind: 'tap' | 'sacrifice' | 'exert'): boolean =>
  ability.cost.some((c) => c.kind === kind);

/**
 * The kind of permanent the ability's cost sacrifices when it is not the permanent itself ("Sacrifice a Spirit: Add {R}.", D-216, CR 605.3b, 701.21a),
 * or null: the cost sacrifices the permanent itself, or there is none.
 */
export function sacrificeFilterOf(ability: ManaAbility): ObjectFilter | null {
  for (const c of ability.cost) {
    if (c.kind === 'sacrifice' && c.countX !== true && !('kind' in c.what)) return c.what;
  }
  return null;
}

/**
 * The kind of permanent the ability's cost sacrifices X of ("{T}, Sacrifice X Goats: Add X mana of any one color.", CR 107.3, 605.3b, 701.21a), or null. X is how many the player
 * names (`Action.sacrificedMany`), none included.
 */
export function sacrificeXFilterOf(ability: ManaAbility): ObjectFilter | null {
  for (const c of ability.cost) {
    if (c.kind === 'sacrifice' && c.countX === true && !('kind' in c.what)) return c.what;
  }
  return null;
}

/** The permanents the player may name for a cost that sacrifices X of a kind, the ones it would give up first at the front (as `manaSacrificeChoice` ranks them). */
export function manaSacrificeXCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  ability: ManaAbility,
): readonly ObjectId[] {
  const filter = sacrificeXFilterOf(ability);
  if (filter === null) return [];
  const rest = [...sacrificeCandidates(state, seat, source, filter)];
  const ranked: ObjectId[] = [];
  while (rest.length > 0) {
    const next = manaSacrificeChoice(state, seat, source, filter, undefined, ranked);
    if (next === null) break;
    ranked.push(next);
    rest.splice(rest.indexOf(next), 1);
  }
  return ranked;
}

/**
 * The permanents the player may choose to sacrifice for the cost of a mana ability that sacrifices a kind of permanent ("Sacrifice a Spirit: Add {R}.", D-222,
 * CR 118.3, 601.2b, 605.3b, 701.21a): empty for an ability whose cost sacrifices nothing or only itself (a Treasure), which has no choice to make.
 */
export function manaSacrificeCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  ability: ManaAbility,
): readonly ObjectId[] {
  const kind = sacrificeFilterOf(ability);
  return kind === null ? [] : sacrificeCandidates(state, seat, source, kind);
}

/**
 * The permanent a mana ability sacrifices as its cost (D-216, CR 605.3b: costs are paid as it is activated, so the player chooses). `preferred` is the
 * one the player named, when it is a legal choice; otherwise the engine picks the one the player would give up first: a token before a card, then the
 * lowest mana value, then the oldest. That default is what `payAuto` uses (the planner pays for the player, who can pay by hand to choose: D-222); a mana
 * ability the player activates or taps by hand with more than one candidate must name the permanent (`activateManaAbility`). Null when there is nothing to sacrifice.
 */
export function manaSacrificeChoice(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  filter: ObjectFilter,
  preferred?: ObjectId,
  /** Permanents already picked (the ranking of a cost that sacrifices X). */
  excluded: readonly ObjectId[] = [],
): ObjectId | null {
  const candidates = sacrificeCandidates(state, seat, source, filter).filter(
    (id) => !excluded.includes(id),
  );
  if (preferred !== undefined && candidates.includes(preferred)) return preferred;
  const rank = (id: ObjectId): [number, number, number] => {
    const obj = state.objects[id];
    if (obj === undefined) return [2, 2, Number.POSITIVE_INFINITY];
    // The permanent that makes the mana is the last one the player would give up.
    return [
      id === source ? 1 : 0,
      obj.token !== undefined ? 0 : 1,
      manaValueOfCost(derive(state, obj).manaCost, obj),
    ];
  };
  const sorted = candidates
    .map((id, index) => ({ id, index, rank: rank(id) }))
    .sort(
      (a, b) =>
        a.rank[0] - b.rank[0] ||
        a.rank[1] - b.rank[1] ||
        a.rank[2] - b.rank[2] ||
        a.index - b.index,
    );
  return sorted[0]?.id ?? null;
}

/**
 * The kind of permanent the ability's cost taps besides the source ("{T}, Tap an untapped creature you control: Add one mana of any color.", D-625, CR 118.3, 605.3b,
 * 701.26a), or null when the cost taps nothing else.
 */
export function tapFilterOf(ability: ManaAbility): ObjectFilter | null {
  for (const c of ability.cost) if (c.kind === 'tapPermanents') return c.filter;
  return null;
}

/**
 * The kind of permanent the ability's cost taps any number of ("{T}, Pay 2 life, Tap X untapped tokens you control: Add X mana in any combination of colors.", CR 118.3, 107.3, 605.3b), or
 * null when the cost has no such part. X is how many the player taps, which the activation names (`Action.tappedMany`).
 */
export function tapXFilterOf(ability: ManaAbility): ObjectFilter | null {
  for (const c of ability.cost) if (c.kind === 'tapPermanentsX') return c.filter;
  return null;
}

/**
 * The permanents the player may choose to tap for the cost of a mana ability that taps a kind of permanent (D-625, CR 118.3, 302.6: summoning sickness holds back only a
 * creature's own {T} ability, so a creature that came under control this turn may be tapped): the untapped ones the seat controls that match. The source is one of them
 * only when its own cost leaves it untapped (no {T}): the {T} is paid first, so the source is tapped by then. Empty for an ability that taps nothing else. `reserved` are
 * permanents the caller keeps out (the other sources a payment plan taps).
 */
export function manaTapCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  ability: ManaAbility,
  reserved: ReadonlySet<ObjectId> = new Set(),
): readonly ObjectId[] {
  const filter = tapFilterOf(ability) ?? tapXFilterOf(ability);
  if (filter === null) return [];
  const selfTaps = hasCost(ability, 'tap');
  return tapCandidates(state, seat, source, filter).filter(
    (id) => !(selfTaps && id === source) && !reserved.has(id),
  );
}

/** How many permanents the cost of a mana ability that taps a kind of permanent taps ("Tap two untapped Foods you control", CR 118.3): 0 for an ability that taps none. */
export function tapCountOf(ability: ManaAbility): number {
  for (const c of ability.cost) if (c.kind === 'tapPermanents') return c.count;
  return 0;
}

/**
 * The permanents a mana ability taps as its cost (D-625, CR 118.3): as many as the cost says, the `preferred` ones that are legal first, the rest picked by the engine as the
 * player would tap them: a creature that makes no mana of its own, then the weakest, then the oldest. Null when there are fewer than the cost needs. That default is what
 * the payment planner uses (a player who taps by hand names the permanents).
 */
export function manaTapChoices(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  ability: ManaAbility,
  preferred: readonly ObjectId[] = [],
  reserved: ReadonlySet<ObjectId> = new Set(),
): readonly ObjectId[] | null {
  const count = tapCountOf(ability);
  const candidates = manaTapCandidates(state, seat, source, ability, reserved);
  const rank = (id: ObjectId): [number, number] => {
    const obj = state.objects[id];
    if (obj === undefined) return [2, 0];
    const d = derive(state, obj);
    const makesMana = d.abilities.some((a) => a.kind === 'mana');
    return [makesMana ? 1 : 0, typeof d.power === 'number' ? d.power : 0];
  };
  const sorted = candidates
    .map((id, index) => ({ id, index, rank: rank(id) }))
    .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.index - b.index);
  const named = preferred.filter((id) => candidates.includes(id));
  const chosen = [...new Set([...named, ...sorted.map((s) => s.id)])].slice(0, count);
  return chosen.length === count ? chosen : null;
}

/** How many ways to tap the permanents a priority option lists, at most (the engine accepts any other way the activation names). */
const TAP_WAYS_LISTED = 24;

/**
 * The sets of `count` permanents a priority option offers for "Tap two untapped Foods you control" (CR 601.2b, 605.3b): permanents that look the same (same name, token or
 * card, power and counters) are not listed twice over, so four Food tokens are one way and a Food creature makes a second.
 */
export function tapChoiceSets(
  state: GameState,
  candidates: readonly ObjectId[],
  count: number,
): readonly (readonly ObjectId[])[] {
  const kindOf = (id: ObjectId): string => {
    const obj = state.objects[id];
    if (obj === undefined) return '';
    const d = derive(state, obj);
    return JSON.stringify([d.name, obj.token !== null, d.power, d.toughness, obj.counters]);
  };
  const kinds = candidates.map(kindOf);
  const seen = new Set<string>();
  const out: ObjectId[][] = [];
  const walk = (from: number, picked: number[]): void => {
    if (out.length >= TAP_WAYS_LISTED) return;
    if (picked.length === count) {
      const key = JSON.stringify(picked.map((i) => kinds[i]).sort());
      if (seen.has(key)) return;
      seen.add(key);
      out.push(picked.map((i) => candidates[i] as ObjectId));
      return;
    }
    for (let i = from; i < candidates.length; i += 1) walk(i + 1, [...picked, i]);
  };
  walk(0, []);
  return out;
}

/** The symbols of the mana part of the ability's cost ("{1}" of "{1}, {T}"), empty when it has none. */
export function manaCostSymbols(ability: ManaAbility): string[] {
  return ability.cost.flatMap((c) => (c.kind === 'mana' ? c.symbols : []));
}

/** The life the ability's cost makes its controller pay ("Pay 1 life", CR 119.4, 605.3). */
export function lifeCostOf(ability: ManaAbility): number {
  return ability.cost.reduce(
    (n, c) => n + (c.kind === 'payLife' && typeof c.amount === 'number' ? c.amount : 0),
    0,
  );
}

/** The energy counters the ability's cost removes from its controller ("Pay {E}", CR 107.14, 118.3, issue 105). */
export function energyCostOf(ability: ManaAbility): number {
  return ability.cost.reduce((n, c) => n + (c.kind === 'energy' ? c.count : 0), 0);
}

/** The cards the ability's cost mills from its controller's library ("Mill a card", CR 701.17, D-208). */
/** The counters the ability's cost removes from its own permanent ("Remove a charge counter from this land", issue 245, CR 118.3, 122.1). */
export function counterCostsOf(
  ability: ManaAbility,
): readonly { readonly counter: string; readonly count: number }[] {
  return ability.cost.flatMap((c) =>
    c.kind === 'removeCounters' && c.counter !== undefined
      ? [{ counter: c.counter, count: c.count }]
      : [],
  );
}

/** The counters the ability's cost puts on its own permanent ("Put a -0/-1 counter on this creature: Add {G}.", CR 118.3, 122.1). */
export function putCounterCostsOf(
  ability: ManaAbility,
): readonly { readonly counter: string; readonly count: number }[] {
  return ability.cost.flatMap((c) =>
    c.kind === 'putCounters' ? [{ counter: c.counter, count: c.count }] : [],
  );
}

/**
 * The kind of counter a cost "Remove any number of storage counters from this land" of a mana ability takes off its permanent (Mage-Ring Network, CR 118.3, 122.1, 605.3b), or null
 * when the ability has no such cost. How many is chosen as it is activated (`Action.removed`).
 */
export function removeAnyCounterOf(ability: ManaAbility): string | null {
  for (const c of ability.cost) if (c.kind === 'removeCountersAnyNumber') return c.counter;
  return null;
}

/** The most counters a mana ability with that cost may remove now: the counters of the kind on its permanent (0 for an ability with no such cost). */
export function removableCounters(obj: GameObject, ability: ManaAbility): number {
  const counter = removeAnyCounterOf(ability);
  return counter === null ? 0 : Math.max(0, obj.counters[counter] ?? 0);
}

/**
 * The cost "Exile seven cards from your graveyard" of a mana ability (Sunken Palace, CR 118.3, 605.3b, 406.1): the kind of card and how many, or null when the cost has none.
 * A mana ability has at most one such cost (`validateCard`), always a fixed number of cards.
 */
/** Food Chain (CR 605.3b, 406.1): the kind of permanent the cost of a mana ability exiles, or null. */
export function exiledPermanentFilterOf(ability: ManaAbility): ObjectFilter | null {
  for (const c of ability.cost) if (c.kind === 'exilePermanent') return c.filter;
  return null;
}

/** The permanents the player may exile for that cost: the ones they control that match (CR 118.3). Empty when the ability has no such cost. */
export function manaExiledPermanentCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  ability: ManaAbility,
): readonly ObjectId[] {
  const filter = exiledPermanentFilterOf(ability);
  return filter === null ? [] : controlledCandidates(state, seat, source, filter);
}

export function exileCostOf(
  ability: ManaAbility,
): { readonly filter: ObjectFilter; readonly count: number } | null {
  for (const c of ability.cost) {
    if (c.kind === 'exileFromGraveyard') return { filter: c.filter, count: c.count };
  }
  return null;
}

/**
 * The cards of the graveyard the cost of a mana ability may exile (CR 118.3), oldest first (the order of the graveyard: a card is put on the end of it); empty when the ability
 * exiles nothing. A payment plan that uses several such sources exiles for each in turn, so the next one reads the graveyard the one before left.
 */
export function manaExileCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  ability: ManaAbility,
): readonly ObjectId[] {
  const cost = exileCostOf(ability);
  if (cost === null) return [];
  return exileCostCandidates(state, seat, source, cost.filter);
}

/** The cards a mana ability exiles for its cost: the ones the player named, or by default the oldest (CR 118.3). Fewer than the cost needs when the graveyard holds too few. */
function manaExileChoice(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  ability: ManaAbility,
  named: readonly ObjectId[] | undefined,
): readonly ObjectId[] {
  const cost = exileCostOf(ability);
  if (cost === null) return [];
  if (named !== undefined && named.length > 0) return named;
  return manaExileCandidates(state, seat, source, ability).slice(0, cost.count);
}

export function millCostOf(ability: ManaAbility): number {
  return ability.cost.reduce((n, c) => n + (c.kind === 'mill' ? c.count : 0), 0);
}

export const showCost = (symbols: readonly string[]): string =>
  symbols.map((s) => `{${s}}`).join('');

/**
 * The color an outcome of a choice of color stands for: the one mana (`[G]`), or several mana of the one color the player picked ("two mana
 * of any one color", D-145: `[G, G]`). Null for an outcome that has no mana or mixes colors.
 */
export function outcomeColor(outcome: readonly ManaColor[]): ManaColor | null {
  const first = outcome[0];
  return first !== undefined && outcome.every((m) => m === first) ? first : null;
}

/** True when the production lets the player pick one color (any color, a list, the identity, "could produce"). */
export function isColorChoice(production: ManaProduction): boolean {
  return (
    !isCombinationProduction(production) &&
    production.kind !== 'fixed' &&
    production.kind !== 'eachColorAmong'
  );
}

/**
 * CR 602.5b: "Activate only if you control a Swamp." is read for the permanent's controller, with the
 * permanent as the source, when the ability is activated. An ability with no restriction always passes.
 */
export function activationAllowed(
  state: GameState,
  obj: GameObject,
  ability: ManaAbility,
): boolean {
  return (
    ability.activateOnlyIf === undefined ||
    evaluateCondition(state, ability.activateOnlyIf, {
      controller: controllerOf(state, obj),
      source: obj.id,
    })
  );
}

/**
 * Whether the seat can pay the {T}, sacrifice and life costs of this mana ability now and may
 * activate it (CR 605.3, 118, 602.5b). A {T} cost needs an untapped permanent that is not a
 * summoning-sick creature (CR 302.6, 602.5a); a sacrifice cost needs a permanent the seat controls
 * (CR 701.21a); life can be paid only if the life total is at least the amount (CR 119.4); a
 * restriction on activating must hold. An ability with none of these costs (a Gold token's "Sacrifice
 * this token: Add one mana of any color") needs only the permanent itself. Its mana cost, if any, is
 * not looked at here.
 */
export function canPayPhysicalCosts(
  state: GameState,
  obj: GameObject,
  ability: ManaAbility,
  seat: SeatId,
): boolean {
  if (lifeCostOf(ability) > 0 && lifeLossIsLocked(state, seat)) return false;
  return physicalRefusal(state, obj, ability, seat) === null;
}

/**
 * CR 602.5b, 605.1a: "Activate only once each turn" of a mana ability: remembers that this object's ability at `abilityIndex` was activated this turn (the same log the
 * ordinary activated abilities use). Only an ability with the limit is logged, so the log of every other game is as it was.
 */
export function recordManaActivation(
  state: GameState,
  object: ObjectId,
  abilityIndex: number,
  ability: ManaAbility,
  seat?: SeatId,
): GameState {
  // Tezzeret (issue 128, CR 605.1a): a mana ability is an activated ability, so it counts as "the first activated ability of an artifact" when the log is kept.
  if (seat !== undefined) {
    state = withArtifactActivation(state, seat, state.objects[object]);
  }
  if (ability.oncePerTurn !== true) return state;
  return {
    ...state,
    turnLog: {
      ...state.turnLog,
      // CR 602.5b: kept for the ability, wherever it stands in the object's list of abilities.
      activated: [
        ...state.turnLog.activated,
        { object, abilityIndex, ability: abilityKey(ability) },
      ],
    },
  };
}

/** CR 602.5b, 605.1a: whether this ability of the object was activated this turn, wherever it stood in the object's list of abilities then (`rules/ability-key.ts`). */
function activatedThisTurn(state: GameState, obj: GameObject, ability: ManaAbility): boolean {
  const key = abilityKey(ability);
  return state.turnLog.activated.some((a) => a.object === obj.id && a.ability === key);
}

/** Why the seat cannot use the ability now for a reason `canPayPhysicalCosts` looks at, or null. */
export function physicalRefusal(
  state: GameState,
  obj: GameObject,
  ability: ManaAbility,
  seat: SeatId,
): string | null {
  const name = derive(state, obj).name;
  // CR 113.6b, 602.5 (Simian Spirit Guide): an ability that works from the hand needs its card in the hand of the player; any other works from the battlefield, under their control.
  if (ability.functionsIn === 'hand') {
    if (obj.zone !== 'hand' || obj.owner !== seat) return `${name} is not in your hand`;
  } else if (obj.zone !== 'battlefield' || controllerOf(state, obj) !== seat) {
    return `${name} is not yours`;
  }
  // CR 602.5, 605.1a (Galadriel group 3): "Its activated abilities can't be activated this turn" includes the mana abilities.
  if (hasRestriction(state, obj, 'cantActivateAbilities')) {
    return `${name}'s activated abilities cannot be activated`;
  }
  // CR 602.5, 605.1a, 607.2d (Phyrexian Revoker): "Activated abilities of sources with the chosen name can't be activated" includes the mana abilities.
  if (activationLockedByName(state, obj)) {
    return `${name}'s activated abilities cannot be activated`;
  }
  // CR 602.5, 605.1a, 109.2 (Null Rod, Linvala, Keeper of Silence): "Activated abilities of artifacts can't be activated" includes the mana abilities.
  if (activationLockedByType(state, obj)) {
    return `${name}'s activated abilities cannot be activated`;
  }
  // CR 101.2, 605.1a (Grand Abolisher): the opponents of the active player can't activate abilities of artifacts, creatures or enchantments, mana abilities included.
  if (activationLockedByOpponentsPermanent(state, seat, obj)) {
    return `${name}'s activated abilities cannot be activated`;
  }
  if (hasCost(ability, 'tap') && !canTapForMana(state, obj, seat)) {
    return `${name} is tapped or summoning sick`;
  }
  // CR 602.5b, 605.1a: "Activate only once each turn": this object's ability was not activated yet this turn.
  if (ability.oncePerTurn === true && activatedThisTurn(state, obj, ability)) {
    return `${name} can be activated only once each turn`;
  }
  const life = lifeCostOf(ability);
  // A cost of no life is always payable, whatever the life total (it may be negative while the player cannot lose the game, CR 104.3b, issue 254).
  if (life > 0 && life > getSeat(state, seat).life) return `you have less than ${life} life to pay`;
  // CR 107.14, 118.3: "Pay {E}" needs that many energy counters.
  const energy = energyCostOf(ability);
  if (energy > (getSeat(state, seat).energy ?? 0)) {
    return `you have fewer than ${energy} energy counters to pay`;
  }
  // CR 701.17b, 118.3: a cost that mills more cards than the library holds cannot be paid.
  const mill = millCostOf(ability);
  if (mill > getSeat(state, seat).library.length)
    return `you have fewer than ${mill} cards in your library to mill`;
  // CR 118.3, 406.1 (Sunken Palace): "Exile seven cards from your graveyard" cannot be paid with fewer cards in the graveyard.
  if (
    exiledPermanentFilterOf(ability) !== null &&
    manaExiledPermanentCandidates(state, seat, obj.id, ability).length === 0
  ) {
    return `you control nothing to exile for ${name}`;
  }
  const exile = exileCostOf(ability);
  if (exile !== null && manaExileCandidates(state, seat, obj.id, ability).length < exile.count) {
    return `you have fewer than ${exile.count} cards in your graveyard to exile`;
  }
  // CR 118.3, 122.1 (Mage-Ring Network): "Remove any number of storage counters" removes at least one counter to make mana: a permanent with none cannot pay it.
  if (removeAnyCounterOf(ability) !== null && removableCounters(obj, ability) < 1) {
    return `${name} has no ${removeAnyCounterOf(ability)} counters`;
  }
  // CR 118.3, 122.1 (issue 245): "Remove a charge counter from this land" cannot be paid by a permanent with fewer of them.
  for (const { counter, count } of counterCostsOf(ability)) {
    if ((obj.counters[counter] ?? 0) < count)
      return `${name} has fewer than ${count} ${counter} counters`;
  }
  // CR 701.9, 118.3: "Discard a card" needs a card in the hand.
  if (discardsOne(ability) && getSeat(state, seat).hand.length === 0) {
    return `you have no card to discard for ${name}`;
  }
  // CR 701.21a, 118.3: "Sacrifice a Spirit" needs a permanent of the kind that the seat controls.
  const kind = sacrificeFilterOf(ability);
  if (kind !== null && sacrificeCandidates(state, seat, obj.id, kind).length === 0) {
    return `you control nothing to sacrifice for ${name}`;
  }
  // CR 701.21a, 101.2: "Sacrifice this" can't be paid by a permanent that can't be sacrificed.
  if (
    kind === null &&
    sacrificeXFilterOf(ability) === null &&
    hasCost(ability, 'sacrifice') &&
    cantBeSacrificed(state, obj.id)
  ) {
    return `${name} can't be sacrificed`;
  }
  // CR 118.3 (D-625): "Tap an untapped creature you control" needs one besides the source.
  if (
    tapFilterOf(ability) !== null &&
    manaTapCandidates(state, seat, obj.id, ability).length < tapCountOf(ability)
  ) {
    return `you control too few untapped permanents to tap for ${name}`;
  }
  if (!activationAllowed(state, obj, ability))
    return `${name} can be activated only if its condition holds`;
  return null;
}

/**
 * Pays the {T}, sacrifice and life costs of a mana ability (CR 605.3b: costs are paid as it is
 * activated). The sacrifice emits `sacrificed` after the zone change (CR 701.21). A mana cost is
 * not paid here: by hand it comes out of the pool first (`activateManaAbility`), and the payment
 * planner pays it as part of a plan. Paying life is losing it (CR 119.4): it may take the life total
 * to 0, which state-based actions then see (CR 704.5a).
 */
export function payManaAbilityCosts(
  state: GameState,
  seat: SeatId,
  id: ObjectId,
  ability: ManaAbility,
  /** The permanent a cost "Sacrifice a Spirit" gives up, when the player named it (D-216); the engine chooses otherwise. */
  sacrifice?: ObjectId,
  /** The permanent a cost "Tap an untapped creature you control" taps, when the player named it (D-625); the engine chooses otherwise. */
  tapped?: ObjectId,
  /** Permanents the engine's choice leaves alone (the other sources of a payment plan, D-625). */
  reserved?: ReadonlySet<ObjectId>,
  /** The permanents a cost "Tap X untapped tokens you control" taps, as the player named them (the caller has checked that they may be tapped). */
  tappedMany?: readonly ObjectId[],
  /** The cards a cost "Exile seven cards from your graveyard" exiles, when the player named them (the caller has checked them); the oldest otherwise. */
  exiled?: readonly ObjectId[],
  /** The counters a cost "Remove any number of storage counters" removes (the caller has checked the number against the counters there are): one when left out. */
  removed?: number,
  /** The permanents a cost "Sacrifice X Goats" sacrifices, as the player named them (the caller has checked them). */
  sacrificedMany?: readonly ObjectId[],
  /** The card a cost "Discard a card" discards, as the player named it (the caller has checked it). */
  discard?: ObjectId,
): { state: GameState; events: GameEvent[] } {
  let next = state;
  const events: GameEvent[] = [];
  if (hasCost(ability, 'tap')) {
    next = unmaskBeforeTap(next, [id], events);
    next = patchObject(next, id, { tapped: true });
    events.push({ kind: 'tapped', object: id, by: seat });
    // CR 106.12 (D-189): tapping a permanent for mana is activating its mana ability with {T} in the cost; "whenever an opponent taps an artifact
    // for mana" reads it (the sacrifice below, as a Treasure's, is part of the same ability).
    events.push({ kind: 'tappedForMana', object: id, seat });
  }
  // CR 701.9, 118.3: "Discard your hand": every card goes, none chosen (madness and discard triggers as for any discard); an empty hand pays it.
  if (discardsHand(ability)) {
    const discarded = discardObjects(next, seat, [...getSeat(next, seat).hand]);
    if (discarded !== null) {
      next = discarded.state;
      events.push(...discarded.events);
    }
  }
  // CR 701.9, 118.3: "Discard a card": the card the player named (discard triggers and madness as for any discard); no payment plan discards one.
  if (discardsOne(ability)) {
    const given = discard ?? getSeat(next, seat).hand[0];
    const discarded = given === undefined ? null : discardObjects(next, seat, [given]);
    if (discarded !== null) {
      next = discarded.state;
      events.push(...discarded.events);
    }
  }
  // CR 701.26a (D-625): the permanent tapped as a cost is tapped, not tapped for mana.
  if (tapFilterOf(ability) !== null) {
    const named = tapped !== undefined ? [tapped] : (tappedMany ?? []);
    const given = manaTapChoices(next, seat, id, ability, named, reserved) ?? [];
    next = unmaskBeforeTap(next, given, events);
    for (const one of given) {
      next = patchObject(next, one, { tapped: true });
      events.push({ kind: 'tapped', object: one, by: seat });
    }
  }
  // CR 701.26a (Hazel of the Rootbloom): the X permanents tapped as a cost are tapped, not tapped for mana.
  if (tapXFilterOf(ability) !== null) {
    next = unmaskBeforeTap(next, tappedMany ?? [], events);
    for (const given of tappedMany ?? []) {
      next = patchObject(next, given, { tapped: true });
      events.push({ kind: 'tapped', object: given, by: seat });
    }
  }
  // CR 118.3, 122.1, 122.6: the counters the cost puts on this permanent ("Put a -0/-1 counter on this creature"). A permanent that can't have counters of the kind gets
  // none, and the cost is paid all the same (as for an ordinary activated ability).
  for (const { counter, count } of putCounterCostsOf(ability)) {
    const obj = next.objects[id];
    if (obj === undefined || counterBlocked(next, obj, counter)) continue;
    const put = counterCountOn(next, obj, counter, count, seat, true);
    if (put === 0) continue;
    next = patchObject(next, id, {
      counters: { ...obj.counters, [counter]: (obj.counters[counter] ?? 0) + put },
    });
    events.push({ kind: 'counterAdded', object: id, counter, count: put, by: seat });
  }
  // CR 118.3, 122.1 (issue 245): the counters the cost removes from this permanent.
  for (const { counter, count } of counterCostsOf(ability)) {
    const obj = next.objects[id];
    if (obj === undefined) continue;
    next = patchObject(next, id, {
      counters: { ...obj.counters, [counter]: (obj.counters[counter] ?? 0) - count },
    });
    events.push({ kind: 'counterRemoved', object: id, counter, count });
  }
  // CR 118.3, 122.1 (Mage-Ring Network): "Remove any number of storage counters from this land": the number the player chose, no more than the permanent has.
  const anyKind = removeAnyCounterOf(ability);
  if (anyKind !== null) {
    const obj = next.objects[id];
    const count = Math.min(removed ?? 1, obj === undefined ? 0 : (obj.counters[anyKind] ?? 0));
    if (obj !== undefined && count > 0) {
      next = patchObject(next, id, {
        counters: { ...obj.counters, [anyKind]: (obj.counters[anyKind] ?? 0) - count },
      });
      events.push({ kind: 'counterRemoved', object: id, counter: anyKind, count });
    }
  }
  // CR 701.43a (issue 144): "Exert ~" as part of the cost: the permanent does not untap during its controller's next untap step.
  if (hasCost(ability, 'exert') && next.objects[id]?.zone === 'battlefield') {
    next = exertPermanent(next, id);
  }
  const life = lifeCostOf(ability);
  if (life > 0) {
    const from = getSeat(next, seat).life;
    next = loseLifeBy(next, seat, life);
    events.push({ kind: 'lifeChanged', seat, from, to: from - life });
  }
  // CR 118.3, 406.1 (Sunken Palace): the cards of the graveyard the cost exiles, chosen by the player or the oldest.
  const exileChoice = manaExileChoice(next, seat, id, ability, exiled);
  if (exileChoice.length > 0) {
    const moved = exileChosen(next, exileChoice);
    if (moved !== null) {
      next = moved.state;
      events.push(...moved.events);
    }
  }
  // Food Chain (CR 605.3b, 406.1): the permanent the cost exiles, the one the player named (checked by the caller) or the only one there is.
  if (exiledPermanentFilterOf(ability) !== null) {
    const given = exiled?.[0] ?? manaExiledPermanentCandidates(next, seat, id, ability)[0];
    const moved = given === undefined ? null : moveObject(next, { object: given, to: 'exile' });
    if (moved?.kind === 'done') {
      next = moved.state;
      events.push(...moved.events);
    }
  }
  // CR 118.3, 406.1 (Simian Spirit Guide): "Exile this card from your hand" is paid as the ability is activated.
  if (ability.cost.some((c) => c.kind === 'exileThis')) {
    const moved = moveObject(next, { object: id, to: 'exile' });
    if (moved.kind === 'done') {
      next = moved.state;
      events.push(...moved.events);
    }
  }
  const energy = energyCostOf(ability);
  if (energy > 0) {
    // CR 107.14: the tally of the turn counts it (`rules/energy.ts`).
    const paid = loseEnergy(next, seat, energy);
    next = paid.state;
    events.push(...paid.events);
  }
  const mill = millCostOf(ability);
  if (mill > 0) {
    const milled = millCards(next, seat, mill);
    next = milled.state;
    events.push(...milled.events);
  }
  // CR 701.21a (Springjack Pasture): the X permanents of the cost, each sacrificed.
  if (sacrificeXFilterOf(ability) !== null) {
    for (const given of sacrificedMany ?? []) {
      const sacrificed = sacrificePermanent(next, given, seat);
      if (sacrificed) {
        next = sacrificed.state;
        events.push(...sacrificed.events);
      }
    }
  } else if (hasCost(ability, 'sacrifice')) {
    const kind = sacrificeFilterOf(ability);
    const given = kind === null ? id : manaSacrificeChoice(next, seat, id, kind, sacrifice);
    const sacrificed = given === null ? null : sacrificePermanent(next, given, seat);
    if (sacrificed) {
      next = sacrificed.state;
      events.push(...sacrificed.events);
    }
  }
  // CR 605.3b, 122.6 (Empowered Autogenerator): the ability's first instruction, the counters it puts on its own permanent, before the mana is added.
  const put = putOwnCounters(next, id, ability, seat);
  next = put.state;
  events.push(...put.events);
  return { state: next, events };
}

/** The life the extra effects of this ability take from its controller (damage and life loss). */
function lifeLossOf(ability: ManaAbility): number {
  let loss = 0;
  for (const e of ability.also ?? []) {
    if (e.kind === 'dealDamage' || e.kind === 'loseLife') {
      if (typeof e.amount === 'number') loss += e.amount;
    }
  }
  return loss;
}

/** The life a plan loses by activating the ability: the life it costs and the damage it deals to you. */
export const lifeLossOfActivating = (ability: ManaAbility): number =>
  lifeCostOf(ability) + lifeLossOf(ability);

function tierOf(state: GameState, obj: GameObject): PaymentSource['tier'] {
  const types = derive(state, obj).types;
  if (types.includes('land')) return 'land';
  if (types.includes('creature')) return 'creature';
  return 'artifact';
}

/** SPEC 10: lands first, then creatures, then artifacts, and sacrificing last. */
export function tierOfAbility(
  state: GameState,
  obj: GameObject,
  ability: ManaAbility,
): PaymentSource['tier'] {
  // A card exiled from the hand as the cost (Simian Spirit Guide) is given up like a sacrificed permanent: the last source a plan reaches for.
  return hasCost(ability, 'sacrifice') || ability.functionsIn === 'hand'
    ? 'sacrifice'
    : tierOf(state, obj);
}

/**
 * What the player picks as a mana ability is activated (CR 605.3b), one entry per outcome that makes
 * mana: a color for a choice of color, a combination for a combination, neither when the ability
 * makes one thing ("{T}: Add {G}", "{T}: Add {C}{C}").
 */
export function activationChoices(
  state: GameState,
  obj: GameObject,
  ability: ManaAbility,
): {
  color: ManaColor | null;
  combination?: readonly ManaColor[];
  extraColors?: readonly ManaColor[];
  removed?: number;
}[] {
  const out: {
    color: ManaColor | null;
    combination?: readonly ManaColor[];
    extraColors?: readonly ManaColor[];
    removed?: number;
  }[] = [];
  for (const [index, outcome] of productionOutcomes(state, obj, ability).entries()) {
    // Selvala (issue 128): a `byEffects` ability makes its mana as its effects run, so its one outcome is empty and is still an activation.
    if (outcome.length === 0 && ability.production.kind !== 'byEffects') continue;
    // CR 118.3, 122.1 (Mage-Ring Network): one activation for each number of counters removed, which is also the mana (a doubling effect doubles the mana, not the counters).
    const base = isCombinationProduction(ability.production)
      ? { color: null, combination: outcome }
      : ability.production.kind === 'perCounterRemoved'
        ? { color: null, removed: index + 1 }
        : { color: isColorChoice(ability.production) ? outcomeColor(outcome) : null };
    // CR 605.1b, 106.1b: a land with "adds an additional one mana of any color" on it offers one activation for each color of that mana.
    const extras = additionalManaOptions(state, obj, ability, outcome);
    if (extras.length === 1) out.push(base);
    else for (const extraColors of extras) out.push({ ...base, extraColors });
  }
  return out;
}

/** `events` with the mana a permanent tapped for mana made written into its `tappedForMana` event (CR 106.12; the costs are paid before the mana is known). */
export function withProducedMana(
  events: readonly GameEvent[],
  object: ObjectId,
  produced: readonly ManaColor[],
): GameEvent[] {
  return events.map((e) =>
    e.kind === 'tappedForMana' && e.object === object ? { ...e, produced: [...produced] } : e,
  );
}
