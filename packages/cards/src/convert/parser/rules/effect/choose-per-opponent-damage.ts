/**
 * Effect rule of the Turtle Power deck (Shellshock): "For each opponent, choose up to one target creature that player controls. ~ deals X damage to each of those creatures."
 * (CR 115.1, 601.2c: one slot that takes at most one target of each opponent; CR 120.3: damage). The two sentences are one instruction that `splitSentences` keeps together; the
 * clause is the engine's `dealDamage` to the targets of a `onePerOpponent` slot. The sentence after it ("you create a Mutagen token for each creature dealt damage this way") is its own.
 */
import { literal, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { perOpponentNoun } from './angels';
import { DAMAGE_AMOUNT } from './bite';
import { type Clauses, makeClause } from './operands';

const CHOOSE = 'for each opponent, choose up to one target ';
const ID = 'effect.choose-per-opponent-deal-damage';

export const EFFECT_CHOOSE_PER_OPPONENT_DEAL_DAMAGE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 120.3 (Damage)',
  ],
  examples: [
    'for each opponent, choose up to one target creature that player controls. ~ deals X damage to each of those creatures',
    'for each opponent, choose up to one target creature that player controls. ~ deals 2 damage to each of those creatures',
  ],
  rejects: [
    'for each opponent, choose up to one target creature that player controls',
    'for each opponent, choose up to one target creature that player controls. ~ deals X damage to each of those players',
    'for each opponent, choose one target creature that player controls. ~ deals X damage to each of those creatures',
    'for each opponent, choose up to one target creature you control. ~ deals X damage to each of those creatures',
    'for each player, choose up to one target creature that player controls. ~ deals X damage to each of those creatures',
    'for each opponent, choose up to one target creature that player controls. ~ deals X damage to one of those creatures',
  ],
  parse: (ctx, pos) => {
    const head = literal(CHOOSE)(ctx, pos);
    if (!head.ok) return head;
    const noun = perOpponentNoun(ctx, pos, 'choose', head.pos, ID);
    if (!noun.ok) return noun;
    const tail = sequence(
      literal('. ~ deals '),
      DAMAGE_AMOUNT,
      literal(' to each of those creatures'),
    )(ctx, noun.pos);
    if (!tail.ok) return tail;
    const [, amount]: [string, IrAmount, string] = tail.value;
    const span = { start: pos, end: tail.pos };
    return {
      ok: true,
      value: [makeClause(ID, 'dealDamage', { amount, to: noun.value }, span)],
      pos: tail.pos,
    };
  },
});

export const CHOOSE_PER_OPPONENT_DAMAGE_EFFECT_RULES = [EFFECT_CHOOSE_PER_OPPONENT_DEAL_DAMAGE].map(
  quietly,
);
