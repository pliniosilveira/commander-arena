/**
 * Choosing targets (CR 601.2c, 602.2b, 603.3d): what a spell, an activated ability and a triggered
 * ability all ask, and how the answer is checked. The three paths differ in what comes next (the
 * cost, or the stack), not in the choice, so the decision and its check live here.
 */
import type { ObjectFilter, TargetSpec } from '../ast/types';
import type { ObjectId } from '../ids';
import type { ChosenTarget } from '../state/chosen';
import type { TargetChoiceSpec, TargetsDecision } from '../state/decisions';
import { getObject, getSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { amountOf } from './amounts';
import { controllerOf } from './control';
import { timesKickedOf } from './kicks';
import type { SlotMode } from './modes';
import {
  legalTargets,
  manaValueLimitOf,
  matchesFilter,
  type SelectContext,
  sameTarget,
  targetBounds,
} from './select';
import { objectOrLki } from './source-info';
import { costOfTargets } from './target-classes';

/**
 * What the caster divides among the targets of this slot, read now, as the spell is cast (CR 601.2d, D-145), or null when the slot divides
 * nothing. A negative amount is nothing to divide (CR 107.1b).
 */
export function divideTotal(state: GameState, spec: TargetSpec, ctx: SelectContext): number | null {
  if (spec.divide === undefined) return null;
  // CR 702.35a, 601.2d (Avacyn's Judgment): "If this spell's madness cost was paid, it deals X damage divided ... instead": the spell carries the alternative cost it was cast for.
  const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
  const total =
    spec.divide.ifCastFor !== undefined && source?.stack?.alt === spec.divide.ifCastFor.alternative
      ? spec.divide.ifCastFor.total
      : spec.divide.total;
  return Math.max(0, amountOf(state, total, ctx, []));
}

/**
 * D-408 (CR 601.3b, 601.3d): the legal targets of a slot that the spell's conditional flash lets through: objects `only` matches ("it targets a commander").
 * `only` null leaves the legal targets as they are.
 */
function matchingOnly(
  state: GameState,
  legal: ChosenTarget[],
  only: ObjectFilter | null,
  ctx: SelectContext,
): ChosenTarget[] {
  if (only === null) return legal;
  return legal.filter((t) => {
    if (t.kind !== 'object') return false;
    const obj = objectOrLki(state, t.id);
    return obj !== null && matchesFilter(state, obj, only, ctx);
  });
}

/**
 * D-408 (CR 601.3b, 601.3d): the index of the slot the targets of a spell cast with its own conditional flash ("if it targets a commander") are
 * restricted in: the first slot that must have a target. A spell with no such slot cannot meet the condition, so -1. Restricting that one slot never
 * offers a choice the condition rejects (a spell whose second slot could meet it instead is offered fewer choices than the rule allows, `docs/ROADMAP.md`).
 */
export function flashSlotOf(specs: readonly TargetSpec[]): number {
  return specs.findIndex((spec) => targetBounds(spec).min >= 1);
}

/** The legal targets of the slot as the spell is cast, narrowed by its conditional flash when `only` is given (D-408). */
export function slotLegalTargets(
  state: GameState,
  spec: TargetSpec,
  ctx: SelectContext,
  only: ObjectFilter | null = null,
): ChosenTarget[] {
  return matchingOnly(state, legalTargets(state, spec, ctx), only, ctx);
}

/**
 * Whether the slot can be filled as the spell is cast: enough legal targets for its minimum and, when it divides something, a total with at
 * least 1 for each of them (CR 601.2c, 601.2d).
 */
export function slotCanBeFilled(
  state: GameState,
  spec: TargetSpec,
  ctx: SelectContext,
  /** D-408: the targets must be objects this filter matches (the slot of a spell cast with its own conditional flash). */
  only: ObjectFilter | null = null,
): boolean {
  const { min } = targetBounds(spec);
  const legal = slotLegalTargets(state, spec, ctx, only);
  if (legal.length < min) return false;
  // CR 115.1, 601.2c (Run Away Together): "two target creatures controlled by different players" needs targets of that many different controllers, not just that many targets.
  if (spec.differentControllers === true && spec.everyController !== true && min > 0) {
    const controllers = new Set(
      legal.map((t) =>
        t.kind === 'object' ? controllerOf(state, getObject(state, t.id)) : t.seat,
      ),
    );
    if (controllers.size < min) return false;
  }
  const total = divideTotal(state, spec, ctx);
  return total === null || total >= min;
}

/**
 * CR 601.2c, 115.1 (Breaking of the Fellowship): whether the slots that must have one controller (`sameControllerAs`) can all be filled together: some target of the slot it names and
 * some target of its own, not the same object when the slot says "another" (`differentFrom`), are controlled by one player. True when no slot says it.
 */
export function sameControllerFillable(
  state: GameState,
  specs: readonly TargetSpec[],
  ctx: SelectContext,
): boolean {
  return specs.every((spec) => {
    if (spec.sameControllerAs === undefined) return true;
    const named = specs.find((s) => s.id === spec.sameControllerAs);
    if (named === undefined) return false;
    const controls = (t: ChosenTarget): number | undefined =>
      t.kind === 'object' ? controllerOf(state, getObject(state, t.id)) : undefined;
    const ours = legalTargets(state, spec, ctx);
    return legalTargets(state, named, ctx).some((a) =>
      ours.some(
        (b) =>
          controls(a) !== undefined &&
          controls(a) === controls(b) &&
          !(
            spec.differentFrom === named.id &&
            a.kind === 'object' &&
            b.kind === 'object' &&
            a.id === b.id
          ),
      ),
    );
  });
}

/**
 * D-386 (CR 601.2b, 601.2c): the most X a spell with an "X target ..." slot can announce: every such slot needs X legal targets, and the targets are chosen
 * after X is announced, from the state the spell is cast in (what the cost discards or pays is not there to be a target yet). Unlimited when it has none.
 */
export function maxTargetCountX(
  state: GameState,
  specs: readonly TargetSpec[],
  ctx: SelectContext,
): number {
  let most = Number.MAX_SAFE_INTEGER;
  for (const spec of specs) {
    if (spec.countX === true && spec.min !== 0) {
      const legal = legalTargets(state, spec, ctx);
      // CR 601.2b-c, 115.1 (Suffer the Past: "X target cards from target player's graveyard"): all the cards come from the graveyard of the one player the spell
      // targets, so the most X is the most cards one graveyard holds, not the cards of every graveyard together.
      if (spec.ownedByTarget === undefined) {
        most = Math.min(most, legal.length);
      } else {
        const perOwner = new Map<number, number>();
        for (const t of legal) {
          if (t.kind === 'object' && t.group !== undefined) {
            perOwner.set(t.group, (perOwner.get(t.group) ?? 0) + 1);
          }
        }
        most = Math.min(most, Math.max(0, ...perOwner.values()));
      }
    }
  }
  return most;
}

/**
 * CR 702.33c, 601.2b, 601.2c (Comet Storm: "choose another target for each time this spell was kicked"): the most times the Multikicker cost can be paid, since the kicks are announced
 * before the targets and each needs one more different target than the legal targets of its slot hold (CR 115.3). Unlimited when no slot counts the kicks.
 */
export function maxKicksForTargets(
  state: GameState,
  specs: readonly TargetSpec[],
  ctx: SelectContext,
): number {
  let most = Number.MAX_SAFE_INTEGER;
  for (const spec of specs) {
    if (spec.countKicks === true) {
      most = Math.min(most, Math.max(0, legalTargets(state, spec, ctx).length - 1));
    }
  }
  return most;
}

/**
 * What a slot may offer, or null for "all of its legal targets": the objects (by id) after which the cost can be paid and whether a player may be chosen (a player is neither reduced
 * nor taxed by what a spell targets, so the cost with a player as the target is the cost with none, D-149).
 */
export type PayableOnly = {
  readonly objects: readonly ObjectId[];
  readonly players: boolean;
} | null;

/**
 * The slots of a `targets` decision for these specs: bounds and every legal target (CR 115, 601.2c).
 * `modeOf` (D-114, D-344) says which mode of a modal spell or ability each slot belongs to, and which instance of it.
 */
export function targetChoiceSpecs(
  state: GameState,
  specs: readonly TargetSpec[],
  ctx: SelectContext,
  modeOf?: ReadonlyMap<string, SlotMode>,
  /** D-386: the X announced for the spell, the number of targets of a `countX` slot (CR 601.2b). */
  x = 0,
  /** D-408: the spell is cast with its own conditional flash ("if it targets a commander"): its first mandatory slot offers only the objects this filter matches. */
  only: ObjectFilter | null = null,
  /** D-424, D-425: the first mandatory slot offers only these objects: the targets after which the cost can be paid (`rules/target-payable.ts`). Null leaves it alone. */
  payable: PayableOnly = null,
  /** D-641: Strive: the slot of any number of targets offers at most this many (the targets after which the cost can be paid). Null leaves it alone. */
  cap: number | null = null,
): TargetChoiceSpec[] {
  const restricted = only === null && payable === null ? -1 : flashSlotOf(specs);
  // CR 115.1, 109.4: the slots that must have one controller (`sameControllerAs`) and the slots they name say who controls each legal target (its `group`).
  const sameControllerSlots = new Set(
    specs.flatMap((s) => (s.sameControllerAs === undefined ? [] : [s.id, s.sameControllerAs])),
  );
  return specs.map((spec, index) => {
    const slotMode = modeOf?.get(spec.id);
    const bounds = targetBounds(spec);
    const total = divideTotal(state, spec, ctx);
    // D-149: one target for each opponent still in the game, at most.
    // Hylda group 3: "with different controllers": one target for each player still in the game, at most.
    // CR 122.1, 115.1 (Geth's Summons): "for each opponent who has three or more poison counters as you cast this spell": only those opponents have a target.
    const poisonedOnly = spec.opponentsWithPoisonAtLeast;
    const opponents =
      spec.onePerOpponent === true
        ? state.seats.filter(
            (s) =>
              s.id !== ctx.controller &&
              !s.hasLost &&
              (poisonedOnly === undefined || s.poison >= poisonedOnly),
          ).length
        : spec.differentControllers === true
          ? state.seats.filter((s) => !s.hasLost).length
          : Number.MAX_SAFE_INTEGER;
    const flashLegal = matchingOnly(
      state,
      legalTargets(state, spec, ctx).filter(
        (t) =>
          poisonedOnly === undefined ||
          t.kind !== 'object' ||
          (t.group !== undefined && getSeat(state, t.group).poison >= poisonedOnly),
      ),
      index === restricted ? only : null,
      ctx,
    );
    const payableLegal =
      index === restricted && payable !== null
        ? flashLegal.filter((t) =>
            t.kind === 'object' ? payable.objects.includes(t.id) : payable.players,
          )
        : flashLegal;
    const legal = sameControllerSlots.has(spec.id)
      ? payableLegal.map((t) =>
          t.kind === 'object' && t.group === undefined
            ? { ...t, group: controllerOf(state, getObject(state, t.id)) }
            : t,
        )
      : payableLegal;
    // CR 702.33c, 601.2c (Comet Storm): one target and one more for each time the spell was kicked (the announcement offered no kicks beyond the legal targets, `maxKicksForTargets`).
    if (spec.countKicks === true) {
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      const n = Math.min(1 + timesKickedOf(source), legal.length);
      return {
        specId: spec.id,
        min: n,
        max: n,
        target: spec,
        legal,
        ...(slotMode === undefined ? {} : { mode: slotMode.mode }),
      };
    }
    // D-386: "X target creature cards": exactly X (the announcement offered no X larger than the legal targets, `maxTargetCountX`).
    if (spec.countX === true) {
      const n = Math.min(x, legal.length);
      return {
        specId: spec.id,
        min: spec.min === 0 ? 0 : n,
        max: n,
        // CR 115.1: "X target cards from target player's graveyard": the cards are checked against the player the other slot names.
        ...(spec.ownedByTarget === undefined ? {} : { ownedBy: spec.ownedByTarget }),
        target: spec,
        legal,
        ...(slotMode === undefined ? {} : { mode: slotMode.mode }),
      };
    }
    return {
      specId: spec.id,
      // CR 115.1, 601.2c (Guff Rewrites History): "for each player, choose target ... that player controls": one target for each player who controls a legal one.
      min:
        spec.everyController === true
          ? new Set(legal.map((l) => (l.kind === 'object' ? l.group : undefined))).size
          : Math.min(bounds.min, opponents),
      // D-234: "any number of target ...": every legal target at most.
      max: Math.min(
        total === null ? bounds.max : Math.min(bounds.max, total),
        opponents,
        spec.anyNumber === true
          ? Math.min(legal.length, cap ?? Number.MAX_SAFE_INTEGER)
          : Number.MAX_SAFE_INTEGER,
      ),
      ...(total === null ? {} : { divide: total }),
      ...(total !== null && spec.divide?.upTo === true ? { divideUpTo: true as const } : {}),
      ...(spec.onePerOpponent === true || spec.differentControllers === true
        ? { onePerGroup: true as const }
        : {}),
      ...(spec.differentControllers === true ? { eachController: true as const } : {}),
      ...(spec.singleGraveyard === true ? { sameGroup: true as const } : {}),
      ...(spec.differentFrom === undefined ? {} : { differentFrom: spec.differentFrom }),
      ...(spec.sameControllerAs === undefined ? {} : { sameControllerAs: spec.sameControllerAs }),
      ...(spec.totalPowerAtMost === undefined ? {} : { totalPowerAtMost: spec.totalPowerAtMost }),
      ...(spec.totalManaValueAtMost === undefined
        ? {}
        : { totalManaValueAtMost: manaValueLimitOf(state, spec.totalManaValueAtMost, ctx) }),
      ...(spec.equalToughness === true ? { equalToughness: true as const } : {}),
      ...(spec.ownedByTarget === undefined ? {} : { ownedBy: spec.ownedByTarget }),
      ...(slotMode?.differentFrom === undefined && spec.alsoDifferentFrom === undefined
        ? {}
        : {
            differentFromAll: [
              ...(spec.alsoDifferentFrom ?? []),
              ...(slotMode?.differentFrom ?? []),
            ],
          }),
      target: spec,
      legal,
      ...(slotMode === undefined ? {} : { mode: slotMode.mode }),
      // D-344: the slot of a later instance of a mode chosen more than once says which instance (the first says nothing).
      ...(slotMode === undefined || slotMode.instance === 0 ? {} : { instance: slotMode.instance }),
    };
  });
}

/** The same object or player, whatever the slot each was chosen for. */
function sameTargetOf(a: ChosenTarget, b: ChosenTarget): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind === 'object' ? a.id === (b as typeof a).id : a.seat === (b as typeof a).seat;
}

