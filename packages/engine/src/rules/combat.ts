/**
 * Combat: declaring attackers and blockers, planning and dealing combat damage (CR 506-511).
 *
 * Damage assignment follows CR 510.1 as amended by the Foundations update: an attacker blocked by
 * several creatures divides its damage among them as its controller chooses (CR 510.1c); lethal
 * damage matters only for trample (CR 702.19b), where any nonzero deathtouch damage counts as lethal
 * (CR 702.2c). First strike and double strike add a first damage step (CR 510.4).
 */

import type { ObjectId, SeatId } from '../ids';
import type {
  AttackTarget,
  DamageAssignment,
  DamageChoice,
  DamageRecipient,
} from '../state/combat-types';
import type { GameEvent } from '../state/events';
import { getObject, patchObject } from '../state/ops';
import type { AttackerState, CombatState, GameObject, GameState } from '../state/types';
import { recordAttacks } from './attack-random-opponent';
import { controllerOf } from './control';
import { asOneEvent } from './counter-together';
import {
  type Dealt,
  dealDamageAsking,
  gainTalliedLife,
  lethalDamageTo,
  lifelinkTally,
} from './damage';
import type { Asked, OrderFlow } from './damage-order';
import { attackedTarget, defenderRecord } from './defending';
import { derive } from './derive';
import { hasKeyword } from './keywords';
import { unmaskBeforeTap } from './masked';
import { hasRestriction } from './restrictions';
import { orderForShields } from './shield-contest';

export type DamageStep = 'firstStrike' | 'regular';

export interface DamagePlan {
  /** Assignments with no choice: unblocked attackers, single blockers, blockers hitting attackers. */
  readonly auto: readonly DamageAssignment[];
  /** Assignments the active player must decide (CR 510.1c, 702.19b). */
  readonly choices: readonly DamageChoice[];
}

function liveCreature(state: GameState, id: ObjectId): GameObject | null {
  const obj = state.objects[id];
  if (obj?.zone !== 'battlefield') return null;
  return derive(state, obj).types.includes('creature') ? obj : null;
}

/** CR 508.1f-k: tap the attackers (unless vigilance, CR 702.20b) and record the combat. */
export function declareAttackers(
  input: GameState,
  seat: SeatId,
  attacks: readonly { attacker: ObjectId; target: AttackTarget }[],
  hadToAttack: readonly ObjectId[] = [],
): { state: GameState; events: GameEvent[] } {
  let state = input;
  const events: GameEvent[] = [];
  // CR 508.1d, 701.15b: the creatures that had to attack, read by the caller before the declaration taps any of them (`requiredAttackers`).
  const required = new Set(hadToAttack);
  for (const a of attacks) {
    const obj = getObject(state, a.attacker);
    if (!hasKeyword(state, obj, 'vigilance') && !obj.tapped) {
      state = unmaskBeforeTap(state, [a.attacker], events);
      state = patchObject(state, a.attacker, { tapped: true });
      events.push({ kind: 'tapped', object: a.attacker, by: seat, attacker: true });
    }
  }
  if (attacks.length === 0) return { state: { ...state, combat: null }, events };
  const combat: CombatState = {
    attackers: attacks.map((a) => ({
      object: a.attacker,
      target: a.target,
      blocked: false,
      ...(required.has(a.attacker) ? { hadToAttack: true as const } : {}),
      // CR 508.5 (D-200): the defending player of an attacker of a planeswalker or battle is who controls or protects it as it is declared.
      ...(a.target.kind === 'permanent' ? defenderRecord(state, a.target) : {}),
    })),
    blocks: [],
    firstStrikers: null,
  };
  // D-151: "attacks for the first time each turn" reads how many times each creature was declared as an attacker this turn.
  state = {
    ...state,
    turnLog: {
      ...state.turnLog,
      attacked: [...state.turnLog.attacked, ...attacks.map((a) => a.attacker)],
      // CR 508.1: the player who declares the attackers is the one who attacked with them (issue 279).
      attackedWith: [
        ...state.turnLog.attackedWith,
        ...attacks.map((a) => ({
          object: a.attacker,
          seat,
          // Neyali, Suns' Vanguard: whether it was a token is kept, as a token ceases to exist (CR 111.7, 704.5d) once it has left the battlefield.
          ...(state.objects[a.attacker]?.token ? { token: true as const } : {}),
        })),
      ],
      // CR 508.6 (D-269): only an attack on a player is an attack on that player; one on a planeswalker or a battle is not.
      attackedPlayers: [
        ...state.turnLog.attackedPlayers,
        ...attacks.flatMap((a) =>
          a.target.kind === 'player' ? [{ attacker: a.attacker, player: a.target.seat }] : [],
        ),
      ],
    },
  };
  // CR 508.6: what the combat phase attacked, for "a player this creature didn't attack during your last combat".
  state = recordAttacks(
    state,
    seat,
    attacks.flatMap((a) =>
      a.target.kind === 'player' ? [{ object: a.attacker, player: a.target.seat }] : [],
    ),
  );
  events.push({
    kind: 'attackersDeclared',
    seat,
    attackers: attacks.map((a) => ({ object: a.attacker, target: a.target })),
  });
  return { state: { ...state, combat }, events };
}

