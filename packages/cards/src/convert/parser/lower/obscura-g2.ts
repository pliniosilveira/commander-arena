/**
 * Lowerings of the Obscura Operation deck, group 2 (issue 174): "have ~ become a copy of another target creature until end of turn, except it's 1/4 and has \"~ can't be blocked.\""
 * (Cephalid Facetaker; CR 707.2, 707.9b, 707.9d): the engine's `becomeCopy` of this permanent with `setPt` and the quoted static ability in `abilities`.
 */
import type { Ability } from '@commander-arena/engine';
import { bind } from '../ir/bind';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure, operand } from './clauses';
import { lateLowerers } from './late';
import { objectRefOf } from './nouns';
import { type Lowering, newContext } from './types';

const BECOME_COPY_EXCEPT_SIZE_ABILITY: Lowering<IrClause, Effects> = {
  head: 'becomeCopyExceptSizeAbility',
  id: 'lower.become-copy-except-size-ability',
  needs: ['effect:becomeCopy', 'selector:target', 'selector:this', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    const of = operand(clause, 'of');
    const size = arg(clause, 'basePt');
    const quoted = arg(clause, 'ability');
    if (
      objects?.kind !== 'noun' ||
      of?.kind !== 'noun' ||
      size?.kind !== 'basePt' ||
      quoted?.kind !== 'quoted' ||
      quoted.ability.kind !== 'static' ||
      clause.duration?.scope !== 'untilEndOfTurn'
    ) {
      return failure(clause);
    }
    const self = objectRefOf(objects, ctx);
    if (!self.ok) return self;
    if (self.value.kind !== 'this') return failure(clause);
    const source = objectRefOf(of, ctx);
    if (!source.ok) return source;
    const bound = bind(quoted.ability, {});
    if (!bound.ok || bound.ability.kind !== 'static') return failure(clause);
    const general = lateLowerers();
    if (general === null) return failure(clause);
    const own = newContext('ability', ['creature'], [], ctx.cardName);
    const lowered = general.static(bound.ability, own);
    if (!lowered.ok) return failure(clause, lowered.needs);
    const abilities: Ability[] = [];
    for (const ability of lowered.value) {
      if (ability.kind !== 'static' || ability.condition !== undefined) return failure(clause);
      abilities.push(ability);
    }
    if (abilities.length === 0 || own.usesX) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: source.value,
          duration: 'untilEndOfTurn',
          setPt: { power: size.power, toughness: size.toughness },
          abilities,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "If you do, ~ becomes a copy of that creature until end of turn." (Identity Thief; CR 707.2, 608.2h): the engine's `becomeCopy` of this permanent, of the target an exile of the same
 * text sent away: the object is gone from the battlefield by then, so its last-known information is copied.
 */
const BECOME_COPY_OF_THAT: Lowering<IrClause, Effects> = {
  head: 'becomeCopyOfThat',
  id: 'lower.become-copy-of-that',
  needs: ['effect:becomeCopy', 'selector:target', 'selector:this', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const of = operand(clause, 'of');
    if (
      of?.kind !== 'noun' ||
      of.det !== 'anaphor' ||
      clause.duration?.scope !== 'untilEndOfTurn'
    ) {
      return failure(clause);
    }
    // Only the target an exile before it named: "that creature" is then the object the exile sent away, whichever noun the binding pass gave it.
    if (of.ref === undefined || ctx.exiledRef === null || of.ref !== ctx.exiledRef) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: { kind: 'target', id: ctx.exiledRef },
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const OBSCURA_G2_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  BECOME_COPY_EXCEPT_SIZE_ABILITY,
  BECOME_COPY_OF_THAT,
];
