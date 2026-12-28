/**
 * Madness (CR 702.35a, D-128): "If a player would discard this card, that player discards it, but exiles it instead of
 * putting it into their graveyard." and "When this card is exiled this way, its owner may cast it by paying [cost]
 * rather than paying its mana cost. If that player doesn't, they put this card into their graveyard."
 *
 * The first is a replacement of where a discarded card goes, and every discard goes through `discardOne` so that it
 * applies to all of them: the discard of a spell or ability effect (`rules/search.ts`), of the cleanup step
 * (`rules/flow.ts`), of a cost (`rules/discard-cost.ts`, Cycling's "discard this card", `rules/activate-costs.ts`),
 * and the cost of Ward and "unless pays" (`discardObjects`). The card is still discarded (the `discarded` event, so
 * "whenever you discard" abilities see it), only its destination changes. Exile is not a choice (CR 702.35a: it
 * "exiles it instead"); the choice is the cast that follows.
 * The second is a triggered ability that works from exile (`rules/later-triggers.ts`), found from the `madnessExiled`
 * event, which this function emits; its resolution is `rules/cast-exiled.ts`.
 * A commander discarded this way is a commander in exile: its owner may put it into the command zone with the
 * state-based action (CR 903.9a) before the ability goes on the stack, and then there is nothing to cast.
 */
import type { Cost } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { definitionOf } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { alternativeOf, madnessCostOfFace } from './alt-costs';
import { derive } from './derive';
import { hasGrantedMadness } from './mana-cost-keyword-grant';
import { moveObject } from './zones';

/**
 * Whether the card has madness (its front face lists a madness cost, or a permanent gives the card madness, CR 702.35a, 613.1f): a card in the hand that is discarded, or in exile after
 * it was.
 */
export function hasMadness(state: GameState, obj: GameObject): boolean {
  if (obj.card === null) return false;
  return (
    alternativeOf(definitionOf(state, obj.card).faces[0] ?? null, 'madness') !== null ||
    hasGrantedMadness(state, obj)
  );
}

/**
 * The madness cost of the card as it is cast from exile (CR 702.35a, 118.9): the one its front face lists, or, for a card a permanent gave madness, its mana cost ("The madness cost is equal
 * to its mana cost", CR 118.6: a card with no mana cost has none that can be paid). Null for a card with neither.
 */
export function madnessCostOf(state: GameState, obj: GameObject): readonly Cost[] | null {
  if (obj.card === null) return null;
  const face = definitionOf(state, obj.card).faces[0] ?? null;
  if (alternativeOf(face, 'madness') === null && !hasGrantedMadness(state, obj)) return null;
  return madnessCostOfFace(face);
}

/**
 * `seat` discards the card `id` from their hand: it goes to the graveyard, or to exile when it has madness (CR 702.35a).
 * Null if the card could not be moved (the callers have checked it is in the hand: a discard never asks about a
 * commander, CR 903.9b asks for the hand and the library).
 */
export function discardOne(
  state: GameState,
  seat: SeatId,
  id: ObjectId,
  cycled = false,
  // Library of Leng (`discardToLibraryTop`): the card goes on top of its owner's library instead; `commanderChoice` answers CR 903.9b, `shown` as in the event.
  toTop?: { readonly commanderChoice: boolean | null; readonly shown: boolean },
): { readonly state: GameState; readonly events: GameEvent[] } | null {
  const obj = state.objects[id];
  if (obj === undefined) return null;
  // CR 616.1: the player chose the library over madness's exile, which then no longer applies.
  const madness = toTop === undefined && hasMadness(state, obj);
  // CR 701.9a, 603.2: the card types it had in the hand, for "for the first time each turn" with a kind of card.
  const types = derive(state, obj).types;
  const moved = moveObject(state, {
    object: id,
    to: toTop !== undefined ? 'library' : madness ? 'exile' : 'graveyard',
    ...(toTop === undefined
      ? {}
      : { position: 'top' as const, commanderChoice: toTop.commanderChoice }),
    ...(cycled ? { cycled: true as const } : {}),
  });
  if (moved.kind !== 'done') return null;
  // CR 701.9 (Ghost of Ramirez DePietro): a card discarded into the graveyard is "discarded this turn" there; one exiled by madness, or sent to the command zone, is not in it.
  const inGraveyard =
    moved.newObject !== null && moved.state.objects[moved.newObject]?.zone === 'graveyard';
  const kept =
    inGraveyard && moved.newObject !== null
      ? {
          ...moved.state,
          turnLog: {
            ...moved.state.turnLog,

            discardedOrFromLibrary: [
              ...(moved.state.turnLog.discardedOrFromLibrary ?? []),
              moved.newObject,
            ],
          },
        }
      : moved.state;
  const inLibrary =
    moved.newObject !== null && moved.state.objects[moved.newObject]?.zone === 'library';
  // CR 701.9c: unshown in a hidden zone, none of its characteristics is defined.
  const unknown = inLibrary && toTop?.shown !== true;
  // CR 701.9, 702.187b (Mayhem): every discard is noted with the player and the object it became, whether it went to the graveyard, to exile (madness) or nowhere.
  const logged = {
    ...kept,
    turnLog: {
      ...kept.turnLog,
      discards: [
        ...(kept.turnLog.discards ?? []),
        {
          seat,
          object: moved.newObject,
          types: unknown ? [] : types,
          ...(unknown ? { unknown: true as const } : {}),
        },
      ],
    },
  };
  const events: GameEvent[] = [
    ...moved.events,
    {
      kind: 'discarded',
      seat,
      object: id,
      to: moved.newObject,
      ...(inLibrary ? { toLibrary: true as const } : {}),
      ...(inLibrary && !unknown ? { shown: true as const } : {}),
    },
  ];
  if (madness && moved.newObject !== null) {
    events.push({ kind: 'madnessExiled', seat, object: moved.newObject });
  }
  return { state: logged, events };
}
