/**
 * Effect rule of issue 1052 (Settle the Wreckage): "Exile all attacking creatures target player controls. That player may search their library for that many basic land cards, put those cards
 * onto the battlefield tapped, then shuffle." (CR 115.1: only the player is a target; CR 701.13: exile; CR 701.23: search, CR 701.23b: the player may find fewer; CR 608.2d: "may" is that
 * player's choice; CR 110.2a: the lands enter under the searching player's control; CR 701.24: shuffle). The two sentences are one instruction that `splitSentences` keeps together: the
 * second is about the player the first targets and the creatures it exiled. The clause is lowered to the engine's `exile` of the group, then a `search` by that player whose `maxAmount` is
 * `thisWay` `exiledCreaturesLeft` (the 2017-09-29 ruling: every creature exiled counts, a token or a commander put into the command zone instead included).
 */
import { fail, literal, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.exile-group-that-player-searches-that-many';
const TAIL =
  '. that player may search their library for that many basic land cards, put those cards onto the battlefield tapped, then shuffle';

export const EFFECT_EXILE_GROUP_THAT_PLAYER_SEARCHES_THAT_MANY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 701.13 (Exile)',
    'CR 701.23 (Search)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 701.24 (Shuffle)',
  ],
  examples: [
    'Exile all attacking creatures target player controls. That player may search their library for that many basic land cards, put those cards onto the battlefield tapped, then shuffle',
    'exile all creatures target opponent controls. that player may search their library for that many basic land cards, put those cards onto the battlefield tapped, then shuffle',
  ],
  rejects: [
    'exile all attacking creatures target player controls',
    'exile all attacking creatures you control. that player may search their library for that many basic land cards, put those cards onto the battlefield tapped, then shuffle',
    'exile target creature. that player may search their library for that many basic land cards, put those cards onto the battlefield tapped, then shuffle',
    'exile all attacking creatures target player controls. that player may search their library for that many basic land cards, put those cards into their hand, then shuffle',
    'exile all attacking creatures target player controls. that player may search their library for that many land cards, put those cards onto the battlefield tapped, then shuffle',
    'exile all attacking creatures target player controls. that player searches their library for that many basic land cards, put those cards onto the battlefield tapped, then shuffle',
    'exile all attacking creatures target player controls. that player may search their library for that many basic land cards, put those cards onto the battlefield tapped, then shuffle and draws a card',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('exile '),
      family<IrNoun>('noun', { only: ['noun.all-permanents-of-target-player'] }),
      literal(TAIL),
    )(ctx, pos);
    if (!r.ok) return r;
    if (/^[ \p{L}\p{N}]/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const [, objects] = r.value;
    // Only creatures are counted as "that many" (the engine's `exiledCreaturesLeft`): the group must be of creatures alone.
    if (objects.filter.types?.length !== 1 || objects.filter.types[0] !== 'creature') {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(ID, 'exileGroupThatPlayerSearchesThatMany', { objects }, span)],
      pos: r.pos,
    };
  },
});

export const EXILE_GROUP_SEARCH_THAT_MANY_EFFECT_RULES = [
  EFFECT_EXILE_GROUP_THAT_PLAYER_SEARCHES_THAT_MANY,
].map(quietly);
