/**
 * Effect rules of the last cards of the top 1,500 (group 6). The lowerings are in `lower/top1500-g6.ts`.
 */
import { pattern } from '../../combinators';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const SHUFFLE_ID = 'effect.its-owner-shuffles-graveyard';

/**
 * `effect.its-owner-shuffles-graveyard`: "its owner shuffles their graveyard into their library" (CR 108.3, 404.1, 701.24): every card in the graveyard of the owner of the card the
 * ability is about goes into that library, which that player shuffles. Read by the lowering only in an ability about the card itself. Not read: another player, only some cards, a
 * following instruction in the same clause.
 */
export const EFFECT_ITS_OWNER_SHUFFLES_GRAVEYARD = defineRule<Clauses>({
  id: SHUFFLE_ID,
  family: 'effect',
  leading: ['its'],
  cites: ['CR 701.24 (Shuffle)', 'CR 404.1 (Graveyard)', 'CR 108.3 (Owner and Controller)'],
  examples: [
    'its owner shuffles their graveyard into their library',
    'Its owner shuffles their graveyard into their library',
  ],
  rejects: [
    'its owner shuffles it into their library',
    'its owner shuffles their hand and graveyard into their library',
    'its controller shuffles their graveyard into their library',
    'its owner shuffles their graveyard',
    'its owner shuffles their graveyard into their library and draws a card',
    'its owner shuffle their graveyard into their library',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/its owner shuffles their graveyard into their library(?=\.|$)/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(SHUFFLE_ID, 'ownerShufflesGraveyard', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const TOP1500_G6_EFFECT_RULES = [EFFECT_ITS_OWNER_SHUFFLES_GRAVEYARD].map(quietly);
