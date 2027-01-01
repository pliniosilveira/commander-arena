/**
 * Who may attack, what they may attack, and who may block what (CR 506-509).
 *
 * Implemented restrictions: only untapped creatures that are not battles may attack or block
 * (CR 508.1a, 509.1a); an attacker needs haste or must have been controlled since its controller's
 * turn began (CR 302.6, 702.10b); defender (CR 702.3b); flying and reach (CR 702.9b, 702.17b);
 * menace (CR 702.111b). Restrictions and requirements (D-094): "can't block" and "can't be blocked"
 * (CR 509.1b), the evasion keywords landwalk, fear, intimidate, shadow and skulk (CR 702.14,
 * 702.36, 702.13, 702.28, 702.118), and "attacks each combat if able" (CR 508.1d, `attack-requirements.ts`). The cost of attacking ("can't attack you unless their
 * controller pays", CR 508.1h, D-125) is read in `attack-tax.ts`, the cost of blocking (CR 509.1d) in
 * `block-tax.ts`.
 */
import type { ObjectId, SeatId } from '../ids';
import type { AttackTarget } from '../state/combat-types';
import { getObject } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { attackForbiddenByOpponents, withoutBannedTargets } from './attack-bans';
import {
  maxObeyed,
  mustAttackWithOne,
  narrowedTargets,
  requirementsObeyed,
} from './attack-requirements';
import { attackTargets } from './attack-targets';
import { payableAttackTax } from './attack-tax';
import { requiredAttackersOf } from './block-requirements';
import { blockTaxes, payableBlockTax } from './block-tax';
import { attackLimitsAgainst, blockersLeft, combatCreatureLimit, targetKey } from './combat-limits';
import { controllerOf } from './control';
import { attackerDefender } from './defending';
import { derive } from './derive';
import { abilitiesHaveKeyword, hasKeyword } from './keywords';
import { isSummoningSick } from './mana-engine';
import { hasProtectionFrom } from './protection';
import { blockLimitOf, hasRestriction } from './restrictions';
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
  // CR 101.2 (Angelic Arbiter): "Each opponent who cast a spell this turn can't attack with creatures".
  if (attackForbiddenByOpponents(state, seat)) return false;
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
  const able = state.battlefield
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
  // CR 506.5, 508.1a ("~ can't attack alone"): a creature that could attack only alone (no other creature is able to attack, or no more than one may) cannot attack at all, so no
  // requirement asks it to and the declaration is not a trap.
  const loneOnly = able.length === 1 || combatCreatureLimit(state, 'attack') === 1;
  return loneOnly
    ? able.filter((c) => !hasRestriction(state, getObject(state, c.attacker), 'cantAttackAlone'))
    : able;
}

