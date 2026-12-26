/**
 * "If ~ is your commander, choose a color before the game begins. ~ is the chosen color." (CR 103.2c, 604.3, 607.2p, 903.4b): who reads the choice.
 *
 * The choice belongs to the physical card (`CardInstance.chosenColor`), not to an object, because the linked ability goes on referring to it as the object changes zones (CR 607.2p).
 * The second sentence is a characteristic-defining ability, so it works in every zone (CR 604.3) and is applied first in the color layer (CR 613.3).
 */
import type { Ability } from '../ast/types';
import type { Color } from '../characteristics';
import type { GameObject, GameState } from '../state/types';
import { isCopying } from './copiable';
import { cardsOf } from './melded';

/** Whether these abilities have the pair of linked abilities "choose a color before the game begins" and "~ is the chosen color". */
export function choosesCommanderColor(abilities: readonly Ability[]): boolean {
  return abilities.some((a) => a.kind === 'static' && a.static.kind === 'chosenCommanderColor');
}

/**
 * The color the ability gives the object, or null when it gives none. `abilities` are the ones the object has before the color layer. A copy of the card (a token, a copy of the
 * spell, another permanent that became a copy) has the ability, but nobody made the choice for it: a choice is not copied (CR 707.6) and an undefined one does nothing (CR 607.5a), so
 * it keeps the colors it copied. The same holds while the commander itself has copied the abilities of another card with this text (CR 607.5: they are linked to each other only).
 */
export function chosenCommanderColorOf(
  state: GameState,
  obj: GameObject,
  abilities: readonly Ability[],
): Color | null {
  for (const card of cardsOf(obj)) {
    const color = state.cards[card]?.chosenColor;
    if (color === undefined) continue;
    return choosesCommanderColor(abilities) && !isCopying(state, obj) ? color : null;
  }
  return null;
}
