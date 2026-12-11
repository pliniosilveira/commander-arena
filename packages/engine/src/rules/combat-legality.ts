/**
 * Who may attack, what they may attack, and who may block what (CR 506-509).
 *
 * Implemented restrictions: only untapped creatures that are not battles may attack or block
 * (CR 508.1a, 509.1a); an attacker needs haste or must have been controlled since its controller's
 * turn began (CR 302.6, 702.10b); defender (CR 702.3b); flying and reach (CR 702.9b, 702.17b);
 * menace (CR 702.111b). Restrictions and requirements (D-094): "can't block" and "can't be blocked"
 * (CR 509.1b), the evasion keywords landwalk, fear, intimidate, shadow and skulk (CR 702.14,
 * 702.36, 702.13, 702.28, 702.118), and "attacks each combat if able" (CR 508.1d). The cost of attacking ("can't attack you unless their
 * controller pays", CR 508.1h, D-125) is read in `attack-tax.ts`, the cost of blocking (CR 509.1d) in
 * `block-tax.ts`.
 */
import type { ObjectId, SeatId } from '../ids';
import type { AttackTarget } from '../state/combat-types';
import { getObject, getSeat, opponentsOf } from '../state/ops';
import type { ContinuousEffect, GameObject, GameState } from '../state/types';
import { withoutBannedTargets } from './attack-bans';
import { attackTargets } from './attack-targets';
import { payableAttackTax, untaxedTargets } from './attack-tax';
import { payableBlockTax } from './block-tax';
import { attackLimitsAgainst, blockersLeft, combatCreatureLimit } from './combat-limits';
import { controllerOf } from './control';
import { attackerDefender } from './defending';
import { derive } from './derive';
import { goadersOf } from './goad';
import { abilitiesHaveKeyword, hasKeyword } from './keywords';
import { isSummoningSick } from './mana-engine';
import { hasProtectionFrom } from './protection';
import { hasRestriction } from './restrictions';
import { ringBearerSeat } from './ring-bearer';
import { matchesFilter } from './select';

function isLiveCreature(state: GameState, obj: GameObject | undefined): obj is GameObject {
  return (
    obj !== undefined && obj.zone === 'battlefield' && derive(state, obj).types.includes('creature')
  );
}

/** CR 508.1a, 702.3b: can this creature be declared as an attacker by `seat` now? */
export function canAttack(state: GameState, obj: GameObject, seat: SeatId): boolean {
  if (!isLiveCreature(state, obj) || controllerOf(state, obj) !== seat || obj.tapped) return false;
  if (derive(state, obj).types.includes('battle')) return false;
  // CR 702.3b, 609.4: a creature with defender can't attack, unless an effect lets it attack as though it didn't have it (against every player, or only some: `attackCandidates` narrows the targets).
  if (hasKeyword(state, obj, 'defender') && !mayAttackDespiteDefender(state, obj)) return false;
  // D-145: "can't attack" (a static ability, a `restrict` effect, "unless you control ...").
  if (hasRestriction(state, obj, 'cantAttack')) return false;
  return !isSummoningSick(state, obj);
}

/** CR 609.4, 702.3b: does an effect let this creature attack as though it didn't have defender, against at least some players? */
function mayAttackDespiteDefender(state: GameState, obj: GameObject): boolean {
  return (
    hasRestriction(state, obj, 'canAttackAsThoughNoDefender') ||
    hasRestriction(state, obj, 'canAttackAsThoughNoDefenderVsLastTurnAttackers')
  );
}

/**
 * CR 609.4, 702.3b (Weathered Sentinels): "can attack players who attacked you during their last turn as though it didn't have defender": a creature with defender that has no permission
 * for every player may be declared attacking only those players (not their planeswalkers or battles, which the permission does not name). "You" is the controller of the creature.
 */
