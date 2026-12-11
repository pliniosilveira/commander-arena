/**
 * Rad counters (CR 728, 122.1i): a kind of counter a player can have (`SeatState.rad`, absent until the player first gets one).
 *
 * The inherent triggered ability of CR 728.1 belongs to no object, as the monarch's do (`rules/monarch.ts`): "At the beginning of each player's precombat main phase, if that
 * player has one or more rad counters, that player mills a number of cards equal to the number of rad counters they have. For each nonland card milled this way, that player loses
 * 1 life and removes one rad counter from themselves." It has no source and is controlled by the active player, who is the player whose phase it is. `findRadTriggers` makes it a
 * pending trigger when that step begins (CR 603.2), for any number of seats: each player with rad counters triggers it on their own turn. The intervening "if" is checked as it
 * triggers; as it resolves a player who no longer has a counter mills nothing (CR 603.4). `radiate` is its effect.
 */

import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat, patchSeat } from '../state/ops';
import type { GameState, PendingTrigger, TriggeredAbility } from '../state/types';
import { controllerOf } from './control';
import { playerCountersExtra } from './counter-bonus';
import { derive } from './derive';
import { loseLifeOf } from './effect-support';
import { gainLife } from './life-gain';
import { millCards } from './mill';
import { mayHaveStatic } from './printed-statics';

/** CR 728.1: the effect of the inherent ability; the player is the one whose precombat main phase it is (the controller, the active player). */
export const RAD_ABILITY: TriggeredAbility = {
  kind: 'triggered',
  trigger: { kind: 'step', step: 'main1', whose: 'you' },
  effect: { kind: 'resolveRadiation', player: { kind: 'you' } },
};

/** The text the inherent rad ability shows on the stack: CR 728.1. */
export const RAD_TEXT: Readonly<Record<'radiation', string>> = {
  radiation:
    "At the beginning of each player's precombat main phase, if that player has one or more rad counters, that player mills a number of cards equal to the number of rad counters they have. For each nonland card milled this way, that player loses 1 life and removes one rad counter from themselves.",
};

/** The rad counters `seat` has now (CR 122.1i): 0 for a player who never got one. */
export function radOf(state: GameState, seat: SeatId): number {
  return getSeat(state, seat).rad ?? 0;
}

/** `seat` puts `amount` more rad counters on themselves (CR 122.1i); nothing for an amount of 0 or less. */
export function gainRadCounters(
  state: GameState,
  seat: SeatId,
  amount: number,
): { readonly state: GameState; readonly events: GameEvent[] } {
  if (amount <= 0) return { state, events: [] };
  const had = radOf(state, seat);
  // CR 614.1a (Winding Constrictor): "you get that many plus one of each of those kinds of counters instead".
  const to = had + amount + playerCountersExtra(state, seat, amount);
  return {
    state: patchSeat(state, seat, { rad: to }),
    events: [{ kind: 'radChanged', seat, from: had, to }],
  };
}

/** `seat` loses `amount` of their rad counters, no more than they have (CR 122.1i); an empty result for a player with none. */
export function loseRadCounters(
  state: GameState,
  seat: SeatId,
  amount: number,
): { readonly state: GameState; readonly events: GameEvent[]; readonly removed: number } {
  const had = radOf(state, seat);
  const removed = Math.min(had, Math.max(0, amount));
  if (removed === 0) return { state, events: [], removed: 0 };
  return {
    state: patchSeat(state, seat, { rad: had - removed }),
    events: [{ kind: 'radChanged', seat, from: had, to: had - removed }],
    removed,
  };
}

/**
 * CR 728.1a, 614.1a (Strong, the Brutish Thespian): a permanent `seat` controls that says "You gain life rather than lose life from radiation" (`radiationGainsLife`), read from the abilities it
 * has after the layers; null when there is none, so the life is lost.
 */
function radiationGainsLifeSource(state: GameState, seat: SeatId): ObjectId | null {
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    if (!mayHaveStatic(state, obj, 'radiationGainsLife')) continue;
    if (
      derive(state, obj).abilities.some(
        (a) => a.kind === 'static' && a.static.kind === 'radiationGainsLife',
      )
    ) {
      return id;
    }
  }
  return null;
}

/**
 * CR 728.1: the effect of the inherent ability for `seat`. The cards are milled all at once (one `milled` event), as many as the player can; then for each nonland card milled
 * (read as it is in the graveyard) the player loses 1 life and removes one rad counter from themselves, no more counters than they have.
 */
export function radiate(
  input: GameState,
  seat: SeatId,
): { readonly state: GameState; readonly events: GameEvent[] } {
  const counters = radOf(input, seat);
  if (counters <= 0) return { state: input, events: [] };
  const milled = millCards(input, seat, counters);
  let state = milled.state;
  const events: GameEvent[] = [...milled.events];
  const cards = milled.events.flatMap((e) => (e.kind === 'milled' ? e.objects : []));
  const nonland = cards.filter((id) => {
    const card = state.objects[id];
    return card !== undefined && !derive(state, card).types.includes('land');
  }).length;
  // CR 728.1a, 614.1a (Strong): the life is gained, 1 for each nonland card, in place of lost; with no choice to make (the order of two life gain replacements is the default one here).
  const gainer = radiationGainsLifeSource(state, seat);
  for (let i = 0; i < nonland; i += 1) {
    if (gainer !== null) {
      const gained = gainLife(state, seat, 1, { answers: [], used: 0, ask: false }, gainer);
      if (gained.kind === 'gained') {
        state = gained.state;
        events.push(...gained.events);
      }
      continue;
    }
    const lost = loseLifeOf(state, seat, 1);
    state = lost.state;
    events.push(...lost.events);
  }
  const removed = loseRadCounters(state, seat, nonland);
  return { state: removed.state, events: [...events, ...removed.events] };
}

/**
 * The inherent rad ability (CR 728.1, 122.1i) that the events trigger: the precombat main phase of a player who has rad counters begins. One pending trigger, controlled by that
 * player (the active player), whose effect names no source.
 */
export function findRadTriggers(state: GameState, events: readonly GameEvent[]): PendingTrigger[] {
  const found: PendingTrigger[] = [];
  for (const e of events) {
    if (e.kind !== 'stepBegan' || e.step !== 'precombatMain') continue;
    const seat = getSeat(state, e.seat);
    if (seat.hasLost || (seat.rad ?? 0) <= 0) continue;
    found.push({
      source: null,
      inherent: 'radiation',
      controller: e.seat,
      abilityIndex: -1,
      ability: RAD_ABILITY,
      subject: null,
    });
  }
  return found;
}
