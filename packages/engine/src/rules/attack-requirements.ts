/**
 * The requirements of attacking (CR 508.1d): "attacks each combat if able" and the requirements that name what to attack ("attacks that opponent this turn if able",
 * Encore; "attacks a player other than you if able", goad; "attack this planeswalker if able", Gideon Jura). A declaration is legal only when it obeys as many
 * requirements as any declaration could without disobeying a restriction (the attack limits of CR 508.1c among them), and a player is never required to pay a cost to
 * attack (CR 508.1d), so the most that could be obeyed is counted among the attacks that cost nothing.
 *
 * - Each requirement is counted once: a creature goaded by two players has two "attacks each combat" requirements and two "a player other than ..." (CR 701.15c).
 *   A creature goaded by a static ability ("Enchanted creature is goaded") has the restriction `attacksEachCombat` from it (`derive-statics.ts`); that restriction is
 *   then read as the goad's own requirement, not as one more.
 * - The targets of a creature are narrowed to those that obey as many requirements as its best free target does (`narrowedTargets`): attacking another one would obey
 *   fewer than it could. When no free target obeys a requirement that names a target, nothing narrows: paying to attack the named one is allowed, not required.
 * - `maxObeyed` is the most requirements a declaration can obey for free: each creature that must attack obeys its count at a free target, within the limit on how
 *   many creatures attack and the limits on how many attack one permanent (a creature goes there only while there is room).
 */
import type { ObjectId, SeatId } from '../ids';
import type { AttackTarget } from '../state/combat-types';
import { getObject, getSeat, opponentsOf } from '../state/ops';
import type { ContinuousEffect, GameObject, GameState } from '../state/types';
import { untaxedTargets } from './attack-tax';
import { attackLimitsAgainst, combatCreatureLimit } from './combat-limits';
import { controllerOf } from './control';
import { derive } from './derive';
import { goadersOf } from './goad';
import { mayHaveStatic } from './printed-statics';
import { hasRestriction } from './restrictions';
import { matchesFilter } from './select';

/** One requirement: attack (`null`: anything) if able, or attack something `wanted` takes if able. */
type Requirement = ((target: AttackTarget) => boolean) | null;

/** The group requirements ("creatures your opponents control attack each combat if able", D-179) that name `obj` as one of their creatures now. */
function groupRequirements(
  state: GameState,
  obj: GameObject,
): Extract<ContinuousEffect['change'], { kind: 'requireAttack' }>[] {
  const found: Extract<ContinuousEffect['change'], { kind: 'requireAttack' }>[] = [];
  for (const e of state.continuousEffects) {
    if (e.change.kind !== 'requireAttack') continue;
    const ctx = { controller: e.change.controller, source: null };
    if (matchesFilter(state, obj, { ...e.change.filter, zone: 'battlefield' }, ctx)) {
      found.push(e.change);
    }
  }
  return found;
}

/** The players `obj` is required to attack this turn if able (`mustAttackPlayer`, D-185). */
function playersToAttack(state: GameState, id: ObjectId): SeatId[] {
  const seats: SeatId[] = [];
  for (const e of state.continuousEffects) {
    if (e.change.kind === 'mustAttackPlayer' && e.objects.includes(id)) seats.push(e.change.seat);
  }
  return seats;
}

/** The permanents `id` is required to attack if able (`mustAttackPermanent`: "creatures that player controls attack this planeswalker if able"). */
function permanentsToAttack(state: GameState, id: ObjectId): ObjectId[] {
  const seat = controllerOf(state, getObject(state, id));
  const found: ObjectId[] = [];
  for (const e of state.continuousEffects) {
    if (e.change.kind === 'mustAttackPermanent' && e.change.seat === seat) {
      found.push(e.change.permanent);
    }
    // CR 508.1d (Gideon, Battle-Forged): "target creature attacks ~ during its controller's next turn if able": only the creatures the effect named.
    if (e.change.kind === 'mustAttackObjectPermanent' && e.objects.includes(id)) {
      found.push(e.change.permanent);
    }
  }
  return found;
}

const isPlayer =
  (seats: readonly SeatId[]) =>
  (t: AttackTarget): boolean =>
    t.kind === 'player' && seats.includes(t.seat);
const isOtherPlayer =
  (seat: SeatId) =>
  (t: AttackTarget): boolean =>
    t.kind === 'player' && t.seat !== seat;

