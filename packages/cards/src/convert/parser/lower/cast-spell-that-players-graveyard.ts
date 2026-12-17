/**
 * Lowering of Whispersteel Dagger: "you may cast a creature spell from that player's graveyard this turn, and you may spend mana as though it were mana of any color to cast that spell"
 * (CR 601.2, 611.2a, 108.3, 609.4b): the engine's `mayCastSpells` over the graveyard of the player the trigger is about, for one spell, paid with mana of any color.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

export const MAY_CAST_SPELL_FROM_THAT_PLAYERS_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'mayCastSpellFromThatPlayersGraveyard',
  id: 'lower.may-cast-spell-from-that-players-graveyard',
  // "You may" is the permission's own: nobody has to cast.
  acceptsOptional: true,
  needs: ['effect:mayCastSpells', 'duration:untilEndOfTurn'],
  lower(clause) {
    const objects = operand(clause, 'objects');
    if (objects?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'mayCastSpells',
          spells: filter.value,
          duration: 'untilEndOfTurn',
          graveyardOf: { kind: 'triggerPlayer' },
          anyManaColor: true,
          once: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "You may cast a creature spell from your graveyard this turn" (Chainer, Nightmare Adept; CR 601.2, 611.2a, 108.3): the engine's `mayCastSpells` over the controller's own graveyard,
 * for one spell (`once`). Each resolution makes a permission of its own.
 */
export const MAY_CAST_SPELL_FROM_YOUR_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'mayCastSpellFromYourGraveyard',
  id: 'lower.may-cast-spell-from-your-graveyard',
  // "You may" is the permission's own: nobody has to cast.
  acceptsOptional: true,
  needs: ['effect:mayCastSpells', 'duration:untilEndOfTurn'],
  lower(clause) {
    const objects = operand(clause, 'objects');
    if (objects?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        { kind: 'mayCastSpells', spells: filter.value, duration: 'untilEndOfTurn', once: true },
      ],
      rule: clause.rule,
    };
  },
};
