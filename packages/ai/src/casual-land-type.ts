/**
 * CasualAgent's answer to "As this land enters, choose a basic land type" (`purpose` 'basicLandType', CR 305.6, 614.12a): the type whose mana the cards in the
 * agent's hand and command zone ask for most and its lands make least. Only what the view shows is read; deterministic.
 */
import type { Action, ChooseOptionDecision, GameView } from '@commander-arena/engine';
import { isLand, ownCommandZone, ownHand } from './casual-view';

const SYMBOL_OF: Readonly<Record<string, string>> = {
  Plains: 'W',
  Island: 'U',
  Swamp: 'B',
  Mountain: 'R',
  Forest: 'G',
};

export function chooseBasicLandType(view: GameView, d: ChooseOptionDecision): Action {
  const mine = view.battlefield.filter((o) => o.controller === view.viewer && isLand(o));
  const cards = [...ownHand(view), ...ownCommandZone(view)];
  let best = d.options[0];
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const option of d.options) {
    const color = SYMBOL_OF[option];
    if (color === undefined) continue;
    const asked = cards.reduce(
      (n, c) => n + (c.manaCost ?? []).filter((s) => s.includes(color)).length,
      0,
    );
    const made = mine.filter((o) => o.subtypes.includes(option)).length;
    const score = asked / (made + 1);
    if (score > bestScore) {
      best = option;
      bestScore = score;
    }
  }
  if (best === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option: best };
}
