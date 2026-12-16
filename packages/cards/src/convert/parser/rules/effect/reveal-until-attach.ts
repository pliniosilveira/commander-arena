/**
 * Effect rule of Shifting Shadow: "Reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield and attach ¤ to it, then put all other
 * cards revealed this way on the bottom of your library in a random order." (CR 701.20, 401.4, 401.5, 701.3, 303.4f, 113.6): `¤` is the name of the Aura that gives the quoted ability, which
 * is attached to the card put onto the battlefield. The lowering reads it only in an ability a static ability gives.
 */
import { literal, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

/**
 * `effect.reveal-until-attach`: the two sentences that `segment.ts` keeps together ("Put that card ..." follows the reveal). The engine's `revealUntil` that puts the card found onto the
 * battlefield and goes on with the rest, then an `attach` of the permanent that gives the ability to that card. Not read: the card put anywhere but the battlefield, "tapped", another thing
 * attached, the rest anywhere but the bottom of the library, another order, a name that is not the one of the permanent giving the ability.
 */
export const EFFECT_REVEAL_UNTIL_ATTACH = defineRule<Clauses>({
  id: 'effect.reveal-until-attach',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 401.4 (Library)',
    'CR 401.5 (Library)',
    'CR 701.3 (Attach)',
    'CR 303.4f (Auras)',
  ],
  examples: [
    'reveal cards from the top of your library until you reveal a creature card. put that card onto the battlefield and attach ¤ to it, then put all other cards revealed this way on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a land card. put that card onto the battlefield and attach ¤ to it, then put all other cards revealed this way on the bottom of your library in a random order',
  ],
  rejects: [
    'reveal cards from the top of your library until you reveal a creature card. put that card onto the battlefield and attach ¤ to it',
    'reveal cards from the top of your library until you reveal a creature card. put that card onto the battlefield tapped and attach ¤ to it, then put all other cards revealed this way on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a creature card. put that card into your hand and attach ¤ to it, then put all other cards revealed this way on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a creature card. put that card onto the battlefield and attach ~ to it, then put all other cards revealed this way on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a creature card. put that card onto the battlefield and attach ¤ to it, then put all other cards revealed this way into your graveyard',
    'reveal cards from the top of your library until you reveal a creature card. put that card onto the battlefield and attach ¤ to it, then put all other cards revealed this way on the bottom of your library in any order',
    'reveal cards from the top of your library until you reveal two creature cards. put that card onto the battlefield and attach ¤ to it, then put all other cards revealed this way on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a creature card. put that card onto the battlefield and attach ¤ to target creature, then put all other cards revealed this way on the bottom of your library in a random order',
  ],
  parse: single(
    'effect.reveal-until-attach',
    sequence(
      literal('reveal cards from the top of your library until you reveal '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      literal('. put that card onto the battlefield and attach '),
      family<IrNoun>('noun', { only: ['noun.granter'] }),
      literal(
        ' to it, then put all other cards revealed this way on the bottom of your library in a random order',
      ),
    ),
    ([, card, , granter]) => ({
      verb: 'revealUntilAttach',
      args: { card: { ...card, upTo: false, plural: false }, granter },
    }),
  ),
});

export const REVEAL_UNTIL_ATTACH_EFFECT_RULES = [EFFECT_REVEAL_UNTIL_ATTACH];
