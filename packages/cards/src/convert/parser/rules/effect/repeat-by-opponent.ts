/** Effect rule of Trade Secrets: a process that the targeted opponent may repeat. */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.draws-repeated-by-opponent`: "target opponent draws two cards, then you draw up to four cards. that opponent may repeat this process as many times as they choose" (Trade
 * Secrets; CR 608.2c, 608.2d). The two sentences are one process. Not read: other numbers of cards written as words other than these, another player, "you may repeat".
 */
export const EFFECT_DRAWS_REPEATED_BY_OPPONENT = defineRule<Clauses>({
  id: 'effect.draws-repeated-by-opponent',
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'target opponent draws two cards, then you draw up to four cards. that opponent may repeat this process as many times as they choose',
    'Target opponent draws two cards, then you draw up to four cards. That opponent may repeat this process as many times as they choose',
  ],
  rejects: [
    'target opponent draws two cards, then you draw up to four cards',
    'target opponent draws two cards, then you draw four cards. that opponent may repeat this process as many times as they choose',
    'target opponent draws two cards, then you draw up to four cards. you may repeat this process as many times as you choose',
    'target player draws two cards, then you draw up to four cards. that opponent may repeat this process as many times as they choose',
    'target opponent draws three cards, then you draw up to four cards. that opponent may repeat this process as many times as they choose',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /target opponent draws two cards, then you draw up to four cards\. that opponent may repeat this process as many times as they choose(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause('effect.draws-repeated-by-opponent', 'drawsRepeatedByOpponent', {}, span)],
      pos: r.pos,
    };
  },
});
