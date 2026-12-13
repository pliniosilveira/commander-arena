/**
 * "The owner of target permanent puts it on their choice of the top or bottom of their library." (CR 108.3, 401.4, issue 81, Plan for All Outcomes): for each permanent the effect names
 * that is on the battlefield (and, Endless Detour, each spell on the stack and each card in a graveyard), its owner (not its controller) is asked, one object after the other, where it goes:
 * on top of their library or on the bottom. A token ceases to exist
 * (CR 111.7) as it leaves the battlefield. The choice is a `chooseOne` the owner answers.
 *
 * A group (Aetherspouts, "for each attacking creature, its owner puts it ..."): the owners choose in turn order starting with the active player (the ruling of 2014-07-18), whoever
 * controls the creatures, and each owner's own creatures one after the other in the order the effect names them. A player who owns several of them cannot yet choose their order
 * within one end of the library (docs/ROADMAP.md).
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import { seatsInOrder } from '../state/ops';
import type { GameState, Instruction } from '../state/types';
import { done, type StepOutcome } from './step-outcome';

export function runOwnerLibraryChoice(state: GameState, ids: readonly ObjectId[]): StepOutcome {
  const queue: Instruction[] = [];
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
    // The object is found again where it is now (the graveyard, the stack): the owner is read from it, and the move is about that object.
    const bound = {
      kind: 'boundObjects' as const,
      ids: [id],
      ...(object.zone === 'graveyard' || object.zone === 'stack' ? { zone: object.zone } : {}),
    };
    const move = (position: 'top' | 'bottom'): Effect => ({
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
          { label: 'on top of your library', effect: move('top') },
          { label: 'on the bottom of your library', effect: move('bottom') },
        ],
      },
    });
  }
  return done(state, [], queue);
}
