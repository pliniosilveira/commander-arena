/**
 * "{X}, {T}: ... X is the mana value of that card" (Prototype Portal; CR 107.3a, 202.3, 607.2a, 602.2b): the X of an activated ability that `xFromLinkedExile` says is not announced. It
 * is the mana value of the card the permanent exiled with its linked ability and that is still in exile. An {X} in that card's mana cost counts as 0 (CR 202.3e); every other symbol counts.
 */
import type { GameObject, GameState } from '../state/types';
import { typeViewOf } from './derive-view';

/** The X the permanent `source` gives its ability: the total mana value of its cards still in exile, or null when it has none (the ability cannot be activated, CR 602.2). */
export function linkedExileX(state: GameState, source: GameObject): number | null {
  let total: number | null = null;
  for (const id of source.linkedExile ?? []) {
    const card = state.objects[id];
    if (card === undefined || card.zone !== 'exile') continue;
    total = (total ?? 0) + (typeViewOf(state, card).manaValue ?? 0);
  }
  return total;
}
