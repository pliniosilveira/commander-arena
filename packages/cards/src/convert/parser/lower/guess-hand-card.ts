/**
 * Lowering of The Seventh Doctor's guess: the engine's `handCards` of one card of the controller's hand (it stays hidden), a `chooseOne` the defending player makes and, in the
 * option that was wrong, a free cast; a Clue unless a spell was cast. Only in the triggered ability of an attacking creature (`ctx.selfAttackTrigger`), which is where there is a
 * defending player.
 */
import type { Condition, Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

export const GUESS_ARTIFACTS_CAST: Lowering<IrClause, Effects> = {
  head: 'guessArtifactsCast',
  id: 'lower.guess-artifacts-cast',
  needs: [
    'effect:handCards',
    'effect:chooseOne',
    'effect:castFree',
    'effect:conditional',
    'selector:defendingPlayer',
    'condition:objectMatches',
  ],
  lower(clause, ctx) {
    if (!ctx.selfAttackTrigger) return failure(clause);
    const card = { kind: 'moved' } as const;
    const clue: Effect = {
      kind: 'createToken',
      token: { kind: 'preset', preset: 'Clue' },
      count: 1,
    };
    const atMost: Condition = {
      kind: 'objectMatches',
      of: card,
      filter: {
        manaValueAtMost: { kind: 'countOf', filter: { types: ['artifact'], controller: 'you' } },
      },
    };
    const wrong = (condition: Condition): Effect => ({
      kind: 'conditional',
      condition,
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'castFree', objects: card, fromHand: true },
          {
            kind: 'conditional',
            condition: { kind: 'not', term: { kind: 'didPrevious' } },
            effect: clue,
          },
        ],
      },
      else: clue,
    });
    return {
      ok: true,
      value: [
        { kind: 'handCards', player: { kind: 'you' }, count: 1, filter: { zone: 'hand' } },
        {
          kind: 'chooseOne',
          chooser: { kind: 'defendingPlayer' },
          options: [
            { label: 'Greater than your artifacts', effect: wrong(atMost) },
            { label: 'Not greater', effect: wrong({ kind: 'not', term: atMost }) },
          ],
        },
      ],
      rule: clause.rule,
    };
  },
};