function withoutDefenderTargets(
  state: GameState,
  obj: GameObject,
  seat: SeatId,
  targets: AttackTarget[],
): AttackTarget[] {
  if (
    !hasKeyword(state, obj, 'defender') ||
    hasRestriction(state, obj, 'canAttackAsThoughNoDefender')
  ) {
    return targets;
  }
  return targets.filter(
    (t) => t.kind === 'player' && (state.attackedLastTurn?.[t.seat] ?? []).includes(seat),
  );
}

export function attackCandidates(
  state: GameState,
  seat: SeatId,
): { attacker: ObjectId; targets: AttackTarget[] }[] {
  const targets = attackTargets(state, seat);
  if (targets.length === 0) return [];
  return state.battlefield
    .filter((id) => canAttack(state, getObject(state, id), seat))
    .map((attacker) => ({
      attacker,
      // CR 508.1a (D-647): "can't attack you or planeswalkers you control": the targets it may not attack are left out, and a creature with none left is not able to attack (CR 508.1c).
      targets: narrowedTargets(
        state,
        attacker,
        withoutBannedTargets(
          state,
          attacker,
          withoutDefenderTargets(state, getObject(state, attacker), seat, targets),
        ),
      ),
    }))
    .filter((candidate) => candidate.targets.length > 0);
}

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

/**
 * CR 508.1d (D-179): "and attack a player other than you if able": a creature under such a requirement that is able to attack a player other than
 * the controller of the effect attacks one, so only those players are left among its targets. When every player it could attack is that
 * controller (two players), the requirement cannot be obeyed and changes nothing; planeswalkers and battles are not players.
 */