/** Every requirement on the creature `id` to attack (CR 508.1d). */
function requirementsOf(state: GameState, id: ObjectId): Requirement[] {
  const obj = getObject(state, id);
  const out: Requirement[] = [];
  const staticGoaders = derive(state, obj).goadedBy;
  // A static goad gives the creature the restriction `attacksEachCombat`: that is the goad's own requirement, counted below.
  if (hasRestriction(state, obj, 'attacksEachCombat') && staticGoaders.length === 0) out.push(null);
  // CR 701.15b-d (D-639, issue 201): each player who goads it, once: it attacks each combat if able, and attacks a player other than that player if able.
  for (const goader of new Set([...goadersOf(state, id), ...staticGoaders])) {
    out.push(null, isOtherPlayer(goader));
  }
  // CR 508.1d, 119.1 (Galactus, Devourer of Worlds): "attacks an opponent with the most life among your opponents each combat if able", read as the attack is declared.
  if (hasRestriction(state, obj, 'attacksOpponentWithMostLife')) {
    const opponents = opponentsOf(state, controllerOf(state, obj));
    const most = Math.max(...opponents.map((o) => getSeat(state, o).life));
    out.push(isPlayer(opponents.filter((o) => getSeat(state, o).life === most)));
  }
  // CR 508.1d (D-185): "attacks that opponent this turn if able" (Encore), one requirement for each.
  for (const seat of playersToAttack(state, id)) out.push(isPlayer([seat]));
  // CR 508.1d (Gideon Jura): "attack this planeswalker if able".
  for (const permanent of permanentsToAttack(state, id)) {
    out.push((t) => t.kind === 'permanent' && t.object === permanent);
  }
  // CR 508.1d (D-179): "attack each combat if able", and "a player other than you if able" when the effect says so.
  for (const r of groupRequirements(state, obj)) {
    out.push(null);
    if (r.awayFrom !== undefined) out.push(isOtherPlayer(r.awayFrom));
  }
  return out;
}

/**
 * CR 508.1d, 604.1 (Seeker of Slaanesh): how many requirements "Each opponent must attack with at least one creature each combat if able" put on `seat`: one for each permanent
 * an opponent of `seat` controls that has the ability after the layers.
 */
function attackWithOneRequirements(state: GameState, seat: SeatId): number {
  let count = 0;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) === seat) continue;
    if (!opponentsOf(state, seat).includes(controllerOf(state, obj))) continue;
    if (!mayHaveStatic(state, obj, 'opponentsMustAttack')) continue;
    if (
      derive(state, obj).abilities.some(
        (a) => a.kind === 'static' && a.static.kind === 'opponentsMustAttack',
      )
    ) {
      count += 1;
    }
  }
  return count;
}

/**
 * CR 508.1d: how many requirements of the player (not of a creature) a declaration by `seat` can obey: each "must attack with at least one creature" counts when some creature
 * can attack at a target that costs nothing (the player is never required to pay, CR 508.1d) and attacks are not capped at none (CR 508.1c).
 */
function playerRequirementsMax(
  state: GameState,
  seat: SeatId,
  candidates: readonly { attacker: ObjectId; targets: readonly AttackTarget[] }[],
): number {
  if (combatCreatureLimit(state, 'attack') === 0) return 0;
  const free = candidates.some((c) => untaxedTargets(state, c.attacker, c.targets).length > 0);
  return free ? attackWithOneRequirements(state, seat) : 0;
}

/** Whether `seat` must declare at least one attacker (CR 508.1d, Seeker of Slaanesh): a player requirement that some creature can obey for free. */
export function mustAttackWithOne(
  state: GameState,
  seat: SeatId,
  candidates: readonly { attacker: ObjectId; targets: readonly AttackTarget[] }[],
): boolean {
  return playerRequirementsMax(state, seat, candidates) > 0;
}

/** How many of `requirements` attacking `target` obeys. */
function obeyed(requirements: readonly Requirement[], target: AttackTarget): number {
  return requirements.filter((r) => r === null || r(target)).length;
}

/** The most requirements `requirements` the creature obeys by attacking one of `targets` that costs nothing (CR 508.1d); 0 when none does. */
function bestFree(
  state: GameState,
  attacker: ObjectId,
  requirements: readonly Requirement[],
  targets: readonly AttackTarget[],
): number {
  if (requirements.length === 0) return 0;
  return Math.max(
    0,
    ...untaxedTargets(state, attacker, targets).map((t) => obeyed(requirements, t)),
  );
}

/**
 * CR 508.1d: the targets `attacker` may attack: those that obey as many of its requirements as its best target that costs nothing does. Attacking another one obeys
 * fewer than the creature could, so the declaration would be illegal. A requirement that only a taxed target obeys narrows nothing (CR 508.1d: paying is not required).
 */
export function narrowedTargets(
  state: GameState,
  attacker: ObjectId,
  targets: AttackTarget[],
): AttackTarget[] {
  const requirements = requirementsOf(state, attacker);
  if (requirements.every((r) => r === null)) return targets;
  const best = bestFree(state, attacker, requirements, targets);
  return targets.filter((t) => obeyed(requirements, t) >= best);
}

