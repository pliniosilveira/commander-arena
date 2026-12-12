/**
 * Lowering of Anrakyr the Traveller: "You may cast an artifact spell from your hand or graveyard by paying life equal to its mana value rather than paying its mana cost." (CR 608.2g,
 * 118.9, 119.4, 601.2): the engine's `castFree` over the hand and the graveyard of the controller (`alsoGraveyard`) for the alternative cost `lifeForMana`.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure, operand } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

export const CAST_HAND_OR_GRAVEYARD_FOR_LIFE: Lowering<IrClause, Effects> = {
  head: 'castHandOrGraveyardForLife',
  acceptsOptional: true,
  id: 'lower.cast-hand-or-graveyard-for-life',
  needs: ['effect:castFree'],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    if (objects?.kind !== 'noun' || objects.det !== 'a') return failure(clause);
    // The cast is the controller's to decline, and the engine's `castFree` asks: the text must have said "you may" (in the rule, or just before it, as a triggered ability's own).
    const written = arg(clause, 'mayWritten');
    const said =
      (written?.kind === 'flag' && written.value) ||
      clause.optional ||
      /you may $/iu.test(ctx.text.slice(0, clause.span.start));
    if (!said) return failure(clause);
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'castFree',
          objects: { kind: 'choose', filter: filter.value, alsoGraveyard: true },
          lifeForMana: true,
        },
      ],
      rule: clause.rule,
    };
  },
};
