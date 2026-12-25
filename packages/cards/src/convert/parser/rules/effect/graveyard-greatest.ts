/**
 * `effect.return-greatest-power-card-to-hand`: "return to your hand the creature card in your graveyard with the greatest power" (Desecrator Hag; CR 608.2d, 208.1, 404.1), with the
 * sentence that says a tie is the controller's choice. The card is not targeted: it is chosen as the ability resolves. The engine's `choose` of `greatest` power among the creature
 * cards of the controller's graveyard. Not read: another stat or kind of card, another graveyard or zone, a number, a rider after "hand".
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { NO_PARTS, toFilter } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { single } from './operands';

const RULE = 'effect.return-greatest-power-card-to-hand';

export const EFFECT_RETURN_GREATEST_POWER_CARD_TO_HAND = defineRule({
  id: RULE,
  family: 'effect',
  leading: ['return'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 208.1 (Power/Toughness)'],
  examples: [
    'return to your hand the creature card in your graveyard with the greatest power',
    'return to your hand the creature card in your graveyard with the greatest power. If two or more cards are tied for greatest power, you choose one of them',
  ],
  rejects: [
    'return to your hand the creature card in your graveyard with the greatest toughness',
    'return to your hand the creature card in a graveyard with the greatest power',
    'return to your hand the artifact card in your graveyard with the greatest power',
    'return to your hand the creature cards in your graveyard with the greatest power',
    'return to the battlefield the creature card in your graveyard with the greatest power',
    'return to your hand the creature card in your graveyard with the greatest power and draw a card',
    'return to your hand the creature card in your graveyard with the greatest power. If two or more cards are tied for greatest power, you choose two of them',
  ],
  parse: single(
    RULE,
    spanned(
      pattern(
        /return to your hand the creature card in your graveyard with the greatest power(?:\. if two or more cards are tied for greatest power, you choose one of them)?(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
      ),
    ),
    ({ span }) => {
      const card: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: {
          ...toFilter('graveyard', { ...NO_PARTS, types: ['creature'] }, 'creature card'),
          card: true,
        },
        upTo: false,
        plural: false,
        other: false,
        span,
        rule: RULE,
      };
      return { verb: 'returnGreatestPowerCardToHand', args: { card } };
    },
  ),
});
