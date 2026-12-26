/**
 * "If ~ is your commander, choose a color before the game begins" (CR 903.4b): the engine offers only the colors that keep the deck legal and says how many cards of the deck have each.
 * The color most of them have is the one whose mana Command Tower and the like should make; ties, and a deck with no colored card, go to the first color offered.
 */
import type { Action, ChooseOptionDecision, Color } from '@commander-arena/engine';

export function chooseCommanderColor(d: ChooseOptionDecision): Action {
  const cardsOf = (option: string): number => d.deckColors?.[option as Color] ?? 0;
  let best = d.options[0];
  for (const option of d.options) {
    if (best === undefined || cardsOf(option) > cardsOf(best)) best = option;
  }
  if (best === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option: best };
}
