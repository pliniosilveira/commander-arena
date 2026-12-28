/**
 * "You may spend mana as though it were mana of any color to pay the activation costs of this artifact's abilities." (Manascape Refractor, CR 609.4b, 602.2b, 118.3): the
 * `abilitiesPayAsAnyColor` static ability of a permanent lets mana of any color pay a colored symbol of the mana cost of any ability of that permanent (colorless mana is no
 * color and still pays generic mana only). It is the permission of the permanent's controller while it is on the battlefield with the ability (CR 113.6, 604.1), read from the
 * abilities it has after the layers, where an ability's cost is paid.
 */
import type { ObjectFilter } from '../ast/types';
import type { SeatId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';
import { matchesFilter } from './select';

/** Whether a permanent `seat` controls has a `spendManaAsAnyColor` ability that `holds` says yes to. */
function spendPermission(
  state: GameState,
  seat: SeatId,
  holds: (holder: GameObject, abilitiesOf: ObjectFilter | undefined) => boolean,
): boolean {
  return state.battlefield.some((id) => {
    const holder = state.objects[id];
    return (
      holder !== undefined &&
      mayHaveStatic(state, holder, 'spendManaAsAnyColor') &&
      derive(state, holder).abilities.some(
        (a) =>
          a.kind === 'static' &&
          a.static.kind === 'spendManaAsAnyColor' &&
          (a.static.players === true || controllerOf(state, holder) === seat) &&
          holds(holder, a.static.abilitiesOf),
      )
    );
  });
}

/** The `anyColorMana` of a payment request for the player (CR 609.4b, the unlimited `spendManaAsAnyColor`): nothing for a player with no such permission, so the request is as it was. */
export function withAnyColorMana(state: GameState, seat: SeatId): { readonly anyColorMana?: true } {
  const permitted = spendPermission(state, seat, (_, abilitiesOf) => abilitiesOf === undefined);
  return permitted ? { anyColorMana: true } : {};
}

/**
 * The `anyMana` of the spend target of an ability of `obj` that `seat` activates (CR 609.4b, Agatha's Soul Cauldron): a permanent of `seat` says mana of any color may pay
 * the activation costs of abilities of permanents like `obj`. Nothing otherwise.
 */
export function withAbilityAnyMana(
  state: GameState,
  seat: SeatId,
  obj: GameObject | undefined,
): { readonly anyMana?: true } {
  if (obj === undefined || obj.zone !== 'battlefield') return {};
  const permitted = spendPermission(
    state,
    seat,
    (holder, abilitiesOf) =>
      abilitiesOf !== undefined &&
      matchesFilter(state, obj, abilitiesOf, {
        controller: controllerOf(state, holder),
        source: holder.id,
      }),
  );
  return permitted ? { anyMana: true } : {};
}

/** Whether mana of any color may pay the activation costs of the abilities of `obj` (CR 609.4b). */
export function abilitiesPayAsAnyColor(state: GameState, obj: GameObject | undefined): boolean {
  if (obj === undefined || obj.zone !== 'battlefield') return false;
  if (!mayHaveStatic(state, obj, 'abilitiesPayAsAnyColor')) return false;
  return derive(state, obj).abilities.some(
    (a) => a.kind === 'static' && a.static.kind === 'abilitiesPayAsAnyColor',
  );
}
