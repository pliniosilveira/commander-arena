/**
 * Lowering of the rule of `rules/effect/turn-mana-trigger.ts` (High Tide).
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

const COLORS = ['W', 'U', 'B', 'R', 'G', 'C'] as const;

/** "Until end of turn, whenever a player taps an Island for mana, that player adds an additional {U}." (CR 605.1b, 611.2a): the engine's `turnManaTrigger`. */
const TURN_MANA_TRIGGER: Lowering<IrClause, Effects> = {
  head: 'turnManaTrigger',
  id: 'lower.turn-mana-trigger',
  needs: ['effect:turnManaTrigger'],
  takesDuration: true,
  lower(clause) {
    if (clause.duration?.scope !== 'untilEndOfTurn') return failure(clause);
    const { land, mana } = clause.args;
    if (land?.kind !== 'name' || mana?.kind !== 'manaSpec' || mana.what.kind !== 'symbols') {
      return failure(clause);
    }
    const added = mana.what.symbols.flatMap((s) => COLORS.filter((c) => c === s));
    if (added.length !== mana.what.symbols.length) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'turnManaTrigger', what: { subtypes: [land.name] }, mana: added }],
      rule: clause.rule,
    };
  },
};

export const TURN_MANA_TRIGGER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  TURN_MANA_TRIGGER,
];
