/** The lowering of The Toymaker's Trap's paragraph (`effect.secret-number-guess`): the engine's `secretNumberGuess`. */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

const SECRET_NUMBER_GUESS: Lowering<IrClause, Effects> = {
  head: 'secretNumberGuess',
  id: 'lower.secret-number-guess',
  needs: ['effect:secretNumberGuess'],
  lower(clause) {
    return { ok: true, value: [{ kind: 'secretNumberGuess', min: 1, max: 5 }], rule: clause.rule };
  },
};

export const SECRET_NUMBER_GUESS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SECRET_NUMBER_GUESS,
];