function narrowedTargets(
  state: GameState,
  attacker: ObjectId,
  targets: AttackTarget[],
): AttackTarget[] {
  // CR 508.1d (D-185): "attacks that opponent this turn if able" (Encore): a creature that can attack that player attacks that player.
  const forced = playersToAttack(state, attacker);
  if (forced.length > 0) {
    const wanted = targets.filter((t) => t.kind === 'player' && forced.includes(t.seat));
    if (wanted.length > 0) return wanted;
  }
  // CR 508.1d, 119.1 (Galactus, Devourer of Worlds): "attacks an opponent with the most life among your opponents each combat if able": a creature that can attack one of those
  // opponents attacks one of them; the most life is read among the opponents of its controller still in the game, as the attack is declared.
  if (hasRestriction(state, getObject(state, attacker), 'attacksOpponentWithMostLife')) {
    const opponents = opponentsOf(state, controllerOf(state, getObject(state, attacker)));
    const most = Math.max(...opponents.map((o) => getSeat(state, o).life));
    const wanted = targets.filter(
      (t) =>
        t.kind === 'player' && opponents.includes(t.seat) && getSeat(state, t.seat).life === most,
    );
    if (wanted.length > 0) return wanted;
  }
  // CR 508.1d (Gideon Jura): "creatures that player controls attack this planeswalker if able": a creature that can attack that permanent attacks it (with several
  // such permanents it attacks one of them: a creature obeys as many requirements as it can, and attacks one thing).
  const wantedPermanents = permanentsToAttack(state, attacker);
  if (wantedPermanents.length > 0) {
    const wanted = targets.filter(
      (t) => t.kind === 'permanent' && wantedPermanents.includes(t.object),
    );
    if (wanted.length > 0) return wanted;
  }
  const away = [
    ...groupRequirements(state, getObject(state, attacker)).flatMap((r) =>
      r.awayFrom === undefined ? [] : [r.awayFrom],
    ),
    // CR 701.15b (D-639): a goaded creature attacks a player other than each player that goaded it if able.
    ...goadersOf(state, attacker),
    // CR 701.15a (issue 201): a goaded creature attacks a player other than each player that goads it, if able.
    ...derive(state, getObject(state, attacker)).goadedBy,
  ];
  if (away.length === 0) return targets;
  const others = targets.filter((t) => t.kind === 'player' && !away.includes(t.seat));
  return others.length > 0 ? others : targets;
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

function sameTarget(a: AttackTarget, b: AttackTarget): boolean {
  return a.kind === 'player'
    ? b.kind === 'player' && a.seat === b.seat
    : b.kind === 'permanent' && a.object === b.object;
}

/**
 * CR 508.1d: the candidates that are affected by "attacks each combat if able". A creature that
 * is able to attack is one of the candidates (untapped, not summoning sick, no defender), so
 * the requirement is read from them: one that can't attack is not required to. Nor is one whose every target
 * costs mana to attack: a player is not required to pay a cost to attack (CR 508.1d, D-125).
 */
export function requiredAttackers(
  state: GameState,
  candidates: readonly { attacker: ObjectId; targets: readonly AttackTarget[] }[],
): ObjectId[] {
  return candidates
    .filter(
      (c) =>
        hasRestriction(state, getObject(state, c.attacker), 'attacksEachCombat') ||
        hasRestriction(state, getObject(state, c.attacker), 'attacksOpponentWithMostLife') ||
        playersToAttack(state, c.attacker).length > 0 ||
        // CR 508.1d: a creature that can attack the permanent it is required to attack must; one that cannot is not required.
        permanentsToAttack(state, c.attacker).some((p) =>
          c.targets.some((t) => t.kind === 'permanent' && t.object === p),
        ) ||
        // CR 701.15b (D-639): a goaded creature attacks each combat if able.
        goadersOf(state, c.attacker).length > 0 ||
        groupRequirements(state, getObject(state, c.attacker)).length > 0,
    )
    .filter((c) => untaxedTargets(state, c.attacker, c.targets).length > 0)
    .map((c) => c.attacker);
}

/** Returns an error message, or null when the declaration is legal (CR 508.1). */
export function validateAttacks(
  state: GameState,
  seat: SeatId,
  attacks: readonly { attacker: ObjectId; target: AttackTarget }[],
): string | null {
  const candidates = attackCandidates(state, seat);
  const seen = new Set<ObjectId>();
  for (const a of attacks) {
    const candidate = candidates.find((c) => c.attacker === a.attacker);
    if (!candidate) return 'That creature cannot attack';
    if (seen.has(a.attacker)) return 'A creature can attack only once';
    seen.add(a.attacker);
    if (!candidate.targets.some((t) => sameTarget(t, a.target))) return 'That cannot be attacked';
  }
  // CR 508.1c, 604.1 (Silent Arbiter): "No more than one creature can attack each combat" is a restriction on the declaration.
  const limit = combatCreatureLimit(state, 'attack');
  if (limit !== null && attacks.length > limit) {
    return `No more than ${limit} creature${limit === 1 ? '' : 's'} can attack each combat`;
  }
  // CR 508.1c, 604.1 (The Eternal Wanderer): "No more than one creature can attack ~ each combat" counts only the creatures attacking that permanent.
  for (const l of attackLimitsAgainst(state)) {
    const atIt = attacks.filter(
      (a) => a.target.kind === 'permanent' && a.target.object === l.permanent,
    );
    if (atIt.length > l.max) {
      return `No more than ${l.max} creature${l.max === 1 ? '' : 's'} can attack that permanent each combat`;
    }
  }
  // CR 508.1d: a requirement that could be obeyed must be: a creature that attacks each combat if
  // able and is able to attack has to be declared. With a limit on the attackers the requirements are obeyed as far as it lets them be: a full declaration leaves the others out.
  if (
    (limit === null || attacks.length < limit) &&
    requiredAttackers(state, candidates).some((id) => !seen.has(id))
  ) {
    return 'A creature that attacks each combat if able must attack';
  }
  // CR 508.1h: the cost of attacking ("can't attack you unless their controller pays") must be payable once the
  // attackers are tapped (CR 508.1f); a player who cannot pay declares fewer attackers (D-125).
  if (!payableAttackTax(state, seat, attacks))
    return 'You cannot pay the cost to attack with those creatures';
  return null;
}

/**
 * CR 702.14c: whether the player who controls `blocker` controls a land that a landwalk of the
 * attacker names: one with the land type, or (nonbasic landwalk) one without the supertype basic.
 */
function controlsLandWalked(state: GameState, defender: SeatId, landType: string): boolean {
  return state.battlefield.some((id) => {
    const land = getObject(state, id);
    if (controllerOf(state, land) !== defender) return false;
    const d = derive(state, land);
    if (!d.types.includes('land')) return false;
    return landType === 'nonbasic'
      ? !d.supertypes.includes('basic')
      : d.subtypes.includes(landType);
  });
}

/**
 * How many creatures must block `attacker` if any do: two for menace (CR 702.111b), three for "can't be blocked except by three or more creatures" (CR 509.1b), otherwise one;
 * the larger when it has both.
 */
export function minBlockersOf(state: GameState, attacker: GameObject): number {
  const menace = hasKeyword(state, attacker, 'menace') ? 2 : 1;
  return hasRestriction(state, attacker, 'cantBeBlockedExceptByThreeOrMore')
    ? Math.max(menace, 3)
    : menace;
}

/**
 * CR 509.1c (Nacatl War-Pride): the attacker "must be blocked by exactly one creature if able" and one creature may block it (not a creature with menace or the like, which no
 * single creature can block, so the requirement cannot be obeyed and sets nothing).
 */
export function exactlyOneBlocker(state: GameState, attacker: ObjectId): boolean {
  const object = getObject(state, attacker);
  return (
    hasRestriction(state, object, 'mustBeBlockedByExactlyOne') &&
    minBlockersOf(state, object) <= 1 &&
    !hasRestriction(state, object, 'cantBeBlocked')
  );
}

/**
 * The evasion and "can't be blocked" restrictions of CR 509.1b that look at the attacker: a creature
 * that can't be blocked, landwalk (CR 702.14c), fear (CR 702.36b), intimidate (CR 702.13b),
 * skulk (CR 702.118b) and shadow (CR 702.28b, both directions). Different evasion abilities are cumulative (CR 509.1b).
 */
function evades(state: GameState, blocker: GameObject, attacker: GameObject): boolean {
  const a = derive(state, attacker);
  if (a.restrictions.includes('cantBeBlocked')) return true;
  // CR 509.1b, 702.111b (D-133): menace needs two blockers and the restriction allows one, so nothing can block it.
  if (
    a.restrictions.includes('cantBeBlockedByMoreThanOne') &&
    (abilitiesHaveKeyword(a.abilities, 'menace') ||
      a.restrictions.includes('cantBeBlockedExceptByThreeOrMore'))
  ) {
    return true;
  }
  // CR 509.1b (D-139): "Juggernauts you control can't be blocked by Walls": the creatures the attacker's static abilities name can't block
  // it, read as the blocker is now.
  if (
    a.blockLimits.some((limit) =>
      matchesFilter(state, blocker, limit.filter, {
        controller: limit.controller,
        source: limit.source,
      }),
    )
  ) {
    return true;
  }
  // CR 509.1b (The Black Gate): "can't be blocked by creatures that player controls this turn": read as the blockers are declared, so a creature that came under the player's control later is barred too.
  if (
    state.continuousEffects.some(
      (e) =>
        e.change.kind === 'cantBeBlockedByPlayer' &&
        e.objects.includes(attacker.id) &&
        e.change.seat === controllerOf(state, blocker),
    )
  ) {
    return true;
  }
  const b = derive(state, blocker);
  // CR 509.1b (issue 81, Gingerbrute): "can't be blocked this turn except by creatures with haste", read as the blockers are declared.
  if (
    a.restrictions.includes('cantBeBlockedExceptByHaste') &&
    !abilitiesHaveKeyword(b.abilities, 'haste')
  ) {
    return true;
  }
  // CR 702.16f (D-229): protection from a color: it can't be blocked by creatures of that color.
  if (hasProtectionFrom(state, attacker, blocker.id)) return true;
  // CR 701.54c (D-196): "Your Ring-bearer ... can't be blocked by creatures with greater power", read as the blockers are declared.
  if (ringBearerSeat(state, attacker) !== null && (b.power ?? 0) > (a.power ?? 0)) return true;
  const artifactCreature = b.types.includes('artifact') && b.types.includes('creature');
  let attackerShadow = false;
  for (const ability of a.abilities) {
    if (ability.kind !== 'keyword') continue;
    const k = ability.keyword;
    if (k.kind === 'shadow') attackerShadow = true;
    // CR 702.118b (D-120): a creature with skulk can't be blocked by creatures with greater power, read
    // as the blockers are declared.
    else if (k.kind === 'skulk' && (b.power ?? 0) > (a.power ?? 0)) return true;
    else if (k.kind === 'fear' && !artifactCreature && !b.colors.includes('B')) return true;
    else if (
      k.kind === 'intimidate' &&
      !artifactCreature &&
      !b.colors.some((c) => a.colors.includes(c))
    ) {
      return true;
    } else if (
      k.kind === 'landwalk' &&
      controlsLandWalked(state, controllerOf(state, blocker), k.landType)
    ) {
      return true;
    }
  }
  // CR 702.28b: a creature with shadow can't be blocked by creatures without shadow, and a
  // creature without shadow can't be blocked by creatures with shadow.
  const blockerShadow = abilitiesHaveKeyword(b.abilities, 'shadow');
  return attackerShadow !== blockerShadow;
}

/**
 * CR 509.1a, 509.1b, 702.9b, 702.17b: could this creature legally block that attacker on its own?
 * The restrictions of the blocker ("can't block") and of the attacker (evasion) are read here, so
 * the declaration, the legal actions and the AI all see the same answer.
 */
export function canBlockAttacker(
  state: GameState,
  blocker: GameObject,
  attacker: GameObject,
): boolean {
  if (!isLiveCreature(state, blocker) || blocker.tapped) return false;
  if (derive(state, blocker).types.includes('battle')) return false;
  if (hasRestriction(state, blocker, 'cantBlock')) return false;
  // CR 509.1a (Immortal Obligation): "can't block creatures you control": the effects that bar this creature from blocking the creatures of a player.
  if (
    state.continuousEffects.some(
      (e) =>
        e.change.kind === 'cantBlockControlledBy' &&
        e.objects.includes(blocker.id) &&
        e.change.seat === controllerOf(state, attacker),
    )
  ) {
    return false;
  }
  // CR 509.1b (D-648): "can block only creatures with flying": an attacker that does not have flying (reach is not flying) is not one it can block.
  if (
    hasRestriction(state, blocker, 'canBlockOnlyFlying') &&
    !hasKeyword(state, attacker, 'flying')
  ) {
    return false;
  }
  if (evades(state, blocker, attacker)) return false;
  if (hasKeyword(state, attacker, 'flying')) {
    return hasKeyword(state, blocker, 'flying') || hasKeyword(state, blocker, 'reach');
  }
  return true;
}

export function blockCandidates(
  state: GameState,
  defender: SeatId,
): { blocker: ObjectId; canBlock: ObjectId[] }[] {
  const combat = state.combat;
  if (!combat) return [];
  const attackers = combat.attackers.filter(
    (a) =>
      state.objects[a.object]?.zone === 'battlefield' && attackerDefender(state, a) === defender,
  );
  const out: { blocker: ObjectId; canBlock: ObjectId[] }[] = [];
  for (const id of state.battlefield) {
    const blocker = getObject(state, id);
    if (controllerOf(state, blocker) !== defender) continue;
    const canBlock = attackers
      .filter((a) => canBlockAttacker(state, blocker, getObject(state, a.object)))
      .map((a) => a.object);
    if (canBlock.length > 0) out.push({ blocker: id, canBlock });
  }
  return out;
}

/**
 * CR 509.1c (D-206): the requirements "this creature must be blocked if able" of the attackers are obeyed as far as the rules allow: the declaration
 * must block at least as many of those attackers as any other declaration of the same blockers could (an attacker with menace needs two
 * blockers, CR 702.111b, the others one, and a creature blocks one attacker, CR 509.1a). True when the declaration obeys fewer.
 */
function unmetBlockRequirements(
  state: GameState,
  candidates: readonly { blocker: ObjectId; canBlock: ObjectId[] }[],
  blocks: readonly { blocker: ObjectId; attacker: ObjectId }[],
): boolean {
  const required = [...new Set(candidates.flatMap((c) => c.canBlock))].filter(
    (a) =>
      hasRestriction(state, getObject(state, a), 'mustBeBlocked') || exactlyOneBlocker(state, a),
  );
  const requiredBlockers = candidates
    .filter((c) => hasRestriction(state, getObject(state, c.blocker), 'mustBlock'))
    .map((c) => c.blocker);
  // CR 509.1c (Treeshaker Chimera): "All creatures able to block this creature do so" is one requirement for each creature that can block it ("this creature blocks it"):
  // a block of a lure by a creature that can block it obeys one, and a creature that blocks another attacker obeys none of its own.
  const lures = new Set(
    [...new Set(candidates.flatMap((c) => c.canBlock))].filter((a) =>
      hasRestriction(state, getObject(state, a), 'mustBeBlockedByAll'),
    ),
  );
  const lureRequirements = candidates.reduce(
    (n, c) => n + c.canBlock.filter((a) => lures.has(a)).length,
    0,
  );
  if (required.length === 0 && requiredBlockers.length === 0 && lures.size === 0) return false;
  const need = (a: ObjectId) => minBlockersOf(state, getObject(state, a));
  const attackerRules = [...new Set(candidates.flatMap((c) => c.canBlock))].map((attacker) => ({
    attacker,
    min: need(attacker),
    max: hasRestriction(state, getObject(state, attacker), 'cantBeBlockedByMoreThanOne')
      ? 1
      : Number.POSITIVE_INFINITY,
  }));
  const maxFor = (attacker: ObjectId) =>
    attackerRules.find((a) => a.attacker === attacker)?.max ?? Infinity;
  const minFor = (attacker: ObjectId) =>
    attackerRules.find((a) => a.attacker === attacker)?.min ?? 1;
  const score = (assignment: readonly { blocker: ObjectId; attacker: ObjectId }[]) =>
    required.filter((a) => {
      const count = assignment.filter((b) => b.attacker === a).length;
      // CR 509.1c (Nacatl War-Pride): "by exactly one creature" is obeyed by one blocker and by no more.
      return exactlyOneBlocker(state, a) ? count === 1 : count >= need(a);
    }).length +
    requiredBlockers.filter((b) => assignment.some((entry) => entry.blocker === b)).length +
    assignment.filter((entry) => lures.has(entry.attacker)).length;
  const valid = (assignment: readonly { blocker: ObjectId; attacker: ObjectId }[]) =>
    [...new Set(assignment.map((b) => b.attacker))].every((attacker) => {
      const count = assignment.filter((b) => b.attacker === attacker).length;
      return count >= minFor(attacker) && count <= maxFor(attacker);
    });
  // An upper bound: a creature that can block two lures obeys one of its two requirements, so the search may not stop early on it.
  const total = required.length + requiredBlockers.length + lureRequirements;
  const requiredIds = new Set([...required, ...lures]);
  const supportingTargets = new Set(
    candidates.filter((c) => requiredBlockers.includes(c.blocker)).flatMap((c) => c.canBlock),
  );
  const relevant = candidates
    .filter(
      (c) =>
        requiredBlockers.includes(c.blocker) ||
        c.canBlock.some((attacker) => requiredIds.has(attacker) || supportingTargets.has(attacker)),
    )
    .sort(
      (a, b) =>
        Number(requiredBlockers.includes(b.blocker)) - Number(requiredBlockers.includes(a.blocker)),
    );
  let bestScore = valid(blocks) ? score(blocks) : -1;
  let complete = bestScore === total;
  const visited = new Set<string>();
  const best = (index: number, assignment: { blocker: ObjectId; attacker: ObjectId }[]): void => {
    if (complete) return;
    const key = `${index}|${attackerRules
      .map((a) => assignment.filter((b) => b.attacker === a.attacker).length)
      .join(
        ',',
      )}|${requiredBlockers.filter((id) => assignment.some((b) => b.blocker === id)).length}`;
    if (visited.has(key)) return;
    visited.add(key);
    if (index === relevant.length) {
      if (valid(assignment)) {
        bestScore = Math.max(bestScore, score(assignment));
        complete = bestScore === total;
      }
      return;
    }
    const candidate = relevant[index];
    if (candidate === undefined) return;
    for (const attacker of candidate.canBlock) {
      const limit = maxFor(attacker);
      if (assignment.filter((b) => b.attacker === attacker).length >= limit) continue;
      assignment.push({ blocker: candidate.blocker, attacker });
      best(index + 1, assignment);
      assignment.pop();
      if (complete) return;
    }
    best(index + 1, assignment);
  };
  best(0, []);
  return (valid(blocks) ? score(blocks) : -1) < bestScore;
}

/** Returns an error message, or null when the block declaration is legal (CR 509.1). */
export function validateBlocks(
  state: GameState,
  defender: SeatId,
  blocks: readonly { blocker: ObjectId; attacker: ObjectId }[],
): string | null {
  const candidates = blockCandidates(state, defender);
  const seen = new Set<ObjectId>();
  const perAttacker = new Map<ObjectId, number>();
  for (const b of blocks) {
    const candidate = candidates.find((c) => c.blocker === b.blocker);
    if (!candidate) return 'That creature cannot block';
    if (seen.has(b.blocker)) return 'A creature can block only one attacker';
    seen.add(b.blocker);
    if (!candidate.canBlock.includes(b.attacker)) return 'That creature cannot block that attacker';
    perAttacker.set(b.attacker, (perAttacker.get(b.attacker) ?? 0) + 1);
  }
  // CR 509.1b, 604.1 (Silent Arbiter): "No more than one creature can block each combat": the blockers of every defending player together.
  const room = blockersLeft(state);
  if (room !== null && seen.size > room) return 'Too many creatures would block this combat';
  // CR 509.1b (D-133): "can't be blocked by more than one creature".
  for (const [attacker, count] of perAttacker) {
    if (
      count > 1 &&
      hasRestriction(state, getObject(state, attacker), 'cantBeBlockedByMoreThanOne')
    ) {
      return 'That attacker cannot be blocked by more than one creature';
    }
  }
  // CR 509.1b, 702.111b: a creature with menace can't be blocked except by two or more creatures, and one that "can't be blocked except by three or more creatures" needs three.
  for (const [attacker, count] of perAttacker) {
    const need = minBlockersOf(state, getObject(state, attacker));
    if (count < need) {
      return need === 2
        ? 'A creature with menace needs two or more blockers'
        : `That attacker needs ${need} or more blockers`;
    }
  }
  // CR 509.1c (D-206): "must be blocked if able": the declaration obeys as many of these requirements as any legal declaration could.
  const needed = unmetBlockRequirements(state, candidates, blocks);
  if (needed) {
    return candidates.some((c) => hasRestriction(state, getObject(state, c.blocker), 'mustBlock'))
      ? 'A creature that must block if able must block'
      : candidates.some((c) =>
            c.canBlock.some((a) =>
              hasRestriction(state, getObject(state, a), 'mustBeBlockedByAll'),
            ),
          )
        ? 'Every creature able to block that attacker must block it'
        : 'A creature that must be blocked if able must be blocked';
  }
  // CR 509.1b, 509.1d (D-149): "creatures can't block unless their controller pays {1} for each of those creatures": the mana for the whole
  // declaration must be there (it is paid when the declaration is answered).
  if (!payableBlockTax(state, defender, blocks.length)) {
    return 'You cannot pay the cost to block with that many creatures';
  }
  return null;
}
