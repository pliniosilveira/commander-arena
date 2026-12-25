/**
 * Effect rule of Tariel, Reckoner of Souls (CR 115.1, 608.2c, 400.7, 110.2a): `effect.put-random-card-of-target-opponent`.
 */
import { pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { NO_PARTS, toFilter } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { single } from './operands';

const ID = 'effect.put-random-card-of-target-opponent';

/**
 * `effect.put-random-card-of-target-opponent`: "choose a creature card at random from target opponent's graveyard. put that card onto the battlefield under your control" (CR 115.1: the
 * only target is the opponent; CR 608.2c: the card is picked by the game's seeded generator as the ability resolves; CR 110.2a: it enters under your control). The engine's
 * `chooseRandomFromGraveyard` of the target player's graveyard and a move of the card it picked. Not read: another kind of card, "at random" missing, "target player", another zone.
 */
export const EFFECT_PUT_RANDOM_CARD_OF_TARGET_OPPONENT = defineRule({
  id: ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    "choose a creature card at random from target opponent's graveyard. put that card onto the battlefield under your control",
    'Choose a creature card at random from target opponent’s graveyard. Put that card onto the battlefield under your control',
  ],
  rejects: [
    "choose a creature card from target opponent's graveyard. put that card onto the battlefield under your control",
    "choose a card at random from target opponent's graveyard. put that card onto the battlefield under your control",
    "choose a creature card at random from target player's graveyard. put that card onto the battlefield under your control",
    "choose a creature card at random from target opponent's graveyard. put that card onto the battlefield",
    "choose a creature card at random from target opponent's graveyard",
  ],
  parse: single(
    ID,
    spanned(
      sequence(
        pattern(/choose a creature card at random from /iu),
        satisfy(
          family<IrNoun>('noun', { only: ['noun.player'] }),
          (noun) => noun.det === 'target' && noun.filter.player === 'opponent',
        ),
        pattern(
          /['’]s graveyard\. put that card onto the battlefield under your control(?![\p{L}\p{N}])/iu,
        ),
      ),
    ),
    ({ span, value: [, player] }) => ({
      verb: 'putRandomGraveyardCardOfPlayer',
      args: {
        player,
        card: {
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
          rule: ID,
        },
      },
    }),
  ),
});

export const RANDOM_OPPONENT_GRAVEYARD_EFFECT_RULES = [EFFECT_PUT_RANDOM_CARD_OF_TARGET_OPPONENT];
