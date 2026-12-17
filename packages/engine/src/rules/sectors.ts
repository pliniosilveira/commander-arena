/**
 * Space sculptor (Space Beleren, Unfinity): while a permanent with the ability is on the battlefield the battlefield is divided into the sectors alpha, beta and gamma and every creature is
 * in one. A creature with none is assigned one by its controller as a state-based action: first the players who control no permanent with Space sculptor, in turn order, then the ones who do,
 * in turn order. When the last permanent with the ability leaves every assignment is lost. A creature keeps its sector when it changes controller, and a new object (CR 400.7) has none.
 * The card's rulings (Scryfall, fetched for issue 249) are the source: the sectors are not in the Comprehensive Rules.
 */
import type { Sector } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { NewDecision } from '../state/decisions';
import { patchObject, setObject } from '../state/ops';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { printedAbilities } from './derive-statics';
import { apnapOrder } from './select';
import { sourceInfo } from './source-info';

export const SECTORS: readonly Sector[] = ['alpha', 'beta', 'gamma'];

/** The players who control a permanent with Space sculptor on the battlefield. */
function sculptorSeats(state: GameState): Set<SeatId> {
  const seats = new Set<SeatId>();
  for (const obj of Object.values(state.objects)) {
    if (obj.zone !== 'battlefield') continue;
    if (
      printedAbilities(state, obj).some(
        (a) => a.kind === 'static' && a.static.kind === 'spaceSculptor',
      )
    ) {
      seats.add(controllerOf(state, obj));
    }
  }
  return seats;
}

/** True when the object is a creature on the battlefield. */
function isCreature(state: GameState, id: ObjectId): boolean {
  const obj = state.objects[id];
  return obj?.zone === 'battlefield' && derive(state, obj).types.includes('creature');
}

/** The state without any sector, when no permanent has Space sculptor any more; null when there is nothing to take away. */
export function loseSectors(state: GameState): GameState | null {
  const assigned = Object.values(state.objects).filter((o) => o.sector !== undefined);
  if (assigned.length === 0 || sculptorSeats(state).size > 0) return null;
  let next = state;
  for (const obj of assigned) {
    const { sector: _lost, ...rest } = obj;
    next = setObject(next, rest);
  }
  return next;
}

/** The sector question for the first creature, in the order the rulings give, that is in none while a permanent has Space sculptor; null when there is none. */
export function sectorDecision(state: GameState): NewDecision | null {
  const sculptors = sculptorSeats(state);
  if (sculptors.size === 0) return null;
  const unassigned = Object.values(state.objects).filter(
    (o) => o.sector === undefined && isCreature(state, o.id),
  );
  if (unassigned.length === 0) return null;
  const seats = apnapOrder(
    state,
    state.seats.map((_, i) => i),
  );
  const order = [
    ...seats.filter((s) => !sculptors.has(s)),
    ...seats.filter((s) => sculptors.has(s)),
  ];
  for (const seat of order) {
    const mine = unassigned
      .filter((o) => controllerOf(state, o) === seat)
      .sort((a, b) => a.timestamp - b.timestamp);
    const first = mine[0];
    if (first === undefined) continue;
    const info = sourceInfo(state, first.id);
    return {
      kind: 'chooseOption',
      seat,
      purpose: 'sector',
      options: [...SECTORS],
      source: first.id,
      sourceName: info?.name ?? '',
      sourceOracleText: info?.oracleText ?? '',
    };
  }
  return null;
}

/** The creature `id` is assigned to `sector`. */
export function assignSector(state: GameState, id: ObjectId, sector: Sector): GameState {
  return patchObject(state, id, { sector });
}