/**
 * CR 509.1g-h: blockers become blocking; an attacker with a blocker becomes blocked. The declaration is an event with no blockers too: the creatures no one blocks are
 * unblocked (CR 509.1h), which "attack you and aren't blocked" reads.
 */
export function declareBlockers(
  state: GameState,
  seat: SeatId,
  blocks: readonly { blocker: ObjectId; attacker: ObjectId }[],
): { state: GameState; events: GameEvent[] } {
  const combat = state.combat;
  if (!combat) return { state, events: [] };
  const blocked = new Set(blocks.map((b) => b.attacker));
  const attackers: AttackerState[] = combat.attackers.map((a) =>
    blocked.has(a.object) ? { ...a, blocked: true } : a,
  );
  return {
    state: { ...state, combat: { ...combat, attackers, blocks: [...combat.blocks, ...blocks] } },
    events: [{ kind: 'blockersDeclared', seat, blocks }],
  };
}

function attackersInCombat(state: GameState): AttackerState[] {
  return (state.combat?.attackers ?? []).filter((a) => liveCreature(state, a.object) !== null);
}

/** Blocking creatures still in combat, with the attacker each blocks (CR 506.4). */
function blocksInCombat(state: GameState): { blocker: ObjectId; attacker: ObjectId }[] {
  const attackers = new Set(attackersInCombat(state).map((a) => a.object));
  return (state.combat?.blocks ?? []).filter(
    (b) => liveCreature(state, b.blocker) !== null && attackers.has(b.attacker),
  );
}

function hasFirstOrDoubleStrike(state: GameState, obj: GameObject): boolean {
  return hasKeyword(state, obj, 'firstStrike') || hasKeyword(state, obj, 'doubleStrike');
}

/**
 * The blocking creatures still in combat (CR 509.1g): every declared blocker on the battlefield that is a creature, whether or not the creature it blocks is still in
 * combat (one that blocks nothing assigns no damage, CR 510.1d, but is still a blocking creature).
 */
function blockingCreatures(state: GameState): ObjectId[] {
  return [...new Set((state.combat?.blocks ?? []).map((b) => b.blocker))].filter(
    (id) => liveCreature(state, id) !== null,
  );
}

/** The attacking and blocking creatures that have first strike or double strike right now (CR 510.4). */
export function firstStrikersNow(state: GameState): ObjectId[] {
  const ids = [...attackersInCombat(state).map((a) => a.object), ...blockingCreatures(state)];
  return ids.filter((id) => hasFirstOrDoubleStrike(state, getObject(state, id)));
}

/** CR 510.4: does the combat phase get a first-strike damage step? Checked as damage begins. */
export function needsFirstStrikeStep(state: GameState): boolean {
  return firstStrikersNow(state).length > 0;
}

