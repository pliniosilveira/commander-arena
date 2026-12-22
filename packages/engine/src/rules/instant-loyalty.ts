/**
 * "Until end of turn, you may activate loyalty abilities of Jace planeswalkers you control on any player's turn any time you could cast an instant." (Jace's Machinations;
 * CR 606.3, 611.2a, 611.2c): a continuous effect of the game state that lets the players it named activate the loyalty abilities of some planeswalkers whenever they have
 * priority for the rest of the turn. The players are fixed as the effect begins; the planeswalkers are read as each activation is checked, with that player as "you".
 * Only the timing changes: `activate-legality.ts` still applies one loyalty ability of each permanent a turn (CR 606.3) and the locks of CR 101.2.
 *
 * The static form, "You may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant." (the emblem of Teferi, Temporal
 * Archmage; `instantSpeedLoyalty`), is read by the same check: from the permanents on the battlefield after the layers and from the emblems in the command zone (CR 114.4).
 */
import type { Ability, Effect, ObjectFilter } from '../ast/types';
import type { SeatId } from '../ids';
import { allocateTimestamp } from '../state/ops';
import type { ChosenTarget, GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { printedAbilities } from './derive-statics';
import { emblemsOf } from './emblem';
import { effectEnd } from './player-flash';
import { anyGrantsStatic, mayHaveStatic } from './printed-statics';
import { matchesFilter, resolvePlayers, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

type Node = Extract<Effect, { kind: 'grantInstantSpeedLoyalty' }>;

export function runGrantInstantSpeedLoyalty(
  state: GameState,
  node: Node,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const seats = resolvePlayers(state, node.player, ctx, targets);
  if (seats.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  return done({
    ...stamped,
    continuousEffects: [
      ...stamped.continuousEffects,
      {
        id: `ce${timestamp}`,
        timestamp,
        objects: [],
        players: seats,
        until: effectEnd(stamped, node.duration, ctx.controller),
        change: { kind: 'playerInstantSpeedLoyalty', planeswalkers: node.planeswalkers },
      },
    ],
  });
}

/**
 * CR 606.3: whether an effect of the game lets `seat` activate a loyalty ability of `obj` at any time they have priority, not only at the timing of a sorcery: one that named
 * the player, whose planeswalkers `obj` matches as it is now (with the player as "you"), or a static `instantSpeedLoyalty` of an object `seat` controls.
 */
export function instantSpeedLoyaltyPermitted(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): boolean {
  const byEffect = state.continuousEffects.some(
    (e) =>
      e.change.kind === 'playerInstantSpeedLoyalty' &&
      (e.players ?? []).includes(seat) &&
      matchesFilter(state, obj, e.change.planeswalkers, { controller: seat, source: obj.id }),
  );
  return byEffect || staticPermits(state, seat, obj);
}

/** The filters of the `instantSpeedLoyalty` statics among `abilities`. */
function filtersIn(abilities: readonly Ability[]): ObjectFilter[] {
  const out: ObjectFilter[] = [];
  for (const a of abilities) {
    if (a.kind === 'static' && a.static.kind === 'instantSpeedLoyalty') {
      out.push(a.static.planeswalkers);
    }
  }
  return out;
}

/**
 * CR 606.3, 604.1, 114.4: a static `instantSpeedLoyalty` of a permanent `seat` controls (its abilities after the layers, so one that lost them has none, CR 613.1f) or of an
 * emblem `seat` controls (it works from the command zone), whose planeswalkers `obj` matches (read for `seat` as "you", with the object with the ability as the source).
 */
function staticPermits(state: GameState, seat: SeatId, obj: GameObject): boolean {
  const granted = anyGrantsStatic(state, 'instantSpeedLoyalty');
  for (const id of state.battlefield) {
    const holder = state.objects[id];
    if (
      holder === undefined ||
      (!granted && !mayHaveStatic(state, holder, 'instantSpeedLoyalty'))
    ) {
      continue;
    }
    if (controllerOf(state, holder) !== seat) continue;
    for (const f of filtersIn(derive(state, holder).abilities)) {
      if (matchesFilter(state, obj, f, { controller: seat, source: holder.id })) return true;
    }
  }
  for (const id of emblemsOf(state)) {
    const emblem = state.objects[id];
    if (emblem === undefined || controllerOf(state, emblem) !== seat) continue;
    for (const f of filtersIn(printedAbilities(state, emblem))) {
      if (matchesFilter(state, obj, f, { controller: seat, source: emblem.id })) return true;
    }
  }
  return false;
}
