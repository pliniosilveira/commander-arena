/**
 * Effect rule of Sudden Salvation: "Choose up to three target permanent cards in graveyards that were put there from the battlefield this turn." (CR 115.1, 601.2c, 404.1, 700.4).
 */
import { literal, sequence } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, operands, single } from './operands';

/**
 * `effect.choose-up-to-n-graveyard-cards-from-battlefield`: "choose up to three target permanent cards in graveyards that were put there from the battlefield this turn" (CR 115.1,
 * 601.2c: the targets are chosen as the spell is cast, "up to" lets the player choose fewer; CR 404.1, 700.4: cards of any graveyards that went there from the battlefield this turn).
 * The words only name the targets for the sentences after, which say "them": the engine's targets of the spell, with no effect of its own. Not read: one target, an exact count, the
 * cards of one graveyard, no words about this turn.
 */
export const EFFECT_CHOOSE_UP_TO_N_GRAVEYARD_CARDS_FROM_BATTLEFIELD = defineRule<Clauses>({
  id: 'effect.choose-up-to-n-graveyard-cards-from-battlefield',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 404.1 (Graveyard)',
    'CR 700.4 (Dies)',
  ],
  examples: [
    'choose up to three target permanent cards in graveyards that were put there from the battlefield this turn',
    'choose up to two target creature cards in graveyards that were put there from the battlefield this turn',
  ],
  rejects: [
    'choose three target permanent cards in graveyards that were put there from the battlefield this turn',
    'choose up to three target permanent cards in graveyards',
    'choose up to three target permanent cards in your graveyard that were put there from the battlefield this turn',
    'choose up to one target permanent card in graveyards that was put there from the battlefield this turn',
  ],
  parse: single(
    'effect.choose-up-to-n-graveyard-cards-from-battlefield',
    sequence(
      literal('choose '),
      operands(
        ['noun.target-cards-in-graveyards-put-from-battlefield'],
        'effect.choose-up-to-n-graveyard-cards-from-battlefield',
        {
          accept: (noun) => noun.upTo && noun.plural && noun.count?.kind === 'number',
          locate: (noun) => noun.span.start,
        },
      ),
    ),
    ([, what]) => ({ verb: 'chooseTarget', args: { what } }),
  ),
});
