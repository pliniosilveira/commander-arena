/**
 * "Note the mana value of each card as it's put into exile." and "~'s power is equal to the greatest number noted for it this turn." (Bell Borca, Spectral Sergeant; CR 202.3, 400.7, 604.1,
 * 604.3): a permanent with the static ability `notesExiledManaValue` keeps, for the turn, the greatest mana value among the cards put into exile while it was on the battlefield
 * (`GameObject.exileNotes`). Each permanent keeps its own notes: a second one with the ability that came later noted nothing of what was exiled before, and one that left and came back is
 * a new object (CR 400.7) with none. The mana value is that of the card in exile (CR 202.3), an {X} counting 0 there (CR 202.3e); a token is no card and is not noted.
 */

import type { ObjectId } from '../ids';
import { patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { derive } from './derive';
import { greatestNoted } from './derive-count';
import { manaValueOfCost } from './mana-value';
import { mayHaveStatic } from './printed-statics';

/** Notes the mana value of the card the exile object `exiled` is, for every permanent on the battlefield that notes the mana values of cards put into exile. */
export function noteExiledCard(state: GameState, exiled: ObjectId): GameState {
  const card = state.objects[exiled];
  if (card === undefined) return state;
  let next = state;
  let value: number | null = null;
  for (const obj of Object.values(state.objects)) {
    if (obj.zone !== 'battlefield' || obj.id === exiled) continue;
    if (!mayHaveStatic(state, obj, 'notesExiledManaValue')) continue;
    const notes = derive(state, obj).abilities.some(
      (a) => a.kind === 'static' && a.static.kind === 'notesExiledManaValue',
    );
    if (!notes) continue;
    value ??= manaValueOfCost(derive(state, card).manaCost, card);
    next = patchObject(next, obj.id, {
      exileNotes: {
        turn: state.turn.number,
        greatest: Math.max(greatestNoted(state, obj), value),
      },
    });
  }
  return next;
}
