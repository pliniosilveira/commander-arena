/**
 * Lowerings of the one-shot change of a creature's combat damage (Impulsive Maneuvers; CR 614.1a, 615.8, 510.2): "the next time that creature would deal combat damage this turn, it deals
 * double that damage instead" is the engine's `doubleNextCombatDamage`, "..., prevent that damage" a `preventDamage` of combat damage with `once`, both by the creature the trigger is about.
 * A text where "that creature" is not the subject of the trigger's event is refused (never guessed).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

function subjectOf(clause: IrClause, ctx: Parameters<typeof objectRefOf>[1]) {
  const noun = arg(clause, 'objects');
  if (noun?.kind !== 'noun') return null;
  const ref = objectRefOf(noun, ctx, { triggerSubject: true });
  return ref.ok && ref.value.kind === 'triggerSubject' ? ref.value : null;
}

const DOUBLE: Lowering<IrClause, Effects> = {
  head: 'doubleNextCombatDamage',
  id: 'lower.double-next-combat-damage',
  needs: ['effect:doubleNextCombatDamage', 'selector:triggerSubject'],
  lower(clause, ctx) {
    const by = subjectOf(clause, ctx);
    if (by === null) return failure(clause);
    const effect: Effect = { kind: 'doubleNextCombatDamage', by, duration: 'untilEndOfTurn' };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

const PREVENT: Lowering<IrClause, Effects> = {
  head: 'preventNextCombatDamage',
  id: 'lower.prevent-next-combat-damage',
  needs: ['effect:preventDamage', 'selector:triggerSubject'],
  lower(clause, ctx) {
    const by = subjectOf(clause, ctx);
    if (by === null) return failure(clause);
    const effect: Effect = {
      kind: 'preventDamage',
      scope: 'combat',
      amount: 'all',
      to: { kind: 'any' },
      by,
      once: true,
      duration: 'untilEndOfTurn',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "The next time that creature would deal damage this turn, prevent that damage." (issue 1052, Dazzling Reflection; CR 615.1, 615.8, 609.7a): a `preventDamage` of all damage, combat or
 * not, dealt by the creature, used up by the first damage event it prevents (`once`). "That creature" is the target of the spell or ability (fixed as it resolves) or the subject of the
 * trigger; anything else is refused.
 */
const PREVENT_ANY: Lowering<IrClause, Effects> = {
  head: 'preventNextDamage',
  id: 'lower.prevent-next-damage',
  needs: ['effect:preventDamage'],
  lower(clause, ctx) {
    const noun = arg(clause, 'objects');
    if (noun?.kind !== 'noun') return failure(clause);
    const ref = objectRefOf(noun, ctx, { triggerSubject: true });
    if (!ref.ok || (ref.value.kind !== 'target' && ref.value.kind !== 'triggerSubject')) {
      return failure(clause);
    }
    const effect: Effect = {
      kind: 'preventDamage',
      scope: 'all',
      amount: 'all',
      to: { kind: 'any' },
      by: ref.value,
      once: true,
      duration: 'untilEndOfTurn',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const NEXT_COMBAT_DAMAGE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DOUBLE,
  PREVENT,
  PREVENT_ANY,
];
