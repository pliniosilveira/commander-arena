/**
 * "Creatures entering don't cause abilities to trigger." (Hushwing Gryff, Torpor Orb; CR 603.2, 603.6a, 604.1): the static `entersDontTrigger`. While a permanent has it, an ability
 * whose event is a permanent entering (`entersBattlefield`, `entersBatch`, `landfall`, whoever controls the ability) does not see the entering of a permanent the filter matches. The
 * permanent is looked at as it is on the battlefield, with the continuous effects (a noncreature artifact animated as it enters counts), and replacement effects and "as ... enters"
 * are not abilities that trigger. A permanent that has the ability applies to the entries that happen while it is on the battlefield: with those entering at the same time as it
 * (itself included), and not to one that entered before it did. With `abilitiesOfOpponents` ("Permanents entering don't
 * cause abilities of permanents your opponents control to trigger") the ability stops only the abilities of permanents an opponent of its controller controls; who
 * controls the permanent that enters does not matter, and abilities that are not of a permanent (of a card in a graveyard, an emblem) trigger as usual.
 */
import type { StaticEffect } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic, permanentsThatMayHaveStatic } from './printed-statics';
import { matchesFilter } from './select';
import { objectOrLki } from './source-info';

type EntersDontTrigger = Extract<StaticEffect, { kind: 'entersDontTrigger' }>;

const KIND = 'entersDontTrigger';

/** The permanents that enter in `events[index]` or after it, in the same event: an unbroken run of `simultaneous` entries. */
function sameTime(events: readonly GameEvent[], index: number): Set<ObjectId> {
  const out = new Set<ObjectId>();
  for (const e of events.slice(index)) {
    if (e.kind !== 'zoneChanged' || e.toZone !== 'battlefield') break;
    out.add(e.to);
    if (e.simultaneous !== true) break;
  }
  return out;
}

/**
 * Whether the entering of `entering`, the event `events[index]`, causes no ability to trigger. `abilityOf` is the controller of the permanent whose ability is asked about
 * (absent for an ability that is not of a permanent): a static with `abilitiesOfOpponents` stops only the abilities of permanents its controller's opponents control.
 */
export function entryDoesNotTrigger(
  state: GameState,
  entering: ObjectId,
  events: readonly GameEvent[],
  index: number,
  abilityOf?: SeatId,
): boolean {
  // The permanents that left after this entry were there for it (CR 603.6a, 603.10a): their abilities as they last were.
  const departed = events.slice(index + 1).flatMap((e) => {
    if (e.kind !== 'zoneChanged' || e.fromZone !== 'battlefield') return [];
    const known = state.lki[e.from];
    return known === undefined
      ? []
      : [{ id: e.from, object: known.object, abilities: known.abilities }];
  });
  const present = permanentsThatMayHaveStatic(state, KIND);
  if (present.length === 0 && !departed.some((d) => mayHaveStatic(state, d.object, KIND))) {
    return false;
  }
  const together = sameTime(events, index);
  const later = new Set<ObjectId>();
  for (const e of events.slice(index + 1)) {
    if (e.kind === 'zoneChanged' && e.toZone === 'battlefield' && !together.has(e.to)) {
      later.add(e.to);
    } else if (e.kind === 'tokenCreated') later.add(e.object);
  }
  const object = objectOrLki(state, entering);
  if (object === null) return false;
  const sources = [
    ...present.map((o) => ({
      id: o.id,
      controller: controllerOf(state, o),
      abilities: derive(state, o).abilities,
    })),
    ...departed.map((d) => ({
      id: d.id,
      controller: d.object.controller, // stored controller: frozen as it left
      abilities: d.abilities,
    })),
  ];
  return sources.some(
    (source) =>
      !later.has(source.id) &&
      source.abilities.some(
        (a) =>
          a.kind === 'static' &&
          a.static.kind === KIND &&
          ((a.static as EntersDontTrigger).abilitiesOfOpponents !== true ||
            (abilityOf !== undefined && abilityOf !== source.controller)) &&
          matchesFilter(state, object, (a.static as EntersDontTrigger).filter, {
            controller: source.controller,
            source: source.id,
          }),
      ),
  );
}
