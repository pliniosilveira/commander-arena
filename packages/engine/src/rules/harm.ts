/**
 * The harm record (issue 624): what each player has done to each other player so far, read from the events of every action. It is public
 * information (every player saw the damage, the removal and the discards happen) and changes no rule: the AI reads it from the view to tell
 * which opponent has made the game hardest for it.
 *
 * Who did it:
 * - damage: the controller of its source (CR 120.1), combat or not, to the player or to a permanent of the player;
 * - a permanent that left its controller's battlefield (destroyed, exiled, bounced, sacrificed, put into a library) or changed controller: the
 *   controller of the spell or ability that was resolving (CR 608.2), or the player who gained control (CR 110.2);
 * - a discard: the controller of the spell or ability that was resolving.
 * Nothing is recorded for what a player does to themselves, nor for what no spell or ability caused (a creature that dies of combat damage
 * is the damage; discarding to hand size is no one's doing).
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameObject, GameState, HarmRecord } from '../state/types';
import { controllerOf } from './control';

const NONE: HarmRecord = { damage: 0, removed: 0, discarded: 0 };

/** The key of `GameState.harm`: what `by` did to `to`. */
export function harmKey(to: SeatId, by: SeatId): string {
  return `${to}:${by}`;
}

/** `after` with the harm of `events` (the events of one action applied to `before`) added to its record. */
export function recordHarm(
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
): GameState {
  const cause = causeOf(before, after);
  const add: Record<string, HarmRecord> = {};
  const note = (to: SeatId | null, by: SeatId | null, part: keyof HarmRecord, n: number) => {
    if (to === null || by === null || to === by || n <= 0) return;
    const key = harmKey(to, by);
    const row = add[key] ?? after.harm?.[key] ?? NONE;
    add[key] = { ...row, [part]: row[part] + n };
  };
  for (const e of events) {
    if (e.kind === 'damageDealt') {
      const victim = e.to.kind === 'player' ? e.to.seat : seatOf(before, after, e.to.id);
      note(victim, seatOf(before, after, e.source), 'damage', e.amount);
    } else if (
      e.kind === 'zoneChanged' &&
      e.fromZone === 'battlefield' &&
      e.toZone !== 'battlefield'
    ) {
      note(seatOf(before, after, e.from), cause, 'removed', 1);
    } else if (e.kind === 'controlChanged') {
      note(e.from, e.to, 'removed', 1);
    } else if (e.kind === 'discarded') {
      note(e.seat, cause, 'discarded', 1);
    }
  }
  if (Object.keys(add).length === 0) return after;
  return { ...after, harm: { ...after.harm, ...add } };
}

/**
 * The player whose spell or ability did what the action did: the controller of the resolution under way before it (an answer to a choice of
 * that resolution), or of the top of the stack that the action resolved, or of a resolution that began in it and waits on a choice.
 */
function causeOf(before: GameState, after: GameState): SeatId | null {
  if (before.resolution !== null) return before.resolution.controller;
  const top = before.stack[before.stack.length - 1];
  if (top !== undefined && !after.stack.includes(top)) {
    const obj = before.objects[top];
    if (obj) return controllerOf(before, obj);
  }
  return after.resolution?.controller ?? null;
}

/** Who controlled the object `id` when it acted or was acted on: as it was before the action, or as it was last known. */
function seatOf(before: GameState, after: GameState, id: ObjectId): SeatId | null {
  const obj: GameObject | undefined =
    before.objects[id] ?? after.lki[id]?.object ?? after.objects[id];
  if (obj === undefined) return null;
  return before.objects[id] ? controllerOf(before, obj) : controllerOf(after, obj);
}
