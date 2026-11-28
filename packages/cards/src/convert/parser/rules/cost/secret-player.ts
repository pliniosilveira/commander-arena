/**
 * The cost of the secret player choice (Stalking Leonin): "Reveal the player you chose" (CR 701.20a, 118.1, 602.2b). The permanent's controller chose an opponent secretly as it entered
 * (`effect.secretly-choose-opponent`); paying the cost shows that player to every player.
 */
import { pattern } from '../../combinators';
import type { IrCost } from '../../ir/types';
import { defineRule, spanned } from '../registry';

/**
 * `cost.reveal-chosen-player`: "Reveal the player you chose" (CR 701.20a: to reveal is to show to all players; CR 602.2b: the cost is paid as the ability is activated). The engine's
 * `revealChosenPlayer`, payable only by the player who chose and while the permanent is on the battlefield. Not read: another thing revealed ("Reveal the card you chose", "Reveal the
 * player"), "that player", another chooser ("the player they chose"), more cost words after it ("and").
 */
export const COST_REVEAL_CHOSEN_PLAYER = defineRule<IrCost>({
  id: 'cost.reveal-chosen-player',
  family: 'cost',
  leading: ['reveal'],
  cites: ['CR 701.20a (Reveal)', 'CR 118.1 (Costs)', 'CR 602.2b (Activating Activated Abilities)'],
  examples: ['Reveal the player you chose', 'reveal the player you chose'],
  rejects: [
    'Reveal',
    'Reveal the player',
    'Reveal the card you chose',
    'Reveal the player they chose',
    'Reveal that player',
    'Reveal the players you chose',
    'Reveal the player you chose and',
    'Reveal this card from your hand',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/reveal the player you chose(?![\p{L}\p{N}])(?!\s+and)/iu))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'revealChosenPlayer', span: r.value.span, rule: 'cost.reveal-chosen-player' },
      pos: r.pos,
    };
  },
});

export const SECRET_PLAYER_COST_RULES = [COST_REVEAL_CHOSEN_PLAYER];
