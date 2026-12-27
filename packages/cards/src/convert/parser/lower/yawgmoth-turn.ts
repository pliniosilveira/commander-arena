/**
 * Clause lowerings of "Until end of turn, you may play lands and cast spells from your graveyard. If a card would be put into your graveyard from anywhere this turn, exile that
 * card instead." (CR 305.1, 601.2, 611.2a, 614.1a): `mayCastSpells` with `lands` and `exileYourCardsInsteadOfGraveyardThisTurn`.
 */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

export const PLAY_AND_CAST_FROM_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'playAndCastFromGraveyard',
  id: 'lower.play-and-cast-from-graveyard',
  needs: ['effect:mayCastSpells', 'duration:untilEndOfTurn'],
  lower(clause) {
    return {
      ok: true,
      value: [{ kind: 'mayCastSpells', spells: {}, duration: 'untilEndOfTurn', lands: true }],
      rule: clause.rule,
    };
  },
};

export const EXILE_YOUR_CARDS_THIS_TURN: Lowering<IrClause, Effects> = {
  head: 'exileYourCardsThisTurn',
  id: 'lower.exile-your-cards-this-turn',
  needs: ['effect:exileYourCardsInsteadOfGraveyardThisTurn'],
  lower(clause) {
    return {
      ok: true,
      value: [{ kind: 'exileYourCardsInsteadOfGraveyardThisTurn' }],
      rule: clause.rule,
    };
  },
};

export const CAST_SPELLS_FROM_GRAVEYARD_THIS_TURN: Lowering<IrClause, Effects> = {
  head: 'castSpellsFromGraveyardThisTurn',
  id: 'lower.cast-spells-from-graveyard-this-turn',
  // The permission is optional anyway: nobody has to cast.
  acceptsOptional: true,
  needs: ['effect:mayCastSpells', 'duration:untilEndOfTurn'],
  lower(clause) {
    return {
      ok: true,
      value: [{ kind: 'mayCastSpells', spells: {}, duration: 'untilEndOfTurn' }],
      rule: clause.rule,
    };
  },
};

export const CAST_FROM_ANY_GRAVEYARD_AND_EXILE: Lowering<IrClause, Effects> = {
  head: 'castFromAnyGraveyardAndExile',
  id: 'lower.cast-from-any-graveyard-and-exile',
  needs: ['effect:mayCastSpells', 'duration:untilEndOfTurn'],
  lower(clause) {
    return {
      ok: true,
      value: [
        {
          kind: 'mayCastSpells',
          spells: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
          duration: 'untilEndOfTurn',
          anyGraveyard: true,
          exileInstead: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const EXILE_SELF_THEN_RETURN: Lowering<IrClause, Effects> = {
  head: 'exileSelfThenReturn',
  id: 'lower.exile-self-then-return',
  needs: ['effect:exile', 'effect:moveToZone', 'selector:moved'],
  lower(clause) {
    return {
      ok: true,
      value: [
        { kind: 'exile', objects: { kind: 'this' } },
        { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'battlefield', controller: 'you' },
      ],
      rule: clause.rule,
    };
  },
};

export const DESTROY_ALL_OF_CHOSEN_KIND: Lowering<IrClause, Effects> = {
  head: 'destroyAllOfChosenKind',
  id: 'lower.destroy-all-of-chosen-kind',
  needs: ['effect:chooseOne', 'effect:destroy'],
  lower(clause) {
    const destroy = (type: 'artifact' | 'enchantment') => ({
      label: type === 'artifact' ? 'Artifact' : 'Enchantment',
      effect: {
        kind: 'destroy' as const,
        objects: { kind: 'each' as const, filter: { types: [type] } },
      },
    });
    return {
      ok: true,
      value: [{ kind: 'chooseOne', options: [destroy('artifact'), destroy('enchantment')] }],
      rule: clause.rule,
    };
  },
};
