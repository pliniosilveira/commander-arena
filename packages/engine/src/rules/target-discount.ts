/**
 * Costs that depend on what the spell targets (CR 601.2c, 601.2f, D-424, D-149): the spell's own discount ("This spell costs {2} less to cast if it targets a Dinosaur you control",
 * Savage Stomp), a permanent's ("Spells you cast that target a creature cost {2} less to cast") and a permanent's tax ("Spells your opponents cast that target this creature cost {2}
 * more to cast"). The targets are chosen before the total cost is determined, and a spell whose cost cannot be paid cannot be cast (CR 601.2h), so what may be cast, the modes and the
 * targets are offered only as far as the cost with them can be paid.
 */
import type { Condition, ObjectFilter, TargetSpec } from '../ast/types';
import type { CardFace } from '../cards/definition';
import type { ObjectId, SeatId } from '../ids';
import type { TargetChoiceSpec } from '../state/decisions';
import type { ChosenTarget, GameObject, GameState } from '../state/types';
import { amountOf } from './amounts';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { costIncreaseSources } from './cost-increase';
import { costReductionSources } from './derive-statics';
import type { FilterContext } from './filter-match';
import { chosenModeSpecs, legalModeSets, modalOfSpellText, specModes } from './modes';
import { legalTargets, matchesFilter, type SelectContext } from './select';
import { staticConditionHolds } from './static-conditions';
import { FLASH_TAG } from './target-answer';
import { maxTargetCountX, openSlots } from './target-choice';
import type { CostChange, TargetAdjuster } from './target-classes';
import { targetSpecsOf } from './target-specs';
import { MAX_X } from './x-value';

/** Whether a filter of spells says what they target. */
function filterReadsTargets(filter: ObjectFilter): boolean {
  return (
    filter.targetsObject !== undefined ||
    filter.targetsPlayer !== undefined ||
    filter.targetsOnly !== undefined ||
    filter.targetsOnlyPermanentOrPlayer !== undefined ||
    (filter.anyOf?.some(filterReadsTargets) ?? false)
  );
}

/** Whether `node` (a condition) holds a `spellTargets` condition, at any depth. */
export function readsSpellTargets(node: unknown): boolean {
  if (typeof node !== 'object' || node === null) return false;
  if ('kind' in node && node.kind === 'spellTargets') return true;
  return Object.values(node).some(readsSpellTargets);
}

/**
 * CR 601.3b, 601.3d (D-408): a spell that may be cast now only because of its own "You may cast this spell as though it had flash if it targets a commander" needs a target that meets
 * `condition`. A target brings that as it brings a discount, so the modes, X and the targets are limited by both together.
 */
export function flashAdjuster(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  condition: Condition,
): TargetAdjuster {
  const ctx = { controller: seat, source: spell.id };
  return {
    read: (target) =>
      evaluateCondition(state, condition, { ...ctx, spellTargetsAssumed: [target] })
        ? { more: 0, less: 0, tag: FLASH_TAG }
        : null,
  };
}

/** Whether these targets let the spell be cast now (`flashAdjuster`); true when it needs no target for that. */
export function flashAllowed(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  condition: Condition | undefined,
  targets: readonly ChosenTarget[],
): boolean {
  if (condition === undefined) return true;
  const { read } = flashAdjuster(state, seat, spell, condition);
  return targets.some((t) => read(t) !== null);
}

/** The discounts and taxes that read what the spell targets, those of its own text and those of the permanents; none for nearly every spell. `castFrom` is the zone it is cast from. */
export function spellAdjusters(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  face: CardFace | null,
  excluded: ObjectId | undefined,
  castFrom: FilterContext['castFrom'],
): readonly TargetAdjuster[] {
  const base = excluded === undefined ? {} : { excluded };
  const own = (face?.abilities ?? []).flatMap((a, i): TargetAdjuster[] => {
    if (a.kind !== 'static' || a.static.kind !== 'costReduction') return [];
    const { condition } = a;
    if (condition === undefined || !readsSpellTargets(condition)) return [];
    const ctx = { controller: seat, source: spell.id, ...base };
    const change = { more: 0, less: amountOf(state, a.static.amount, ctx, []), tag: `own ${i}` };
    return [
      {
        read: (target) =>
          evaluateCondition(state, condition, { ...ctx, spellTargetsAssumed: [target] })
            ? change
            : null,
      },
    ];
  });
  /** A permanent's, read with the permanent as the source, as the total cost reads it (`rules/cast-cost.ts`). */
  const permanent = (
    object: GameObject,
    spells: ObjectFilter,
    change: (ctx: SelectContext) => CostChange,
  ): TargetAdjuster[] => {
    if (!filterReadsTargets(spells)) return [];
    const ctx: SelectContext = {
      controller: controllerOf(state, object),
      source: object.id,
      ...base,
      ...(castFrom === undefined ? {} : { castFrom }),
    };
    const brings = change(ctx);
    return [
      {
        read: (target) =>
          matchesFilter(
            state,
            spell,
            { ...spells, zone: 'stack' },
            { ...ctx, spellTargetsAssumed: [target] },
          )
            ? brings
            : null,
      },
    ];
  };
  const discounts = costReductionSources(state).flatMap((s) =>
    // A `payLifeColorReduction` reduces only the spells it was paid for, which no target decides (`rules/cast-life-reduction.ts`).
    s.life !== undefined ||
    (s.condition !== undefined && !staticConditionHolds(state, s.condition, s.object))
      ? []
      : permanent(s.object, s.spells, (ctx) => {
          const tag = [...(s.colors ?? []), s.forAlternative ?? ''].join('');
          return {
            more: 0,
            less: s.colors === undefined ? amountOf(state, s.amount, ctx, []) : 0,
            ...(tag === '' ? {} : { tag }),
          };
        }),
  );
  const taxes = costIncreaseSources(state).flatMap((s) =>
    (s.duringYourTurn === true && state.turn.activeSeat !== controllerOf(state, s.object)) ||
    (s.exceptOnCastersTurn === true && state.turn.activeSeat === seat)
      ? []
      : permanent(s.object, s.spells, () =>
          // Terror of the Peaks (CR 119.4): a tax of life changes no mana; its tag keeps it apart, and whether it can be paid is asked of the whole cost.
          s.life === true
            ? { more: 0, less: 0, tag: `life ${s.amount}` }
            : { more: s.amount, less: 0 },
        ),
  );
  return [...own, ...discounts, ...taxes];
}

