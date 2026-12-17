/**
 * CasualAgent's answer to "Choose a permanent type" as a spell resolves (`purpose` 'resolvingCardType', CR 110.4, 608.2d): the type of which its own graveyard holds the most cards, since the
 * instructions that read the choice (Creeping Renaissance: "Return all cards of the chosen type from your graveyard to your hand") act on the chooser's own cards. Ties go to the option
 * listed first; with no such card it falls back on `creature`. Deterministic, no randomness; only the viewer's own graveyard, which the view shows, is read.
 */
import type { Action, ChooseOptionDecision, GameView } from '@commander-arena/engine';

export function chooseResolvingCardType(view: GameView, d: ChooseOptionDecision): Action {
  const graveyard = view.seats.find((s) => s.id === d.seat)?.graveyard ?? [];
  let best: string | null = null;
  let bestCount = 0;
  for (const option of d.options) {
    const n = graveyard.filter((o) => o.types.includes(option as never)).length;
    if (n > bestCount) {
      best = option;
      bestCount = n;
    }
  }
  const option = best ?? (d.options.includes('creature') ? 'creature' : d.options[0]);
  if (option === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option };
}
