/**
 * "Sacrifice a <filter>" as an instruction of a resolving effect (CR 701.21, 608.2d). The legal set
 * is computed by the engine; the controller chooses (`choosePermanent`) unless no more candidates
 * exist than are needed.
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { derive } from './derive';
import { manaValueOfCost } from './mana-value';
import { controlledCandidates, sacrificeCandidates } from './sacrifice';
import { recordTogether } from './simultaneous';
import { done, type StepOutcome } from './step-outcome';

/** CR 701.21: the instructions that sacrifice each of `ids`. */
export function sacrificeInstructions(
  ids: readonly ObjectId[],
  seat?: SeatId,
  exploiter?: ObjectId,
): Instruction[] {
  return ids.map((object) => ({
    kind: 'sacrifice' as const,
    object,
    ...(seat === undefined ? {} : { seat }),
    ...(exploiter === undefined ? {} : { exploiter }),
  }));
}

/**
 * "The greatest power among creatures they control" (D-135), or with `least` the smallest ("the least power", CR 701.21a): of the candidates, those whose value of the stat is the largest
 * (smallest) among them, as `derive` gives it now; the player chooses among the tied ones (CR 608.2d). A candidate with no such value (a
 * noncreature has no power) is left out; with none that has one nothing is left.
 */
export function greatestAmong(
  state: GameState,
  ids: readonly ObjectId[],
  stat: 'power' | 'toughness' | 'manaValue',
  extreme: 'greatest' | 'least' = 'greatest',
): ObjectId[] {
  const valued = ids.flatMap((id) => {
    const obj = state.objects[id];
    if (obj === undefined) return [];
    const d = derive(state, obj);
    const value = stat === 'manaValue' ? manaValueOfCost(d.manaCost, obj) : d[stat];
    return value === null ? [] : [{ id, value }];
  });
  const values = valued.map((v) => v.value);
  const top = extreme === 'greatest' ? Math.max(...values) : Math.min(...values);
  return valued.filter((v) => v.value === top).map((v) => v.id);
}

/** CR 107.1a: `of` divided by `divisor`, rounded as the text says (a fraction is never left). */
function fractionOf(
  of: number,
  fraction: { readonly divisor: number; readonly round: 'up' | 'down' },
): number {
  return fraction.round === 'up'
    ? Math.ceil(of / fraction.divisor)
    : Math.floor(of / fraction.divisor);
}

/**
 * CR 608.2d: "sacrifice a <filter>". With no more candidates than needed the engine chooses (and
 * says so); with none nothing happens; otherwise the controller chooses among the legal ones.
 */
