/**
 * "You may spend mana as though it were mana of any color to pay the activation costs of this artifact's abilities." (Manascape Refractor, CR 609.4b, 602.2b, 118.3): the
 * `abilitiesPayAsAnyColor` static ability of a permanent lets mana of any color pay a colored symbol of the mana cost of any ability of that permanent (colorless mana is no
 * color and still pays generic mana only). It is the permission of the permanent's controller while it is on the battlefield with the ability (CR 113.6, 604.1), read from the
 * abilities it has after the layers, where an ability's cost is paid.
 */
import type { SeatId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';

/** The `anyColorMana` of a payment request for the player (CR 609.4b, `spendManaAsAnyColor`): nothing for a player with no such permission, so the request is as it was. */
export function withAnyColorMana(state: GameState, seat: SeatId): { readonly anyColorMana?: true } {
  const permitted = state.battlefield.some((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      mayHaveStatic(state, obj, 'spendManaAsAnyColor') &&
      controllerOf(state, obj) === seat &&
      derive(state, obj).abilities.some(
        (a) => a.kind === 'static' && a.static.kind === 'spendManaAsAnyColor',
      )
    );
  });
  return permitted ? { anyColorMana: true } : {};
}

/** Whether mana of any color may pay the activation costs of the abilities of `obj` (CR 609.4b). */
export function abilitiesPayAsAnyColor(state: GameState, obj: GameObject | undefined): boolean {
  if (obj === undefined || obj.zone !== 'battlefield') return false;
  if (!mayHaveStatic(state, obj, 'abilitiesPayAsAnyColor')) return false;
  return derive(state, obj).abilities.some(
    (a) => a.kind === 'static' && a.static.kind === 'abilitiesPayAsAnyColor',
  );
}
