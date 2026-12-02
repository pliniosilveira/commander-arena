/**
 * Effect rules of the Fae Dominion deck (issue 138): "counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control" (Spell Stutter). The
 * engine runs `counterUnlessPays` with a fixed generic cost and a counted generic amount, paid as one sum; the lowering is in `lower/fae-dominion.ts`.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrCost, IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, single } from './operands';

/**
 * `effect.counter-unless-pays-plus`: "counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control" (CR 701.6 counter; CR 118.12a: the
 * controller of the spell may pay the whole cost as the effect resolves; CR 608.2c: the count is read as it resolves; CR 107.3 mana symbols). A fixed generic cost, then exactly
 * "{1}" for each object a count names. Not read: other symbols, a number other than {1} for the count, "up to one" spells, a spell or ability, "that player" or "you" paying.
 */
export const EFFECT_COUNTER_UNLESS_PAYS_PLUS = defineRule<Clauses>({
  id: 'effect.counter-unless-pays-plus',
  family: 'effect',
  leading: ['counter'],
  cites: [
    'CR 701.6 (Counter)',
    'CR 118.12a (Costs)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 107.3 (Mana and Mana Symbols)',
  ],
  examples: [
    'counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control',
    'counter target spell unless its controller pays {1} plus an additional {1} for each creature you control',
    'counter target noncreature spell unless its controller pays {3} plus an additional {1} for each land you control',
  ],
  rejects: [
    'counter target spell unless its controller pays {2}',
    'counter target spell unless its controller pays {2} plus an additional {2} for each Faerie you control',
    'counter target spell unless its controller pays {2} plus an additional {1}',
    'counter target spell unless its controller pays {U} plus an additional {1} for each Faerie you control',
    'counter target spell unless that player pays {2} plus an additional {1} for each Faerie you control',
    'counter up to one target spell unless its controller pays {2} plus an additional {1} for each Faerie you control',
    'counter target creature unless its controller pays {2} plus an additional {1} for each Faerie you control',
    'counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control and draw a card',
  ],
  parse: single(
    'effect.counter-unless-pays-plus',
    sequence(
      literal('counter '),
      family<IrNoun>('noun', { only: ['noun.target-spell'] }),
      literal(' unless its controller pays '),
      // Generic mana only: the engine adds the counted amount to a generic number (CR 118.12a).
      satisfy(
        family<IrCost>('cost', { only: ['cost.mana'] }),
        (cost) => cost.kind === 'mana' && cost.symbols.every((symbol) => /^\d+$/.test(symbol)),
      ),
      literal(' plus an additional '),
      pattern(/\{1\}/),
      literal(' '),
      family<IrAmount>('amount', { only: ['amount.for-each'] }),
    ),
    ([, objects, , cost, , , , amount]) => ({
      verb: 'counterUnlessPaysAmount',
      args: {
        objects,
        amount,
        fixed: { kind: 'costList', costs: [cost], span: cost.span, rule: cost.rule },
      },
    }),
  ),
});

export const FAE_DOMINION_EFFECT_RULES = [EFFECT_COUNTER_UNLESS_PAYS_PLUS].map(quietly);
