/** The names suggested for "a creature card name" (Day of the Moon). Apart from `chosen.ts`, which the filters read, because it reads derived characteristics. */
import type { SeatId } from '../ids';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { derive } from './derive';

/**
 * The names suggested for "a creature card name" (CR 201.4a): the creatures on the battlefield, those the opponents of `seat` control first, then the creature cards `seat` owns.
 * A player may name any card, so these are only suggestions.
 */
export function creatureCardNames(state: GameState, seat: SeatId): readonly string[] {
  const names: string[] = [];
  const onBattlefield = state.battlefield.flatMap((id) => {
    const obj = state.objects[id];
    if (obj === undefined || obj.token !== null) return [];
    const d = derive(state, obj);
    return d.types.includes('creature') && d.name !== ''
      ? [{ name: d.name, theirs: controllerOf(state, obj) !== seat }]
      : [];
  });
  for (const theirs of [true, false]) {
    for (const entry of onBattlefield) {
      if (entry.theirs === theirs && !names.includes(entry.name)) names.push(entry.name);
    }
  }
  for (const obj of Object.values(state.objects)) {
    if (obj.card === null || obj.token !== null || obj.owner !== seat) continue;
    const { name, types } = copiableValues(state, obj).characteristics;
    if (types.includes('creature') && name !== '' && !names.includes(name)) names.push(name);
  }
  return names;
}
