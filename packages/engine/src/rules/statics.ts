/**
 * Static abilities of permanents (CR 604) that the engine reads outside `derive`: "You have no
 * maximum hand size." (CR 402.2), found on the battlefield permanents a player controls and on their emblems (CR 114.4), and "Damage isn't removed from this creature during
 * cleanup steps." (CR 514.2, D-192), read for one permanent. The ones
 * that change characteristics ("+N/+N", granted keywords) are applied by `rules/derive-statics.ts`.
 */
import type { StaticEffect } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { getObject, getSeat, opponentsOf } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { derive } from './derive';
import { printedAbilities } from './derive-statics';
import { emblemsOf } from './emblem';
import { libraryTopLookGranted } from './library-top-grant';
import { anyGrantsStatic, mayHaveStatic, permanentsThatMayHaveStatic } from './printed-statics';

/**
 * Whether the permanent has a static ability that says "Damage isn't removed from this creature during cleanup steps" (CR 514.2, D-192),
 * read from the abilities it has now (so "loses all abilities" turns it off, CR 613.1f). The cleanup step leaves its damage on it.
 */
export function keepsDamage(state: GameState, obj: GameObject): boolean {
  return (
    mayHaveStatic(state, obj, 'keepsDamage') &&
    derive(state, obj).abilities.some((a) => a.kind === 'static' && a.static.kind === 'keepsDamage')
  );
}

/** "Counters remain on ~ as it moves" (`keepsCounters`): the abilities it has now, in the zone it is in, so one that lost its abilities keeps nothing (CR 613.1f). */
export function keepsCounters(state: GameState, obj: GameObject): boolean {
  return derive(state, obj).abilities.some(
    (a) => a.kind === 'static' && a.static.kind === 'keepsCounters',
  );
}

/**
 * The maximum hand size of `seat` (CR 402.2), or null when they have none, so they discard nothing as cleanup begins (CR 514.1). It is seven
 * (`settings.maxHandSize`, or the seat's own `handSizeMax`) unless an effect changes it: "You have no maximum hand size" and "Your maximum hand size is
 * twenty" of the permanents the seat controls (read from their derived abilities, so a permanent that lost its abilities changes nothing), and "you have no
 * maximum hand size for the rest of the game" (`noMaxHandSizeForGame`). CR 613.11: an effect that changes a game rule is applied after the others, in
 * timestamp order, so the one with the latest timestamp decides. A static ability's effect has the timestamp of its permanent (CR 613.7a, `timestamp`);
 * an effect for the rest of the game has the one it got as it began (`noMaximumHandSizeAt`, 0 for one recorded without it). Several permanents that say the
 * same do the same as one.
 */
