/**
 * "~ has bushido X, where X is the number of attacking creatures." (Fumiko the Lowblood, CR 702.45a, 107.3c): the engine's `bushido` keyword with `count: 'attackingCreatures'`.
 * The engine reads that one number as the bushido trigger resolves; any other amount stays unread (a keyword is supported or it is not).
 */
import type { Ability, Amount } from '@commander-arena/engine';
import type { IrKeyword } from '../ir/types';
import { lowerAmount } from './amounts';
import { missingFeatures } from './features';
import { type LowerResult, newContext } from './types';

/** The amount the engine's `bushido` reads: every creature that is attacking, of every player. */
function isAttackingCreatures(amount: Amount): boolean {
  if (typeof amount !== 'object' || amount.kind !== 'countOf') return false;
  const f = amount.filter;
  return (
    Object.keys(f).length === 2 &&
    f.attacking === true &&
    f.types?.length === 1 &&
    f.types[0] === 'creature'
  );
}

export function lowerBushidoX(ability: IrKeyword): LowerResult<readonly Ability[]> {
  const fail = (needs: ReturnType<typeof missingFeatures> = []): LowerResult<never> => ({
    ok: false,
    needs,
    at: ability.span,
    rule: ability.rule,
  });
  const [count, ...more] = ability.params;
  if (count === undefined || more.length > 0 || ability.cost !== undefined) return fail();
  if (count.kind !== 'countOf') return fail();
  const lowered = lowerAmount(count, newContext('ability', []), ability.rule);
  if (!lowered.ok) return lowered;
  if (!isAttackingCreatures(lowered.value)) return fail();
  const missing = missingFeatures(['ability:keyword', 'keyword:bushido']);
  if (missing.length > 0) return fail(missing);
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: 'bushido', count: 'attackingCreatures' } }],
    rule: ability.rule,
  };
}
