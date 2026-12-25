/**
 * "Starting with you, each player separates all permanents they control into N piles. Then each player chooses one of their piles at random and sacrifices those permanents."
 * (`sacrificeRandomPile`, Whims of the Fates; CR 700.3 piles, 701.21 sacrifice, 101.4 turn order): one instruction, `permanentPiles`.
 *
 *  1. In turn order from the controller, each player makes their piles of the permanents they control: a `chooseCards` decision of purpose `separate` (zone 'battlefield', `min` 0)
 *     for every pile but the last, which holds what is left. A pile may be empty (CR 700.3d), and a player with no permanent is not asked. The permanents stay on the battlefield
 *     (CR 700.3c), and the piles made are public, so later players see them.
 *  2. Once all have separated, one of each player's piles is picked by the seeded generator, each pile with the same chance.
 *  3. The permanents of the picked piles that are still on the battlefield and still theirs are sacrificed at once (CR 701.21a).
 */
import type { ObjectId, SeatId } from '../ids';
import { nextInt } from '../rng';
import type { GameEvent } from '../state/events';
import { getSeat, seatsInOrder } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { sacrificeInstructions } from './sacrifice-choice';
import { recordTogether } from './simultaneous';
import { done, type StepOutcome } from './step-outcome';

type PermanentPiles = Extract<Instruction, { kind: 'permanentPiles' }>;

/** The permanents on the battlefield `seat` controls, in battlefield order. */
function permanentsOf(state: GameState, seat: SeatId): ObjectId[] {
  return state.battlefield.filter((id) => {
    const obj = state.objects[id];
    return obj !== undefined && controllerOf(state, obj) === seat;
  });
}

function namesOf(state: GameState, ids: readonly ObjectId[]): string[] {
  return ids.flatMap((id) => {
    const obj = state.objects[id];
    return obj === undefined ? [] : [derive(state, obj).name];
  });
}

/** The effect as it starts: the players still in the game, in turn order from the controller. */
export function startPermanentPiles(
  state: GameState,
  controller: SeatId,
  count: number,
): StepOutcome {
  const seats = seatsInOrder(state, controller).filter((seat) => !getSeat(state, seat).hasLost);
  return done(
    state,
    [],
    [{ kind: 'permanentPiles', count, seats, separated: [], building: [], chosen: null }],
  );
}

export function runPermanentPiles(
  state: GameState,
  res: ResolutionContext,
  ins: PermanentPiles,
): StepOutcome {
  const seat = ins.seats[ins.separated.length];
  if (seat === undefined) return sacrificePicked(state, ins);
  const own = permanentsOf(state, seat);
  const next = (piles: readonly (readonly ObjectId[])[], events: GameEvent[] = []) =>
    done(state, events, [
      { ...ins, separated: [...ins.separated, { seat, piles }], building: [], chosen: null },
    ]);
  if (own.length === 0) return next([]);
  const taken = ins.building.flat();
  const rest = own.filter((id) => !taken.includes(id));
  const chosen = ins.chosen;
  const building =
    chosen === null
      ? [...ins.building]
      : [...ins.building, rest.filter((id) => chosen.includes(id))];
  const left = rest.filter((id) => !building.flat().includes(id));
  // With nothing left to place the piles still to make are empty.
  while (building.length < ins.count - 1 && left.length === 0) building.push([]);
  if (building.length >= ins.count - 1) {
    const piles = [...building, left];
    return next(piles, [
      { kind: 'permanentPilesSeparated', seat, piles: piles.map((p) => namesOf(state, p)) },
    ]);
  }
  if (chosen !== null) {
    return done(state, [], [{ ...ins, building, chosen: null }]);
  }
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'chooseCards',
      seat,
      source: res.object,
      purpose: 'separate',
      zone: 'battlefield',
      legal: left,
      min: 0,
      max: left.length,
      reveal: true,
      prompt: `Separate the permanents you control into ${ins.count} piles: choose the permanents of pile ${building.length + 1}.`,
      pilesLeft: ins.count - building.length,
    },
  };
}

function sacrificePicked(state: GameState, ins: PermanentPiles): StepOutcome {
  let rng = state.rng;
  const events: GameEvent[] = [];
  const picked = ins.separated.map(({ seat, piles }) => {
    if (piles.length === 0 || getSeat(state, seat).hasLost) return { seat, ids: [] };
    const [index, after] = nextInt(rng, ins.count);
    rng = after;
    const ids = (piles[index] ?? []).filter((id) => {
      const obj = state.objects[id];
      return obj !== undefined && obj.zone === 'battlefield' && controllerOf(state, obj) === seat;
    });
    events.push({ kind: 'randomPileChosen', seat, pile: index + 1, names: namesOf(state, ids) });
    return { seat, ids };
  });
  const together = recordTogether(
    { ...state, rng },
    picked.flatMap((p) => sacrificeInstructions(p.ids, p.seat)),
  );
  return done(together.state, events, together.instructions);
}
