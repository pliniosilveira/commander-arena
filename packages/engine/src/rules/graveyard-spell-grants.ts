/**
 * "You may cast a creature spell from that player's graveyard this turn, and you may spend mana as though it were mana of any color to cast that spell" (`mayCastSpells` with
 * `graveyardOf`, Whispersteel Dagger; CR 601.2, 611.2a, 108.3, 609.4b): the cast permissions of a seat that cover a card by a spell filter, whoever owns the graveyard it is in.
 * Kept apart from `legality.ts` because the cost of a spell (`cast-cost.ts`) reads it too.
 */
import type { ObjectId, SeatId } from '../ids';
import { opponentsOf } from '../state/ops';
import type { ContinuousEffect, GameObject, GameState } from '../state/types';
import { matchesFilter } from './select';

/**
 * The `castPermission` effects of `seat` that a filter makes cover `obj`, a card in a graveyard: the permission names no card (`spells`), the card meets the filter as the card it is, and
 * the graveyard is the controller's own or the one `graveyardOf` names (a permission with `graveyardOf` covers that player's graveyard and no other).
 */
export function graveyardSpellGrants(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): ContinuousEffect[] {
  if (obj.zone !== 'graveyard') return [];
  return state.continuousEffects.filter((e) => {
    if (e.change.kind !== 'castPermission' || e.change.seat !== seat) return false;
    const spells = e.change.spells;
    if (spells === undefined || e.change.adventureOnly === true) return false;
    // The Great Work: "from any graveyard" covers the cards of every player.
    if (e.change.anyGraveyard !== true && (e.change.graveyardOf ?? seat) !== obj.owner)
      return false;
    return matchesFilter(
      state,
      obj,
      { ...spells, zone: 'graveyard' },
      { controller: seat, source: obj.id },
    );
  });
}

/** The cards of the graveyard of another player that the filter permissions of `seat` cover now (`graveyardOf`), for the list of what can be cast. */
export function otherGraveyardSpellCards(
  state: GameState,
  seat: SeatId,
  graveyardOf: (owner: SeatId) => readonly ObjectId[],
): ObjectId[] {
  const owners = new Set<SeatId>();
  for (const e of state.continuousEffects) {
    if (
      e.change.kind === 'castPermission' &&
      e.change.seat === seat &&
      e.change.spells !== undefined
    ) {
      if (e.change.anyGraveyard === true) {
        for (const other of opponentsOf(state, seat)) owners.add(other);
      } else if (e.change.graveyardOf !== undefined && e.change.graveyardOf !== seat) {
        owners.add(e.change.graveyardOf);
      }
    }
  }
  return [...owners].flatMap((owner) =>
    graveyardOf(owner).filter((id) => {
      const obj = state.objects[id];
      return obj !== undefined && graveyardSpellGrants(state, seat, obj).length > 0;
    }),
  );
}

/**
 * The permission a spell cast from `obj`'s graveyard uses (CR 601.2): of those that cover it, one that carries the any-color rider when there is one (a player who has several uses
 * the one that suits them), else the first. Undefined when no filter permission covers the card.
 */
export function graveyardSpellPermissionUse(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): ContinuousEffect | undefined {
  const grants = graveyardSpellGrants(state, seat, obj);
  return (
    grants.find((e) => e.change.kind === 'castPermission' && e.change.anyManaColor === true) ??
    grants[0]
  );
}

/** Whether the spell cast from `object`, a card in a graveyard, may be paid with mana of any color (CR 609.4b): the permission it is cast with carries the rider. */
export function graveyardPermissionAnyColor(
  state: GameState,
  seat: SeatId,
  object: ObjectId,
): boolean {
  const obj = state.objects[object];
  if (obj === undefined) return false;
  const use = graveyardSpellPermissionUse(state, seat, obj);
  return use?.change.kind === 'castPermission' && use.change.anyManaColor === true;
}
