/**
 * Effect rule of Oath of Druids: "that player chooses target player who controls more creatures than they do and is their opponent. The first player may reveal cards from the top of their
 * library until they reveal a creature card. If the first player does, that player puts that card onto the battlefield and all other cards revealed this way into their graveyard."
 * (CR 115.1: the player whose upkeep it is chooses the target; CR 608.2b: it must still be true as the ability resolves; CR 701.20a: reveal). The three sentences are one instruction that
 * `splitSentences` keeps together: the second and third are about the player the event is about, and the target matters only as a condition of the ability.
 */
import { fail, pattern } from '../../combinators';
import { defineRule, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.opponent-ahead-on-creatures-reveals';
const TEXT =
  /that player chooses target player who controls more creatures than they do and is their opponent\. the first player may reveal cards from the top of their library until they reveal a creature card\. if the first player does, that player puts that card onto the battlefield and all other cards revealed this way into their graveyard(?![\p{L}\p{N}])/iu;

export const EFFECT_OPPONENT_AHEAD_ON_CREATURES_REVEALS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 608.2b (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 701.20a (Reveal)',
  ],
  examples: [
    'that player chooses target player who controls more creatures than they do and is their opponent. The first player may reveal cards from the top of their library until they reveal a creature card. If the first player does, that player puts that card onto the battlefield and all other cards revealed this way into their graveyard',
  ],
  rejects: [
    'that player chooses target player who controls more creatures than they do and is their opponent',
    'that player chooses target player who controls more lands than they do and is their opponent. the first player may reveal cards from the top of their library until they reveal a creature card. if the first player does, that player puts that card onto the battlefield and all other cards revealed this way into their graveyard',
    'you choose target player who controls more creatures than you do and is your opponent. the first player may reveal cards from the top of their library until they reveal a creature card. if the first player does, that player puts that card onto the battlefield and all other cards revealed this way into their graveyard',
    'that player chooses target player who controls more creatures than they do and is their opponent. the first player may reveal cards from the top of their library until they reveal a land card. if the first player does, that player puts that card onto the battlefield and all other cards revealed this way into their graveyard',
    'that player chooses target player who controls more creatures than they do and is their opponent. the first player may reveal cards from the top of their library until they reveal a creature card. if the first player does, that player puts that card into their hand and all other cards revealed this way into their graveyard',
  ],
  parse: (ctx, pos) => {
    const r = pattern(TEXT)(ctx, pos);
    if (!r.ok) return r;
    if (/^ [\p{L}\p{N}]/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(ID, 'opponentAheadReveals', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

export const OATH_REVEAL_EFFECT_RULES = [quietly(EFFECT_OPPONENT_AHEAD_ON_CREATURES_REVEALS)];
