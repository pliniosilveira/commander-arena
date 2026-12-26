/**
 * Lowering of "for each creature attacking you or a planeswalker you control, create a token that's a copy of that creature and that's blocking that creature" (Mirror Match;
 * CR 506.3e, 509.1h, 707.2): the engine's `createCopies` of the group of attackers, each token entering blocking the creature it copies (`blockingOriginals`).
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

const COPIES_BLOCKING_EACH: Lowering<IrClause, Effects> = {
  head: 'createCopiesBlockingEach',
  id: 'lower.create-copies-blocking-each',
  needs: ['effect:createCopies', 'selector:attackingYou'],
  lower(clause, ctx) {
    const named = arg(clause, 'objects');
    if (named?.kind !== 'noun' || named.det !== 'each') return failure(clause);
    const objects = objectSelectorOf(named, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'each') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'createCopies', objects: objects.value, blockingOriginals: true }],
      rule: clause.rule,
    };
  },
};

/**
 * "For each attacking modified creature you control, create a tapped and attacking token that's a copy of that creature" (Mirror-Style Master; CR 508.4, 707.2): `createCopies` of the
 * group, tapped, then `enterAttacking` of the tokens made, which a later sentence can name ("those tokens").
 */
const COPIES_ATTACKING_EACH: Lowering<IrClause, Effects> = {
  head: 'createCopiesAttackingEach',
  id: 'lower.create-copies-attacking-each',
  needs: ['effect:createCopies', 'effect:enterAttacking'],
  lower(clause, ctx) {
    // CR 508.4: the tokens attack as the source does, so only where the source is the attacker.
    if (!ctx.selfAttackTrigger) return failure(clause);
    const named = arg(clause, 'objects');
    if (named?.kind !== 'noun' || named.det !== 'each') return failure(clause);
    const objects = objectSelectorOf(named, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'each') return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'createCopies', objects: objects.value, tapped: true },
        { kind: 'enterAttacking', objects: { kind: 'moved' } },
      ],
      rule: clause.rule,
    };
  },
};

export const COPIES_BLOCKING_ATTACKERS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  COPIES_BLOCKING_EACH,
  COPIES_ATTACKING_EACH,
];