/** Records who had first strike or double strike as the first damage step begins (CR 510.4). */
export function beginFirstStrikeStep(state: GameState): GameState {
  const combat = state.combat;
  if (!combat) return state;
  return { ...state, combat: { ...combat, firstStrikers: firstStrikersNow(state) } };
}

function eligible(state: GameState, obj: GameObject, step: DamageStep): boolean {
  const combat = state.combat;
  if (step === 'firstStrike') return hasFirstOrDoubleStrike(state, obj);
  // The regular step after a first-strike step: creatures that had neither at the first step, plus
  // creatures that currently have double strike (CR 510.4). With no first-strike step: everyone.
  if (!combat || combat.firstStrikers === null) return true;
  return !combat.firstStrikers.includes(obj.id) || hasKeyword(state, obj, 'doubleStrike');
}

function recipientOf(state: GameState, target: AttackTarget): DamageRecipient | null {
  // CR 800.4e (Multiplayer rules): combat damage that would be assigned to a player who has left the game isn't assigned.
  if (target.kind === 'player') {
    return state.seats[target.seat]?.hasLost ? null : { kind: 'player', seat: target.seat };
  }
  const obj = state.objects[target.object];
  return obj && obj.zone === 'battlefield' ? { kind: 'object', id: target.object } : null;
}

/**
 * CR 510.1a, 609.4: the combat damage a creature assigns: its power, or its toughness when an effect says it assigns combat damage equal to its toughness rather than its power ("Each creature
 * you control assigns combat damage equal to its toughness rather than its power"). It is the amount assigned only: power and toughness themselves are unchanged. Zero or less assigns none.
 */
function combatDamageOf(state: GameState, obj: GameObject): number {
  // CR 510.1a: "~ assigns no combat damage this turn" (Ophidian): it assigns none, though its power is what it was.
  if (hasRestriction(state, obj, 'assignsNoCombatDamage')) return 0;
  const derived = derive(state, obj);
  return hasRestriction(state, obj, 'assignsDamageByToughness')
    ? (derived.toughness ?? 0)
    : (derived.power ?? 0);
}

