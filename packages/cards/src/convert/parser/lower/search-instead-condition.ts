/**
 * Lowering of "Search your library for ... If <condition>, instead search your library for ..." (Demonic Counsel, CR 701.23, 608.2c): the engine's `conditional` between the two
 * searches, each read by the one `search` lowering. The condition is read as the spell resolves.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrArg, IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerCondition } from './conditions';
import { SEARCH } from './effects-more';
import type { Lowering } from './types';

const SEARCH_INSTEAD_IF: Lowering<IrClause, Effects> = {
  head: 'searchInsteadIf',
  id: 'lower.search-instead-if',
  needs: ['effect:search', 'effect:conditional'],
  lower(clause, ctx) {
    const condition = arg(clause, 'condition');
    if (condition?.kind !== 'condition' || ctx.owner !== 'spell') return failure(clause);
    const base: Record<string, IrArg> = {};
    const wider: Record<string, IrArg> = {};
    for (const [name, value] of Object.entries(clause.args)) {
      if (name === 'condition') continue;
      if (name.startsWith('alt_')) wider[name.slice(4)] = value;
      else base[name] = value;
    }
    const lowered = lowerCondition(condition, false, ctx);
    if (!lowered.ok) return lowered;
    const one = (args: Record<string, IrArg>): Effect | undefined => {
      const searched = SEARCH.lower({ ...clause, verb: 'search', args }, ctx);
      const [effect, ...rest] = searched.ok ? searched.value : [];
      return effect !== undefined && rest.length === 0 ? effect : undefined;
    };
    const otherwise = one(base);
    const instead = one(wider);
    if (otherwise === undefined || instead === undefined) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'conditional', condition: lowered.value, effect: instead, else: otherwise }],
      rule: clause.rule,
    };
  },
};

export const SEARCH_INSTEAD_CONDITION_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SEARCH_INSTEAD_IF,
];
