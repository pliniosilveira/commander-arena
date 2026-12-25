/**
 * "Starting with you, each player may choose an artifact or enchantment you don't control. Destroy each permanent chosen this way." (`eachPlayerChoosesDestroy`, Druid of Purification,
 * issue 105; CR 101.4, 608.2d, 701.8). Every player still in the game, in turn order starting with the controller of the effect, is asked in turn (a `choosePermanent` decision of purpose
 * 'effect', none allowed) which permanent the filter matches they choose, nothing being asked of a player with no candidate; the question is asked again for the next player once an
 * answer is in. When the last has chosen every permanent chosen is destroyed together (`destroy` of the objects `moved` names).
 * `controllersMayExile` (Disorienting Choice) uses the same instruction with `mayExile`: the players who control the chosen permanents pick which of them to exile.
 */
import type { ObjectFilter } from '../ast/types';
import type { ObjectId } from '../ids';
import { nextInt } from '../rng';
import type { GameEvent } from '../state/events';
import { objectsInZone, playerToLeftOf, playerToRightOf } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { controllerOf } from './control';
import { gainControlOfEach } from './control-effects';
import { counterBonuses } from './counter-bonus';
import { counterBlockers } from './counter-prevention';
import { putCountersOn } from './counter-put';
import { hasKeyword } from './keywords';
import { greatestAmong } from './sacrifice-choice';
import { matchesFilter } from './select';
import { done, type StepOutcome } from './step-outcome';

type ChooseEachInstruction = Extract<Instruction, { kind: 'chooseEach' }>;

/** The permanents on the battlefield the filter matches, read from the controller of the effect: what any player may choose (CR 608.2d). */
export function chooseEachCandidates(
  state: GameState,
  res: ResolutionContext,
  filter: ObjectFilter,
): ObjectId[] {
  const scoped = { ...filter, zone: 'battlefield' as const };
  return objectsInZone(state, 'battlefield').filter((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      matchesFilter(state, obj, scoped, { controller: res.controller, source: res.source })
    );
  });
}

/** Every permanent chosen is destroyed (or, for `controllersMayExile`, exiled) together: the objects `moved` names, which the instruction sets to the choices. */
function finish(
  state: GameState,
  chosen: readonly ObjectId[],
  exile = false,
  atRandom = false,
): StepOutcome {
  if (chosen.length === 0) return done(state);
  // CR 608.2d, 701.8 (Chaos Defiler, ruling 2022-10-07): "Destroy one of them chosen at random": the seeded generator picks one, among those that can be destroyed when some can.
  let picked = chosen;
  if (atRandom) {
    const destroyable = chosen.filter((id) => {
      const obj = state.objects[id];
      return obj !== undefined && !hasKeyword(state, obj, 'indestructible');
    });
    const pool = destroyable.length > 0 ? destroyable : chosen;
    const [index, rng] = nextInt(state.rng, pool.length);
    state = { ...state, rng };
    picked = pool.slice(index, index + 1);
  }
  return {
    ...done(
      state,
      [],
      [
        {
          kind: 'effect',
          effect: exile
            ? { kind: 'exile', objects: { kind: 'moved' } }
            : { kind: 'destroy', objects: { kind: 'moved' } },
        },
      ],
    ),
    lastMoved: picked,
  };
}

/**
 * `eachPlayerGainsChosenFromRight` (Inniaz, the Gale Force; CR 101.4, 608.2d, 613.1b): for each player of `seats`, in turn, the controller of the effect chooses one permanent the
 * filter matches that the player to that player's right controls (a `choosePermanent` decision, none asked when there is none); then every choice is given to the player it was chosen
 * for at once, so the permanents are the ones controlled when the choices were made. `eachPlayerChoosesFromNext` (Order of Succession) is the same with `fromNext`: each player
 * of `seats` chooses their own, from the next player that way.
 */
function runTakeFromRight(
  state: GameState,
  res: ResolutionContext,
  ins: ChooseEachInstruction,
): StepOutcome {
  const takes = ins.takes ?? [];
  const [asked] = ins.seats;
  if (ins.chosen !== null && asked !== undefined) {
    const [object] = ins.chosen;
    const next = object === undefined ? takes : [...takes, { taker: asked, object }];
    return done(state, [], [{ ...ins, seats: ins.seats.slice(1), takes: next, chosen: null }]);
  }
  if (asked === undefined) {
    const changed = gainControlOfEach(
      state,
      takes.map((t) => [t.object, t.taker] as const),
    );
    return done(changed.state, changed.events);
  }
  const neighbour =
    ins.fromNext === 'left' ? playerToLeftOf(state, asked) : playerToRightOf(state, asked);
  const legal = chooseEachCandidates(state, res, ins.filter).filter((id) => {
    const obj = state.objects[id];
    return obj !== undefined && neighbour !== null && controllerOf(state, obj) === neighbour;
  });
  if (asked === neighbour || legal.length === 0) {
    return done(state, [], [{ ...ins, seats: ins.seats.slice(1) }]);
  }
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'choosePermanent',
      seat: ins.fromNext === undefined ? res.controller : asked,
      source: res.object,
      purpose: 'effect',
      min: 1,
      max: 1,
      legal,
    },
  };
}