/** Whether the cost of the spell with this face may depend on what it targets. */
export function costReadsTargets(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  face: CardFace | null,
): boolean {
  return spellAdjusters(state, seat, spell, face, undefined, undefined).length > 0;
}

/** What the caster has announced, or may still announce, of a spell whose targets are not chosen yet. */
export interface AnnouncedCast {
  readonly alternative: string | undefined;
  readonly kicked: boolean;
  readonly excluded?: ObjectId;
  readonly x?: number;
  /** The modes chosen; left out or empty while they are not. */
  readonly modeSet?: readonly number[];
}

/** The slots of the spell for each choice still open to the caster: Gift promised or not, and the modes. The modes of each choice come with it. */
export function castSlots(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  face: CardFace | null,
  announced: AnnouncedCast,
): readonly {
  readonly modes: readonly number[] | null;
  readonly slots: readonly TargetChoiceSpec[];
}[] {
  const { alternative } = announced;
  const ctx = { controller: seat, source: announced.excluded ?? spell.id };
  const modal = alternative === 'overload' ? null : modalOfSpellText(face?.spell);
  const onStack = spell.stack?.chosenModes ?? [];
  const modeSets: readonly (readonly number[] | null)[] =
    modal === null || onStack.length > 0
      ? [null]
      : (announced.modeSet?.length ?? 0) > 0
        ? [announced.modeSet ?? []]
        : legalModeSets(state, modal, ctx);
  const gifts =
    spell.stack == null && (face?.spell?.targets ?? []).some((s) => s.ifGiftPromised !== undefined)
      ? [false, true]
      : [spell.stack?.giftTo !== undefined];
  return gifts.flatMap((gift) => {
    const printed = targetSpecsOf(
      state,
      spell,
      alternative === 'overload',
      announced.kicked,
      gift,
      alternative === 'bestow',
      alternative === 'mutate',
      alternative === 'awaken',
    );
    return modeSets.map((modes) => {
      const chosen =
        modal === null || modes === null ? [] : chosenModeSpecs(modal, modes).map((e) => e.spec);
      return {
        modes,
        slots: openSlots(
          state,
          [...printed, ...chosen],
          ctx,
          announced.x ?? 0,
          modal === null || modes === null ? undefined : specModes(modal, modes),
        ),
      };
    });
  });
}

/**
 * The values of X a spell or ability with "X target creatures" can be paid for, from `least`, when its cost reads the targets (CR 601.2b, 601.2c, 601.2f), smallest first; null when the
 * usual search for the largest X will do. They are looked at one by one: with X = 0 there is no target to give the discount, so a larger X can be payable where a smaller one is not.
 * Past the number of legal targets another X only adds to the cost, so the first that cannot be paid there ends it.
 */
export function payableXs(
  state: GameState,
  specs: readonly TargetSpec[],
  ctx: { readonly controller: SeatId; readonly source: ObjectId },
  readsTargets: boolean,
  least: number,
  canPay: (x: number) => boolean,
): IterableIterator<number> | null {
  const counted = specs.filter((s) => s.countX === true);
  if (!readsTargets || counted.length === 0) return null;
  const targets = Math.max(...counted.map((s) => legalTargets(state, s, ctx).length));
  const most = Math.min(maxTargetCountX(state, specs, ctx), MAX_X);
  return (function* () {
    for (let x = least; x <= most; x += 1) {
      if (canPay(x)) yield x;
      else if (x >= targets) return;
    }
  })();
}
