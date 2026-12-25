/**
 * Enlist (CR 702.154): "As this creature attacks, you may tap up to one untapped creature you control that you didn't choose to attack with and that either has haste or has been
 * under your control continuously since this turn began. When you do, this creature gets +X/+0 until end of turn, where X is the tapped creature's power." Its static half is an
 * optional cost of attacking (CR 702.154b, 508.1g): each attacker with the keyword is asked, as the attackers are chosen and after the exert questions, which creature to tap
 * (`rules/combat-flow.ts`, a `choosePermanent` decision of purpose 'enlist'). The creature is tapped when the costs of attacking are paid (CR 508.1h), the attacker remembers it
 * (`AttackerState.enlisted`, read by "if it enlisted a creature this combat", CR 702.154c) and an `enlisted` event makes the linked ability trigger (CR 607.2h, "When you do").
 * The keyword is read from the derived abilities of the creature (CR 604.1), so a creature that lost its abilities cannot enlist.
 */
import type { ObjectId, SeatId } from '../ids';
import type { AttackTarget } from '../state/combat-types';
import type { GameEvent } from '../state/events';
import { patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { isSummoningSick } from './mana-abilities';
import { unmaskBeforeTap } from './masked';

/** One declared attacker with its enlist answer: `undefined` until asked, `null` for none (CR 702.154a: "up to one"), else the creature tapped. */
export interface EnlistAttack {
  readonly attacker: ObjectId;
  readonly target: AttackTarget;
  readonly enlist?: ObjectId | null;
}

/** Whether the creature has an enlist ability now (CR 702.154a): read from its derived abilities. */
export function hasEnlist(state: GameState, attacker: ObjectId): boolean {
  const obj = state.objects[attacker];
  if (obj === undefined || obj.zone !== 'battlefield') return false;
  return derive(state, obj).abilities.some(
    (a) => a.kind === 'keyword' && a.keyword.kind === 'enlist',
  );
}

/**
 * The creatures `seat` may tap for the enlist ability of an attacker (CR 702.154a): untapped creatures they control that they did not choose to attack with, that have haste or have
 * been under their control since the turn began (CR 302.6: summoning sickness), and that no other attacker's enlist ability taps (a creature is tapped once, CR 702.154d).
 */
export function enlistCandidates(
  state: GameState,
  seat: SeatId,
  attacks: readonly EnlistAttack[],
): ObjectId[] {
  const attacking = new Set(attacks.map((a) => a.attacker));
  const taken = new Set(attacks.flatMap((a) => (a.enlist == null ? [] : [a.enlist])));
  return Object.values(state.objects)
    .filter(
      (obj) =>
        obj.zone === 'battlefield' &&
        !obj.tapped &&
        !attacking.has(obj.id) &&
        !taken.has(obj.id) &&
        controllerOf(state, obj) === seat &&
        derive(state, obj).types.includes('creature') &&
        !isSummoningSick(state, obj),
    )
    .map((obj) => obj.id);
}

/** CR 508.1f, 508.1h: the creatures chosen to enlist are tapped as the cost of attacking is paid; nothing else is declared here. Used to see what mana is left for the cost of attacking. */
export function tapEnlisted(
  state: GameState,
  seat: SeatId,
  attacks: readonly EnlistAttack[],
): { state: GameState; events: GameEvent[] } {
  let next = state;
  const events: GameEvent[] = [];
  for (const a of attacks) {
    const id = a.enlist;
    if (id == null || next.objects[id]?.zone !== 'battlefield' || next.objects[id]?.tapped)
      continue;
    next = unmaskBeforeTap(next, [id], events);
    next = patchObject(next, id, { tapped: true });
    events.push({ kind: 'tapped', object: id, by: seat });
  }
  return { state: next, events };
}

/**
 * The declaration's enlists, once the attackers are declared (CR 702.154a): each creature chosen is tapped, the attacker remembers it (`AttackerState.enlisted`) and an `enlisted`
 * event is made for the ability linked to the keyword (CR 607.2h), after the declaration's own events. A creature that is no longer there or is tapped is not enlisted.
 */
export function applyEnlists(
  state: GameState,
  seat: SeatId,
  attacks: readonly EnlistAttack[],
): { state: GameState; events: GameEvent[] } {
  let next = state;
  const events: GameEvent[] = [];
  for (const a of attacks) {
    const id = a.enlist;
    if (id == null) continue;
    const obj = next.objects[id];
    if (obj === undefined || obj.zone !== 'battlefield') continue;
    if (!obj.tapped) {
      next = unmaskBeforeTap(next, [id], events);
      next = patchObject(next, id, { tapped: true });
      events.push({ kind: 'tapped', object: id, by: seat });
    }
    const combat = next.combat;
    if (combat !== null) {
      next = {
        ...next,
        combat: {
          ...combat,
          attackers: combat.attackers.map((c) =>
            c.object === a.attacker ? { ...c, enlisted: id } : c,
          ),
        },
      };
    }
    events.push({ kind: 'enlisted', seat, object: a.attacker, enlisted: id });
  }
  return { state: next, events };
}
