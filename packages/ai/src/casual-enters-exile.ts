/**
 * CasualAgent choice for "As this creature enters, exile an instant or sorcery card from your graveyard" (CR 607.2a, 614.12; Living Lore).
 * The creature's power and toughness equal the exiled card's mana value, so the card with the highest mana value is the best choice (the first in the engine's order when equal).
 */
import type { Action, ChooseCardsDecision, GameView } from '@commander-arena/engine';
import { findObject, manaValueOf } from './casual-view';

export function chooseEnteringExile(view: GameView, d: ChooseCardsDecision): Action {
  const ranked = d.legal
    .map((id, index) => {
      const o = findObject(view, id);
      return { id, index, value: o === undefined ? 0 : manaValueOf(o) };
    })
    .sort((a, b) => b.value - a.value || a.index - b.index);
  const first = ranked[0];
  return { kind: 'chooseCards', objects: first === undefined ? [] : [first.id] };
}