/**
 * `eachPlayerChoosesCounter` (Eye of Doom; CR 101.4, 608.2d, 122.1): each player of `seats`, in turn, chooses one permanent the filter matches (none asked when there is none), knowing
 * the choices before; then each puts one `counter` on the permanent they chose, the counters going on together, so a permanent chosen by several players gets one from each.
 */
function runChooseCounter(
  state: GameState,
  res: ResolutionContext,
  ins: ChooseEachInstruction,
  counter: string,
): StepOutcome {
  const takes = ins.takes ?? [];
  const [asked] = ins.seats;
  if (ins.chosen !== null && asked !== undefined) {
    const [object] = ins.chosen;
    const next = object === undefined ? takes : [...takes, { taker: asked, object }];
    return done(state, [], [{ ...ins, seats: ins.seats.slice(1), takes: next, chosen: null }]);
  }
  const legal = asked === undefined ? [] : chooseEachCandidates(state, res, ins.filter);
  if (asked !== undefined && legal.length > 0) {
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat: asked,
        source: res.object,
        purpose: 'effect',
        min: 1,
        max: 1,
        legal,
        counter,
      },
    };
  }
  // CR 122.6: the replacements and prohibitions are read before any counter goes on.
  const blockers = counterBlockers(state);
  const bonuses = counterBonuses(state);
  let next = state;
  const events: GameEvent[] = [];
  for (const { taker, object } of takes) {
    const put = putCountersOn(state, next, object, counter, 1, taker, blockers, bonuses);
    next = put.state;
    events.push(...put.events);
  }
  return done(next, events);
}

export function runChooseEach(
  state: GameState,
  res: ResolutionContext,
  ins: ChooseEachInstruction,
): StepOutcome {
  if (ins.fromRight === true) return runTakeFromRight(state, res, ins);
  if (ins.counter !== undefined) return runChooseCounter(state, res, ins, ins.counter);
  // An answer is in: it joins the choices (a permanent chosen twice counts once), and the next player is asked.
  if (ins.chosen !== null) {
    const picked = [...ins.picked, ...ins.chosen.filter((id) => !ins.picked.includes(id))];
    return done(state, [], [{ ...ins, seats: ins.seats.slice(1), picked, chosen: null }]);
  }
  const [asked] = ins.seats;
  if (ins.mayExile !== undefined) {
    // CR 608.2d, 101.4 (`controllersMayExile`): "its controller may exile it": each player who controls some of the chosen permanents, in turn order, picks which of them to exile (none to all),
    // knowing the picks before; then the permanents picked are exiled together. A permanent that is no longer there, or no longer theirs, is not offered.
    if (asked === undefined) return finish(state, ins.picked, true);
    const legal = ins.mayExile.filter((id) => {
      const obj = state.objects[id];
      return obj?.zone === 'battlefield' && controllerOf(state, obj) === asked;
    });
    if (legal.length === 0) return done(state, [], [{ ...ins, seats: ins.seats.slice(1) }]);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat: asked,
        source: res.object,
        purpose: 'effect',
        min: 0,
        max: legal.length,
        legal,
      },
    };
  }
  if (ins.perOpponent === true) {
    // CR 608.2d (`chooseOnePerOpponentDestroy`): the controller chooses one permanent for each opponent; an opponent with none to choose from is passed over.
    if (asked === undefined) return finish(state, ins.picked, false, ins.atRandom === true);
    const theirs = chooseEachCandidates(state, res, ins.filter).filter((id) => {
      const obj = state.objects[id];
      return obj !== undefined && controllerOf(state, obj) === asked;
    });
    // CR 608.2d, 208.1 (Highcliff Felidar): "a creature with the greatest power among creatures that player controls": only the tied ones of that opponent's.
    const legal =
      ins.greatest === undefined || theirs.length === 0
        ? theirs
        : greatestAmong(state, theirs, ins.greatest);
    if (legal.length === 0) return done(state, [], [{ ...ins, seats: ins.seats.slice(1) }]);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat: res.controller,
        source: res.object,
        purpose: 'effect',
        min: 1,
        max: 1,
        legal,
      },
    };
  }
  const legal = chooseEachCandidates(state, res, ins.filter);
  // Nobody is left to ask, or there is nothing to choose: what was chosen is destroyed.
  if (asked === undefined || legal.length === 0) return finish(state, ins.picked);
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'choosePermanent',
      seat: asked,
      source: res.object,
      purpose: 'effect',
      min: 0,
      max: 1,
      legal,
    },
  };
}