function sameTarget(a: AttackTarget, b: AttackTarget): boolean {
  return a.kind === 'player'
    ? b.kind === 'player' && a.seat === b.seat
    : b.kind === 'permanent' && a.object === b.object;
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
  // CR 506.5, 508.1a: "~ can't attack alone": the only creature declared as an attacker is one that has it.
  const [only] = attacks;
  if (
    attacks.length === 1 &&
    only !== undefined &&
    hasRestriction(state, getObject(state, only.attacker), 'cantAttackAlone')
  ) {
    return "That creature can't attack alone";
  }
  // CR 508.1c, 604.1 (Silent Arbiter): "No more than one creature can attack each combat" is a restriction on the declaration.
  const limit = combatCreatureLimit(state, 'attack');
  if (limit !== null && attacks.length > limit) {
    return `No more than ${limit} creature${limit === 1 ? '' : 's'} can attack each combat`;
  }
  // CR 508.1c, 604.1 (The Eternal Wanderer): "No more than one creature can attack ~ each combat" counts only the creatures attacking that permanent.
  for (const l of attackLimitsAgainst(state)) {
    const atIt = attacks.filter((a) => targetKey(a.target) === targetKey(l.target));
    if (atIt.length > l.max) {
      return `No more than ${l.max} creature${l.max === 1 ? '' : 's'} can attack that ${l.target.kind} each combat`;
    }
  }
  // CR 508.1d: the declaration obeys as many requirements as any declaration could without disobeying a restriction (the limits above among them) and without
  // paying a cost: with no limit every creature that must attack is declared; with "No more than one creature can attack each combat" one of them is.
  if (requirementsObeyed(state, seat, attacks) < maxObeyed(state, seat, candidates)) {
    return mustAttackWithOne(state, seat, candidates) && attacks.length === 0
      ? 'You must attack with at least one creature if able'
      : 'A creature that attacks each combat if able must attack';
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
 * CR 509.1b (Tromokratis): the creatures the player this attacker attacks controls (the "defending player" of that attacker, not of the combat); none when it is not attacking.
 */
function defenderCreatures(state: GameState, attacker: GameObject): GameObject[] {
  const entry = state.combat?.attackers.find((a) => a.object === attacker.id);
  const defender = entry === undefined ? null : attackerDefender(state, entry);
  if (defender === null) return [];
  return state.battlefield
    .map((id) => getObject(state, id))
    .filter((o) => controllerOf(state, o) === defender && isLiveCreature(state, o));
}

/**
 * Become the Pilot (CR 509.1b, 508.1b): whether this attacking creature attacks its owner, or a planeswalker or battle its owner controls.
 */
function attacksOwner(state: GameState, attacker: GameObject): boolean {
  const target = state.combat?.attackers.find((a) => a.object === attacker.id)?.target;
  if (target === undefined) return false;
  if (target.kind === 'player') return target.seat === attacker.owner;
  const object = state.objects[target.object];
  return object !== undefined && controllerOf(state, object) === attacker.owner;
}

/**
 * How many creatures must block `attacker` if any do: two for menace (CR 702.111b), three or six for "can't be blocked except by three (six) or more creatures" (CR 509.1b),
 * otherwise one; the larger when it has several.
 */
export function minBlockersOf(state: GameState, attacker: GameObject): number {
  const menace = Math.max(
    hasKeyword(state, attacker, 'menace') ? 2 : 1,
    // CR 509.1b (Tromokratis): "can't be blocked unless all creatures defending player controls block it" needs every one of them.
    hasRestriction(state, attacker, 'cantBeBlockedUnlessAllDefenderCreaturesBlock')
      ? defenderCreatures(state, attacker).length
      : 1,
  );
  const three = hasRestriction(state, attacker, 'cantBeBlockedExceptByThreeOrMore')
    ? Math.max(menace, 3)
    : menace;
  return hasRestriction(state, attacker, 'cantBeBlockedExceptBySixOrMore')
    ? Math.max(three, 6)
    : three;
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
function evades(
  state: GameState,
  blocker: GameObject,
  attacker: GameObject,
  skipAllBlock = false,
): boolean {
  const a = derive(state, attacker);
  if (a.restrictions.includes('cantBeBlocked')) return true;
  if (
    a.restrictions.includes('cantBeBlockedUnlessAttackingOwner') &&
    !attacksOwner(state, attacker)
  ) {
    return true;
  }
  // CR 509.1b (Tromokratis): "can't be blocked unless all creatures defending player controls block it": if one of them could not block it (tapped, can't block, can't reach it), no declaration
  // satisfies the restriction, so nothing can block it; with every one able, the declaration is checked as a whole (`minBlockersOf`).
  if (
    !skipAllBlock &&
    a.restrictions.includes('cantBeBlockedUnlessAllDefenderCreaturesBlock') &&
    defenderCreatures(state, attacker).some(
      (c) => !canBlockAttacker(state, c, attacker, { skipAllBlockRestriction: true }),
    )
  ) {
    return true;
  }
  // CR 509.1b, 702.111b (D-133): menace needs two blockers and the restriction allows one, so nothing can block it.
  if (
    a.restrictions.includes('cantBeBlockedByMoreThanOne') &&
    (abilitiesHaveKeyword(a.abilities, 'menace') ||
      (!skipAllBlock &&
        a.restrictions.includes('cantBeBlockedUnlessAllDefenderCreaturesBlock') &&
        defenderCreatures(state, attacker).length > 1) ||
      a.restrictions.includes('cantBeBlockedExceptByThreeOrMore') ||
      a.restrictions.includes('cantBeBlockedExceptBySixOrMore'))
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
  // Space Beleren: "Creatures in each sector can be blocked this turn only by creatures in the same sector": a creature in no sector (no Space sculptor on the battlefield) is not restricted.
  if (
    attacker.sector !== undefined &&
    blocker.sector !== attacker.sector &&
    state.continuousEffects.some((e) => e.change.kind === 'blockSameSector')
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
  let attackerHorsemanship = false;
  for (const ability of a.abilities) {
    if (ability.kind !== 'keyword') continue;
    const k = ability.keyword;
    if (k.kind === 'shadow') attackerShadow = true;
    else if (k.kind === 'horsemanship') attackerHorsemanship = true;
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
  if (attackerShadow !== blockerShadow) return true;
  // CR 702.31b (Horsemanship): a creature with horsemanship can't be blocked by creatures without it; it can block creatures with or without it.
  return attackerHorsemanship && !abilitiesHaveKeyword(b.abilities, 'horsemanship');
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
  options: { skipAllBlockRestriction?: boolean } = {},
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
  // CR 509.1a, 509.1b (Zurgo Bellstriker: "can't block creatures with power 2 or greater"): the attackers the blocker's static abilities bar it from blocking, read as it is now.
  if (
    derive(state, blocker).blockBars.some((bar) =>
      matchesFilter(state, attacker, bar.filter, {
        controller: bar.controller,
        source: bar.source,
      }),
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
  if (evades(state, blocker, attacker, options.skipAllBlockRestriction === true)) return false;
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
  // CR 506.5, 509.1a ("~ can't block alone"): a creature that could block only alone (no other creature is able to block and none has blocked) cannot block at all.
  const loneOnly =
    combat.blocks.length === 0 && (out.length === 1 || blockersLeft(state, defender) === 1);
  return loneOnly
    ? out.filter((c) => !hasRestriction(state, getObject(state, c.blocker), 'cantBlockAlone'))
    : out;
}

/** CR 509.1c ("must be blocked by a Dalek if able"): for each requirement on the attacker, the candidates that obey it by blocking it; a requirement nothing can obey is left out. */
export function blockNeedsOf(
  state: GameState,
  attacker: ObjectId,
  candidates: readonly { blocker: ObjectId; canBlock: ObjectId[] }[],
): readonly (readonly ObjectId[])[] {
  return derive(state, getObject(state, attacker))
    .blockNeeds.map((need) =>
      candidates
        .filter(
          (c) =>
            c.canBlock.includes(attacker) &&
            matchesFilter(state, getObject(state, c.blocker), need.filter, {
              controller: need.controller,
              source: need.source,
            }),
        )
        .map((c) => c.blocker),
    )
    .filter((ids) => ids.length > 0);
}

/**
 * CR 509.1c (D-206): the requirements "this creature must be blocked if able" of the attackers are obeyed as far as the rules allow: the declaration
 * must block at least as many of those attackers as any other declaration of the same blockers could (an attacker with menace needs two
 * blockers, CR 702.111b, the others one, and a creature blocks one attacker, CR 509.1a). Only the declarations the restrictions allow count, among
 * them the limit on how many creatures block (`room`, CR 509.1b: "No more than one creature can block each combat"). True when the declaration obeys fewer.
 */
function unmetBlockRequirements(
  state: GameState,
  candidates: readonly { blocker: ObjectId; canBlock: ObjectId[] }[],
  blocks: readonly { blocker: ObjectId; attacker: ObjectId }[],
  room: number | null,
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
  // CR 509.1c (`requireBlockOf`): "block it this turn if able" is one requirement for each effect on a creature that can block that attacker.
  const specific = new Map<string, number>();
  for (const c of candidates) {
    for (const a of requiredAttackersOf(state, c.blocker)) {
      if (!c.canBlock.includes(a)) continue;
      specific.set(`${c.blocker}|${a}`, (specific.get(`${c.blocker}|${a}`) ?? 0) + 1);
    }
  }
  // CR 509.1c ("must be blocked by a Dalek if able"): one requirement for each such ability on an attacker that a creature can obey.
  const needs = [...new Set(candidates.flatMap((c) => c.canBlock))].flatMap((attacker) =>
    blockNeedsOf(state, attacker, candidates).map((ids) => ({ attacker, ids })),
  );
  const needsMet = (assignment: readonly { blocker: ObjectId; attacker: ObjectId }[]) =>
    needs.map((n) =>
      assignment.some((b) => b.attacker === n.attacker && n.ids.includes(b.blocker)),
    );
  const specificTotal = [...specific.values()].reduce((n, v) => n + v, 0);
  const specificMet = (assignment: readonly { blocker: ObjectId; attacker: ObjectId }[]) =>
    assignment.reduce((n, b) => n + (specific.get(`${b.blocker}|${b.attacker}`) ?? 0), 0);
  if (
    required.length === 0 &&
    requiredBlockers.length === 0 &&
    lures.size === 0 &&
    specificTotal === 0 &&
    needs.length === 0
  ) {
    return false;
  }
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
    assignment.filter((entry) => lures.has(entry.attacker)).length +
    needsMet(assignment).filter((met) => met).length +
    specificMet(assignment);
  const valid = (assignment: readonly { blocker: ObjectId; attacker: ObjectId }[]) =>
    (room === null || new Set(assignment.map((b) => b.blocker)).size <= room) &&
    [...new Set(assignment.map((b) => b.attacker))].every((attacker) => {
      const count = assignment.filter((b) => b.attacker === attacker).length;
      return count >= minFor(attacker) && count <= maxFor(attacker);
    });
  // An upper bound: a creature that can block two lures obeys one of its two requirements, so the search may not stop early on it.
  const total =
    required.length + requiredBlockers.length + lureRequirements + specificTotal + needs.length;
  const requiredIds = new Set([...required, ...lures, ...needs.map((n) => n.attacker)]);
  const bound = new Set([...specific.keys()].map((k) => k.slice(0, k.indexOf('|'))));
  const supportingTargets = new Set(
    candidates.filter((c) => requiredBlockers.includes(c.blocker)).flatMap((c) => c.canBlock),
  );
  const relevant = candidates
    .filter(
      (c) =>
        requiredBlockers.includes(c.blocker) ||
        bound.has(c.blocker) ||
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
    const key = `${index}|${new Set(assignment.map((b) => b.blocker)).size}|${attackerRules
      .map((a) => assignment.filter((b) => b.attacker === a.attacker).length)
      .join(
        ',',
      )}|${requiredBlockers.filter((id) => assignment.some((b) => b.blocker === id)).length}|${specificMet(assignment)}|${needsMet(assignment).map(Number).join('')}`;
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
    // CR 509.1b: no more blockers than the limit lets block; the declarations with more are not counted.
    const full = room !== null && new Set(assignment.map((b) => b.blocker)).size >= room;
    // CR 509.1a: a creature blocks one attacker, or up to its limit ("can block an additional creature each combat"): every group of attackers it may block is tried.
    const cap = Math.min(
      blockLimitOf(state, getObject(state, candidate.blocker)),
      candidate.canBlock.length,
    );
    const choose = (from: number, count: number): void => {
      for (let i = from; i < candidate.canBlock.length; i++) {
        const attacker = candidate.canBlock[i];
        if (attacker === undefined) continue;
        if (assignment.filter((b) => b.attacker === attacker).length >= maxFor(attacker)) continue;
        assignment.push({ blocker: candidate.blocker, attacker });
        best(index + 1, assignment);
        if (!complete && count + 1 < cap) choose(i + 1, count + 1);
        assignment.pop();
        if (complete) return;
      }
    };
    if (!full) choose(0, 0);
    if (complete) return;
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
  const perBlocker = new Map<ObjectId, Set<ObjectId>>();
  const perAttacker = new Map<ObjectId, number>();
  for (const b of blocks) {
    const candidate = candidates.find((c) => c.blocker === b.blocker);
    if (!candidate) return 'That creature cannot block';
    seen.add(b.blocker);
    if (!candidate.canBlock.includes(b.attacker)) return 'That creature cannot block that attacker';
    // CR 509.1a: a creature blocks one attacker, or more with "can block an additional creature each combat"; never the same attacker twice.
    const blocking = perBlocker.get(b.blocker) ?? new Set<ObjectId>();
    if (blocking.has(b.attacker)) return 'A creature can block an attacker only once';
    blocking.add(b.attacker);
    perBlocker.set(b.blocker, blocking);
    if (blocking.size > blockLimitOf(state, getObject(state, b.blocker))) {
      return 'A creature can block only one attacker';
    }
    perAttacker.set(b.attacker, (perAttacker.get(b.attacker) ?? 0) + 1);
  }
  // CR 506.5, 509.1a: "~ can't block alone": the only creature declared as a blocker of the combat is one that has it.
  if (state.combat?.blocks.length === 0 && seen.size === 1) {
    const [soleBlocker] = seen;
    if (
      soleBlocker !== undefined &&
      hasRestriction(state, getObject(state, soleBlocker), 'cantBlockAlone')
    ) {
      return "That creature can't block alone";
    }
  }
  // CR 509.1b, 604.1 (Silent Arbiter): "No more than one creature can block each combat": the blockers of every defending player together.
  const room = blockersLeft(state, defender);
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
  // CR 509.1b, 702.111b: a creature with menace can't be blocked except by two or more creatures, and one that "can't be blocked except by three (six) or more creatures" needs that many.
  for (const [attacker, count] of perAttacker) {
    const need = minBlockersOf(state, getObject(state, attacker));
    if (count < need) {
      return need === 2
        ? 'A creature with menace needs two or more blockers'
        : `That attacker needs ${need} or more blockers`;
    }
  }
  // CR 509.1c (D-206): "must be blocked if able": the declaration obeys as many of these requirements as any legal declaration could. A player is never
  // required to pay a cost to block (CR 509.1c): the most requirements are counted among the creatures that block for free (`block-tax.ts`), so while
  // every blocker pays none binds, and a creature that alone pays ("Enchanted creature can't ... block unless its controller pays {3}") is left out.
  const taxes = blockTaxes(state);
  const free = taxes.any
    ? candidates.filter((c) => taxes.costOf(c.blocker).length === 0)
    : candidates;
  const needed = unmetBlockRequirements(state, free, blocks, room);
  if (needed) {
    return free.some((c) => hasRestriction(state, getObject(state, c.blocker), 'mustBlock'))
      ? 'A creature that must block if able must block'
      : free.some((c) => requiredAttackersOf(state, c.blocker).some((a) => c.canBlock.includes(a)))
        ? 'A creature that must block that attacker if able must block it'
        : free.some((c) =>
              c.canBlock.some((a) =>
                hasRestriction(state, getObject(state, a), 'mustBeBlockedByAll'),
              ),
            )
          ? 'Every creature able to block that attacker must block it'
          : 'A creature that must be blocked if able must be blocked';
  }
  // CR 509.1b, 509.1d (D-149): "creatures can't block unless their controller pays {1} for each of those creatures": the mana for the whole
  // declaration must be there (it is paid when the declaration is answered).
  if (!payableBlockTax(state, defender, [...seen])) {
    return 'You cannot pay the cost to block with that many creatures';
  }
  return null;
}

export { mustAttackWithOne, requiredAttackers } from './attack-requirements';
