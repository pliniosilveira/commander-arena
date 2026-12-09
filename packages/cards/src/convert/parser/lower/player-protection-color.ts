/**
 * Lowering of Seht's Tiger (Raining Cats and Dogs deck, issue 147): "you gain protection from the color of your choice until end of turn".
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * The engine's `grantPlayerProtectionFromChosenColor` of the player the clause names, for the turn only: it reads the color the `chooseColor` before it chose (CR 702.16, 608.2d).
 */
const GRANT_PLAYER_PROTECTION_FROM_CHOSEN_COLOR: Lowering<IrClause, Effects> = {
  head: 'grantPlayerProtectionFromChosenColor',
  id: 'lower.grant-player-protection-from-chosen-color',
  needs: ['effect:grantPlayerProtectionFromChosenColor', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const named = arg(clause, 'player');
    if (named?.kind !== 'noun' || clause.duration?.scope !== 'untilEndOfTurn') {
      return failure(clause);
    }
    const player = playerSelectorOf(named, ctx);
    if (!player.ok) return player;
    return {
      ok: true,
      value: [
        {
          kind: 'grantPlayerProtectionFromChosenColor',
          player: player.value,
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const PLAYER_PROTECTION_COLOR_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  GRANT_PLAYER_PROTECTION_FROM_CHOSEN_COLOR,
];
