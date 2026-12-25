/**
 * CasualAgent's answer to "As this artifact enters, choose two colors" (`purpose` 'twoColors', Seal of the Guildpact, CR 105.2, 614.12a): the pair its own cards have most of, counted over its
 * hand, its permanents and its commander (what the view shows of its own cards), ties to the option listed first. Each option is "U+R".
 */
import type { Action, ChooseOptionDecision, GameView } from '@commander-arena/engine';
import { ownCommandZone, ownHand } from './casual-view';

export function chooseTwoColors(view: GameView, d: ChooseOptionDecision): Action {
  const mine = view.battlefield.filter((o) => o.controller === view.viewer);
  const cards = [...ownHand(view), ...mine, ...ownCommandZone(view)];
  const score = (option: string): number =>
    option
      .split('+')
      .reduce((n, color) => n + cards.filter((o) => o.colors.some((c) => c === color)).length, 0);
  let best = d.options[0];
  for (const option of d.options) {
    if (best === undefined || score(option) > score(best)) best = option;
  }
  if (best === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option: best };
}
