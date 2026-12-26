/** The lowering of `rules/effect/becomes-named-creature.ts` (CR 205.1a, 205.4a, 612.8, 613.1d): `setTypes` and `loseAllAbilities`, with no end. */
import type { IrClause } from '../ir/types';
import { arg, type Effects, eachObject, failure } from './clauses';
import type { Lowering } from './types';

export const BECOMES_NAMED_CREATURE: Lowering<IrClause, Effects> = {
  head: 'becomesNamedCreature',
  id: 'lower.becomes-named-creature',
  needs: ['effect:setTypes', 'effect:loseAllAbilities', 'selector:target'],
  lower(clause, ctx) {
    const power = arg(clause, 'power');
    const toughness = arg(clause, 'toughness');
    const subtype = arg(clause, 'subtype');
    const name = arg(clause, 'called');
    if (
      power?.kind !== 'number' ||
      toughness?.kind !== 'number' ||
      subtype?.kind !== 'name' ||
      name?.kind !== 'name'
    ) {
      return failure(clause);
    }
    const legendary = arg(clause, 'legendary') !== undefined;
    return eachObject(clause, ctx, (objects) => ({
      kind: 'sequence',
      effects: [
        {
          kind: 'setTypes',
          objects,
          types: ['creature'],
          subtypes: [subtype.name],
          ...(legendary ? { supertypes: ['legendary' as const] } : {}),
          name: name.name,
          basePt: { power: power.value, toughness: toughness.value },
          duration: 'permanent',
        },
        { kind: 'loseAllAbilities', objects, duration: 'permanent' },
      ],
    }));
  },
};
