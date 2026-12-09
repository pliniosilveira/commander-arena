/**
 * What an activated ability costs as it is activated (CR 601.2f, 602.2b, D-135): the amounts of its `payLife` costs ("Pay life
 * equal to the number of colors in your commanders' color identity") worked out once, and the reduction of its generic mana
 * ("This ability costs {4} less to activate if an opponent controls four or more nonbasic lands") applied when its condition
 * holds. The result is the ability as it is put on the stack and paid, with numbers for amounts and no `costReducedIf`, so the
 * rest of the activation code (`breakDown`, `costRefusal`) reads a plain cost and the stack object shows what was paid. Used by
 * `activationRefusal` (a cost that can be paid is one the engine offers) and by `beginActivate`.
 */
import type { Cost } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { opponentsOf } from '../state/ops';
import type { ActivatedAbility, GameObject, GameState } from '../state/types';
import { amountOf } from './amounts';
import { reduceGeneric } from './cast-cost';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { abilityIncreaseSources, abilityReductionSources } from './derive-statics';
import { matchesFilter } from './select';

/** CR 601.2f: the generic mana of the first mana cost goes down by `by` (never below zero); later mana costs are untouched. */
export function reducedCosts(costs: readonly Cost[], by: number): readonly Cost[] {
  const at = costs.findIndex((c) => c.kind === 'mana');
  return costs.map((c, i) =>
    i === at && c.kind === 'mana' ? { ...c, symbols: reduceGeneric(c.symbols, by) } : c,
  );
}

/** CR 601.2f: generic mana is added to the first mana cost (merged into its generic number), or becomes a mana cost of its own when the ability has none. */
function increasedCosts(costs: readonly Cost[], by: number): readonly Cost[] {
  const at = costs.findIndex((c) => c.kind === 'mana');
  if (at < 0) return [...costs, { kind: 'mana', symbols: [String(by)] }];
  return costs.map((c, i) => {
    if (i !== at || c.kind !== 'mana') return c;
    const generic = c.symbols.findIndex((s) => /^\d+$/u.test(s));
    if (generic < 0) return { ...c, symbols: [String(by), ...c.symbols] };
    return {
      ...c,
      symbols: c.symbols.map((s, k) => (k === generic ? String(Number(s) + by) : s)),
    };
  });
}

/**
 * The ability with its costs as they stand for `seat` activating it from `source` now. The ability itself when nothing needs
 * working out (the usual case): the same object comes back.
 */
export function adjustedAbility(
  state: GameState,
  seat: SeatId,
  source: GameObject,
  ability: ActivatedAbility,
): ActivatedAbility {
  const worked = ability.cost.some((c) => c.kind === 'payLife' && typeof c.amount !== 'number');
  // CR 601.2f, 602.2b (Tithe Taker): a tax on every activated ability that is not a mana ability needs no target to be known.
  const taxed = untargetedIncreaseFor(state, seat);
  // D-461: the reduction of a permanent's static ability for the activated abilities of cards in a graveyard.
  const { by: staticsBy, floor } = objectsReductionFor(state, seat, source);
  // CR 702.142a (Dragonkin Berserker): the Boast abilities of the activator cost less.
  let byStatics = staticsBy + boastReductionFor(state, seat, ability);
  if (
    !worked &&
    ability.costReducedIf === undefined &&
    ability.costReducedBy === undefined &&
    byStatics === 0 &&
    taxed === 0
  ) {
    return ability;
  }
  const ctx = { controller: seat, source: source.id };
  let cost: readonly Cost[] = ability.cost.map((c) =>
    c.kind === 'payLife' && typeof c.amount !== 'number'
      ? { ...c, amount: Math.max(0, amountOf(state, c.amount, ctx, [])) }
      : c,
  );
  // CR 601.2f: the increases come before the reductions.
  if (taxed > 0) cost = increasedCosts(cost, taxed);
  const { costReducedIf, costReducedBy, ...rest } = ability;
  if (costReducedIf !== undefined && evaluateCondition(state, costReducedIf.condition, ctx)) {
    cost = reducedCosts(cost, costReducedIf.generic);
  }
  // D-139: "costs {1} less for each other artifact you control": the amount is read as the ability is activated (CR 601.2f).
  if (costReducedBy !== undefined) {
    const by = amountOf(state, costReducedBy.amount, ctx, []);
    if (by > 0) cost = reducedCosts(cost, by);
  }
  // Issue 345 (CR 601.2f): "This effect can't reduce the mana in that cost to less than one mana": the reduction of the static ability stops at the floor.
  if (byStatics > 0 && floor > 0)
    byStatics = Math.min(byStatics, Math.max(0, manaInCost(cost) - floor));
  if (byStatics > 0) cost = reducedCosts(cost, byStatics);
  return { ...rest, cost };
}

