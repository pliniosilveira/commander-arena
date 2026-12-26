/**
 * Lowerings of the "choose a card name" group (issue 209: Predict, Conundrum Sphinx, Duskmantle Seer). Same contract as effects.ts: each declares the engine features it needs and is
 * checked before it runs.
 */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

/** "Choose a card name" (CR 201.4, 608.2d): the engine's `chooseCardName` of the controller; "with the chosen name" after it reads the name (`chosenName`). */
const CHOOSE_CARD_NAME: Lowering<IrClause, Effects> = {
  head: 'chooseCardName',
  id: 'lower.choose-card-name',
  needs: ['effect:chooseCardName'],
  lower: (clause) => ({ ok: true, value: [{ kind: 'chooseCardName' }], rule: clause.rule }),
};

/**
 * "Each player chooses a card name. Then each player reveals the top card of their library. If the card a player revealed has the name they chose, ..." (CR 101.4, 201.4, 701.20a, 401.4): the
 * engine's `chooseCardName` of each player, then `revealTop` of each player: the card goes into the hand when it has the name the player who revealed it chose (`chosenName` is read for
 * that player), and to the bottom of the library otherwise.
 */
const EACH_PLAYER_NAMES_THEN_REVEALS_TOP: Lowering<IrClause, Effects> = {
  head: 'eachPlayerNamesThenRevealsTop',
  id: 'lower.each-player-names-then-reveals-top',
  needs: ['effect:chooseCardName', 'effect:revealTop', 'selector:chosenName'],
  lower: (clause) => ({
    ok: true,
    value: [
      { kind: 'chooseCardName', players: { kind: 'eachPlayer' } },
      {
        kind: 'revealTop',
        player: { kind: 'eachPlayer' },
        ifMatches: { chosenName: true },
        to: 'hand',
        otherwiseTo: 'bottom',
      },
    ],
    rule: clause.rule,
  }),
};

/**
 * "Each player reveals the top card of their library, loses life equal to that card's mana value, then puts it into their hand" (CR 701.20a, 202.3, 119.3): the engine's `revealTopBranches` of
 * each player with one branch for any card, run as the player who revealed it: they lose life equal to the mana value of the card (`moved` while the branch runs), then the card goes into
 * their hand.
 */
const EACH_PLAYER_REVEALS_LOSES_MANA_VALUE_TO_HAND: Lowering<IrClause, Effects> = {
  head: 'eachPlayerRevealsLosesManaValueToHand',
  id: 'lower.each-player-reveals-loses-mana-value-to-hand',
  needs: ['effect:revealTopBranches', 'effect:loseLife', 'amount:manaValueOf', 'selector:moved'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'revealTopBranches',
        player: { kind: 'eachPlayer' },
        branches: [
          {
            ifMatches: {},
            onMatch: {
              kind: 'loseLife',
              player: { kind: 'you' },
              amount: { kind: 'manaValueOf', of: { kind: 'moved' } },
            },
            to: 'hand',
          },
        ],
      },
    ],
    rule: clause.rule,
  }),
};

/** "Reveal cards ... until you reveal a card with the chosen name. Put that card into your hand and exile all other cards revealed this way" (CR 201.4, 701.13, 701.20a). */
const REVEAL_UNTIL_CHOSEN_NAME: Lowering<IrClause, Effects> = {
  head: 'revealUntilChosenName',
  id: 'lower.reveal-until-chosen-name',
  needs: ['effect:revealUntil', 'ability:revealUntilRestExile', 'selector:chosenName'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'revealUntil', filter: { chosenName: true }, put: 'hand', rest: 'exile' }],
    rule: clause.rule,
  }),
};

export const CARD_NAMES_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_CARD_NAME,
  EACH_PLAYER_NAMES_THEN_REVEALS_TOP,
  EACH_PLAYER_REVEALS_LOSES_MANA_VALUE_TO_HAND,
  REVEAL_UNTIL_CHOSEN_NAME,
];
