/**
 * "Each opponent separates the creatures they control into two piles. For each opponent, you choose one of their piles. Each opponent sacrifices the creatures in their chosen pile."
 * (`opponentsSacrificePile`, Make an Example; CR 700.3 piles, 701.21 sacrifice, 101.4 APNAP): one instruction, `creaturePiles`.
 *
 *  1. Each opponent still in the game, in APNAP order (CR 101.4), separates the creatures they control as the effect begins: a `chooseCards` decision of purpose `separate` (zone
 *     'battlefield', `min` 0) of theirs names the creatures of pile 1; the others are pile 2. Either pile may be empty (CR 700.3d), and an opponent with no creature is not asked. The
 *     creatures stay on the battlefield while they are grouped (CR 700.3c).
 *  2. For each opponent in the same order the controller of the effect chooses one of the piles (a `chooseOption` decision of purpose `pile`, `piles.zone` 'battlefield'); it is asked
 *     even when a pile is empty, because which of the two piles is sacrificed is a real choice, and not asked of an opponent with no creature.
 *  3. Each opponent sacrifices the creatures of their chosen pile that are still theirs (CR 701.21a), the opponents in the same order.
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat, seatsInOrder } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { sacrificeInstructions } from './sacrifice-choice';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';

type CreaturePiles = Extract<Instruction, { kind: 'creaturePiles' }>;

/** The names of the creatures, in the order given. */
function namesOf(state: GameState, ids: readonly ObjectId[]): string[] {
  return ids.flatMap((id) => {
    const obj = state.objects[id];
    return obj === undefined ? [] : [derive(state, obj).name];
  });
}

/** The creatures on the battlefield `seat` controls, in battlefield order. */
function creaturesOf(state: GameState, seat: SeatId): ObjectId[] {
  return state.battlefield.filter((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      controllerOf(state, obj) === seat &&
      derive(state, obj).types.includes('creature')
    );
  });
}

/** The instruction with the pile chosen for the next opponent recorded and the answer cleared. */
function withPick(ins: CreaturePiles, pile: 1 | 2): CreaturePiles {
  return {
    kind: 'creaturePiles',
    seats: ins.seats,
    separated: ins.separated,
    picks: [...ins.picks, pile],
    chosen: null,
  };
}

/** The effect as it starts: the opponents still in the game, the active player first (CR 101.4), and the instruction that runs the three steps. */
export function startCreaturePiles(state: GameState, res: ResolutionContext): StepOutcome {
  const seats = seatsInOrder(state, state.turn.activeSeat).filter(
    (seat) => seat !== res.controller && !getSeat(state, seat).hasLost,
  );
  if (seats.length === 0) return done(state);
  return done(
    state,
    [],
    [{ kind: 'creaturePiles', seats, separated: [], picks: [], chosen: null }],
  );
}

export function runCreaturePiles(
  state: GameState,
  res: ResolutionContext,
  ins: CreaturePiles,
): StepOutcome {
  const info = sourceInfo(state, res.source);

  // Step 1: the next opponent separates.
  const separating = ins.seats[ins.separated.length];
  if (separating !== undefined) {
    const creatures = creaturesOf(state, separating);
    if (creatures.length === 0) {
      return done(
        state,
        [],
        [{ ...ins, separated: [...ins.separated, { seat: separating, first: [], second: [] }] }],
      );
    }
    if (ins.chosen === null) {
      return {
        state,
        events: [],
        front: [],
        needs: {
          kind: 'chooseCards',
          seat: separating,
          source: res.object,
          purpose: 'separate',
          zone: 'battlefield',
          legal: creatures,
          min: 0,
          max: creatures.length,
          reveal: true,
          prompt:
            'Separate the creatures you control into two piles: choose the creatures of pile 1; the other creatures are pile 2.',
        },
      };
    }
    const chosen = ins.chosen;
    const first = creatures.filter((id) => chosen.includes(id));
    const second = creatures.filter((id) => !first.includes(id));
    const event: GameEvent = {
      kind: 'pilesSeparated',
      seat: separating,
      first: namesOf(state, first),
      second: namesOf(state, second),
      creatures: true,
    };
    return done(
      state,
      [event],
      [
        {
          ...ins,
          chosen: null,
          separated: [...ins.separated, { seat: separating, first, second }],
        },
      ],
    );
  }

  // Step 2: the controller chooses a pile for the next opponent.
  const choosing = ins.separated[ins.picks.length];
  if (choosing !== undefined) {
    if (choosing.first.length + choosing.second.length === 0) {
      return done(state, [], [withPick(ins, 1)]);
    }
    if (ins.pick === undefined) {
      return {
        state,
        events: [],
        front: [],
        needs: {
          kind: 'chooseOption',
          seat: res.controller,
          purpose: 'pile',
          options: ['pile1', 'pile2'],
          piles: {
            first: choosing.first,
            second: choosing.second,
            chosenTo: 'graveyard',
            otherTo: 'graveyard',
            separator: choosing.seat,
            receiver: choosing.seat,
            zone: 'battlefield',
          },
          source: res.object,
          sourceName: info?.name ?? '',
          sourceOracleText: info?.oracleText ?? '',
        },
      };
    }
    const pile = ins.pick;
    const event: GameEvent = {
      kind: 'pileChosen',
      seat: res.controller,
      pile,
      names: namesOf(state, pile === 1 ? choosing.first : choosing.second),
    };
    return done(state, [event], [withPick(ins, pile)]);
  }

  // Step 3: each opponent sacrifices the creatures of the chosen pile that are still theirs (CR 701.21a), in order.
  const sacrifices = ins.separated.flatMap((s, i) => {
    const pile = ins.picks[i] === 2 ? s.second : s.first;
    return sacrificeInstructions(
      pile.filter((id) => {
        const obj = state.objects[id];
        return (
          obj !== undefined && obj.zone === 'battlefield' && controllerOf(state, obj) === s.seat
        );
      }),
      s.seat,
    );
  });
  return done(state, [], sacrifices);
}