/**
 * "Activated abilities of creature cards in your graveyard cost {1} less to activate" (D-461, CR 601.2f, 118.7): how much the generic mana of an ability of `source`, a card
 * in a graveyard, goes down, from the permanents with an `abilityCostReduction` of `ofObjects` whose filter matches the card (the permanent that has the static ability is the
 * source and its controller is "you", so `controller: 'you'` is its controller's graveyard), or, with `zone: 'battlefield'`, "Activated abilities of Foods you control cost {1} less to
 * activate" (CR 602.2b). The reductions of several permanents add up. 0 for an object in any other zone.
 */
function objectsReductionFor(
  state: GameState,
  seat: SeatId,
  source: GameObject,
): { readonly by: number; readonly floor: number } {
  // The abilities of cards in a graveyard (D-461) and of permanents on the battlefield (Foods, CR 602.2b; with a floor, creatures, issue 345).
  if (source.zone !== 'graveyard' && source.zone !== 'battlefield') return { by: 0, floor: 0 };
  let by = 0;
  let floor = 0;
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
    const ctx = { controller: controllerOf(state, s.object), source: s.object.id };
    if (matchesFilter(state, source, s.objects, ctx)) {
      by += Math.max(0, amountOf(state, s.amount, ctx, []));
      floor = Math.max(floor, s.minTotal ?? 0);
    }
  }
  return { by, floor };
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

/** How much mana a cost has (CR 107.4): a generic number counts its value, any other symbol one, X nothing. */
function manaInCost(costs: readonly Cost[]): number {
  const mana = costs.find((c) => c.kind === 'mana');
  if (mana?.kind !== 'mana') return 0;
  return mana.symbols.reduce(
    (sum, s) => sum + (/^\d+$/u.test(s) ? Number(s) : s === 'X' ? 0 : 1),
    0,
  );
}

/**
 * "Equip abilities you activate that target enchanted creature cost {3} less to activate" (D-425, CR 601.2f, 602.2b): how much the generic mana of this ability
 * (an Equip ability, `equip: true`) goes down for `seat` activating it with these targets, from the permanents of `seat` with an `abilityCostReduction` whose
 * `targeting` filter matches one of the targets (with that permanent as "this", so `hostOfSource` is the one it is attached to). The reductions of several permanents add up.
 */
export function equipReductionFor(
  state: GameState,
  seat: SeatId,
  ability: ActivatedAbility,
  targets: readonly ObjectId[],
): number {
  if (targets.length === 0) return 0;
  let total = 0;
  for (const source of abilityReductionSources(state)) {
    if (controllerOf(state, source.object) !== seat) continue;
    const ctx = { controller: seat, source: source.object.id };
    // CR 602.2b (Professor Hojo): the first ability of the turn that targets a creature of the activator, on their own turn, whatever the ability is.
    if (source.firstTargetingYourCreature === true) {
      if (
        state.turn.activeSeat === seat &&
        !state.turnLog.activated.some((a) => a.targetedOwnCreature === seat) &&
        targets.some((id) => {
          const target = state.objects[id];
          return (
            target !== undefined &&
            matchesFilter(
              state,
              target,
              { zone: 'battlefield', types: ['creature'], controller: 'you' },
              ctx,
            )
          );
        })
      ) {
        total += amountOf(state, source.amount, ctx, []);
      }
      continue;
    }
    if (ability.equip !== true || source.targeting === undefined) continue;
    const aimed = targets.some((id) => {
      const target = state.objects[id];
      return (
        target !== undefined &&
        matchesFilter(state, target, { ...source.targeting, zone: 'battlefield' }, ctx)
      );
    });
    if (aimed) total += amountOf(state, source.amount, ctx, []);
  }
  return total;
}

