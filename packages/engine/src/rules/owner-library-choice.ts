/**
 * "The owner of target permanent puts it on their choice of the top or bottom of their library." (CR 108.3, 401.4, issue 81, Plan for All Outcomes): for each permanent the effect names
 * that is on the battlefield (and, Endless Detour, each spell on the stack and each card in a graveyard), its owner (not its controller) is asked, one object after the other, where it goes:
 * on top of their library or on the bottom. A token ceases to exist
 * (CR 111.7) as it leaves the battlefield. The choice is a `chooseOne` the owner answers.
 *
 * A group (Aetherspouts, "for each attacking creature, its owner puts it ..."): the owners choose in turn order starting with the active player (the ruling of 2014-07-18), whoever
 * controls the creatures, and each owner's own creatures one after the other in the order the effect names them. Then each owner of two or more of them that sit together on one end of their library arranges
 * that group in any order (the ruling of 2014-07-18, CR 401.4), by the `arrange` instruction.
 */
import type { Effect } from '../ast/types';
import type { CardId, ObjectId } from '../ids';
import { getSeat, seatsInOrder } from '../state/ops';
import type { GameState, Instruction } from '../state/types';
import { done, type StepOutcome } from './step-outcome';

export function runOwnerLibraryChoice(
  state: GameState,
  ids: readonly ObjectId[],
  /** CR 401.7: with a number, the top choice is that far from the top. */
  nth?: number,
): StepOutcome {
  const queue: Instruction[] = [];
  const placed: CardId[] = [];
  // APNAP: the active player's creatures first, then each other player's in turn order (a stable sort keeps the order within one owner).
  const turnOrder = seatsInOrder(state, state.turn.activeSeat);
  const place = (id: ObjectId): number => {
    const owner = state.objects[id]?.owner;
    return owner === undefined ? turnOrder.length : turnOrder.indexOf(owner);
  };
  const ordered = [...ids].sort((a, b) => place(a) - place(b));
  for (const id of ordered) {
    const object = state.objects[id];
    // The permanent on the battlefield, the spell on the stack and the card in a graveyard (Endless Detour); an ability on the stack is none of these.
    if (
      object === undefined ||
      (object.zone !== 'battlefield' &&
        object.zone !== 'graveyard' &&
        !(object.zone === 'stack' && object.stack?.kind === 'spell'))
    ) {
      continue;
    }
    if (object.card !== null) placed.push(object.card);
    // The object is found again where it is now (the graveyard, the stack): the owner is read from it, and the move is about that object.
    const bound = {
      kind: 'boundObjects' as const,
      ids: [id],
      ...(object.zone === 'graveyard' || object.zone === 'stack' ? { zone: object.zone } : {}),
    };
    const move = (position: 'top' | 'bottom' | number): Effect => ({
      kind: 'moveToZone',
      objects: bound,
      to: 'library',
      position,
    });
    queue.push({
      kind: 'effect',
      effect: {
        kind: 'chooseOne',
        // The owner chooses, not the controller of the effect (CR 108.3).
        chooser: { kind: 'ownerOf', of: bound },
        options: [
          nth === undefined
            ? { label: 'on top of your library', effect: move('top') }
            : {
                label:
                  nth === 2 ? 'second from the top of your library' : `${nth} cards from the top`,
                effect: move(nth),
              },
          { label: 'on the bottom of your library', effect: move('bottom') },
        ],
      },
    });
  }
  if (placed.length >= 2) queue.push({ kind: 'arrangeOwnerPlaced', cards: placed });
  return done(state, [], queue);
}

/**
 * CR 401.4: the moves are done. Each owner (in turn order from the active player) of two or more of `cards` that are together on top of their library, or together at the bottom, arranges
 * each group: the top ones as a reorder of the top of the library, the bottom ones as the bottom arrangement. A token ceased to exist and has no card here. Only the cards of the
 * unbroken run at each end count, so a card already in the library is never touched.
 */
export function runArrangeOwnerPlaced(state: GameState, cards: readonly CardId[]): StepOutcome {
  const wanted = new Set(cards);
  const queue: Instruction[] = [];
  for (const seat of seatsInOrder(state, state.turn.activeSeat)) {
    const library = getSeat(state, seat).library;
    const isPlaced = (id: ObjectId): boolean => {
      const card = state.objects[id]?.card;
      return card !== null && card !== undefined && wanted.has(card);
    };
    let top = 0;
    while (top < library.length && isPlaced(library[top] as ObjectId)) top += 1;
    let low = library.length;
    while (low > top && isPlaced(library[low - 1] as ObjectId)) low -= 1;
    if (top >= 2)
      queue.push({ kind: 'arrange', purpose: 'reorder', seat, count: top, arranged: null });
    if (library.length - low >= 2) {
      queue.push({
        kind: 'arrange',
        purpose: 'bottom',
        seat,
        count: library.length - low,
        cards: library.slice(low),
        arranged: null,
      });
    }
  }
  return done(state, [], queue);
}
