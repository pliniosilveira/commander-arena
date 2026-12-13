/**
 * Effect rule of the Science! (Fallout) deck, Overencumbered: "When this Aura enters, enchanted opponent creates a Clue token, a Food token, and a Junk token."
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun, IrToken } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';
import { PLAYER_SUBJECTS } from './player';

/**
 * `effect.player-creates-three-tokens`: "enchanted opponent creates a Clue token, a Food token, and a Junk token", "target opponent creates a Treasure token, a Food token, and a Clue token" (CR 111.2,
 * 608.2c): the player the subject names creates, and so owns and controls, each of three tokens in the order written; it is the three instructions of `effect.create-three-tokens` with a
 * player. One player (never "each" or "any number of"). Not read: two groups, four, "or", a rider or a "for each" count, a token that is no predefined or custom token.
 */
export const EFFECT_PLAYER_CREATES_THREE_TOKENS = defineRule<Clauses>({
  id: 'effect.player-creates-three-tokens',
  family: 'effect',
  leading: ['target', 'that', 'enchanted', 'its', 'the', 'defending', 'you'],
  cites: ['CR 111.2 (Tokens)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'enchanted opponent creates a Clue token, a Food token, and a Junk token',
    'target opponent creates a Treasure token, a Food token, and a Clue token',
    'you create a Clue token, a Food token, and a Junk token',
    'that player creates two Treasure tokens, a Food token, and a Clue token',
  ],
  rejects: [
    'enchanted opponent creates a Clue token and a Food token',
    'enchanted opponent creates a Clue token, a Food token and a Junk token',
    'enchanted opponent creates a Clue token, a Food token, and',
    'enchanted opponent creates a Clue token, a Food token, or a Junk token',
    'enchanted opponent creates a Clue token, a Food token, a Junk token, and a Treasure token',
    'enchanted opponent creates a Clue token, a Food token, and a Junk token and draws a card',
    'enchanted opponent create a Clue token, a Food token, and a Junk token',
    'each opponent creates a Clue token, a Food token, and a Junk token',
    'you creates a Clue token, a Food token, and a Junk token',
  ],
  parse: (ctx, pos) => {
    const subject = sequence(family<IrNoun>('noun', { only: PLAYER_SUBJECTS }), literal(' '))(
      ctx,
      pos,
    );
    if (!subject.ok) return subject;
    const [who] = subject.value;
    // One player: a group ("each opponent", "any number of target players", "you and ...") has its own rules.
    if (who.det === 'players' || (who.det === 'target' && who.anyNumber === true)) {
      return fail(ctx, pos);
    }
    if (who.det === 'eachPlayer' || who.det === 'eachOpponent' || who.plural) return fail(ctx, pos);
    const you = who.det === 'you';
    const verb = pattern(you ? /create /iu : /creates /iu)(ctx, subject.pos);
    if (!verb.ok) return verb;
    const first = family<IrToken>('token')(ctx, verb.pos);
    if (!first.ok) return first;
    const second = sequence(literal(', '), family<IrToken>('token'))(ctx, first.pos);
    if (!second.ok) return second;
    const third = sequence(literal(', and '), family<IrToken>('token'))(ctx, second.pos);
    if (!third.ok) return third;
    // A fourth group is not read: the next word must not continue the list.
    if (/^(?:,| and | or )/u.test(ctx.text.slice(third.pos))) return fail(ctx, third.pos);
    const id = 'effect.player-creates-three-tokens';
    const tokens = [first.value, second.value[1], third.value[1]];
    const ends = [first.pos, second.pos, third.pos];
    return {
      ok: true,
      value: tokens.map((token, i) => {
        const clause = makeClause(
          id,
          'createToken',
          { player: who, token },
          { start: i === 0 ? pos : (ends[i - 1] ?? pos), end: ends[i] ?? third.pos },
        );
        return i < 2 ? { ...clause, connector: 'and' as const } : clause;
      }),
      pos: third.pos,
    };
  },
});

export const PLAYER_THREE_TOKENS_EFFECT_RULES = [EFFECT_PLAYER_CREATES_THREE_TOKENS].map(quietly);
