/**
 * Effect rules of the Open Hostility group A: "creatures your opponents control block this turn if able, and you choose how those creatures block" (Brutal Hordechief; CR 509.1a, 509.1c,
 * 611.2c) and "sacrifice it and attach ~ to a creature you control. If you do, ..." (Breath of Fury; CR 701.3, 701.21a, 500.8, the two sentences kept together by the segmenter).
 */
import { pattern } from '../../combinators';
import { defineRule, quietly } from '../registry';
import { type Clauses, single } from './operands';

const BLOCK_ID = 'effect.opponents-block-you-choose';

export const EFFECT_OPPONENTS_BLOCK_YOU_CHOOSE = defineRule<Clauses>({
  id: BLOCK_ID,
  family: 'effect',
  leading: ['creatures'],
  cites: ['CR 509.1a (Declare Blockers Step)', 'CR 509.1c (Declare Blockers Step)'],
  examples: [
    'creatures your opponents control block this turn if able, and you choose how those creatures block',
    'Creatures your opponents control block this turn if able, and you choose how those creatures block',
  ],
  rejects: [
    'creatures your opponents control block this turn if able',
    'creatures your opponents control block this turn if able, and you choose how those creatures attack',
    'creatures you control block this turn if able, and you choose how those creatures block',
    'creatures your opponents control block this combat if able, and you choose how those creatures block',
    'creatures your opponents control block this turn if able, and you choose how those creatures block and draw a card',
  ],
  parse: single(
    BLOCK_ID,
    pattern(
      /creatures your opponents control block this turn if able, and you choose how those creatures block(?=\.|$)/iu,
    ),
    () => ({ verb: 'opponentsBlockYouChoose', args: {} }),
  ),
});

const REATTACH_ID = 'effect.sacrifice-it-reattach';

export const EFFECT_SACRIFICE_IT_REATTACH = defineRule<Clauses>({
  id: REATTACH_ID,
  family: 'effect',
  leading: ['sacrifice'],
  cites: ['CR 701.3 (Attach)', 'CR 701.21a (Sacrifice)', 'CR 500.8 (General)'],
  examples: [
    'sacrifice it and attach ~ to a creature you control. If you do, untap all creatures you control and after this phase, there is an additional combat phase',
  ],
  rejects: [
    'sacrifice it and attach ~ to a creature you control',
    'sacrifice it and attach ~ to a creature. If you do, untap all creatures you control and after this phase, there is an additional combat phase',
    'sacrifice it and attach ~ to a creature you control. If you do, untap all creatures you control',
    'sacrifice it and attach ~ to a creature you control. If you do, untap all attacking creatures and after this phase, there is an additional combat phase',
    'sacrifice it. If you do, untap all creatures you control and after this phase, there is an additional combat phase',
  ],
  parse: single(
    REATTACH_ID,
    pattern(
      /sacrifice it and attach ~ to a creature you control\. if you do, untap all creatures you control and after this phase, there is an additional combat phase(?=\.|$)/iu,
    ),
    () => ({ verb: 'sacrificeItAndReattach', args: {} }),
  ),
});

export const OPEN_HOSTILITY_A_EFFECT_RULES = [
  EFFECT_OPPONENTS_BLOCK_YOU_CHOOSE,
  EFFECT_SACRIFICE_IT_REATTACH,
].map(quietly);
