/**
 * "{T}: Target player adds two mana of any one color. The next spell they cast this turn has cascade." (Bigger on the Inside; CR 106.4: mana a player adds goes into their pool; CR 106.1b: that
 * player picks the color; CR 605.1a: an ability with a target is not a mana ability; CR 702.85a: cascade).
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, single } from './operands';

export const EFFECT_PLAYER_ADDS_ANY_ONE_COLOR = defineRule<Clauses>({
  id: 'effect.player-adds-any-one-color',
  family: 'effect',
  leading: ['target'],
  cites: ['CR 106.4 (Mana)', 'CR 106.1b (Mana)', 'CR 605.1a (Mana Abilities)'],
  examples: ['target player adds two mana of any one color'],
  rejects: [
    'target player adds two mana of any color',
    'target player adds two mana of the chosen color',
    'target creature adds two mana of any one color',
    'target player adds zero mana of any one color',
    'target player adds two mana of any one color and draws a card',
  ],
  parse: single(
    'effect.player-adds-any-one-color',
    sequence(
      satisfy(family<IrNoun>('noun', { only: ['noun.player'] }), (noun) => noun.det === 'target'),
      literal(' adds '),
      satisfy(
        family<IrAmount>('amount', { only: ['amount.number'] }),
        (amount) => amount.kind === 'number' && amount.value >= 1,
      ),
      pattern(
        new RegExp(` mana of any one color${BOUNDARY}(?!\\s+(?:and|then)(?![\\p{L}\\p{N}]))`, 'u'),
      ),
    ),
    ([player, , quantity]) => ({ verb: 'addAnyOneColorToPlayer', args: { player, quantity } }),
  ),
});

export const EFFECT_THEIR_NEXT_SPELL_HAS_CASCADE = defineRule<Clauses>({
  id: 'effect.their-next-spell-has-cascade',
  family: 'effect',
  leading: ['the'],
  cites: ['CR 702.85a (Cascade)', 'CR 611.2a (Continuous Effects)'],
  examples: ['the next spell they cast this turn has cascade'],
  rejects: [
    'the next spell you cast this turn has cascade',
    'the next spell they cast this turn has storm',
    'the next creature spell they cast this turn has cascade',
    'the next spell they cast this turn has cascade and flying',
  ],
  parse: single(
    'effect.their-next-spell-has-cascade',
    pattern(
      new RegExp(`the next spell they cast this turn has cascade${BOUNDARY}(?! and\\b)`, 'iu'),
    ),
    () => ({ verb: 'theirNextSpellCascade', args: {} }),
  ),
});

export const THEIR_NEXT_SPELL_EFFECT_RULES = [
  EFFECT_PLAYER_ADDS_ANY_ONE_COLOR,
  quietly(EFFECT_THEIR_NEXT_SPELL_HAS_CASCADE),
];
