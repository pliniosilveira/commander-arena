/**
 * What "you may" is about when it offers to put the top card of the player's own library into their graveyard (Explore, CR 701.44a): the card's name, for the question. Only the
 * player's own top card, which the effect has just bound (revealed or looked at), so nothing hidden from them is named.
 */
import type { Effect } from '../ast/types';
import type { SeatId } from '../ids';
import { getSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { derive } from './derive';

export function topCardToBin(
  state: GameState,
  seat: SeatId,
  offered: Effect,
): { readonly card: string } | undefined {
  if (offered.kind !== 'moveToZone' || offered.to !== 'graveyard') return undefined;
  const objects = offered.objects;
  if (objects.kind !== 'boundObjects' || objects.zone !== 'library') return undefined;
  const [id, ...others] = objects.ids;
  if (id === undefined || others.length > 0 || getSeat(state, seat).library[0] !== id) {
    return undefined;
  }
  const card = state.objects[id];
  return card === undefined ? undefined : { card: derive(state, card).name };
}
