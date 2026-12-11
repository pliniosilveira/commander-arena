/**
 * Effect rules of the reanimation group of the Judith deck (issue 948): "Put them onto the battlefield under your control." after the cards were chosen as targets
 * (Command the Dreadhorde).
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

/**
 * `effect.put-them-onto-battlefield`: "put them onto the battlefield", "put them onto the battlefield under your control" (CR 400.7, 110.2a, 608.2c: the cards are new objects that enter
 * under the control of the player who puts them, so the bare form and "under your control" say the same). "Them" is the cards an earlier sentence chose as targets from graveyards
 * (the binding pass), and the lowering refuses any other "them". The same clause as `effect.put-it-onto-battlefield`, said of several cards. Not read: tapped, attacking, counters,
 * "under its owner's control" or "their owners' control", another zone, "put it", "put those cards", a "may".
 */
export const EFFECT_PUT_THEM_ONTO_BATTLEFIELD = defineRule<Clauses>({
  id: 'effect.put-them-onto-battlefield',
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 400.7 (General)',
    'CR 110.2a (Permanents)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['put them onto the battlefield', 'put them onto the battlefield under your control'],
  rejects: [
    'put them onto the battlefield tapped',
    "put them onto the battlefield under their owners' control",
    'put them onto the battlefield under your control tapped',
    'put them into your hand',
    'put them on top of your library',
    'put it onto the battlefield',
    'put those cards onto the battlefield',
    'put them onto the battlefield and draw a card',
    'put them onto the battlefield attacking',
  ],
  parse: single(
    'effect.put-them-onto-battlefield',
    sequence(
      literal('put '),
      family<IrNoun>('noun', { only: ['noun.them'] }),
      pattern(
        / onto the battlefield(?: under your control)?(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
      ),
    ),
    ([, objects]) => ({ verb: 'putMovedOntoBattlefield', args: { objects } }),
  ),
});

export const JUDITH_REANIMATE_EFFECT_RULES = [EFFECT_PUT_THEM_ONTO_BATTLEFIELD];