/**
 * "Abilities your opponents activate that target a Merfolk you control cost {2} more to activate" (Kopala, Warden of Waves; CR 601.2f, 602.2b): how much generic mana is added to the cost
 * of this ability for `seat` activating it with these targets, from the permanents of an opponent of `seat` with an `abilityCostIncrease` whose `targeting` filter matches one of the
 * targets (with that permanent as the source and its controller as "you"). Each permanent adds its amount once, however many targets match; the increases of several permanents add up.
 */
export function increaseFor(state: GameState, seat: SeatId, targets: readonly ObjectId[]): number {
  if (targets.length === 0) return 0;
  let total = 0;
  for (const source of abilityIncreaseSources(state)) {
    if (source.targeting === undefined) continue;
    const owner = controllerOf(state, source.object);
    if (!opponentsOf(state, owner).includes(seat)) continue;
    const ctx = { controller: owner, source: source.object.id };
    const aimed = targets.some((id) => {
      const target = state.objects[id];
      return (
        target !== undefined &&
        matchesFilter(state, target, { ...source.targeting, zone: 'battlefield' }, ctx)
      );
    });
    if (aimed) total += source.amount;
  }
  return total;
}

/**
 * "During your turn, abilities your opponents activate cost {1} more to activate unless they're mana abilities" (Tithe Taker; CR 601.2f, 602.2b): how much generic mana is added to
 * every activated ability `seat` activates, from the permanents of an opponent of `seat` with an `abilityCostIncrease` that names no target (while it is that opponent's turn when
 * it says "during your turn"). Mana abilities are a kind of ability of their own and never come here. The taxes of several permanents add up.
 */
export function untargetedIncreaseFor(state: GameState, seat: SeatId): number {
  let total = 0;
  for (const source of abilityIncreaseSources(state)) {
    if (source.targeting !== undefined) continue;
    const owner = controllerOf(state, source.object);
    if (!opponentsOf(state, owner).includes(seat)) continue;
    if (source.duringYourTurn === true && state.turn.activeSeat !== owner) continue;
    total += source.amount;
  }
  return total;
}

/** Whether a static ability could add to the cost of an ability `seat` activates, for some choice of targets (`increaseFor`): the question "may this be activated at all?" and the offer of targets read it. */
export function mayIncreaseByTargets(state: GameState, seat: SeatId): boolean {
  return abilityIncreaseSources(state).some(
    (s) =>
      s.targeting !== undefined && opponentsOf(state, controllerOf(state, s.object)).includes(seat),
  );
}

/**
 * Whether a static ability could reduce the cost of this ability for some choice of targets (`equipReductionFor`): the Equip reduction of an Equip ability, the "first ability that targets a
 * creature you control" reduction of any ability of `seat` on their own turn. The question "may this be activated at all?" and the offer of targets read it (D-425).
 */
export function mayReduceByTargets(
  state: GameState,
  seat: SeatId,
  ability: ActivatedAbility,
): boolean {
  return abilityReductionSources(state).some(
    (s) =>
      controllerOf(state, s.object) === seat &&
      (s.firstTargetingYourCreature === true
        ? state.turn.activeSeat === seat &&
          !state.turnLog.activated.some((a) => a.targetedOwnCreature === seat)
        : s.targeting !== undefined && ability.equip === true),
  );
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
  const matching = new Set(
    targets.filter((id) => {
      const target = state.objects[id];
      return target !== undefined && matchesFilter(state, target, own.filter, ctx);
    }),
  );
  return matching.size >= (own.count ?? 1) ? own.generic : 0;
}

/**
 * The ability with the cost it has for these targets: the generic mana the opponents' static abilities add (`increaseFor`, CR 601.2f: increases first), then the reduction
 * (`equipReductionFor`, and the ability's own `costReducedIfTargets`, which it then no longer has); the same object when nothing applies.
 */
export function reducedForTargets(
  state: GameState,
  seat: SeatId,
  ability: ActivatedAbility,
  targets: readonly ObjectId[],
  source: ObjectId | null = null,
): ActivatedAbility {
  const more = increaseFor(state, seat, targets);
  const own = source === null ? 0 : ownReductionFor(state, seat, source, ability, targets);
  const by = equipReductionFor(state, seat, ability, targets) + own;
  if (more === 0 && by === 0) return ability;
  const { costReducedIfTargets: _applied, ...rest } = ability;
  const raised = more > 0 ? increasedCosts(ability.cost, more) : ability.cost;
  return { ...rest, cost: by > 0 ? reducedCosts(raised, by) : raised };
}
