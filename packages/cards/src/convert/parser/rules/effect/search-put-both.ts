/**
 * `effect.search-put-both`: the search whose card enters together with the one exiled before it.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.search-put-both';

/**
 * `effect.search-put-both` (CR 701.23 Search, 603.6a, 110.2a, 701.24 Shuffle): "search your library for a basic land card. put both cards onto the battlefield under your control, then
 * shuffle", after an exile ("both cards" are the exiled one and the found one): the engine's `search` with `withMoved`. Not read: a plural or counted noun, "under its owner's control",
 * tapped, no shuffle, another place.
 */
export const EFFECT_SEARCH_PUT_BOTH = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['search'],
  cites: [
    'CR 701.23a (Search)',
    'CR 603.6a (Handling Triggered Abilities)',
    'CR 110.2a (Permanents)',
    'CR 701.24a (Shuffle)',
  ],
  examples: [
    'search your library for a basic land card. put both cards onto the battlefield under your control, then shuffle',
    'Search your library for a basic land card. Put both cards onto the battlefield under your control, then shuffle',
    'search your library for a creature card. put both cards onto the battlefield under your control, then shuffle',
  ],
  rejects: [
    'search your library for a basic land card. put both cards onto the battlefield tapped under your control, then shuffle',
    "search your library for a basic land card. put both cards onto the battlefield under their owners' control, then shuffle",
    'search your library for a basic land card. put both cards into your hand, then shuffle',
    'search your library for a basic land card. put both cards onto the battlefield under your control',
    'search your library for two basic land cards. put both cards onto the battlefield under your control, then shuffle',
    'search their library for a basic land card. put both cards onto the battlefield under your control, then shuffle',
  ],
  parse: single(
    RULE,
    (ctx, pos) => {
      const head = sequence(
        literal('search your library for '),
        satisfy(family<IrNoun>('noun', { only: ['noun.library-card'] }), (noun) => !noun.plural),
        spanned(
          pattern(
            new RegExp(
              `\\. put both cards onto the battlefield under your control, then shuffle${BOUNDARY}`,
              'iu',
            ),
          ),
        ),
      )(ctx, pos);
      if (!head.ok) return head;
      return { ok: true, value: head.value[1], pos: head.pos };
    },
    (cards: IrNoun) => ({ verb: 'searchPutBoth', args: { cards } }),
  ),
});

export const SEARCH_PUT_BOTH_EFFECT_RULES = [EFFECT_SEARCH_PUT_BOTH];
