/**
 * Lowering of "~ becomes a copy of the exiled creature, except it has \"Whenever this creature deals combat damage to a player, draw cards equal to its base power.\"" (Curie, Emergent
 * Intelligence; CR 707.2, 707.9b, 613.2a, 400.7j): the engine's `becomeCopy` of this permanent, with no duration, of the permanent the cost of the ability exiled (`movedFrom`: as it last
 * was on the battlefield, so the copy has what it was copying), with the triggered ability in quotes among the copiable values.
 */
import type { Ability } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { objectRefOf } from './nouns';
import { lowerQuotedGrantedAbilities } from './quoted-ability';
import type { Lowering } from './types';

const BECOME_COPY_OF_EXILED: Lowering<IrClause, Effects> = {
  head: 'becomeCopyOfExiled',
  id: 'lower.become-copy-of-exiled',
  needs: ['effect:becomeCopy', 'selector:this', 'selector:movedFrom'],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    const quoted = clause.args.addTriggered;
    if (
      objects?.kind !== 'noun' ||
      clause.args.of?.kind !== 'flag' ||
      quoted?.kind !== 'quoted' ||
      quoted.ability.kind !== 'triggered' ||
      // The exile cost of the ability is what "the exiled creature" names.
      ctx.owner !== 'ability' ||
      ctx.exiled !== 'cards'
    ) {
      return failure(clause);
    }
    const self = objectRefOf(objects, ctx);
    if (!self.ok) return self;
    if (self.value.kind !== 'this') return failure(clause);
    const granted = lowerQuotedGrantedAbilities(quoted, clause, ctx);
    if (!granted.ok) return granted;
    if (granted.value.some((a) => a.kind !== 'triggered')) return failure(clause);
    const abilities: Ability[] = [...granted.value];
    return {
      ok: true,
      value: [
        {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: { kind: 'movedFrom' },
          duration: 'permanent',
          abilities,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const BECOME_COPY_EXILED_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  BECOME_COPY_OF_EXILED,
];
