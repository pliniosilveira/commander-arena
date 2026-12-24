/**
 * Lowering of "~ becomes a copy of target creature you control until end of turn, except it isn't legendary and it's a Robot artifact in addition to its other types" (Shore
 * Leave Planet; CR 707.2, 707.9b, 205.4a): the engine's `becomeCopy` of this permanent, of the target, for the turn, without the supertype legendary, with the creature type and the
 * card type of the exception; or (Mirror of the Forebears) with the card type artifact alone.
 */
import type { CardType, Subtype } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

const BECOME_COPY_EXCEPT_TYPES: Lowering<IrClause, Effects> = {
  head: 'becomeCopyExceptTypes',
  id: 'lower.become-copy-except-types',
  needs: ['effect:becomeCopy', 'selector:target', 'selector:this', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    const of = operand(clause, 'of');
    const types = clause.args.exceptTypes;
    if (
      objects?.kind !== 'noun' ||
      of?.kind !== 'noun' ||
      types?.kind !== 'typeList' ||
      clause.duration?.scope !== 'untilEndOfTurn'
    ) {
      return failure(clause);
    }
    const self = objectRefOf(objects, ctx);
    if (!self.ok) return self;
    if (self.value.kind !== 'this') return failure(clause);
    const source = objectRefOf(of, ctx);
    if (!source.ok) return source;
    return {
      ok: true,
      value: [
        {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: source.value,
          duration: 'untilEndOfTurn',
          ...(clause.args.removeLegendary?.kind === 'flag'
            ? { removeSupertypes: ['legendary' as const] }
            : {}),
          ...(types.subtypes.length === 0 ? {} : { addSubtypes: types.subtypes as Subtype[] }),
          addTypes: (types.cardTypes ?? []) as CardType[],
        },
      ],
      rule: clause.rule,
    };
  },
};

export const BECOME_COPY_EXCEPT_TYPES_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  BECOME_COPY_EXCEPT_TYPES,
];