/**
 * CR 608.2b, 109.4 (Decoy Gambit): a target of a slot that takes one target for each opponent (`onePerGroup` without `eachController`) remembers whose it was as it was chosen (its `group`,
 * the player who controlled it), so that on resolution a target that has since changed controller is seen to be no longer "a creature that player controls" (`stillLegalTargets`).
 * The other targets are left as they are.
 */
export function withOpponentGroups(
  pending: Pick<TargetsDecision, 'specs'>,
  chosen: readonly ChosenTarget[],
): ChosenTarget[] {
  return chosen.map((t) => {
    if (t.kind !== 'object' || t.group !== undefined) return t;
    const spec = pending.specs.find((s) => s.specId === t.specId);
    if (spec?.onePerGroup !== true || spec.eachController === true) return t;
    const found = spec.legal.find((l) => sameTarget(l, t));
    return found?.kind === 'object' && found.group !== undefined ? { ...t, group: found.group } : t;
  });
}

/** CR 601.2h: whether the spell can be paid for with these targets (`TargetsDecision.affordable`); true for every decision that does not ask it. */
export function targetsAffordable(
  pending: Pick<TargetsDecision, 'affordable'>,
  chosen: readonly ChosenTarget[],
): boolean {
  const { affordable } = pending;
  return (
    affordable === undefined ||
    affordable.totals.includes(costOfTargets(affordable.changes, chosen))
  );
}

