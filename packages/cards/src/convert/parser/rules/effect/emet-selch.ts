/**
 * Effect rules of the Emet-Selch deck (issue 1101): "counter the chosen spell unless its controller pays {1} for each card in your graveyard" (Swallowed by Leviathan). The engine runs
 * `counterUnlessPays` with a counted generic amount, read as the effect resolves; the lowering is `lower/galadriel-g3.ts`'s `counterUnlessPaysAmount`.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, single } from './operands';

/**
 * `effect.counter-unless-pays-each`: "counter the chosen spell unless its controller pays {1} for each card in your graveyard", "counter target spell unless its controller pays {1} for
 * each creature you control" (CR 701.6 counter; CR 118.12a: the controller of the spell may pay the cost as the effect resolves; CR 608.2c: the count is read as it resolves, after the
 * instructions before it; CR 107.3 mana symbols). Exactly "{1}" for each object a count names. Not read: other symbols, a fixed cost besides (`effect.counter-unless-pays-plus`), "up to
 * one", a spell or ability, "that player" or "you" paying, anything after the count.
 */
export const EFFECT_COUNTER_UNLESS_PAYS_EACH = defineRule<Clauses>({
  id: 'effect.counter-unless-pays-each',
  family: 'effect',
  leading: ['counter'],
  cites: [
    'CR 701.6 (Counter)',
    'CR 118.12a (Costs)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 107.3 (Mana and Mana Symbols)',
  ],
  examples: [
    'counter the chosen spell unless its controller pays {1} for each card in your graveyard',
    'counter target spell unless its controller pays {1} for each card in your graveyard',
    'counter target noncreature spell unless its controller pays {1} for each creature you control',
  ],
  rejects: [
    'counter the chosen spell unless its controller pays {2} for each card in your graveyard',
    'counter the chosen spell unless its controller pays {U} for each card in your graveyard',
    'counter the chosen spell unless its controller pays {1}',
    'counter the chosen spell unless that player pays {1} for each card in your graveyard',
    'counter the chosen spell unless you pay {1} for each card in your graveyard',
    'counter up to one target spell unless its controller pays {1} for each card in your graveyard',
    'counter target creature unless its controller pays {1} for each card in your graveyard',
    'counter the chosen spell unless its controller pays {1} for each card in your graveyard and draw a card',
  ],
  parse: single(
    'effect.counter-unless-pays-each',
    sequence(
      literal('counter '),
      family<IrNoun>('noun', { only: ['noun.target-spell', 'noun.the-chosen-spell'] }),
      literal(' unless its controller pays {1} '),
      family<IrAmount>('amount', { only: ['amount.for-each'] }),
    ),
    ([, objects, , amount]) => ({ verb: 'counterUnlessPaysAmount', args: { objects, amount } }),
  ),
});

/**
 * `effect.counter-unless-pays-x`: "counter target spell unless its controller pays {X}" (Spectral Denial, Clash of Wills, Logic Knot; CR 701.6, 118.12a, 107.3a): exactly {X}, the X
 * announced for the counterspell itself. The engine's `counterUnlessPays` with the amount `x`. Not read: another symbol next to it ({X}{X}, {X}{1}), "that player" or "you" paying, a
 * creature or other noun, anything after the cost.
 */
export const EFFECT_COUNTER_UNLESS_PAYS_X = defineRule<Clauses>({
  id: 'effect.counter-unless-pays-x',
  family: 'effect',
  leading: ['counter'],
  cites: [
    'CR 701.6 (Counter)',
    'CR 118.12a (Costs)',
    'CR 107.3a (Mana and Mana Symbols)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'counter target spell unless its controller pays {X}',
    'counter target noncreature spell unless its controller pays {X}',
  ],
  rejects: [
    'counter target spell unless its controller pays {X}{X}',
    'counter target spell unless its controller pays {X}{1}',
    'counter target spell unless its controller pays {1}',
    'counter target spell unless that player pays {X}',
    'counter target spell unless you pay {X}',
    'counter target creature unless its controller pays {X}',
    'counter target spell unless its controller pays {X} and draw a card',
    'counter target spell unless its controller pays {x}x',
  ],
  parse: single(
    'effect.counter-unless-pays-x',
    sequence(
      literal('counter '),
      family<IrNoun>('noun', { only: ['noun.target-spell'] }),
      literal(' unless its controller pays '),
      spanned(pattern(/\{X\}(?![\p{L}\p{N}{])/iu)),
    ),
    ([, objects, , x]): { verb: string; args: { objects: IrNoun; amount: IrAmount } } => ({
      verb: 'counterUnlessPaysAmount',
      args: { objects, amount: { kind: 'x', span: x.span } },
    }),
  ),
});

export const EMET_SELCH_EFFECT_RULES = [
  EFFECT_COUNTER_UNLESS_PAYS_EACH,
  EFFECT_COUNTER_UNLESS_PAYS_X,
].map(quietly);
