/**
 * Lowerings of the choice of a creature and an opponent and the hand-over to that opponent (Risky Move; CR 608.2d, 102.2, 613.1b): "Choose a creature you control and an opponent" is the engine's
 * `chooseObjects` of one creature the controller controls and `choosePlayer` among the opponents; "that opponent gains control of that creature" is a `gainControl` of the chosen creature
 * for the chosen player, and is refused unless the choice came earlier in the same ability (never guessed).
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

const CREATURE = 'chosenCreature';

const CHOOSE_CREATURE_AND_OPPONENT: Lowering<IrClause, Effects> = {
  head: 'chooseCreatureAndOpponent',
  id: 'lower.choose-creature-and-opponent',
  needs: ['effect:chooseObjects', 'effect:choosePlayer', 'selector:chosen'],
  lower(clause, ctx) {
    ctx.chosenCreatureAndOpponent = true;
    return {
      ok: true,
      value: [
        {
          kind: 'chooseObjects',
          id: CREATURE,
          filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
          count: 1,
          exactly: true,
        },
        { kind: 'choosePlayer', among: 'opponent' },
      ],
      rule: clause.rule,
    };
  },
};

const CHOSEN_OPPONENT_GAINS_CONTROL: Lowering<IrClause, Effects> = {
  head: 'chosenOpponentGainsControlOfChosen',
  id: 'lower.chosen-opponent-gains-control-of-chosen',
  needs: ['effect:gainControl', 'selector:chosen'],
  lower(clause, ctx) {
    if (!ctx.chosenCreatureAndOpponent) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'gainControl',
          objects: { kind: 'chosen', id: CREATURE },
          player: { kind: 'chosenPlayer' },
          duration: 'permanent',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const CHOOSE_CREATURE_AND_OPPONENT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_CREATURE_AND_OPPONENT,
  CHOSEN_OPPONENT_GAINS_CONTROL,
];
