/**
 * What an activated ability costs as it is activated (CR 601.2f, 602.2b, D-135). Two steps:
 * - as the activation begins, the amounts of its `payLife` costs ("Pay life equal to the number of colors in your commanders' color identity") are worked out once
 *   (`workedOutAbility`);
 * - once X is announced and the targets are chosen (CR 602.2b, 601.2b-c), the mana of the total cost is determined (`abilityManaCost`): the mana cost with X as the
 *   generic mana announced (CR 107.3a), plus every increase, minus every reduction, in the order that leaves the least to pay (CR 601.2f: the player applies the
 *   reductions in any order). The activation keeps that mana as locked in (`ActivationContext.mana`), and the ability on the stack shows it (`settledAbility`).
 * `activationRefusal` asks the same questions of the state as it is, so a cost that can be paid is one the engine offers.
 */
import type { Cost, ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { opponentsOf } from '../state/ops';
import type { ActivatedAbility, GameObject, GameState } from '../state/types';
import { objectIncreaseFor } from './ability-object-tax';
import { amountOf } from './amounts';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import {
  abilityIncreaseSources,
  abilityReductionSources,
  cyclingReplacementSources,
} from './derive-statics';
import { firstEquipReplacement } from './instant-equip';
import { loyaltyCostIncreaseFor } from './loyalty-statics';
import { typeViewOf } from './derive-view';
import { matchesFilter, powerOfObject } from './select';
import { staticConditionHolds } from './static-conditions';
import type { CostChange, TargetAdjuster } from './target-classes';
import { reduceGeneric, withX, xSymbolCount } from './x-value';

const NUMERIC = /^\d+$/u;

/**
 * The ability with the amounts of its `payLife` costs worked out for `seat` activating it from `source` now (D-135); the ability itself when it has none to work out (the
 * usual case): the same object comes back. Its mana and its own reductions are left as they are, for `abilityManaCost`.
 */
export function workedOutAbility(
  state: GameState,
  seat: SeatId,
  source: GameObject,
  ability: ActivatedAbility,
): ActivatedAbility {
  // CR 702.6a, 118.9 (Forge Anew): the {0} the player may pay in place of the whole equip cost. It is taken whenever it applies: that activation is their first, whatever they pay.
  const free = ability.equip === true ? firstEquipReplacement(state, seat) : null;
  if (free !== null) return { ...ability, cost: [{ kind: 'mana', symbols: [...free] }] };
  const withLife = lifeWorkedOut(state, seat, source, ability);
  // CR 606.4, 606.5, 601.2f, 602.2b (Carth the Lion): the additional [+N] of `loyaltyCostIncrease` abilities, worked out once as the activation begins and paid with the loyalty symbol as one cost.
  const loyalty = withLife.cost.find((c) => c.kind === 'loyalty');
  if (loyalty === undefined) return withLife;
  const increase = loyaltyCostIncreaseFor(state, seat, source);
  if (increase === 0) return withLife;
  return {
    ...withLife,
    cost: withLife.cost.map((c) =>
      c.kind === 'loyalty' ? { ...c, increase: (c.increase ?? 0) + increase } : c,
    ),
  };
}

/** The ability with the amounts of its `payLife` costs worked out (D-135); the ability itself when it has none to work out. */
function lifeWorkedOut(
  state: GameState,
  seat: SeatId,
  source: GameObject,
  ability: ActivatedAbility,
): ActivatedAbility {
  if (!ability.cost.some((c) => c.kind === 'payLife' && typeof c.amount !== 'number')) {
    return ability;
  }
  const ctx = { controller: seat, source: source.id };
  return {
    ...ability,
    cost: ability.cost.map((c) =>
      c.kind === 'payLife' && typeof c.amount !== 'number'
        ? { ...c, amount: Math.max(0, amountOf(state, c.amount, ctx, [])) }
        : c,
    ),
  };
}

/** One reduction of generic mana (CR 601.2f, 118.7a): `by` mana, never leaving less than `floor` mana in the cost (0 for no floor). */
export interface ManaReduction {
  readonly by: number;
  readonly floor: number;
}

/**
 * CR 601.2f, 602.2b: the mana of the total cost of `ability` (as `workedOutAbility` gives it, with its own reductions) for `seat` activating it from `source` with X `x`
 * and these targets: the symbols of its mana costs with each {X} as `x` generic mana (CR 107.3a), plus the generic mana of every increase (`untargetedIncreaseFor`,
 * `targetIncreases`, the ability's own `costIncreasedBy`), minus every reduction: the ability's own (`costReducedIf`, `costReducedBy`, `costReducedIfTargets`), a Boast reduction, an Equip or targeting reduction
 * and those of the static abilities of permanents (`objectsReductionsFor`, some with a floor).
 */
export function abilityManaCost(
  state: GameState,
  seat: SeatId,
  source: GameObject,
  ability: ActivatedAbility,
  x: number,
  targets: readonly ObjectId[] = [],
): string[] {
  // CR 701.67a: the {N} of "Waterbend {N}" is generic mana of the cost, part of which may be paid by tapping.
  const symbols = ability.cost.flatMap((c) =>
    c.kind === 'mana' ? withX(c.symbols, x) : c.kind === 'waterbend' ? [String(c.amount)] : [],
  );
  // CR 702.29a, 118.9 (Gavi, New Perspectives): the cost a replacement lets the player pay in place of the cycling cost, when it is cheaper; the reductions below apply to it.
  const replaced = cyclingReplacementFor(state, seat, ability, symbols);
  if (replaced !== null) symbols.splice(0, symbols.length, ...replaced);
  // CR 601.2f: the total cost is the cost plus all increases, minus all reductions.
  const ctx = { controller: seat, source: source.id };
  // Loreseeker's Stone (CR 601.2f): the ability's own increase, read as the cost is determined.
  const own =
    ability.costIncreasedBy === undefined
      ? 0
      : Math.max(0, amountOf(state, ability.costIncreasedBy.amount, ctx, []));
  const more =
    own +
    untargetedIncreaseFor(state, seat) +
    objectIncreaseFor(state, source) +
    adjustedBy(() => targetIncreases(state, seat), targets);
  let free =
    boastReductionFor(state, seat, ability) +
    equipReductionFor(state, seat, ability) +
    cyclingReductionFor(state, seat, ability) +
    ninjutsuReductionFor(state, seat, ability) +
    adjustedBy(() => targetReductions(state, seat, ability), targets);
  const { costReducedIf, costReducedBy, costReducedIfTargets, costReducedByTargetPower } = ability;
  const { costReducedByTargetColors } = ability;
  if (costReducedIf !== undefined && evaluateCondition(state, costReducedIf.condition, ctx)) {
    free += costReducedIf.generic;
  }
  // D-139: "costs {1} less for each other artifact you control": the amount is read as the cost is determined (CR 601.2f).
  if (costReducedBy !== undefined) {
    free += Math.max(0, amountOf(state, costReducedBy.amount, ctx, []));
  }
  // Wayta (CR 601.2c, 601.2f): the ability's own reduction by the targets chosen.
  if (costReducedIfTargets !== undefined) {
    free += ownReductionFor(state, seat, source.id, ability, targets);
  }
  // Belt of Giant Strength (CR 601.2c, 601.2f, 208.1): the power of the creature chosen as the target. Without a target chosen yet, it takes off nothing.
  if (costReducedByTargetPower === true) {
    const target = targets[0] === undefined ? undefined : powerOfObject(state, targets[0]);
    free += Math.max(0, target ?? 0);
  }
  // Dragonfire Blade (CR 601.2c, 601.2f, 105.2): one for each color of the creature chosen as the target.
  if (costReducedByTargetColors === true && targets[0] !== undefined) {
    free += colorCountOf(state, targets[0]);
  }
  const floored: ManaReduction[] = [];
  for (const r of objectsReductionsFor(state, seat, source)) {
    if (r.floor > 0) floored.push(r);
    else free += r.by;
  }
  return cheapestTotal(more > 0 ? addGeneric(symbols, more) : symbols, floored, free);
}

/**
 * CR 601.2f, 602.2b, 605.1a (Forensic Gadgeteer, Training Grounds): the mana a mana ability of `source` costs `seat`, after the reductions of "activated abilities of ... you
 * control" (a mana ability is an activated ability). `symbols` are the mana of its cost as written; the same array when nothing reduces them.
 */
export function manaAbilityCostSymbols(
  state: GameState,
  seat: SeatId,
  source: GameObject,
  symbols: string[],
): string[] {
  if (symbols.length === 0) return symbols;
  const reductions = objectsReductionsFor(state, seat, source);
  if (reductions.length === 0) return symbols;
  const floored = reductions.filter((r) => r.floor > 0);
  const free = reductions.reduce((n, r) => n + (r.floor > 0 ? 0 : r.by), 0);
  return cheapestTotal(symbols, floored, free);
}

/**
 * CR 601.2f: the mana left once the reductions are applied in the order that leaves the least to pay (the player may apply them in any order). Every reduction takes
 * generic mana only (CR 118.7a), so every order leaves the same colored symbols and the orders differ only in how much generic mana is left: no order is better for the
 * player in another way. A reduction with a floor ("can't reduce the mana in that cost to less than one mana", issue 345) takes the most while the cost is still large, so
 * the floored reductions go first, the one with the highest floor first, and the reductions without a floor (`free`, their sum) last: those take their whole amount
 * whenever they come, while any of them coming earlier could only leave a floored one less room.
 */
export function cheapestTotal(
  symbols: readonly string[],
  floored: readonly ManaReduction[],
  free: number,
): string[] {
  let left: string[] = [...symbols];
  // `sort` is stable: reductions with the same floor keep their order (which does not change the result).
  for (const r of [...floored].sort((a, b) => b.floor - a.floor)) {
    left = reduceGeneric(left, Math.min(r.by, Math.max(0, manaIn(left) - r.floor)));
  }
  return reduceGeneric(left, free);
}

/** How much mana the symbols are (CR 107.4): a generic number counts its value, any other symbol one. */
function manaIn(symbols: readonly string[]): number {
  return symbols.reduce((sum, s) => sum + (NUMERIC.test(s) ? Number(s) : 1), 0);
}

/** CR 601.2f: generic mana added to the cost, merged into its generic number (or a generic number of its own when it has none). */
function addGeneric(symbols: readonly string[], by: number): string[] {
  const generic = symbols.findIndex((s) => NUMERIC.test(s));
  if (generic < 0) return [String(by), ...symbols];
  return symbols.map((s, k) => (k === generic ? String(Number(s) + by) : s));
}

/**
 * The ability as it is put on the stack once its total cost is determined (CR 601.2f, 602.2b): its own reductions are applied (the fields are gone), and, when its mana has
 * no {X}, its mana costs show the mana `mana` that is paid (merged into the first mana cost; a cost of its own when an increase gave mana to an ability with none). An
 * ability with an {X} keeps its mana costs as written, so it still has the {X} the announced value is for; the mana paid is the activation's (`ActivationContext.mana`).
 */
export function settledAbility(
  ability: ActivatedAbility,
  mana: readonly string[],
): ActivatedAbility {
  const {
    costReducedIf: _if,
    costReducedBy: _by,
    costIncreasedBy: _more,
    costReducedIfTargets: _targets,
    costReducedByTargetPower: _power,
    costReducedByTargetColors: _colors,
    ...rest
  } = ability;
  if (ability.cost.some((c) => c.kind === 'mana' && xSymbolCount(c.symbols) > 0)) return rest;
  // CR 701.67a: a waterbend cost is part of the mana paid, so the costs stay as written and the mana paid is the activation's.
  if (ability.cost.some((c) => c.kind === 'waterbend')) return rest;
  const at = ability.cost.findIndex((c) => c.kind === 'mana');
  let cost: readonly Cost[];
  if (at < 0) {
    cost =
      mana.length === 0 ? ability.cost : [...ability.cost, { kind: 'mana', symbols: [...mana] }];
  } else {
    cost = ability.cost.flatMap((c, i): Cost[] => {
      if (c.kind !== 'mana') return [c];
      return i === at ? [{ ...c, symbols: [...mana] }] : [];
    });
  }
  return { ...rest, cost };
}

/**
 * "Activated abilities of creature cards in your graveyard cost {1} less to activate" (D-461, CR 601.2f, 118.7): the reductions of the generic mana of an ability of
 * `source`, a card in a graveyard, from the permanents with an `abilityCostReduction` of `ofObjects` whose filter matches the card (the permanent that has the static ability
 * is the source and its controller is "you", so `controller: 'you'` is its controller's graveyard), or, with `zone: 'battlefield'`, "Activated abilities of Foods you control
 * cost {1} less to activate" (CR 602.2b). Each permanent's reduction is its own, with its own floor (issue 345, `minTotal`). None for an object in any other zone.
 */
function objectsReductionsFor(
  state: GameState,
  seat: SeatId,
  source: GameObject,
): readonly ManaReduction[] {
  // The abilities of cards in a graveyard (D-461) and of permanents on the battlefield (Foods, CR 602.2b; with a floor, creatures, issue 345).
  if (source.zone !== 'graveyard' && source.zone !== 'battlefield') return [];
  const out: ManaReduction[] = [];
  for (const s of abilityReductionSources(state)) {
    if (s.objects === undefined) continue;
    // A reduction of the permanents' abilities names the battlefield; one of cards in a graveyard does not reach a permanent.
    if (source.zone === 'battlefield' && s.objects.zone !== 'battlefield') continue;
    // Tezzeret (CR 602.2b, 605.1a): only the first ability of an artifact its controller activates this turn.
    if (
      s.firstOfArtifactEachTurn === true &&
      (state.turnLog.artifactActivated ?? []).includes(seat)
    ) {
      continue;
    }
    // Convergence of Dominion (CR 611.3a): "As long as you control your commander, ..." is read as the ability is activated.
    if (s.condition !== undefined && !staticConditionHolds(state, s.condition, s.object)) continue;
    const ctx = { controller: controllerOf(state, s.object), source: s.object.id };
    if (matchesFilter(state, source, s.objects, ctx)) {
      const by = Math.max(0, amountOf(state, s.amount, ctx, []));
      if (by > 0) out.push({ by, floor: s.minTotal ?? 0 });
    }
  }
  return out;
}

/** Whether `ability` is a cycling ability: Cycling or typecycling, the cost that discards the card itself `cycling` (CR 702.29a, 702.29e). */
function isCyclingAbility(ability: ActivatedAbility): boolean {
  return ability.cost.some((c) => c.kind === 'discardThis' && c.cycling === true);
}

/**
 * "Cycling abilities you activate cost {1} less to activate" (Fluctuator, CR 702.29a, 601.2f, 602.2b): how much the generic mana of this ability goes down for `seat` activating it,
 * from the permanents of `seat` with an `abilityCostReduction` of `cycling` when the ability is a cycling ability. The reductions of several permanents add up.
 */
function cyclingReductionFor(state: GameState, seat: SeatId, ability: ActivatedAbility): number {
  if (!isCyclingAbility(ability)) return 0;
  let total = 0;
  for (const s of abilityReductionSources(state)) {
    if (s.cycling !== true || controllerOf(state, s.object) !== seat) continue;
    const ctx = { controller: seat, source: s.object.id };
    total += Math.max(0, amountOf(state, s.amount, ctx, []));
  }
  return total;
}

/**
 * "Ninjutsu abilities you activate cost {1} less to activate" (Silver-Fur Master, CR 702.49a, 601.2f, 602.2b): how much the generic mana of this ability goes down for `seat`
 * activating it, from the permanents of `seat` with an `abilityCostReduction` of `ninjutsu` when the ability is a ninjutsu ability. The reductions of several permanents add up.
 */
function ninjutsuReductionFor(state: GameState, seat: SeatId, ability: ActivatedAbility): number {
  if (ability.ninjutsu !== true) return 0;
  let total = 0;
  for (const s of abilityReductionSources(state)) {
    if (s.ninjutsu !== true || controllerOf(state, s.object) !== seat) continue;
    const ctx = { controller: seat, source: s.object.id };
    total += Math.max(0, amountOf(state, s.amount, ctx, []));
  }
  return total;
}

/**
 * "You may pay {1} rather than pay the cycling cost of the first card you cycle each turn" (Gavi, Nest Warden), "you may pay {0} rather than pay cycling costs" (New Perspectives; CR 702.29a,
 * 118.9, 601.2b): the mana `seat` pays in place of the `printed` mana of a cycling ability, from the permanents of `seat` with a `cyclingCostReplacement` whose condition holds and, for the
 * first card each turn, before `seat` cycled a card this turn. The player may always pay the printed cost, so only a cheaper replacement (the cheapest of them) is used; null when none is.
 */
function cyclingReplacementFor(
  state: GameState,
  seat: SeatId,
  ability: ActivatedAbility,
  printed: readonly string[],
): string[] | null {
  if (!isCyclingAbility(ability)) return null;
  let best: readonly string[] | null = null;
  for (const s of cyclingReplacementSources(state)) {
    if (controllerOf(state, s.object) !== seat) continue;
    if (s.firstEachTurn === true && (state.turnLog.cycles ?? []).includes(seat)) continue;
    if (s.condition !== undefined && !staticConditionHolds(state, s.condition, s.object)) continue;
    if (manaIn(s.cost) < manaIn(best ?? printed)) best = s.cost;
  }
  return best === null ? null : [...best];
}

/**
 * "Boast abilities you activate cost {1} less to activate for each Dragon you control" (Dragonkin Berserker, CR 702.142a, 601.2f, 602.2b): how much the generic mana of this ability
 * goes down for `seat` activating it, from the permanents of `seat` with an `abilityCostReduction` of `boast` when the ability is a Boast ability. The amount is read for the controller
 * of the permanent that has the static ability; the reductions of several permanents add up.
 */
function boastReductionFor(state: GameState, seat: SeatId, ability: ActivatedAbility): number {
  if (ability.boast !== true) return 0;
  let total = 0;
  for (const s of abilityReductionSources(state)) {
    if (s.boast !== true || controllerOf(state, s.object) !== seat) continue;
    const ctx = { controller: seat, source: s.object.id };
    total += Math.max(0, amountOf(state, s.amount, ctx, []));
  }
  return total;
}

/**
 * "Equip abilities you activate cost {2} less to activate" (Fighter Class, CR 601.2f, 602.2b, 702.6a): the generic mana taken off every Equip ability `seat` activates, from the permanents of
 * `seat` with an `abilityCostReduction` of `equip` that names no target; the reductions of several permanents add up.
 */
function equipReductionFor(state: GameState, seat: SeatId, ability: ActivatedAbility): number {
  if (ability.equip !== true) return 0;
  let total = 0;
  for (const s of abilityReductionSources(state)) {
    if (s.equip !== true || controllerOf(state, s.object) !== seat) continue;
    const ctx = { controller: seat, source: s.object.id };
    total += Math.max(0, amountOf(state, s.amount, ctx, []));
  }
  return total;
}

/** An amount of generic mana the cost of an ability changes by when one of its targets is an object `aimedAt` says yes to (CR 601.2f, 602.2b): once, however many of them are. */
interface TargetAdjustment {
  readonly amount: () => number;
  readonly aimedAt: (target: ObjectId) => boolean;
}

/**
 * "Equip abilities you activate that target enchanted creature cost {3} less to activate" (D-425, CR 601.2f, 602.2b): the reductions of the generic mana of this ability for `seat`
 * activating it, from the permanents of `seat` with an `abilityCostReduction` whose `targeting` filter reads the targets (with that permanent as "this", so `hostOfSource` is the one it
 * is attached to). The reductions of several permanents add up.
 */
function targetReductions(
  state: GameState,
  seat: SeatId,
  ability: ActivatedAbility,
): readonly TargetAdjustment[] {
  return abilityReductionSources(state).flatMap((source): TargetAdjustment[] => {
    if (controllerOf(state, source.object) !== seat) return [];
    const ctx = { controller: seat, source: source.object.id };
    const reduction = (filter: ObjectFilter): TargetAdjustment => ({
      amount: () => amountOf(state, source.amount, ctx, []),
      aimedAt: (id) => matchesTarget(state, id, filter, ctx),
    });
    // CR 602.2b (Professor Hojo): the first ability of the turn that targets a creature of the activator, on their own turn, whatever the ability is.
    if (source.firstTargetingYourCreature === true) {
      return state.turn.activeSeat === seat &&
        !state.turnLog.activated.some((a) => a.targetedOwnCreature === seat)
        ? [reduction({ zone: 'battlefield', types: ['creature'], controller: 'you' })]
        : [];
    }
    return ability.equip === true && source.targeting !== undefined
      ? [reduction({ ...source.targeting, zone: 'battlefield' })]
      : [];
  });
}

/**
 * "Abilities your opponents activate that target a Merfolk you control cost {2} more to activate" (Kopala, Warden of Waves; CR 601.2f, 602.2b): the generic mana added to the cost of an
 * ability `seat` activates, from the permanents of an opponent of `seat` with an `abilityCostIncrease` whose `targeting` filter reads the targets (with that permanent as the source and
 * its controller as "you"). Each permanent adds its amount once, however many targets match; the increases of several permanents add up.
 */
function targetIncreases(state: GameState, seat: SeatId): readonly TargetAdjustment[] {
  return abilityIncreaseSources(state).flatMap((source): TargetAdjustment[] => {
    const { targeting } = source;
    const owner = controllerOf(state, source.object);
    if (targeting === undefined || !opponentsOf(state, owner).includes(seat)) return [];
    const ctx = { controller: owner, source: source.object.id };
    return [
      {
        amount: () => source.amount,
        aimedAt: (id) => matchesTarget(state, id, { ...targeting, zone: 'battlefield' }, ctx),
      },
    ];
  });
}

/** The number of colors of the object as it is now (layer 5), 0 when it is gone. */
function colorCountOf(state: GameState, id: ObjectId): number {
  const target = state.objects[id];
  return target === undefined ? 0 : typeViewOf(state, target).colors.length;
}

function matchesTarget(
  state: GameState,
  id: ObjectId,
  filter: ObjectFilter,
  ctx: { readonly controller: SeatId; readonly source: ObjectId },
): boolean {
  const target = state.objects[id];
  return target !== undefined && matchesFilter(state, target, filter, ctx);
}

/** The sum of the adjustments that one of the targets brings. */
function adjustedBy(
  adjustments: () => readonly TargetAdjustment[],
  targets: readonly ObjectId[],
): number {
  if (targets.length === 0) return 0;
  return adjustments().reduce((n, a) => n + (targets.some(a.aimedAt) ? a.amount() : 0), 0);
}

/**
 * The discounts and taxes of this ability that read its targets (`rules/target-classes.ts`), for `seat` activating it from `source`: its own reductions (Wayta; Belt of Giant Strength,
 * the power of the target) and those and the increases of the permanents. Empty for nearly every ability.
 */
export function abilityAdjusters(
  state: GameState,
  seat: SeatId,
  source: GameObject,
  ability: ActivatedAbility,
): readonly TargetAdjuster[] {
  /** The change, when the target is an object `aimedAt` says yes to. */
  const when = (aimedAt: (id: ObjectId) => boolean, change: CostChange): TargetAdjuster => ({
    read: (t) => (t.kind === 'object' && aimedAt(t.id) ? change : null),
  });
  const out = [
    ...targetReductions(state, seat, ability).map((a) =>
      when(a.aimedAt, { more: 0, less: a.amount() }),
    ),
    ...targetIncreases(state, seat).map((a) => when(a.aimedAt, { more: a.amount(), less: 0 })),
  ];
  const own = ability.costReducedIfTargets;
  if (own !== undefined) {
    const ctx = { controller: seat, source: source.id };
    out.push({
      ...when((id) => matchesTarget(state, id, own.filter, ctx), { more: 0, less: own.generic }),
      needs: own.count ?? 1,
    });
  }
  if (ability.costReducedByTargetColors === true) {
    out.push({
      read: (t) =>
        t.kind === 'object' ? { more: 0, less: colorCountOf(state, t.id) } : null,
    });
  }
  if (ability.costReducedByTargetPower === true) {
    out.push({
      read: (t) =>
        t.kind === 'object'
          ? { more: 0, less: Math.max(0, powerOfObject(state, t.id) ?? 0) }
          : null,
    });
  }
  return out;
}

/**
 * "During your turn, abilities your opponents activate cost {1} more to activate unless they're mana abilities" (Tithe Taker; CR 601.2f, 602.2b): how much generic mana is added to
 * every activated ability `seat` activates, from the permanents of an opponent of `seat` with an `abilityCostIncrease` that names no target (while it is that opponent's turn when
 * it says "during your turn"). Mana abilities are a kind of ability of their own and never come here. The taxes of several permanents add up.
 */
export function untargetedIncreaseFor(state: GameState, seat: SeatId): number {
  let total = 0;
  for (const source of abilityIncreaseSources(state)) {
    if (source.targeting !== undefined || source.objects !== undefined) continue;
    const owner = controllerOf(state, source.object);
    if (!opponentsOf(state, owner).includes(seat)) continue;
    if (source.duringYourTurn === true && state.turn.activeSeat !== owner) continue;
    total += source.amount;
  }
  return total;
}

/**
 * "This ability costs {2} less to activate if it targets two creatures you control" (Wayta, CR 601.2c, 601.2f, 602.2b): how much the ability's own `costReducedIfTargets` takes off
 * for these chosen targets: its `generic` when at least `count` (default 1) of them are objects the filter matches for `seat`, with the source as "this". 0 for an ability without one.
 */
function ownReductionFor(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  ability: ActivatedAbility,
  targets: readonly ObjectId[],
): number {
  const own = ability.costReducedIfTargets;
  if (own === undefined) return 0;
  const ctx = { controller: seat, source };
  const matching = new Set(targets.filter((id) => matchesTarget(state, id, own.filter, ctx)));
  return matching.size >= (own.count ?? 1) ? own.generic : 0;
}
