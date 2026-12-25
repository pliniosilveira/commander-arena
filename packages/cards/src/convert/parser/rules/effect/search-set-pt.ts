/** `effect.search-exile-set-pt` (Trench Gorger). */
import { fail, pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.search-exile-set-pt';
const TEXT =
  /you may search your library for any number of (land|creature|artifact|enchantment) cards, exile them, then shuffle\. if you do, ~ has base power and base toughness each equal to the number of cards exiled this way(?![\p{L}\p{N}])/iu;

/**
 * "You may search your library for any number of land cards, exile them, then shuffle. If you do, ~ has base power and base toughness each equal to the number of cards exiled this
 * way." (Trench Gorger; CR 701.23b, 608.2c, 608.2d, 613.4b): one instruction of two sentences. Not read: a counted or "up to" search, another place for the cards, another player's
 * library, another characteristic or amount.
 */
export const EFFECT_SEARCH_EXILE_SET_PT = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['you'],
  cites: [
    'CR 701.23b (Search)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 613.4b (Interaction of Continuous Effects)',
  ],
  examples: [
    'you may search your library for any number of land cards, exile them, then shuffle. if you do, ~ has base power and base toughness each equal to the number of cards exiled this way',
  ],
  rejects: [
    'you may search your library for up to two land cards, exile them, then shuffle. if you do, ~ has base power and base toughness each equal to the number of cards exiled this way',
    'you may search your library for any number of land cards, put them into your graveyard, then shuffle. if you do, ~ has base power and base toughness each equal to the number of cards exiled this way',
    'you may search your library for any number of land cards, exile them, then shuffle. if you do, ~ has base power equal to the number of cards exiled this way',
    'you may search your library for any number of land cards, exile them, then shuffle. ~ has base power and base toughness each equal to the number of cards exiled this way',
    'you may search your library for any number of land cards, exile them, then shuffle. if you do, ~ gets +1/+1 for each card exiled this way',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(TEXT))(ctx, pos);
    if (!r.ok) return r;
    const type = TEXT.exec(ctx.text.slice(r.value.span.start, r.value.span.end))?.[1];
    if (type === undefined || !/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          RULE,
          'searchExileSetPt',
          { type: { kind: 'name', name: type.toLowerCase(), rule: RULE, span: r.value.span } },
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});