/** CR 510.1: what each creature assigns now, and which assignments need a decision. */
export function buildDamagePlan(state: GameState, step: DamageStep): DamagePlan {
  const auto: DamageAssignment[] = [];
  const choices: DamageChoice[] = [];
  const blocks = blocksInCombat(state);

  for (const attacker of attackersInCombat(state)) {
    const obj = getObject(state, attacker.object);
    if (!eligible(state, obj, step)) continue;
    const power = combatDamageOf(state, obj);
    if (power <= 0) continue; // CR 510.1a
    // CR 506.4, 506.4c (D-200): an attacker whose planeswalker or battle was removed from combat attacks nothing and deals no damage to it.
    const attacked = attackedTarget(state, attacker);
    const target = attacked === null ? null : recipientOf(state, attacked);
    const blockers = blocks.filter((b) => b.attacker === attacker.object).map((b) => b.blocker);
    // CR 510.1b, 510.1c: "you may have that creature assign its combat damage as though it weren't blocked": a blocked creature whose controller may choose it is asked, whoever or
    // whatever blocks it (a blocked creature whose blockers all left combat too, which would assign nothing).
    const unblockedChoice =
      attacker.blocked &&
      target !== null &&
      hasRestriction(state, obj, 'mayAssignDamageAsUnblocked');

    if (!attacker.blocked) {
      // CR 510.1b: an unblocked creature assigns its damage to what it is attacking.
      if (target) auto.push({ source: attacker.object, to: target, amount: power });
      continue;
    }
    const trample = hasKeyword(state, obj, 'trample');
    if (unblockedChoice) {
      const deathtouchNow = hasKeyword(state, obj, 'deathtouch');
      choices.push({
        source: attacker.object,
        power,
        deathtouch: deathtouchNow,
        trample,
        blockers: blockers.map((id) => ({
          object: id,
          lethal: lethalDamageTo(state, getObject(state, id), deathtouchNow),
        })),
        tramplesOver: trample ? target : null,
        asUnblocked: target,
      });
      continue;
    }
    if (blockers.length === 0) {
      // CR 702.19d: a blocked trampler with no blockers left assigns everything to what it attacks.
      if (trample && target) auto.push({ source: attacker.object, to: target, amount: power });
      continue;
    }
    const deathtouch = hasKeyword(state, obj, 'deathtouch');
    const lethal = blockers.map((id) => ({
      object: id,
      lethal: lethalDamageTo(state, getObject(state, id), deathtouch),
    }));
    const single = lethal[0];
    if (blockers.length === 1 && single && (!trample || power <= single.lethal)) {
      // CR 510.1c: exactly one blocker gets all of it (a trampler with no excess has no choice either).
      auto.push({
        source: attacker.object,
        to: { kind: 'object', id: single.object },
        amount: power,
      });
      continue;
    }
    choices.push({
      source: attacker.object,
      power,
      deathtouch,
      trample,
      blockers: lethal,
      tramplesOver: trample ? target : null,
    });
  }

  // CR 510.1d: a blocker assigns all its damage to the creature it blocks; one that blocks several ("can block an additional creature each combat") divides it among them as
  // its controller chooses, a choice of its own controller (`chooser`).
  const byBlocker = new Map<ObjectId, ObjectId[]>();
  for (const b of blocks)
    byBlocker.set(b.blocker, [...(byBlocker.get(b.blocker) ?? []), b.attacker]);
  for (const [blockerId, attackerIds] of byBlocker) {
    const obj = getObject(state, blockerId);
    if (!eligible(state, obj, step)) continue;
    const power = combatDamageOf(state, obj);
    if (power <= 0) continue;
    const [only] = attackerIds;
    if (attackerIds.length === 1 && only !== undefined) {
      auto.push({ source: blockerId, to: { kind: 'object', id: only }, amount: power });
      continue;
    }
    const deathtouch = hasKeyword(state, obj, 'deathtouch');
    choices.push({
      source: blockerId,
      power,
      deathtouch,
      trample: false,
      blockers: attackerIds.map((id) => ({
        object: id,
        lethal: lethalDamageTo(state, getObject(state, id), deathtouch),
      })),
      tramplesOver: null,
      chooser: controllerOf(state, obj),
    });
  }
  return { auto, choices };
}

/** Returns an error message, or null when the chosen division is legal (CR 510.1e, 702.19b). */
export function validateAssignments(
  choices: readonly DamageChoice[],
  assignments: readonly DamageAssignment[],
): string | null {
  for (const a of assignments) {
    if (!choices.some((c) => c.source === a.source)) return 'That creature has no choice to make';
    if (!Number.isInteger(a.amount) || a.amount < 0) return 'Damage must be a whole number';
  }
  for (const choice of choices) {
    const mine = assignments.filter((a) => a.source === choice.source);
    // CR 510.1b, 510.1c ("as though it weren't blocked"): all of the damage to what the creature attacks, as an unblocked creature would assign it, or none of it to there.
    const asUnblocked = choice.asUnblocked;
    if (
      asUnblocked !== undefined &&
      mine.length > 0 &&
      mine.every((a) => sameRecipient(a.to, asUnblocked)) &&
      mine.reduce((sum, a) => sum + a.amount, 0) === choice.power
    ) {
      continue;
    }
    // A blocked creature whose blockers all left combat assigns nothing by the usual rules (CR 510.1c).
    if (choice.blockers.length === 0 && mine.length === 0) continue;
    if (mine.reduce((sum, a) => sum + a.amount, 0) !== choice.power) {
      return `Assign exactly ${choice.power} damage from each creature`;
    }
    const toBlockers = new Map<ObjectId, number>();
    let toTarget = 0;
    for (const a of mine) {
      if (
        a.to.kind === 'object' &&
        choice.blockers.some((b) => b.object === (a.to as { id: ObjectId }).id)
      ) {
        const id = (a.to as { id: ObjectId }).id;
        toBlockers.set(id, (toBlockers.get(id) ?? 0) + a.amount);
      } else if (choice.tramplesOver && sameRecipient(a.to, choice.tramplesOver)) {
        toTarget += a.amount;
      } else {
        return 'Damage can only go to the blockers, or with trample to what the creature attacks';
      }
    }
    // CR 702.19b: excess goes past the blockers only once every blocker has been assigned lethal.
    if (toTarget > 0) {
      const allLethal = choice.blockers.every((b) => (toBlockers.get(b.object) ?? 0) >= b.lethal);
      if (!allLethal) return 'Assign lethal damage to every blocker before trampling over';
    }
  }
  return null;
}