export function maximumHandSizeOf(state: GameState, seat: SeatId): number | null {
  const s = getSeat(state, seat);
  // CR 613.11: every effect on the maximum hand size, applied in timestamp order (equal timestamps in the order they are found here).
  const changes: { readonly at: number; readonly change: HandSizeChange }[] = [];
  if (s.noMaximumHandSize === true) {
    changes.push({ at: s.noMaximumHandSizeAt ?? 0, change: { set: null } });
  }
  // CR 402.2, 611.2a: "You have no maximum hand size until your next turn" (`playerNoMaxHandSize`), stamped when the effect was made.
  for (const effect of state.continuousEffects) {
    if (effect.change.kind !== 'playerNoMaxHandSize' || !(effect.players ?? []).includes(seat)) {
      continue;
    }
    changes.push({ at: effect.timestamp, change: { set: null } });
  }
  // CR 402.2, 613.1f (Nerd Rage): a permanent may have the ability from an Aura that gives it, which only its derived abilities show.
  const granted = anyGrantsStatic(state, 'noMaximumHandSize');
  for (const id of state.battlefield) {
    const obj = getObject(state, id);
    const controller = controllerOf(state, obj);
    const theirs = controller === seat;
    const none = mayHaveStatic(state, obj, 'noMaximumHandSize') || granted;
    const sized = theirs && mayHaveStatic(state, obj, 'maximumHandSize');
    const reduces = !theirs && mayHaveStatic(state, obj, 'opponentsMaximumHandSizeReduced');
    const reducesOwn = theirs && mayHaveStatic(state, obj, 'maximumHandSizeReduced');
    if (!none && !sized && !reduces && !reducesOwn) continue;
    for (const a of derive(state, obj).abilities) {
      if (a.kind !== 'static') continue;
      // "Players have no maximum hand size" (CR 402.2) is every player's; "You ..." and "Your maximum hand size is ..." are the controller's.
      if (a.static.kind === 'noMaximumHandSize' && (theirs || a.static.everyPlayer === true))
        changes.push({ at: obj.timestamp, change: { set: null } });
      else if (theirs && a.static.kind === 'maximumHandSize') {
        changes.push({ at: obj.timestamp, change: { set: a.static.size } });
      } else if (theirs && a.static.kind === 'maximumHandSizeReduced') {
        // CR 402.2 (Thought Eater): the controller's own maximum is smaller.
        changes.push({ at: obj.timestamp, change: { less: a.static.amount } });
      } else if (!theirs && a.static.kind === 'opponentsMaximumHandSizeReduced') {
        // CR 102.2: an opponent of the controller, not a teammate and not a player who has left.
        if (opponentsOf(state, controller).includes(seat)) {
          changes.push({ at: obj.timestamp, change: { less: a.static.amount } });
        }
      }
    }
  }
  // CR 114.4 (Mordenkainen): an emblem's static ability works from the command zone; the emblem is its owner's, in their command zone (CR 114.2), and has the timestamp it got as it
  // was made (CR 613.7a).
  for (const id of emblemsOf(state)) {
    const obj = getObject(state, id);
    if (obj.owner !== seat) continue;
    for (const a of printedAbilities(state, obj)) {
      if (a.kind !== 'static') continue;
      if (a.static.kind === 'noMaximumHandSize') {
        changes.push({ at: obj.timestamp, change: { set: null } });
      } else if (a.static.kind === 'maximumHandSize') {
        changes.push({ at: obj.timestamp, change: { set: a.static.size } });
      }
    }
  }
  let max: number | null = s.handSizeMax ?? state.settings.maxHandSize;
  for (const { change } of changes.sort((a, b) => a.at - b.at)) {
    if ('set' in change) max = change.set;
    else if (max !== null) max = Math.max(0, max - change.less);
  }
  return max;
}

/** One effect on a maximum hand size (CR 402.2): a new maximum (null: none), or a smaller one. */
type HandSizeChange = { readonly set: number | null } | { readonly less: number };

/**
 * CR 305.2 (Lands), D-125: how many lands `seat` can play in a turn. One, plus what the effects of this turn
 * add for the active player (`turn.extraLandDrops`), plus `count` for each battlefield permanent with "You may play an additional
 * land on each of your turns" that the seat controls, or any permanent when the ability says each player
 * (CR 305.2: continuous effects may increase this number, and several add up). It is read from the derived
 * abilities, so a permanent that lost its abilities adds nothing. Whether a land may be played now compares
 * this with the lands already played (CR 305.2a); only the active player ever plays one (CR 305.3).
 */
export function landPlaysAllowed(state: GameState, seat: SeatId): number {
  let allowed = 1 + (seat === state.turn.activeSeat ? state.turn.extraLandDrops : 0);
  for (const obj of permanentsThatMayHaveStatic(state, 'additionalLandDrops')) {
    for (const a of derive(state, obj).abilities) {
      if (a.kind !== 'static' || a.static.kind !== 'additionalLandDrops') continue;
      if (controllerOf(state, obj) === seat || a.static.eachPlayer === true)
        allowed += a.static.count;
    }
  }
  return allowed;
}

/**
 * CR 701.25a (Surveil), 604.1: how many more cards than the surveil says `seat` looks at each time they surveil: `count` for each battlefield permanent they control with "You may look at an
 * additional two cards each time you surveil" (Enhanced Surveillance); several add up. Read from the derived abilities, so a permanent that lost its abilities adds nothing.
 */
export function surveilExtraLook(state: GameState, seat: SeatId): number {
  let extra = 0;
  for (const id of state.battlefield) {
    const obj = getObject(state, id);
    if (controllerOf(state, obj) !== seat || !mayHaveStatic(state, obj, 'surveilLookAdditional')) {
      continue;
    }
    for (const a of derive(state, obj).abilities) {
      if (a.kind === 'static' && a.static.kind === 'surveilLookAdditional') extra += a.static.count;
    }
  }
  return extra;
}