export function runChooseSacrifice(
  state: GameState,
  res: ResolutionContext,
  instruction: Extract<Instruction, { kind: 'chooseSacrifice' }>,
): StepOutcome {
  // D-110: the player who sacrifices, when it is not the controller ("defending player sacrifices").
  const seat = instruction.seat ?? res.controller;
  const chosenEvent = (objects: readonly ObjectId[], automatic: boolean): GameEvent => ({
    kind: 'permanentsChosen',
    seat,
    source: res.object,
    objects,
    purpose: 'sacrifice',
    automatic,
  });
  // CR 101.4: the choice of one of several players who sacrifice together is held until the last has chosen; then all are sacrificed at once.
  // `couldnt` (Plaguecrafter, "each player who can't"): no permanent the player controls matched, so they had nothing to sacrifice; it is recorded in `thisWay`.
  const proceed = (
    chosen: readonly ObjectId[],
    events: readonly GameEvent[],
    couldnt = false,
  ): StepOutcome => {
    const group = instruction.together;
    // D-283 (CR 603.10a): what is sacrificed together is recorded before the first moves.
    if (group === undefined) {
      const together = recordTogether(
        state,
        sacrificeInstructions(chosen, instruction.seat, instruction.exploiter),
      );
      return {
        ...done(together.state, events, together.instructions),
        ...(couldnt
          ? { thisWay: { couldntSacrifice: [seat] } }
          : chosen.length > 0
            ? { thisWay: { sacrificedBy: [seat] } }
            : {}),
      };
    }
    const held = [
      ...group.held,
      { seat, objects: chosen, ...(couldnt ? { couldnt: true as const } : {}) },
    ];
    const next = group.later[0];
    if (next === undefined) {
      const together = recordTogether(
        state,
        held.flatMap((h) => sacrificeInstructions(h.objects, h.seat)),
      );
      const couldntSeats = held.flatMap((h) => (h.couldnt === true ? [h.seat] : []));
      const sacrificedSeats = held.flatMap((h) =>
        h.couldnt !== true && h.objects.length > 0 ? [h.seat] : [],
      );
      return {
        ...done(together.state, events, together.instructions),
        ...(couldntSeats.length > 0 || sacrificedSeats.length > 0
          ? {
              thisWay: {
                ...(couldntSeats.length > 0 ? { couldntSacrifice: couldntSeats } : {}),
                ...(sacrificedSeats.length > 0 ? { sacrificedBy: sacrificedSeats } : {}),
              },
            }
          : {}),
      };
    }
    return done(state, events, [
      {
        ...instruction,
        seat: next,
        chosen: null,
        together: { later: group.later.slice(1), held },
      },
    ]);
  };
  if (instruction.chosen !== null) {
    return proceed(instruction.chosen, [chosenEvent(instruction.chosen, false)]);
  }
  // CR 608.2d, 701.21a (Slaughter the Strong): "chooses any number of creatures they control with total power 4 or less, then sacrifices all other creatures they control": the
  // player chooses the ones to keep among all the creatures they control; with none there is nothing to choose.
  if (
    instruction.keepPowerAtMost !== undefined ||
    instruction.keepCountAtMost !== undefined ||
    instruction.keepCountExactly !== undefined
  ) {
    const all = controlledCandidates(state, seat, res.source, instruction.filter);
    if (all.length === 0) return proceed([], []);
    // CR 608.2d (Magus of the Balance): a player with no more than the number to keep keeps them all and chooses nothing.
    if (instruction.keepCountExactly !== undefined && all.length <= instruction.keepCountExactly) {
      return proceed([], []);
    }
    const powers: Record<ObjectId, number> = {};
    for (const id of all) {
      const obj = state.objects[id];
      powers[id] = obj === undefined ? 0 : (derive(state, obj).power ?? 0);
    }
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat,
        source: res.object,
        purpose: 'keep',
        min: instruction.keepCountExactly ?? 0,
        max: Math.min(
          all.length,
          instruction.keepCountExactly ?? instruction.keepCountAtMost ?? all.length,
        ),
        legal: all,
        ...(instruction.keepPowerAtMost === undefined
          ? {}
          : { maxTotalPower: instruction.keepPowerAtMost, powers }),
      },
    };
  }
  const candidates = sacrificeCandidates(
    state,
    seat,
    res.source,
    instruction.filter,
    res.sacrificed,
    res.legalTargets,
    res.triggerSubject,
  );
  // CR 603.2c, 400.7 (Descendants' Fury): "sacrifice one of them" is one of the creatures that dealt the damage, as long as each is still the permanent that did.
  const namedByTrigger =
    instruction.fromTriggerSources === true
      ? candidates.filter((id) => res.triggerCards?.includes(id) === true)
      : candidates;
  // CR 510.2 (Witch-king of Angmar): "that dealt combat damage to you this turn": the turn log says which sources dealt combat damage to the controller of the ability.
  const named =
    instruction.dealtCombatDamageToYou === true
      ? namedByTrigger.filter((id) =>
          state.turnLog.combatDamaged.some((d) => d.source === id && d.player === res.controller),
        )
      : namedByTrigger;
  const legal =
    instruction.greatest !== undefined
      ? greatestAmong(state, named, instruction.greatest)
      : instruction.least !== undefined
        ? greatestAmong(state, named, instruction.least, 'least')
        : named;
  if (legal.length === 0) return proceed([], [], true);
  // CR 107.1a, 701.21a, 608.2d (Legate Lanius): "a tenth of the creatures they control, rounded up": the number is a fraction of what THIS player controls that matches, so it
  // differs from player to player; a player is made to sacrifice that many, or all they can when fewer can be.
  const count =
    instruction.fractionOfOwn === undefined
      ? instruction.count
      : fractionOf(
          controlledCandidates(state, seat, res.source, instruction.filter).length,
          instruction.fractionOfOwn,
        );
  if (count <= 0 && instruction.anyNumber !== true) return proceed([], []);
  // D-135: "any number": the player chooses none, some or all of the candidates, even when there is only one.
  // D-187: "one or more": at least one of them.
  if (instruction.anyNumber === true) {
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat,
        source: res.object,
        purpose: 'sacrifice',
        min: instruction.atLeastOne === true ? 1 : 0,
        max: legal.length,
        legal,
      },
    };
  }
  // CR 701.21a, 608.2d (Ravenous Rotbelly): "sacrifice up to three Zombies": the player chooses none up to `count` of the candidates, even when there are no more than that.
  if (instruction.upTo === true) {
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat,
        source: res.object,
        purpose: 'sacrifice',
        min: 0,
        max: Math.min(count, legal.length),
        legal,
      },
    };
  }
  if (legal.length <= count) {
    return proceed(legal, [chosenEvent(legal, true)]);
  }
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'choosePermanent',
      seat,
      source: res.object,
      purpose: 'sacrifice',
      min: count,
      max: count,
      legal,
    },
  };
}
