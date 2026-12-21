/**
 * The lowering of `rules/effect/exchange-hand-library.ts`: "Exchange your hand and library" (Mordenkainen; CR 701.12d, 701.12f), the engine's `exchangeHandAndLibrary` of the controller.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import type { Lowering } from './types';

const EXCHANGE_HAND_AND_LIBRARY: Lowering<IrClause, Effects> = {
  head: 'exchangeHandAndLibrary',
  id: 'lower.exchange-hand-library',
  needs: ['effect:exchangeHandAndLibrary'],
  lower: (clause) => {
    const missing = missingFeatures(['effect:exchangeHandAndLibrary']);
    if (missing.length > 0) return failure(clause, missing);
    return { ok: true, value: [{ kind: 'exchangeHandAndLibrary' }], rule: clause.rule };
  },
};

export const EXCHANGE_HAND_LIBRARY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXCHANGE_HAND_AND_LIBRARY,
];
