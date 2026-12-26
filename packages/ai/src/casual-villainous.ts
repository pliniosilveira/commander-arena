/**
 * CasualAgent's villainous choice (CR 701.55a, `chooseOption` of purpose `villainousChoice`): the options are the words of the card. An option the agent can't perform
 * costs it nothing (CR 701.55b), so it takes that one; a loss of life it can easily afford comes next; else the last option, which in the cards is the one that
 * helps the other player and leaves the agent's own cards and permanents alone.
 */
import type { Action, ChooseOptionDecision, GameView } from '@commander-arena/engine';

export function chooseVillainous(view: GameView, d: ChooseOptionDecision): Action {
  const me = view.seats.find((s) => s.id === d.seat);
  const creatures = view.battlefield.filter(
    (o) => o.controller === d.seat && o.types.includes('creature'),
  ).length;
  const free = d.options.find((option) => {
    const words = option.toLowerCase();
    if (/\bsacrifices? a creature\b/.test(words)) return creatures === 0;
    if (/\bdiscards?\b/.test(words)) return (me?.handCount ?? 0) === 0;
    const life = /\blose (\d+) life\b/.exec(words)?.[1];
    return life !== undefined && (me?.life ?? 0) > Number(life) * 4;
  });
  return { kind: 'chooseOption', option: free ?? d.options.at(-1) ?? '' };
}
