/**
 * Lowerings of the tokens' controller (Quantum Quandrix deck, issue 188).
 *
 * - `redirectOpponentTokensThisTurn`: "Each token that would be created under an opponent's control this turn is created under your control instead." (CR 614.1a, 111.2, 611.2a): the
 *   engine's `redirectOpponentTokens`.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

const REDIRECT_OPPONENT_TOKENS: Lowering<IrClause, Effects> = {
  head: 'redirectOpponentTokensThisTurn',
  id: 'lower.redirect-opponent-tokens',
  needs: ['effect:redirectOpponentTokens'],
  lower(clause) {
    const effect: Effect = { kind: 'redirectOpponentTokens' };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const TOKEN_CONTROL_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REDIRECT_OPPONENT_TOKENS,
];
