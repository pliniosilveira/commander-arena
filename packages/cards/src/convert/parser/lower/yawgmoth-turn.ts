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