/** The number of requirements `attacker` obeys at its best free target (CR 508.1d): 0 for a creature that is not required to attack. */
function weightOf(
  state: GameState,
  candidate: { attacker: ObjectId; targets: readonly AttackTarget[] },
): number {
  return bestFree(
    state,
    candidate.attacker,
    requirementsOf(state, candidate.attacker),
    candidate.targets,
  );
}

/**
 * CR 508.1d: the candidates under a requirement they can obey without paying a cost, the creatures that must attack, the ones under the most requirements first.
 * One that can't attack is not a candidate, so it is not required to; nor is one whose every target that obeys a requirement costs mana to attack (D-125).
 */
export function requiredAttackers(
  state: GameState,
  candidates: readonly { attacker: ObjectId; targets: readonly AttackTarget[] }[],
): ObjectId[] {
  return candidates
    .map((c) => ({ attacker: c.attacker, weight: weightOf(state, c) }))
    .filter((c) => c.weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .map((c) => c.attacker);
}

/** How many requirements the declaration obeys (CR 508.1d): each attacker counts those its target obeys. */
export function requirementsObeyed(
  state: GameState,
  seat: SeatId,
  attacks: readonly { attacker: ObjectId; target: AttackTarget }[],
): number {
  const perCreature = attacks.reduce(
    (sum, a) => sum + obeyed(requirementsOf(state, a.attacker), a.target),
    0,
  );
  // CR 508.1d: "must attack with at least one creature" is obeyed by any declaration with an attacker.
  return perCreature + (attacks.length > 0 ? attackWithOneRequirements(state, seat) : 0);
}

/**
 * CR 508.1d: the most requirements a declaration can obey without disobeying a restriction and without paying a cost. Each required creature obeys its count at a
 * free target; the limit on how many creatures attack (CR 508.1c) keeps those under the most requirements, and a creature whose free targets are all permanents with a
 * limit of their own (The Eternal Wanderer) needs room there. The creatures are taken greedily from the most requirements down, each kept when the ones kept can
 * still all be placed; a free target with no limit of its own always has room.
 */
export function maxObeyed(
  state: GameState,
  seat: SeatId,
  candidates: readonly { attacker: ObjectId; targets: readonly AttackTarget[] }[],
): number {
  const limit = combatCreatureLimit(state, 'attack');
  const limits = attackLimitsAgainst(state);
  const room = (t: AttackTarget): number =>
    t.kind === 'permanent'
      ? (limits.find((l) => l.permanent === t.object)?.max ?? Number.POSITIVE_INFINITY)
      : Number.POSITIVE_INFINITY;
  const required = candidates
    .map((c) => ({ c, weight: weightOf(state, c) }))
    .filter((x) => x.weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .map((x) => ({ weight: x.weight, free: untaxedTargets(state, x.c.attacker, x.c.targets) }));
  const playerRequirements = playerRequirementsMax(state, seat, candidates);
  if (required.length === 0) return playerRequirements;
  let total = playerRequirements;
  let kept = 0;
  // The required creatures kept that can attack only limited permanents, each with the permanents it could attack: they are placed by matching (CR 508.1c).
  const placed: (readonly ObjectId[])[] = [];
  for (const c of required) {
    if (limit !== null && kept >= limit) break;
    if (!c.free.some((t) => room(t) === Number.POSITIVE_INFINITY)) {
      const permanents = c.free.flatMap((t) => (t.kind === 'permanent' ? [t.object] : []));
      if (!fits([...placed, permanents], (p) => room({ kind: 'permanent', object: p }))) continue;
      placed.push(permanents);
    }
    kept += 1;
    total += c.weight;
  }
  return total;
}

/** Whether each creature can be given one of its permanents with no permanent given more than its room (a bipartite matching, by augmenting paths). */
function fits(
  options: readonly (readonly ObjectId[])[],
  capacity: (permanent: ObjectId) => number,
): boolean {
  const holders = new Map<ObjectId, number[]>();
  const assign = (creature: number, seen: Set<ObjectId>): boolean => {
    for (const p of options[creature] ?? []) {
      if (seen.has(p)) continue;
      seen.add(p);
      const at = holders.get(p) ?? [];
      if (at.length < capacity(p)) {
        holders.set(p, [...at, creature]);
        return true;
      }
      for (const other of at) {
        if (assign(other, seen)) {
          holders.set(
            p,
            (holders.get(p) ?? []).map((x) => (x === other ? creature : x)),
          );
          return true;
        }
      }
    }
    return false;
  };
  return options.every((_, i) => assign(i, new Set()));
}
