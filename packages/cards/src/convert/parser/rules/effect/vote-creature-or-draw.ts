/**
 * Effect rule of Vault 11: Voter's Dilemma: a secret vote for up to one creature, and what the votes decide (CR 701.38a, 701.38b, 121.1, 701.8).
 */
import { pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';

/**
 * `effect.vote-creature-or-draw`: "Each player secretly votes for up to one creature, then those votes are revealed. If no creature got votes, each player draws a card. Otherwise, destroy
 * each creature with the most votes or tied for most votes." (CR 701.38a: each player in turn order from the controller chooses, secretly, and the votes are revealed together; CR 701.38b:
 * the choices are creatures, "up to one" lets a voter vote for none; CR 121.1: each player draws; CR 701.8: destroy). The three sentences are one instruction, joined by `segment.ts`: the
 * engine's secret `voteFor` of creatures with `upToOne` and a `conditional` on `noObjectVotes`. Not read: a vote that is not secret, another kind of object, another outcome.
 */
export const EFFECT_VOTE_CREATURE_OR_DRAW = defineRule<Clauses>({
  id: 'effect.vote-creature-or-draw',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 701.38a (Vote)',
    'CR 701.38b (Vote)',
    'CR 121.1 (Draw)',
    'CR 701.8 (Destroy)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'each player secretly votes for up to one creature, then those votes are revealed. if no creature got votes, each player draws a card. otherwise, destroy each creature with the most votes or tied for most votes',
    'Each player secretly votes for up to one creature, then those votes are revealed. If no creature got votes, each player draws a card. Otherwise, destroy each creature with the most votes or tied for most votes',
  ],
  rejects: [
    'each player secretly votes for up to one creature, then those votes are revealed',
    'each player secretly votes for up to one creature, then those votes are revealed. if no creature got votes, each player draws a card',
    'each player votes for up to one creature, then those votes are revealed. if no creature got votes, each player draws a card. otherwise, destroy each creature with the most votes or tied for most votes',
    'each player secretly votes for up to one creature, then those votes are revealed. if no creature got votes, each player draws a card. otherwise, exile each creature with the most votes or tied for most votes',
    'each player secretly votes for up to one planeswalker, then those votes are revealed. if no creature got votes, each player draws a card. otherwise, destroy each creature with the most votes or tied for most votes',
    'each player secretly votes for up to one creature, then those votes are revealed. if no creature got votes, you draw a card. otherwise, destroy each creature with the most votes or tied for most votes',
    'each player secretly votes for up to one creature, then those votes are revealed. if no creature got votes, each player draws a card. otherwise, destroy each creature with the most votes or tied for most votes and you gain 1 life',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.vote-creature-or-draw';
    const r = spanned(
      pattern(
        new RegExp(
          `each player secretly votes for up to one creature, then those votes are revealed\\. if no creature got votes, each player draws a card\\. otherwise, destroy each creature with the most votes or tied for most votes${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(id, 'voteCreatureOrDraw', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const VOTE_CREATURE_OR_DRAW_EFFECT_RULES = [EFFECT_VOTE_CREATURE_OR_DRAW];
