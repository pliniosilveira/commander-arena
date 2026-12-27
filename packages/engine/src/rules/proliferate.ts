/**
 * "Proliferate" (CR 701.34a, D-149): the controller of the resolving spell or ability chooses any number of permanents and/or players that
 * have a counter, then gives each chosen one additional counter of each kind it already has. The permanents are every permanent on the
 * battlefield with a counter, whoever controls it; the players are those with a counter (poison, energy or experience: the counters the engine keeps on a
 * player). They are chosen with a `choosePermanent` decision of purpose `proliferate` (the answer may be empty); with nothing that has
 * a counter nobody is asked and nothing happens. The counters are put by the controller (CR 122.6, 122.6a), so "whenever you put one or
 * more +1/+1 counters" counts them, and a Saga given a lore counter reaches its next chapter (CR 714.2b).
 */

import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat, patchObject } from '../state/ops';
import type { GameState, Instruction, ResolutionContext, SeatState } from '../state/types';
import { bonusCounters, counterBonuses } from './counter-bonus';
import { blocks, counterBlockers } from './counter-prevention';
import { asOneEvent } from './counter-together';
import type { OrderFlow } from './damage-order';
import { gainEnergy } from './energy';
import { giveExperienceCounters, givePoisonCounters } from './player-counters';
import { gainRadCounters } from './rad';
import { done, type StepOutcome } from './step-outcome';

type ProliferateInstruction = Extract<Instruction, { kind: 'proliferate' }>;

/** Whether the counters of an object include one of any kind. */
function hasCounter(counters: Readonly<Record<string, number>>): boolean {
  return Object.values(counters).some((n) => n > 0);
}

/** Whether a player has a counter of any kind: poison, energy, experience or rad counters (CR 122.1, 701.34a). */
function hasPlayerCounter(s: SeatState): boolean {
  return s.poison > 0 || (s.energy ?? 0) > 0 || (s.experience ?? 0) > 0 || (s.rad ?? 0) > 0;
}

/** The permanents on the battlefield that have a counter, oldest first, and the players who have a counter (poison, energy, experience or rad). */
export function proliferateCandidates(state: GameState): {
  readonly permanents: readonly ObjectId[];
  readonly players: readonly SeatId[];
} {
  return {
    permanents: state.battlefield.filter((id) => {
      const obj = state.objects[id];
      return obj !== undefined && hasCounter(obj.counters);
    }),
    players: state.seats.filter((s) => !s.hasLost && hasPlayerCounter(s)).map((s) => s.id),
  };
}

export function runProliferate(
  state: GameState,
  res: ResolutionContext,
  instruction: ProliferateInstruction,
  flow: OrderFlow,
): StepOutcome {
  if (instruction.chosen === null) {
    const { permanents, players } = proliferateCandidates(state);
    // `moved` is what this proliferate gave counters to (CR 701.34a): nothing here.
    // CR 701.34a: with nothing that has a counter the player still proliferates ("whenever you proliferate" triggers).
    if (permanents.length === 0 && players.length === 0) {
      const none: GameEvent = {
        kind: 'proliferated',
        seat: res.controller,
        source: res.object,
        objects: [],
        players: [],
      };
      return { ...done(state, [none]), lastMoved: [] };
    }
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat: res.controller,
        source: res.object,
        purpose: 'proliferate',
        min: 0,
        max: permanents.length,
        legal: permanents,
        players,
      },
    };
  }
  let next = state;
  const events: GameEvent[] = [];
  const given: ObjectId[] = [];
  // CR 608.2c (Ripples of Potential): "permanents that had a counter put on them this way": those that got at least one counter now (`moved` after the proliferate).
  const counted: ObjectId[] = [];
  const blockers = counterBlockers(state);
  const bonuses = counterBonuses(state);
  for (const id of instruction.chosen) {
    const obj = next.objects[id];
    // A permanent that left the battlefield or lost its counters while the choice was made is not given any (CR 701.34a).
    if (obj === undefined || obj.zone !== 'battlefield' || !hasCounter(obj.counters)) continue;
    const counters = { ...obj.counters };
    for (const [counter, n] of Object.entries(obj.counters)) {
      if (n <= 0) continue;
      // D-380 (CR 122.6, 101.2): a permanent that can't have counters of a kind is not given one of it.
      if (blocks(next, blockers, obj, counter)) continue;
      const put = bonusCounters(next, bonuses, obj, counter, 1, res.controller);
      if (put === 0) continue;
      counters[counter] = n + put;
      events.push({ kind: 'counterAdded', object: id, counter, count: put, by: res.controller });
      if (!counted.includes(id)) counted.push(id);
    }
    next = patchObject(next, id, { counters });
    given.push(id);
  }
  const poisoned: SeatId[] = [];
  for (const seat of instruction.players) {
    const s = getSeat(next, seat);
    if (s.hasLost || !hasPlayerCounter(s)) continue;
    // CR 701.34a: one more counter of each kind the player already has.
    if (s.poison > 0) {
      // CR 614.1a (Winding Constrictor): the player gets a poison counter, which an effect of theirs makes more.
      const gave = givePoisonCounters(next, seat, 1, res.controller);
      next = gave.state;
      events.push(...gave.events);
    }
    if ((s.energy ?? 0) > 0) {
      // CR 122.1, 614.1a: the player gets an energy counter, which the energy replacement effects change (`rules/energy.ts`); a question comes back with nothing changed.
      const got = gainEnergy(next, seat, 1, flow, res.object, res.controller);
      if (got.kind === 'asked') return { state, events: [], front: [], needs: got.decision };
      next = got.state;
      events.push(...got.events);
    }
    if ((s.experience ?? 0) > 0) {
      const gave = giveExperienceCounters(next, seat, 1, res.controller);
      next = gave.state;
      events.push(...gave.events);
    }
    if ((s.rad ?? 0) > 0) {
      // CR 122.1i, 701.34a: one more rad counter.
      const gave = gainRadCounters(next, seat, 1, res.controller);
      next = gave.state;
      events.push(...gave.events);
    }
    poisoned.push(seat);
  }
  events.unshift({
    kind: 'proliferated',
    seat: res.controller,
    source: res.object,
    objects: given,
    players: poisoned,
  });
  // CR 701.34a, 603.2c: the counters of proliferate are put at once.
  return { ...done(next, asOneEvent(events)), lastMoved: counted };
}
