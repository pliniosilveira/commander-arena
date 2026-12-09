/**
 * Effect rule of Wurmquake: "Then for each opponent with three or more poison counters, you create another one of those tokens." More tokens of the kind the instruction before it made, one
 * for each player of a group. The lowering is `lower.create-of-those-tokens` in `lower/prismari-g1.ts` (`createToken` of the last token, counted by a `playerCount`).
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { playersWithPoison } from '../noun/players-with-poison';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.create-another-of-those-tokens-per-player';

/**
 * `effect.create-another-of-those-tokens-per-player`: "for each opponent with three or more poison counters, you create another one of those tokens", "for each opponent, create another one
 * of those tokens" (Wurmquake; CR 111.4, 122.1, 102.2, 608.2c): the controller makes one more token of the kind the instruction before it made for each opponent, or each opponent with at
 * least that many poison counters, as the instruction runs. The engine's `createToken` of that token, counted by a `playerCount`. Not read: "for each player", another subject than
 * "you", more than one token ("two of those tokens"), "those tokens" without "another one", a token of another kind than the one before, a trailing instruction.
 */
export const EFFECT_CREATE_ANOTHER_OF_THOSE_TOKENS_PER_PLAYER = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 111.4 (Tokens)',
    'CR 122.1 (Counters)',
    'CR 102.2 (Players)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'for each opponent with three or more poison counters, you create another one of those tokens',
    'for each opponent who has three or more poison counters, create another one of those tokens',
    'for each opponent, you create another one of those tokens',
  ],
  rejects: [
    'for each player, you create another one of those tokens',
    'for each opponent, that player creates another one of those tokens',
    'for each opponent with three or more poison counters, you create two of those tokens',
    'for each opponent with three or more poison counters, you create one of those tokens',
    'for each opponent with three or more poison counters, you create another one of those token',
    'for each opponent with three or more poison counters, you create another of those tokens',
    'for each opponent with three or more poison counters, you create another one of those tokens and draw a card',
    'for each opponent with three or fewer poison counters, you create another one of those tokens',
  ],
  parse: (ctx, pos) => {
    const lead = literal('for ')(ctx, pos);
    if (!lead.ok) return lead;
    const who = playersWithPoison(ID, [{ words: 'each opponent', group: 'eachOpponent' }])(
      ctx,
      lead.pos,
    );
    let noun: IrNoun;
    let after: number;
    if (who.ok) {
      noun = who.value;
      after = who.pos;
    } else {
      const plain = spanned(literal('each opponent'))(ctx, lead.pos);
      if (!plain.ok) return plain;
      noun = {
        kind: 'noun',
        det: 'eachOpponent',
        filter: { raw: 'each opponent' },
        upTo: false,
        plural: true,
        other: false,
        span: plain.value.span,
        rule: ID,
      };
      after = plain.pos;
    }
    const tail = sequence(
      pattern(/, (?:you )?create another one of those tokens/iu),
      pattern(new RegExp(`(?:)${BOUNDARY}(?!,| and\\b| then\\b)`, 'iu')),
    )(ctx, after);
    if (!tail.ok) return tail;
    const span = { start: pos, end: tail.pos };
    const count: IrAmount = { kind: 'playerCount', of: noun, span };
    return {
      ok: true,
      value: [makeClause(ID, 'createOfThose', { count }, span)],
      pos: tail.pos,
    };
  },
});

export const ANOTHER_TOKEN_PER_PLAYER_EFFECT_RULES = [
  EFFECT_CREATE_ANOTHER_OF_THOSE_TOKENS_PER_PLAYER,
].map(quietly);
