/**
 * Static abilities that change a rule for the whole game, whoever controls the permanent that has them (CR 604.1, 101.2): "Damage can't be prevented"
 * (`damageCantBePrevented`, CR 615.12) and "All damage is dealt as though its source had wither" (`damageAsThoughWither`, CR 702.80a). Read from the abilities
 * the permanents on the battlefield have after the layers, so "loses all abilities" turns them off; a cheap check of the printed abilities comes first.
 */
import type { ObjectFilter, StaticEffect } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic, permanentsThatMayHaveStatic } from './printed-statics';
import { matchesFilter } from './select';
import { objectOrLki } from './source-info';

type GlobalKind = Extract<
  StaticEffect['kind'],
  'damageAsThoughWither' | 'noCreatureEntryFromGraveyardOrLibrary' | 'noCastFromGraveyardOrLibrary'
>;

/** Whether a permanent on the battlefield has a static ability of `kind` now. */
function someHas(state: GameState, kind: GlobalKind): boolean {
  return permanentsThatMayHaveStatic(state, kind).some((obj) =>
    derive(state, obj).abilities.some((a) => a.kind === 'static' && a.static.kind === kind),
  );
}

/**
 * CR 701.23, 614.1a (Aven Mindcensor): "If an opponent would search a library, that player searches the top four cards of that library instead": the number of cards
 * `searcher` may look at in a library, or null when nothing limits the search. Read from the permanents an opponent of the searcher controls; the smallest number applies.
 */
export function searchTopLimit(state: GameState, searcher: SeatId): number | null {
  let limit: number | null = null;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) === searcher) continue;
    if (!mayHaveStatic(state, obj, 'opponentSearchTopOnly')) continue;
    for (const a of derive(state, obj).abilities) {
      if (a.kind === 'static' && a.static.kind === 'opponentSearchTopOnly') {
        limit = limit === null ? a.static.count : Math.min(limit, a.static.count);
      }
    }
  }
  return limit;
}

/**
 * CR 615.12: whether damage can't be prevented.
 * An effect that says so for the turn (Stomp) counts like the static ability.
 * "Combat damage can't be prevented" (`combatOnly`) says it of combat damage alone. With `sources` ("Combat damage that would be dealt by creatures you control
 * can't be prevented", Questing Beast) it says it of the damage of those sources alone, so without a `source` only the ones for every source count.
 */
export const damageCantBePrevented = (
  state: GameState,
  combat: boolean,
  source?: ObjectId,
): boolean =>
  state.turn.damageUnpreventable === true ||
  permanentsThatMayHaveStatic(state, 'damageCantBePrevented').some((obj) =>
    derive(state, obj).abilities.some(
      (a) =>
        a.kind === 'static' &&
        a.static.kind === 'damageCantBePrevented' &&
        (combat || a.static.combatOnly !== true) &&
        (a.static.sources === undefined ||
          (source !== undefined && sourceMatches(state, source, a.static.sources, obj))),
    ),
  );

/** The source of damage as it is, or as it last was (CR 113.7a), for the controller of the permanent with the ability. */
function sourceMatches(
  state: GameState,
  source: ObjectId,
  filter: ObjectFilter,
  self: GameObject,
): boolean {
  const obj = objectOrLki(state, source);
  if (obj === null) return false;
  const read = filter.zone !== undefined ? filter : { ...filter, zone: obj.zone };
  return matchesFilter(state, obj, read, {
    controller: controllerOf(state, self),
    source: self.id,
  });
}

/**
 * Whether some combat damage that another player's sources would deal to this permanent can't be prevented by one of the `sources` forms, for the view of what a
 * block leaves (it can't know the source yet).
 */
export function someDamageCantBePreventedTo(state: GameState, id: ObjectId): boolean {
  const target = state.objects[id];
  if (target === undefined) return false;
  const mine = controllerOf(state, target);
  return permanentsThatMayHaveStatic(state, 'damageCantBePrevented').some(
    (obj) =>
      controllerOf(state, obj) !== mine &&
      derive(state, obj).abilities.some(
        (a) =>
          a.kind === 'static' &&
          a.static.kind === 'damageCantBePrevented' &&
          a.static.sources !== undefined,
      ),
  );
}

/** CR 101.2 (Grafdigger's Cage): whether creature cards of graveyards and libraries can't enter the battlefield. */
export const creatureCardsBarredFromEntering = (state: GameState): boolean =>
  someHas(state, 'noCreatureEntryFromGraveyardOrLibrary');

/** CR 101.2, 601.3: whether no one can cast spells from a graveyard or a library. */
export const castFromGraveyardOrLibraryForbidden = (state: GameState): boolean =>
  someHas(state, 'noCastFromGraveyardOrLibrary');

/** CR 702.80a, 120.3d: whether all damage is dealt as though its source had wither. */
export const allDamageHasWither = (state: GameState): boolean =>
  someHas(state, 'damageAsThoughWither');
