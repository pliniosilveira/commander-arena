/**
 * "As long as it's blocking or blocked by a Goblin or Orc" (Sting, the Glinting Dagger; CR 506.4, 509.1g, 509.1h): whether the creature a `blockingOrBlockedBy` condition names is
 * in the combat in progress as a blocker of a creature the filter describes, or as an attacker that a creature the filter describes is blocking now. Read from `CombatState.blocks`
 * (the blockers that are still blocking: a creature that left the battlefield or was removed from combat is taken out of the lists, CR 506.4), the other creature as layers 1, 4 and 5
 * leave it (`typeViewOf`), so a static ability may read it while `derive` is working (CR 613.8). Nothing here imports `derive`.
 */
import type { Condition } from '../ast/types';
import type { ObjectId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { typeViewOf } from './derive-view';
import { matchesFilterWith } from './filter-match';

/**
 * "As long as enchanted creature is attacking alone" (Security Bypass; CR 506.5, 506.4): the creature the condition names is attacking in the combat in progress and no other creature is.
 * Read from `CombatState.attackers` (a creature that left the battlefield or was removed from combat is taken out of it, CR 506.4).
 */
export function attackingAloneHolds(
  state: GameState,
  condition: Extract<Condition, { kind: 'attackingAlone' }>,
  source: GameObject,
): boolean {
  const attackers = state.combat?.attackers ?? [];
  const subjectId = condition.of.kind === 'this' ? source.id : source.attachedTo;
  if (subjectId === null || state.objects[subjectId]?.zone !== 'battlefield') return false;
  const inCombat = attackers.filter((a) => state.objects[a.object]?.zone === 'battlefield');
  return inCombat.length === 1 && inCombat[0]?.object === subjectId;
}

/** CR 506.5: whether the permanent `id` is attacking and no other creature is, or blocking and no other creature is, in the combat in progress. */
export function isAloneInCombat(state: GameState, id: ObjectId): boolean {
  const combat = state.combat;
  if (combat === null || combat === undefined) return false;
  const present = (ids: readonly ObjectId[]): boolean => {
    const unique = [...new Set(ids.filter((i) => state.objects[i]?.zone === 'battlefield'))];
    return unique.length === 1 && unique[0] === id;
  };
  return (
    present(combat.attackers.map((a) => a.object)) || present(combat.blocks.map((b) => b.blocker))
  );
}

export function blockingOrBlockedByHolds(
  state: GameState,
  condition: Extract<Condition, { kind: 'blockingOrBlockedBy' }>,
  source: GameObject,
): boolean {
  const combat = state.combat;
  if (combat === null || combat === undefined) return false;
  const subjectId = condition.of.kind === 'this' ? source.id : source.attachedTo;
  if (subjectId === null) return false;
  const subject = state.objects[subjectId];
  if (subject === undefined || subject.zone !== 'battlefield') return false;
  const context = { controller: controllerOf(state, source), source: source.id };
  const filter = { ...condition.filter, zone: 'battlefield' as const };
  return combat.blocks.some((b) => {
    const otherId =
      b.blocker === subjectId ? b.attacker : b.attacker === subjectId ? b.blocker : null;
    if (otherId === null) return false;
    const other = state.objects[otherId];
    return (
      other !== undefined &&
      other.zone === 'battlefield' &&
      matchesFilterWith(state, other, () => typeViewOf(state, other), filter, context)
    );
  });
}

/**
 * "As long as another player controls enchanted creature" (Dog Umbra; CR 303.4e, 611.3a, 613.1b): the permanent `source` is attached to has a controller other than the controller of
 * `source`, each read with `controllerOf` (after layer 2, which a static ability with this condition does not change). False while `source` is attached to nothing.
 */
export function attachedControlledByAnother(state: GameState, source: GameObject): boolean {
  if (source.attachedTo === null) return false;
  const host = state.objects[source.attachedTo];
  return host !== undefined && controllerOf(state, host) !== controllerOf(state, source);
}

/** CR 508.1, 506.4 (Ace's Baseball Bat): the permanent the source is attached to is an attacking creature now. */
export function attachedIsAttacking(state: GameState, source: GameObject): boolean {
  const host = source.attachedTo;
  return (
    typeof host === 'string' &&
    state.objects[host]?.zone === 'battlefield' &&
    (state.combat?.attackers.some((a) => a.object === host) ?? false)
  );
}
