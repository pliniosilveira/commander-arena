/**
 * The permanents a copy of a spell could be aimed at (CR 707.10e, 115.3), apart from `rules/copy-spell.ts` so that a condition ("if another opponent controls a nonland permanent that spell
 * could target", Exterminator Magmarch) can read them without importing the code that makes the copies.
 */
import type { Condition, ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { ChosenTarget } from '../state/chosen';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { legalTargets, matchesFilter, type SelectContext, sameTarget } from './select';
import { targetSpecsOf } from './target-specs';

/** What `copyCandidates` reads: who copies, whom the effect belongs to and what names the permanents. */
export interface CopyCandidateQuery {
  /** The player the copies belong to (they aim them: hexproof, shroud and protection are read for them). */
  readonly copier: SeatId;
  /** The controller of the effect and its source: "you control" and "other" in `forEach` are read for them. */
  readonly controller: SeatId;
  readonly source: ObjectId;
  readonly triggerPlayer?: SeatId;
  readonly forEach?: ObjectFilter;
  readonly among?: readonly ObjectId[];
  /**
   * "another opponent controls" (Exterminator Magmarch): leave out the permanents controlled by the controller of an object the spell targets, so that the one who is already the target
   * of the spell gets no copy.
   */
  readonly exceptTargetController?: true;
}

/**
 * CR 707.10e, 115.3: the permanents a copy of the spell could be aimed at, in the order of the battlefield. `forEach` names them (read for the controller of the effect, with the
 * source of the ability as the source), or `among` lists them; each must be a legal target for every instance of the word "target" the spell's targets stand for, read for the
 * player the copies belong to with the spell as the source (hexproof, shroud, protection and the wording of the slot count). One that is not gets no copy (CR 707.10e).
 */
export function copyCandidates(
  state: GameState,
  query: CopyCandidateQuery,
  original: GameObject,
): ObjectId[] {
  const copier = query.copier;
  const chosen = original.stack?.chosenTargets ?? [];
  const used = new Set(chosen.map((t) => t.specId));
  const specs = targetSpecsOf(state, original).filter((spec) => used.has(spec.id));
  const aiming: SelectContext = {
    controller: copier,
    source: original.id,
    stackObject: original.id,
  };
  const legal = specs.map((spec) => legalTargets(state, spec, aiming));
  const finding: SelectContext = {
    controller: query.controller,
    source: query.source,
    ...(query.triggerPlayer === undefined ? {} : { triggerPlayer: query.triggerPlayer }),
  };
  // Exterminator Magmarch: the players who control an object the spell already targets.
  const targeted = new Set<SeatId>();
  if (query.exceptTargetController === true) {
    for (const t of chosen) {
      const obj = t.kind === 'object' ? state.objects[t.id] : undefined;
      if (obj !== undefined) targeted.add(controllerOf(state, obj));
    }
  }
  const isLegalForEach = (id: ObjectId): boolean =>
    legal.every((list) => list.some((t) => t.kind === 'object' && t.id === id));
  const forEach = query.forEach;
  // CR 707.10e (Frontline Heroism): the copy targets the one object the effect names, the first that is a legal target for each instance of "target"; none, and no copy.
  return forEach === undefined
    ? (query.among ?? [])
        .filter((id) => state.objects[id]?.zone === 'battlefield' && isLegalForEach(id))
        .slice(0, 1)
    : state.battlefield.filter((id) => {
        const obj = state.objects[id];
        return (
          obj !== undefined &&
          matchesFilter(state, obj, forEach, finding) &&
          !targeted.has(controllerOf(state, obj)) &&
          isLegalForEach(id)
        );
      });
}

/**
 * CR 707.10e, 115.3 (Radiant Performer): the permanents on the battlefield and the players, other than the one the spell or ability targets now, that are a legal target for every instance
 * of the word "target" the targets stand for, read for the player the copies belong to with the spell or ability as the source. In the order the first slot lists them. The targets the
 * spell or ability has are compared as the same permanent or player whatever the slot they were chosen for. Empty when it has no target.
 */
export function copyTargetCandidates(
  state: GameState,
  copier: SeatId,
  original: GameObject,
): ChosenTarget[] {
  const chosen = original.stack?.chosenTargets ?? [];
  const used = new Set(chosen.map((t) => t.specId));
  const specs = targetSpecsOf(state, original).filter((spec) => used.has(spec.id));
  const aiming: SelectContext = {
    controller: copier,
    source: original.id,
    stackObject: original.id,
  };
  const legal = specs.map((spec) => legalTargets(state, spec, aiming));
  const [first, ...rest] = legal;
  if (first === undefined) return [];
  const same = (a: ChosenTarget, b: ChosenTarget): boolean =>
    sameTarget(a, { ...b, specId: a.specId });
  return first.filter(
    (t) =>
      (t.kind === 'player' || state.objects[t.id]?.zone === 'battlefield') &&
      !chosen.some((c) => same(t, c)) &&
      rest.every((list) => list.some((o) => same(t, o))),
  );
}

/**
 * CR 603.4, 707.10e (Exterminator Magmarch): the check the `spellCouldTarget` condition reads (`ConditionContext.spellCouldTarget`): the spell the trigger is about (`triggerSubject`) is
 * still on the stack, and a permanent the filter names is a legal target for it, for each instance of the word "target", read for the controller of the ability.
 */
export function spellCouldTargetCheck(
  state: GameState,
  controller: SeatId,
  source: ObjectId,
  triggerSubject: ObjectId | undefined,
): (condition: Extract<Condition, { kind: 'spellCouldTarget' }>) => boolean {
  return (condition) => {
    const spell = triggerSubject === undefined ? undefined : state.objects[triggerSubject];
    if (spell === undefined || spell.zone !== 'stack' || spell.stack === null) return false;
    return (
      copyCandidates(
        state,
        {
          copier: controller,
          controller,
          source,
          forEach: condition.filter,
          ...(condition.exceptTargetController === true
            ? { exceptTargetController: true as const }
            : {}),
        },
        spell,
      ).length > 0
    );
  };
}