function sameRecipient(a: DamageRecipient, b: DamageRecipient): boolean {
  return a.kind === 'player'
    ? b.kind === 'player' && a.seat === b.seat
    : b.kind === 'object' && a.id === b.id;
}

/** CR 510.2: all assigned combat damage is dealt simultaneously. */
export function dealCombatDamage(
  input: GameState,
  assignments: readonly DamageAssignment[],
  flow: OrderFlow,
): Dealt | Asked {
  let state = input;
  const events: GameEvent[] = [];
  // CR 702.15b, 702.15e: a creature with lifelink that deals damage to several recipients at once (a trampler, a creature blocked by two) gains its controller life once.
  const tally = lifelinkTally();
  // CR 615.7: where two or more creatures would deal damage to a shielded recipient, its player chooses which damage the shield prevents, by the order they are dealt in.
  const ordered = orderForShields(input, assignments, true, flow);
  if (ordered.kind === 'asked') return ordered;
  for (const a of ordered.batch) {
    if (a.amount <= 0) continue;
    // D-191: an event whose prevention effects can be applied in an order that matters asks first; nothing of the batch has been dealt
    // then (the caller deals it all again with the answer), so the batch stays simultaneous and no trigger is collected in the middle of it.
    const r = dealDamageAsking(state, a.source, a.to, a.amount, true, flow, tally);
    if (r.kind === 'asked') return r;
    state = r.state;
    events.push(...r.events);
  }
  const gained = gainTalliedLife(state, tally, flow);
  if (gained.kind === 'asked') return gained;
  return {
    kind: 'dealt',
    state: gained.state,
    // CR 510.2, 603.2c: the counters the combat damage put are put at once, too.
    events: [...asOneEvent(removedAtOnce(events)), ...gained.events],
  };
}

/**
 * CR 510.2, 120.3c, 120.3h: the combat damage is dealt at once, so the counters it removes from one permanent (loyalty, defense) come off in one event, however many creatures dealt
 * it: "whenever one or more loyalty counters are removed" triggers once, for the total (ruling of 2019-05-03 on Chandra, Fire Artisan). Each `dealDamage` reports its own removal, so
 * the removals of the same kind from the same permanent are added into the first of them.
 */
function removedAtOnce(events: readonly GameEvent[]): GameEvent[] {
  const out: GameEvent[] = [];
  const first = new Map<string, number>();
  for (const e of events) {
    if (e.kind !== 'counterRemoved' || e.by !== undefined) {
      out.push(e);
      continue;
    }
    const key = `${e.object}\u0000${e.counter}`;
    const at = first.get(key);
    const earlier = at === undefined ? undefined : out[at];
    if (at !== undefined && earlier?.kind === 'counterRemoved') {
      out[at] = { ...earlier, count: earlier.count + e.count };
      continue;
    }
    first.set(key, out.length);
    out.push(e);
  }
  return out;
}

/** The combat phase ends: everything is removed from combat (CR 511.3). */
export function endCombat(state: GameState): GameState {
  return state.combat === null ? state : { ...state, combat: null };
}