/**
 * CR 701.38d (Vote), 604.1 (Tivit, Seller of Secrets): how many more votes than one `seat` may cast in a vote: one for each battlefield permanent they control with "While voting, you may
 * vote an additional time", so two of them make three votes in all. Read from the derived abilities, so a permanent that lost its abilities adds none.
 */
export function extraVotes(state: GameState, seat: SeatId): number {
  let extra = 0;
  for (const id of state.battlefield) {
    const obj = getObject(state, id);
    if (controllerOf(state, obj) !== seat || !mayHaveStatic(state, obj, 'extraVote')) continue;
    for (const a of derive(state, obj).abilities) {
      if (a.kind === 'static' && a.static.kind === 'extraVote') extra += 1;
    }
  }
  return extra;
}

/**
 * CR 701.55c (The Valeyard: "If an opponent would face a villainous choice, they face that choice an additional time"): how many more times than once `seat` faces a choice now,
 * one for each battlefield permanent an opponent of theirs controls with that text. Read from the derived abilities, so a permanent that lost its abilities adds none.
 */
export function extraVillainousChoices(state: GameState, seat: SeatId): number {
  let extra = 0;
  for (const id of state.battlefield) {
    const obj = getObject(state, id);
    if (controllerOf(state, obj) === seat) continue;
    if (!mayHaveStatic(state, obj, 'extraVillainousChoice')) continue;
    for (const a of derive(state, obj).abilities) {
      if (a.kind === 'static' && a.static.kind === 'extraVillainousChoice') extra += 1;
    }
  }
  return extra;
}

/**
 * CR 401.5 (Library), D-125: the top card of the library of `seat` that `viewer` (the player themselves when left out) may see now. The player may look at it
 * when they control a battlefield permanent that says "You may look at the top card of your library any time", and every player may see it while a permanent
 * their owner controls says "Play with the top card of your library revealed" (`revealTopOfLibrary`). Several do the same as one. Read from the derived
 * abilities, so a permanent that lost its abilities gives nothing. While a spell is being cast or an ability activated, a top card that changed since the
 * transaction began stays hidden until it is done (CR 401.5): the top card is shown only when it is the one that was on top at the start.
 */
export function topCardVisibleTo(
  state: GameState,
  seat: SeatId,
  viewer: SeatId = seat,
): ObjectId | null {
  const top = getSeat(state, seat).library[0];
  if (top === undefined) return null;
  const kinds: readonly StaticEffect['kind'][] =
    viewer === seat ? ['lookAtTopOfLibrary', 'revealTopOfLibrary'] : ['revealTopOfLibrary'];
  // Gwenom, Remorseless (CR 401.5, 611.2a): an effect "until end of turn, you may look at the top card of your library any time" (`grantPlayFromLibraryTop`).
  const allowed =
    (viewer === seat && libraryTopLookGranted(state, seat)) ||
    kinds.some((kind) =>
      permanentsThatMayHaveStatic(state, kind).some(
        (obj) =>
          controllerOf(state, obj) === seat &&
          derive(state, obj).abilities.some(
            (a) =>
              a.kind === 'static' &&
              a.static.kind === kind &&
              // "As long as ~ is attached to a creature, you may look at ...": the condition is read now, for the controller of the permanent.
              (a.condition === undefined ||
                evaluateCondition(state, a.condition, { controller: seat, source: obj.id })),
          ),
      ),
    );
  if (!allowed) return null;
  // CR 401.5: the new top card of a library that changed during a cast or an activation is not revealed yet.
  if (state.casting !== null && getSeat(state.casting.snapshot, seat).library[0] !== top) {
    return null;
  }
  return top;
}

/**
 * CR 604.1, 702.170a, 702.170f (Fblthp, Lost on the Range): whether `seat` controls a battlefield permanent with a static ability of `kind` that has no parameters ("The top card of your
 * library has plot", "You may plot nonland cards from the top of your library"). Read from the derived abilities, so a permanent that lost its abilities gives nothing; several do the
 * same as one.
 */
export function controlsStatic(
  state: GameState,
  seat: SeatId,
  kind: 'topCardHasPlotOfManaCost' | 'plotFromTopOfLibrary',
): boolean {
  return permanentsThatMayHaveStatic(state, kind).some(
    (obj) =>
      controllerOf(state, obj) === seat &&
      derive(state, obj).abilities.some((a) => a.kind === 'static' && a.static.kind === kind),
  );
}