/**
 * Why `chosen` does not answer the decision, or null when it does: each slot gets between its
 * bounds of legal targets, never the same target twice in one slot (CR 601.2c), no target for a
 * slot the decision does not have, and targets the spell can be paid for with (CR 601.2h).
 */
export function targetAnswerError(
  pending: Pick<TargetsDecision, 'specs' | 'affordable'>,
  chosen: readonly ChosenTarget[],
): string | null {
  if (!targetsAffordable(pending, chosen)) return 'You cannot pay for the spell with those targets';
  for (const spec of pending.specs) {
    const picks = chosen.filter((t) => t.specId === spec.specId);
    if (picks.length < spec.min || picks.length > spec.max) {
      return `Choose ${spec.min} to ${spec.max} targets for ${spec.specId}`;
    }
    for (const [i, t] of picks.entries()) {
      if (!spec.legal.some((l) => sameTarget(l, t))) return 'That is not a legal target';
      if (picks.slice(0, i).some((p) => sameTarget(p, t))) return 'Targets must be different';
    }
    // CR 115.3 (D-151): "other targets": none is a target chosen for the slot this one differs from.
    if (spec.differentFrom !== undefined) {
      const others = chosen.filter((t) => t.specId === spec.differentFrom);
      if (picks.some((t) => others.some((o) => sameTargetOf(o, t)))) {
        return 'Those targets must be different from the other target';
      }
    }
    // CR 115.1, 109.4 (Breaking of the Fellowship): "another target creature that player controls": every target of the slot has the controller of the target of the slot named.
    if (spec.sameControllerAs !== undefined && picks.length > 0) {
      const named = pending.specs.find((s) => s.specId === spec.sameControllerAs);
      const first = chosen.find((t) => t.specId === spec.sameControllerAs);
      const groupOfPick = (s: Pick<TargetChoiceSpec, 'legal'> | undefined, t: ChosenTarget) => {
        const found = s?.legal.find((l) => sameTarget(l, t));
        return found?.kind === 'object' ? found.group : undefined;
      };
      const wanted = first === undefined ? undefined : groupOfPick(named, first);
      if (wanted === undefined || picks.some((t) => groupOfPick(spec, t) !== wanted)) {
        return 'Choose targets controlled by the same player';
      }
    }
    // CR 115.1: "target cards from their graveyard": each card is in the graveyard of the player chosen for the slot `ownedBy` names.
    if (spec.ownedBy !== undefined && picks.length > 0) {
      const named = chosen.find((t) => t.specId === spec.ownedBy);
      const owners = picks.map((t) => spec.legal.find((l) => sameTarget(l, t)));
      if (
        named?.kind !== 'player' ||
        owners.some((l) => l?.kind !== 'object' || l.group !== named.seat)
      ) {
        return 'Choose cards from the graveyard of the targeted player';
      }
    }
    // CR 700.2d: "each mode must target a different player": none is a target chosen for a slot of another chosen mode.
    if (spec.differentFromAll !== undefined) {
      const others = chosen.filter((t) => spec.differentFromAll?.includes(t.specId));
      if (picks.some((t) => others.some((o) => sameTargetOf(o, t)))) {
        return 'Each mode must have different targets';
      }
    }
    // CR 115.1, 404.1 (Waste Management): "from a single graveyard": every card is in the graveyard of one player (the group of the legal list).
    if (spec.sameGroup === true) {
      const owners = picks.map((t) => {
        const found = spec.legal.find((l) => sameTarget(l, t));
        return found?.kind === 'object' ? found.group : undefined;
      });
      if (owners.some((g) => g === undefined || g !== owners[0])) {
        return 'Choose cards from a single graveyard';
      }
    }
    // D-149: at most one target for each opponent: two targets of one player's are refused (the group is read from the legal list).
    if (spec.onePerGroup === true) {
      const groups = picks.map((t) => spec.legal.find((l) => sameTarget(l, t)));
      const owners = groups.map((l) => (l?.kind === 'object' ? l.group : undefined));
      if (owners.some((g, i) => g !== undefined && owners.indexOf(g) !== i)) {
        return 'Choose at most one target for each opponent';
      }
    }
    // CR 115.1, 208.1 (Reunion of the House): "with total power 10 or less": the powers of the targets chosen for the slot add up to no more than the limit.
    if (spec.totalPowerAtMost !== undefined) {
      const total = picks.reduce((sum, t) => {
        const found = spec.legal.find((l) => sameTarget(l, t));
        return sum + (found?.kind === 'object' ? (found.power ?? 0) : 0);
      }, 0);
      if (total > spec.totalPowerAtMost) {
        return `The targets must have total power ${spec.totalPowerAtMost} or less`;
      }
    }
    // CR 115.1, 202.3 (Rampaging Yao Guai): "with total mana value X or less": the mana values of the targets chosen for the slot add up to no more than the limit.
    if (spec.totalManaValueAtMost !== undefined) {
      const total = picks.reduce((sum, t) => {
        const found = spec.legal.find((l) => sameTarget(l, t));
        return sum + (found?.kind === 'object' ? (found.manaValue ?? 0) : 0);
      }, 0);
      if (total > spec.totalManaValueAtMost) {
        return `The targets must have total mana value ${spec.totalManaValueAtMost} or less`;
      }
    }
    // CR 115.1, 601.2c (V.A.T.S.): "with equal toughness": the targets chosen for the slot all have the same toughness.
    if (spec.equalToughness === true) {
      const toughnesses = picks.map((t) => {
        const found = spec.legal.find((l) => sameTarget(l, t));
        return found?.kind === 'object' ? found.toughness : undefined;
      });
      if (toughnesses.some((n) => n !== toughnesses[0])) {
        return 'The targets must all have the same toughness';
      }
    }
    // CR 601.2d: the division is announced with the targets, each of them gets at least 1 and all of it is given out.
    const shares = picks.map((t) => t.share);
    if (spec.divide === undefined) {
      if (shares.some((s) => s !== undefined)) return 'Nothing is divided among those targets';
    } else if (picks.length > 0) {
      if (shares.some((s) => s === undefined || !Number.isSafeInteger(s) || s < 1)) {
        return 'Each target gets at least 1 of what is divided';
      }
      const given = shares.reduce((n: number, s) => n + (s ?? 0), 0);
      // CR 601.2d: "up to that many" may give out fewer; otherwise all of it is given out.
      if (spec.divideUpTo === true ? given > spec.divide : given !== spec.divide) {
        return spec.divideUpTo === true
          ? `Divide at most ${spec.divide} among the targets`
          : `Divide exactly ${spec.divide} among the targets`;
      }
    }
  }
  if (chosen.some((t) => !pending.specs.some((s) => s.specId === t.specId))) {
    return 'Unknown target slot';
  }
  return null;
}
