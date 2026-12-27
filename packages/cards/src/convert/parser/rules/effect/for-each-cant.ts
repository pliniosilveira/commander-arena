/**
 * `effect.for-each-cant-draw`: "For each opponent who can't, you draw a card." (Aclazotz, Deepest Betrayal; CR 101.3, 609.3, 608.2c): the count said first, after an instruction to each
 * opponent ("each opponent discards a card"): the controller draws a card for each opponent who could not. The clause is the plain "draw" with that count; the lowering reads which
 * instruction came before. Only "you draw a card". Not read: another player drawing, more cards, a comma-less count.
 */
import { literal, quiet, sequence } from '../../combinators';
import type { IrAmount, IrArg, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.for-each-cant-draw';

export const EFFECT_FOR_EACH_CANT_DRAW = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: ['CR 101.3 (The Magic Golden Rules)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ["for each opponent who can't, you draw a card"],
  rejects: [
    "for each opponent who can't you draw a card",
    "for each opponent who can't, you draw two cards",
    "for each opponent who can't, target player draws a card",
    "for each player who can't, you draw a card",
  ],
  parse: single(
    ID,
    sequence(
      // Quiet: a count the rules do not read stops where the older rules stop (at "For each").
      quiet(family<IrAmount>('amount', { only: ['amount.for-each-opponent-who-cant'] })),
      literal(', you draw a card'),
    ),
    ([count]) => {
      const you: IrNoun = {
        kind: 'noun',
        det: 'you',
        filter: { raw: 'you' },
        upTo: false,
        plural: false,
        other: false,
        span: count.span,
        rule: ID,
      };
      return { verb: 'draw', args: { player: you, amount: count as IrArg } };
    },
  ),
});

export const FOR_EACH_CANT_EFFECT_RULES = [EFFECT_FOR_EACH_CANT_DRAW];
